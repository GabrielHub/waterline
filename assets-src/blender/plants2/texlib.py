"""Cuts leaves, needles, strands and roots out of the reference plates and packs them into one atlas per plant."""
import json
import os

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(os.path.join(HERE, "..", ".."))
PLATES = os.path.join(SRC, "plates", "plants")
OUT = os.path.join(SRC, "renders", "plants2", "tex")

_cache = {}


def plate(name):
    if name not in _cache:
        _cache[name] = np.asarray(Image.open(os.path.join(PLATES, name + ".png")).convert("RGB")).astype(np.float32) / 255
    return _cache[name]


def sst(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def matte(rgb, lo=0.045, hi=0.15, ref=None):
    """Alpha from a black background."""
    m = rgb.max(2)
    if ref is not None:
        return np.clip(m / ref, 0, 1)
    return sst(m, lo, hi)


def bleed(rgb, alpha, core=0.97, erode=1):
    """Replaces edge and outside colours by the nearest solid pixel, so no black fringe survives filtering."""
    solid = alpha >= core
    if erode:
        e = ndi.binary_erosion(solid, iterations=erode)
        # keep thin parts that would vanish
        keep = ndi.binary_dilation(e, iterations=erode + 1)
        solid = e | (solid & ~keep)
    if not solid.any():
        solid = alpha >= alpha.max() * 0.9
    idx = ndi.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    out = rgb[idx[0], idx[1]]
    blur = np.stack([ndi.gaussian_filter(out[..., i], 1.2) for i in range(3)], -1)
    k = (~solid)[..., None]
    return np.where(k, blur, rgb)


class Tile:
    def __init__(self, rgb, a, **kw):
        self.rgb, self.a, self.kw = rgb, a, kw

    @property
    def h(self):
        return self.a.shape[0]

    @property
    def w(self):
        return self.a.shape[1]

    def resized(self, s):
        w, h = max(4, int(round(self.w * s))), max(4, int(round(self.h * s)))
        if s == 1 and w == self.w:
            return self
        im = Image.fromarray((np.clip(self.rgb, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((w, h), Image.LANCZOS)
        al = Image.fromarray((np.clip(self.a, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((w, h), Image.LANCZOS if s > 0.6 else Image.BOX)
        return Tile(np.asarray(im).astype(np.float32) / 255, np.asarray(al).astype(np.float32) / 255, **self.kw)


def grab(img, base, tip, hw, over=0.02, under=0.0, mids=None):
    """Crop with the base at the bottom centre and the tip at the top centre, at native resolution.
    `mids` are points on the midrib of a curved leaf; the leaf is unrolled along them."""
    if mids:
        from scipy.interpolate import PchipInterpolator
        P = np.array([base, *mids, tip], float)
        s0 = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
        L = s0[-1]
        fx, fy = PchipInterpolator(s0, P[:, 0]), PchipInterpolator(s0, P[:, 1])
        H, W = int(round(L * (1 + over))), int(round(2 * hw))
        u = (np.arange(H)[::-1] + 0.5) / H * L * (1 + over)
        c = np.clip(u, 0, L)
        cx, cy = fx(c), fy(c)
        dx, dy = ndi.gaussian_filter1d(np.gradient(cx, u), H * 0.05), ndi.gaussian_filter1d(np.gradient(cy, u), H * 0.05)
        n = np.hypot(dx, dy) + 1e-9
        dx, dy = dx / n, dy / n
        ex = u - c
        xx = np.arange(W) + 0.5 - W / 2
        X = (cx + dx * ex)[:, None] - dy[:, None] * xx[None]
        Y = (cy + dy * ex)[:, None] + dx[:, None] * xx[None]
        return np.clip(np.stack([ndi.map_coordinates(img[..., i], [Y, X], order=1, mode="constant") for i in range(3)], -1), 0, 1), L
    b, t = np.array(base, float), np.array(tip, float)
    d = t - b
    L = np.linalg.norm(d)
    d /= L
    s = np.array([-d[1], d[0]])                       # to the right when looking from base to tip
    H, W = int(round(L * (1 + over + under))), int(round(2 * hw))
    yy = (np.arange(H)[::-1] + 0.5) / H * L * (1 + over + under) - under * L
    xx = np.arange(W) + 0.5 - W / 2
    X = b[0] + d[0] * yy[:, None] + s[0] * xx[None]
    Y = b[1] + d[1] * yy[:, None] + s[1] * xx[None]
    out = np.stack([ndi.map_coordinates(img[..., i], [Y, X], order=1, mode="constant") for i in range(3)], -1)
    return np.clip(out, 0, 1), L


def leaf(img, base, tip, hw, env=(0.12, 2.8), straighten=True, lo=0.045, hi=0.15, over=0.02, poly=None, holes=60, solid=True, mids=None, unmult=None, tipenv=None):
    """One leaf along an axis. `env` limits the width near the base so the stem and neighbours are left out."""
    if poly is not None:
        from skimage.draw import polygon2mask
        m = polygon2mask(img.shape[:2], [(y, x) for x, y in poly]).astype(np.float32)
        img = img * ndi.gaussian_filter(m, 0.7)[..., None]
    rgb, L = grab(img, base, tip, hw, over, mids=mids)
    H, W = rgb.shape[:2]
    if unmult:                                             # thin bright hairs: alpha from brightness, full colour everywhere
        a = matte(rgb, ref=unmult)
        rgb = np.clip(rgb / np.maximum(rgb.max(2, keepdims=True), 0.02) * np.maximum(rgb.max(2, keepdims=True), unmult), 0, 1)
        a = np.where(a < 0.08, 0, a)
    else:
        a = matte(rgb, lo, hi)
    t = np.linspace(1, 0, H)[:, None] * (1 + over)
    x = np.abs(np.arange(W) + 0.5 - W / 2)[None] / (W / 2)
    a = a * sst(env[0] + env[1] * t - x, 0, 0.04)
    if tipenv:
        a = a * sst(tipenv[0] + tipenv[1] * (1 - t) - x, 0, 0.04)
    if solid:
        lab, n = ndi.label(a > 0.4)
        if n > 1:
            col = lab[int(H * 0.15):int(H * 0.9), W // 2 - 4:W // 2 + 5]
            ids = np.bincount(col[col > 0].ravel(), minlength=n + 1)
            k = int(np.argmax(ids)) if ids.any() else int(np.argmax(np.bincount(lab[lab > 0])))
            a = a * ndi.binary_dilation(lab == k, iterations=2)
        fill = ndi.binary_fill_holes(a > 0.5)
        lab, n = ndi.label(fill & (a <= 0.5))
        if n:
            sz = ndi.sum(np.ones_like(lab), lab, range(1, n + 1))
            for i, q in enumerate(sz):
                if q < holes:
                    a[lab == i + 1] = 1
    if straighten:
        w = a.sum(1)
        c = (a * (np.arange(W)[None] + 0.5)).sum(1) / np.maximum(w, 1e-3)
        ok = w > 3
        c = np.interp(np.arange(H), np.flatnonzero(ok), c[ok])
        c = ndi.gaussian_filter1d(c, H * 0.05, mode="nearest")
        sh = c - W / 2
        for i in range(3):
            rgb[..., i] = shift_rows(rgb[..., i], sh)
        a = shift_rows(a, sh)
    rgb = bleed(rgb, a, *((0.55, 0) if unmult else ()))
    # crop the sides
    hwp = np.max(np.abs(np.where(a.max(0) > 0.3)[0] + 0.5 - W / 2)) + 3
    c0 = int(max(0, W / 2 - hwp))
    rgb, a = rgb[:, c0:W - c0], a[:, c0:W - c0]
    return Tile(rgb, a, kind="leaf")


def shift_rows(m, sh):
    H, W = m.shape
    X = np.arange(W)[None] + sh[:, None]
    Y = np.repeat(np.arange(H)[:, None], W, 1)
    return ndi.map_coordinates(m, [Y, X], order=1, mode="nearest" if m.min() > 0.02 else "constant")


def components(img, lo=0.045, hi=0.15, min_area=2000, close=2):
    a = matte(img, lo, hi)
    m = ndi.binary_closing(a > 0.4, iterations=close) if close else a > 0.4
    lab, n = ndi.label(m)
    out = []
    for i, s in enumerate(ndi.find_objects(lab)):
        ar = int((lab[s] == i + 1).sum())
        if ar >= min_area:
            out.append(dict(id=i + 1, y0=s[0].start, y1=s[0].stop, x0=s[1].start, x1=s[1].stop, area=ar, lab=lab))
    return out


def sheet_rows(comps, gap=0.35):
    """Sorts the components of a specimen sheet into rows from top to bottom, left to right."""
    comps = sorted(comps, key=lambda c: (c["y0"] + c["y1"]) / 2)
    rows = []
    for c in comps:
        cy = (c["y0"] + c["y1"]) / 2
        if rows and cy - rows[-1][0] < gap * max(c["y1"] - c["y0"], 60) + 30:
            rows[-1][1].append(c)
        else:
            rows.append([cy, [c]])
    return [sorted(r[1], key=lambda c: c["x0"]) for r in rows]


def comp_leaf(img, c, pad=6, straighten=True, trim=0.0, **kw):
    """Upright leaf from a specimen sheet component. `trim` drops that fraction of the petiole."""
    m = ndi.binary_dilation(c["lab"] == c["id"], iterations=2)
    im = img * m[..., None]
    ys, xs = np.where(c["lab"] == c["id"])
    top, bot = ys.min(), ys.max()
    band = max(3, int((bot - top) * 0.02))
    bx, tx = np.median(xs[ys > bot - band]), np.median(xs[ys < top + band])
    if trim:
        bot = bot - trim * (bot - top)
        row = xs[np.abs(ys - bot) < band]
        bx = np.median(row)
    hw = (c["x1"] - c["x0"]) * 0.75 + pad
    return leaf(im, (bx, bot + 1), (tx, top - 1), hw, env=(2, 0), straighten=straighten, over=0.01, **kw)


def detail(tile, sigma=9):
    l = tile.rgb @ np.array([0.3, 0.55, 0.15], np.float32)
    f = np.maximum(l, 1e-3)
    return np.clip((ndi.gaussian_filter(l, 0.8) - ndi.gaussian_filter(l, sigma)) / (ndi.gaussian_filter(f, sigma) + 0.05), -0.6, 0.6)


def pack(tiles, size, x0=0, pad=8, max_scale=1.0, strict=False):
    """Shelf packing at the largest common scale that fits. tiles: list of (name, Tile, weight)."""
    W, H = size

    def attempt(s):
        its = [(n, max(4, int(round(t.w * s * k))), max(4, int(round(t.h * s * k)))) for n, t, k in tiles]
        order = sorted(range(len(its)), key=lambda i: -its[i][2])
        x, y, sh, pos = x0 + pad // 2, pad // 2, 0, {}
        for i in order:
            n, w, h = its[i]
            if w + pad > W - x0:
                return None
            if x + w + pad // 2 > W:
                x, y, sh = x0 + pad // 2, y + sh + pad, 0
            if y + h + pad // 2 > H:
                return None
            pos[i] = (x, y, w, h)
            x += w + pad
            sh = max(sh, h)
        return pos
    lo, hi = 0.02, max_scale
    best = attempt(hi)
    if best is None and strict:
        return None
    if best is None:
        for _ in range(22):
            mid = (lo + hi) / 2
            p = attempt(mid)
            if p is None:
                hi = mid
            else:
                lo, best = mid, p
    return best


def build_atlas(pid, tiles, ages, stem=None, size=(1024, 1024), rough=0.45, rough_var=0.10, nrm=1.0, vein=1.0, round_n=0.0,
                stem_w=56, max_scale=1.0, sat=1.0, gain=1.0, min_alpha=3 / 255, tint=None):
    """tiles: {name: Tile or (Tile, weight)}. Writes <pid>_base/_normal/_orm.png and <pid>.json."""
    items = [(n, *(t if isinstance(t, tuple) else (t, 1.0))) for n, t in tiles.items()]
    x0 = stem_w + 8 if stem is not None else 0
    if size[1] == 1024 and pack(items, (size[0], 512), x0=x0, max_scale=max_scale, strict=True):
        size = (size[0], 512)
    W, H = size
    pos = pack(items, size, x0=x0, max_scale=max_scale)
    base = np.zeros((H, W, 3), np.float32)
    al = np.zeros((H, W), np.float32)
    hgt = np.zeros((H, W), np.float32)
    nx, ny = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32)
    own = np.zeros((H, W), bool)
    regs = {}
    if stem is not None:
        s = Image.fromarray((np.clip(stem, 0, 1) * 255).astype(np.uint8)).resize((stem_w, H), Image.LANCZOS)
        s = np.asarray(s).astype(np.float32) / 255
        base[:, :stem_w], al[:, :stem_w], own[:, :stem_w] = s, 1, True
        lum = s.mean(2)
        hgt[:, :stem_w] = (ndi.gaussian_filter(lum, 0.8) - ndi.gaussian_filter(lum, 6)) * 1.2
        regs["stem"] = dict(uv=[3 / W, 0.002, (stem_w - 3) / W, 0.998], aspect=stem_w / H, left=[0.5] * 8, right=[0.5] * 8)
    for i, (n, t, k) in enumerate(items):
        x, y, w, h = pos[i]
        r = t.resized(w / t.w)
        rgb, a = r.rgb[:h, :w], r.a[:h, :w]
        w, h = a.shape[1], a.shape[0]
        # thin features lose coverage when shrunk; restore it so strands survive the alpha test
        if t.kw.get("fat"):                                   # widen hair-thin needles so that they survive the smaller mip levels
            a = np.maximum(a, np.clip(ndi.gaussian_filter(a, t.kw["fat"]) * 2.1 - 0.12, 0, 1))
        if t.kw.get("boost"):
            a = np.clip(a * t.kw["boost"], 0, 1)
        base[y:y + h, x:x + w], al[y:y + h, x:x + w], own[y:y + h, x:x + w] = rgb, a, True
        d = detail(Tile(rgb, a), t.kw.get("sigma", 8))
        hgt[y:y + h, x:x + w] = d * t.kw.get("vein", vein)
        rn = t.kw.get("round", round_n)
        if rn:                                             # rounded cross-section for needles, strands and roots
            m = a > 0.45
            dist = ndi.distance_transform_edt(m)
            hh = ndi.gaussian_filter(np.sqrt(np.minimum(dist, 6)), 0.8)
            gy, gx = np.gradient(hh)
            nx[y:y + h, x:x + w], ny[y:y + h, x:x + w] = -gx * rn, gy * rn
        reg = dict(uv=[x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H], aspect=w / h)
        if t.kw["kind"] == "leaf":
            m = a > 0.35
            left, right = np.zeros(64), np.zeros(64)
            for j in range(64):
                r0, r1 = int(h * (1 - (j + 1) / 64)), max(int(h * (1 - j / 64)), int(h * (1 - (j + 1) / 64)) + 1)
                c = np.where(m[r0:r1].any(0))[0]
                if len(c):
                    left[j], right[j] = max(0, 0.5 - c.min() / w), max(0, (c.max() + 1) / w - 0.5)
            reg["left"], reg["right"] = [round(float(q), 4) for q in left], [round(float(q), 4) for q in right]
        else:                                              # disc seen from above
            m = a > 0.4
            yy, xx = np.nonzero(m)
            cx, cy = xx.mean() + 0.5, yy.mean() + 0.5
            ang = np.arctan2(cy - yy, xx - cx) % (2 * np.pi)
            rr = np.hypot(xx - cx, (cy - yy))
            b = (ang / (2 * np.pi) * 72).astype(int) % 72
            rad = np.array([rr[b == q].max() if (b == q).any() else 0 for q in range(72)])
            rad = np.where(rad == 0, np.median(rad), rad)
            reg["rad"] = [round(float(q / w), 4) for q in rad]
            reg["cen"] = [round(float(cx / w - 0.5), 4), round(float(0.5 - cy / h), 4)]
            reg["aspect"] = w / h
        regs[n] = reg
    # colour bleeding over the whole sheet for clean mip levels
    base = bleed(base, np.where(own, np.maximum(al, 0), 0) * 1.0, core=0.6, erode=0)
    g = base @ np.array([0.3, 0.55, 0.15], np.float32)
    base = np.clip((g[..., None] + (base - g[..., None]) * sat) * gain, 0, 1)
    if tint is not None:
        base = np.clip(base * np.array(tint, np.float32), 0, 1)
    gy, gx = np.gradient(ndi.gaussian_filter(hgt, 0.6))
    nx += -gx * 5.0 * nrm
    ny += gy * 5.0 * nrm
    lim = 0.75
    m = np.sqrt(nx**2 + ny**2)
    k = np.where(m > lim, lim / np.maximum(m, 1e-6), 1)
    nx, ny = nx * k, ny * k
    nz = 1 / np.sqrt(nx**2 + ny**2 + 1)
    N = np.stack([nx * nz, ny * nz, nz], -1) * 0.5 + 0.5
    rng = np.random.default_rng(1)
    cloud = ndi.gaussian_filter(rng.normal(size=(H, W)), 7) * 7 * 2
    ro = np.clip(rough - hgt * rough_var * 1.6 + cloud * rough_var * 0.35, 0.08, 1)
    oc = np.clip(1 + np.minimum(hgt, 0) * 1.4, 0.45, 1)
    orm = np.stack([oc, ro, np.zeros_like(ro)], -1)
    os.makedirs(OUT, exist_ok=True)

    def save(arr, kind):
        Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, f"{pid}_{kind}.png"), compress_level=3)
    save(np.dstack([base, np.maximum(al, min_alpha)]), "base")
    save(N, "normal")
    save(orm, "orm")
    json.dump(dict(size=list(size), reg=regs, age=ages), open(os.path.join(OUT, f"{pid}.json"), "w"))
    cov = [f"{n}:{int(regs[n]['uv'][2]*W - regs[n]['uv'][0]*W)}x{int((regs[n]['uv'][3]-regs[n]['uv'][1])*H)}" for n in regs]
    print(pid, " ".join(cov), flush=True)


def stem_strip(img, pts, hw, n=1024):
    """Straightened stem strip along the points (bottom to top), cropped inside the edges."""
    P = np.array(pts, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    t = np.linspace(s[-1], 0, n)
    X, Y = np.interp(t, s, P[:, 0]), np.interp(t, s, P[:, 1])
    W = int(hw * 2)
    xx = np.arange(W) + 0.5 - hw
    return np.stack([ndi.map_coordinates(img[..., i], [np.repeat(Y[:, None], W, 1), X[:, None] + xx[None]], order=1) for i in range(3)], -1)


def synth_stem(c0, c1, seed=0, w=56, h=1024, streak=0.12, nodes=0):
    """Fibrous stem between a lower and an upper colour, for plates that show no stem."""
    r = np.random.default_rng(seed)
    a = ndi.gaussian_filter(r.normal(size=(h, w)), (60, 0.8))
    a /= a.std()
    b = ndi.gaussian_filter(r.normal(size=(h, w)), (7, 2))
    b /= b.std()
    t = np.linspace(1, 0, h)[:, None, None]
    col = np.array(c0)[None, None] * (1 - t) + np.array(c1)[None, None] * t
    k = 1 + streak * a[..., None] + 0.05 * b[..., None]
    out = col * k
    for i in range(nodes):
        y = int((i + 0.5) / nodes * h)
        g = np.exp(-((np.arange(h) - y) / 4.0) ** 2)[:, None, None]
        out = out * (1 + 0.25 * g)
    return np.clip(out, 0, 1).astype(np.float32)


def round_top(img, cx, cy, rx, ry=None, ang=0.0, lo=0.045, hi=0.15, pad=1.06, poly=None, mask=None):
    """Square crop around a round leaf seen from above."""
    if poly is not None:
        from skimage.draw import polygon2mask
        m = polygon2mask(img.shape[:2], [(y, x) for x, y in poly]).astype(np.float32)
        img = img * ndi.gaussian_filter(m, 0.8)[..., None]
    if mask is not None:
        img = img * mask[..., None]
    r = int(rx * pad)
    c, s = np.cos(ang), np.sin(ang)
    g = np.arange(2 * r) + 0.5 - r
    X = cx + c * g[None] - s * g[:, None]
    Y = cy + s * g[None] + c * g[:, None]
    rgb = np.stack([ndi.map_coordinates(img[..., i], [Y, X], order=1, mode="constant") for i in range(3)], -1)
    a = matte(rgb, lo, hi)
    lab, n = ndi.label(a > 0.4)
    if n > 1:
        k = np.argmax(np.bincount(lab[lab > 0]))
        a = a * ndi.binary_dilation(lab == k, iterations=2)
    a = np.maximum(a, ndi.binary_fill_holes(a > 0.5))
    return Tile(bleed(rgb, a), a, kind="disc")


def underside(t, pale=(0.72, 0.80, 0.58), mixk=0.55, spots=0.12, seed=0, veins=0.4):
    """Lower side of a floating leaf: paler, spongy, with weaker veins."""
    r = np.random.default_rng(seed)
    H, W = t.a.shape
    soft = np.stack([ndi.gaussian_filter(t.rgb[..., i], 2.0) for i in range(3)], -1)
    rgb = soft + (t.rgb - soft) * veins
    n = ndi.gaussian_filter(r.normal(size=(H, W)), max(1.0, W / 110))
    n = n / n.std()
    pore = np.clip(n, -1.5, 1.5) * spots
    col = np.array(pale, np.float32)
    rgb = rgb * (1 - mixk) + col * mixk * (0.75 + 0.25 * soft.mean(2, keepdims=True) / max(soft.mean(), 1e-3))
    rgb = rgb * (1 + pore[..., None])
    kw = dict(t.kw)
    return Tile(np.clip(rgb, 0, 1).astype(np.float32), t.a.copy(), **kw)


def recolour(t, mul=(1, 1, 1), sat=1.0, gamma=1.0):
    g = t.rgb @ np.array([0.3, 0.55, 0.15], np.float32)
    c = g[..., None] + (t.rgb - g[..., None]) * sat
    return Tile(np.clip(np.clip(c, 0, 1) ** gamma * np.array(mul, np.float32), 0, 1), t.a, **t.kw)
