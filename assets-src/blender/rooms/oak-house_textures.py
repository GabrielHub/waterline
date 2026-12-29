"""Embedded textures of the oak house: rift oak, washi, linen, wool rug, glazes, cloth books, leaves, ink painting, garden.
Run with the system Python before oak-house.py:  python rooms/oak-house_textures.py [name ...]
Sources: assets-src/plates/oak-house (see plates.manifest.mjs), everything else is generated here."""
import json, math, sys
from pathlib import Path
sys.path[:0] = [str(Path(__file__).resolve().parents[1]), str(Path(__file__).resolve().parents[1] / "materials")]
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi
import matlib as M
from roomtex import ROOT, fbm, lum, normal_map, orm, resize, save

PLATES = ROOT / "assets-src/plates/oak-house"
OUT = ROOT / "assets-src/renders/oak-house/tex"

# The shoji wall, in metres, in window coordinates (x from the front jamb to the back corner, y from the sill up).
# Both the drawing of the light on the paper and the joinery in oak-house.py use these numbers.
SHOJI = dict(w=2.93, h=1.56, stile=.032, top=.036, bottom=.062, cols=3, rows=5, bar=.008, overlap=.032, slide=.33)


def grade(a, target, contrast=1.0, sat=1.0):
    """Bring a linear picture to a mean colour (sRGB 0..255), with less or more contrast and saturation around it."""
    a = M.to_linear(a)
    m = a.mean((0, 1))
    t = M.to_linear(np.array(target, np.float32) / 255)
    d = np.clip(a / m, .02, 8) ** contrast
    g = lum(d)[..., None]
    return M.to_srgb(np.clip(t * (g + (d - g) * sat), 0, 1))


def tile_plate(name, size, flat=200, **kw):
    a = M.flatten(M.load_plate(PLATES / f"{name}.png"), flat, .9)
    a, info = M.make_tile(a, **kw)
    print(name, info)
    return M.resample(a, size)


def oak():
    """Rift sawn white oak with a soap finish, tile .5 m."""
    S = 1024
    a = tile_plate("oak-house-rift-oak", S, 160, reach=10)
    l = lum(a)
    fine = l - M.blur(l, 7)
    d = fine / fine.std()
    # soap finished oak is paler and greyer than the scan; let broad bands of growth vary a little more than in the veneer
    a = grade(a, (209, 185, 153), .92, .78)
    band = M.noise(5, 180, 16, S) * .022 + M.noise(6, 260, 48, S) * .03
    a = np.clip(a * (1 + band)[..., None], 0, 1)
    save(OUT / "oak-albedo.webp", a, 88)
    pores = M.smoothstep(1.0, 3.0, -d)
    h = M.blur(d, 6, .7) * .55 - M.blur(pores, 2.0, .6) * 2.2
    save(OUT / "oak-normal.webp", normal_map(h, 1.1, True), 80)
    rough = .60 + .10 * pores - .02 * d.clip(-2, 2) + .02 * M.noise(8, 60, 30, S)
    save(OUT / "oak-orm.webp", orm(np.clip(rough, .4, .9).astype(np.float32), None, 1 - .25 * M.blur(pores, .8)), 74)


