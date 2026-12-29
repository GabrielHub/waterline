"""Embedded textures of the night lounge: limewash, terrazzo, velvet, linen, boucle, canvas, city views.
Run with the system Python:  python night-lounge_textures.py [names]"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from roomtex import *

OUT = ROOT / "assets-src/renders/night-lounge/tex"
SHARED = ROOT / "public/assets/materials"
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - .055)


def seamless_x(a, w):
    """Blend the right edge into the left one over w pixels, with a ragged border so that no straight seam shows."""
    h, W = a.shape[:2]
    t = np.linspace(0, 1, w)[None] + .16 * fbm(h, w, 26, 4, 77, wrap=False)
    t = np.clip((t - .5) * 2.4 + .5, 0, 1)
    t = (t * t * (3 - 2 * t))
    t[:, 0], t[:, -1] = 0, 1
    t = t[..., None]
    out = a[:, :W - w].copy()
    out[:, :w] = a[:, W - w:] * (1 - t) + a[:, :w] * t
    return out


def limewash():
    """Three metres of dark limewash as one square tile. The brush clouds are the plate's, the wrap is blended."""
    a = lin(load(ROOMS / "night-lounge-limewash.png"))
    a = resize(a, 2560, 1707)
    a = seamless_x(a, 512)                                                    # 2048 x 1707
    a = np.transpose(np.concatenate([a, a[700:700 + 1000, ::-1]], 0)[:2560], (1, 0, 2))
    # the second piece is mirrored, so its joint needs the same soft blend
    top = np.transpose(a, (1, 0, 2))
    A, B = top[:1707], top[1707:]
    w = 420
    t = np.clip((np.linspace(0, 1, w)[:, None] + .16 * fbm(w, 2048, 26, 4, 78) - .5) * 2.4 + .5, 0, 1)[..., None]
    full = np.concatenate([A[:-w], A[-w:] * (1 - t) + B[:w] * t, B[w:]], 0)
    full = np.transpose(seamless_x(np.transpose(full, (1, 0, 2)), full.shape[0] - 2048), (1, 0, 2))
    m = full.mean((0, 1))
    l = lum(full) / lum(m)
    fine = lum(lin(load(SHARED / "limewash-plaster/albedo.webp")))
    fine = np.tile(resize(fine / fine.mean(), 820, 820), (3, 3))[:2048, :2048]
    l = np.clip(l, .3, 3) ** 1.12
    tone = np.array([.0590, .0515, .0415])                                    # warm charcoal, a little less olive than the plate
    chalk = np.clip(l - 1, 0, 1)[..., None]
    col = tone * l[..., None] * (1 + chalk * np.array([.02, .04, .10])) * (1 + .18 * (fine - 1))[..., None]
    save(OUT / "limewash-albedo.webp", srgb(col), 90)
    g = l - ndi.gaussian_filter(l, 9, mode="wrap")
    h = ndi.gaussian_filter(g, .8, mode="wrap") * 7 + ndi.gaussian_filter(l, 3, mode="wrap") * 2.2 + ndi.gaussian_filter(fine, 1.6) * 1.1
    save(OUT / "limewash-normal.webp", resize(normal_map(h, 1.0, True).astype(np.float32), 1536, 1536), 80)


