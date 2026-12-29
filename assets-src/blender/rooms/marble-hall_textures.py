"""Embedded textures of the marble hall: two book-match slabs, courtyard view, boucle, patinated bronze, satin bronze trim,
stoneware glaze, alabaster. Run once with the system Python:  python marble-hall_textures.py [name ...]"""
import sys
from pathlib import Path
import numpy as np
from scipy import ndimage as ndi
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from roomtex import *

SRC = ROOT / "assets-src/plates/marble-hall"
MAT = ROOT / "public/assets/materials"
OUT = ROOT / "assets-src/renders/marble-hall/tex"
lin = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def slabs():
    """Even out scan falloff and bring both slabs to the tone of the shared Carrara, so that frames and fields are one quarry."""
    ref = load(MAT / "carrara-marble/albedo.webp")
    for n in "ab":
        a = load(SRC / f"marble-hall-slab-{n}.png")
        low = ndi.gaussian_filter(lum(a), 220, mode="reflect")
        a = a * (low.mean() / low)[..., None] ** .7
        hi = np.percentile(lum(a), 90)
        a = a * (np.percentile(lum(ref), 88) / hi)
        g = lum(a)[..., None]
        a = g + (a - g) * .8 + (ref.mean((0, 1)) - lum(ref).mean()) * .5
        save(OUT / f"slab-{n}.webp", a, 90)


def view():
    a = load(SRC / "marble-hall-courtyard.png")
    a = ndi.gaussian_filter(a, (2.2, 2.2, 0), mode="nearest")
    save(OUT / "view.webp", resize(a, 1280, 853), 84)


def boucle():
    a = load(SRC / "marble-hall-boucle.png")
    n = min(a.shape[:2])
    a = a[:n, :n]
    low = ndi.gaussian_filter(a, (90, 90, 0), mode="reflect")
    a = a * (low.mean((0, 1)) / low)
    # make it tile: blend with a copy shifted by half, weights fall to 0 at the border of each copy
    h = n // 2
    t = np.abs(np.linspace(-1, 1, n))
    w = np.clip((1 - np.maximum(t[:, None], t[None])) / .22, 0, 1)
    w = np.clip((w - .5 + .16 * fbm(n, n, 7, 3, 31)) / .10 + .5, 0, 1)          # cut along the loops, not a soft cross-fade
    w[(np.maximum(t[:, None], t[None]) > .985)] = 0
    w = (w * w * (3 - 2 * w))[..., None]
    a = a * w + np.roll(a, (h, h), (0, 1)) * (1 - w)
    a = resize(a, 1024, 1024)
    l = lum(a)
    hgt = ndi.gaussian_filter(l, 1.0, mode="wrap") - ndi.gaussian_filter(l, 22, mode="wrap")
    a = a * (np.array([.80, .755, .68]) / a.mean((0, 1)))
    a = a.mean((0, 1)) + (a - a.mean((0, 1))) * .92
    save(OUT / "boucle.webp", a, 86)
    save(OUT / "boucle-normal.webp", resize(normal_map(hgt * 34, 1, True), 768, 768), 84)


