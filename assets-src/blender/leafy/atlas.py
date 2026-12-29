"""Builds the texture atlas (baseColor RGBA, normal, ORM) and the cell table of one plant from its recipe.
Usage: python atlas.py <species>|all
"""
import json
import sys
import zlib
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
import plate as P
import paint as A
from recipes import RECIPES

OUT = P.ROOT / "assets-src/renders/plants-leafy/atlas"
NST = 64  # outline stations per leaf


def leaf_cell(c, rng):
    src = P.load(c["plate"], **c.get("load", {}))
    img = src["img"].copy()
    rows = src["blade_rows"]
    if c.get("mirror"):
        img = img[:, ::-1]
    w = c.get("warp", {})
    img = A.warp(img, rng, width=c.get("width", 1.0), **{"amp": 0.02, **w})
    relief = A.lum(img[..., :3])
    if c.get("flat"):
        img = A.flatten(img, *c["flat"])
    img[..., :3] = A.grade(img[..., :3], **c.get("grade", {}))
    img = A.age(img, rng, **c.get("age", {}))
    return dict(img=img, relief=relief, blade=rows / img.shape[0], attach=src["attach"], petw=src["petw"], kind="leaf")


def ribbon_cell(c, rng):
    """A long strap leaf made from a blade segment, repeated by mirroring, with a shaped tip and a pale base."""
    src = P.load(c["plate"], **c.get("load", {}))["img"]
    h, w = c["px"][1], c["px"][0]
    body = src[int(src.shape[0] * 0.12):int(src.shape[0] * 0.86)]
    l = np.array([np.nonzero(r > 0.6)[0][[0, -1]] if (r > 0.6).any() else (0, len(r) - 1) for r in body[..., 3]], float)
    sc = c.get("along", 1.0) * w / np.median(l[:, 1] - l[:, 0])
    rows = np.abs((np.arange(h) / sc + rng.uniform(0, body.shape[0])) % (2 * body.shape[0]) - body.shape[0]).clip(0, body.shape[0] - 1)
    t = np.linspace(0.02, 0.98, w)
    if c.get("mirror"):
        t = t[::-1]
    ll, rr = np.interp(rows, np.arange(len(l)), ndi.gaussian_filter1d(l[:, 0], 6)), np.interp(rows, np.arange(len(l)), ndi.gaussian_filter1d(l[:, 1], 6))
    xx = ll[:, None] + (rr - ll)[:, None] * t[None]
    yy = np.repeat(rows[:, None], w, 1)
    rgb = np.stack([ndi.map_coordinates(body[..., k], [yy, xx], order=1, mode="nearest") for k in range(3)], -1)
    rgb = A.grade(rgb, **c.get("grade", {}))
    v = np.linspace(0, 1, h)  # 0 at the tip
    lo = A.noise((h, w), h * 0.09, rng, 3)
    k = np.clip((v - 0.86) / 0.14, 0, 1)[:, None, None] ** 1.4 * c.get("pale", 0.7)
    rgb = rgb * (1 - k) + np.array([0.72, 0.76, 0.52]) * k
    k = (np.clip(1 - v / c.get("tip_len", 0.25), 0, 1)[:, None] * c.get("tip_amt", 0.4) * (0.8 + 0.4 * lo)).clip(0, 1)[..., None]
    rgb = rgb * (1 - k) + np.array(c.get("tip_col", (0.30, 0.17, 0.08))) * k
    rgb = rgb * (1 + 0.10 * lo[..., None])
    u = np.linspace(-1, 1, w)
    # Outline: `tip` is the length of the taper in widths, `sharp` its power, `base` narrows towards the crown.
    y = np.arange(h) / w
    half = np.where(y < c["tip"], (np.clip(y / c["tip"], 0, 1)) ** c.get("sharp", 0.5), 1.0)
    half = half * (1 - c.get("base", 0.3) * np.clip((v - 0.45) / 0.55, 0, 1) ** 1.5)
    half = half * (1 + 0.03 * A.noise((h, 1), w * 3.0, rng, 2)[:, 0]).clip(0, 1.0)
    a = np.clip((half[:, None] * 0.985 - np.abs(u)[None]) * w / 2 / 1.2 + 0.5, 0, 1)
    a[0] = 0
    img = np.concatenate([rgb.clip(0, 1), a[..., None]], -1).astype(np.float32)
    img = A.age(img, rng, **c.get("age", {}))
    return dict(img=img, blade=1.0, attach=0.0, petw=0.01, kind="leaf")


