"""Small hides and resting places as a shop sells them: breeding tube, shrimp tubes, hollow ceramic stone, leaf hammock, floating log, fabric plant."""
import math, os
import bpy
import numpy as np
import pipeline as pl
from geo import *
from common import *
from pipeline import decimate
from mathutils import Matrix, Vector


# ------------------------------------------------------------------ fired clay
def specks(n, freq, size, keep, vec=None):
    """Grains of uneven size, scattered: only some cells of the pattern hold one, so they never look like a grid of dots."""
    luck = n.sep(n.cells(freq, vec=vec, out="Color"), 0)
    return n.mul(n.ss(n.cells(freq, vec=vec), n.mul(size, n.lin(luck, 1 - keep, 1, 0.45, 1.25)), n.mul(size, n.lin(luck, 1 - keep, 1, 0.20, 0.75))), n.ss(luck, 1 - keep - 0.01, 1 - keep + 0.01))


def raw_clay(name, body, deep, flash, seed=0, grog=0.5, algae=0.26, silt=0.35, dirt=0.6, bright=1.0):
    """Unglazed body: the kiln leaves it lighter and redder where the flame reached it, and grog shows as pale and dark specks.
    `rnd` shifts the tone from piece to piece, `brk` is where a wire or a knock opened the clay."""
    n = N(name)
    big = n.noise(22, 4, 0.55, 0.6, seed=seed + 1); mid = n.noise(110, 5, 0.62, 0.2, seed=seed + 2); fine = n.noise(1300, 3, 0.7, seed=seed + 3)
    h = n.plate("terracotta", 9.0, "h"); grain = n.lum(n.plate("terracotta", 9.0)); tone = n.sub(n.attr("rnd"), 0.5)
    c = n.mix(srgb(deep), srgb(body), n.ss(n.add(mid, n.mul(tone, 0.5)), 0.28, 0.66))
    c = n.mix(c, srgb(flash), n.mul(n.ss(n.add(big, n.add(n.mul(n.sub(mid, 0.5), 0.35), n.mul(tone, 0.45))), 0.47, 0.74), 0.78))
    c = n.mix(c, n.scale(c, 1.45), n.mul(n.ss(grain, 0.25, 0.55), 0.45)); c = n.mix(c, n.scale(c, 0.55), n.mul(n.ss(fine, 0.52, 0.30), 0.45))
    pale = specks(n, 1000, 0.34, 0.14); dark = specks(n, 850, 0.38, 0.22, n.scale(n.pc, (1.1, 0.9, 1)))
    c = n.mix(c, srgb("#c9b292"), n.mul(pale, 0.75 * grog)); c = n.mix(c, srgb("#16110e"), n.mul(dark, 0.9 * grog))
    c = n.mix(c, n.hsv(c, 0.5, 0.86, 1.55), n.mul(n.attr("edge"), 0.45)); c = n.mix(c, n.mix(srgb(flash), srgb("#b98d68"), n.ss(mid, 0.35, 0.7)), n.mul(n.attr("brk"), 0.42))
    c = n.hsv(c, 0.5, 1.0, bright); r = n.add(0.84, n.mul(n.sub(mid, 0.5), 0.18))
    ht = n.add(n.mul(n.sub(h, 0.5), 0.00022), n.add(n.mul(n.sub(fine, 0.5), 0.00020), n.sub(n.mul(pale, 0.00008), n.mul(dark, 0.00018))))
    c, r, ht, _ = overlays(n, c, r, ht, algae, silt, dirt, seed=seed)
    return n.finish(c, r, 0.0, ht)


def d_section(w, h, r, k=8):
    """D on its flat side, as (height, width) pairs for a sweep: small round corners below, a half round above."""
    a = np.radians(np.linspace(0, 180, 64)); rise = min(h * 0.62, w / 2)
    top = np.stack([h - rise + rise * np.sin(a) ** 0.92, w / 2 * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.92], 1); q = np.radians(np.linspace(180, 270, k))
    left = np.stack([r + r * np.sin(q), -w / 2 + r + r * np.cos(q)], 1)
    return np.concatenate([top, left, (left * [1, -1])[::-1]])


def along_y(section, y0, y1, n=40):
    return sweep(np.c_[np.zeros(n), np.linspace(y0, y1, n), np.zeros(n)], section, attr=False)


def pleco_tube():
    """Extruded D tube, the back closed with a slab that was pressed on with the thumbs. The mouth looks forward."""
    M = raw_clay("dark-clay", "#54413a", "#2f2624", "#8a5a42", 4)
    L, W, H, t = 0.140, 0.0595, 0.0490, 0.0062
    s = SDF.of(along_y(d_section(W, H, 0.0060), -L / 2, L / 2), 0.00045, band=8, pad=0.003)
    s.sub(along_y(d_section(W - 2 * t, H - 1.9 * t, 0.0045) + [t * 0.95, 0], -L, L / 2 - 0.0075), 0.0012)
    # Slow bends of soft clay, flats left by the paddle, and the drag lines of the die.
    inner = along_y(d_section(W - 1.1 * t, H - 1.05 * t, 0.0052) + [t * 0.52, 0], -L, L / 2 - 0.004); core = SDF.of(inner, 0.0011, band=8, pad=0.006)
    out = lambda P: smoothstep(core.sample(core.a, P), -0.0012, 0.0010)      # 1 on the outside, 0 in the bore, which the die leaves smooth
    s.displace(lambda P: 0.0009 * fbm(P, 15, 2, 1) + 0.00055 * out(P) * fbm(P, (46, 9, 46), 3, 2))
    s.displace(lambda P: 0.00020 * fbm(P, (620, 9, 620), 3, 3) - out(P) * 0.00050 * smoothstep(fbm(P, (230, 7, 230), 2, 4), 0.34, 0.62))

    def back(P):
        """The seam of the slab, smeared forward over the tube, with thumb prints and the scrape of a toothed rib."""
        a = np.arctan2(P[:, 2] - 0.018, P[:, 0]); y = P[:, 1] - L / 2; d = np.zeros(len(P), F32)
        edge = 0.0125 + 0.0022 * np.sin(a * 5 + 1) + 0.0014 * fbm(P, 70, 2, 5)
        d += 0.0014 * smoothstep(-y, edge + 0.0010, edge - 0.0016) * (P[:, 1] > 0)
        for k in range(8):
            q = (a - (-0.35 + k * 0.53) - 0.10 * math.sin(k * 7.0) + np.pi) % (2 * np.pi) - np.pi
            d -= 0.0019 * np.exp(-((q * 0.027 / 0.0062) ** 2 + ((y + 0.0105 + 0.0016 * math.sin(k * 3.1)) / 0.0078) ** 2) ** 1.4)
        comb = 0.5 + 0.5 * np.sin((P[:, 0] * 0.80 + P[:, 2] * 0.60 + 0.0008 * fbm(P, 60, 2, 6)) / 0.0021 * 2 * np.pi)
        return d - 0.00045 * comb ** 2 * smoothstep(P[:, 1], L / 2 - 0.0035, L / 2 - 0.001) * smoothstep(fbm(P, 40, 2, 7), -0.25, 0.15)
    s.displace(back)
    # A few strokes of the trimming knife along the shoulders.
    s.displace(lambda P: -0.0007 * sum(np.exp(-(((np.arctan2(P[:, 2] - 0.02, P[:, 0]) - a) * 0.029 / 0.0042) ** 4) - (((P[:, 1] - y) / ln) ** 4)) for a, y, ln in ((0.75, -0.020, 0.040), (2.35, 0.004, 0.036), (1.25, 0.018, 0.022))))
    s.cut((0, -L / 2 + 0.0024, H / 2), (0.035, -1, -0.045), 0.0005, 150, 8, facet=0.0)     # wire cut
    s.displace(lambda P: -0.00030 * np.maximum(np.sin((P[:, 0] + P[:, 2] * 0.35) / 0.0017 * 2 * np.pi + 3 * fbm(P, 50, 2, 9)), 0) * smoothstep(P[:, 1], -L / 2 + 0.0055, -L / 2 + 0.0035))
    s.wear(5, 0.95, 60, 10, lo=-0.7, hi=0.2); s.chip(3, (0.0010, 0.0022), 17, region=lambda P: P[:, 1] < -0.060, maxcut=0.0008)
    m = s.finish()
    m.V[:, 0] += 0.0011 * np.sin((m.V[:, 1] / L + 0.5) * math.pi); m.V[:, 2] *= 1 - 0.022 * np.sin((m.V[:, 1] / L + 0.45) * math.pi)      # a little banana, a little sag
    return [Part(local(m), M, 10, seed=3).xf(t=(0, 0, -0.0035))]