def floor():
    """The shared oak boards, soaped: paler, greyer, and with most of the knots healed away, so that the floor stays quiet
    and does not show the same knot again and again. Same layout and tile (1 m) as mat:oak."""
    D = ROOT / "public/assets/materials/oak"
    f = {k: np.asarray(Image.open(D / f"{k}.webp").convert("RGB"), np.float32) / 255 for k in ("albedo", "normal", "orm")}
    a = f["albedo"]
    S = a.shape[0]
    joints = [105, 246, 322, 442, 584, 732, 877, 1012]
    g = lum(a)
    yy, xx = np.mgrid[0:S, 0:S]
    for round_ in range(3):
        l = lum(f["albedo"])
        # a knot is darker than its board at a scale of some millimetres
        d = ndi.gaussian_filter(l, 4, mode="wrap") - ndi.gaussian_filter(l, (120, 20), mode="wrap")
        lab, n = ndi.label(d < -.075 + .012 * round_)
        spots = [(c, (lab == i + 1).sum()) for i, c in enumerate(ndi.center_of_mass(lab > 0, lab, range(1, n + 1)))]
        healed = 0
        for (cy, cx), size in spots:
            if size < 14 or any(abs(cx - j) < 9 for j in joints):
                continue
            x0 = max([j for j in joints if j <= cx], default=-12)
            x1 = min([j for j in joints if j > cx], default=S + 105)
            ry, rx = 34 + 3.2 * math.sqrt(size), 16 + 2.2 * math.sqrt(size)
            # healthy grain from further up or down the same board: take the calmest place
            best = min(range(150, S - 150, 23), key=lambda o: np.abs(np.roll(d, -o, 0)[int(cy - 40) % S, int(cx) % S]) + max(0, -np.roll(d, -o, 0)[(np.arange(int(cy - ry), int(cy + ry)) % S)[:, None], (np.arange(int(max(cx - rx, x0 + 6)), int(min(cx + rx, x1 - 6))) % S)[None]].min()) * 6)
            dy = (yy - cy + S / 2) % S - S / 2
            dx = (xx - cx + S / 2) % S - S / 2
            m = M.smoothstep(1.25, .55, np.sqrt((dy / ry) ** 2 + (dx / rx) ** 2))
            X = (xx - x0) % S
            m = m * M.smoothstep(3, 9, X) * M.smoothstep(x1 - x0 - 3, x1 - x0 - 9, X)
            for k in f:
                f[k] = f[k] * (1 - m[..., None]) + np.roll(f[k], -best, 0) * m[..., None]
            healed += 1
        print("round", round_, "healed", healed)
    a = grade(M.even_out(f["albedo"], 60, .35), (203, 178, 145), .92, .74)
    x = np.arange(S)
    a = a * (1 - .52 * (M.smoothstep(256, 262, x) * M.smoothstep(312, 306, x))[None, :, None])     # unused board: dark strip for the joints
    save(OUT / "floor-albedo.webp", a, 90)
    save(OUT / "floor-normal.webp", f["normal"], 86)
    save(OUT / "floor-orm.webp", f["orm"], 80)


def limewash():
    """Limewash on fine plaster, tile 2.4 m: many thin coats brushed crosswise, cloudy, almost no relief."""
    S = 2048
    r = np.random.default_rng(17)
    tone, hgt = np.zeros((S, S), np.float32), np.zeros((S, S), np.float32)
    stamps = []
    for k in range(14):
        n = 520
        y, x = np.mgrid[0:n, 0:n].astype(np.float32) - n / 2
        a = math.radians(r.choice([-1, 1]) * r.uniform(28, 68))
        u, v = x * math.cos(a) + y * math.sin(a), -x * math.sin(a) + y * math.cos(a)
        v = v + u ** 2 * r.uniform(-.0009, .0009)                         # the arm swings
        L, W = r.uniform(120, 210), r.uniform(38, 62)
        al = M.smoothstep(1, .55, np.abs(u) / L) * M.smoothstep(1, .72, np.abs(v) / W)
        hair = np.interp((v + 260).ravel(), np.arange(n), ndi.gaussian_filter1d(r.normal(0, 1, n), 1.6)).reshape(n, n)
        stamps.append((al, hair / hair.std()))
    for i in range(3400):
        al, hair = stamps[int(r.integers(len(stamps)))]
        if r.random() < .5:
            al, hair = al[::-1, ::-1], hair[::-1, ::-1]
        t = r.normal(0, 1)
        iy, ix = (np.arange(520) + r.integers(S)) % S, (np.arange(520) + r.integers(S)) % S
        q = np.ix_(iy, ix)
        k = al * r.uniform(.25, .65)
        tone[q] = tone[q] * (1 - k) + (t + .35 * hair) * k
        hgt[q] = hgt[q] * (1 - k * .8) + (.6 * hair + .4 * t) * k * .8
    tone = tone / tone.std()
    cloud = M.fractal(3, 14, 6, .75, S)
    sand = M.noise(5, 1.1, 1.1, S)
    pits = M.smoothstep(2.6, 3.6, M.noise(6, 1.6, 1.6, S))
    k = 1 + .021 * tone + .020 * cloud + .010 * sand - .06 * pits
    base = M.to_linear(np.array([234, 228, 217], np.float32) / 255)
    warm = (.010 * M.fractal(8, 30, 4, .8, S))[..., None] * np.array([1, 0, -1.4])
    save(OUT / "limewash-albedo.webp", M.to_srgb(base * k[..., None] * (1 + warm)), 84)
    h = resize((hgt / hgt.std() * .9 + sand * .55 + M.noise(9, 40, 40, S) * 6 - pits * 2.5).astype(np.float32), 1024, 1024)
    save(OUT / "limewash-normal.webp", normal_map(h, .5, True), 74)