def strip_cell(c, rng):
    """Opaque strip for tubes: u runs around half the circumference (mirrored on the other half), v along the tube."""
    w, h = c["px"]
    if c["strip"] == "petiole":
        src = P.load(c["plate"], **c.get("load", {}))["petiole"]
        rgb = A.resize(src, w, h)
    elif c["strip"] == "plate":
        src = P.load(c["plate"], midrib=False, base_frac=0.02, **c.get("load", {}))["img"]
        y0, y1 = int(src.shape[0] * 0.05), int(src.shape[0] * 0.95)
        body = src[y0:y1]
        t = np.linspace(-0.86, 0.86, w)
        rows = np.linspace(0, body.shape[0] - 1, h)
        l = np.array([np.nonzero(r > 0.6)[0][[0, -1]] for r in body[..., 3]], float)
        l0, r0 = np.interp(rows, np.arange(len(l)), ndi.gaussian_filter1d(l[:, 0], 9)), np.interp(rows, np.arange(len(l)), ndi.gaussian_filter1d(l[:, 1], 9))
        xx = (l0 + r0)[:, None] / 2 + (r0 - l0)[:, None] / 2 * t[None]
        rgb = np.stack([ndi.map_coordinates(body[..., k], [np.repeat(rows[:, None], w, 1), xx], order=1, mode="nearest") for k in range(3)], -1)
    elif c["strip"] == "tuber":  # smooth, waxy green storage root with a paler tip and faint freckles
        n = A.noise((h, w), 60, rng, 4)
        f = np.clip(A.noise((h, w), 5, rng, 2) - 0.7, 0, 1)
        v = np.linspace(0, 1, h)[:, None]
        base = np.array([0.33, 0.45, 0.12]) * (1 + 0.16 * n)[..., None]
        k = np.clip(1 - v / 0.16, 0, 1)[..., None] ** 1.5 * 0.6
        base = base * (1 - k) + np.array([0.60, 0.62, 0.28]) * k
        k = np.clip((v - 0.62) / 0.38, 0, 1)[..., None] * (0.5 + 0.3 * n[..., None])
        base = base * (1 - k) + np.array([0.30, 0.20, 0.09]) * k
        st = np.clip(A.noise((h, w), 34, rng, 4) * 0.9 + 0.35 * v - 0.25, 0, 1)[..., None] * 0.55  # sediment and age stains
        base = base * (1 - st) + np.array([0.25, 0.20, 0.09]) * st
        rgb = base * (1 - 0.45 * f[..., None]) * (1 + 0.05 * ndi.gaussian_filter(rng.standard_normal((h, w)), (9, 0.8))[..., None] * 6)
    else:  # root: fibrous brown, with fine lengthwise streaks
        n = A.noise((h, w), 26, rng, 4)
        st = ndi.gaussian_filter(rng.standard_normal((h, w)), (14, 0.7))
        st = st / st.std()
        base = np.array(c.get("col", (0.34, 0.25, 0.15)))
        rgb = base * (1 + 0.22 * n + 0.13 * st)[..., None]
        rgb = rgb + np.array([0.02, 0.05, 0.0]) * np.clip(n, 0, 1)[..., None]
    rgb = A.grade(np.asarray(rgb, np.float32).clip(0, 1), **c.get("grade", {}))
    img = np.concatenate([rgb, np.ones((h, w, 1))], -1).astype(np.float32)
    return dict(img=img, blade=1.0, attach=0.0, petw=0.0, kind="strip")


def pack(sizes, W, H, pad):
    """Skyline bottom-left packing; returns positions or None."""
    sky = [(0, 0, W)]
    pos = [None] * len(sizes)
    for i in sorted(range(len(sizes)), key=lambda k: (-sizes[k][1], -sizes[k][0])):
        w, h = sizes[i][0] + pad, sizes[i][1] + pad
        best = None
        for j in range(len(sky)):
            x = sky[j][0]
            if x + w > W + pad:
                continue
            y, rem, k = 0, w, j
            while rem > 0 and k < len(sky):
                y = max(y, sky[k][1])
                rem -= sky[k][2]
                k += 1
            if y + h <= H + pad and (best is None or y + h < best[0]):
                best = (y + h, x, y)
        if best is None:
            return None
        _, x, y = best
        pos[i] = (x, y)
        new = []
        for (sx, sy, sw) in sky:
            if sx + sw <= x or sx >= x + w:
                new.append((sx, sy, sw))
                continue
            if sx < x:
                new.append((sx, sy, x - sx))
            if sx + sw > x + w:
                new.append((x + w, sy, sx + sw - x - w))
        new.append((x, y + h, w))
        sky = sorted(new)
    return pos


def outline(alpha, blade):
    """Half widths left and right of the centre column at NST stations from base (s=0) to tip (s=1), in rows."""
    h, w = alpha.shape
    c = (w - 1) / 2
    n = int(round(blade * h))
    L, R = np.zeros(NST), np.zeros(NST)
    edges = np.linspace(0, n, NST + 1)
    lft, rgt = np.zeros(h), np.zeros(h)
    for y in range(h):
        q = np.nonzero(alpha[y] > 0.12)[0]
        if len(q):
            lft[y], rgt[y] = max(c - q[0], 0), max(q[-1] - c, 0)
    for i in range(NST):
        s = n - (i / (NST - 1)) * n
        a, b = int(max(0, s - n / NST)), int(min(h, s + n / NST + 1))
        L[i], R[i] = lft[a:b].max(), rgt[a:b].max()
    return (L / n).tolist(), (R / n).tolist()


