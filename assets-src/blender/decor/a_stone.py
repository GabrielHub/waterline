"""Garden and monument stone: toro lantern, five-storey pagoda, arched moss bridge, moai, well."""
import math
import numpy as np
from geo import *
from geo import _h
from common import *
from a_marble import arc, rubble


def weather(s, seed, wear=0.9, chips=40, size=(0.0016, 0.007), rough=0.0004, freq=220, iters=5):
    s.despike(); s.wear(iters, wear, 60, seed)
    if chips: s.chip(chips, size, seed + 1, power=2.4)
    s.displace(lambda P: rough * fbm(P, freq, 4, seed + 2) - 0.0007 * smoothstep(fbm(P, 60, 4, seed + 3), 0.22, 0.5))
    return s


def moss_fn(amount, height, seed, zmin=-1, side=0.35):
    """Growth function: favours ledges, creeps down sheltered sides."""
    lo = 0.62 - 0.5 * amount

    def fn(P, up):
        g = fbm(P, 42, 4, seed) * 0.62 + 0.30
        m = smoothstep(g + 0.62 * np.clip(up, -0.4, 1) * (1 - side) + side * 0.35, lo + 0.22, lo + 0.62) * smoothstep(up, -0.35, 0.25) * (P[:, 2] > zmin)
        cl = 0.62 + 0.38 * np.clip(1 - worley(P, 330, seed + 2)[0], 0, 1) + 0.35 * fbm(P, 150, 2, seed + 4)
        return height * m * np.clip(cl, 0.15, 1.3)
    return fn


def lotus_ring(n, r, z, ln, wd, th, tilt, phase=0.0):
    """Ring of pointed lotus petals leaning outward."""
    out = []
    for k in range(n):
        a = 360 * (k + phase) / n
        e = ellipsoid((wd, th, ln), 24, 16)
        q = np.clip(e.V[:, 2] / ln, 0, 1); e.V[:, 0] *= (1 - 0.55 * q ** 2); e.V[:, 1] += th * 1.6 * q ** 3    # pointed, curling tip
        out.append(e.xf(rot("x", tilt)).xf(rot("z", a + 90), (r * math.cos(math.radians(a)), r * math.sin(math.radians(a)), z)))
    return out


def scroll(r=0.0062, w=0.0030, turns=1.25):
    t = np.linspace(0, turns * 2 * np.pi, 80); R = r * np.exp(-0.17 * t)
    P = np.stack([-np.sin(t) * R, np.zeros_like(t), r - np.cos(t) * R], 1)
    return sweep(P, round_rect(w * 0.8, w * 1.7, w * 0.25, 4), np.linspace(1.1, 0.65, 80), up=(0, 1, 0), attr=False)