def glaze():
    """Kohiki: white slip over iron clay under a matte glaze, tile .25 m."""
    S = 1024
    a = tile_plate("oak-house-glaze", S, 150)
    a = grade(a, (216, 207, 190), 1.0, .9)
    l = lum(a)
    d = l - M.blur(l, 9)
    save(OUT / "kohiki-albedo.webp", a, 88)
    spots = M.smoothstep(.10, .30, -(l - M.blur(l, 5)))
    h = M.blur(M.noise(3, 3, 26, S), 1) * 1.3 + M.noise(4, 60, 60, S) * 9 + M.blur(d, 1.2) * 14 - M.blur(spots, 1.0) * 3
    save(OUT / "kohiki-normal.webp", normal_map(h, .8, True), 78)
    save(OUT / "kohiki-orm.webp", orm(np.clip(.50 + .05 * M.noise(9, 40, 40, S) + .18 * spots, .3, .85).astype(np.float32)), 72)


def tenmoku():
    """Dark iron glaze that breaks to rust in fine streaks, tile .2 m."""
    S = 512
    n, st = M.noise(11, 26, 18, S), M.noise(12, 22, 1.2, S)
    k = M.smoothstep(.2, 2.2, st + .7 * n)[..., None]
    sp = M.smoothstep(2.4, 3.2, M.noise(13, 1.1, 1.1, S))[..., None]
    a = np.array([.115, .088, .072]) * (1 - k) + np.array([.36, .20, .10]) * k + sp * .16
    save(OUT / "tenmoku-albedo.webp", a, 86)


def washi():
    """Handmade kozo paper, tile .6 m: long tangled fibres and soft clouds."""
    S = 1024
    r = np.random.default_rng(3)
    K = 2
    im = Image.new("L", (S * K, S * K), 128)
    d = ImageDraw.Draw(im)
    for i in range(1500):
        n = 26
        ang = r.uniform(0, 2 * np.pi) + np.cumsum(r.normal(0, .13, n))
        L = r.uniform(14, 90) * K / n
        x, y = r.uniform(0, S * K) + np.cumsum(np.cos(ang)) * L, r.uniform(0, S * K) + np.cumsum(np.sin(ang)) * L
        v = int(128 + r.choice([-1, -1, 1]) * r.uniform(10, 46))
        for ox in (-S * K, 0, S * K):
            for oy in (-S * K, 0, S * K):
                if x.min() + ox < S * K and x.max() + ox > 0 and y.min() + oy < S * K and y.max() + oy > 0:
                    d.line(list(zip(x + ox, y + oy)), fill=v, width=int(r.choice([1, 1, 2, 3])))
    f = np.asarray(im.resize((S, S), Image.LANCZOS), np.float32) / 128 - 1
    f = M.blur(f, .7)
    cloud = M.fractal(21, 5, 5, .7, S)
    k = 1 + f * .30 + cloud * .014
    a = np.array([240, 235, 223], np.float32) / 255 * k[..., None]
    save(OUT / "washi-albedo.webp", a, 84)
    save(OUT / "washi-normal.webp", normal_map(f * 5 + cloud * .8, .55, True), 70)


def lampshade():
    """Paper of the round lantern: the same washi with sixteen split bamboo ribs per tile, dark when lit from inside."""
    S = 768
    a = resize(np.asarray(Image.open(OUT / "washi-albedo.webp").convert("RGB"), np.float32) / 255, S, S)
    v = (np.arange(S) + .5) / S * 16
    d = np.abs(v - np.round(v))
    r = np.random.default_rng(2)
    wob = ndi.gaussian_filter1d(r.normal(0, 1, (S, S)), 40, axis=1, mode="wrap") * .8
    line = np.exp(-((d[:, None] * S / 16 + wob * .6) / 1.5) ** 2)
    a = a * (1 - .30 * line[..., None] * np.array([.8, 1.0, 1.25]))
    save(OUT / "lampshade-albedo.webp", a, 86)