def build(sid):
    rec = RECIPES[sid]
    W, H = rec["size"]
    OUT.joinpath(sid).mkdir(parents=True, exist_ok=True)
    cells = []
    for i, c in enumerate(rec["cells"]):
        rng = np.random.default_rng(zlib.crc32(f"{sid}/{c['name']}".encode()))
        f = ribbon_cell if c.get("ribbon") else strip_cell if c.get("strip") else leaf_cell
        r = f({"flat": rec.get("flat"), **c}, rng)
        r.update(name=c["name"], spec=c)
        cells.append(r)
    pad = max(6, W // 170)
    # Leaves share one scale (rows per blade length times their weight); strips and ribbons keep their pixel size.
    lo, hi, best = 0.05, 3.0, None
    for _ in range(22):
        k = (lo + hi) / 2
        sizes = []
        for r in cells:
            h, w = r["img"].shape[:2]
            if r["spec"].get("px"):
                sizes.append((w, h))
            else:
                q = k * 1000 / h * r["spec"].get("scale", 1.0)
                sizes.append((max(8, int(round(w * q))) | 1, max(8, int(round(h * q)))))
        p = pack(sizes, W - 2 * pad, H - 2 * pad, pad)
        if p:
            best, lo = (sizes, p, k), k
        else:
            hi = k
    if not best:
        raise SystemExit(f"{sid}: atlas does not fit")
    sizes, pos, k = best
    H = min(H, -(-(max(p[1] + q[1] for p, q in zip(pos, sizes)) + 2 * pad) // 64) * 64)  # trim unused rows
    rgb = np.zeros((H, W, 3), np.float32)
    al = np.zeros((H, W), np.float32)
    nrm = np.zeros((H, W, 3), np.float32) + np.array([0.5, 0.5, 1.0], np.float32)
    orm = np.zeros((H, W, 3), np.float32) + np.array([1.0, 0.5, 0.0], np.float32)
    own = np.zeros((H, W), bool)
    table = {}
    for r, (w, h), (x, y) in zip(cells, sizes, pos):
        x, y = x + pad, y + pad
        im = A.resize(r["img"], w, h) if (h, w) != r["img"].shape[:2] else r["img"]
        a = im[..., 3]
        solid = a > 0.6
        im = np.concatenate([P.bleed(im[..., :3], solid) if not solid.all() else im[..., :3], a[..., None]], -1)
        mp = {**rec.get("maps", {}), **r["spec"].get("maps", {})}
        rel = r.get("relief")
        if rel is not None:
            rel = np.asarray(Image.fromarray(rel.astype(np.float32)).resize((w, h), Image.LANCZOS))
        n, o = A.maps(im, rel, px=max(0.6, h / 1000) if r["kind"] == "leaf" and not r["spec"].get("px") else 0.7, **mp)
        # The straightened source looks "up" the leaf, so +Y of the tangent frame is towards the tip.
        rgb[y:y + h, x:x + w], al[y:y + h, x:x + w] = im[..., :3], a
        nrm[y:y + h, x:x + w], orm[y:y + h, x:x + w] = n, o
        own[y:y + h, x:x + w] = True
        bl = r["blade"]
        cell = dict(kind=r["kind"], tags=r["spec"].get("tags", []), blade=bl, attach=r["attach"], petw=r["petw"],
                    x0=x / W, x1=(x + w) / W, y0=y / H, y1=(y + h) / H, w=w, h=h)
        if r["kind"] == "leaf":
            cell["L"], cell["R"] = outline(a, bl)
        table[r["name"]] = cell
    idx = ndi.distance_transform_edt(~own, return_distances=False, return_indices=True)
    rgb, nrm, orm = rgb[tuple(idx)], nrm[tuple(idx)], orm[tuple(idx)]
    to8 = lambda q: (q * 255 + 0.5).clip(0, 255).astype(np.uint8)
    base = Image.fromarray(np.dstack([to8(rgb), to8(al)]), "RGBA")
    d = OUT / sid
    base.save(d / "base.webp", quality=90, alpha_quality=95, method=5, exact=True)
    base.save(d / "base.png")
    ns = rec.get("normal_size", W // 2)
    nn = Image.fromarray(to8(nrm))
    nn.resize((ns, ns * H // W), Image.LANCZOS).save(d / "normal.webp", quality=90, method=5)
    os_ = rec.get("orm_size", W // 2)
    Image.fromarray(to8(orm)).resize((os_, os_ * H // W), Image.LANCZOS).save(d / "orm.webp", quality=88, method=5)
    (d / "cells.json").write_text(json.dumps(table))
    kb = {n: (d / f"{n}.webp").stat().st_size // 1024 for n in ("base", "normal", "orm")}
    print(sid, f"{W}x{H} leaf rows {int(k * 1000)}", kb)


if __name__ == "__main__":
    ids = list(RECIPES) if sys.argv[1] == "all" else sys.argv[1:]
    for s in ids:
        build(s)