# ------------------------------------------------------------------
def stone_lantern():
    G = granite("granite", tile=8.5, lichen=0.55, algae=0.5, silt=0.5, seed=3)
    parts = []; vox = 0.00045
    # Base: hexagonal plinth with panels, then a drum of downturned lotus petals.
    s = SDF.of([mould_poly([(0.050, -0.012), (0.050, 0.010), (0.0485, 0.0115)], 6, 30), mould_poly([(0.0415, 0.0110), (0.0415, 0.0205), (0.0400, 0.0215)], 6, 30)], vox, pad=0.003)
    for k in range(6):
        a = 60 * k
        s.sub(mould_rect([(0, 0), (0.0010, 0.0014), (0.0010, 0.004)], 0.0150, 0.0026).xf(rot("x", 90)).xf(t=(0, -0.0402, 0.0163)).xf(rot("z", a)))
    s.add(lathe([(0, 0.020), (0.036, 0.020)] + arc((0.0230, 0.0215), 0.0130, 5, 78, 14) + [(0.0212, 0.0355), (0.0212, 0.0390), (0, 0.0390)], 180))
    for m in lotus_ring(12, 0.0268, 0.0275, 0.0098, 0.0072, 0.0030, 118) + lotus_ring(12, 0.0290, 0.0238, 0.0080, 0.0062, 0.0026, 118, 0.5):
        s.add(m, 0.0008)
    weather(s, 10, chips=46).grow(moss_fn(0.52, 0.0016, 14, side=0.2))
    parts.append(Part(s.finish(), G, 3.2, seed=1))
    # Shaft with three ring bands, very slightly out of plumb.
    p = [(0, 0.0355), (0.0190, 0.0355)] + arc((0.0178, 0.0395), 0.0020, -90, 80, 8) + [(0.0155, 0.0430), (0.0146, 0.0600)]
    p += arc((0.0150, 0.0655), 0.0024, -80, 80, 8) + arc((0.0158, 0.0702), 0.0028, -80, 80, 8) + arc((0.0150, 0.0749), 0.0024, -80, 80, 8)
    p += [(0.0146, 0.0800), (0.0155, 0.0980)] + arc((0.0178, 0.1015), 0.0020, -80, 90, 8) + [(0, 0.1040)]
    s = weather(SDF.of(lathe(p, 200), vox), 20, chips=22).grow(moss_fn(0.30, 0.0012, 24))
    parts.append(Part(s.finish(), G, 1.5, seed=2))
    # Platform carried on upturned petals, with a panelled rim.
    s = SDF.of([lathe([(0, 0.1030), (0.0190, 0.1030)] + arc((0.0150, 0.1190), 0.0160, -72, -5, 12) + [(0.0310, 0.1190), (0, 0.1190)], 180),
                mould_poly([(0.0335, 0.1165), (0.0375, 0.1180), (0.0375, 0.1262), (0.0355, 0.1275), (0.0290, 0.1280), (0.0290, 0.1300)], 6, 30)], vox, pad=0.002)
    for m in lotus_ring(12, 0.0252, 0.1105, 0.0085, 0.0066, 0.0028, 40) + lotus_ring(12, 0.0275, 0.1130, 0.0070, 0.0058, 0.0024, 40, 0.5):
        s.add(m, 0.0007)
    s.cut((0.034, -0.022, 0.121), (0.80, -0.55, 0.25), 0.0022, 100, 31)
    weather(s, 30, chips=34).grow(moss_fn(0.42, 0.0014, 34))
    parts.append(Part(s.finish(), G, 2.4, seed=3))
    # Fire box: six posts, square windows front and back, sun and moon at the sides.
    z0, z1 = 0.1290, 0.1625
    s = SDF.of([mould_poly([(0.0245, z0), (0.0245, z1)], 6, 30), mould_poly([(0.0262, z0), (0.0262, z0 + 0.0040), (0.0247, z0 + 0.0052)], 6, 30), mould_poly([(0.0247, z1 - 0.0052), (0.0262, z1 - 0.0040), (0.0262, z1)], 6, 30)], 0.0004)
    s.sub(mould_poly([(0.0190, z0 + 0.0035), (0.0190, z1 - 0.0035)], 6, 30))
    zm = (z0 + z1) / 2
    for a in (0, 180): s.sub(box(0.0165, 0.02, 0.0185, (0, -0.0250, zm)).xf(rot("z", a)))
    for a in (60, 240): s.sub(lathe([(0, -0.01), (0.0072, -0.01), (0.0072, 0.01), (0, 0.01)], 60).xf(rot("x", 90)).xf(t=(0, -0.0245, zm)).xf(rot("z", a)))
    for a in (120, 300):
        moon = SDF.of(lathe([(0, -0.008), (0.0078, -0.008), (0.0078, 0.008), (0, 0.008)], 60), 0.0004)
        moon.sub(lathe([(0, -0.02), (0.0066, -0.02), (0.0066, 0.02), (0, 0.02)], 60).xf(t=(0.0046, 0, 0)))
        s.sub(moon.mesh().xf(rot("x", 90)).xf(t=(0, -0.0245, zm)).xf(rot("z", a)))
    weather(s, 40, 0.8, 24, (0.0012, 0.004), 0.0003).grow(moss_fn(0.22, 0.0009, 44))
    parts.append(Part(s.finish(), G, 2.6, seed=4))
    # Roof with upturned scrolls.
    s = SDF.of([roof(6, 0.0530, 0.0300, 0.0044, 0.0050, 0.05, 0.17, 0.75, phase=0).xf(t=(0, 0, 0.1600)), mould_poly([(0.0260, 0.1590), (0.0300, 0.1640), (0.0300, 0.1665)], 6, 30)], vox, pad=0.010)
    for k in range(6):
        s.add(scroll(0.0066, 0.0044).xf(t=(0.0605, 0, 0.1672)).xf(rot("z", 60 * k)), 0.0030)
    s.cut((0.060, 0, 0.172), (0.93, -0.1, 0.25), 0.0022, 100, 51)      # one scroll long gone
    weather(s, 50, 0.95, 34, (0.0014, 0.005)).grow(moss_fn(0.52, 0.0018, 54, side=0.12))
    parts.append(Part(s.finish(), G, 3.0, seed=5))
    # Lotus cup and jewel.
    s = SDF.of([lathe([(0, 0.186), (0.0088, 0.186), (0.0088, 0.1935), (0.0072, 0.1950)] + arc((0.0060, 0.2020), 0.0062, -70, 20, 10) + [(0, 0.2045)], 120),
                lathe([(0, 0.2020), (0.0075, 0.2040), (0.0104, 0.2085), (0.0110, 0.2125), (0.0098, 0.2170), (0.0066, 0.2215), (0.0030, 0.2255), (0.0009, 0.2285), (0, 0.2292)], 120)], 0.0004, pad=0.002)
    for m in lotus_ring(8, 0.0085, 0.2005, 0.0055, 0.0046, 0.0019, 32): s.add(m, 0.0005)
    weather(s, 60, 0.9, 8, (0.0012, 0.003), 0.0003).grow(moss_fn(0.45, 0.0011, 64))
    parts.append(Part(s.finish(), G, 1.1, seed=6))
    R = rot("y", 1.6) @ rot("x", -1.2)
    for p in parts[1:]: p.xf(R)
    return parts


