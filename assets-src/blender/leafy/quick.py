"""Light software preview of a shipped GLB (no Blender, no GPU): z-buffer, alpha test, normal map, top light with a
shadow map, translucency and COLOR_0 occlusion. python quick.py <id> <mesh>[,<mesh>] [az] [el] [px] [zoom] [cx,cy,cz] [out]"""
import io
import json
import math
import struct
import sys
import numpy as np
from PIL import Image
import plate as P

OUT = P.ROOT / "assets-src/renders/plants-leafy"


def read(path):
    raw = path.read_bytes()
    n = struct.unpack("<I", raw[12:16])[0]
    doc, blob = json.loads(raw[20:20 + n]), raw[28 + n:]

    def acc(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        t = {5126: "<f4", 5123: "<u2"}[a["componentType"]]
        k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        q = np.frombuffer(blob, t, a["count"] * k, v["byteOffset"]).reshape(-1, k)
        return q / 65535.0 if a.get("normalized") else q
    img = {}
    for im in doc["images"]:
        v = doc["bufferViews"][im["bufferView"]]
        img[im["name"]] = np.asarray(Image.open(io.BytesIO(blob[v["byteOffset"]:v["byteOffset"] + v["byteLength"]])), np.float32) / 255
    ms = {}
    for m in doc["meshes"]:
        p = m["primitives"][0]
        ms[m["name"]] = {k: acc(i) for k, i in p["attributes"].items()} | {"idx": acc(p["indices"]).reshape(-1, 3).astype(int)}
    return ms, img


def raster(S, z, attr, idx, w, h, shade_alpha):
    """S: screen xy. z: depth (bigger is nearer). Returns depth, triangle id and barycentrics with alpha-tested coverage."""
    zb = np.full((h, w), -1e9, np.float32)
    tid = np.full((h, w), -1, np.int32)
    bc = np.zeros((h, w, 2), np.float32)
    for k, (a, b, c) in enumerate(idx):
        x0, y0 = S[a]; x1, y1 = S[b]; x2, y2 = S[c]
        xa, xb = max(0, math.floor(min(x0, x1, x2))), min(w - 1, math.ceil(max(x0, x1, x2)))
        ya, yb = max(0, math.floor(min(y0, y1, y2))), min(h - 1, math.ceil(max(y0, y1, y2)))
        if xa > xb or ya > yb:
            continue
        d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(d) < 1e-9:
            continue
        X, Y = np.meshgrid(np.arange(xa, xb + 1) + 0.5, np.arange(ya, yb + 1) + 0.5)
        u = ((X - x0) * (y2 - y0) - (x2 - x0) * (Y - y0)) / d
        v = ((x1 - x0) * (Y - y0) - (X - x0) * (y1 - y0)) / d
        m = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)
        if not m.any():
            continue
        zz = z[a] * (1 - u - v) + z[b] * u + z[c] * v
        sub = zb[ya:yb + 1, xa:xb + 1]
        m &= zz > sub
        if not m.any():
            continue
        m &= shade_alpha(k, u, v)
        sub[m] = zz[m]
        tid[ya:yb + 1, xa:xb + 1][m] = k
        bc[ya:yb + 1, xa:xb + 1][m] = np.stack([u[m], v[m]], -1)
    return zb, tid, bc


