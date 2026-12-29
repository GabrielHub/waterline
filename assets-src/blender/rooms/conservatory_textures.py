"""Embedded textures of the conservatory: foliage atlas, garden view, painted iron, flagstones, moss, wicker, ticking,
dirty glass. System Python:  python conservatory_textures.py [name ...]      names: atlas view iron slate moss stone wicker ticking glass soil"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from roomtex import ROOT, load, lum, resize, normal_map, fbm, orm, save

PL = ROOT / "assets-src/plates"
OUT = ROOT / "assets-src/renders/conservatory/tex"
MAT = ROOT / "public/assets/materials"


def save_rgba(path, a, q=88):
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8), "RGBA").save(path, quality=q, method=6, exact=True, alpha_quality=90)
    print(path.name, a.shape[1], "x", a.shape[0], f"{path.stat().st_size / 1024:.0f} KB")


# ------------------------------------------------------------------------------------------------ foliage atlas
def cut(plate, lo=.035, hi=.085, min_area=900):
    """Separate the specimens of a black plate. Returns [(rgb, alpha, row centre, column centre)] in reading order."""
    a = load(plate)
    m = a.max(-1)
    solid = ndi.binary_fill_holes(m > (lo + hi) / 2)
    lab, n = ndi.label(ndi.binary_dilation(solid, iterations=1))
    items = []
    for i, s in enumerate(ndi.find_objects(lab)):
        own = lab[s] == i + 1
        if own.sum() < min_area:
            continue
        s = tuple(slice(max(k.start - 3, 0), min(k.stop + 3, a.shape[d])) for d, k in enumerate(s))
        own = lab[s] == i + 1
        al = np.clip((m[s] - lo) / (hi - lo), 0, 1)
        al = np.maximum(al, ndi.binary_erosion(solid[s], iterations=2)) * own
        # colour bleeds outwards, so that mipmaps never mix in the black background
        core = al > .97
        idx = ndi.distance_transform_edt(~core, return_distances=False, return_indices=True)
        rgb = a[s][idx[0], idx[1]]
        items.append((rgb, al, (s[0].start + s[0].stop) / 2, (s[1].start + s[1].stop) / 2))
    return items


def rows(items, counts):
    """Sort specimens into rows of known length."""
    items = sorted(items, key=lambda q: q[2])
    out = []
    for c in counts:
        out.append(sorted(items[:c], key=lambda q: q[3]))
        items = items[c:]
    return out


def grade(rgb, gain=(1, 1, 1), sat=1.0, gamma=1.0):
    x = np.clip(rgb, 0, 1) ** gamma * np.asarray(gain)
    g = lum(x)[..., None]
    return np.clip(g + (x - g) * sat, 0, 1)


def atlas(S=2048):
    leaves = rows(cut(PL / "conservatory/conservatory-leaves.png"), (6, 6, 6))
    fronds = rows(cut(PL / "conservatory/conservatory-fronds.png"), (12, 10, 6))
    moss = rows(cut(PL / "plants/moss-strands.png"), (5, 5))
    groups = [("ivy", leaves[0], .80, dict(gain=(.92, .92, .90), sat=.92)), ("pelargonium", leaves[1], .84, dict(gain=(.88, .86, .84), sat=.86)),
              ("lemon", leaves[2], .62, dict(gain=(.88, .88, .84), sat=.88)), ("pinna", fronds[0][:9] + fronds[0][11:], 1.0, dict(gain=(.80, .84, .82), sat=.82)),
              ("palm", fronds[1][:9], 1.0, dict(gain=(1.02, 1.0, 1.0), sat=.86)), ("strap", fronds[2], 1.18, dict(gain=(.72, .80, .74), sat=.86)),
              ("sprig", moss[0] + moss[1], .55, dict(gain=(.80, .78, .62), sat=.80))]
    extra = PL / "conservatory/conservatory-flowers.png"
    if extra.exists():
        f = rows(cut(extra), (6, 6, 5))
        groups += [("floret", f[0], .62, dict(gain=(1.06, 1.12, 1.1), sat=.86, gamma=.86)), ("side", f[1][:3], .62, dict(sat=.92)), ("bud", f[1][3:], .62, dict(sat=.9)), ("packet", f[2], .66, dict(gain=(.9, .88, .84), sat=.85))]
    cells = []
    for name, items, k, g in groups:
        for rgb, al, *_ in items:
            joint = None
            if name in ("ivy", "pelargonium"):                                     # the petiole is modelled: rub it out, remember where it joins
                blade = ndi.binary_dilation(ndi.binary_opening(al > .4, ndi.generate_binary_structure(2, 1), iterations=8), iterations=4) & (al > 0)
                stalk = (al > .4) & ~blade
                lab, _ = ndi.label(stalk)
                stalk = lab == np.argmax(np.bincount(lab.ravel())[1:]) + 1
                r, c = np.nonzero(stalk)
                rb, cb = np.nonzero(blade)
                box = (slice(rb.min(), rb.max() + 1), slice(cb.min(), cb.max() + 1))
                joint = ((c[r <= r.min() + 4].mean() - cb.min()) / (cb.max() + 1 - cb.min()), np.clip((rb.max() + 1 - r.min()) / (rb.max() + 1 - rb.min()), 0, 1))
                rgb, al = rgb[box], (al * blade)[box]
            h, w = al.shape
            W, H = max(8, round(w * k)), max(8, round(h * k))
            cells.append((name, grade(resize(rgb, W, H), **g), np.clip(resize(al, W, H), 0, 1), joint))
    cells.sort(key=lambda c: -c[2].shape[0])
    alb, alpha, hgt = np.zeros((S, S, 3), np.float32), np.zeros((S, S), np.float32), np.zeros((S, S), np.float32)
    alb[:] = (.16, .24, .09)
    P, x, y, shelf, meta = 6, 6, 6, 0, {}
    for name, c, a, joint in cells:
        h, w = a.shape
        if x + w + P > S:
            x, y, shelf = P, y + shelf + 2 * P, 0
        if y + h + P > S:
            raise SystemExit(f"atlas full at {name} {w}x{h}")
        shelf = max(shelf, h)
        big = np.pad(c, ((P - 1, P - 1), (P - 1, P - 1), (0, 0)), mode="edge")
        alb[y - P + 1:y + h + P - 1, x - P + 1:x + w + P - 1] = big
        alpha[y:y + h, x:x + w] = a
        l = lum(c)
        d = np.minimum(ndi.distance_transform_edt(a > .5), 14) / 14
        hgt[y:y + h, x:x + w] = (l - ndi.gaussian_filter(l, 7)) * (-9 if name in ("ivy", "pelargonium", "lemon") else -5) + d * 1.6
        # outline: left and right edge at 25 heights from the base (bottom) to the tip, in cell units
        on = a > .30
        L, R = [], []
        for t in np.linspace(0, 1, 25):
            r0, r1 = int((1 - t - .021) * h), int((1 - t + .021) * h) + 1
            q = np.nonzero(on[max(r0, 0):min(r1, h)].any(0))[0]
            L.append(float(q[0] / w) if len(q) else .5)
            R.append(float((q[-1] + 1) / w) if len(q) else .5)
        base = np.nonzero(on[-max(3, h // 40):].any(0))[0]
        meta.setdefault(name, []).append({"uv": [x / S, 1 - (y + h) / S, (x + w) / S, 1 - y / S], "aspect": w / h,
                                          "base": float(joint[0]) if joint else float(base.mean() / w) if len(base) else .5, "joint": float(joint[1]) if joint else 0.0, "L": L, "R": R})
        x += w + 2 * P
    print(f"atlas: {len(cells)} cells, filled to row {y + shelf} of {S}")
    save_rgba(OUT / "foliage-albedo.webp", np.dstack([alb, alpha]), 87)
    n = normal_map(hgt, 1.0)
    save(OUT / "foliage-normal.webp", resize(n, S // 2, S // 2), 82)
    (OUT / "foliage.json").write_text(json.dumps(meta))


# ------------------------------------------------------------------------------------------------ garden and glass
def view():
    """The garden, a little further out of focus, sky cleaned of its pink cast and brought to one even tone at the top."""
    a = load(PL / "conservatory/conservatory-garden.png") ** 2.2
    a = np.stack([ndi.gaussian_filter(a[..., c], (7, 7), mode=("nearest", "reflect")) for c in range(3)], -1)
    h, w = a.shape[:2]
    a *= np.array([.955, 1.0, .985])
    g = lum(a)[..., None]
    sky = np.clip((g - .42) / .30, 0, 1)
    a = (g + (a - g) * .80) * (1 - sky) + sky * g * np.array([.965, 1.0, 1.035])
    t = np.clip(1 - np.arange(h) / (h * .16), 0, 1)[:, None, None]                 # even top edge: the dome continues it
    a = a * (1 - t) + t * np.array([.76, .80, .84])
    haze = np.clip(1 - np.abs(np.arange(h) / h - .45) / .45, 0, 1)[:, None, None] * .15
    a = a * (1 - haze) + haze * np.array([.60, .66, .66])
    save(OUT / "window-view-albedo.webp", resize(np.clip(a, 0, 1) ** (1 / 2.2), 1152, 768), 86)


def glass():
    """One pane 0..1: nearly clear, with algae and dust gathered along the putty lines and faint run marks. RGBA."""
    W, H = 384, 768
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    ex, eb, et = np.minimum(x, W - 1 - x), H - 1 - y, y
    n1, n2 = fbm(H, W, 22, 4, 1, False), fbm(H, W, 5, 3, 2, False)
    edge = np.exp(-ex / (9 + 5 * np.clip(n1, -1, 2))) * .50 + np.exp(-eb / (26 + 14 * np.clip(n1, -1.4, 2))) * .85 + np.exp(-et / 9) * .35
    algae = np.clip(edge * (.62 + .30 * n2 + .22 * n1), 0, 1)
    r = np.random.default_rng(5)
    runs = ndi.gaussian_filter1d(r.normal(0, 1, W), 1.6)
    runs = np.clip(runs / runs.std() - .9, 0, 2)[None] * np.clip(.4 + .5 * fbm(H, W, 40, 3, 3, False), 0, 1)
    haze = .030 + .014 * np.clip(n1 + .6, 0, 2) + .022 * runs
    al = np.clip(haze + algae * .62, 0, .82)
    k = np.clip(algae * 2.2, 0, 1)[..., None]
    col = np.array([.80, .82, .80]) * (1 - k) + k * np.array([.37, .41, .27])
    save_rgba(OUT / "glass-albedo.webp", np.dstack([np.broadcast_to(col, (H, W, 3)), al]), 80)


# ------------------------------------------------------------------------------------------------ surfaces
def iron():
    """Many coats of chalky off-white oil paint on cast iron: brush marks, grime, chips with a rust halo. 0.6 m, V along the bar."""
    S = 1024
    r = np.random.default_rng(21)
    brush = ndi.gaussian_filter(r.normal(0, 1, (S, S)), (46, .8), mode="wrap")
    brush /= brush.std()
    lump, big, fine = fbm(S, S, 13, 3, 22), fbm(S, S, 90, 4, 23), fbm(S, S, 2.4, 2, 24)
    a = np.array([.835, .835, .775]) * (1 + .012 * brush + .012 * lump)[..., None]
    grime = np.clip(big * .5 + lump * .22 - .15, 0, 1)[..., None]
    a = a * (1 - .20 * grime) + np.array([.52, .52, .40]) * .13 * grime
    seed_ = fbm(S, S, 7, 3, 25) + .55 * big
    chip = np.clip((seed_ - 2.95) * 6, 0, 1)
    old = np.clip((seed_ - 2.62) * 7, 0, 1) - chip                                  # older green coat and primer round the chip
    halo = ndi.gaussian_filter(chip, (26, 5), mode="wrap")
    halo = np.clip(halo / max(halo.max(), 1e-6) * 2.2, 0, 1)
    a = a * (1 - .34 * halo[..., None] * np.array([.35, .7, 1.0]))
    a = a * (1 - old[..., None]) + old[..., None] * np.array([.48, .53, .46])
    rust = np.array([.33, .185, .10]) * (1 + .28 * fine)[..., None]
    a = a * (1 - chip[..., None]) + chip[..., None] * rust
    print("iron: chipped", f"{(chip > .5).mean():.2%}")
    save(OUT / "iron-albedo.webp", a, 86)
    save(OUT / "iron-normal.webp", normal_map(brush * .30 + lump * 1.3 - chip * 3.2 - old * 1.2 + fine * .12, .9, True), 80)
    save(OUT / "iron-orm.webp", orm(np.clip(.44 + .05 * lump + .30 * chip + .12 * grime[..., 0], .25, .95)), 80)


def slate():
    """Riven slate flags, worn smooth by a century of boots: blue-grey with green, plum and rust stains. 0.9 m."""
    S = 1024
    src = load(MAT / "slate/albedo.webp")
    l = lum(resize(src, S, S))
    wide = l / ndi.gaussian_filter(l, 60, mode="wrap") - 1
    q = resize(src, S // 3 + 1, S // 3 + 1)
    l3 = np.tile(lum(q)[:-1, :-1], (4, 4))[:S, :S]
    # the small copy only repeats in full tiles, so blend its seam away with a rolled copy
    m = np.clip(.5 + .8 * fbm(S, S, 40, 2, 31), 0, 1)
    small = l3 / ndi.gaussian_filter(l3, 20) - 1
    small = small * m + np.roll(small, (157, 211), (0, 1)) * (1 - m)
    for ax in (0, 1):
        w = np.clip(np.minimum(np.arange(S), S - 1 - np.arange(S)) / 26, 0, 1)
        w = w[:, None] if ax == 0 else w[None]
        small = small * w
    n1, n2, n3, n4 = fbm(S, S, 120, 4, 32), fbm(S, S, 70, 4, 33), fbm(S, S, 9, 3, 34), fbm(S, S, 1.6, 2, 35)
    base = np.array([.355, .372, .378])
    a = base * (1 + .10 * n1 + .035 * n3 + .030 * n4)[..., None] * (1 + .26 * np.clip(wide, -.5, .6) + .24 * np.clip(small, -.5, .5))[..., None]
    for noise, t, col, k in ((n2, .55, (.40, .335, .255), .55), (-n2, .75, (.30, .355, .305), .55), (n1, 1.0, (.36, .315, .345), .45)):
        w = (np.clip((noise - t) * 1.2, 0, 1) * k)[..., None]
        a = a * (1 - w) + w * np.array(col) * (lum(a) / .345)[..., None]
    dust = np.clip(.5 * n3 + .5 * n2, 0, 1)[..., None] * .10
    a = a * (1 - dust) + dust * np.array([.55, .53, .47])
    save(OUT / "slate-albedo.webp", a, 86)
    h = wide * 6 + small * 3.2 + n3 * .30 + n4 * .14
    save(OUT / "slate-normal.webp", normal_map(h, .75, True), 80)
    save(OUT / "slate-orm.webp", orm(np.clip(.56 + .05 * n3 - .07 * np.clip(n1, -1, 1.5) - .25 * np.clip(wide, 0, .4), .34, .85)), 78)


def stone():
    """Weathered limestone of the dwarf wall, 0.7 m: broad lichen maps, damp stains, moss that creeps along in patches."""
    S = 1024
    src = resize(load(PL / "materials/mossy-stone.png"), S, S)
    l = lum(src)
    green = np.clip((src[..., 1] - np.maximum(src[..., 0], src[..., 2])) * 9, 0, 1)
    soft = np.stack([ndi.gaussian_filter(src[..., c], 1.1, mode="wrap") for c in range(3)], -1)
    n1, n2, n3 = fbm(S, S, 90, 4, 81), fbm(S, S, 30, 4, 82), fbm(S, S, 3, 3, 83)
    base = np.array([.545, .52, .455]) * (1 + .10 * n1 + .05 * n2 + .035 * n3)[..., None]
    ls = lum(soft)
    ls = np.clip(ls / ndi.gaussian_filter(ls, 46, mode="wrap"), .45, 1.32)                 # keep pits, tame the white crystals
    a = base * (.38 + .62 * ls)[..., None]
    a = a * .62 + grade(soft, (.86, .84, .78), .85) * .38
    lichen = np.clip((n2 * .8 + n3 * .35 - 1.15) * 2.2, 0, 1)[..., None] * .55
    a = a * (1 - lichen) + lichen * np.array([.70, .70, .60]) * ls[..., None]
    rust = np.clip((-n2 + .3 * n3 - 1.7) * 1.6, 0, 1)[..., None] * .5
    a = a * (1 - rust) + rust * np.array([.60, .43, .20]) * ls[..., None]
    m = resize(load(OUT / "moss-albedo.webp"), S // 4, S // 4)
    m = np.tile(m, (4, 4, 1))
    field = fbm(S, S, 60, 5, 84) + .40 * n3 + 1.1 * green - .25
    w = np.clip((field - .95) * 1.5, 0, 1)[..., None]
    edge = np.clip((field - .55) * 1.6, 0, 1)[..., None] * .45                              # dark algae round the moss
    a = a * (1 - edge) + edge * a * np.array([.66, .74, .48])
    a = a * (1 - w) + w * grade(m, (.92, .92, .84), .85)
    save(OUT / "stone-albedo.webp", a, 85)
    h = (ls - 1) * 7 + n3 * .5 + n2 * 2.2 + w[..., 0] * (lum(m) * 10 + 1.5)
    save(OUT / "stone-normal.webp", normal_map(h, .8, True), 74)


def clay():
    """Old hand thrown terracotta, 0.5 m (u round the pot, v up): fine fired skin, faint throwing rings, thin lime bloom, algae."""
    S = 1024
    src = resize(load(PL / "materials/terracotta.png"), S, S)
    fine = lum(src) / ndi.gaussian_filter(lum(src), 9, mode="wrap") - 1                    # only the grain of the plate, not its blotches
    n1, n2, n3, n4 = fbm(S, S, 110, 4, 91), fbm(S, S, 44, 5, 92), fbm(S, S, 8, 4, 93), fbm(S, S, 1.5, 2, 94)
    rings = ndi.gaussian_filter1d(np.random.default_rng(95).normal(0, 1, S), 3.2, mode="wrap")
    rings = (rings / rings.std())[:, None] * (.6 + .4 * np.clip(n2, -1, 1))
    a = np.array([.700, .425, .300]) * (1 + .055 * n1 + .035 * n2 + .025 * n3 + .018 * n4 + .012 * rings + .55 * np.clip(fine, -.3, .3))[..., None]
    burnt = np.clip((n1 - .5) * .9, 0, 1)[..., None] * .45
    a = a * (1 - burnt) + burnt * a * np.array([.80, .70, .66])
    lime = (np.clip((n2 * .75 + n3 * .40 + n4 * .16 - .10) * .55, 0, 1) ** 1.1)[..., None] * .62
    a = a * (1 - lime) + lime * np.array([.79, .71, .63])
    alga = (np.clip((-n2 * .8 + n3 * .4 - 1.0) * .9, 0, 1))[..., None] * .45
    a = a * (1 - alga) + alga * np.array([.33, .335, .20])
    save(OUT / "clay-albedo.webp", a, 86)
    save(OUT / "clay-normal.webp", normal_map(rings * .55 + n3 * .7 + n4 * .35 + np.clip(fine, -.3, .3) * 5, .8, True), 74)


def tile_blend(a, w):
    """Make an image tile by cross-fading its borders with a copy rolled by half."""
    h, k = a.shape[:2]
    b = np.roll(a, (h // 2, k // 2), (0, 1))
    y, x = np.mgrid[0:h, 0:k]
    d = np.minimum(np.minimum(x, k - 1 - x), np.minimum(y, h - 1 - y)).astype(np.float32)
    d += ndi.gaussian_filter(np.random.default_rng(3).normal(0, 1, (h, k)), 4) * w * 1.6
    m = np.clip(d / w, 0, 1)[..., None]
    return a * m + b * (1 - m)


def moss():
    """Cushion moss, 0.16 m, from the dense heart of the moss plate, dried towards olive."""
    a = load(PL / "plants/java-moss-clump.png")[430:830, 400:800]
    a = resize(a, 512, 512)
    a = np.maximum(a, ndi.gaussian_filter(a, (16, 16, 0)) * .95 + .03)                 # no black holes
    a = tile_blend(a, 60)
    n = fbm(512, 512, 40, 3, 41)
    l = lum(a)
    g = grade(a, (.84, .76, .64), .66)
    dry = np.clip(n * .5, 0, 1)[..., None] * .5
    g = g * (1 - dry) + dry * np.array([.50, .43, .22]) * (l / l.mean())[..., None]
    save(OUT / "moss-albedo.webp", g * 1.05, 84)
    save(OUT / "moss-normal.webp", normal_map(ndi.gaussian_filter(l, 1.0, mode="wrap") * 26, 1.0, True), 80)


def soil():
    """Dark potting compost with bark crumbs and grit, 0.2 m."""
    S = 512
    a = resize(load(PL / "materials/lava-rock.png"), S, S)
    n = fbm(S, S, 30, 3, 51)
    a = tile_blend(grade(a, (.46, .375, .30), .70), 40) * (1 + .12 * n)[..., None]
    r = np.random.default_rng(52)
    grit = ndi.gaussian_filter((r.random((S, S)) > .9985).astype(np.float32), 1.1, mode="wrap")
    grit = np.clip(grit / grit.max() * 2.2 - .5, 0, 1)[..., None]
    a = a * (1 - grit) + grit * np.array([.74, .72, .66])
    save(OUT / "soil-albedo.webp", a, 82)
    save(OUT / "soil-normal.webp", normal_map(lum(a) * 16, 1.0, True), 78)


def strands(S, nx, ny, wx, wy, seed_, amp=.9):
    """Plain weave height field: nx uprights, ny weavers. Returns height, strand id map (0 weaver, 1 upright), row and column index."""
    y, x = np.mgrid[0:S, 0:S].astype(np.float32) / S
    r = np.random.default_rng(seed_)
    j = np.floor(y * ny).astype(int)
    v = y * ny - j - .5
    i = np.floor(x * nx).astype(int)
    u = x * nx - i - .5
    jit = r.uniform(-.09, .09, ny)[j % ny]
    wave = np.cos(np.pi * (x * nx - .5)) * np.where(j % 2, 1, -1)                     # +1 in front of the upright
    hw = np.sqrt(np.clip(1 - ((v + jit) / wy) ** 2, 0, 1)) * .55 + wave * amp
    hw[np.abs(v + jit) > wy] = -9
    hu = np.sqrt(np.clip(1 - (u / wx) ** 2, 0, 1)) * .75
    hu[np.abs(u) > wx] = -9
    return np.maximum(hw, hu), hu > hw, i, j, u, v


def cane(S, h, up, i, j, seed_, dark=1.0, ns=(97, 131)):
    """Colour and roughness of split cane for a height field from strands()."""
    r = np.random.default_rng(seed_)
    ny, nx = j.max() + 1, i.max() + 1
    along = np.where(up, 0, 1)
    tone = np.where(up, r.normal(0, .07, nx)[i], r.normal(0, .085, ny)[j])
    fx = ndi.gaussian_filter(r.normal(0, 1, (S, S)), (.7, 24), mode="wrap")
    fy = ndi.gaussian_filter(r.normal(0, 1, (S, S)), (24, .7), mode="wrap")
    fibre = np.where(along, fx / fx.std(), fy / fy.std())
    patch = fbm(S, S, 34, 3, seed_ + 1)
    occ = np.clip((h - ndi.gaussian_filter(np.maximum(h, -1.2), S / 170, mode="wrap") + .9) / 1.1, .10, 1)
    a = np.array([.66, .475, .275]) * dark * (1 + tone + .035 * fibre + .05 * patch)[..., None]
    a *= (occ ** .85)[..., None]
    a[h < -2] = np.array([.07, .045, .03])
    return a, np.clip(.50 - .06 * patch + .3 * (1 - occ), .3, .95), occ


def wicker():
    """Woven rattan of the chair shell, 0.24 m: uprights every 24 mm, weavers every 6 mm. And a diagonal plait for the rims."""
    S = 1024
    h, up, i, j, *_ = strands(S, 10, 40, .17, .47, 61)
    a, ro, occ = cane(S, h, up, i, j, 62)
    hh = np.maximum(h, -1.3)
    save(OUT / "wicker-albedo.webp", a, 85)
    save(OUT / "wicker-normal.webp", normal_map(ndi.gaussian_filter(hh, .8, mode="wrap") * 7, 1.0, True), 82)
    save(OUT / "wicker-orm.webp", orm(ro, None, np.clip(occ * 1.1, 0, 1)), 76)
    # plait: the same weave turned by 45 degrees with wide flat strands, 0.08 m
    S = 512
    y, x = np.mgrid[0:S, 0:S].astype(np.float32) / S
    n = 4
    p, q = (x + y) * n, (x - y) * n
    pi_, qi = np.floor(p).astype(int), np.floor(q).astype(int)
    pu, qu = p - pi_ - .5, q - qi - .5
    over = (pi_ + qi) % 2 == 0
    crown = lambda t: np.sqrt(np.clip(1 - (t / .49) ** 2, 0, 1))
    hp, hq = crown(pu) * .8 + np.where(over, .5, -.5) * np.cos(np.pi * qu), crown(qu) * .8 - np.where(over, .5, -.5) * np.cos(np.pi * pu)
    h = np.maximum(hp, hq)
    r = np.random.default_rng(63)
    tone = np.where(hp > hq, r.normal(0, .08, 64)[pi_ % (2 * n)], r.normal(0, .08, 64)[32 + qi % (2 * n)])
    occ = np.clip((h - ndi.gaussian_filter(h, 6, mode="wrap") + .55) / .75, .12, 1)
    fib = ndi.gaussian_filter(r.normal(0, 1, (S, S)), 1.0, mode="wrap")
    a = np.array([.63, .45, .26]) * (1 + tone + .05 * fib / fib.std())[..., None] * occ[..., None]
    save(OUT / "plait-albedo.webp", a, 84)
    save(OUT / "plait-normal.webp", normal_map(h * 9, 1.0, True), 82)


def ticking():
    """Washed linen ticking for the cushion, 0.24 m: natural ground with sage stripes."""
    S = 768
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    r = np.random.default_rng(71)
    warp, weft = r.normal(0, 1, 192), r.normal(0, 1, 192)
    n = 192
    cx, cy = x / S * n, y / S * n
    over = (np.floor(cx) + np.floor(cy)) % 2 == 0
    h = np.where(over, np.cos((cx % 1 - .5) * np.pi), np.cos((cy % 1 - .5) * np.pi))
    slub = ndi.gaussian_filter1d(warp, .6, mode="wrap")[np.floor(cx).astype(int) % n] * over + ndi.gaussian_filter1d(weft, .6, mode="wrap")[np.floor(cy).astype(int) % n] * ~over
    a = np.broadcast_to(np.array([.80, .755, .66]), (S, S, 3)) * (1 + .055 * slub + .05 * (h - .6))[..., None]
    t = (x / S * 4) % 1                                                                 # one wide stripe between two fine ones, every 60 mm
    t = t + .004 * fbm(S, S, 3, 2, 72)
    st = ((np.abs(t - .5) < .095) | (np.abs(np.abs(t - .5) - .155) < .014)).astype(np.float32)
    st = ndi.gaussian_filter(st, .8, mode="wrap") * np.where(over, .92, .55)
    a = a * (1 - st[..., None]) + st[..., None] * np.array([.40, .47, .385]) * (1 + .06 * slub)[..., None]
    a *= (1 + .025 * fbm(S, S, 60, 3, 73))[..., None]
    save(OUT / "ticking-albedo.webp", a, 82)
    save(OUT / "ticking-normal.webp", normal_map(h * 1.1 + slub * .35 + fbm(S, S, 40, 2, 74) * 1.2, .8, True), 72)


def sheet():
    """Contact sheet of everything, to look at."""
    fs = sorted(OUT.glob("*-albedo.webp")) + sorted(OUT.glob("*-normal.webp"))
    W = Image.new("RGB", (5 * 420, (len(fs) + 4) // 5 * 420), (90, 60, 90))
    for k, f in enumerate(fs):
        im = Image.open(f)
        im.thumbnail((410, 410))
        W.paste(im, (k % 5 * 420, k // 5 * 420), im if im.mode == "RGBA" else None)
    W.save(OUT.parent / "_tex.jpg", quality=90)


if __name__ == "__main__":
    for n in sys.argv[1:] or ["atlas", "view", "glass", "iron", "slate", "moss", "stone", "clay", "soil", "wicker", "ticking"]:
        globals()[n]()
    sheet()
