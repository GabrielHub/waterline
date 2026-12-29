"""Fast CPU preview from the prep output, no Blender and no GPU (a few seconds per fish). For iteration; judge finals in Cycles.

  python quick.py <id> [...] [--views side,tq,front,rear,top,head] [--size 900]   -> renders/fish/<id>/quick.jpg
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

D = Path(__file__).resolve().parents[3] / "assets-src/renders/fish"
VIEWS = {
    "side": ((0, 1, .03), 1.06, 0), "tq": ((.78, .72, .16), .80, .06), "front": ((1, .10, .04), .42, .2),
    "rear": ((-.72, .76, .22), .86, -.04), "top": ((0, .16, 1), 1.02, 0), "head": ((.62, .85, .10), .30, .36),
    "under": ((.35, .55, -.8), .9, 0), "right": ((.5, -.9, .12), .9, 0), "headtop": ((.75, .25, .6), .34, .34),
}
lin = lambda c: np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4)
nz = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


def tex(img, uv):
    h, w = img.shape[:2]
    x, y = (uv[:, 0] * w - .5) % w, (uv[:, 1] * h - .5) % h
    x0, y0 = x.astype(int) % w, y.astype(int) % h
    fx, fy = (x - np.floor(x))[:, None], (y - np.floor(y))[:, None]
    x1, y1 = (x0 + 1) % w, (y0 + 1) % h
    return (img[y0, x0] * (1 - fx) + img[y0, x1] * fx) * (1 - fy) + (img[y1, x0] * (1 - fx) + img[y1, x1] * fx) * fy


def raster(scr, depth, F, W, H):
    zb, tid, bar = np.full((H, W), np.inf), np.full((H, W), -1), np.zeros((H, W, 3))
    iz = 1 / depth
    for i, f in enumerate(F):
        a, b, c = scr[f]
        x0, x1 = max(int(min(a[0], b[0], c[0])), 0), min(int(max(a[0], b[0], c[0])) + 2, W)
        y0, y1 = max(int(min(a[1], b[1], c[1])), 0), min(int(max(a[1], b[1], c[1])) + 2, H)
        if x0 >= x1 or y0 >= y1:
            continue
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        X, Y = np.arange(x0, x1)[None] + .5, np.arange(y0, y1)[:, None] + .5
        u = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        v = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        w = 1 - u - v
        m = (u >= -1e-6) & (v >= -1e-6) & (w >= -1e-6)
        if not m.any():
            continue
        B = np.stack([u, v, w], -1) * iz[f]
        q = B.sum(-1)
        z = 1 / np.maximum(q, 1e-9)
        s = zb[y0:y1, x0:x1]
        m &= z < s
        s[m] = z[m]
        tid[y0:y1, x0:x1][m] = i
        bar[y0:y1, x0:x1][m] = (B / q[..., None])[m]
    return zb, tid, bar


def env(d, rough):
    """Tank surroundings: bright water surface above, dim planted sides, warm substrate below, lamp strip."""
    z = d[:, 2]
    st = np.array([[-1, .06, .05, .03], [-.2, .035, .055, .045], [.1, .06, .11, .105], [.5, .16, .27, .27], [1, .5, .66, .68]])
    c = np.stack([np.interp(z, st[:, 0], st[:, i]) for i in (1, 2, 3)], -1)
    L = nz(np.array([.07, .16, 1.0]))
    e = np.stack([(d[:, 0] - L[0]) / .75, (d[:, 1] - L[1]) / .26], -1)
    w = 1 + 6 * rough
    s = np.exp(-((e / w[:, None]) ** 2).sum(-1) ** 1.5) * np.clip(z * 2.5 + .1, 0, 1) / w ** 1.6
    return c + s[:, None] * np.array([1, .97, .92]) * 7


def diffuse(n):
    L1, L2, L3 = nz(np.array([.07, .16, 1.])), nz(np.array([.3, 1., .2])), nz(np.array([1., -.1, .2]))
    w = lambda l, k: np.clip((n @ l + k) / (1 + k), 0, 1)[:, None]
    return (w(L1, .25) * [1.9, 1.85, 1.75] + w(L2, .5) * [.42, .47, .5] + w(L3, .3) * [.25, .28, .3]
            + w(np.array([0, 0, -1.]), .6) * [.30, .26, .20] + w(np.array([0, -1., .2]), .4) * [.12, .16, .15] + .10)


def shade(P, N, uv, T, tx, eye):
    alb, nm, orm = lin(tex(tx["albedo"], uv)), tex(tx["normal"], uv) * 2 - 1, tex(tx["orm"], uv)
    T = nz(T - N * (T * N).sum(-1, keepdims=True))
    B = np.cross(N, T)  # image up = -v
    n = nz(T * nm[:, :1] + B * nm[:, 1:2] * tx["sign"] + N * nm[:, 2:3])
    V = nz(eye - P)
    n = np.where((n * V).sum(-1, keepdims=True) < .02, nz(n + V * .1), n)
    R = 2 * (n * V).sum(-1, keepdims=True) * n - V
    r, m = orm[:, 1], orm[:, 2:3]
    F0 = .04 * (1 - m) + alb * m
    fr = F0 + (np.maximum(1 - r[:, None], F0) - F0) * (1 - np.clip((n * V).sum(-1, keepdims=True), 0, 1)) ** 5
    return alb * (1 - m) * diffuse(n) * orm[:, :1] / 1.6 + env(R, r) * fr * (.4 + .6 * orm[:, :1])


def tone(c):
    c = np.maximum(c, 0) * 1.15
    c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14)
    return np.clip(c, 0, 1) ** (1 / 2.2)


def render(g, tx, view, size, ss=2):
    d, width, tx_ = VIEWS[view]
    d = nz(np.array(d, float))
    bv, fv = g["body_v"], g["fins_v"]
    allz = np.concatenate([bv[:, 2], fv[:, 2]])
    head = view in ("front", "head", "headtop")
    asp = 1.2 if head else 1.5
    hz = bv[bv[:, 0] > .3, 2]
    tgt = np.array([tx_, 0, (hz.max() + hz.min()) / 2 if head else (0 if view == "top" else (allz.max() + allz.min()) / 2)])
    need = max(width, (np.ptp(hz) * 1.25 if head else np.ptp(allz) * 1.08) * asp)
    f = 85 / 36
    eye = tgt + d * need * f
    up = np.array([0, -1., 0]) if view == "top" else np.array([0, 0, 1.])
    r = nz(np.cross(-d, up)); u = np.cross(r, -d)
    W, H = size * ss, int(size / asp) * ss
    yy = np.linspace(1, -1, H)
    img = np.repeat(np.interp(yy, [-1, 0, 1], [0, .5, 1])[:, None], W, 1)[..., None] * [.05, .11, .11] + [.018, .045, .042]

    def project(v):
        q = v - eye
        z = -(q @ d)
        return np.stack([W / 2 + (q @ r) / z * f * W, H / 2 - (q @ u) / z * f * W], -1), z

    # body
    F = g["body_f"]
    s, z = project(bv)
    fn = np.cross(bv[F[:, 1]] - bv[F[:, 0]], bv[F[:, 2]] - bv[F[:, 0]])
    vn = np.zeros_like(bv)
    for k in range(3):
        np.add.at(vn, F[:, k], fn)
    vn = nz(vn)
    uv = g["body_uv"]
    e1, e2 = bv[F[:, 1]] - bv[F[:, 0]], bv[F[:, 2]] - bv[F[:, 0]]
    d1, d2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    T = nz((e1 * d2[:, 1:] - e2 * d1[:, 1:]) * np.sign(det)[:, None])
    front = ((eye - bv[F[:, 0]]) * fn).sum(1) > 0
    clear = tx["albedo"].shape[2] == 4  # glass-clear body: far skin, inner parts, near skin
    inner = uv[:, :, 1].min(1) > .705
    for sel in ((~front & ~inner, inner, front & ~inner) if clear else (front,)):
        Ff = np.nonzero(sel)[0]
        zb, tid, bar = raster(s, z, F[Ff], W, H)
        m = tid >= 0
        t, b = Ff[tid[m]], bar[m]
        ip = lambda a: (a[F[t]] * b[..., None]).sum(1)
        P, N = ip(bv), nz(ip(vn))
        N = N * np.where(((eye - P) * N).sum(1) < 0, -1, 1)[:, None] if clear else N
        UV = (uv[t] * b[..., None]).sum(1)
        a = tex(tx["albedo"], UV)[:, 3:] if clear else 1
        img[m] = img[m] * (1 - a) + shade(P, N, UV, T[t], dict(tx, albedo=tx["albedo"][..., :3]), eye) * a
    if clear:
        zb = np.full((H, W), np.inf)
    # fins: one layer per part, composited back to front per pixel
    F = g["fins_f"]
    fuv, col = g["fins_uv"], g["fins_c"]
    s, z = project(fv)
    part = np.round(col[F[:, 0], 2] * 10).astype(int)
    layers = []
    for p in np.unique(part):
        idx = np.nonzero(part == p)[0]
        zl, tid, bar = raster(s, z, F[idx], W, H)
        m = (tid >= 0) & (zl < zb)
        if not m.any():
            continue
        t, b = idx[tid[m]], bar[m]
        c4 = tex(tx["fins"], (fuv[t] * b[..., None]).sum(1))
        P = (fv[F[t]] * b[..., None]).sum(1)
        n = nz(np.cross(fv[F[t][:, 1]] - fv[F[t][:, 0]], fv[F[t][:, 2]] - fv[F[t][:, 0]]))
        V = nz(eye - P)
        n = n * np.sign((n * V).sum(-1, keepdims=True))
        li = (diffuse(n) + diffuse(-n)) * .55
        c = lin(c4[:, :3]) * li / 1.6 + env(2 * (n * V).sum(-1, keepdims=True) * n - V, np.full(len(n), .5)) * .03
        Z = np.full((H, W), np.inf); Z[m] = zl[m]
        C = np.zeros((H, W, 4)); C[m] = np.concatenate([c, c4[:, 3:]], -1)
        layers.append((Z, C))
    if layers:
        Z, C = np.stack([l[0] for l in layers]), np.stack([l[1] for l in layers])
        o = np.argsort(-Z, 0)
        for k in range(len(layers)):
            c = np.take_along_axis(C, o[k][None, ..., None], 0)[0]
            img = img * (1 - c[..., 3:]) + c[..., :3] * c[..., 3:]
    img = tone(img.reshape(H // ss, ss, W // ss, ss, 3).mean((1, 3)) if ss > 1 else img)
    return Image.fromarray((img * 255).astype(np.uint8))


def quick(id_, views=("side", "tq", "front", "rear", "top", "head"), size=900):
    o = D / id_
    g = dict(np.load(o / "geo.npz"))
    rd = lambda n: np.asarray(Image.open(o / n), float) / 255
    tx = dict(albedo=rd("body_albedo.webp"), normal=rd("body_normal.webp"), orm=rd("body_orm.webp"), fins=rd("fins.webp"), sign=1)
    ims = [(v, render(g, tx, v, size)) for v in views]
    rows, y = [], 0
    for i in range(0, len(ims), 2):
        r = ims[i:i + 2]
        rows.append((y, r)); y += max(im.height for _, im in r)
    S = Image.new("RGB", ((2 if len(ims) > 1 else 1) * size, y))
    dr = ImageDraw.Draw(S)
    for y0, r in rows:
        for k, (v, im) in enumerate(r):
            S.paste(im, (k * size, y0)); dr.text((k * size + 8, y0 + 6), f"{id_} {v}", fill=(255, 255, 255))
    S.save(o / "quick.jpg", quality=90)
    return o / "quick.jpg"


if __name__ == "__main__":
    a = sys.argv[1:]
    val = lambda f, d: (lambda i: (a.pop(i), a.pop(i))[1])(a.index(f)) if f in a else d
    vs, sz = val("--views", "side,tq,front,rear,top,head"), int(val("--size", "900"))
    for i in a:
        print(quick(i, tuple(vs.split(",")), sz), flush=True)
