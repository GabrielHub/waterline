"""Coconut hide and netted glass floats."""
import math
import numpy as np
from geo import *
from geo import _h
from common import *
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pipeline import decimate, settle


def coconut():
    n = N("coconut"); s_ = n.attr("sel"); fib = n.noise(1, 5, 0.65, 0.15, stretch=(1100, 1100, 30), seed=1); mid = n.noise(80, 5, 0.6, seed=2); big = n.noise(24, 3, 0.5, seed=3)
    p = n.plate("coconut-shell", 8.0); h = n.plate("coconut-shell", 8.0, "h"); p = n.hsv(p, 0.522, 0.86, 1.12); c = n.mix(p, n.scale(p, 0.55), n.ss(fib, 0.52, 0.32)); c = n.mix(c, n.mix(c, srgb("#caa779"), 0.35), n.mul(n.ss(mid, 0.55, 0.75), 0.7)); inside = n.mix(srgb("#8d6a48"), srgb("#5b4029"), n.ss(mid, 0.3, 0.7))
    c = n.mix(c, inside, s_); cut = n.attr("brk"); c = n.mix(c, n.mix(srgb("#7a5535"), srgb("#c29a6a"), n.ss(n.noise(900, 3), 0.4, 0.7)), n.mul(cut, 0.8)); c = n.mix(c, n.hsv(c, 0.5, 0.9, 1.3), n.mul(n.attr("edge"), 0.5))
    ht = n.add(n.mul(n.sub(h, 0.5), 0.0006), n.add(n.mul(n.sub(fib, 0.5), 0.0006), n.mul(n.sub(mid, 0.5), 0.0006))); c, r, ht, _ = overlays(n, c, n.add(0.62, n.mul(n.sub(mid, 0.5), 0.3)), ht, 0.42, 0.5, 0.8, seed=4); Sh = n.finish(c, r, 0.0, ht)
    Fb = rope_mat("coir", "#b48a58", 0.12, 5, 0.25); A, B, H = 0.060, 0.054, 0.074; th = 0.0046

    def shell(P_or, d=0.0):
        X, Y, Z = P_or; r = np.sqrt((X / (A - d)) ** 2 + (Y / (B - d)) ** 2 + (np.maximum(Z + 0.012, 0) / (H + 0.012 - d)) ** 2); return (r - 1) * (B - d)
    s = SDF((-A - 0.006, -B - 0.006, -0.014), (A + 0.006, B + 0.006, H + 0.008), 0.0005); s.implicit(lambda X, Y, Z: np.maximum(np.maximum(shell((X, Y, Z)), -shell((X, Y, Z), th)), -0.012 - Z))
    polar = lambda P: (np.arctan2(P[:, 1], P[:, 0]), np.arctan2(np.hypot(P[:, 0], P[:, 1]), P[:, 2] + 0.012))

    def bark(P):
        a, t = polar(P); m = np.stack([np.cos(a) * 9, np.sin(a) * 9, t * 1.1], 1); ridge = 0.0011 * np.exp(-((((a + 0.35) * 3 / (2 * np.pi)) % 1 - 0.5) / 0.035) ** 2) * smoothstep(t, 1.7, 0.4); return 0.0011 * fbm(m, 1.0, 5, 3) - 0.0007 * smoothstep(np.abs(fbm(m, 2.2, 3, 5)), 0.06, 0.0) + ridge + 0.0013 * fbm(P, 24, 2, 7)
    s.displace(bark)
    # Doorway sawn by hand, side window, and the three germination pores on the crown.
    ax = spline(np.array([(-0.0215, -0.03), (-0.0225, -0.004), (-0.0195, 0.0130), (-0.0100, 0.0265), (0.0025, 0.0300), (0.0140, 0.0250), (0.0215, 0.0120), (0.0225, -0.004), (0.0215, -0.03)]) + [0.004, 0], 0.001); door = prism(ax, 0, 0.09).xf(rot("x", 90)).outward(); s.sub(door, 0.0006)
    ho = lathe([(0, 0), (0.0105, 0), (0.0110, 0.09), (0, 0.09)], 60).xf(rot("x", 90)).xf(rot("z", 118), (0, 0, 0.030)); s.sub(ho, 0.0006)
    for k, (a, rr) in enumerate(((95, 0.0046), (215, 0.0040), (335, 0.0040))): s.sub(ellipsoid((rr, rr, 0.0090 if k == 0 else 0.0032), 28, 16).xf(t=(0.0112 * math.cos(math.radians(a)), 0.0112 * math.sin(math.radians(a)), H - 0.0006)), 0.0012)
    s.wear(3, 0.9, 80, 8); s.chip(12, (0.0008, 0.0026), 21, maxcut=0.0010)
    m = s.finish(broad=16); a, t = polar(m.V); nv = m.normals(); rad = unit(np.stack([m.V[:, 0], m.V[:, 1], m.V[:, 2] + 0.012], 1)); f = (nv * rad).sum(1); m.at["sel"] = smoothstep(-f, -0.1, 0.5).astype(F32); cut = (np.abs(f) < 0.55) & (m.V[:, 2] < 0.060); m.at["brk"] = np.maximum(m.at["brk"], cut * 0.9).astype(F32)
    m.at["pc"] = np.stack([a * 0.055, np.linalg.norm(m.V, axis=1), t * 0.065], 1).astype(F32); m.at["pn"] = np.tile(np.array([0.05, 1, 0.05], F32), (len(m.V), 1)); parts = [Part(m, Sh, 6, seed=1)]
    # Leftover coir: beards of fine fibre along the three ridges, a few strays, and the tuft on the crown.
    rng = np.random.default_rng(6); hi, lo = [], []; ridge = [-0.35 + np.pi / 3, -0.35 + np.pi, -0.35 + 5 * np.pi / 3]
    at = lambda t, a, d: np.array([(A + d) * math.sin(t) * math.cos(a), (B + d) * math.sin(t) * math.sin(a), (H + 0.012 + d) * math.cos(t) - 0.012])
    tufts = [(ridge[i % 3] + rng.normal() * 0.05, 0.16 + 1.15 * (i // 3 + rng.random()) / 5, rng.integers(6, 11), 1.0) for i in range(15)] + [(rng.uniform(0, 6.28), rng.uniform(0.7, 1.4), 3, 0.8) for _ in range(7)] + [(k * 1.05, 0.10, 2, 0.5) for k in range(6)]
    shell_ = decimate(m, 24000); tree = BVHTree.FromPolygons(shell_.V.tolist(), shell_.T.tolist()); mid_ = np.array([0, 0, -0.012])

    def rest(p, lift):      # the fibre lies on the real, bumpy bark instead of the smooth ideal shape
        d = unit(p - mid_); hit = tree.ray_cast(Vector(mid_ + d * 0.2), Vector(-d)); return mid_ + d * ((0.2 - hit[3] if hit[0] is not None else np.linalg.norm(p - mid_)) + lift)
    for a0, t0, count, size in tufts:
        lean = rng.normal() * 0.16
        for _ in range(count):
            u = np.linspace(0, 1, 6); ln = size * rng.uniform(0.13, 0.36); up = rng.uniform(0.0004, 0.0034) if rng.random() < 0.85 else 0.0075
            t_, a_ = t0 + rng.normal() * 0.035 + ln * u, a0 + rng.normal() * 0.035 / max(math.sin(t0), 0.4) + (lean + rng.normal() * 0.09) * u ** 1.6 + rng.normal(size=6) * 0.012
            K = np.array([rest(at(t, a, 0.0), 0.0004 + up * q ** 1.7 + abs(rng.normal()) * 0.0003 * q) for t, a, q in zip(t_, a_, u)]); K[:, 2] = np.maximum(K[:, 2], -0.006)
            door_ = (np.abs(K[:, 0] - 0.004) < 0.031) & (K[:, 1] < 0) & (K[:, 2] < 0.036); side = (np.abs(np.arctan2(K[:, 1], K[:, 0]) - 0.489) < 0.30) & (np.abs(K[:, 2] - 0.030) < 0.016)
            if (door_ | side).any(): continue
            c_ = spline(K, 0.0005); k = rng.uniform(0.00019, 0.00032); hi.append(sweep(c_, circle(k, 6), np.linspace(1, 0.4, len(c_)))); q = resample(c_, len(c_) * 0.0005 / 8); lo.append(sweep(q, circle(k * 1.15, 3), np.linspace(1, 0.45, len(q)), attr=False))
    lm = merge([Mesh(q.V, None, q.tris()) for q in lo]); parts.append(Part(merge(hi), Fb, tris=len(lm.T), low=lm, seed=2, solid=False))
    for p in parts: p.xf(rot("z", 12))
    return parts


def glass(name, deep, glow, seed):
    """Opaque stand-in for thick hand-blown glass: light entering the crown is baked as a glow in the lower half, with seeds and swirls."""
    n = N(name); sw = n.noise(1, 3, 0.5, 1.2, stretch=(34, 34, 70), seed=seed); mid = n.noise(70, 4, 0.6, seed=seed + 1); b = n.cells(230, vec=n.scale(n.pc, (1, 1, 0.55))); b2 = n.cells(620); u = n.attr("sel")      # sel: local height on the ball, 0 bottom to 1 top
    c = n.mix(srgb(glow), srgb(deep), n.ss(n.add(u, n.mul(n.sub(sw, 0.5), 0.35)), 0.10, 0.80)); c = n.mix(c, n.scale(srgb(deep), 0.55), n.mul(n.ss(u, 0.75, 1.0), 0.5)); c = n.mix(c, n.mix(c, srgb(glow), 0.6), n.mul(n.ss(sw, 0.54, 0.62), 0.45))
    bub = n.sat(n.add(n.ss(b, 0.10, 0.05), n.ss(b2, 0.08, 0.04))); c = n.mix(c, n.mix(c, srgb("#dff2ea"), 0.6), n.mul(bub, 0.55)); r = n.add(0.07, n.mul(n.ss(mid, 0.48, 0.75), 0.22)); c = n.mix(c, n.mix(c, srgb("#c9cdbd"), 0.5), n.mul(n.ss(mid, 0.55, 0.78), 0.35))
    c, r, h, _ = overlays(n, c, r, n.mul(n.sub(sw, 0.5), 0.0006), 0.36, 0.42, 0.7, seed=seed, aod=0.006); return n.finish(c, r, 0.0, h)


def floats():
    Rp = rope_mat("rope", "#a08a62", 0.5, 3); balls = [(0.0440, "#0e4a48", "#7fc7ae", (-0.030, 0.006), (14, -9, 20)), (0.0310, "#33501c", "#b5c46a", (0.0455, -0.012), (-22, 26, 70)), (0.0245, "#5b2f0c", "#d99a45", (0.0060, -0.0560), (40, 12, 10))]; parts = []
    for i, (R, dk, gl, (x, y), eu) in enumerate(balls):
        g = glass(f"glass{i}", dk, gl, 5 + i * 9); s = SDF.of(ellipsoid((R, R * 0.985, R * 0.955), 200, 110), 0.0005, pad=0.004); s.displace(lambda P: 0.0007 * fbm(P, 20, 2, i)); M = euler(*eu); axis = np.array([0, 0, 1.0])
        s.add(lathe([(0, R * 0.93), (0.0070, R * 0.93), (0.0076, R * 0.955 + 0.0010), (0.0058, R * 0.955 + 0.0024), (0, R * 0.955 + 0.0018)], 60), 0.0020); m = local(s.finish(broad=8)); z0 = R * 0.955 - 0.0035; m.xf(M); m.at["sel"] = ((m.V[:, 2] / R + 1) / 2).astype(F32); parts.append(Part(m, g, 1.5 * (R / 0.044), seed=i).xf(t=(x, y, z0)))
        # Net: two families of loxodromes knotted where they cross, gathered into rings at the poles.
        n_ = (9, 8, 7)[i]; rr = (0.00150, 0.00130, 0.00115)[i]; hi, lo, kn = [], [], []; tt = np.linspace(0.20, np.pi - 0.20, 70); tw = 2 * np.pi / n_ * 2.0

        def pt(t, a, d): return np.stack([(R + d) * np.sin(t) * np.cos(a), (R * 0.985 + d) * np.sin(t) * np.sin(a), (R * 0.955 + d) * np.cos(t)], -1)
        for k in range(n_):
            for sg in (-1, 1):
                a = 2 * np.pi * k / n_ + sg * tw * (tt - tt[0]) / (tt[-1] - tt[0]); zig = 0.0; c_ = pt(tt, a, rr * 0.85 + rr * 0.35 * sg * np.cos((tt - tt[0]) / (tt[-1] - tt[0]) * np.pi * 4)); c_ = c_ + (fbm(c_ + k * 3 + sg, 60, 2, 8) * 0.0009)[:, None] * np.stack([-np.sin(a), np.cos(a), 0 * a], 1); hi.append(rope(c_, rr, per=8)); q = resample(c_, R * 0.24); lo.append(sweep(q, circle(rr * 1.12, 4), attr=False))
            for j in range(1, 4):
                t = tt[0] + (tt[-1] - tt[0]) * j / 4; a = 2 * np.pi * k / n_ + tw * j / 4; p = pt(np.array(t), np.array(a), rr * 1.0); d = unit(p); u = unit(np.cross(d, [0.1, 0.2, 1])); B_ = np.stack([u, np.cross(d, u), d], 1); q = np.linspace(0, 2 * np.pi, 40); knot = np.stack([np.cos(q) * rr * 1.25, np.sin(2 * q) * rr * 0.9, np.sin(q) * rr * 0.5], 1); hi.append(rope(knot @ B_.T + p, rr * 0.8, closed=True, per=8)); lo.append(ellipsoid((rr * 2.0, rr * 1.8, rr * 1.3), 6, 4).xf(B_, p))
        for t in (0.20, np.pi - 0.20):
            q = np.linspace(0, 2 * np.pi, 60); c_ = pt(np.full(60, t), q, rr * 1.4); hi.append(rope(c_, rr * 1.25, closed=True)); lo.append(tube_low(c_, rr * 1.35, 5, True, R * 0.09))
        e = pt(np.array(0.20), np.array(1.0 + i), rr); tail = spline([e, e * 1.10 + [0, 0, 0.004], e * [1.9, 1.9, 1.0] + [0.006, -0.004, 0.0], np.array([e[0] * 3.2 + 0.010, e[1] * 3.0 - 0.012, R * 0.62])], 0.002) if i == 0 else None
        if tail is not None: hi.append(rope(tail, rr)); lo.append(tube_low(tail, rr * 1.1, 4, step=0.008))
        lm = merge([Mesh(q.V, None, q.tris()) for q in lo]); parts.append(Part(merge(hi), Rp, tris=len(lm.T), low=lm, seed=20 + i, solid=False).xf(M, (x, y, z0)))
    # Mooring line loosely coiled round the group.
    P = spline([(-0.078, -0.020, 0.0022), (-0.060, -0.052, 0.0022), (-0.026, -0.068, 0.0022), (0.0, -0.090, 0.0022), (0.034, -0.072, 0.0022), (0.062, -0.052, 0.0022), (0.090, -0.030, 0.0022), (0.082, 0.006, 0.0022), (0.050, 0.030, 0.0022)], 0.002); parts.append(Part(rope(P, 0.0023), Rp, tris=440, low=tube_low(P, 0.0025, 5, step=0.0072), seed=30))
    for p in parts: p.xf(t=(-0.004, 0.020, 0.0))
    return parts


ASSETS = {
    "coconut-hide": (coconut, {"name": "Coconut shell hide", "category": "shelter", "affectsWater": "lowers", "opts": {"tris": 13400, "clear": [(0.004, -0.03, 0.010, 0.020), (0, 0, 0.018, 0.028)]}, "materialNote": "Boiled coconut shell. Releases a little tannin at first and softens over a year or two. Plecos and shrimp rasp the coir."}),
    "glass-floats": (floats, {"name": "Antique glass net floats", "category": "nautical", "affectsWater": "neutral", "opts": {"tris": 13800}, "materialNote": "Hand-blown soda glass, water-filled so it sinks, in untreated sisal netting. Glass is inert; plant-fibre rope rots slowly and should be replaced yearly."}),
}
