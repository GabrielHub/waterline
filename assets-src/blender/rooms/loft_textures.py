"""Embedded textures and texture measurements of the brick loft. Run with the system Python before loft.py:
    python rooms/loft_textures.py [bricks brick whitebrick door mortar leaf clock cognac galvanised linen wool covers print_ rug view records books]"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage as ndi
from scipy.signal import find_peaks
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from roomtex import *

OUT = ROOT / "assets-src/renders/loft/tex"
PLATE = ROOT / "assets-src/plates/loft"
MAT = ROOT / "public/assets/materials"
lin = lambda a: np.clip(a, 0, 1) ** 2.2
srgb = lambda a: np.clip(a, 0, 1) ** (1 / 2.2)


def brick_boxes():
    """Bricks of the shared old-brick texture as (row, x0, x1, y0, y1) in pixels. x may run past the right edge."""
    a = load(MAT / "old-brick/albedo.webp")
    S = a.shape[0]
    dirt = a[..., 1] - .25 * (a[..., 0] - a[..., 1])                 # mortar is pale, bricks are red
    rows = ndi.gaussian_filter1d(dirt.mean(1), 4, mode="wrap")
    p, _ = find_peaks(np.r_[rows, rows[:60]], distance=60)
    p = np.unique(p % S)
    out = []
    for i, y in enumerate(p):
        y2 = p[(i + 1) % len(p)] + (S if i == len(p) - 1 else 0)
        yy = np.arange(y + 12, y2 - 12) % S
        c = ndi.gaussian_filter1d(np.percentile(dirt[yy], 30, axis=0), 3, mode="wrap")
        c = np.r_[c, c]
        q, pr = find_peaks(c, distance=150, prominence=.08)
        q = q[(q >= S * .5) & (q < S * 1.5)]
        q = np.r_[q, q[0] + S]
        for x0, x1 in zip(q, q[1:]):
            out.append((i, int(x0 % S), int(x0 % S + x1 - x0), int(y), int(y2)))
    return a, dirt, out


def bricks():
    """Outline of every brick in the shared texture, so that the wall can be laid from real bricks with real joints."""
    a, dirt, boxes = brick_boxes()
    S = a.shape[0]
    d = np.tile(ndi.gaussian_filter(dirt, 1.6, mode="wrap"), (2, 2))
    out, dbg = [], Image.fromarray((np.tile(a, (2, 2, 1)) * 255).astype(np.uint8))
    dr = ImageDraw.Draw(dbg)
    for i, x0, x1, y0, y1 in boxes:
        core = np.median(d[y0 + 22:y1 - 22, x0 + 30:x1 - 30])
        mort = max(np.percentile(d[y0 - 2 if y0 > 2 else 0:y0 + 3, x0:x1], 60), core + .12)
        th = core * .45 + mort * .55

        def edge(line, lo, hi):
            """First position, walking inwards, where the line turns to brick."""
            ok = ndi.uniform_filter1d((line < th).astype(float), 5) > .6
            k = np.nonzero(ok)[0]
            return float(np.clip(k[0] if len(k) else hi, lo, hi))
        xs = np.linspace(x0 + 22, x1 - 22, 7)
        ys = np.linspace(y0 + 20, y1 - 20, 3)
        top = [(x, y0 + edge(d[y0:y0 + 30, int(x) - 6:int(x) + 7].mean(1), 4, 13)) for x in xs]
        bot = [(x, y1 - edge(d[y1 - 30:y1, int(x) - 6:int(x) + 7].mean(1)[::-1], 4, 13)) for x in xs]
        lef = [(x0 + edge(d[int(y) - 6:int(y) + 7, x0:x0 + 34].mean(0), 4, 15), y) for y in ys]
        rig = [(x1 - edge(d[int(y) - 6:int(y) + 7, x1 - 34:x1].mean(0)[::-1], 4, 15), y) for y in ys]
        # clockwise in the picture from the top left corner, corners softened
        poly = top + rig + bot[::-1] + lef[::-1]
        dr.line([tuple(p) for p in poly + poly[:1]], fill=(0, 255, 60), width=2)
        w, h = x1 - x0, y1 - y0
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        m = 1 / S * .9                                               # metres per pixel in UV0
        tone = lin(a[np.arange(y0 + 14, y1 - 14)[:, None] % S, np.arange(x0 + 16, x1 - 16) % S]).mean((0, 1))
        out.append({"size": [w * m, h * m], "uv": [cx * m, (S - cy) * m], "tone": [round(float(t), 4) for t in tone],
                    "poly": [[round((x - cx) * m, 5), round((cy - y) * m, 5)] for x, y in poly]})
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "bricks.json").write_text(json.dumps(out))
    dbg.crop((0, 0, S + 300, S + 100)).save(OUT.parent / "_bricks.png")
    w = np.array([b["size"] for b in out])
    print(len(out), "bricks, length", w[:, 0].min().round(3), w[:, 0].max().round(3), "course", w[:, 1].mean().round(4))


def mortar():
    """Lime mortar, quilted from the joints of the old-brick texture. 0.45 m, 512 px."""
    a = lin(load(MAT / "old-brick/albedo.webp"))
    _, dirt, boxes = brick_boxes()
    S = a.shape[0]
    N = 512
    r = np.random.default_rng(3)
    strips = [a[np.arange(y - 7, y + 8) % S] for y in sorted({b[3] for b in boxes})]
    acc, wt = np.zeros((N, N, 3)), np.zeros((N, N, 1))
    bank = np.concatenate(strips, 0)
    for _ in range(5200):
        s = strips[r.integers(len(strips))]
        L = 44
        x = r.integers(0, S - L)
        p = s[:, x:x + L]
        if lum(p).mean() < .30:
            continue
        w = np.outer(np.hanning(17)[1:-1], np.hanning(L + 2)[1:-1])[..., None] ** 2.5
        yy, xx = r.integers(0, N), r.integers(0, N)
        ix = np.ix_((np.arange(15) + yy) % N, (np.arange(L) + xx) % N)
        acc[ix] += p * w
        wt[ix] += w
    b = acc / np.maximum(wt, 1e-6)
    m = b.mean((0, 1))
    g = lum(b) / lum(b).mean()
    grain = ndi.gaussian_filter(r.normal(0, 1, (N, N)), .8, mode="wrap")
    grain /= grain.std()
    k = np.clip(g, .72, 1.4) ** 1.2 * (1 + .09 * grain) * (1 + .06 * fbm(N, N, 40, 3, 5))
    col = m * k[..., None] * np.array([.80, .77, .73])
    save(OUT / "mortar-albedo.webp", srgb(col), 88)
    h = ndi.gaussian_filter(g, 1, mode="wrap") * 5 + grain * .55 + fbm(N, N, 9, 3, 6) * .8
    save(OUT / "mortar-normal.webp", normal_map(h, 1.2, True), 78)


def cognac():
    """Cognac aniline hide: the shared leather plate, lighter and more golden, with a worn waxed patina. 0.55 m tile."""
    a = lin(load(MAT / "tan-leather/albedo.webp"))
    S = a.shape[0]
    l = lum(a)
    d = np.clip(l / ndi.gaussian_filter(l, S * .05, mode="wrap"), .3, 3)
    pat, big = fbm(S, S, 60, 4, 41), fbm(S, S, 150, 2, 43)
    pores = ndi.gaussian_filter(np.random.default_rng(2).normal(0, 1, (S, S)), 1.1, mode="wrap")
    pores /= pores.std()
    k = np.where(d > 1, 1 + (d - 1) * .42, d ** .75) * (1 + .10 * pat + .08 * big) * (1 - .05 * np.clip(pores, 0, 3))
    k = np.clip(k, .4, 1.9)
    base = np.array([.335, .118, .034])                              # linear, about #9c5f35 in sRGB
    col = base * k[..., None] * np.stack([np.ones_like(k), k ** .20, k ** .30], -1)
    save(OUT / "cognac-albedo.webp", srgb(col), 89)
    h = -(d - 1) * 2.6 - np.clip(pores, 0, 3) * .55 + pat * 1.4 + fbm(S, S, 5, 2, 42) * .35
    save(OUT / "cognac-normal.webp", normal_map(h, .85, True), 78)
    save(OUT / "cognac-orm.webp", orm(np.clip(.45 + .14 * (d - 1) - .05 * pat + .03 * pores, .27, .8).astype(np.float32)), 80)


def galvanised():
    """Hot dip zinc with soft spangles. 0.5 m, 512 px."""
    N = 512
    r = np.random.default_rng(8)
    pts = r.uniform(0, N, (900, 2))
    allp = np.concatenate([pts + [i * N, j * N] for i in (-1, 0, 1) for j in (-1, 0, 1)])
    from scipy.spatial import cKDTree
    yy, xx = np.mgrid[0:N, 0:N]
    q = np.stack([yy + fbm(N, N, 6, 2, 1) * 3, xx + fbm(N, N, 6, 2, 2) * 3], -1).reshape(-1, 2)
    d, i = cKDTree(allp).query(q, k=2)
    tone = r.normal(0, 1, 900)[i[:, 0] % 900].reshape(N, N)
    edge = np.clip((d[:, 1] - d[:, 0]).reshape(N, N) / 3, 0, 1)
    age = fbm(N, N, 60, 4, 9)
    k = 1 + .07 * tone + .05 * age - .05 * (1 - edge)
    save(OUT / "galvanised-albedo.webp", srgb(np.array([.50, .515, .525]) * k[..., None]), 86)
    save(OUT / "galvanised-orm.webp", orm(np.clip(.42 + .06 * tone + .05 * age, .22, .75).astype(np.float32), np.full((N, N), .95, np.float32)), 82)


def brick():
    """The shared old-brick surface, a little browner and calmer. The wall maps single bricks to exact places of it, so
    it travels inside the GLB, where the orientation of UV0 is fixed."""
    a = lin(load(MAT / "old-brick/albedo.webp"))
    S = a.shape[0]
    g = lum(a)[..., None]
    a = (g + (a - g) * .80) * np.array([.80, .84, .86]) * (1 + .05 * fbm(S, S, 80, 4, 7))[..., None]
    save(OUT / "brick-albedo.webp", srgb(a), 84)
    n = Image.open(MAT / "old-brick/normal.webp").convert("RGB")
    n.save(OUT / "brick-normal.webp", quality=66, method=6)


def whitebrick():
    """The same bricks under old limewash that has worn off the arrises and in patches. Shares UV0 and normals with brick."""
    a = lin(load(MAT / "old-brick/albedo.webp"))
    S = a.shape[0]
    l = lum(a)
    fine = l / ndi.gaussian_filter(l, 9, mode="wrap")
    d = np.full((S, S), 99.0, np.float32)                            # distance from the outline of the brick
    _, dirt, boxes = brick_boxes()
    out = np.zeros((S, S), bool)
    for i, x0, x1, y0, y1 in boxes:
        out[np.ix_(np.arange(y0 + 11, y1 - 11) % S, np.arange(x0 + 12, x1 - 12) % S)] = True
    d = ndi.distance_transform_edt(np.tile(out, (3, 3)))[S:2 * S, S:2 * S]
    wear = fbm(S, S, 70, 5, 21) * .55 + fbm(S, S, 9, 4, 22) * .42 + (.72 + .45 * fbm(S, S, 48, 3, 25)) * np.exp(-d / 3.0) - (fine - 1) * 1.6
    m = np.clip((wear - 1.22) / .45, 0, 1) ** .8
    paint = np.array([.70, .665, .60]) * (1 + .035 * fbm(S, S, 40, 4, 23) + .10 * np.clip(fine - 1, -.7, .5) + .015 * fbm(S, S, 2, 2, 24))[..., None]
    thin = np.clip((wear - .55) / .8, 0, 1)[..., None] * .22         # the wash gets thin around the bare spots
    col = paint * (1 - thin) + a * np.array([.9, .95, 1.0]) * thin
    col = col * (1 - m[..., None]) + a * np.array([.72, .80, .85]) * m[..., None]
    save(OUT / "whitebrick-albedo.webp", srgb(col), 82)


def door():
    """Painted steel of the sliding door, 0..1 over the leaf: grey green paint with runs, scuffs, chips and rust at the foot."""
    W, H = 648, 1024
    r = np.random.default_rng(15)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    v, u = 1 - yy / H, xx / W
    n = lambda s, o, k: fbm(H, W, s, o, k, False)
    runs = ndi.gaussian_filter(r.normal(0, 1, (H, W)), (90, 1.6))
    runs /= runs.std()
    k = 1 + .05 * n(60, 4, 1) + .045 * runs + .02 * n(2, 2, 2)
    a = np.array([.118, .140, .128]) * k[..., None]
    scuff = np.clip(ndi.gaussian_filter(r.normal(0, 1, (H, W)), (.7, 14)) * 9 - 1.3, 0, 1) * np.clip(1.1 - v * 1.6 + .5 * n(50, 3, 3), 0, 1)
    a = a + (np.array([.24, .25, .235]) - a) * (scuff * .55)[..., None]
    hand = np.exp(-(((u - .10) / .07) ** 2 + ((v - .47) / .10) ** 2))
    a = a * (1 - .35 * hand)[..., None]
    chip = np.clip((n(5, 4, 5) + 1.4 * np.exp(-v / .05) + .5 * np.exp(-np.minimum(u, 1 - u) / .02) - 2.35) / .25, 0, 1)
    halo = np.clip(ndi.gaussian_filter(chip, (9, 3)) * 1.6, 0, 1)
    a = a + (np.array([.135, .075, .040]) - a) * (halo * .55)[..., None]
    a = a + (np.array([.085, .036, .018]) * (1 + .3 * n(2, 2, 7))[..., None] - a) * chip[..., None]
    save(OUT / "door-albedo.webp", srgb(a), 84)
    save(OUT / "door-orm.webp", orm(np.clip(.46 + .10 * n(30, 4, 8) * .5 + .4 * chip + .1 * scuff, .3, .95).astype(np.float32)), 74)


def leaf():
    """Rubber plant leaf, 0..1: glossy dark green blade with a pale midrib and faint side veins."""
    W, H = 256, 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u, v = (xx + .5) / W * 2 - 1, 1 - (yy + .5) / H
    rib = np.exp(-(u / (.035 * (1.25 - v))) ** 2)
    ph = (v - np.abs(u) * .16) * 17
    vein = np.exp(-(((ph % 1) - .5) / .09) ** 2) * (1 - np.abs(u)) ** .4
    k = 1 + .10 * fbm(H, W, 26, 4, 3, False) + .03 * np.random.default_rng(1).normal(0, 1, (H, W))
    a = np.array([.022, .058, .020]) * (k * (1 - .22 * np.abs(u)))[..., None]
    a = a + np.array([.055, .085, .028]) * (vein * .30)[..., None]
    a = a + (np.array([.27, .27, .11]) - a) * (rib * .85)[..., None]
    edge = np.clip((np.abs(u) - .93) / .07, 0, 1)[..., None]
    a = a + (np.array([.16, .13, .05]) - a) * edge * .5
    save(OUT / "leaf-albedo.webp", srgb(a), 86)
    save(OUT / "leaf-normal.webp", normal_map(-rib * 9 - vein * 2.2 + fbm(H, W, 20, 2, 5, False) * 1.2, .8), 76)


def clock():
    """Enamelled factory clock face."""
    from PIL import ImageFont
    N, C = 1024, 512
    im = Image.new("RGB", (N, N), (226, 220, 204))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 104)
    ink = (26, 25, 25)
    for i in range(60):
        t = math.radians(i * 6)
        p = lambda q: (C + q * math.sin(t), C - q * math.cos(t))
        d.line([p(478), p(432 if i % 5 == 0 else 456)], fill=ink, width=15 if i % 5 == 0 else 6)
    for h in range(1, 13):
        t = math.radians(h * 30)
        d.text((C + 358 * math.sin(t), C - 358 * math.cos(t)), str(h), fill=ink, font=f, anchor="mm")
    a = np.asarray(im.resize((512, 512), Image.LANCZOS), np.float32) / 255
    age = np.clip(fbm(512, 512, 30, 5, 4, False) - .9, 0, 1)[..., None]
    r = np.hypot(*(np.mgrid[0:512, 0:512] - 255.5))[..., None] / 256
    a = a * (1 - age * np.array([.10, .16, .26])) * (1 - .14 * np.clip((r - .82) / .18, 0, 1) * np.array([.7, 1, 1.4]))
    save(OUT / "clock-albedo.webp", a, 90)


def _weave(N, n, seed_, slub=.35):
    """Plain weave height and thread index for an N px tile with n threads. Returns height, over mask, thread tones."""
    r = np.random.default_rng(seed_)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) + .5
    p = N / n
    wob = lambda s: fbm(N, N, 22, 2, s) * p * .10
    u, v = xx + wob(seed_ + 1), yy + wob(seed_ + 2)
    iu, iv = np.floor(u / p).astype(int) % n, np.floor(v / p).astype(int) % n
    fu, fv = (u / p) % 1 - .5, (v / p) % 1 - .5
    tw, tf = r.normal(0, 1, (n, 1)), r.normal(0, 1, (n, 1))
    along = lambda: ndi.gaussian_filter1d(r.normal(0, 1, (n, n)), 3, axis=1, mode="wrap") * 2.4
    sw, sf = tw + slub * along(), tf + slub * along()
    warp = np.sqrt(np.clip(1 - (fu / .5) ** 2, 0, 1)) * (.55 + .45 * np.cos(np.pi * (fv + ((iu + iv) % 2) * 1.0)))
    weft = np.sqrt(np.clip(1 - (fv / .5) ** 2, 0, 1)) * (.55 + .45 * np.cos(np.pi * (fu + ((iu + iv + 1) % 2) * 1.0)))
    over = (iu + iv) % 2 == 0
    h = np.where(over, np.maximum(warp, weft * .6), np.maximum(weft, warp * .6))
    tone = np.where(over, sw[iu, iv], sf[iv, iu])
    return h, over, tone


def linen():
    """Washed natural linen for the loose cushion. 0.16 m, 512 px."""
    N = 512
    h, over, tone = _weave(N, 96, 5)
    fine = np.random.default_rng(1).normal(0, 1, (N, N))
    k = (.62 + .42 * h) * (1 + .085 * tone + .03 * fine) * (1 + .03 * fbm(N, N, 70, 3, 3))
    save(OUT / "linen-albedo.webp", srgb(np.array([.60, .545, .455]) * k[..., None]), 86)
    save(OUT / "linen-normal.webp", normal_map(h * 2.6 + tone * .35, 1.0, True), 76)


def wool():
    """Charcoal wool throw in a coarse twill with pale flecks. 0.2 m, 512 px."""
    N, n = 512, 64
    r = np.random.default_rng(6)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    p = N / n
    u, v = xx + fbm(N, N, 14, 2, 1) * 1.1, yy + fbm(N, N, 14, 2, 2) * 1.1
    iu, iv = np.floor(u / p).astype(int), np.floor(v / p).astype(int)
    over = (iu + iv) % 4 < 2
    fu, fv = (u / p) % 1 - .5, (v / p) % 1 - .5
    h = np.where(over, np.sqrt(np.clip(1 - (fu * 2) ** 2, 0, 1)), np.sqrt(np.clip(1 - (fv * 2) ** 2, 0, 1)))
    fuzz = ndi.gaussian_filter(r.normal(0, 1, (N, N)), (.6, 1.4), mode="wrap")
    fuzz /= fuzz.std()
    ty = np.where(over, r.normal(0, 1, (n, 1))[iu % n, 0], r.normal(0, 1, (n, 1))[iv % n, 0])
    a = np.where(over[..., None], np.array([.060, .064, .070]), np.array([.225, .215, .195]))
    k = (.55 + .5 * h) * (1 + .14 * ty + .16 * fuzz)
    save(OUT / "wool-albedo.webp", srgb(a * k[..., None]), 86)
    save(OUT / "wool-normal.webp", normal_map(h * 3 + fuzz * .7, 1.0, True), 74)


def covers():
    """Four abstract record sleeves in the spirit of mid century jazz covers, 2 x 2, with ring wear and rubbed edges."""
    N, K = 1024, 512
    sheet = np.zeros((N, N, 3), np.float32)
    r = np.random.default_rng(12)

    def canvas(c):
        im = Image.new("RGB", (K * 2, K * 2), c)
        return im, ImageDraw.Draw(im)
    ims = []
    im, d = canvas((226, 214, 190))                                   # stacked half discs
    for j, c in enumerate(((196, 74, 38), (32, 58, 70), (222, 160, 52), (24, 24, 26))):
        x, y = 200 + (j % 2) * 340, 170 + j * 190
        d.pieslice((x - 60, y - 60, x + 420, y + 420), 180 if j % 2 else 0, 360 if j % 2 else 180, fill=c)
    ims.append(im)
    im, d = canvas((24, 52, 62))                                      # vertical bars like piano keys
    x = 70
    while x < 960:
        w = int(r.choice([18, 30, 46, 70]))
        h = int(r.uniform(260, 860))
        d.rectangle((x, 960 - h, x + w, 960), fill=[(232, 222, 198), (214, 96, 44), (120, 156, 150), (232, 222, 198)][int(r.integers(4))])
        x += w + int(r.choice([10, 18, 30]))
    ims.append(im)
    im, d = canvas((204, 66, 36))                                     # off centre rings
    for k in range(9):
        q = 430 - k * 47
        d.ellipse((560 - q, 520 - q, 560 + q, 520 + q), fill=(236, 226, 204) if k % 2 == 0 else (30, 28, 28))
    d.rectangle((60, 60, 420, 84), fill=(236, 226, 204))
    d.rectangle((60, 100, 300, 112), fill=(236, 226, 204))
    ims.append(im)
    im, d = canvas((28, 27, 28))                                      # blue duotone portrait sized field with blocks
    d.rectangle((0, 330, 1024, 1024), fill=(62, 104, 124))
    d.polygon([(0, 1024), (420, 420), (640, 760), (780, 560), (1024, 1024)], fill=(20, 32, 40))
    d.ellipse((690, 90, 890, 290), fill=(226, 172, 70))
    d.rectangle((60, 60, 520, 96), fill=(226, 218, 200))
    d.rectangle((60, 116, 400, 130), fill=(226, 218, 200))
    ims.append(im)
    yy, xx = np.mgrid[0:K, 0:K]
    rad = np.hypot(xx - K / 2, yy - K / 2) / (K / 2)
    for i, im in enumerate(ims):
        a = np.asarray(im.filter(ImageFilter.GaussianBlur(1.2)).resize((K, K), Image.LANCZOS), np.float32) / 255
        ink = ndi.gaussian_filter(r.normal(0, 1, (K, K)), .7)
        a = a * (1 + .035 * ink / ink.std())[..., None]
        e = np.minimum(np.minimum(xx, K - 1 - xx), np.minimum(yy, K - 1 - yy)) / 5
        wear = np.exp(-((rad - .93) / .016) ** 2) * np.clip(fbm(K, K, 26, 4, i + 3, False) * .5 + .25, 0, 1) * .5
        wear += np.exp(-e) * np.clip(fbm(K, K, 16, 4, i + 30, False) * .35 + .40, 0, 1) * .7 + .16 * np.clip(fbm(K, K, 40, 5, i + 50, False) - 1.1, 0, 1)
        a = a + (np.array([.80, .75, .66]) - a) * np.clip(wear, 0, .85)[..., None]
        a = a * np.array([.97, .95, .88])
        sheet[(i // 2) * K:(i // 2 + 1) * K, (i % 2) * K:(i % 2 + 1) * K] = a
    save(OUT / "covers-albedo.webp", sheet, 90)


def print_():
    """Large framed print: a sepia natural history plate made from the angelfish specimen photograph."""
    a = load(ROOT / "assets-src/plates/fish/angelfish.png")
    bg = np.median(a[:40].reshape(-1, 3), 0)
    m = np.abs(a - bg).max(-1)
    m = ndi.gaussian_filter((m > .045).astype(np.float32), 1.5)
    m = ndi.binary_fill_holes(m > .5)
    lab, n = ndi.label(m)
    m = lab == 1 + np.argmax(ndi.sum(m, lab, range(1, n + 1)))
    m = ndi.gaussian_filter(m.astype(np.float32), 1.2)
    l = lum(a)
    l = np.clip(l + 1.4 * (l - ndi.gaussian_filter(l, 3)) + .6 * (l - ndi.gaussian_filter(l, 18)), 0, 1)
    ys, xs = np.nonzero(m > .5)
    y0, y1, x0, x1 = ys.min() - 10, ys.max() + 10, xs.min() - 10, xs.max() + 10
    y0, x0 = max(y0, 0), max(x0, 0)
    l, m = l[y0:y1, x0:x1], m[y0:y1, x0:x1]
    W, H = 896, 1216
    paper = np.array([.80, .745, .63]) * (1 + .018 * fbm(H, W, 60, 5, 2, False) + .012 * np.random.default_rng(1).normal(0, 1, (H, W)))[..., None]
    e = np.minimum(np.minimum(*np.mgrid[0:H, 0:W]), np.minimum(H - 1 - np.mgrid[0:H, 0:W][0], W - 1 - np.mgrid[0:H, 0:W][1])) / 60
    paper = paper * (1 - .16 * np.exp(-e))[..., None]
    fw = 640
    fh = int(fw * l.shape[0] / l.shape[1])
    if fh > 800:
        fw, fh = int(fw * 800 / fh), 800
    L, M = resize(l, fw, fh), resize(m, fw, fh)
    x, y = (W - fw) // 2, 170 + (800 - fh) // 2
    lines = .5 + .5 * np.sin(np.mgrid[0:fh, 0:fw][0] * 2.1 + ndi.gaussian_filter(L, 4) * 16)      # engraved hatching
    ink = np.clip((1 - L) * 1.12 - .10 + (lines - .5) * .22, 0, 1) * M
    reg = paper[y:y + fh, x:x + fw]
    paper[y:y + fh, x:x + fw] = reg * (1 - ink[..., None] * np.array([.86, .90, .94]))
    im = Image.fromarray((np.clip(paper, 0, 1) * 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    dark = (74, 58, 42)
    for q, wd in ((46, 3), (54, 1)):
        d.rectangle((q, q, W - q, H - q), outline=dark, width=wd)
    font = lambda n, k: ImageFont.truetype(f"C:/Windows/Fonts/{n}.ttf", k)
    d.text((W / 2, 1052), "P T E R O P H Y L L U M   S C A L A R E", fill=dark, font=font("pala", 23), anchor="mm")
    d.text((W / 2, 1092), "Freshwater angelfish, Rio Negro", fill=dark, font=font("palai", 25), anchor="mm")
    d.text((W - 78, 84), "Pl. XII", fill=dark, font=font("palai", 22), anchor="rm")
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(.5)), np.float32) / 255
    fox = np.clip(fbm(H, W, 7, 3, 9, False) - 2.1, 0, 1)[..., None]
    save(OUT / "print-albedo.webp", a * (1 - fox * np.array([.12, .3, .5])), 88)


def rug():
    """Worn Oushak, 2560 px long, with a knot structure and a threadbare foundation instead of a blurry upscale."""
    W, H = 2560, 1707
    a = resize(load(PLATE / "loft-rug.png"), W, H)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx, dy = fbm(H, W, 26, 2, 1) * 1.4, fbm(H, W, 26, 2, 2) * 1.4
    kx, ky = np.floor((xx + dx) / 3) * 3 + 1, np.floor((yy + dy) / 4) * 4 + 2
    k = np.stack([ndi.map_coordinates(a[..., c], [ky, kx], order=1, mode="nearest") for c in range(3)], -1)
    a = a * .5 + k * .5
    r = np.random.default_rng(4)
    kn = r.normal(0, 1, (H // 4 + 2, W // 3 + 2)).astype(np.float32)
    knot = kn[(ky // 4).astype(int).clip(0, H // 4 + 1), (kx // 3).astype(int).clip(0, W // 3 + 1)]
    weft, warp = .5 + .5 * np.cos((yy + dy) / 4 * 2 * np.pi), .5 + .5 * np.cos((xx + dx) / 3 * 2 * np.pi)
    wear = np.clip(fbm(H, W, 90, 5, 6) * .5 + .25, 0, 1)
    a = lin(a) * (1 + knot * .10)[..., None] * (.80 + .20 * weft * (.5 + .5 * warp))[..., None]
    g = lum(a)[..., None]
    a = g + (a - g) * (1.12 - .15 * wear[..., None])
    a = a * (1 - .10 * wear[..., None]) + np.array([.42, .34, .25]) * .05 * wear[..., None]
    save(OUT / "rug-albedo.webp", srgb(np.clip(a, 0, 1) ** 1.12 * np.array([.90, .86, .81])), 83)
    h = (weft * .9 + warp * .45 + knot * .35) * (1 - .5 * wear) + fbm(H, W, 14, 2, 9) * .5
    save(OUT / "rug-normal.webp", resize(normal_map(h, 1.6), W // 2, H // 2), 52)


def view():
    a = load(PLATE / "loft-window-view.png")
    a = np.stack([ndi.gaussian_filter(a[..., c], 4) for c in range(3)], -1)
    save(OUT / "view-albedo.webp", resize(a, 1024, 683), 88)


def records():
    """Strip of record spines. Every single record in the room maps 3 to 4 mm of it."""
    a = load(PLATE / "loft-record-spines.png")
    H, W = a.shape[:2]
    a = a[int(H * .02):int(H * .98), int(W * .01):int(W * .99)]
    l = ndi.gaussian_filter1d(lum(a).mean(0), 1.0)                    # joints between the sleeves
    dark = ndi.gaussian_filter1d(l, 9) - l
    j, _ = find_peaks(dark, distance=7, prominence=.03)
    j = np.r_[0, j, a.shape[1] - 1]
    gaps = np.diff(j)
    print("record joints", len(j), "median width px", np.median(gaps))
    a = resize(a, 2048, 768)
    k = 2048 / (j[-1] + 1)
    tone = [np.median(lin(a[:, max(0, int(x0 * k) + 2):max(int(x1 * k) - 1, int(x0 * k) + 3)]).reshape(-1, 3), 0).round(4).tolist() for x0, x1 in zip(j, j[1:])]
    (OUT / "records.json").write_text(json.dumps({"joints": (j * k / 2048).round(5).tolist(), "tone": tone}))
    save(OUT / "records-albedo.webp", a * np.array([.95, .93, .88]), 88)


def books():
    """Atlas made from the modern spines plate: spines, one patch of matching cover cloth under each spine, page edges.
    Colours are in the texture, so the books need no vertex colour."""
    S = 2048
    a = load(PLATE / "loft-book-spines.png")
    fg = a.min(-1) < .93
    lab, n = ndi.label(np.median(a[80:940].min(-1), 0) < .93)
    items = []
    for s in ndi.find_objects(lab):
        x0, x1 = s[0].start, s[0].stop
        if x1 - x0 < 16:
            continue
        rows = np.nonzero(fg[:, x0 + 4:x1 - 4].mean(1) > .55)[0]
        y0, y1 = rows[0] + 3, rows[-1] - 2
        items.append(a[y0:y1, x0 + 3:x1 - 3])
    print(len(items), "book spines", [i.shape[1] for i in items])
    alb, hgt, rough = np.full((S, S, 3), .4, np.float32), np.zeros((S, S), np.float32), np.full((S, S), .62, np.float32)
    RH, pad_ = 1360, 4
    k = min(2.2, (S - (len(items) * 3 + 1) * pad_) / sum(c.shape[1] for c in items))
    meta = {"spines": []}
    v = lambda q: 1 - q / S
    x = pad_
    for c in items:
        w = int(c.shape[1] * k)
        t = resize(c, w, RH)
        alb[pad_:pad_ + RH, x:x + w] = t
        alb[pad_:pad_ + RH, x - 3:x], alb[pad_:pad_ + RH, x + w:x + w + 3] = t[:, :1], t[:, -1:]
        l = lum(t)
        hgt[pad_:pad_ + RH, x:x + w] = (l - ndi.gaussian_filter(l, 4)) * 2.2
        med = np.median(lin(t[RH // 5:-RH // 5]).reshape(-1, 3), 0)
        rough[pad_:pad_ + RH, x:x + w] = np.clip(.60 + (l - ndi.gaussian_filter(l, 8)) * .3, .35, .9)
        meta["spines"].append({"uv": [(x + 2) / S, v(pad_ + RH - 2), (x + w - 2) / S, v(pad_ + 2)], "board": [round(float(q), 4) for q in med],
                               "aspect": round(c.shape[1] / c.shape[0], 4), "bands": []})
        x += w + 3 * pad_
    r = np.random.default_rng(3)
    b0, B = RH + 16, 300                                             # cover cloth in the colour of the spine
    h, _, _ = _weave(512, 128, 9)
    cl = np.tile(h, (1, 4))[:B, :S]
    pw = S // len(items)
    for i, m in enumerate(meta["spines"]):
        sl = np.s_[b0:b0 + B, i * pw:(i + 1) * pw]
        c = cl[:, i * pw:(i + 1) * pw]
        k_ = 1 + (c - cl.mean()) * .22 + .05 * fbm(B, pw, 24, 4, 5 + i, False)
        alb[sl] = srgb(np.array(m.pop("board")) * k_[..., None])
        hgt[sl] = c * .8
        m["board"] = [(i * pw + 5) / S, v(b0 + B - 5), ((i + 1) * pw - 5) / S, v(b0 + 5)]
    p0 = b0 + B + 8
    HH, n = S - p0 - 6, S - 16
    leaf = ndi.gaussian_filter1d(r.normal(0, 1, n), .7) * .05 + ndi.gaussian_filter1d(r.normal(0, 1, n), 14) * .35
    alb[p0:p0 + HH, 8:8 + n] = np.array([.80, .75, .64]) * (1 + leaf)[None, :, None] * (1 + .03 * fbm(HH, n, 9, 3, 8, False))[..., None]
    hgt[p0:p0 + HH, 8:8 + n] = (leaf * 9)[None]
    rough[p0:p0 + HH, 8:8 + n] = .92
    meta["pages"] = [10 / S, v(p0 + HH - 4), 700 / S, v(p0 + 4)]
    save(OUT / "books-albedo.webp", alb, 88)
    save(OUT / "books-normal.webp", resize(normal_map(hgt, 1.0), 1024, 1024), 72)
    save(OUT / "books-orm.webp", resize(orm(rough), 1024, 1024), 78)
    (OUT / "books.json").write_text(json.dumps(meta))


if __name__ == "__main__":
    for f in (sys.argv[1:] or ["bricks", "brick", "whitebrick", "door", "mortar", "leaf", "clock", "cognac", "galvanised", "linen", "wool", "covers", "print_", "rug", "view", "records", "books"]):
        globals()[f]()