def shrimp_tubes():
    """Six rolled tubes, three, two and one, joined with slip where they touch."""
    M = raw_clay("tube-clay", "#8a5f45", "#553a2d", "#b37d55", 21, grog=0.6, bright=0.95)
    rng = np.random.default_rng(12); gap, rise, ri = 0.0268, 0.0212, 0.0081; seats = [((i - 1) * gap, 0.0) for i in range(3)] + [((i - 0.5) * gap, rise) for i in range(2)] + [(0.0006, 2 * rise - 0.0004)]
    s = None; axes = []
    for i, (x, z) in enumerate(seats):
        ln = rng.uniform(0.064, 0.072); ro = ri + rng.uniform(0.0042, 0.0049); y0 = rng.uniform(-0.0022, 0.0022); u = np.linspace(-1, 1, 24); yaw, sway = rng.normal() * 0.0009, rng.normal() * 0.0009
        C = np.stack([x + yaw * u + sway * u ** 2, y0 + u * ln / 2, z + rng.normal() * 0.0004 * u], 1); oval = np.stack([1 + 0.03 * np.sin(u * 2 + i), 1 - 0.03 * np.sin(u * 2 + i)], 1); axes.append((C, ro, oval, ln, y0))
        body = sweep(C, circle(ro, 72), oval, attr=False); s = SDF.of(body, 0.00042, band=8, pad=0.004) if s is None else s.add(body, 0.0022)
    for i, (C, ro, oval, ln, y0) in enumerate(axes):
        D = C.copy(); D[0, 1] -= 0.01; D[-1, 1] += 0.01; s.sub(sweep(D, circle(ri, 64), oval, attr=False), 0.0012)
    near = lambda P: np.argmin(np.stack([np.hypot(P[:, 0] - x, P[:, 2] - z) for x, z in seats]), 0)

    def hand(P):
        """Each tube was rolled on a board: shallow ridges round it, one lap seam, and its own slight swelling."""
        k = near(P); X = np.array(seats, F32)[k]; a = np.arctan2(P[:, 2] - X[:, 1], P[:, 0] - X[:, 0]); r = np.hypot(P[:, 2] - X[:, 1], P[:, 0] - X[:, 0]); Q = P + k[:, None] * np.array([0.31, 0.17, 0.23], F32)
        seam = np.abs(((a - 0.9 - k * 1.3 - P[:, 1] * 5 + 0.25 * fbm(Q, 50, 2, 3)) + np.pi) % (2 * np.pi) - np.pi) * ro
        out = smoothstep(r, ri + 0.0010, ri + 0.0028)
        d = 0.00060 * fbm(Q, 45, 3, 1) + (0.05 + 0.15 * out) * 0.001 * np.sin(P[:, 1] / 0.0046 * 2 * np.pi + 2.6 * fbm(Q, 60, 2, 2)) * (0.6 + 0.8 * fbm(Q, 40, 2, 4)) + 0.00015 * fbm(Q, 420, 3, 5)
        return d + out * smoothstep(fbm(Q, 34, 2, 6), -0.35, 0.10) * (-0.00042 * (1 - smoothstep(seam, 0.0002, 0.0012)) + 0.00030 * np.exp(-((seam - 0.0019) / 0.0012) ** 2)) * smoothstep(ln / 2 - np.abs(P[:, 1]), 0.0015, 0.006)
    ro = ri + 0.0045; s.displace(hand); s.wear(4, 0.95, 70, 6, lo=-0.7, hi=0.2); s.chip(9, (0.0009, 0.0026), 7, maxcut=0.0009)
    m = s.finish(broad=16); m.at["rnd"] = np.array([0.30, 0.78, 0.50, 0.92, 0.15, 0.62], F32)[near(m.V)]
    m.at["brk"] = np.maximum(m.at["brk"], smoothstep(np.abs(m.normals()[:, 1]), 0.80, 0.97) * 0.8).astype(F32)     # cut ends
    return [Part(local(m), M, 10, seed=3).xf(t=(0, 0, ro - 0.0030))]


# ------------------------------------------------------------------ hollow stone
def stone_glaze(name="stone-glaze", seed=0):
    """Satin glaze in the greys of a river stone over buff clay. It breaks to rust on edges and stays off the inside (`sel` is its coverage)."""
    n = N(name); s = n.attr("sel")
    big = n.noise(17, 5, 0.6, 0.8, seed=seed + 1); mid = n.noise(85, 5, 0.65, 0.3, seed=seed + 2); fine = n.noise(950, 3, 0.7, seed=seed + 3)
    plate = n.plate("river-stone", 7.0); g = n.mix(srgb("#57534c"), srgb("#9a9284"), n.ss(n.add(n.mul(big, 0.75), n.mul(mid, 0.35)), 0.38, 0.70)); g = n.mix(g, srgb("#7c6b55"), n.mul(n.ss(n.noise(28, 4, 0.6, 0.9, seed=seed + 7), 0.50, 0.68), 0.65))
    g = n.mix(g, n.mix(g, n.scale(plate, 1.9), 1.0, "MULTIPLY"), 0.55)
    g = n.mix(g, srgb("#c8c0ae"), n.mul(specks(n, 900, 0.40, 0.20), 0.38)); g = n.mix(g, srgb("#211a15"), n.mul(specks(n, 950, 0.46, 0.36, n.scale(n.pc, (1, 0.9, 1.1))), 0.72))
    thin = n.sat(n.add(n.mul(n.attr("edge"), 0.9), n.mul(n.attr("edge2"), 0.55))); g = n.mix(g, n.mix(srgb("#8a5b38"), srgb("#b08a62"), n.ss(mid, 0.4, 0.7)), n.mul(n.ss(n.add(thin, n.mul(n.sub(mid, 0.5), 0.6)), 0.16, 0.60), 0.75))
    clay = n.mix(srgb("#a98667"), srgb("#7f5d45"), n.ss(mid, 0.3, 0.7)); clay = n.mix(clay, srgb("#3a2a20"), n.mul(specks(n, 1000, 0.36, 0.2), 0.7))
    f = n.ss(n.add(s, n.mul(n.sub(mid, 0.5), 0.35)), 0.40, 0.56); c = n.mix(clay, g, f); r = n.mixf(0.86, n.add(0.34, n.mul(n.ss(mid, 0.42, 0.78), 0.30)), f)
    ht = n.add(n.mul(f, n.add(0.00018, n.mul(n.sub(big, 0.5), 0.0005))), n.add(n.mul(n.sub(fine, 0.5), n.mixf(0.00028, 0.00009, f)), n.mul(n.sub(mid, 0.5), 0.00035)))
    c, r, ht, _ = overlays(n, c, r, ht, 0.30, 0.42, 0.7, seed=seed)
    return n.finish(c, r, 0.0, ht)


def cobble(size, seed, planes=15, soft=7.0, k=(220, 140), rough=0.03, flats=()):
    """Water-worn stone: a ball cut by random planes whose edges are rounded off. Radius as a function of direction keeps a wall of even thickness possible."""
    rng = np.random.default_rng(seed); nrm = unit(rng.normal(size=(planes, 3))); d = rng.uniform(0.86, 1.10, planes)
    nrm = np.concatenate([nrm, [[0, 0, -1], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]], *[[unit(np.array(f))] for f, _ in flats]]); d = np.r_[d, 0.80, 0.98, 1, 1, 1, 1, [q for _, q in flats]]
    m = ellipsoid((1, 1, 1), *k); u = unit(m.V); q = np.maximum(u @ nrm.T.astype(F32) / d, 0); r = (q ** soft).sum(1) ** (-1 / soft)
    m.V = (u * (r * (1 + rough * fbm(u, 1.7, 3, seed)))[:, None]).astype(F32); ext = m.V.max(0) - m.V.min(0); m.V = (m.V - (m.V.max(0) + m.V.min(0)) / 2) / ext * np.asarray(size, F32)
    return m