def linen():
    """Washed linen, tile .3 m, 1 mm plain weave with slubs. One weave, three dye lots."""
    S, n = 2048, 300
    r = np.random.default_rng(8)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S * n
    warp_x = xx + .20 * M.noise(1, 90, 6, S)
    weft_y = yy + .20 * M.noise(2, 6, 90, S)
    i, j = np.floor(warp_x).astype(int) % n, np.floor(weft_y).astype(int) % n
    over = (i + j) % 2                                                      # plain weave: who is on top
    u, v = warp_x % 1 - .5, weft_y % 1 - .5
    # every thread has its own thickness and tone, changing slowly along its length
    tone_w, tone_f = r.normal(0, 1, n), r.normal(0, 1, n)
    slub_w = ndi.gaussian_filter(r.normal(0, 1, (S // 8, n)), (14, 0), mode="wrap")
    slub_f = ndi.gaussian_filter(r.normal(0, 1, (n, S // 8)), (0, 14), mode="wrap")
    slub_w, slub_f = slub_w / slub_w.std(), slub_f / slub_f.std()
    row, col = (np.arange(S) // 8)[:, None], (np.arange(S) // 8)[None]
    sw, sf = slub_w[row, i], slub_f[j, col]
    ww, wf = .43 + .06 * np.clip(sw, -1, 2.6), .43 + .06 * np.clip(sf, -1, 2.6)
    hw = np.sqrt(np.clip(1 - (u / ww) ** 2, 0, 1)) * (.55 + .45 * np.cos(np.pi * v))
    hf = np.sqrt(np.clip(1 - (v / wf) ** 2, 0, 1)) * (.55 + .45 * np.cos(np.pi * u))
    h = np.where(over == 1, np.maximum(hw, .55 * hf), np.maximum(hf, .55 * hw))
    tone = np.where(over == 1, tone_w[i] * .5 + sw * .9, tone_f[j] * .5 + sf * .9)
    k = (.55 + .45 * h) * (1 + .075 * tone + .045 * M.fractal(9, 24, 5, .7, S))
    down = lambda a, s: np.asarray(Image.fromarray(a.astype(np.float32), "F").resize((s, s), Image.BOX))
    k = down(k, 1024).copy()
    k /= k.mean()
    for name, c in (("flax", (190, 177, 156)), ("chalk", (222, 213, 196)), ("ink", (72, 82, 92))):
        base = M.to_linear(np.array(c, np.float32) / 255)
        heather = M.noise(31, 60, .8, 1024) + M.noise(32, .8, 60, 1024)
        save(OUT / f"linen-{name}-albedo.webp", resize(M.to_srgb(base * (k * (1 + .035 * heather))[..., None]), 768, 768), 74)
    save(OUT / "linen-normal.webp", normal_map(down(h, 1024) * 2.1 + M.fractal(9, 12, 4, .7, 1024) * .5, 1.0, True), 66)


def wool():
    """Flat woven wool rug in undyed oat, tile .5 m: slanted stitches of thick two ply yarn, the slant turns every row."""
    S, nx, ny = 1024, 40, 64
    r = np.random.default_rng(12)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S
    xx = xx + .0016 * M.noise(3, 40, 40, S)
    yy = yy + .0012 * M.noise(4, 40, 40, S)
    best, tone, fib = np.zeros((S, S), np.float32), np.zeros((S, S), np.float32), np.zeros((S, S), np.float32)
    T = r.normal(0, 1, (ny, nx))
    W = r.uniform(.88, 1.12, (ny, nx))
    fine = M.noise(5, .6, .6, S)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            j = np.floor(yy * ny).astype(int) + dj
            sl = np.where(j % 2, 1.0, -1.0)
            i = np.floor(xx * nx - .5 * (j % 2)).astype(int) + di
            u = xx * nx - .5 * (j % 2) - i - .5
            v = yy * ny - j - .5
            a = u * 1.02
            b = v - sl * u * .55
            rr = (a / .72) ** 2 + (b / (.60 * W[j % ny, i % nx])) ** 2
            h = np.sqrt(np.clip(1 - rr, 0, 1))
            m = h > best
            best = np.where(m, h, best)
            tone = np.where(m, T[j % ny, i % nx], tone)
            ply = np.cos((b * 5.2 + a * 1.3) * np.pi)                      # two plies twisted around each other
            fib = np.where(m, ply, fib)
    fuzz = M.noise(6, 1.2, 2.6, S)
    k = (.50 + .50 * best ** .8) * (1 + .055 * tone + .05 * fib * best + .045 * fuzz + .03 * M.fractal(14, 14, 5, .8, S))
    k /= k.mean()
    base = M.to_linear(np.array([205, 193, 172], np.float32) / 255)
    mel = (M.noise(17, 3, 7, S) * .5 + tone * .5)[..., None] * np.array([.012, 0, -.02])
    save(OUT / "wool-albedo.webp", M.to_srgb(base * k[..., None] * (1 + mel)), 80)
    save(OUT / "wool-normal.webp", normal_map(best * 9 + fib * best * .8 + fuzz * .5, .55, True), 70)


def ink():
    a = np.asarray(Image.open(PLATES / "oak-house-ink.png").convert("RGB"), np.float32) / 255
    h, w = a.shape[:2]
    a = a[int(h * .012):int(h * .988), int(w * .012):int(w * .988)]
    a = resize(a, 683, 1024)
    save(OUT / "ink-albedo.webp", a * np.array([.95, .94, .915]), 86)


def garden():
    a = np.asarray(Image.open(PLATES / "oak-house-garden.png").convert("RGB"), np.float32) / 255
    a = np.stack([ndi.gaussian_filter(a[..., c], 5) for c in range(3)], -1)
    # morning haze: lift and soften, the garden is brighter than the room
    g = lum(a)[..., None]
    a = np.clip((g + (a - g) * .92) * .86 + .13, 0, 1)
    save(OUT / "garden-albedo.webp", resize(a, 683, 1024), 86)


def leaves():
    """Eight leaves of Enkianthus on one sheet (4 x 2 cells, tip up). The outline is geometry, the sheet is only colour."""
    C = 192
    out = np.zeros((2 * C, 4 * C, 3), np.float32)
    r = np.random.default_rng(6)
    pal = [(92, 118, 52), (104, 128, 60), (78, 106, 50), (118, 134, 62), (88, 112, 58), (134, 134, 58), (160, 126, 56), (100, 122, 50)]
    y, x = np.mgrid[0:C, 0:C].astype(np.float32) / C
    x, y = x * 2 - 1, 1 - y
    for i, p in enumerate(pal):
        c = np.array(p, np.float32) / 255
        ax = np.abs(x)
        vein = np.exp(-((((y - ax * .55) * 7.5) % 1 - .5) / .09) ** 2) * M.smoothstep(.02, .12, ax) * (1 - ax * .5)
        rib = np.exp(-(ax / (.035 * (1.3 - y))) ** 2)
        blot = fbm(C, C, 14, 4, 40 + i)
        a = c * (1 + .10 * blot)[..., None]
        a = a * (1 - .10 * M.smoothstep(.5, 1, ax))[..., None] + (rib * .16 + vein * .05)[..., None] * np.array([1, 1, .6])
        warm = M.smoothstep(.6, 1.25, y + .35 * ax + .12 * blot)[..., None] * r.uniform(.15, .75)
        a = a * (1 - warm) + np.array([.60, .37, .16]) * warm
        out[(i // 4) * C:(i // 4 + 1) * C, (i % 4) * C:(i % 4 + 1) * C] = a
    save(OUT / "leaf-albedo.webp", out, 88)


# title, typeface, cloth, ink, style, width and height in millimetres
BOOKS = [
    ("STILL WATER", "corbel", (214, 204, 184), (60, 56, 50), "foil", 21, 182), ("木と紙", "YuGothM.ttc", (232, 226, 212), (44, 42, 40), "obi", 17, 173),
    ("Kiln Notes", "georgia", (150, 96, 68), (232, 218, 194), "foil", 24, 188), ("手仕事の道", "YuGothM.ttc", (62, 72, 84), (226, 220, 206), "label", 26, 176),
    ("NORDIC ROOMS", "corbelb", (236, 233, 226), (40, 40, 40), "band", 28, 190), ("On Repair", "georgiai", (108, 114, 92), (230, 222, 200), "foil", 14, 170),
    ("静けさ", "YuGothL.ttc", (224, 214, 192), (52, 48, 44), "plain", 12, 173), ("Small Rivers", "georgia", (78, 98, 104), (228, 224, 212), "label", 22, 184),
    ("A YEAR OF MOSS", "corbel", (88, 96, 66), (226, 218, 190), "foil", 19, 180), ("Clay & Ash", "georgia", (56, 52, 50), (206, 172, 124), "foil", 25, 186),
    ("水草の庭", "YuGothM.ttc", (238, 234, 222), (58, 84, 62), "obi", 16, 173), ("TIDE TABLES", "corbelb", (186, 172, 146), (58, 50, 44), "band", 18, 178),
    ("The Long Table", "georgiai", (170, 152, 128), (64, 48, 36), "label", 23, 189), ("LINJE", "corbel", (200, 194, 184), (90, 60, 44), "plain", 15, 176),
]


def books():
    """Cloth and paper bound books. 2048 x 1024 sheet: spines on top (3.8 px per mm), below them a cover swatch per book
    and a strip of page edges. books.json lists the regions in Blender UV space (v up)."""
    W, H, K = 2048, 1024, 3.8
    alb, hgt, rgh = np.full((H, W, 3), .5, np.float32), np.zeros((H, W), np.float32), np.full((H, W), .85, np.float32)
    meta = {"books": []}
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    weave = (np.cos(xx * np.pi * .66) * np.cos(yy * np.pi * .66)) * .5 + .5 * ndi.gaussian_filter(np.random.default_rng(4).normal(0, 1, (H, W)), .8)
    r = np.random.default_rng(5)
    x = 8
    SW, SH = 134, 150
    for n, (title, face, cloth, inkc, style, w, h) in enumerate(BOOKS):
        w_, h_ = int(w * K), int(h * K)
        paper = style in ("obi", "band")
        c, k = np.array(cloth, np.float32) / 255, np.array(inkc, np.float32) / 255
        im = Image.new("L", (w_, h_), 0)
        d = ImageDraw.Draw(im)
        # all lettering runs down the spine, Japanese titles are set upright one below the other
        size = int(min(w_ * .38, 34))
        f = ImageFont.truetype("C:/Windows/Fonts/" + (face if face.endswith("ttc") else face + ".ttf"), size)
        if face.endswith("ttc"):
            for q, ch in enumerate(title):
                d.text((w_ / 2, h_ * .13 + q * size * 1.22), ch, fill=255, font=f, anchor="mm")
            end = h_ * .13 + (len(title) - .4) * size * 1.22
        else:
            box = d.textbbox((0, 0), title, font=f)
            t = Image.new("L", (box[2] + 20, size * 2), 0)
            ImageDraw.Draw(t).text((10, size), title, fill=255, font=f, anchor="lm")
            t = t.rotate(-90, expand=True)
            im.paste(255, (int(w_ / 2 - t.width / 2), int(h_ * .10)), t)
            end = h_ * .10 + box[2] + 10
        q = size * .16                                                    # printer's mark at the tail
        d.ellipse((w_ / 2 - q, h_ * .945 - q, w_ / 2 + q, h_ * .945 + q), outline=220, width=2)
        txt = np.asarray(im, np.float32) / 255
        a = np.broadcast_to(c, (h_, w_, 3)).copy()
        bump = np.zeros((h_, w_), np.float32)
        ys = np.arange(h_)[:, None] / h_
        if style == "label":                                              # pasted paper label
            m = (ys > .07) & (ys * h_ < end + h_ * .035)
            m = np.broadcast_to(m, (h_, w_)) & (np.abs(np.arange(w_) - w_ / 2) < w_ * .38)[None]
            a[m] = np.array([.90, .87, .79])
            bump += ndi.gaussian_filter(m.astype(np.float32), .7) * 1.4
            k = np.array([.17, .15, .13], np.float32)
        if style == "obi":                                                # paper band round the lower third
            m = np.broadcast_to(ys > .68, (h_, w_))
            a[m] = {1: np.array([.70, .28, .20]), 10: np.array([.47, .55, .42])}.get(n, np.array([.5, .5, .5]))
            bump += ndi.gaussian_filter(m.astype(np.float32), .6) * 1.0
        if style == "band":
            m = np.broadcast_to((ys > .76) & (ys < .80), (h_, w_))
            a[m] = k
        a = a * (1 - txt[..., None]) + k * txt[..., None]
        if style == "foil":
            bump -= ndi.gaussian_filter(txt, .6) * .8
        wv = weave[:h_, :w_]
        if not paper:
            a = a * (1 + .085 * wv)[..., None]
            bump += wv * .55
        # sun fading and rubbing at head, tail and joints
        e = np.minimum(np.minimum(ys, 1 - ys) * h_, np.broadcast_to(np.minimum(np.arange(w_), w_ - 1 - np.arange(w_))[None], (h_, w_)))
        rub = np.exp(-e / 3.5) * (.6 + .4 * np.clip(fbm(h_, w_, 24, 2, n, False), -1, 1.5))
        a = a * (1 - .12 * rub[..., None]) + np.array([.86, .82, .74]) * .12 * rub[..., None]
        a = a * (1 + .03 * fbm(h_, w_, 40, 3, 60 + n, False))[..., None]
        y0 = 8
        for q in range(-3, 4):                                            # bleed
            alb[y0:y0 + h_, np.clip(x + q, 0, W - 1)] = a[:, 0]
            alb[y0:y0 + h_, np.clip(x + w_ - 1 + q, 0, W - 1)] = a[:, -1]
        alb[y0:y0 + h_, x:x + w_] = a
        hgt[y0:y0 + h_, x:x + w_] = bump
        rgh[y0:y0 + h_, x:x + w_] = (.55 if paper else .86) - .25 * txt * (style == "foil")
        sx, sy = 8 + (n % 14) * (SW + 10), 760
        cov = c * (1 + (.0 if paper else .085) * weave[:SH, :SW] + .03 * fbm(SH, SW, 30, 3, 80 + n, False))[..., None]
        alb[sy - 4:sy + SH + 4, sx - 4:sx + SW + 4] = np.pad(cov, ((4, 4), (4, 4), (0, 0)), mode="edge")
        hgt[sy:sy + SH, sx:sx + SW] = 0 if paper else weave[:SH, :SW] * .55
        rgh[sy:sy + SH, sx:sx + SW] = .55 if paper else .86
        v = lambda q: 1 - q / H
        meta["books"].append(dict(w=w / 1000, h=h / 1000, spine=[(x + 1) / W, v(y0 + h_ - 1), (x + w_ - 1) / W, v(y0 + 1)],
                                  cover=[(sx + 1) / W, v(sy + SH - 1), (sx + SW - 1) / W, v(sy + 1)]))
        x += w_ + 12
    print("spines end at", x)
    y0, ph = 930, 80
    leaf = ndi.gaussian_filter1d(r.normal(0, 1, ph), .6)[:, None] * .055 + ndi.gaussian_filter1d(r.normal(0, 1, ph), 6)[:, None] * .1
    p = np.array([.87, .83, .74]) * (1 + leaf + .02 * fbm(ph, W - 16, 20, 3, 9, False))[..., None]
    alb[y0:y0 + ph, 8:W - 8] = p
    hgt[y0:y0 + ph, 8:W - 8] = leaf * 8
    meta["pages"] = [10 / W, 1 - (y0 + ph - 3) / H, (W - 10) / W, 1 - (y0 + 3) / H]
    save(OUT / "books-albedo.webp", alb, 88)
    save(OUT / "books-normal.webp", normal_map(hgt, 1.0), 74)
    save(OUT / "books-orm.webp", orm(np.clip(rgh, 0, 1)), 70)
    (OUT / "books.json").write_text(json.dumps(meta))


def maple(d, x, y, s, ang, r):
    """One maple leaf as a polygon with seven pointed lobes."""
    pts = []
    for k, (a, L) in enumerate(((-128, .45), (-85, .78), (-42, .96), (0, 1.1), (42, .96), (85, .78), (128, .45))):
        a0 = math.radians(a + ang)
        L *= s * r.uniform(.9, 1.1)
        for da, q in ((-14, .52), (0, 1.0), (14, .52)):
            pts.append((x + L * q * math.cos(a0 + math.radians(da)), y + L * q * math.sin(a0 + math.radians(da))))
        am = math.radians(a + ang + 21)
        pts.append((x + s * .27 * math.cos(am), y + s * .27 * math.sin(am)))
    d.polygon(pts, fill=255)


def sunpaper():
    """What the low sun draws on the shoji: soft shadows of a maple outside, warmer light between them, cooler shade.
    Stored as a linear multiplier around 1 (npy), plus a preview picture. Also marks the panel that slid behind its
    neighbour, which shows through the paper."""
    K = 400
    s = SHOJI
    W, H = int(s["w"] * K), int(s["h"] * K)
    r = np.random.default_rng(31)
    mask = np.zeros((H, W), np.float32)
    for layer, (sig, n, scale, dens) in enumerate(((4.0, 4, 1.0, .95), (10.0, 5, 1.25, .8), (24.0, 6, 1.5, .55))):
        im = Image.new("L", (W, H), 0)
        d = ImageDraw.Draw(im)

        def limb(x, y, a, L, wd, depth):
            m = 9
            for i in range(m):
                a += r.normal(0, .10) + .02
                x2, y2 = x + math.cos(a) * L / m, y + math.sin(a) * L / m
                d.line((x, y, x2, y2), fill=255, width=max(1, int(wd * (1 - i / m * .55))))
                x, y = x2, y2
                if depth < 2 and i > 1 and r.random() < .55:
                    limb(x, y, a + r.choice([-1, 1]) * r.uniform(.45, .95), L * r.uniform(.35, .55), wd * .5, depth + 1)
                if depth > 0 and r.random() < .75:
                    for _ in range(int(r.integers(1, 3))):
                        maple(d, x + r.normal(0, 14), y + r.normal(0, 14), r.uniform(9, 17) * scale, r.uniform(0, 360), r)
        for i in range(n):
            # the tree stands towards the back corner; its branches come in from the top right and thin out to the front
            limb(W * r.uniform(.62, 1.05), -H * r.uniform(0, .12), math.radians(r.uniform(120, 172)), H * r.uniform(.75, 1.25), 9 * scale, 0)
        m = ndi.gaussian_filter(np.asarray(im, np.float32) / 255, sig)
        mask = 1 - (1 - mask) * (1 - np.clip(m, 0, 1) * dens)
    y = np.linspace(1, 0, H)[:, None]
    lit = (1.06 - .20 * (1 - y) ** 2.2) * np.ones((1, W))
    sun, shade = np.array([1.04, 1.0, .92]), np.array([.42, .445, .455])
    a = lit[..., None] * (sun * (1 - mask[..., None]) + shade * mask[..., None])
    a *= (1 + .035 * fbm(H, W, 70, 3, 5, False))[..., None]
    # panel four (nearest the back corner) stands behind panel three
    pw = panel_width()
    x0 = s["w"] - s["slide"] - pw
    x3 = 2 * (pw - s["overlap"])
    X = np.arange(W) / K
    Y = (H - 1 - np.arange(H)) / K
    ov = ((X > x0) & (X < x3 + pw)).astype(np.float32)[None] * np.ones((H, 1), np.float32)
    fr = np.zeros((H, W), np.float32)
    fr[:, (X > x0) & (X < x0 + s["stile"])] = 1
    cw = (pw - 2 * s["stile"]) / s["cols"]
    ch = (s["h"] - s["top"] - s["bottom"]) / s["rows"]
    for i in range(1, s["cols"]):
        fr[:, np.abs(X - x0 - s["stile"] - cw * i) < s["bar"] / 2] = .8
    for j in range(1, s["rows"]):
        fr[np.ix_(np.abs(Y - s["bottom"] - ch * j) < s["bar"] / 2, (X > x0) & (X < x0 + pw))] = .8
    fr *= ov
    a *= 1 - .24 * ndi.gaussian_filter(ov, (0, 3))[..., None]
    a *= 1 - .52 * ndi.gaussian_filter(fr, 3.2)[..., None]
    np.save(OUT / "sunpaper.npy", a.astype(np.float32))
    save(OUT / "sunpaper.webp", np.clip(a / 1.2, 0, 1), 92)
    (OUT / "shoji.json").write_text(json.dumps({**s, "panel": pw, "x4": x0, "scale": 1.2}))


def panel_width():
    s = SHOJI
    return (s["w"] + 3 * s["overlap"]) / 4


ALL = ["oak", "floor", "limewash", "glaze", "tenmoku", "washi", "lampshade", "linen", "wool", "ink", "garden", "leaves", "books", "sunpaper"]
if __name__ == "__main__":
    for f in sys.argv[1:] or ALL:
        globals()[f]()