def stone_pagoda():
    G = granite("granite", tile=9.0, tint="#c9bfa8", lichen=0.62, algae=0.5, silt=0.5, seed=12, value=1.02)
    parts = []; vox = 0.0005
    s = SDF.of([mould_rect([(0.052, -0.012), (0.052, 0.008), (0.050, 0.010)], 0, 0), mould_rect([(0.0445, 0.009), (0.0445, 0.022), (0.0465, 0.0235), (0.0465, 0.0275), (0.0445, 0.0290), (0.040, 0.0300)], 0, 0)], vox, pad=0.002)
    for a in (0, 90, 180, 270):  # cusped panels round the plinth
        for x in (-0.020, 0.020):
            s.sub(mould_rect([(0, 0), (0.0012, 0.0014), (0.0012, 0.004)], 0.0150, 0.0026).xf(rot("x", 90)).xf(t=(x, -0.0432, 0.0158)).xf(rot("z", a)))
    s.cut((-0.050, -0.050, 0.004), (-0.7, -0.7, 0.2), 0.0030, 90, 5)
    weather(s, 10, chips=50, size=(0.002, 0.008)).grow(moss_fn(0.5, 0.0016, 14, side=0.2))
    parts.append(Part(s.finish(), G, 2.2, seed=1))
    z = 0.029; hw = 0.0290; ap = 0.0470
    for t in range(5):
        k = 0.862 ** t; bh = (0.0290 if t == 0 else 0.0165 * k ** 0.5); w = hw * k; A = ap * k; rh = 0.0205 * k ** 0.6
        s = SDF.of([box(2 * w, 2 * w, bh + 0.002, (0, 0, z + bh / 2)), mould_rect([(0.0016, z - 0.0005), (0.0016, z + 0.0022), (0, z + 0.0034)], w, w)], vox, pad=0.003)
        for a in (0, 90, 180, 270):
            if t == 0:      # arched niche with a seated figure
                g = [box(0.0230, 0.0090, 0.0130, (0, -w, z + 0.0090)), lathe([(0, -0.0045), (0.0115, -0.0045), (0.0115, 0.0045), (0, 0.0045)], 72).xf(rot("x", 90), (0, -w, z + 0.0155))]
                for q in g: s.sub(q.xf(rot("z", a)))
                fig = [ellipsoid((0.0080, 0.0040, 0.0028)).xf(t=(0, -w + 0.0035, z + 0.0068)), ellipsoid((0.0048, 0.0032, 0.0062)).xf(t=(0, -w + 0.0042, z + 0.0118)),
                       ellipsoid((0.0026, 0.0026, 0.0031)).xf(t=(0, -w + 0.0036, z + 0.0196)), ellipsoid((0.0013, 0.0013, 0.0012)).xf(t=(0, -w + 0.0036, z + 0.0228)),
                       ellipsoid((0.0022, 0.0022, 0.0040)).xf(rot("y", 24), (0.0048, -w + 0.0034, z + 0.0112)), ellipsoid((0.0022, 0.0022, 0.0040)).xf(rot("y", -24), (-0.0048, -w + 0.0034, z + 0.0112)),
                       ellipsoid((0.0034, 0.0020, 0.0013)).xf(t=(0, -w + 0.0008, z + 0.0084)), box(0.018, 0.0050, 0.0016, (0, -w + 0.0030, z + 0.0038))]
                for q in fig: s.add(q.xf(rot("z", a)), 0.0010)
            else:           # corner posts and a shallow door panel
                s.sub(mould_rect([(0, 0), (0.0006, 0.0010), (0.0006, 0.004)], w * 0.62, bh * 0.26).xf(rot("x", 90)).xf(t=(0, -w + 0.0011, z + bh * 0.55)).xf(rot("z", a)))
                s.sub(box(0.0010, 0.0030, bh * 0.5, (0, -w, z + bh * 0.55)).xf(rot("z", a)))
        weather(s, 20 + t, 0.85, 16, (0.0012, 0.0045), 0.0003).grow(moss_fn(0.22, 0.0010, 24 + t))
        parts.append(Part(s.finish(), G, 1.9 if t == 0 else 0.55 * k, seed=2 + t))
        z += bh
        # Roof: stepped corbels underneath, heavy upswept eaves.
        ms = [roof(4, A, rh, 0.0048 * k ** 0.4, 0.0062 * k, 0.05, 0.40, 0.55, phase=45, segs=320).xf(rot("z", 0)).xf(t=(0, 0, z + 0.0040))]
        for q in range(3): ms.append(box(2 * (w + 0.0022 + 0.0030 * q), 2 * (w + 0.0022 + 0.0030 * q), 0.0024, (0, 0, z + 0.0005 + 0.0018 * q)))
        s = SDF.of(ms, vox, pad=0.003)
        rng = np.random.default_rng(t)
        if t in (0, 2, 3):
            c = [(1, -1), (-1, -1), (1, 1)][t % 3]; s.cut((c[0] * A * 0.97, c[1] * A * 0.97, z + 0.008), (c[0] * 0.7, c[1] * 0.7, 0.15), 0.0025, 90, 30 + t)
        weather(s, 40 + t, 0.95, 34, (0.0014, 0.006)).grow(moss_fn(0.62 - t * 0.05, 0.0021, 44 + t, side=0.12))
        parts.append(Part(s.finish(), G, 1.9 * k, seed=10 + t))
        z += rh * 0.88 + 0.0030
        w0 = w
    # Sorin finial: dew basin, inverted bowl, nine rings, jewel.
    b = z - 0.004
    p = [(0, b), (0.0095, b), (0.0095, b + 0.0050), (0.0080, b + 0.0056)] + arc((0.0008, b + 0.0056), 0.0070, 0, 62, 8) + [(0.0036, b + 0.0130)]
    y = b + 0.0140
    for q in range(7):
        r = 0.0062 - 0.00035 * q; p += [(0.0030, y)] + arc((r - 0.0012, y + 0.0016), 0.0013, -80, 80, 6) + [(0.0030, y + 0.0032)]; y += 0.0040
    p += [(0.0024, y + 0.001), (0.0048, y + 0.0035), (0.0054, y + 0.0062), (0.0040, y + 0.0098), (0.0014, y + 0.0132), (0, y + 0.0142)]
    s = SDF.of(lathe(p, 120), 0.0004); weather(s, 60, 0.9, 10, (0.001, 0.003), 0.00025).grow(moss_fn(0.3, 0.0009, 64))
    parts.append(Part(s.finish(), G, 0.9, seed=20))
    for i, p in enumerate(parts[1:]):   # settle: each storey leans and twists a little
        p.xf(rot("z", 1.5 * math.sin(i * 1.9)) @ rot("y", 0.10 * i) @ rot("x", 0.05 * i))
    return parts