def cichlid_stone():
    """A cast, hollow stone with two round doors, so that whoever is inside never has only one way out."""
    M = stone_glaze(seed=3); wall = 0.0068
    doors = [((-0.30, -1.0, 0.02), (-0.016, 0, -0.006), 0.0292, 0.0276), ((1.0, -0.10, 0.12), (0, 0.004, -0.006), 0.0286, 0.0274)]
    skin = cobble((0.130, 0.108, 0.090), 9, soft=8.5, flats=[(d, 0.90) for d, *_ in doors]); taper = 1 - 0.20 * (skin.V[:, 2] / 0.090 + 0.15); skin.V[:, :2] *= taper[:, None]      # broad below, narrower above
    inner = Mesh(skin.V - skin.normals() * wall, skin.Q, skin.T); s = SDF.of(skin, 0.00055, band=8, pad=0.004)
    half = SDF.of(Mesh(skin.V - skin.normals() * wall * 0.5, skin.Q, skin.T), 0.0011, band=8, pad=0.006); out = lambda P: smoothstep(half.sample(half.a, P), -0.0012, 0.0012)
    s.displace(lambda P: 0.0016 * fbm(P, 30, 3, 11) + 0.0007 * fbm(P, 95, 3, 12)); s.pits(150, 0.0010, 0.16, 13); s.sub(inner)
    for d, c, a, b in doors:
        d = unit(np.array(d)); z = unit(np.array([0, 0, 1.0]) - d * d[2]); R = np.stack([np.cross(z, d), z, d], 1); an = np.linspace(0, 2 * np.pi, 121); wob = 1 + 0.020 * np.sin(an * 2 + a * 900) + 0.012 * np.sin(an * 3 + 1)
        ring = (np.stack([np.cos(an) * a * wob, np.sin(an) * b * wob, np.zeros(121)], 1)) @ R.T + c
        for _ in range(60):       # slide the ring along the door until it lies in the middle of the wall
            ring = ring - half.sample(half.a, ring + d * 0.0)[:, None] * d * 0.5 if _ > 25 else ring + d * np.minimum(-half.sample(half.a, ring), 0.004)[:, None] * 0.6
        s.sub(loft(np.stack([(ring[:-1] - c) * 0.985 + c + d * q for q in (-0.030, 0.0, 0.040)])), 0.0006); s.add(sweep(ring, circle(wall * 0.55, 24), closed=True, attr=False), 0.0060)       # a rolled lip of even thickness
    s.displace(lambda P: 0.00035 * out(P) * fbm(P, 60, 2, 15)); s.wear(3, 0.8, 50, 14)
    m = s.finish(); r_in = SDF.of(Mesh(skin.V - skin.normals() * wall * 0.45, skin.Q, skin.T), 0.0011, band=8, pad=0.004)
    m.at["sel"] = (smoothstep(r_in.sample(r_in.a, m.V), -0.0012, 0.0008) * smoothstep(m.V[:, 2], -0.0425, -0.0395)).astype(F32)
    return [Part(local(m), M, 10, seed=3).xf(t=(0, 0, 0.0450 - 0.0045))]


# ------------------------------------------------------------------ floating log
def cast_bark(name="cast-bark", seed=0):
    """Resin cast of a branch, painted the way such casts are: a dark wash that stays in the furrows, then a dry brush over the ridges.
    `sel` is bare wood (bore and sawn ends), `rnd` the distance from the heart for its rings."""
    n = N(name); s = n.attr("sel")
    big = n.noise(30, 4, 0.55, 0.5, seed=seed + 1); mid = n.noise(130, 5, 0.65, 0.3, seed=seed + 2); fib = n.noise(1, 5, 0.65, 0.3, stretch=(60, 900, 900), seed=seed + 3); fine = n.noise(1400, 3, 0.7, seed=seed + 4)
    low = n.sat(n.add(n.mul(n.attr("cav"), 0.9), n.mul(n.attr("cav2"), 0.8))); high = n.sat(n.add(n.mul(n.attr("edge"), 0.8), n.mul(n.attr("edge2"), 0.8)))
    b = n.mix(srgb("#4c3b2f"), srgb("#75604c"), n.ss(n.add(mid, n.mul(n.sub(big, 0.5), 0.6)), 0.34, 0.68)); b = n.mix(b, srgb("#7d7768"), n.mul(n.ss(big, 0.50, 0.70), 0.55)); b = n.mix(b, n.scale(b, 0.55), n.mul(n.ss(fib, 0.52, 0.32), 0.7))
    b = n.mix(b, srgb("#1d1510"), n.mul(n.ss(n.add(low, n.mul(n.sub(mid, 0.5), 0.4)), 0.12, 0.60), 0.88)); b = n.mix(b, srgb("#b09b7d"), n.mul(n.ss(n.add(high, n.mul(n.sub(fib, 0.5), 0.9)), 0.30, 0.75), 0.62))
    rings = n.m("SINE", n.add(n.mul(n.attr("rnd"), 62.0), n.mul(n.sub(big, 0.5), 9.0))); w = n.mix(srgb("#8f6c48"), srgb("#c09a6c"), n.ss(n.add(n.mul(rings, 0.22), fib), 0.28, 0.75)); w = n.mix(w, srgb("#54392a"), n.mul(n.ss(mid, 0.55, 0.75), 0.6))
    w = n.mix(w, srgb("#3c281c"), n.mul(low, 0.7)); c = n.mix(b, w, s); r = n.add(0.66, n.mul(n.sub(mid, 0.5), 0.3))
    ht = n.add(n.mul(n.sub(fib, 0.5), 0.00055), n.add(n.mul(n.sub(fine, 0.5), 0.00018), n.add(n.mul(n.sub(mid, 0.5), 0.0007), n.mul(n.mul(rings, s), 0.00010))))
    c, r, ht, _ = overlays(n, c, r, ht, 0.40, 0.15, 0.7, seed=seed)
    return n.finish(c, r, 0.0, ht)