def terrazzo():
    """Dark ground terrazzo, 1.5 m tile: crushed bone, grey, green and black marble in a charcoal binder."""
    S, M = 2048, 1.5
    r = np.random.default_rng(4)
    pxm = S / M
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    P = np.stack([xx, yy], -1)
    warp = np.stack([fbm(S, S, 9, 2, 1), fbm(S, S, 9, 2, 2)], -1)
    stones = []
    for name, k, tint, share in (("carrara-marble", .40, (1.0, .92, .80), .24), ("travertine", .30, (1.0, .92, .80), .13), ("verde-marble", .95, (1.35, 1.05, 1.0), .17),
                                 ("nero-marquina-marble", 1.0, (1.2, 1.15, 1.1), .18), ("petrified-wood", .42, (1.1, .82, .56), .08), ("concrete", .22, (1.0, .94, .86), .20)):
        t = lin(load(SHARED / name / "albedo.webp"))
        t = resize(t, 1024, 1024) if t.shape[0] != 1024 else t
        stones.append((t * k * np.array(tint), share))
    share = np.cumsum([s for _, s in stones])
    share /= share[-1]
    f1, f2 = fbm(S, S, 60, 4, 3), fbm(S, S, 1.0, 2, 6)
    binder = np.array([.0275, .0255, .0230]) * (1 + .10 * f1 + .16 * f2)[..., None]
    col, chip = binder.copy(), np.zeros((S, S), np.float32)
    edge = np.full((S, S), 1e3, np.float32)
    taken = np.zeros((S, S), bool)
    for size, prob, gap, wp in ((.046, .13, .0040, 2.3), (.027, .27, .0026, 1.7), (.0140, .40, .0016, 1.1), (.0066, .46, .0009, .7), (.0034, .40, .0006, .4)):
        n = int(round(M / size))
        c = (np.stack(np.meshgrid(np.arange(n), np.arange(n), indexing="ij"), -1).reshape(-1, 2) + r.uniform(0, 1, (n * n, 2))) / n * S
        tree = cKDTree(c % S, boxsize=S)
        d, i = tree.query((P + warp * wp).reshape(-1, 2) % S, k=2, workers=4)
        e = ((d[:, 1] - d[:, 0]) * .5).reshape(S, S).astype(np.float32)          # distance to the border of the cell
        i = i[:, 0].reshape(S, S)
        pick = r.random(n * n) < prob
        shrink = r.uniform(.35, 2.6, n * n) * gap * pxm
        inside = pick[i] & (e > shrink[i])
        # a chip that would touch a larger one is left out completely
        near = ndi.distance_transform_edt(~np.pad(taken, 8, mode="wrap"))[8:-8, 8:-8] < max(gap * pxm * .8, 1)
        hit = np.zeros(n * n, bool)
        hit[np.unique(i[inside & near])] = True
        inside &= ~hit[i]
        kind = np.searchsorted(share, r.random(n * n))
        off, amp = r.integers(0, 1024, (n * n, 2)), r.lognormal(0, .20, n * n)
        a = np.clip((e - shrink[i]) / 1.2, 0, 1) * inside
        for k, (t, _) in enumerate(stones):
            m = inside & (kind[i] == k)
            s = t[(yy[m].astype(int) + off[i[m], 0]) % 1024, (xx[m].astype(int) + off[i[m], 1]) % 1024]
            mean = t.mean((0, 1))
            s = (s * .55 + mean * .45) * amp[i[m]][:, None]
            col[m] = col[m] * (1 - a[m][:, None]) + s * a[m][:, None]
        chip = np.maximum(chip, a)
        taken |= inside
    print("chips cover", f"{chip.mean():.0%}")
    pin = ndi.gaussian_filter((r.random((S, S)) > .99985).astype(np.float32), 1.1, mode="wrap") * 7 * (1 - chip)
    col = col * (1 - .6 * np.clip(pin, 0, 1))[..., None]
    save(OUT / "terrazzo-albedo.webp", srgb(np.clip(col, 0, 1)), 90)
    wear = fbm(S, S, 120, 4, 8)
    rough = np.clip(.27 - .07 * chip + .030 * wear + .3 * np.clip(pin, 0, 1), .12, .8)
    save(OUT / "terrazzo-orm.webp", resize(orm(rough.astype(np.float32)), 1024, 1024), 84)
    h = ndi.gaussian_filter(chip, 1.0, mode="wrap") * .5 - np.clip(pin, 0, 1) * 2 + fbm(S, S, 26, 3, 9) * .12
    save(OUT / "terrazzo-normal.webp", resize(normal_map(h, .55, True).astype(np.float32), 1024, 1024), 80)


def walnut():
    """Fumed walnut for panels and doors: the shared veneer, darker and far less red."""
    a = lin(load(SHARED / "walnut/albedo.webp"))
    l = lum(a) / lum(a).mean()
    hue = a / np.maximum(lum(a), 1e-4)[..., None]
    hue = hue / hue.mean((0, 1))
    col = np.array([.094, .0500, .0305]) * (l ** .86)[..., None] * hue ** .35
    save(OUT / "walnut-albedo.webp", srgb(np.clip(col, 0, 1)), 90)