def moss_bridge():
    G = granite("granite", tile=7.0, lichen=0.7, algae=0.55, silt=0.55, seed=22)
    L, w = 0.140, 0.036; ri, ro = 0.066, 0.079; zc = -0.012
    top = lambda x: 0.028 + 0.052 * np.exp(-(x / 0.078) ** 2 * 1.1)

    def body(X, Y, Z):
        sl = 0.80
        f = np.maximum((Z - top(X)) * sl, np.abs(Y) - w * (1 + 0.16 * smoothstep(np.abs(X), 0.075, 0.14)))
        f = np.maximum(f, np.abs(X) - L); f = np.maximum(f, -0.014 - Z)
        return np.maximum(f, ri - np.sqrt(X ** 2 + (Z - zc) ** 2))
    s = SDF((-L - 0.004, -w * 1.3, -0.018), (L + 0.004, w * 1.3, 0.105), 0.00055)
    s.implicit(body)

    def wall(X, Y, Z):      # parapet
        yy = np.abs(Y) - (w * (1 + 0.16 * smoothstep(np.abs(X), 0.075, 0.14)) - 0.0065)
        t = top(X); f = np.maximum(np.maximum((Z - t - 0.0125) * 0.8, (t - 0.004 - Z) * 0.8), np.maximum(np.abs(yy) - 0.0060, np.abs(X) - L + 0.010))
        cop = np.maximum(np.abs(Z - t - 0.0145) * 0.8 - 0.0026, np.maximum(np.abs(yy) - 0.0078, np.abs(X) - L + 0.008))
        return np.minimum(f, cop)
    s.implicit(wall)
    for sx in (-1, 1):
        for sy in (-1, 1):  # squat end posts
            s.add(mould_rect([(0.0008, 0.0), (0.0008, 0.046), (0.0022, 0.0475), (0.0022, 0.0510), (-0.0030, 0.0560)], 0.0088, 0.0088).xf(t=(sx * (L - 0.012), sy * (w * 1.13 - 0.004), 0)))
    nv = 19

    def stones(P):
        x, y, z = P[:, 0], P[:, 1], P[:, 2]; r = np.hypot(x, z - zc); a = np.arctan2(z - zc, x) / np.pi * nv; k = np.floor(a)
        P2 = P + (fbm(P, 70, 2, 7) * 0.0022)[:, None]
        da = np.minimum(a - k, 1 - a + k) * np.pi / nv * r
        depth_row = np.floor((y + 0.05) / 0.021 + _h(k, 3)); dy = np.abs((y + 0.05) / 0.021 + _h(k, 3) - depth_row - 0.5); dy = (0.5 - dy) * 0.021
        inside = r < ri + 0.004
        ring = (_h(k + depth_row * 31 * inside, 11) - 0.5) * 0.0018 - 0.0021 * (1 - smoothstep(np.minimum(da, np.where(inside, dy, 1)), 0.0004, 0.0021)) - 0.0018 * (1 - smoothstep(np.abs(r - ro), 0.0004, 0.0020)) + 0.0011
        # Field-stone walling: stretched cells, each stone bulging and set by hand.
        f1, f2, c = worley(P2 * [1, 0.7, 1.55], 74, 9); e = f2 - f1
        rub_ = (c - 0.5) * 0.0022 - 0.0024 * (1 - smoothstep(e, 0.03, 0.22)) + 0.0009 * np.clip(1 - f1 * 1.6, 0, 1)
        deck = (np.abs(y) < w * 1.16 - 0.0125) & (z > top(x) - 0.006)
        f1, f2, c = worley(P2 * [1, 1, 0.3], 92, 19); e = f2 - f1
        cob = (c - 0.5) * 0.0018 - 0.0024 * (1 - smoothstep(e, 0.04, 0.26)) + 0.0012 * np.clip(1 - f1 * 1.5, 0, 1)
        cz = top(x); cope = z > cz + 0.0110
        u = x / 0.021 + _h(np.sign(y) > 0, 4); kk = np.floor(u); du = np.minimum(u - kk, 1 - u + kk) * 0.021
        cp = (_h(kk + 50 * (y > 0), 21) - 0.5) * 0.0013 - 0.0018 * (1 - smoothstep(du, 0.0004, 0.0018))
        return np.where(cope, cp, np.where(deck, cob, np.where((r < ro) & (np.abs(x) < ro), ring, rub_)))
    s.displace(stones)
    s.cut((0.098, -w * 1.12, 0.062), (0.35, -0.55, 0.76), 0.0045, 70, 31, bowl=-10)     # coping knocked off on one side
    s.despike(); s.wear(5, 0.95, 60, 33); s.chip(90, (0.0016, 0.0070), 34, power=2.2)
    s.displace(lambda P: 0.00055 * fbm(P, 210, 4, 35))
    s.grow(moss_fn(0.78, 0.0030, 41, side=0.30))
    parts = [Part(s.finish(), G, 10, seed=1)]
    parts += rubble([0.022, 0.017, 0.014, 0.019, 0.012], [(0.118, -0.056), (0.092, -0.058), (-0.110, -0.056), (-0.126, 0.052), (0.070, -0.050)], G, 50, vox=0.0006, share=0.30, sink=0.4)
    return parts


