"""Embedded textures of the study: book atlas, rug, engraving, globe map, garden view, clock dial, velvet.
Run with the system Python:  python study_textures.py"""
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi
from roomtex import *

OUT = ROOT / "assets-src/renders/study/tex"

# raised bands of the scanned spines, in pixels from the top of the 1024 px plate
BANDS_A = [(178, 312, 453, 605, 760), (162, 300, 447, 603, 758), (173, 311, 455, 605, 760), (172, 309, 452, 604, 760),
           (175, 311, 455, 605, 760), (172, 310, 453, 603, 760), (178, 312, 460, 614, 765), (188, 310, 462, 620, 768),
           (172, 309, 455, 605, 760), (172, 309, 453, 607, 762), (180, 312, 455, 607, 762), (170, 308, 452, 605, 760),
           (172, 310, 452, 605, 758), (181, 310, 458, 606, 762), (175, 312, 453, 606, 762), (180, 300, 448, 608, 760)]
BANDS_B = {6: (197, 338, 475, 622, 754), 10: (187, 325, 470, 617, 767)}


def spines(name):
    """Cut the single spines out of a plate with a white background."""
    a = load(ROOMS / f"{name}.png")
    fg = (a.min(-1) < .90)
    fg = ndi.binary_opening(ndi.binary_closing(fg, iterations=2), iterations=2)
    cols = fg[60:960].mean(0) > .5
    lab, n = ndi.label(cols)
    out = []
    for s in ndi.find_objects(lab):
        x0, x1 = s[0].start, s[0].stop
        if x1 - x0 < 30:
            continue
        rows = np.nonzero(fg[:, x0 + 6:x1 - 6].mean(1) > .55)[0]
        y0, y1 = rows[0], rows[-1] + 1
        # straighten the soft silhouette: stretch every row to its own left and right edge
        w = x1 - x0
        cut = np.zeros((y1 - y0, w, 3), np.float32)
        m = ndi.binary_fill_holes(fg[y0:y1, x0:x1])
        L = np.array([np.argmax(r) if r.any() else 0 for r in m], float)
        R = np.array([w - 1 - np.argmax(r[::-1]) if r.any() else w - 1 for r in m], float)
        L, R = ndi.maximum_filter1d(L, 5) + 2.5, ndi.minimum_filter1d(R, 5) - 2.5
        L[L > w * .3], R[R < w * .7] = 4, w - 5
        for j in range(y1 - y0):
            xs = np.linspace(L[j], R[j], w)
            for c in range(3):
                cut[j, :, c] = np.interp(xs, np.arange(w), a[y0 + j, x0:x1, c])
        out.append((cut[3:-3], y0 + 3, y1 - 3))
    print(name, len(out), "spines")
    return out