def betta_log():
    """A short hollow branch that drifts at the surface: both ends open, and a knot hole in its back to come up for air."""
    M = cast_bark(seed=6); L, Ro, Ri = 0.148, 0.0275, 0.0208
    u = np.linspace(-1, 1, 60); C = np.stack([u * (L / 2 + 0.004), 0.0022 * np.sin(u * 2.1 + 0.4), 0.0018 * np.cos(u * 2.6)], 1); swell = 1 + 0.045 * np.sin(u * 3.0 + 0.6) + 0.05 * np.abs(u) ** 3; oval = np.stack([swell * 0.97, swell * 1.03], 1)
    s = SDF.of(sweep(C, circle(Ro, 128), oval, attr=False), 0.00045, band=10, pad=0.006)
    stub = np.array([(0.030, -0.016, 0.006), (0.036, -0.026, 0.010), (0.043, -0.0375, 0.0150)]); s.add(sweep(spline(stub, 0.0015), circle(0.0078, 40), attr=False, scale=np.linspace(1.25, 0.86, len(spline(stub, 0.0015)))), 0.0060)
    axis = lambda P: (np.interp(P[:, 0], C[:, 0], C[:, 1]), np.interp(P[:, 0], C[:, 0], C[:, 2]))

    def turn(P):
        """Coordinates on the bark: round the branch on a cylinder of constant size, so that ridges do not thin out with depth."""
        cy, cz = axis(P); y, z = P[:, 1] - cy, P[:, 2] - cz; r = np.hypot(y, z) + 1e-6; return np.stack([P[:, 0] + 0.10 * np.arctan2(z, y) * 0.02, y / r * Ro, z / r * Ro], 1).astype(F32), r

    def bark(P):
        """Long plates parted by furrows that fork and close again, each plate split by finer checks."""
        Q, r = turn(P); W = Q + np.stack([0 * r, fbm(Q, 42, 3, 3), fbm(Q, 42, 3, 4)], 1) * 0.0034; f1, f2, c = worley(W, (30, 118, 118), 5); g1, g2, _ = worley(W, (75, 330, 330), 8)
        d = 0.0027 * (smoothstep(f2 - f1, 0.02, 0.42) - 0.62) + 0.0007 * (c - 0.5) + 0.00075 * (smoothstep(g2 - g1, 0.02, 0.35) - 0.6) + 0.0007 * fbm(Q, (26, 190, 190), 4, 6)
        stubby = np.linalg.norm(P - stub[2], axis=1); return d * smoothstep(stubby, 0.008, 0.020) * 1.0 + 0.0006 * fbm(P, (150, 150, 150), 3, 9) * (1 - smoothstep(stubby, 0.010, 0.022))
    s.displace(bark)
    for sg in (-1, 1): s.cut((sg * L / 2, 0, 0), (sg, 0.05 * sg, 0.10), 0.0007, 200, 20 + sg, mark=None, facet=0.1)       # sawn ends, a little askew
    s.cut(stub[2] - [0, -0.0025, 0.001], stub[2] - stub[1], 0.0006, 300, 23, mark=None, facet=0.2)
    bore = sweep(np.r_[C[:1] * [1.2, 1, 1], C, C[-1:] * [1.2, 1, 1]], circle(Ri, 96), np.r_[oval[:1], oval, oval[-1:]], attr=False); s.sub(bore, 0.0016)
    a = np.linspace(0, 2 * np.pi, 97)[:-1]; hole = np.stack([0.0225 * np.cos(a), 0.0158 * np.sin(a)], 1) * (1 + 0.07 * np.sin(a * 3 + 1) + 0.05 * np.sin(a * 2))[:, None]; s.sub(prism(hole + [-0.012, 0.0005], 0.004, 0.06), 0.0030)
    s.displace(lambda P: 0.0010 * np.exp(-((np.hypot((P[:, 0] + 0.012) / 0.0225, P[:, 1] / 0.0158) - 1.24) / 0.15) ** 2) * (P[:, 2] > 0.012) + 0.0004 * fbm(P, (60, 260, 260), 3, 12)); s.wear(4, 0.8, 70, 13); s.chip(8, (0.0012, 0.0034), 14, maxcut=0.0012, mark=None)
    m = s.finish(broad=18); cy, cz = axis(m.V); r = np.hypot(m.V[:, 1] - cy, m.V[:, 2] - cz); nv = m.normals(); ends = smoothstep(np.abs(nv[:, 0]), 0.72, 0.90) * (np.abs(m.V[:, 0]) > L / 2 - 0.007); knot = (np.linalg.norm(m.V - stub[2], axis=1) < 0.0095) * smoothstep(nv @ unit(stub[2] - stub[1]), 0.70, 0.9)
    m.at["sel"] = np.maximum(np.maximum(1 - smoothstep(r, Ri + 0.0012, Ri + 0.0030), ends), knot).astype(F32); m.at["rnd"] = np.where(knot > 0.1, np.linalg.norm(np.cross(m.V - stub[2], unit(stub[2] - stub[1])), axis=1), r).astype(F32) / 0.03
    return [Part(local(m), M, 10, seed=3).xf(t=(0, 0, 0.030))]


# ------------------------------------------------------------------ fabric leaves
def vein_lines(x, y, hw, gap, slope=0.85):
    """Distance in metres to the middle rib and to the nearest side vein, which leave it in pairs and bend towards the tip."""
    ax = np.abs(x); q = (y - slope * ax + 0.30 * ax ** 2 / max(hw, 1e-6) * slope) / gap + 0.06 * np.sign(x); return ax, np.abs(q - np.floor(q) - 0.5) * gap * math.cos(math.atan(slope))


def half_width(v, w, peak=0.42, tip=1.0):
    """Outline of a leaf: 0 at the foot, widest at `peak`, drawn out to a point."""
    v = np.clip(v, 0, 1); k = math.log(0.5) / math.log(peak); return w / 2 * np.sin(np.pi * v ** k) ** 0.82 * (1 - 0.30 * tip * v ** 3)


def cloth(name="hammock-cloth", seed=0):
    """Printed polyester on a plastic backing. pc holds the flat leaf in metres; `sel` is the printed vein, `rnd` the shade from rib to edge."""
    n = N(name); x, y = n.sep(n.pc, 0), n.sep(n.pc, 1); under = n.attr("brk"); big = n.noise(45, 4, 0.6, 0.4, seed=seed + 1); mid = n.noise(240, 4, 0.6, seed=seed + 2)
    k = 2 * math.pi / 0.00078; sx, sy = n.m("SINE", n.mul(n.add(x, n.mul(y, 0.10)), k)), n.m("SINE", n.mul(n.sub(y, n.mul(x, 0.10)), k)); weave = n.mul(sx, sy); ribs = n.add(n.m("ABSOLUTE", sx), n.m("ABSOLUTE", sy)); thread = n.add(n.mul(weave, 0.28), n.mul(ribs, 0.34))
    slub = n.noise(1, 2, 0.5, stretch=(1300, 55, 1), seed=seed + 4); g = n.mix(srgb("#1f4a22"), srgb("#5f8f35"), n.ss(n.add(n.attr("rnd"), n.mul(n.sub(big, 0.5), 0.5)), 0.15, 1.0)); g = n.mix(g, srgb("#8fae4a"), n.mul(n.ss(big, 0.52, 0.72), 0.35))
    v = n.ss(n.add(n.attr("sel"), n.mul(n.sub(mid, 0.5), 0.45)), 0.40, 0.66); g = n.mix(g, srgb("#b9cf7e"), n.mul(v, 0.80)); g = n.mix(g, n.hsv(g, 0.5, 0.8, 1.35), n.mul(n.ss(slub, 0.60, 0.72), 0.28)); g = n.mix(n.scale(g, 0.52), n.scale(g, 1.12), n.ss(thread, 0.12, 0.72))
    back = n.mix(n.hsv(g, 0.5, 0.62, 1.15), srgb("#7f9a63"), 0.45); c = n.mix(g, back, under); r = n.add(n.mixf(0.78, 0.50, under), n.mul(n.sub(mid, 0.5), 0.15)); ht = n.mul(thread, n.mixf(0.00016, 0.00005, under))
    c = n.mix(c, n.hsv(c, 0.5, 0.7, 1.4), n.mul(n.attr("edge"), 0.5)); c, r, ht, _ = overlays(n, c, r, ht, 0.22, 0.22, 0.25, seed=seed, aod=0.004); return n.finish(c, r, 0.0, ht)


def plastic(name, dark, light, seed=0, rough=0.42):
    """Soft moulded plastic: even colour, slightly paler where it was bent or rubbed."""
    n = N(name); mid = n.noise(160, 4, 0.6, seed=seed + 1); c = n.mix(srgb(dark), srgb(light), n.ss(mid, 0.3, 0.7)); c = n.mix(c, n.hsv(c, 0.5, 0.8, 1.35), n.mul(n.attr("edge"), 0.5))
    c, r, ht, _ = overlays(n, c, n.add(rough, n.mul(n.sub(mid, 0.5), 0.2)), n.mul(n.sub(mid, 0.5), 0.0002), 0.25, 0.2, 0.4, seed=seed); return n.finish(c, r, 0.0, ht)


CUP = (0.0, 0.0615, 0.0270)      # where the suction cup of the hammock touches the glass, before the piece is centred