def moai_head():
    n = N("tuff")
    base = n.hsv(n.plate("mossy-stone", 5.5), 0.49, 0.55, 0.78); lav = n.plate("lava-rock", 7.0, "h"); oh = n.plate("mossy-stone", 5.5, "h")
    big = n.noise(17, 4, 0.55, 0.5, seed=3); mid = n.noise(90, 5, 0.62, seed=4); fine = n.noise(1200, 3, 0.7, seed=5)
    c = n.mix(n.mix(base, srgb("#b79c78"), 1.0, "MULTIPLY"), n.mix(srgb("#8a7558"), srgb("#a8937a"), n.ss(mid, 0.3, 0.7)), 0.5)
    c = n.mix(c, n.hsv(n.plate("mossy-stone", 5.5), 0.5, 0.5, 1.0), n.ss(n.add(big, n.mul(n.sub(mid, 0.5), 0.5)), 0.55, 0.68, 0, 0.75))
    c = n.mix(c, n.hsv(c, 0.5, 0.85, 1.25), n.mul(n.attr("edge"), 0.5)); c = n.mix(c, srgb("#352c22"), n.mul(n.ss(lav, 0.36, 0.16), 0.55))
    ht = n.add(n.mul(n.m("MINIMUM", n.sub(lav, 0.48), 0.0), 0.0017), n.add(n.mul(n.sub(fine, 0.5), 0.00022), n.mul(n.sub(oh, 0.5), 0.0006)))
    c, r, ht, _ = overlays(n, c, 0.86, ht, 0.5, 0.5, 0.85, seed=6); c, r, ht = moss_layer(n, c, r, ht)
    M = n.finish(c, r, 0.0, ht)
    # Sections: z, half width, front y, back y, squareness.
    K = np.array([(-0.014, .0600, -.030, .037, 3.0), (0.020, .0615, -.033, .038, 3.0), (0.046, .0560, -.031, .036, 2.8), (0.060, .0430, -.027, .033, 2.6), (0.072, .0385, -.027, .031, 2.6),
                  (0.080, .0400, -.038, .031, 3.2), (0.088, .0418, -.0445, .032, 3.4), (0.102, .0425, -.0440, .034, 3.4), (0.125, .0415, -.0400, .036, 3.2), (0.148, .0405, -.0370, .037, 3.0),
                  (0.168, .0410, -.0385, .038, 3.0), (0.184, .0395, -.0425, .038, 3.0), (0.204, .0372, -.0375, .036, 3.0), (0.219, .0345, -.0295, .033, 3.0), (0.2245, .0300, -.0250, .029, 2.8)])
    K = spline(K, n=10)
    head = loft([np.c_[superellipse(k[1], k[2], k[3], k[4], 128), np.full(128, k[0])] for k in K])
    s = SDF.of(head, 0.0006, pad=0.022, band=14)
    # Eye sockets under a heavy straight brow.
    for sx in (-1, 1):
        s.sub(ellipsoid((0.0165, 0.0135, 0.0120)).xf(rot("y", sx * 7), (sx * 0.0205, -0.0440, 0.1555)), 0.0045)
    br = spline([(-0.0375, -0.022, 0.1685), (-0.0300, -0.0365, 0.1722), (-0.012, -0.0418, 0.1742), (0.012, -0.0418, 0.1742), (0.0300, -0.0365, 0.1722), (0.0375, -0.022, 0.1685)], 0.001)
    s.add(sweep(br, round_rect(0.0120, 0.0125, 0.0045, 5), up=(0, 0, 1), attr=False), 0.0085)
    # Long concave nose, flared at the wings.
    nose = []
    for z, hw, yf in ((0.1760, 0.0052, -0.0480), (0.1660, 0.0054, -0.0505), (0.1500, 0.0062, -0.0545), (0.1360, 0.0078, -0.0592), (0.1270, 0.0096, -0.0622), (0.1215, 0.0102, -0.0612), (0.1190, 0.0094, -0.0560)):
        nose.append(np.c_[superellipse(hw, yf, -0.030, 2.6, 64), np.full(64, z)])
    s.add(loft(nose), 0.0035)
    for sx in (-1, 1):
        s.add(ellipsoid((0.0052, 0.0075, 0.0056)).xf(t=(sx * 0.0092, -0.0525, 0.1248)), 0.0026)
        s.sub(ellipsoid((0.0026, 0.0036, 0.0030)).xf(t=(sx * 0.0052, -0.0580, 0.1188)), 0.0012)
        s.sub(sweep(spline([(sx * 0.0150, -0.0500, 0.1300), (sx * 0.0175, -0.0475, 0.1200), (sx * 0.0190, -0.0470, 0.1100)], 0.001), circle(0.0026, 14), attr=False), 0.0030)
    # Thin pouting lips and a jutting chin.
    for z, y, hw, h in ((0.1095, -0.0462, 0.0165, 0.0040), (0.1035, -0.0468, 0.0155, 0.0042)):
        s.add(sweep(spline([(-hw, y + 0.0040, z - 0.0010), (-hw * 0.5, y, z), (0, y - 0.0008, z + 0.0002), (hw * 0.5, y, z), (hw, y + 0.0040, z - 0.0010)], 0.0008), round_rect(h, 0.0080, 0.0018, 5), up=(0, 0, 1), attr=False), 0.0030)
    s.sub(sweep(spline([(-0.0185, -0.0465, 0.1052), (0, -0.0520, 0.1066), (0.0185, -0.0465, 0.1052)], 0.0008), circle(0.0009, 10), attr=False), 0.0008)
    s.sub(ellipsoid((0.0190, 0.0050, 0.0036)).xf(t=(0, -0.0505, 0.0972)), 0.0030)
    s.add(ellipsoid((0.0225, 0.0100, 0.0095)).xf(t=(0, -0.0400, 0.0868)), 0.0050)
    # Stretched ears.
    for sx in (-1, 1):
        e = sweep(spline([(sx * 0.0408, 0.004, 0.1780), (sx * 0.0430, 0.002, 0.1560), (sx * 0.0438, 0.000, 0.1300), (sx * 0.0440, -0.001, 0.1060)], 0.001), round_rect(0.0075, 0.0150, 0.0026, 5), up=(sx, 0, 0), attr=False)
        s.add(e, 0.0014)
        s.sub(sweep(spline([(sx * 0.0465, 0.004, 0.1700), (sx * 0.0480, 0.002, 0.1500), (sx * 0.0484, 0.001, 0.1220)], 0.001), circle(0.0022, 14, 0.0032), up=(sx, 0, 0), attr=False), 0.0018)
        # Arms folded across the buried torso, long fingers meeting below the navel.
        s.add(sweep(spline([(sx * 0.0600, -0.004, 0.044), (sx * 0.0610, -0.012, 0.022), (sx * 0.0560, -0.026, 0.006), (sx * 0.0350, -0.0350, 0.000), (sx * 0.0140, -0.0355, 0.002)], 0.001), circle(0.0070, 20, 0.0060), attr=False), 0.0040)
    s.displace(lambda P: 0.0014 * fbm(P, 28, 3, 11) * smoothstep(P[:, 2], 0.24, 0.05) - 0.0010 * smoothstep(np.abs(fbm(P * [1, 1, 0.35], 40, 3, 12)), 0.10, 0.0))
    s.cut((0.036, -0.020, 0.222), (0.68, -0.30, 0.66), 0.0050, 60, 13); s.cut((-0.040, 0.012, 0.108), (-0.92, -0.2, -0.3), 0.0030, 80, 14)
    s.despike(); s.wear(8, 0.95, 40, 15); s.chip(70, (0.0025, 0.0110), 16, power=2.2)
    s.pits(150, 0.0016, 0.35, 17); s.pits(330, 0.0009, 0.45, 18); s.displace(lambda P: 0.0006 * fbm(P, 190, 4, 19))
    s.grow(moss_fn(0.40, 0.0018, 21, side=0.15))
    m = s.finish(); m = m.xf(rot("x", -4)).xf(rot("z", 0))
    return [Part(m, M, 10, seed=2)] + rubble([0.020, 0.014, 0.016], [(0.066, -0.040), (0.052, -0.054), (-0.070, -0.034)], M, 70, vox=0.0006, share=0.35)