def tex(img, uv):
    h, w = img.shape[:2]
    x, y = np.clip(uv[..., 0] * w - 0.5, 0, w - 1.001), np.clip(uv[..., 1] * h - 0.5, 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    fx, fy = (x - i)[..., None], (y - j)[..., None]
    i1, j1 = np.minimum(i + 1, w - 1), np.minimum(j + 1, h - 1)
    return (img[j, i] * (1 - fx) + img[j, i1] * fx) * (1 - fy) + (img[j1, i] * (1 - fx) + img[j1, i1] * fx) * fy


def render(ms, img, names, az=0.4, el=0.3, px=800, zoom=1.0, look=None, ss=2, gap=1.0):
    """Meshes stand side by side on dark soil."""
    base = img["base"]
    small = base[::2, ::2, 3]
    pos, nrm, uv, col, idx, off = [], [], [], [], [], 0
    wd = max(np.ptp(ms[n]["POSITION"][:, 0]) for n in names) * gap
    for i, n in enumerate(names):
        m = ms[n]
        pos.append(m["POSITION"] + np.array([(i - (len(names) - 1) / 2) * wd, 0, 0]))
        nrm.append(m["NORMAL"]); uv.append(m["TEXCOORD_0"]); col.append(m["COLOR_0"]); idx.append(m["idx"] + off)
        off += len(pos[-1])
    pos, nrm, uv, col, idx = map(np.concatenate, (pos, nrm, uv, col, idx))
    lo, hi = pos.min(0), pos.max(0)
    lo[1] = 0
    c = (lo + hi) / 2 if look is None else np.array(look)
    f = -np.array([math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)])
    r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r)
    up = np.cross(r, f)
    q = (pos - c) @ np.stack([r, up, -f], 1)
    asp = 1.0
    ext = max(abs(q[:, 0]).max(), abs(q[:, 1]).max())
    if len(names) > 1:
        asp = max(0.35, abs(q[:, 1]).max() / abs(q[:, 0]).max() * 1.08)
        ext = abs(q[:, 0]).max()
    D = ext * 5.5
    W, H = px * ss, int(px * asp) * ss
    foc = W / 2 / (ext * 1.06) * zoom * D

    def proj(p):
        q = (p - c) @ np.stack([r, up, -f], 1)
        d = D - q[:, 2]
        return np.stack([W / 2 + q[:, 0] * foc / d, H / 2 - q[:, 1] * foc / d], -1), 1 / d
    S, z = proj(pos)
    tuv = uv[idx]
    hh, ww = small.shape

    def alpha(k, u, v):
        t = tuv[k]
        a = t[0] * (1 - u - v)[..., None] + t[1] * u[..., None] + t[2] * v[..., None]
        return small[np.clip((a[..., 1] * hh).astype(int), 0, hh - 1), np.clip((a[..., 0] * ww).astype(int), 0, ww - 1)] > 0.45
    # Shadow map from a slightly tilted top light.
    L = np.array([0.18, 1.0, 0.22]); L /= np.linalg.norm(L)
    lr = np.cross(L, [0, 0, 1]); lr /= np.linalg.norm(lr)
    lu = np.cross(lr, L)
    ls = pos @ np.stack([lr, lu], 1)
    lmin, lsc = ls.min(0), 900 / max(np.ptp(ls, axis=0))
    ld, _, _ = raster((ls - lmin) * lsc, pos @ L, None, idx, 902, 902, alpha)

    def shadow(p):
        s = (p @ np.stack([lr, lu], 1) - lmin) * lsc
        out = np.zeros(p.shape[:-1])
        for dx, dy in ((-3, -1), (1, -3), (3, 1), (-1, 3), (0, 0)):
            x, y = (s[..., 0] + dx).astype(int), (s[..., 1] + dy).astype(int)
            ok = (x >= 0) & (y >= 0) & (x < 902) & (y < 902)
            d = np.where(ok, ld[np.clip(y, 0, 901), np.clip(x, 0, 901)], -1e9)
            out += (d > p @ L + 0.0016) / 5
        return 1 - out
    zb, tid, bc = raster(S, z, None, idx, W, H, alpha)
    X, Y = np.meshgrid(np.arange(W) + 0.5, np.arange(H) + 0.5)
    ray = f[None, None] * foc + r * (X - W / 2)[..., None] - up * (Y - H / 2)[..., None]
    ray /= np.linalg.norm(ray, axis=-1, keepdims=True)
    eye = c - f * D
    t = np.where(ray[..., 1] < -1e-4, -eye[1] / np.minimum(ray[..., 1], -1e-4), 1e9)
    g = eye + ray * t[..., None]
    rng = np.random.default_rng(1)
    noise = np.asarray(Image.fromarray(rng.random((512, 512)).astype(np.float32)).resize((1024, 1024), Image.BICUBIC))
    gs = noise[(g[..., 0] * 1400).astype(np.int64) % 1024, (g[..., 2] * 1400).astype(np.int64) % 1024]
    fog = np.clip((t - D) / (D * 1.2), 0, 1)[..., None]
    sh = shadow(g)[..., None]
    out = np.array([0.045, 0.034, 0.026]) * (0.35 + 1.0 * gs[..., None]) * (0.25 + 0.75 * sh)
    water = np.array([0.035, 0.085, 0.085]) * (1.2 - Y / H)[..., None]
    out = np.where(t[..., None] < 1e8, out * (1 - fog) + water * fog, water)
    dist = 1 / np.maximum(zb, 1e-9) / np.maximum((ray * f).sum(-1), 1e-6)
    m = (tid >= 0) & (dist < t)
    k = tid[m]
    w3 = np.stack([1 - bc[m].sum(-1), bc[m][:, 0], bc[m][:, 1]], -1)
    # Perspective-correct weights.
    pz = z[idx[k]] * w3
    w3 = pz / pz.sum(-1, keepdims=True)
    mix = lambda A: (A[idx[k]] * w3[..., None]).sum(1)
    p, n, tt, cc = mix(pos), mix(nrm), mix(uv), mix(col)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    e1, e2 = pos[idx[k, 1]] - pos[idx[k, 0]], pos[idx[k, 2]] - pos[idx[k, 0]]
    d1, d2 = uv[idx[k, 1]] - uv[idx[k, 0]], uv[idx[k, 2]] - uv[idx[k, 0]]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    det = np.where(abs(det) < 1e-14, 1e-14, det)[:, None]
    T = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det
    B = -(e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det  # +V up in the image
    T -= n * (T * n).sum(-1, keepdims=True); T /= np.linalg.norm(T, axis=-1, keepdims=True) + 1e-12
    B -= n * (B * n).sum(-1, keepdims=True); B /= np.linalg.norm(B, axis=-1, keepdims=True) + 1e-12
    nm = tex(img["normal"], tt) * 2 - 1
    vdir = -(p - eye); vdir /= np.linalg.norm(vdir, axis=-1, keepdims=True)
    nn = T * nm[:, 0:1] + B * nm[:, 1:2] + n * nm[:, 2:3]
    nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
    flip = np.where((n * vdir).sum(-1, keepdims=True) < 0, -1.0, 1.0)
    nn = nn * flip
    alb = tex(base[..., :3], tt) ** 2.2
    orm = tex(img["orm"], tt)
    nl = nn @ L
    s = shadow(p)
    ao = cc[:, 2] * orm[:, 0]
    dif = np.clip(nl, 0, 1) * s
    trn = np.clip(-nl, 0, 1) * (0.25 + 0.75 * s)
    amb = (0.55 + 0.45 * nn[:, 1]) * ao
    half = L + vdir; half /= np.linalg.norm(half, axis=-1, keepdims=True)
    a2 = orm[:, 1] ** 4
    nh = np.clip((nn * half).sum(-1), 0, 1)
    spec = a2 / (math.pi * (nh * nh * (a2 - 1) + 1) ** 2) * 0.04 * np.clip(nl, 0, 1) * s
    c1 = alb * (dif * 2.6 + amb * 1.0)[:, None] * np.array([1.0, 0.98, 0.93]) + alb ** 0.85 * (trn * 1.7)[:, None] + spec[:, None] * 0.9
    out[m] = c1
    out = 1 - np.exp(-out * 1.05)
    out = out.clip(0, 1) ** (1 / 2.2)
    im = Image.fromarray((out * 255).astype(np.uint8))
    return im.resize((W // ss, H // ss), Image.LANCZOS)


if __name__ == "__main__":
    a = sys.argv[1:]
    sid, names = a[0], a[1].split(",")
    v = lambda i, d: type(d)(a[i]) if len(a) > i and a[i] != "-" else d
    ms, img = read(P.ROOT / f"public/assets/plants/{sid}.glb")
    look = [float(x) for x in a[6].split(",")] if len(a) > 6 and a[6] != "-" else None
    im = render(ms, img, names, v(2, 0.4), v(3, 0.3), v(4, 800), v(5, 1.0), look)
    im.save(OUT / (a[7] if len(a) > 7 else f"q-{sid}.png"))