def patina():
    """Hand rubbed brown bronze for the sculpture. u runs along the band, v around it: the edges are at v = 0 and .5."""
    h, w = 768, 1536
    v = (np.arange(h) + .5)[:, None] / h
    edge = np.minimum(np.minimum(np.abs(v), np.abs(v - 1)), np.abs(v - .5)) * 2          # 0 at an edge, .5 at the crown
    n1, n2, n3 = fbm(h, w, 60, 5, 1), fbm(h, w, 14, 4, 2), fbm(h, w, 2.2, 3, 3)
    streak = ndi.gaussian_filter(np.random.default_rng(4).normal(0, 1, (h, w)).astype(np.float32), (.6, 26), mode="wrap")
    streak /= streak.std()
    wear = np.clip(1 - edge / np.clip(.050 + .018 * n1 + .010 * n2, .016, .12), 0, 1) ** 1.4
    deep, warm, gold, green = lin("#4d3524"), lin("#8b6040"), lin("#d2a268"), lin("#5b6a55")
    m = np.clip(.42 + .20 * n1 + .07 * n2 + .04 * streak, 0, 1)[..., None]
    a = deep * (1 - m) + warm * m
    g = np.clip((n1 * -.6 + n2 * .5 - .75) * .5, 0, .32)[..., None]
    a = a * (1 - g) + green * g
    a = a * (1 - wear[..., None] * .85) + gold * wear[..., None] * .85
    a = a * (1 + .035 * n3[..., None])
    r = np.clip(.33 + .055 * n1 * -1 + .03 * n2 + .025 * n3 + .02 * streak - .10 * wear + .25 * g[..., 0], .16, .7)
    save(OUT / "patina.webp", a, 90)
    save(OUT / "patina-orm.webp", orm(r, np.clip(1 - g[..., 0] * 1.6, 0, 1)), 88)
    save(OUT / "patina-normal.webp", resize(normal_map(n2 * .5 + n3 * .22 + n1 * 1.2, .55, True), w // 2, h // 2), 88)


def trim():
    """Satin bronze for bars, bands and fittings: the shared aged brass, darker and browner."""
    a = resize(load(MAT / "aged-brass/albedo.webp"), 512, 512)
    l = lum(a)[..., None]
    a = (l + (a - l) * .55) * np.array([.90, .765, .62]) * 1.0
    a = a.mean((0, 1)) + (a - a.mean((0, 1))) * .45                # calm, or thin bars look like wood
    a *= np.array([.90, .86, .84])
    o = resize(load(MAT / "aged-brass/orm.webp"), 512, 512)
    save(OUT / "trim.webp", a, 88)
    save(OUT / "trim-orm.webp", orm(np.clip(o[..., 1] * .8 - .01, 0, 1), np.ones_like(l[..., 0])), 86)


def plaster():
    """The shared limewash, calmer and closer to grey stone, so that it does not turn yellow between marble and travertine."""
    a = resize(load(MAT / "limewash-plaster/albedo.webp"), 1024, 1024)
    l = lum(a)
    l = l - ndi.gaussian_filter(l, 90, mode="wrap") + l.mean()
    d = (l - l.mean()) * .50 + .012 * fbm(1024, 1024, 70, 4, 41)
    tone = lin("#dedad3")
    save(OUT / "plaster.webp", tone * (1 + d / l.mean())[..., None] + np.array([.012, .002, -.012]) * np.clip(-d * 14, -.6, 1)[..., None], 86)
    n = resize(load(MAT / "limewash-plaster/normal.webp"), 768, 768)
    save(OUT / "plaster-normal.webp", n, 82)


def stoneware():
    """Wheel thrown floor vase. u around, v from the foot (bottom row) to the lip: iron brown body, dry ash glaze from the
    shoulder that breaks over the throwing rings."""
    h = w = 1024
    y = 1 - (np.arange(h) + .5)[:, None] / h
    x = np.arange(w)[None] / w
    n1, n2, n3 = fbm(h, w, 70, 5, 11), fbm(h, w, 12, 4, 12), fbm(h, w, 1.5, 3, 13)
    around = ndi.gaussian_filter(np.random.default_rng(5).normal(0, 1, (h, w)).astype(np.float32), (1.2, 70), mode="wrap")
    around /= around.std()
    rings = np.sin(2 * np.pi * (y * 46 + .35 * np.sin(2 * np.pi * x) * .5 + .3 * ndi.gaussian_filter1d(np.random.default_rng(6).normal(0, 1, h), 30)[:, None] * 5))
    line = .58 + .030 * n1 + .020 * np.sin(2 * np.pi * (x * 3 + .2)) + .012 * np.sin(2 * np.pi * (x * 11 + .6))
    ash = np.clip((y - line) / .20 + .07 * n2 + .07 * rings, 0, 1)
    ash = ash * ash * (3 - 2 * ash)
    body, dark, glaze, rust = lin("#3a312a"), lin("#231d19"), lin("#a59c8a"), lin("#7a5a3c")
    m = np.clip(.5 + .22 * n1 + .10 * around + .05 * rings, 0, 1)[..., None]
    a = dark * (1 - m) + body * m
    t = np.clip(ash * (.62 + .10 * n2 + .12 * around * .5), 0, 1)[..., None]
    a = a * (1 - t) + glaze * t
    rim = np.exp(-((ash - .30) / .20) ** 2)[..., None] * .55
    a = a * (1 - rim) + rust * rim
    r = np.random.default_rng(9)
    spots = ndi.gaussian_filter((r.random((h, w)) > .9990).astype(np.float32), 1.3, mode="wrap")
    spots = np.clip(spots * 9, 0, 1)[..., None]
    a = a * (1 - spots * .55) + dark * spots * .55
    a = a * (1 + .03 * n3[..., None])
    save(OUT / "stoneware.webp", a, 88)
    save(OUT / "stoneware-orm.webp", orm(np.clip(.62 - .20 * ash + .05 * n2 + .03 * n3, .25, .9)), 84)
    save(OUT / "stoneware-normal.webp", resize(normal_map(rings * .55 + around * .45 + n2 * .6 + n3 * .25, .8, True), 768, 768), 86)


def alabaster():
    """Cloudy translucent stone with soft honey bands that run slantwise."""
    n = 512
    r = np.random.default_rng(21)
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    warp = fbm(n, n, 60, 4, 22) * .055
    band = sum(k * np.sin(2 * np.pi * (f * (x + y) + warp * f * 1.4 + r.random())) for f, k in ((1, .5), (3, .35), (5, .22), (9, .10)))
    cloud = fbm(n, n, 34, 5, 23)
    t = np.clip(.45 + .32 * band + .10 * cloud, 0, 1)[..., None]
    a = lin("#f0e6d4") * (1 - t) + lin("#dcc6a2") * t
    save(OUT / "alabaster.webp", a * (1 + .012 * fbm(n, n, 3, 3, 24)[..., None]), 88)


if __name__ == "__main__":
    for f in sys.argv[1:] or ["slabs", "view", "boucle", "patina", "trim", "plaster", "stoneware", "alabaster"]:
        globals()[f]()