def books():
    """2048 atlas. Upper 1920 rows: two rows of spines with a strip of matching cover leather, last rows: page edges."""
    S = 2048
    alb, hgt = np.full((S, S, 3), .25, np.float32), np.zeros((S, S), np.float32)
    rough = np.full((S, S), .6, np.float32)
    meta = {"spines": []}
    grain = fbm(S, S, 3.2, 3, 5)
    leather = load(ROOT / "assets-src/plates/materials/tan-leather.png")
    leather = np.tile(lum(leather) / lum(leather).mean(), (2, 2))
    y_top = 0
    RH = 890
    for name, bands in (("study-spines-a", dict(enumerate(BANDS_A))), ("study-spines-b", BANDS_B)):
        items = spines(name)
        cover = 0
        pad = 4
        tot = sum(c.shape[1] for c, *_ in items)
        k = (S - len(items) * (cover + 3 * pad) - pad) / tot
        x = pad
        for i, (c, y0, y1) in enumerate(items):
            w = int(c.shape[1] * k)
            t = resize(c, w, RH)
            # the scan carries a little baked roundness: flatten the left to right shading, keep the wear
            prof = ndi.gaussian_filter1d(np.median(lum(t), 0), w * .06, mode="nearest")
            t = t * np.clip((np.median(prof) / np.maximum(prof, .02)), .8, 1.35)[None, :, None] ** .6
            ys = slice(y_top + pad, y_top + pad + RH)
            xs = slice(x, x + w)
            alb[ys, xs] = t
            alb[ys, x - 3:x] = t[:, :1]
            alb[ys, x + w:x + w + 3] = t[:, -1:]
            l = lum(t)
            h = (l - ndi.gaussian_filter(l, 5)) * 5.0
            yy = np.arange(RH)
            bl = []
            for b in bands.get(i, ()):
                c0 = (b - y0) / (y1 - y0) * RH
                u = (yy - c0) / 13
                h += (np.sqrt(np.clip(1 - u ** 2, 0, 1)) * 7.0)[:, None]
                bl.append(round(1 - c0 / RH, 4))
            hgt[ys, xs] = h
            sat = t.max(-1) - t.min(-1)
            gilt = np.clip((l - ndi.gaussian_filter(l, 12)) * 4, 0, 1) * (sat > .22) * (t[..., 0] > .45)
            cloth = i in () or (name.endswith("b") and i in (0, 1, 2, 11, 12, 16, 17))
            rough[ys, xs] = np.clip((.86 if cloth else .52) - gilt * .24 + (l - ndi.gaussian_filter(l, 8)) * .35, .24, .95)
            med = np.median(t[RH // 2:RH - 60].reshape(-1, 3), 0) * .95
            m = 2.0
            v = lambda q: 1 - q / S
            meta["spines"].append({"uv": [(x + m) / S, v(y_top + pad + RH - m), (x + w - m) / S, v(y_top + pad + m)],
                                   "board": [round(float(q) ** 2.2, 4) for q in med],
                                   "aspect": round(c.shape[1] / c.shape[0] * 1.35, 4), "bands": sorted(bl)})
            x += w + cover + 3 * pad
        y_top += RH + 2 * pad
    # page block seen from above: fine irregular leaves, foxed towards the edges
    # neutral board leather, coloured per book through vertex colours: base value .62 (linear)
    B = 170
    b0 = y_top + 4
    g = leather[200:200 + B, :S - 8] if leather.shape[1] >= S - 8 else np.tile(leather, (1, 2))[200:200 + B, :S - 8]
    g = np.clip(1 + (g - ndi.gaussian_filter(g, 24)) * .55 + .05 * grain[b0:b0 + B, 4:S - 4], .5, 1.4)
    alb[b0:b0 + B, 4:S - 4] = (np.clip(.62 * g, 0, 1) ** (1 / 2.2))[..., None]
    hgt[b0:b0 + B, 4:S - 4] = (g - 1) * 5
    rough[b0:b0 + B, 4:S - 4] = .62
    meta["boards"] = [8 / S, 1 - (b0 + B - 4) / S, (S - 8) / S, 1 - (b0 + 4) / S]
    meta["board_base"] = .62
    y0 = b0 + B + 6
    r = np.random.default_rng(3)
    n = S - 16
    leaf = ndi.gaussian_filter1d(r.normal(0, 1, n), .7) * .055 + ndi.gaussian_filter1d(r.normal(0, 1, n), 14) * .5
    H = S - y0 - 6
    p = np.array([.66, .55, .40]) * (1 + leaf)[None, :, None] * (1 + .05 * fbm(H, n, 9, 3, 8))[..., None]
    alb[y0:y0 + H, 8:8 + n] = p
    hgt[y0:y0 + H, 8:8 + n] = (leaf * 9)[None]
    rough[y0:y0 + H, 8:8 + n] = .92
    meta["pages"] = [10 / S, 1 - (y0 + H - 4) / S, 700 / S, 1 - (y0 + 4) / S]
    ao = np.ones((S, S), np.float32)
    save(OUT / "books-albedo.webp", alb, 91)
    save(OUT / "books-normal.webp", normal_map(hgt, 1.1), 80)
    save(OUT / "books-orm.webp", orm(rough, None, ao), 86)
    (OUT / "books.json").write_text(json.dumps(meta))


def rug():
    """Whole Heriz rug, enlarged with a real knot structure instead of a blurry upscale."""
    W, H = 3072, 2048
    a = load(ROOMS / "study-rug.png")
    a = resize(a, W, H)
    # hand knotting: wobble the drawing a little, then quantise the edges to knots of 3 px (about 2.6 mm)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx, dy = fbm(H, W, 26, 2, 1) * 1.6, fbm(H, W, 26, 2, 2) * 1.6
    kx, ky = np.floor((xx + dx) / 3) * 3 + 1, np.floor((yy + dy) / 4) * 4 + 2
    k = np.stack([ndi.map_coordinates(a[..., c], [ky, kx], order=1, mode="nearest") for c in range(3)], -1)
    a = a * .45 + k * .55
    r = np.random.default_rng(4)
    kn = r.normal(0, 1, (H // 4 + 2, W // 3 + 2)).astype(np.float32)
    knot = kn[(ky // 4).astype(int).clip(0, H // 4 + 1), (kx // 3).astype(int).clip(0, W // 3 + 1)]
    weft = .5 + .5 * np.cos((yy + dy) / 4 * 2 * np.pi)
    warp = .5 + .5 * np.cos((xx + dx) / 3 * 2 * np.pi)
    # abrash: horizontal dye steps across the rug length, plus dust and wear that lift the dark dyes
    ab = ndi.gaussian_filter1d(r.normal(0, 1, W), 40)
    ab = ab / ab.std() * .045
    wear = np.clip(fbm(H, W, 110, 4, 6) * .5 + .15, 0, 1)
    a = a * (1 + knot * .055 + ab[None])[..., None] * (.90 + .10 * weft * warp)[..., None]
    g = lum(a)[..., None]
    a = g + (a - g) * (.70 - .14 * wear[..., None])
    a = a * (1 - .10 * wear[..., None]) + np.array([.55, .44, .33]) * .085 * wear[..., None]
    a = a * np.array([.84, .83, .74])
    save(OUT / "rug-albedo.webp", a, 88)
    h = (weft * .9 + warp * .45 + knot * .35) * (1 - .5 * wear) + fbm(H, W, 14, 2, 9) * .5
    save(OUT / "rug-normal.webp", normal_map(h, 1.5), 58)


def globe():
    a = load(ROOMS / "study-globe-map.png")[37:995, 34:1503]
    a = resize(a, 2048, 1024)
    # keep the seam closed and the poles quiet
    w = 24
    t = np.linspace(0, .5, w)[None, :, None]
    l, r = a[:, :w].copy(), a[:, -w:].copy()
    a[:, :w] = l * (.5 + t) + r[:, ::-1] * (.5 - t)
    a[:, -w:] = r * (1 - t) + l[:, ::-1] * t
    for s in (slice(0, 40), slice(1024 - 40, 1024)):
        a[s] = a[s] * .35 + a[s].mean(1, keepdims=True) * .65
    pat = np.clip(.5 + .22 * fbm(1024, 2048, 60, 4, 3), 0, 1)[..., None]
    a = a * np.array([.92, .86, .74]) * (1 - .22 * pat)
    save(OUT / "globe-albedo.webp", a, 90)


def engraving():
    a = load(ROOMS / "study-engraving.png")[14:1522, 14:1010]
    save(OUT / "engraving-albedo.webp", a * np.array([.93, .91, .87]), 91)


def view():
    a = load(ROOMS / "study-window-view.png")
    a = np.stack([ndi.gaussian_filter(a[..., c], 6) for c in range(3)], -1)
    save(OUT / "window-view-albedo.webp", resize(a, 683, 1024), 88)


def velvet():
    """Cotton velvet in tobacco gold: short crushed pile, faint vertical wales. Tileable, 0.4 m."""
    S = 1024
    n1, n2, n3 = fbm(S, S, 46, 4, 11), fbm(S, S, 5, 3, 12), np.random.default_rng(13).normal(0, 1, (S, S))
    fine = ndi.gaussian_filter(n3, (1.6, .6), mode="wrap")
    fine /= fine.std()
    base = np.array([.50, .385, .19])
    a = base * (1 + .022 * n1 + .03 * n2 + .07 * fine)[..., None]
    save(OUT / "velvet-albedo.webp", a, 88)
    save(OUT / "velvet-normal.webp", normal_map(n1 * 1.6 + n2 * .7 + fine * .45, .8, True), 84)


def dial():
    """Break-arch brass dial, 340 x 400 mm: silvered chapter ring, matted centre, cast spandrels, painted moon."""
    K = 4
    W, H = 340 * K, 400 * K
    cx, cy, R = W / 2, H - 137 * K, 121 * K
    brass = load(ROOT / "assets-src/plates/materials/aged-brass.png")
    brass = np.tile(brass, (2, 2, 1))[:H, :W]
    brass = np.array([.66, .47, .20]) * (lum(brass) / lum(brass).mean())[..., None] ** .55
    im = Image.fromarray((np.clip(brass, 0, 1) * 255).astype(np.uint8))
    hg = Image.new("L", (W, H), 90)
    d, e = ImageDraw.Draw(im), ImageDraw.Draw(hg)
    font = lambda s: ImageFont.truetype("C:/Windows/Fonts/times.ttf", s)
    circ = lambda dr, r, f, x=cx, y=cy, **k: dr.ellipse((x - r, y - r, x + r, y + r), fill=f, **k)
    ink = (28, 24, 20)
    import math
    # painted moon disc in the arch, drawn first
    r = np.random.default_rng(5)
    mx, my = cx, 116 * K
    circ(d, 104 * K, (20, 33, 54), mx, my)
    for _ in range(60):
        x, y = mx + r.uniform(-96, 96) * K, my + r.uniform(-84, 6) * K
        circ(d, r.uniform(.7, 1.5) * K, (206, 172, 92), x, y)
    circ(d, 27 * K, (216, 194, 146), mx - 22 * K, my - 34 * K)
    for sx in (-1, 1):
        circ(d, 34 * K, (116, 100, 62), mx + sx * 74 * K, my + 14 * K)
        circ(e, 34 * K, 150, mx + sx * 74 * K, my + 14 * K)
    d.rectangle((0, 126 * K, W, H), fill=None)
    im.paste(Image.fromarray((np.clip(brass, 0, 1) * 255).astype(np.uint8)).crop((0, 127 * K, W, H)), (0, 127 * K))
    d.rectangle((0, 126 * K, W, 129 * K), fill=(120, 84, 34))
    circ(d, R, (190, 186, 172)); circ(e, R, 150)
    circ(d, R * .655, (128, 92, 40)); circ(e, R * .655, 80)
    for i in range(60):
        a = math.radians(i * 6)
        p = lambda r: (cx + r * math.sin(a), cy - r * math.cos(a))
        d.line([p(R * .955), p(R * .925)], fill=ink, width=K if i % 5 else K * 2)
    for q in (.96, .92, .67):
        d.ellipse((cx - R * q, cy - R * q, cx + R * q, cy + R * q), outline=ink, width=2)
    for i, s in enumerate(["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"]):
        t = Image.new("L", (56 * K, 40 * K), 0)
        ImageDraw.Draw(t).text((28 * K, 20 * K), s, fill=255, font=font(26 * K), anchor="mm", stroke_width=2)
        t = t.rotate(-i * 30, expand=True, resample=Image.BICUBIC)
        a = math.radians(i * 30)
        x, y = cx + R * .795 * math.sin(a), cy - R * .795 * math.cos(a)
        im.paste(ink, (int(x - t.width / 2), int(y - t.height / 2)), t)
    # engraved scrolls in the matted centre and cast corner spandrels
    for q in range(4):
        sx, sy = (-1, 1)[q % 2], (-1, 1)[q // 2]
        for k in range(7):
            t = np.linspace(0, 1, 60)
            a0 = math.radians(45 + (k - 3) * 9)
            L = 34 * K * (1 - abs(k - 3) * .12)
            ox, oy = cx + sx * 146 * K, cy + sy * 122 * K
            cur = (k - 3) * .5
            px = ox - sx * L * t * np.cos(a0 + cur * t)
            py = oy - sy * L * t * np.sin(a0 + cur * t)
            for x, y, u in zip(px, py, t):
                rr = (4.6 * (1 - u) + 1.2) * K
                e.ellipse((x - rr, y - rr, x + rr, y + rr), fill=int(140 + 100 * (1 - u)))
    for i in range(26):
        a, rr = i * 2.399, R * .60 * math.sqrt((i + .5) / 26)
        x, y = cx + rr * math.cos(a), cy + rr * math.sin(a)
        d.arc((x - 9 * K, y - 9 * K, x + 9 * K, y + 9 * K), int(math.degrees(a)), int(math.degrees(a)) + 230, fill=(74, 50, 20), width=3)
        e.arc((x - 9 * K, y - 9 * K, x + 9 * K, y + 9 * K), int(math.degrees(a)), int(math.degrees(a)) + 230, fill=30, width=3)
    a = np.asarray(im, np.float32) / 255
    h = ndi.gaussian_filter(np.asarray(hg, np.float32) / 255, 1.5)
    sil = np.zeros((H, W), np.float32)
    age = np.clip(.5 + .25 * fbm(H, W, 40, 4, 21), 0, 1)
    a = np.clip(a * (1 - .28 * age[..., None]) * (.75 + .5 * h[..., None]), 0, 1)
    a = resize(a, 1024, int(1024 * H / W))
    h = resize(h, 1024, a.shape[0])
    save(OUT / "dial-albedo.webp", a, 91)
    save(OUT / "dial-normal.webp", normal_map(h * 16, .9), 88)


def mahogany():
    """Straight grained mahogany for frames and mouldings: the photographed grain of the walnut plate, recoloured with
    the palette of mat:mahogany-antique so that frames and flame panels match. Tileable, 0.6 m."""
    M = ROOT / "public/assets/materials"
    g = lum(load(M / "walnut/albedo.webp") ** 2.2)
    S = g.shape[0]
    flame = load(M / "mahogany-antique/albedo.webp") ** 2.2
    # remove the plank to plank steps, keep fibre, pores and soft cathedrals
    g = g / ndi.gaussian_filter(g, (S * .20, S * .030), mode="wrap")
    rank = np.argsort(np.argsort(g.ravel())).reshape(g.shape) / g.size
    fl = lum(flame)
    o = np.argsort(fl.ravel())
    pal = flame.reshape(-1, 3)[o]
    pal = np.stack([ndi.gaussian_filter1d(pal[:, c], len(pal) * .02, mode="nearest") for c in range(3)], -1)
    t = .20 + .52 * ndi.gaussian_filter(rank, (1.2, .5), mode="wrap") + .06 * fbm(S, S, 70, 3, 18)
    col = pal[(np.clip(t, 0, 1) * (len(pal) - 1)).astype(int)]
    l = lum(col)[..., None]
    col = (l + (col - l) * .80) * np.array([.90, .96, 1.04])
    save(OUT / "mahogany-albedo.webp", np.clip(col, 0, 1) ** (1 / 2.2), 90)
    h = ndi.gaussian_filter(g, (2, .6), mode="wrap")
    save(OUT / "mahogany-normal.webp", normal_map((h - h.mean()) * 2.2 + fbm(S, S, 60, 3, 18) * 1.1, .55, True), 86)
    pore = np.clip((ndi.gaussian_filter(g, 6, mode="wrap") - g) * 1.2, 0, 1)
    save(OUT / "mahogany-orm.webp", orm(np.clip(.32 + .04 * fbm(S, S, 60, 3, 18) + .35 * pore, .2, .8).astype(np.float32)), 84)


def flame():
    """Calmer, larger flame veneer for the fielded panels: the shared flame mahogany with an aged, evened out finish."""
    M = ROOT / "public/assets/materials/mahogany-antique"
    a = load(M / "albedo.webp") ** 2.2
    S = a.shape[0]
    m = a.mean((0, 1))
    l = lum(a) / lum(a).mean()
    soft = l / ndi.gaussian_filter(l, S * .16, mode="wrap") ** .5
    k = np.clip(soft, .05, 4) ** .58
    col = m * k[..., None] * np.stack([np.ones_like(k), k ** .16, k ** .10], -1)
    g = lum(col)[..., None]
    col = (g + (col - g) * .82) * np.array([.92, .97, 1.04]) * (1 + .07 * fbm(S, S, 90, 3, 31))[..., None]
    save(OUT / "flame-albedo.webp", np.clip(col, 0, 1) ** (1 / 2.2), 90)


def leather():
    """Cognac hide for the club chair: the shared leather plate with calmer creases and a worn, waxed patina. 0.5 m tile."""
    a = load(ROOT / "public/assets/materials/tan-leather/albedo.webp") ** 2.2
    S = a.shape[0]
    l = lum(a)
    m = a.mean((0, 1))
    low = ndi.gaussian_filter(l, S * .05, mode="wrap")
    d = np.clip(l / low, .3, 3)
    k = np.where(d > 1, 1 + (d - 1) * .30, d ** .8)
    pat = fbm(S, S, 95, 4, 41)
    k = k * (1 + .13 * pat)
    col = m * k[..., None] * np.stack([np.ones_like(k), k ** .18, k ** .12], -1) * np.array([.92, .98, 1.0])
    save(OUT / "leather-albedo.webp", np.clip(col, 0, 1) ** (1 / 2.2), 90)
    h = -(d - 1) * 3.2 + fbm(S, S, 4, 2, 42) * .45 + pat * 1.5
    save(OUT / "leather-normal.webp", normal_map(h, .9, True), 78)
    save(OUT / "leather-orm.webp", orm(np.clip(.44 + .10 * (d - 1) - .05 * pat, .25, .8).astype(np.float32)), 84)


if __name__ == "__main__":
    import sys
    for f in (sys.argv[1:] or ["books", "rug", "globe", "engraving", "view", "velvet", "dial", "mahogany", "flame", "leather"]):
        globals()[f]()