def stone_well():
    G = granite("granite", tile=7.5, lichen=0.6, algae=0.5, silt=0.5, seed=32)
    Wd = wood("wood", "reclaimed-pine", 6.0, "#86705a", 0.75, seed=2); Ir = metal("iron", "rusted-iron", base="#5a5048", patina="rusted-iron", pat=0.75, polish=0.15, rust=True, seed=4); Rp = rope_mat()
    R0, R1, H = 0.0405, 0.0580, 0.066

    def ring(X, Y, Z):
        r = np.sqrt(X * X + Y * Y); b = R1 + 0.0050 * smoothstep(Z, 0.030, -0.012)
        return np.maximum(np.maximum(r - b, R0 - r), np.maximum(Z - H, -0.013 - Z))
    s = SDF((-0.068, -0.068, -0.016), (0.068, 0.068, 0.082), 0.00055); s.implicit(ring)
    s.implicit(lambda X, Y, Z: np.maximum(np.sqrt(X * X + Y * Y) - R0 - 0.004, np.maximum(Z - 0.004, -0.013 - Z)))      # bed inside

    def stones(P):
        r = np.hypot(P[:, 0], P[:, 1]); a = np.arctan2(P[:, 1], P[:, 0]) / (2 * np.pi)
        z = P[:, 2] + 0.0016 * fbm(P, 60, 2, 3); h = 0.0132; row = np.floor((z + 0.013) / h); rz = (z + 0.013) / h - row; dz = np.minimum(rz, 1 - rz) * h
        nb = np.where(r > (R0 + R1) / 2, 17, 13); u = a * nb + _h(row, 5) * nb; w_ = u + 0.22 * np.sin(np.floor(u) * 2.7 + row); k = np.floor(w_); f = w_ - k; du = np.minimum(f, 1 - f) * 2 * np.pi * r / nb
        cell = _h((k % nb) * 7 + row * 31 + 3 * nb, 7)
        d = np.minimum(dz, du); return (cell - 0.5) * 0.0030 - 0.0030 * (1 - smoothstep(d, 0.0004, 0.0028)) + 0.0010 * smoothstep(d, 0.001, 0.006)
    s.displace(stones)
    # Coping: nine curved slabs, one missing.
    cop = SDF((-0.074, -0.074, 0.060), (0.074, 0.074, 0.084), 0.00055)
    cop.implicit(lambda X, Y, Z: np.maximum(np.maximum(np.sqrt(X * X + Y * Y) - R1 - 0.0055, R0 - 0.0035 - np.sqrt(X * X + Y * Y)), np.abs(Z - H - 0.0042) - 0.0050))

    def slabs(P):
        r = np.hypot(P[:, 0], P[:, 1]); u = np.arctan2(P[:, 1], P[:, 0]) / (2 * np.pi) * 9 + 0.3; k = np.floor(u); f = u - k; d = np.minimum(f, 1 - f) * 2 * np.pi * r / 9
        return (_h(k, 12) - 0.5) * 0.0024 - 0.0045 * (1 - smoothstep(d, 0.0003, 0.0016))
    cop.displace(slabs)
    cop.cut((0.0275, -0.0480, H + 0.004), (0.50, -0.86, 0.10), 0.0030, 80, 61)
    for q, sd in ((s, 40), (cop, 50)):
        q.despike(); q.wear(6, 0.95, 60, sd); q.chip(70, (0.0016, 0.0075), sd + 1, power=2.2); q.displace(lambda P: 0.0005 * fbm(P, 220, 4, sd + 2))
    s.grow(moss_fn(0.42, 0.0020, 44, side=0.3)); cop.grow(moss_fn(0.62, 0.0024, 54, side=0.2))
    parts = [Part(s.finish(), G, 4.6, seed=1), Part(cop.finish(), G, 2.4, seed=2)]
    # Two oak posts, a windlass, rope and bucket.
    for sx in (-1, 1):
        p = plank(0.135, 0.0125, 0.0105, 10 + sx, rot_ends=0.0, checks=3, chips=10)
        parts.append(Part(p, Wd, 0.55, seed=5 + sx).xf(rot("z", 90)).xf(rot("y", sx * 1.4), (sx * 0.0500, 0.004, 0.0735 + 0.0600)))
        br = plank(0.034, 0.0075, 0.0060, 14 + sx, checks=1, chips=4); parts.append(Part(br, Wd, 0.22, seed=8 + sx).xf(rot("y", -sx * 45), (sx * 0.0385, 0.004, 0.1880)))
    parts.append(Part(plank(0.128, 0.0120, 0.0095, 20, checks=3, chips=8), Wd, 0.6, seed=11).xf(rot("y", 90)).xf(rot("x", 4), (0.002, 0.004, 0.2030)))
    lg = SDF.of(lathe([(0, -0.0600), (0.0030, -0.0600), (0.0030, -0.0445), (0.0088, -0.0445), (0.0092, 0), (0.0088, 0.0445), (0.0030, 0.0445), (0.0030, 0.0600), (0, 0.0600)], 96), 0.00045)
    lg.displace(lambda P: 0.0005 * fbm(P, (300, 300, 14), 4, 23) - 0.0012 * smoothstep(np.abs(fbm(P, (90, 90, 6), 2, 24)), 0.05, 0.0)); lg.wear(4, 0.9, 70, 25)
    parts.append(Part(local(lg.finish(broad=12)), Wd, 0.7, seed=12).xf(rot("y", 90), (0, 0.004, 0.1560)))
    for sx in (-1, 1):
        parts.append(Part(lathe([(0.0086, -0.0016), (0.0099, -0.0016), (0.0099, 0.0016), (0.0086, 0.0016)], 48, True), Ir, tris=96, seed=13).xf(rot("y", 90), (sx * 0.0430, 0.004, 0.1560)))
    ck = spline([(0.058, 0.004, 0.156), (0.0665, 0.004, 0.156), (0.0672, 0.004, 0.1555), (0.0680, -0.006, 0.1420), (0.0684, -0.0075, 0.1405), (0.0720, -0.0078, 0.1402), (0.0850, -0.0080, 0.1400)], 0.0008)
    parts.append(Part(sweep(ck, circle(0.0016, 16)), Ir, tris=150, seed=14))
    th = np.linspace(0, 6.5 * 2 * np.pi, 260); coil = np.stack([-0.012 + th / (2 * np.pi) * 0.0034, 0.004 + np.sin(th) * 0.0107, 0.156 + np.cos(th) * 0.0107], 1)
    parts.append(Part(rope(coil, 0.0016), Rp, tris=620, low=tube_low(coil, 0.0017, 5, step=0.0050), seed=15))
    e = coil[-1]; drop = spline([e, (e[0] + 0.001, 0.0140, 0.150), (e[0] + 0.001, 0.0147, 0.130), (e[0] + 0.0008, 0.0146, 0.1085)], 0.002)
    parts.append(Part(rope(drop, 0.0016), Rp, tris=90, low=tube_low(drop, 0.0017, 5, step=0.0080), seed=16))
    bx, by, bz = e[0] + 0.0008, 0.0146, 0.0720
    hd = np.array([(bx + 0.0128 * math.cos(a), by, bz + 0.0235 + 0.0125 * math.sin(a)) for a in np.linspace(0, np.pi, 40)])
    parts.append(Part(sweep(hd, circle(0.0010, 12)), Ir, tris=160, seed=17))
    # Coopered bucket: staves, two hoops.
    bk = SDF.of(lathe([(0, 0), (0.0105, 0), (0.0132, 0.0255), (0.0115, 0.0255), (0.0092, 0.0030), (0, 0.0030)], 140), 0.0004)
    bk.displace(lambda P: -0.0009 * (1 - smoothstep(np.abs((np.arctan2(P[:, 1], P[:, 0]) / (2 * np.pi) * 12) % 1 - 0.5) * 0.0060, 0.0001, 0.0008)) + 0.0003 * fbm(P, (400, 400, 18), 3, 5)); bk.wear(3, 0.9, 80, 6); bk.chip(8, (0.001, 0.003), 7)
    parts.append(Part(local(bk.finish(broad=12)), Wd, 0.7, seed=18).xf(t=(bx, by, bz)))
    for z, r in ((0.0050, 0.01105), (0.0200, 0.01265)):
        parts.append(Part(lathe([(r - 0.0006, -0.0014), (r + 0.0006, -0.0014), (r + 0.0008, 0.0014), (r - 0.0004, 0.0014)], 64, True), Ir, tris=110, seed=19).xf(t=(bx, by, bz + z)))
    parts += rubble([0.018, 0.013, 0.015], [(0.062, -0.052), (0.046, -0.068), (-0.066, -0.040)], G, 90, vox=0.0006, share=0.22)
    return parts


ASSETS = {
    "stone-lantern": (stone_lantern, {"name": "Stone lantern", "category": "garden", "affectsWater": "neutral", "materialNote": "Cast resin with a granite finish. Does not change the water."}),
    "stone-pagoda": (stone_pagoda, {"name": "Stone pagoda", "category": "garden", "affectsWater": "neutral", "materialNote": "Cast resin with a granite finish. Does not change the water."}),
    "moss-bridge": (moss_bridge, {"name": "Mossy stone bridge", "category": "garden", "affectsWater": "neutral", "opts": {"clear": [(0, 0, 0.015, 0.045)]},
                                  "materialNote": "Cast resin with a stone finish and painted moss. Does not change the water. The arch is open right through."}),
    "moai-head": (moai_head, {"name": "Moai head", "category": "figures", "affectsWater": "neutral", "materialNote": "Cast resin with a weathered stone finish. Does not change the water."}),
    "stone-well": (stone_well, {"name": "Old stone well", "category": "garden", "affectsWater": "neutral", "opts": {"clear": [(0, 0, 0.05, 0.024)]},
                                "materialNote": "Cast resin with a stone, wood and iron finish. Does not change the water."}),
}