def sheet_shell(flat, th):
    """Closed plate of thickness 2 * th round an open sheet: the sheet, its back, and a rim along the free edges."""
    F = flat.T if len(flat.T) else flat.Q; nrm = flat.normals(); k, n = len(flat.V), F.shape[1]; ed = np.concatenate([F[:, [i, (i + 1) % n]] for i in range(n)]).astype(np.int64); ed = ed[~np.isin(ed[:, 0] * k + ed[:, 1], ed[:, 1] * k + ed[:, 0])]
    return Mesh(np.concatenate([flat.V + nrm * th, flat.V - nrm * th]), np.concatenate([*([F, F[:, ::-1] + k] if n == 4 else []), np.stack([ed[:, 1], ed[:, 0], ed[:, 0] + k, ed[:, 1] + k], 1)]), np.concatenate([F, F[:, ::-1] + k]) if n == 3 else None)


def leaf_hammock():
    """A broad leaf to rest on, held out from the glass by a short stem. The cup itself is clear and comes as a mesh of its own (see `clear_cup`)."""
    M = cloth(seed=2); G = plastic("stem-plastic", "#2c5a26", "#4d7d37", 5); L, W = 0.110, 0.061; nu, nv = 250, 440
    u, v = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv), indexing="ij"); u, v = u.ravel(), v.ravel(); hw = half_width(v * 0.992 + 0.004, W * 1.04, 0.46, 0.55) + 0.0006; x, y = u * hw, v * L
    rib, side = vein_lines(x, y, W / 2, 0.0098, 1.05); a = np.abs(u); fade = smoothstep(hw - np.abs(x), 0.0005, 0.007)
    z = 0.0260 + 0.0040 * np.sin(v * math.pi * 0.9) - 0.0150 * v ** 2.4 + 0.0060 * (np.abs(x) / (W / 2)) ** 2 * np.sin(np.pi * np.clip(v * 1.05, 0, 1)) + 0.0016 * np.sin(v * 21 + np.sign(u) * 0.9 + u) * a ** 4 * np.sin(np.pi * v)
    z += -0.0011 * np.exp(-(rib / 0.0016) ** 2) + fade * (0.0008 * smoothstep(side, 0.0, 0.0055) - 0.0004); z += 0.0007 * fbm(np.stack([x, y, 0 * x], 1), 45, 3, 3)
    X = x + 0.0055 * np.sin(v * 2.4) * v; Y = 0.0440 - y * (1 - 0.05 * v); top = np.stack([X, Y, z], 1).astype(F32); Q = grid_faces(nu, nv); flat = Mesh(top, Q); th = 0.00052; o = nu * nv
    if flat.normals()[:, 2].mean() < 0: flat.flip()
    m = sheet_shell(flat, th); two = lambda q: np.concatenate([q, q]).astype(F32)
    m.at.update(pc=np.stack([two(x), two(y), np.zeros(2 * o)], 1).astype(F32), pn=np.tile(np.array([0, 0, 1], F32), (2 * o, 1)), sel=two(np.maximum(np.exp(-(rib / 0.0013) ** 2), 0.85 * np.exp(-(side / 0.00075) ** 2) * smoothstep(hw - np.abs(x), 0.0002, 0.0045))),
                rnd=two(np.clip(np.abs(x) / hw * 0.75 + v * 0.25, 0, 1)), brk=np.r_[np.zeros(o), np.ones(o)].astype(F32), edge=two(smoothstep(a, 0.985, 1.0)), cav=two(0.25 * np.exp(-(side / 0.0012) ** 2)))
    low = sheet_shell(decimate(flat, 1500), th); low = Mesh(low.V, None, low.tris()); leaf = Part(m, M, tris=len(low.T), low=low, offset=(0, 0, 0), name="leaf")
    # Stem: from the socket of the cup down to the foot of the leaf, then on as a rib under it.
    zs = lambda q: float(np.interp(q, v.reshape(nu, nv)[nu // 2], z.reshape(nu, nv)[nu // 2])); under = [(0.0055 * math.sin(q * 2.4) * q, 0.0440 - q * L * (1 - 0.05 * q), zs(q) - 0.0011 - 0.0006 * (1 - q)) for q in (0.03, 0.16, 0.32, 0.50, 0.68)]
    P = spline([(0, 0.0530, CUP[2]), (0, 0.0480, CUP[2] - 0.0006), *under], 0.0011); t = np.linspace(0, 1, len(P)); stem = sweep(P, circle(0.00215, 24), np.interp(t, [0, 0.10, 0.2, 1], [1.2, 1.0, 0.95, 0.30]))
    hub = lathe([(0, 0), (0.0035, 0), (0.0040, 0.0005), (0.0040, 0.0042), (0.0034, 0.0048), (0, 0.0048)], 48).xf(rot("x", 90), (0, 0.0545, CUP[2])); collar = lathe([(0, 0), (0.0031, 0), (0.0034, 0.0006), (0.0026, 0.0030), (0, 0.0030)], 40).xf(rot("x", 62), (0, 0.0462, zs(0.0) + 0.0002))
    return [leaf, Part(merge([local(stem), local(hub), local(collar)]), G, tris=620, seed=4)]


def clear_cup(P=CUP, r=0.0165):
    """Suction cup of clear vinyl: a thin skirt, a dome and a button. The axis points into the tank and the skirt lies on the glass."""
    prof = [(0, 0.0016), (r * 0.45, 0.0013), (r * 0.80, 0.0006), (r, 0.0), (r * 1.01, 0.0005), (r * 0.86, 0.0019), (r * 0.62, 0.0034), (r * 0.40, 0.0048), (0.0052, 0.0060), (0.0048, 0.0072), (0.0056, 0.0084), (0.0054, 0.0104), (0.0043, 0.0112), (0, 0.0112)]
    return lathe(prof, 48).xf(rot("x", 90), P)


# ------------------------------------------------------------------ fabric plant
SHEET, COLS, ROWS = 2048, 3, 2
# Shape and print of the six leaves on the sheet: length and width in metres, widest point, colours at the rib, at the edge and of the veins.
LEAVES = [dict(l=0.070, w=0.031, peak=0.40, rib="#17401f", edge="#3f7a34", vein="#a9c77a"), dict(l=0.066, w=0.033, peak=0.44, rib="#1c4a24", edge="#568c3a", vein="#bcd188"), dict(l=0.062, w=0.030, peak=0.42, rib="#4c2529", edge="#4f6e33", vein="#c98f85"),
          dict(l=0.058, w=0.028, peak=0.40, rib="#571c2a", edge="#6b6636", vein="#d18f8b"), dict(l=0.052, w=0.025, peak=0.42, rib="#5f1228", edge="#8f2f3f", vein="#dd9796"), dict(l=0.046, w=0.022, peak=0.45, rib="#741a34", edge="#ad4653", vein="#e7aaa4")]


def leaf_print(k, w, h):
    """One leaf of the sheet: colour, alpha, height in metres and roughness. The print sits on single threads and the cut edge frays, which is what tells fabric from a leaf."""
    q = LEAVES[k]; ppm = h * 0.94 / q["l"]; Y, X = np.meshgrid((np.arange(h) + 0.5) / ppm - q["l"] * 0.03, (np.arange(w) + 0.5 - w / 2) / ppm, indexing="ij"); X, Y = X.ravel().astype(F32), Y.ravel().astype(F32); flat = lambda x, y, z=0.0: np.stack([x, y, np.full(len(x), z + k * 0.37, F32)], 1)
    pitch = 0.00050; a = math.radians(9 + 5 * k); wob = fbm(flat(X, Y), 90, 2, 1) * 0.00025; U, V = (X * math.cos(a) + Y * math.sin(a) + wob) / pitch, (-X * math.sin(a) + Y * math.cos(a) + wob) / pitch
    iu, iv = np.floor(U), np.floor(V); fu, fv = U - iu - 0.5, V - iv - 0.5; rnd = lambda i, sd: perlin(np.stack([i * 0.731 + 0.37, np.full(len(i), sd * 1.7 + 0.21, F32), np.full(len(i), k + 0.5, F32)], 1).astype(F32), 1.0, sd) * 1.4
    over = ((iu + iv) % 2) * 2 - 1; hu = np.sqrt(np.clip(1 - (fu * 2.1) ** 2, 0, 1)) * (0.62 + 0.38 * over * np.cos(np.pi * fv)); hv = np.sqrt(np.clip(1 - (fv * 2.1) ** 2, 0, 1)) * (0.62 - 0.38 * over * np.cos(np.pi * fu)); warp = hu > hv
    # Distance to the cut. Beyond it only the threads that run across the edge go on.
    v0 = Y / q["l"]; hw0 = half_width(v0, q["w"], q["peak"]); slope = np.gradient(half_width(np.linspace(0, 1, 400), q["w"], q["peak"]), q["l"] / 399); slope = np.abs(np.interp(v0, np.linspace(0, 1, 400), slope)); d = (hw0 - np.abs(X)) / np.sqrt(1 + slope ** 2).clip(1, 4)
    d = np.where((v0 < 0) | (v0 > 1), -0.0002 - np.maximum(-v0, v0 - 1) * q["l"] - np.abs(X) * 0.5, d); warp = np.where(d < 0.00012, slope > 1.1, warp); H = np.where(warp, hu, hv)
    # Ink lies on whole threads: read the print at the middle of the thread that is on top.
    cu, cv = np.where(warp, iu + 0.5, U), np.where(warp, V, iv + 0.5); cu, cv = cu * pitch * 0.6 + U * pitch * 0.4, cv * pitch * 0.6 + V * pitch * 0.4; x, y = cu * math.cos(a) - cv * math.sin(a), cu * math.sin(a) + cv * math.cos(a)
    v = y / q["l"]; hw = half_width(v, q["w"], q["peak"]); rib, side = vein_lines(x, y, q["w"] / 2, q["l"] * 0.098, 1.15); blot = fbm(flat(x, y), 120, 4, 3); big = fbm(flat(x, y), 42, 3, 4)
    col = lambda c: np.array(srgb(q[c]), F32); mixc = lambda A, B, f: A + (B - A) * np.clip(f, 0, 1)[:, None]; shade = np.clip(np.abs(x) / np.maximum(hw, 1e-5), 0, 1.3)
    c = mixc(np.tile(col("rib"), (len(x), 1)), col("edge"), smoothstep(shade * 0.85 + 0.30 * (v - 0.4) + 0.38 * big, 0.10, 0.95)); c = mixc(c, c * 0.62, smoothstep(side, 0.0030, 0.0008) * 0.0 + 0.45 * smoothstep(blot, 0.05, 0.5))
    ink = np.maximum(smoothstep(rib + blot * 0.00022, 0.00085 * (1.15 - 0.75 * v), 0.00035 * (1.15 - 0.75 * v)), 0.85 * smoothstep(side + blot * 0.0002, 0.00042, 0.00012) * smoothstep(hw - np.abs(x), 0.0006, 0.0045)); c = mixc(c, col("vein"), ink * (0.80 + 0.35 * blot))
    thread = np.where(warp, rnd(iu, 11), rnd(iv, 12)); c = c * (1 + 0.16 * thread)[:, None] * (0.50 + 0.56 * H)[:, None]
    out = np.where(warp, rnd(iu + 50 * (X > 0), 13), rnd(iv + 50 * (X > 0), 14)); fray = np.clip(0.00008 + 0.00038 * out, -0.00015, 0.00060); alpha = smoothstep(d + fray, -0.00003, 0.00005) * np.where(d < 0, smoothstep(np.where(warp, np.abs(fu), np.abs(fv)), 0.42, 0.34), 1)
    c = mixc(c, c * 0.5 + np.array([0.34, 0.33, 0.27], F32) * (0.5 + 0.5 * H)[:, None], 0.55 * smoothstep(d, 0.00060, -0.0001))      # bare white thread where the dye did not reach
    relief = H * 0.00009 - 0.00040 * np.exp(-(np.abs(X) / 0.0008) ** 2) - 0.00016 * np.exp(-(vein_lines(X, Y, q["w"] / 2, q["l"] * 0.098, 1.15)[1] / 0.0006) ** 2) + 0.00010 * fbm(flat(X, Y), 150, 2, 7)
    sh = lambda z: z.reshape(h, w, *z.shape[1:]); return sh(c), sh(alpha), sh(relief), sh(0.80 + 0.12 * (1 - H) - 0.06 * ink), sh(0.55 + 0.45 * H), ppm


def leaf_sheet(ident):
    """Paints all leaves on one sheet and saves colour with cut-out, normals and ORM."""
    n = SHEET; w, h = n // COLS, n // ROWS; rgb, al, nor, orm = np.zeros((n, n, 3), F32), np.zeros((n, n), F32), np.zeros((n, n, 3), F32), np.zeros((n, n, 3), F32); nor[:] = (0.5, 0.5, 1); orm[:] = (1, 0.85, 0); rgb[:] = srgb("#3f7a34")
    for k in range(len(LEAVES)):
        o = (slice(k // COLS * h, k // COLS * h + h), slice(k % COLS * w, k % COLS * w + w)); c, a, H, r, ao, ppm = leaf_print(k, w, h); rgb[o], al[o] = c, a; gy, gx = np.gradient(H, 1 / ppm); v = np.stack([-gx, -gy, np.ones_like(gx)], -1); nor[o] = v / np.linalg.norm(v, axis=-1, keepdims=True) * 0.5 + 0.5; orm[o] = np.stack([ao, r, 0 * r], -1)
    enc = np.where(rgb < 0.0031308, rgb * 12.92, 1.055 * np.maximum(rgb, 1e-6) ** (1 / 2.4) - 0.055).clip(0, 1); d = f"{pl.WORK}/{ident}"; os.makedirs(d, exist_ok=True); paths = {}
    for ch, px, a in (("COLOR", enc, al), ("NORMAL", nor, None), ("ORM", orm, None)):
        im = bpy.data.images.new(f"sheet{ch}", n, n, alpha=a is not None); im.colorspace_settings.name = "sRGB" if ch == "COLOR" else "Non-Color"; im.alpha_mode = "CHANNEL_PACKED"
        im.pixels.foreach_set(np.concatenate([px, (np.ones((n, n)) if a is None else a)[..., None]], -1).astype(F32).ravel()); im.update(); paths[ch] = im.filepath_raw = f"{d}/sheet_{ch.lower()}.png"; im.file_format = "PNG"; im.save(); bpy.data.images.remove(im)
    return paths


def leaf_card(foot, az, el, size, k, nu, nv, rng_):
    """A curved strip for one leaf: it leaves the stem at elevation `el`, arches over, folds along the rib and ripples at the edge. Returns points, atlas coordinates, quads."""
    fall, fold, roll, wave, side = rng_; q = LEAVES[k]; L = q["l"] * size; vv = np.linspace(0, 1, nv); v = vv * 1.045 - 0.0225; ang = el - fall * np.clip(v, 0, 1) ** 1.35; ds = L * 1.045 / (nv - 1); out = np.r_[0, np.cumsum(np.cos(ang[:-1]) * ds)]; up = np.r_[0, np.cumsum(np.sin(ang[:-1]) * ds)]
    turn = az + side * np.clip(v, 0, 1) ** 2; D = np.stack([np.cos(turn), np.sin(turn), 0 * v], 1); mid = foot + np.stack([np.cos(az) * out - np.sin(az) * side * out * v * 0.4, np.sin(az) * out + np.cos(az) * side * out * v * 0.4, up], 1); T = D * np.cos(ang)[:, None] + np.array([0, 0, 1]) * np.sin(ang)[:, None]; S = np.stack([-np.sin(turn), np.cos(turn), 0 * v], 1); N_ = np.cross(T, S)
    c, s_ = np.cos(roll * v)[:, None], np.sin(roll * v)[:, None]; S, N_ = S * c + N_ * s_, N_ * c - S * s_; hw = half_width(v, q["w"], q["peak"]) + 0.0016; u = np.linspace(-1, 1, nu); X = u[:, None] * hw[None]; bend = fold * np.abs(X) * size + wave * np.abs(u[:, None]) ** 3 * np.sin(v * 13 + np.sign(u)[:, None] * 1.3 + az * 3)[None] * size
    P = mid[None] + S[None] * (X * size)[..., None] * math.cos(fold * 0.8) + N_[None] * bend[..., None]; w, h = SHEET / COLS, SHEET / ROWS; ppm = h * 0.94 / q["l"]
    uv = np.stack([(k % COLS * w + w / 2 + X * ppm) / SHEET, np.broadcast_to((k // COLS * h + (v * q["l"] + q["l"] * 0.03) * ppm) / SHEET, X.shape)], -1); return P.reshape(-1, 3), uv.reshape(-1, 2), grid_faces(nu, nv)


def bunch():
    """Stems and leaf places of the bunch: seven wires in a loose sheaf, leaves in crossed pairs that get smaller and redder towards the tip."""
    rng = np.random.default_rng(31); stems, leaves = [], []
    for i, (az, lean, top) in enumerate(((20, 0.10, 0.196), (78, 0.40, 0.150), (135, 0.34, 0.168), (196, 0.42, 0.142), (250, 0.28, 0.176), (305, 0.46, 0.128), (350, 0.52, 0.112))):
        a = math.radians(az + rng.normal() * 6); d = np.array([math.cos(a), math.sin(a), 0]); reach = top * lean; P = spline([d * 0.0075 + [0, 0, 0.010], d * (0.010 + reach * 0.18) + [0, 0, top * 0.30], d * (0.011 + reach * 0.58) + [rng.normal() * 0.003, rng.normal() * 0.003, top * 0.66], d * (0.010 + reach * 1.05) + [rng.normal() * 0.004, rng.normal() * 0.004, top * 0.955 - 0.010]], 0.0015); stems.append(P)
        n = int(round((top - 0.030) / 0.0225)); rest = rng.uniform(0, math.pi)
        for j in range(n):
            f = (0.20 + 0.79 * j / (n - 1)) ** 0.95; p = P[min(int(f * (len(P) - 1)), len(P) - 1)]; t = f * (0.55 + 0.45 * top / 0.196) + rng.normal() * 0.05; k = int(np.clip(round(t * 5.6 - 0.3), 0, 5))
            for h in (0, 1):
                leaves.append((p + [0, 0, h * 0.0007], rest + j * 1.57 + h * math.pi + rng.normal() * 0.18, math.radians(rng.normal(24 + 34 * f, 8)), (1.02 - 0.22 * f) * rng.uniform(0.88, 1.10), k, (rng.uniform(0.75, 1.45) * (1.1 - 0.5 * f), rng.uniform(0.12, 0.42), rng.normal() * 0.35, rng.uniform(0.0008, 0.0022), rng.normal() * 0.30)))
        for h in range(3): leaves.append((P[-1], rest + h * 2.1 + rng.normal() * 0.2, math.radians(rng.uniform(62, 80)), rng.uniform(0.62, 0.84), int(np.clip(round(top * 30 - 0.6 + h * 0.4), 2, 5)), (rng.uniform(0.3, 0.7), rng.uniform(0.25, 0.5), rng.normal() * 0.2, 0.0010, 0.0)))
    return stems, leaves


def leaf_mesh(name, nu, nv, mat, at=(0, 0, 0), thin=1.0):
    """All leaves as one mesh of open, double-sided strips."""
    V, U, Q, n = [], [], [], 0
    for foot, az, el, size, k, more in bunch()[1]: p, uv, q = leaf_card(foot, az, el, size, k, nu, nv, more); V.append(p); U.append(uv); Q.append(q + n); n += len(p)
    o = pl.to_object(Mesh(np.concatenate(V) + np.asarray(at), np.concatenate(Q)), name, attrs=False); uv = o.data.uv_layers.new(name="UVMap"); lv = np.empty(len(o.data.loops), np.int32); o.data.loops.foreach_get("vertex_index", lv); uv.data.foreach_set("uv", np.concatenate(U)[lv].astype(F32).ravel()); o.data.materials.append(mat); return o


def pebble_resin(name="pebble-resin", seed=0):
    """Cast gravel, painted in river greys and browns. `rnd` is the shade of each pebble."""
    n = N(name); rnd = n.attr("rnd"); mid = n.noise(260, 5, 0.65, seed=seed + 1); c = n.mix(srgb("#857766"), srgb("#c4b496"), n.ss(rnd, 0.1, 0.9)); c = n.mix(c, srgb("#9a968c"), n.ss(n.noise(1, 1, 0.5, vec=n.scale(n.pc, (120, 120, 120)), seed=seed + 2), 0.48, 0.60)); c = n.mix(c, n.mix(c, n.scale(n.plate("river-stone", 11.0), 1.9), 1.0, "MULTIPLY"), 0.6); c = n.mix(c, srgb("#2e251c"), n.mul(n.attr("cav"), 0.6))
    c, r, ht, _ = overlays(n, c, n.add(0.60, n.mul(n.sub(mid, 0.5), 0.3)), n.mul(n.sub(mid, 0.5), 0.0004), 0.22, 0.4, 0.45, seed=seed, aod=0.005); return n.finish(c, r, 0.0, ht)


def silk_plant():
    """Base and stems of the bunch. The leaves are a mesh of their own with a cut-out (see `more`)."""
    G = pebble_resin(seed=4); S = plastic("wire-plastic", "#37522a", "#5d6f3a", 8, 0.5); rng = np.random.default_rng(8)
    s = SDF.of(lathe([(0, -0.0040), (0.0300, -0.0040), (0.0312, -0.0020), (0.0285, 0.0030), (0.0190, 0.0080), (0.0070, 0.0105), (0, 0.0108)], 160), 0.00045, pad=0.008); C = []
    for _ in range(900):      # pebbles that do not sit inside each other
        r = math.sqrt(rng.random()) * 0.0300; a = rng.uniform(0, 2 * math.pi); z = float(np.interp(r, [0, 0.007, 0.019, 0.0285, 0.031], [0.0105, 0.0102, 0.0078, 0.0030, 0.0])); k = rng.uniform(0.0022, 0.0048); p = np.array([math.cos(a) * r, math.sin(a) * r, z + k * 0.1])
        if all(np.linalg.norm(p - q) > (k + j) * 0.74 for q, j in C): C.append((p, k)); s.add(ellipsoid(np.array([1, rng.uniform(0.7, 1), rng.uniform(0.6, 0.85)]) * k, 24, 14).xf(euler(rng.uniform(-25, 25), rng.uniform(-25, 25), rng.uniform(0, 360)), p))
    s.displace(lambda P: 0.00025 * fbm(P, 260, 3, 5)); s.slab((-1, -1, -1), (1, 1, 1)); s.cut((0, 0, -0.0035), (0, 0, -1), 0.0); m = s.finish(broad=12); near = np.argmin(np.stack([np.linalg.norm(m.V - q, axis=1) - k for q, k in C]), 0); m.at["rnd"] = rng.random(len(C))[near].astype(F32)
    parts = [Part(local(m), G, tris=3000, seed=2, offset=(0, 0, 0))]; hi, lo = [], []
    for P in bunch()[0]: t = np.linspace(1.12, 0.62, len(P)); hi.append(sweep(P, circle(0.00115, 12), t)); q = resample(P, 0.0085); lo.append(sweep(q, circle(0.00122, 5), np.linspace(1.12, 0.62, len(q)), attr=False))
    low = merge([Mesh(q.V, None, q.tris()) for q in lo]); return [*parts, Part(local(merge(hi)), S, tris=len(low.T), low=low, seed=3)]


# ------------------------------------------------------------------ meshes beside the baked one
# The pipeline bakes everything into one opaque surface. Clear vinyl and cut-out cloth need materials of their own, so
# their meshes join just before the export. Names begin with the level of detail they belong to, as the app and cutouts.py expect.
def clear_vinyl():
    m = bpy.data.materials.new("clear-vinyl"); m.use_nodes = True; p = m.node_tree.nodes["Principled BSDF"]; p.inputs["Base Color"].default_value = (0.82, 0.92, 0.94, 1); p.inputs["Roughness"].default_value = 0.10; p.inputs["Transmission Weight"].default_value = 0.92; p.inputs["IOR"].default_value = 1.45; m.use_backface_culling = True; return m


def cut_cloth(ident):
    m = pl.final_material(leaf_sheet(ident), f"{ident}-leaves", True); t = m.node_tree; p = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"); a = p.inputs["Alpha"].links[0].from_socket; r = t.nodes.new("ShaderNodeMath"); r.operation = "ROUND"; t.links.new(a, r.inputs[0]); t.links.new(r.outputs[0], p.inputs["Alpha"]); m.use_backface_culling = False; return m


def more(ident, shift):
    if ident == "leaf-hammock":
        cup = pl.to_object(clear_cup().xf(t=shift), "cup", attrs=False); cup.data.materials.append(clear_vinyl()); return [cup]
    cloth_ = cut_cloth(ident); return [leaf_mesh("lod0_leaves", 5, 11, cloth_, shift), leaf_mesh("lod1_leaves", 3, 5, cloth_, shift)]


def whole(ident, objects):
    """Outer box of what is shown near by, in the frame of the builder."""
    V = np.concatenate([pl.from_object(o).V for o in objects if "lod1" not in o.name]); return V.min(0), V.max(0)


def export(ident, low, l1, plain=pl.export):
    if ident not in ("leaf-hammock", "silk-plant-bunch"): return plain(ident, low, l1)
    shift = SHIFT[ident]; extra = more(ident, shift); objects = [low, l1, *extra]; lo, hi = whole(ident, objects); c = (lo + hi) / 2 * [1, 1, 0]
    if ident == "leaf-hammock": c[0] = shift[0]
    for o in objects: o.data.transform(Matrix.Translation(Vector((-c).tolist())))
    BOX[ident] = (lo - c, hi - c, c); bpy.ops.object.select_all(action="DESELECT")
    for o in objects: o.select_set(True)
    bpy.context.view_layer.objects.active = low; path = f"{pl.OUT}/{ident}.glb"
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_image_format="WEBP", export_image_quality=90, export_yup=True, export_apply=False, export_normals=True, export_tangents=False, export_texcoords=True, export_attributes=False,
                              export_vertex_color="NONE", export_animations=False, export_skins=False, export_morph=False, export_cameras=False, export_lights=False)
    pl.log("exported with", [o.name for o in extra], os.path.getsize(path) // 1024, "KB; triangles", [len(pl.from_object(o).T) for o in objects])


def write_index(entry, plain=pl.write_index):
    """Adds what hangs or floats needs to know about the water and the glass, and the true size where there is more than the baked mesh."""
    i = entry["id"]
    if i in BOX:
        lo, hi, c = BOX[i]; entry["size"] = [round(float(q), 4) for q in (hi - lo)[[0, 2, 1]]]; entry["colliders"] = [[round(x - float(c[0]), 4), y, round(z + float(c[1]), 4), r] for x, y, z, r in entry["colliders"]]
        if i == "leaf-hammock": entry["mount"] = {"type": "glass", "anchor": [0, round(CUP[2], 4), round(-float(hi[1]), 4)], "normal": [0, 0, 1], "waterY": round(float(hi[2]) + 0.035, 4)}
        if i == "silk-plant-bunch": entry["colliders"] = foliage_spheres(-c)
    if i in WALLS: entry["colliders"] = [[round(float(q), 4) for q in c] for c in WALLS[i]]
    if i == "betta-log": w = round(LOG_FLOAT * entry["size"][1], 4); entry["kind"] = "floating"; entry["mount"] = {"type": "surface", "anchor": [0, w, round(-entry["size"][2] / 2, 4)], "normal": [0, 1, 0], "waterY": w}
    plain(entry)


def foliage_spheres(shift, n=9):
    """Spheres through the thick of the leaves, and one in the base."""
    V = np.concatenate([leaf_card(f, az, el, s, k, 3, 7, m)[0] for f, az, el, s, k, m in bunch()[1]]) + shift; rng = np.random.default_rng(2); C = V[rng.choice(len(V), n, replace=False)]
    for _ in range(40): l = ((V[:, None] - C[None]) ** 2).sum(-1).argmin(1); C = np.stack([V[l == q].mean(0) for q in range(n)])
    R = [np.percentile(np.linalg.norm(V[l == q] - C[q], axis=1), 55) for q in range(n)]; return [[round(float(c[0]), 4), round(float(c[2]), 4), round(float(-c[1]), 4), round(float(r), 4)] for c, r in zip(C, R)] + [[round(float(shift[0]), 4), 0.0, round(float(-shift[1]), 4), 0.02]]


pl.export, pl.write_index = export, write_index
# Spheres for the walls of the two tubes, which are too thin for the clustering: they stand out a little rather than close the bore. Final frame, Y up.
WALLS = {"pleco-tube": [(x, y, z, 0.0125) for z in (-0.055, -0.018, 0.019, 0.054) for x, y in ((-0.032, 0.018), (0.032, 0.018), (0, 0.048))] + [(-0.014, 0.018, 0.0 - 0.066, 0.011), (0.014, 0.018, -0.066, 0.011)],
         "betta-log": [(x, 0.030 + 0.0285 * math.sin(a), 0.0285 * math.cos(a), 0.0085) for x in (-0.060, -0.005, 0.050) for a in (-0.3, math.pi + 0.3, -math.pi / 2)] + [(x, 0.0585, 0, 0.0085) for x in (-0.058, 0.030, 0.060)]}
BOX, SHIFT, LOG_FLOAT = {}, {}, 0.80


def centred(ident, build):
    """ship() centres the baked parts on their own box. Remember by how much, so that the other meshes follow."""
    def fn():
        parts = build(); V = np.concatenate([np.stack([p.m.V.min(0), p.m.V.max(0)]) for p in parts]); c = (V.min(0) + V.max(0)) / 2; SHIFT[ident] = np.array([-c[0], -c[1], 0.0]); return parts
    return fn


FIRED = "Fired clay without a glaze. It does not change the water, and its pores give filter bacteria a place to live."
ASSETS = {
    "pleco-tube": (pleco_tube, {"name": "Pleco breeding tube", "category": "shelter", "affectsWater": "neutral", "opts": {"clear": [(0, y, 0.018, 0.019) for y in (-0.07, -0.045, -0.02, 0.01, 0.04)]}, "materialNote": FIRED + " Closed at the back, as a male on eggs likes it."}),
    "shrimp-tubes": (shrimp_tubes, {"name": "Shrimp tubes", "category": "shelter", "affectsWater": "neutral", "materialNote": FIRED}),
    "cichlid-stone": (cichlid_stone, {"name": "Hollow ceramic stone", "category": "shelter", "affectsWater": "neutral", "opts": {"clear": [(-0.012, -0.05, 0.036, 0.024), (0.06, 0.0, 0.040, 0.024), (0, 0, 0.040, 0.030)]},
                                       "materialNote": "Glazed and fired ceramic, hollow, with two doors. It does not change the water."}),
    "betta-log": (betta_log, {"name": "Floating betta log", "category": "shelter", "affectsWater": "neutral", "opts": {"clear": [(x, 0, 0.030, 0.019) for x in (-0.07, -0.045, -0.02, 0.005, 0.03, 0.055, 0.075)]},
                              "materialNote": "Hollow resin that floats with its back just out of the water. It does not change the water."}),
    "leaf-hammock": (centred("leaf-hammock", leaf_hammock), {"name": "Leaf hammock", "category": "shelter", "affectsWater": "neutral", "opts": {"tris": 3900}, "materialNote": "Polyester on soft plastic, with a clear suction cup for the glass. It does not change the water."}),
    "silk-plant-bunch": (centred("silk-plant-bunch", silk_plant), {"name": "Silk plant bunch", "category": "plants", "affectsWater": "neutral", "opts": {"res": 1024, "tris": 4300, "lod1": 900}, "materialNote": "Polyester leaves on plastic-coated wire, in a weighted resin base. It does not change the water, and soft leaves are kind to long fins."}),
}