def velvet():
    """Rust coloured cotton velvet with a brushed nap: patches where the pile lies the other way. 0.5 m tile."""
    S = 1024
    a, b = fbm(S, S, 40, 3, 21), fbm(S, S, 8, 3, 22)
    n = np.random.default_rng(23).normal(0, 1, (S, S))
    fine = ndi.gaussian_filter(n, (2.2, .55), mode="wrap")
    fine /= fine.std()
    streak = ndi.gaussian_filter(np.random.default_rng(24).normal(0, 1, (S, S)), (26, 2.2), mode="wrap")
    streak /= streak.std()
    nap = np.tanh((ndi.gaussian_filter(a, (22, 4), mode="wrap") + .25 * b) * 1.3)
    base = np.array([.112, .0295, .0135])
    col = base * (1 + .15 * nap + .05 * streak + .12 * fine)[..., None] * (1 + np.array([.0, .10, .14]) * nap[..., None])
    save(OUT / "velvet-albedo.webp", srgb(np.clip(col, 0, 1)), 86)
    save(OUT / "velvet-normal.webp", normal_map(fine * .40 + streak * .25 + a * .5, .8, True), 78)


def weave(S, nx, ny, seed, slub=.35):
    """Height of a plain weave with uneven threads, tileable."""
    r = np.random.default_rng(seed)
    y, x = np.mgrid[0:S, 0:S] / S
    wob = fbm(S, S, 30, 3, seed) * .0016
    u, v = (x + wob) * nx, (y + wob) * ny
    wu = ndi.gaussian_filter1d(r.normal(0, 1, (S, nx)), 40, axis=0, mode="wrap")
    wv = ndi.gaussian_filter1d(r.normal(0, 1, (ny, S)), 40, axis=1, mode="wrap")
    wu, wv = wu / wu.std(), wv / wv.std()
    iu, iv = np.floor(u).astype(int) % nx, np.floor(v).astype(int) % ny
    tu, tv = wu[np.arange(S)[:, None], iu], wv[iv, np.arange(S)[None]]
    over = (iu + iv) % 2
    hu, hv = np.abs(np.sin(np.pi * u)) ** .7 * (1 + slub * tu), np.abs(np.sin(np.pi * v)) ** .7 * (1 + slub * tv)
    return (np.where(over, hu, hv * .82) + .35 * np.where(over, hv, hu)).astype(np.float32), (tu * .5 + tv * .5).astype(np.float32)


def linen():
    """Heavy dark linen for the curtains, 0.3 m tile."""
    S = 1024
    h, slub = weave(S, 200, 176, 31)
    h = (h - h.mean()) / h.std()
    col = np.array([.066, .058, .046]) * (1 + .20 * h + .10 * slub + .05 * fbm(S, S, 40, 3, 32))[..., None]
    save(OUT / "linen-albedo.webp", srgb(np.clip(col, 0, 1)), 82)
    save(OUT / "linen-normal.webp", normal_map(h * .55 + slub * .4, .8, True), 74)


def boucle():
    """Looped wool in warm white, 0.36 m tile: layers of small yarn loops over a closed ground."""
    S = 1024
    r = np.random.default_rng(41)
    H = np.full((S, S), .30, np.float32)
    yy, xx = np.mgrid[-24:25, -24:25]
    for layer, n in ((.0, 5200), (.22, 4200), (.40, 2600)):
        for (cy, cx), q in zip(r.uniform(0, S, (n, 2)), r.uniform(8, 15, n)):
            a = r.uniform(0, np.pi)
            u, v = xx * np.cos(a) + yy * np.sin(a), -xx * np.sin(a) + yy * np.cos(a)
            d = np.sqrt((u / 1.35) ** 2 + v ** 2) / q
            ph = np.arctan2(v, u)
            loop = np.exp(-((d - .60) / .22) ** 2) * (.85 + .15 * np.cos(ph * 9 + d * 8)) * (np.abs(((ph / np.pi + r.uniform(0, 2)) % 2) - 1) > .22)
            iy, ix = (yy + int(cy)) % S, (xx + int(cx)) % S
            H[iy, ix] = np.maximum(H[iy, ix], (layer + .55 * loop * r.uniform(.8, 1.1)) * (loop > .15))
    H = ndi.gaussian_filter(H, .7, mode="wrap")
    H = (H - H.min()) / (H.max() - H.min())
    deep = np.clip(H / np.maximum(ndi.gaussian_filter(H, 6, mode="wrap"), .05), .4, 1.4)
    col = np.array([.60, .54, .44]) * (.50 + .50 * deep / 1.2)[..., None] * (1 + .015 * fbm(S, S, 60, 3, 43))[..., None]
    save(OUT / "boucle-albedo.webp", srgb(np.clip(col, 0, 1)), 84)
    save(OUT / "boucle-normal.webp", normal_map(H * 9, 1.0, True), 76)


def canvas():
    a = load(ROOMS / "night-lounge-canvas.png")
    save(OUT / "canvas-albedo.webp", a, 91)
    l = lum(lin(a))
    d = l / np.maximum(ndi.gaussian_filter(l, 12), .01)
    save(OUT / "canvas-normal.webp", normal_map(np.clip(d, .4, 1.8) * 5, .9), 82)


AZ, EL, PPD = (-8.0, 140.0), (-48.0, 60.0), 12        # what the backdrop covers, in degrees; pixels per degree
PLATE = 65.0                                          # degrees across one plate, mirrored to both sides


def city(name, tone):
    """Unrolls a view plate over the whole backdrop. Stored as sRGB of E / 8, E being the irradiance for the lightmap."""
    a = lin(load(ROOMS / f"night-lounge-city-{name}.png"))
    h, w = a.shape[:2]
    W, H = int((AZ[1] - AZ[0]) * PPD), int((EL[1] - EL[0]) * PPD)
    az = AZ[0] + (np.arange(W) + .5) / PPD
    el = EL[1] - (np.arange(H) + .5) / PPD
    t = (az - 25) / PLATE
    u = 1 - np.abs(t % 2 - 1)                                                     # 25 to 90 degrees shows the plate as it is
    half = PLATE * h / w / 2
    v = .5 - el / half / 2
    X, Y = np.meshgrid(u * (w - 1), np.clip(v, 0, 1) * (h - 1))
    out = np.stack([ndi.map_coordinates(a[..., k], [Y, X], order=1, mode="nearest") for k in range(3)], -1)
    # below the plate: other blocks of the same city, nearer, darker and a little larger
    u2 = 1 - np.abs((t + .37) % 2 - 1)
    X, Y = np.meshgrid((.08 + .8 * u2) * (w - 1), np.clip(.60 + (v - 1) * .62, 0, 1) * (h - 1))
    low = np.stack([ndi.map_coordinates(a[..., k], [Y, X], order=1, mode="nearest") for k in range(3)], -1)
    rag = np.clip((v[:, None] - .97 + .02 * fbm(H, W, 40, 3, 9)) / .05, 0, 1)[..., None]
    out = out * (1 - rag) + low * rag
    # the open sky above the plate: its topmost rows as one even tone
    sky = a[:int(h * .05)].mean((0, 1))
    k = np.clip((.16 - v) / .15, 0, 1)[:, None, None]
    out = out * (1 - k) + sky * k
    dark = 1 - .55 * np.clip((v - .85) / .7, 0, 1)[:, None, None]
    E = np.clip(tone(out, el[:, None]) * dark, 0, 8)
    im = Image.fromarray((np.clip(srgb(E / 8), 0, 1) * 255 + .5).astype(np.uint8))
    im.save(OUT / f"city-{name}.png")
    print("city", name, im.size, "E mean", E.mean((0, 1)).round(3), "99%", np.percentile(E, 99).round(2))


def views():
    city("day", lambda c, el: c * 7.4)
    # lamps in a photograph clip at white: give the brightest discs back some of their real strength
    mute = lambda c, el: c + (lum(c)[..., None] * np.array([.80, .95, 1.35]) - c) * .45 * np.clip((el + 1) / 6, 0, 1)[..., None]
    city("night", lambda c, el: mute(c, el) * 2.6 * (1 + 3.2 * np.clip(lum(c), 0, 1)[..., None] ** 1.1))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for f in (sys.argv[1:] or ["limewash", "terrazzo", "walnut", "velvet", "linen", "boucle", "canvas", "views"]):
        globals()[f]()
