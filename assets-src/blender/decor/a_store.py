"""What every pet shop sells: a cave of layered rock, a hollow log, a castle, a skull and a barrel, all cast in painted resin."""
import math
import numpy as np
import openvdb as vdb
from geo import *
from geo import _h
from common import *
from mathutils.kdtree import KDTree


def inside_of(m, mask):
    """Hand the painter a mask of the inner walls: the paint is thin and dark in there."""
    m.at["sel"] = mask.astype(F32); return m


def calm(m, iters):
    """Light mesh source without the fine relief, which goes into the normal map: collapsing it directly leaves torn edges."""
    return Mesh(m.smooth(iters=iters), m.Q.copy(), m.T.copy())


# ------------------------------------------------------------------ cave of layered rock
def beds(lo, hi, thin, thick, amp, seed, ramp=0.22):
    """Strata as functions of height: how far each bed stands out, and a tone for it. Hard beds make ledges, soft ones hollows."""
    rng = np.random.default_rng(seed); z, v, c, q = [], [], [], lo
    while q < hi:
        t = rng.uniform(thin, thick); a, k = rng.uniform(-1, 1) * amp, rng.random()
        z += [q + ramp * t * 0.5, q + t * (1 - ramp)]; v += [a + 0.15 * amp, a - 0.15 * amp]; c += [k, k]; q += t
    return lambda x: np.interp(x, z, v).astype(F32), lambda x: np.interp(x, z, c).astype(F32)


def outline(rx, ry, n, jag, rng):
    """Split, angular outline of a bed: angles and radii of its corners."""
    a = (np.arange(n) + rng.uniform(-0.36, 0.36, n)) * 2 * np.pi / n; r = (np.abs(np.cos(a) / rx) ** 2.6 + np.abs(np.sin(a) / ry) ** 2.6) ** (-1 / 2.6)
    return a, r * (1 + rng.uniform(-jag, jag, n))


def ledge(z0, z1, a, r, c, rng, dip=(2.2, 2.8)):
    """One bed of rock with worn upper and lower edges, lying at the slope of all the others."""
    t = z1 - z0; k = rng.uniform(0.970, 1.0, 2); ring = lambda k, z: np.stack([np.cos(a) * r * k, np.sin(a) * r * k, np.full(len(a), z)], 1)
    return loft([ring(0.960, 0), ring(k[0], 0.18 * t), ring(k[1], 0.78 * t), ring(k[1] - 0.05, t)]).xf(euler(dip[0] + rng.uniform(-0.9, 0.9), dip[1] + rng.uniform(-0.8, 0.8)), (c[0], c[1], z0))


def ledge_rock():
    n = N("ledge"); inner = n.attr("sel"); tone = n.attr("rnd")
    sl, sa = n.hsv(n.plate("slate", 6.0), 0.5, 0.6, 1.75), n.hsv(n.plate("sandstone", 6.0), 0.505, 0.55, 0.42); h1, h2 = n.plate("slate", 6.0, "h"), n.plate("sandstone", 6.0, "h")
    big = n.noise(22, 5, 0.6, 0.5, seed=3); mid = n.noise(110, 5, 0.62, seed=4); fine = n.noise(1300, 3, 0.7, seed=5)
    f = n.ss(n.add(n.mul(tone, 0.62), n.mul(big, 0.75)), 0.52, 0.86); c = n.mix(n.mix(sl, srgb("#a89a7c"), 0.9, "MULTIPLY"), sa, f)
    c = n.hsv(c, 0.5, 0.95, n.lin(tone, 0, 1, 0.58, 1.20))
    c = n.mix(c, n.mix(c, srgb("#a5713f"), 1.0, "MULTIPLY"), n.ss(n.add(n.mul(big, 0.6), n.mul(mid, 0.5)), 0.56, 0.72, 0, 0.7))      # rust that bled out of the beds
    c = n.mix(c, n.hsv(n.mix(c, srgb("#c9c0a8"), 0.35), 0.5, 0.85, 1.12), n.mul(n.sat(n.add(n.attr("edge"), n.mul(n.attr("edge2"), 0.5))), n.ss(mid, 0.3, 0.6, 0.25, 0.8)))
    c = n.mix(c, n.scale(c, 0.30), n.ss(inner, 0.2, 0.9))
    ht = n.add(n.mul(n.sub(n.mixf(h1, h2, f), 0.5), 0.0010), n.add(n.mul(n.sub(fine, 0.5), 0.00025), n.mul(n.sub(mid, 0.5), 0.0009)))
    c, r, ht, _ = overlays(n, c, n.add(0.80, n.mul(n.sub(mid, 0.5), 0.2)), ht, 0.40, 0.42, 0.95, seed=6)
    return n.finish(c, r, 0.0, ht)


def rock_cave():
    M = ledge_rock()
    rng = np.random.default_rng(23); a, r = outline(0.0955, 0.0670, 13, 0.075, rng); slabs = []
    # The lower beds were one block once, so they share their corners; the crown sits off centre and keeps to the back wall.
    for z0, z1, k in ((-0.016, 0.014, 1.000), (0.010, 0.020, 0.950), (0.017, 0.042, 0.985), (0.039, 0.047, 0.945), (0.044, 0.066, 0.965), (0.061, 0.081, 1.015)):
        slabs.append(ledge(z0, z1, a, r * k * (1 + rng.uniform(-0.022, 0.022, 13)), (rng.uniform(-1, 1) * 0.0012, 0), rng))
    for z0, z1, k, kx, x, y in ((0.076, 0.102, .70, .96, -.025, .014), (0.075, 0.092, .62, .74, .040, .016), (0.098, 0.1085, .64, 1.0, -.030, .014)):
        slabs.append(ledge(z0, z1, np.arctan2(np.sin(a), np.cos(a) * kx), r * k * (1 + rng.uniform(-0.09, 0.09, 13)), (x, y), rng))
    slabs.append(ledge(0.1035, 0.1205, *outline(0.0350, 0.0300, 6, 0.16, rng), (-0.042, 0.018), rng, dip=(3.5, 4.5)))
    s = SDF.of(slabs, 0.0006, band=9, pad=0.004)
    # Joints that run through several beds, and blocks that fell out between them.
    for deg, z, h, d, w in ((-118, 0.030, 0.050, 0.0070, 0.018), (-36, 0.052, 0.034, 0.0085, 0.022), (14, 0.016, 0.046, 0.0080, 0.024), (66, 0.050, 0.044, 0.0090, 0.026), (118, 0.022, 0.050, 0.0080, 0.022), (160, 0.066, 0.030, 0.0080, 0.020), (-82, 0.078, 0.014, 0.0070, 0.026), (-150, 0.098, 0.022, 0.0090, 0.022), (-60, 0.098, 0.024, 0.0080, 0.020)):
        c, v = (np.array([-0.026, 0.014]), 0.66) if z > 0.085 else (np.zeros(2), 1.0); an = math.radians(deg); q = np.interp(an % (2 * np.pi), np.r_[a % (2 * np.pi)][np.argsort(a % (2 * np.pi))], r[np.argsort(a % (2 * np.pi))], period=2 * np.pi) * v
        s.sub(box(0.030, w, h).xf(euler(rng.uniform(-6, 6), rng.uniform(-5, 5), deg + rng.uniform(-14, 14)), (c[0] + math.cos(an) * (q + 0.015 - d), c[1] + math.sin(an) * (q + 0.015 - d), z)), 0.0015)
    s.fuse()
    for q, d, a_, k in (((0.070, -0.036, 0.086), (0.52, -0.42, 0.74), 0.0045, 1), ((-0.092, 0.020, 0.092), (-0.82, 0.1, 0.56), 0.0040, 2), ((0.004, -0.030, 0.108), (0.35, -0.66, 0.66), 0.0040, 3), ((0.016, 0.020, 0.108), (0.80, 0.05, 0.60), 0.0040, 6), ((-0.085, -0.052, 0.030), (-0.66, -0.74, 0.05), 0.0045, 4), ((0.087, 0.048, 0.040), (0.70, 0.70, 0.1), 0.0045, 5)):
        s.cut(q, d, a_, 42, k, facet=0.6)
    # The chamber, then a doorway that steps with the beds under one long lintel, and a way out at the side.
    hall = ellipsoid((0.0630, 0.0480, 0.0585), 90, 50); hall.deform(lambda V: np.c_[V[:, :2] * (1 + 0.07 * fbm(V, 30, 2, 9))[:, None], np.maximum(V[:, 2], -0.0035)] + [0.0, 0.002, 0]); s.sub(hall, 0.002)
    for z0, z1, w in ((-0.0035, 0.0205, 0.0730), (0.0185, 0.0285, 0.0680), (0.0265, 0.0445, 0.0690), (0.0425, 0.0525, 0.0560), (0.0505, 0.0640, 0.0430)):
        s.sub(box(w, 0.080, z1 - z0).xf(euler(0, rng.uniform(-2, 2), rng.uniform(-5, 5)), (0.010 + rng.uniform(-1, 1) * 0.0025, -0.050, (z0 + z1) / 2)), 0.003)
    for z0, z1, w in ((-0.0035, 0.0200, 0.0440), (0.0180, 0.0290, 0.0410), (0.0270, 0.0420, 0.0330)):
        s.sub(box(0.080, w, z1 - z0).xf(euler(0, 0, -24 + rng.uniform(-5, 5)), (-0.078, 0.018 + rng.uniform(-1, 1) * 0.002, (z0 + z1) / 2)), 0.003)
    dip = lambda P: P[:, 2] + 0.049 * P[:, 0] - 0.038 * P[:, 1] + 0.0022 * fbm(P, 24, 3, 7)
    b1, t1 = beds(-0.04, 0.16, 0.0045, 0.0120, 0.0019, 31); b2, t2 = beds(-0.04, 0.16, 0.0011, 0.0030, 0.00062, 32, 0.3)

    def split(P):
        z = dip(P); u = np.arctan2(P[:, 1], P[:, 0]) * 1.5 + 9 * t1(z) + 0.5 * fbm(P, 30, 2, 18); k = np.floor(u); f = u - k; d = np.minimum(f, 1 - f) * 0.030
        block = (_h((k + 40 * np.round(t1(z) * 50)).astype(int), 3) - 0.5) * 0.0016
        return b1(z) * (0.7 + 0.8 * fbm(P, 34, 2, 11)) + b2(z) * smoothstep(fbm(P, 50, 2, 12), -0.35, 0.25) + block - 0.0019 * (1 - smoothstep(d, 0.0002, 0.0012)) * smoothstep(fbm(P, 30, 2, 17), 0.0, 0.3) + 0.0012 * fbm(P, 70, 4, 13)
    s.despike(6); s.grow(lambda P, up: split(P) * (1 - 0.8 * np.abs(up)) + 0.0006 * fbm(P, 60, 4, 19)); s.despike(1);      # beds only show on what stands upright
    s.wear(4, 0.85, 60, 14); s.chip(150, (0.0018, 0.0085), 15, power=2.0); s.displace(lambda P: 0.00045 * fbm(P, 260, 3, 16))
    s.cut((0, 0, -0.0110), (0, 0, -1), mark=None, facet=0)
    m = s.finish(); z = dip(m.V); m.at["rnd"] = np.clip(0.6 * t1(z) + 0.4 * t2(z), 0, 1).astype(F32)
    q = (m.V - [0.0, 0.002, 0]) / [0.069, 0.055, 0.066]; inside_of(m, smoothstep(np.linalg.norm(q, axis=1), 1.08, 0.94))
    return [Part(m, M, 10, seed=1, low=calm(m, 5))]


# ------------------------------------------------------------------ hollow log
def bark_mat():
    """Bark from its own relief: pale weathered ridges, dark furrows; bare wood and the hollow where `rnd` says so; moss on `sel`."""
    n = N("bark"); bare = n.attr("rnd"); edge, cav = n.sat(n.add(n.attr("edge"), n.attr("edge2"))), n.sat(n.add(n.attr("cav"), n.attr("cav2")))
    fib = n.noise(1, 5, 0.65, 0.3, stretch=(700, 700, 60), seed=1); mid = n.noise(95, 5, 0.62, seed=2); big = n.noise(26, 4, 0.55, 0.4, seed=3); fine = n.noise(1500, 3, 0.7, seed=4)
    c = n.mix(srgb("#4a3a2c"), srgb("#7a6550"), n.ss(n.add(n.mul(mid, 0.6), n.mul(fib, 0.5)), 0.38, 0.72)); c = n.mix(c, srgb("#847b6e"), n.mul(n.ss(big, 0.42, 0.66), 0.65))
    c = n.mix(c, n.mix(c, srgb("#a8633a"), 1.0, "MULTIPLY"), n.ss(n.noise(40, 4, 0.6, seed=9), 0.54, 0.70, 0, 0.7))
    c = n.mix(c, n.hsv(n.mix(c, srgb("#b3a898"), 0.5), 0.5, 0.8, 1.15), n.mul(edge, n.ss(fine, 0.3, 0.65, 0.3, 0.85))); c = n.mix(c, srgb("#1d150f"), n.mul(n.ss(cav, 0.05, 0.75), 0.88))
    old = n.hsv(n.plate("mossy-stone", 7.0), 0.5, 0.6, 0.95); c = n.mix(c, old, n.mul(n.ss(n.add(n.noise(60, 5, 0.65, seed=12), n.mul(edge, 0.12)), 0.60, 0.68), 0.7))      # crusts of lichen
    w = n.mix(srgb("#4b382a"), srgb("#8f7859"), n.ss(n.add(n.mul(fib, 0.8), n.mul(mid, 0.25)), 0.36, 0.68)); w = n.mix(w, srgb("#8a8074"), n.ss(big, 0.38, 0.62, 0, 0.75)); w = n.mix(w, n.scale(w, 0.35), n.ss(cav, 0.1, 0.8))
    w = n.mix(w, n.hsv(w, 0.5, 0.9, 1.3), n.mul(edge, 0.5)); c = n.mix(c, w, n.ss(bare, 0.05, 0.45)); c = n.mix(c, n.scale(c, 0.22), n.ss(bare, 0.55, 0.95))
    # Year rings where the end was sawn.
    r_ = n.m("SQRT", n.add(n.pow(n.m("ABSOLUTE", n.add(n.sep(n.P, 1), 0.007)), 2.0), n.pow(n.m("ABSOLUTE", n.sub(n.sep(n.P, 2), 0.040)), 2.0))); ring = n.m("SINE", n.add(n.mul(r_, 3300.0), n.add(n.mul(mid, 9.0), n.mul(big, 14.0))))
    g = n.mix(srgb("#6b5138"), srgb("#8f7654"), n.mul(n.ss(ring, -0.9, 0.9), n.ss(mid, 0.3, 0.6, 0.35, 1.0))); g = n.mix(g, srgb("#7d7264"), n.ss(big, 0.38, 0.62, 0, 0.75)); c = n.mix(c, n.mix(g, n.scale(g, 0.4), n.ss(cav, 0.1, 0.8)), n.mul(n.attr("brk"), 0.9))
    ht = n.add(n.mul(n.sub(fib, 0.5), 0.0009), n.add(n.mul(n.sub(mid, 0.5), n.mixf(0.0016, 0.0005, n.ss(bare, 0.05, 0.45))), n.mul(n.sub(fine, 0.5), 0.0003)))
    c, r, ht, _ = overlays(n, c, n.add(0.84, n.mul(n.sub(mid, 0.5), 0.2)), ht, 0.34, 0.45, 0.8, seed=5); c, r, ht = moss_layer(n, c, r, ht)
    return n.finish(c, r, 0.0, ht)


def hollow_log():
    from a_stone import moss_fn
    M = bark_mat(); L = 0.115; x_ = np.linspace(-L - 0.012, L + 0.012, 60); a_ = np.linspace(0, 2 * np.pi, 160, endpoint=False)
    cy = lambda x: 0.0065 * np.sin(x * 15 + 0.5); cz = lambda x: 0.0395 + 0.0030 * np.cos(x * 13 - 0.6)
    lump = lambda a, x: 1 + 0.050 * np.cos(2 * a + 0.3 + x * 5) + 0.038 * np.cos(3 * a + 1.9 - x * 9) + 0.022 * np.cos(5 * a + 0.4 + x * 14)
    R = lambda a, x: (0.0478 + 0.0085 * smoothstep(x, 0.045, 0.130) ** 1.5 - 0.0026 * np.exp(-((x + 0.02) / 0.05) ** 2)) * lump(a, x)

    def tube(k, d):
        out = []
        for x in x_:
            r = R(a_, x) * k - d * (1 + 0.26 * np.cos(a_ * 3 + x * 22) + 0.16 * np.cos(a_ * 7 - x * 31)); out.append(np.stack([np.full_like(a_, x), cy(x) + r * np.cos(a_), cz(x) + r * np.sin(a_)], 1))
        return loft(out)
    s = SDF.of(tube(1.0, 0.0), 0.0006, band=9, pad=0.024)
    # A limb that snapped off, a smaller one, and the collar of healed wood round the knot hole.
    limb = spline([(-0.048, 0.014, 0.055), (-0.060, 0.026, 0.082), (-0.078, 0.034, 0.106)], 0.002); s.add(sweep(limb, circle(0.0165, 40), np.linspace(1.25, 0.82, len(limb)), attr=False), 0.010)
    twig = spline([(0.066, 0.004, 0.066), (0.074, 0.002, 0.088), (0.086, 0.002, 0.101)], 0.002); s.add(sweep(twig, circle(0.0085, 32), np.linspace(1.3, 0.85, len(twig)), attr=False), 0.007)
    look = rot("x", -38); hole = np.array([0.006, cy(0.006), cz(0.006)]); out_ = np.array([0, -math.cos(math.radians(38)), math.sin(math.radians(38))])
    ho = np.linspace(0, 2 * np.pi, 120, endpoint=False); hr = 1 + 0.07 * np.cos(2 * ho + 0.7) + 0.05 * np.cos(3 * ho + 2); oval = np.stack([np.cos(ho) * 0.0305 * hr, np.sin(ho) * 0.0235 * hr], 1)
    lip = np.stack([oval[:, 0] * 1.10, np.zeros(120), oval[:, 1] * 1.14], 1); up_ = np.cross([1.0, 0, 0], out_); rim = []
    for q in lip:      # the collar follows the curve of the trunk
        lat = q[2]; d = math.sqrt(max(0.0480 ** 2 - lat ** 2, 0)); rim.append(hole + [q[0], 0, 0] + up_ * lat * -1 + out_ * (d - 0.0005))
    s.add(sweep(np.r_[rim, rim[:1]], circle(0.0058, 20), closed=True, attr=False), 0.008)
    s.sub(tube(1.0, 0.0125), 0.002)
    s.sub(prism(oval, 0.012, 0.090).xf(np.stack([[1, 0, 0], -up_, out_], 1), hole), 0.0045)
    s.cut((-0.0735, 0.032, 0.1010), (-0.45, 0.20, 0.85), 0.0035, 110, 41, facet=0.2); s.cut((0.0830, 0.002, 0.0975), (0.45, -0.1, 0.88), 0.0025, 150, 42, facet=0.2)
    s.scoop((-0.0750, 0.033, 0.1030), 0.0095, 43, 0.12)
    polar = lambda P: (np.arctan2(P[:, 2] - cz(P[:, 0]), P[:, 1] - cy(P[:, 0])), np.hypot(P[:, 2] - cz(P[:, 0]), P[:, 1] - cy(P[:, 0])))

    def outer(P):
        a, r = polar(P); return smoothstep(r - (R(a, P[:, 0]) - 0.0065), -0.0015, 0.0020)

    def healed(P):
        q = P - hole; u = np.hypot(q[:, 0] / 0.0305, (q @ -up_) / 0.0235); return smoothstep(u, 1.36, 1.14) * (q @ out_ > 0)
    skin_ = lambda P: outer(P) * (1 - healed(P)) * (1 - smoothstep(fbm(P, (13, 24, 24), 3, 51) + 0.22 * fbm(P, (60, 150, 150), 2, 52), 0.17, 0.20))

    def relief(P):
        a, r = polar(P); far = smoothstep(r - R(a, P[:, 0]), 0.004, 0.009)[:, None]      # limbs have bark of their own
        q = np.stack([P[:, 0], cy(P[:, 0]) * 0 + 0.048 * np.cos(a), 0.048 * np.sin(a)], 1) * (1 - far) + P[:, [2, 0, 1]] * far      # the same all the way down, so that no plate hangs over
        w = q + 0.0050 * np.stack([fbm(q, 38, 2, 61), fbm(q, 38, 2, 62), fbm(q, 38, 2, 63)], 1)
        net = np.minimum(np.abs(fbm(w, (15, 92, 92), 2, 64)), np.abs(fbm(w, (19, 120, 120), 2, 70)) * 1.25); f1, f2, c = worley(w, (62, 150, 150), 65)
        bark_ = 0.0036 * smoothstep(net, 0.0, 0.20) + 0.0009 * (c - 0.5) + 0.0011 * smoothstep(f2 - f1, 0.0, 0.18) + 0.0008 * fbm(q, (60, 330, 330), 4, 66) - 0.0030
        wood_ = 0.00085 * fbm(q, (11, 230, 230), 4, 67) - 0.0012 * smoothstep(np.abs(fbm(q, (8, 105, 105), 2, 68)), 0.030, 0.0) - 0.0016
        ends = smoothstep(L - 0.002 - np.abs(P[:, 0]), 0.0, 0.016)      # bark wears away first at the ends
        k = skin_(P); return k * (bark_ * (0.25 + 0.75 * ends) - 0.0012 * (1 - ends)) * (1 - 0.5 * far[:, 0]) + (1 - k) * (wood_ * np.where(outer(P) > 0.5, 1, 1.2)) + 0.0010 * fbm(P, 40, 3, 69)
    s.displace(relief)
    # One end was sawn long ago, the other one broke.
    s.cut((-L, 0, 0.040), (-1, 0.05, 0.10), 0.0011, 160, 44, facet=0.1); s.cut((L - 0.004, 0, 0.040), (1, 0.16, -0.10), 0.0085, 62, 45, facet=0.25)
    for i, (a, ln) in enumerate(((40, 0.055), (118, 0.030), (205, 0.038), (292, 0.030))):      # drying cracks that run in from the ends
        side = 1 if i % 2 == 0 else -1; t = np.linspace(0, 1, 30); xs = side * (L + 0.004 - t * ln); an = math.radians(a) + 0.10 * np.sin(t * 5 + i) ; rr = R(an, xs) + 0.001
        s.sub(sweep(np.stack([xs, cy(xs) + rr * np.cos(an), cz(xs) + rr * np.sin(an)], 1), circle(0.0012, 12, 0.0050), np.linspace(1.0, 0.40, 30), up=(0, math.cos(math.radians(a) + np.pi / 2), math.sin(math.radians(a) + np.pi / 2)), attr=False), 0.0008)
    s.cut((0, 0, -0.0095), (0, 0, -1), mark=None, facet=0)
    s.despike(1); s.wear(3, 0.8, 70, 46); s.chip(40, (0.0015, 0.0050), 47)
    s.grow(lambda P, up: moss_fn(0.30, 0.0022, 48, side=0.10)(P, up) * outer(P))
    m = s.finish(pc=lambda V: np.stack([V[:, 1], V[:, 2], V[:, 0]], 1), broad=24); m.at["pn"] = m.normals()[:, [1, 2, 0]]
    k, o = skin_(m.V), outer(m.V); m.at["rnd"] = np.maximum((1 - k) * 0.48, (1 - o) * smoothstep(np.abs(m.V[:, 0]), L + 0.004, L - 0.030) * 0.9 + (1 - o) * 0.10).astype(F32)
    return [Part(m, M, 10, seed=3, low=calm(m, 16))]


# ------------------------------------------------------------------ castle
def castle_stone():
    """Cast masonry, painted: every block its own grey, a dark wash in the joints, lighter brushed edges. `brk` marks the rooms inside."""
    n = N("castle"); tone = n.attr("rnd"); cav = n.sat(n.add(n.attr("cav"), n.mul(n.attr("cav2"), 0.5))); edge = n.sat(n.add(n.attr("edge"), n.mul(n.attr("edge2"), 0.4)))
    big = n.noise(24, 4, 0.55, 0.4, seed=3); mid = n.noise(130, 5, 0.62, seed=4); fine = n.noise(1500, 3, 0.7, seed=5); streak = n.noise(1, 4, 0.6, 0.4, stretch=(230, 230, 20), seed=6)
    st = n.hsv(n.plate("river-stone", 9.0), 0.5, 0.5, 1.25); c = n.mix(st, n.mix(srgb("#79715f"), srgb("#938a75"), mid), 0.62)
    c = n.mix(c, n.mix(srgb("#8a7350"), srgb("#756b5e"), n.ss(big, 0.4, 0.6)), n.ss(tone, 0.52, 0.9, 0, 0.6)); c = n.hsv(c, 0.5, 0.95, n.lin(tone, 0, 1, 1.16, 0.74))
    c = n.mix(c, n.mix(c, srgb("#6f6450"), 1.0, "MULTIPLY"), n.mul(n.ss(streak, 0.48, 0.68), 0.55))      # rain and water marks that run down
    c = n.mix(c, srgb("#c4bba5"), n.mul(edge, n.ss(mid, 0.35, 0.65, 0.15, 0.62))); c = n.mix(c, srgb("#2b271f"), n.mul(n.ss(cav, 0.06, 0.62), 0.85))
    foot = n.ss(n.add(n.sep(n.P, 2), n.mul(n.sub(big, 0.5), 0.016)), 0.019, 0.011); rock = n.mix(n.hsv(n.plate("slate", 7.0), 0.5, 0.6, 1.5), srgb("#86745a"), 0.55); c = n.mix(c, n.mix(rock, n.scale(rock, 0.35), n.ss(cav, 0.1, 0.7)), n.mul(foot, 0.8))
    c = n.mix(c, n.scale(c, 0.22), n.ss(n.attr("brk"), 0.2, 0.8))
    ht = n.add(n.mul(n.sub(fine, 0.5), 0.00025), n.add(n.mul(n.sub(mid, 0.5), 0.0007), n.mul(n.sub(n.plate("river-stone", 9.0, "h"), 0.5), 0.0003)))
    c, r, ht, _ = overlays(n, c, n.add(0.80, n.mul(n.sub(mid, 0.5), 0.2)), ht, 0.42, 0.40, 0.85, seed=7); c, r, ht = moss_layer(n, c, r, ht)
    return n.finish(c, r, 0.0, ht)


def roof_tiles():
    n = N("tiles"); tone = n.attr("rnd"); mid = n.noise(140, 5, 0.62, seed=4); big = n.noise(30, 4, 0.55, seed=3); cav = n.sat(n.add(n.attr("cav"), n.mul(n.attr("cav2"), 0.4))); edge = n.attr("edge")
    c = n.mix(srgb("#552a1d"), srgb("#7d432b"), n.ss(mid, 0.35, 0.65)); c = n.mix(c, srgb("#5a4a42"), n.ss(tone, 0.55, 0.95, 0, 0.75)); c = n.hsv(c, 0.5, 0.9, n.lin(tone, 0, 1, 1.15, 0.75))
    c = n.mix(c, srgb("#b58a6c"), n.mul(edge, n.ss(mid, 0.4, 0.65, 0.1, 0.6))); c = n.mix(c, srgb("#221813"), n.mul(n.ss(cav, 0.06, 0.6), 0.85)); c = n.mix(c, srgb("#8b857a"), n.ss(big, 0.56, 0.70, 0, 0.5))
    ht = n.add(n.mul(n.sub(mid, 0.5), 0.0006), n.mul(n.sub(n.noise(1500, 3, 0.7), 0.5), 0.0002)); c, r, ht, _ = overlays(n, c, n.add(0.72, n.mul(n.sub(mid, 0.5), 0.25)), ht, 0.45, 0.45, 0.8, seed=9); return n.finish(c, r, 0.0, ht)


def arch_way(w, h, y0, y1, floor=-0.02):
    """Solid for cutting a round-headed opening through a wall that faces the front."""
    a = np.linspace(0, np.pi, 28); r = w / 2; p = np.r_[[(r, floor)], np.stack([np.cos(a) * r, h - r + np.sin(a) * r], 1), [(-r, floor)]]
    q = prism(p, y0, y1); return Mesh(q.V[:, [0, 2, 1]], q.Q, q.T).outward()


def merlons(s, c, r, z, h, n, gap, phase=0.0):
    """Cut the gaps of a round battlement."""
    for k in range(n):
        a = 360 * (k + phase) / n; s.sub(box(0.016, gap, h).xf(rot("z", a), (c[0] + r * math.cos(math.radians(a)), c[1] + r * math.sin(math.radians(a)), z + h / 2)))


def resin_castle():
    from a_stone import moss_fn
    M, T = castle_stone(), roof_tiles(); A, ra, za = np.array([-0.0465, -0.0120]), 0.0235, 0.1420; B, rb, zb = np.array([0.0470, -0.0100]), 0.0205, 0.1130; gx = 0.0010
    tower = lambda r, z, f: lathe([(0, -0.012), (r * 1.13, -0.012), (r * 1.10, 0.014), (r * 1.01, 0.030), (r, z * 0.6), (r * 0.985, z - 0.021), (r * 0.985 + f * 0.25, z - 0.0195), (r + f * 0.9, z - 0.0125), (r + f, z - 0.0115), (r + f, z), (0, z)], 200)
    mound = ellipsoid((0.0740, 0.0590, 0.0300), 120, 60); mound.deform(lambda V: V * (1 + 0.16 * fbm(V, 26, 4, 3))[:, None] + [0, 0.002, -0.0125])
    s = SDF.of([tower(ra, za, 0.0034).xf(t=(*A, 0)), tower(rb, zb, 0.0036).xf(t=(*B, 0)), box(0.090, 0.030, 0.095).xf(t=(0.0, -0.0130, 0.0355)), box(0.080, 0.046, 0.1305).xf(t=(0.002, 0.0210, 0.05325))], 0.00055, band=8, pad=0.006); s.add(mound, 0.003)
    # String courses and the parapets of the wall and the keep.
    s.add(box(0.084, 0.0335, 0.0026).xf(t=(0, -0.0130, 0.0655)), 0.0008); s.add(box(0.0835, 0.0495, 0.0030).xf(t=(0.002, 0.0210, 0.1035)), 0.0008)
    s.sub(box(0.0520, 0.0200, 0.02).xf(t=(0.0015, -0.0125, 0.0825))); s.sub(box(0.0690, 0.0350, 0.02).xf(t=(0.002, 0.0210, 0.1185)))
    for k in range(4): s.sub(box(0.0048, 0.020, 0.02).xf(t=(-0.0165 + k * 0.0118, -0.0280, 0.0850)))
    for k in range(5): s.sub(box(0.0050, 0.080, 0.02).xf(t=(-0.0260 + k * 0.0140, 0.0210, 0.1222)))
    for k in (1, 2): s.sub(box(0.110, 0.0050, 0.02).xf(t=(0.002, 0.0090 + k * 0.0130, 0.1222)))
    s.sub(lathe([(0, zb - 0.0075), (rb - 0.0012, zb - 0.0075), (rb - 0.0012, zb + 0.02), (0, zb + 0.02)], 90).xf(t=(*B, 0))); merlons(s, B, rb + 0.002, zb - 0.0046, 0.02, 8, 0.0052, 0.35)
    for c, r, z, n_ in ((A, ra, za, 16), (B, rb, zb, 14)):      # corbels under the overhang
        for k in range(n_):
            a = 360 * k / n_; s.add(box(0.0060, 0.0030, 0.0050).xf(rot("z", a), (c[0] + (r + 0.0006) * math.cos(math.radians(a)), c[1] + (r + 0.0006) * math.sin(math.radians(a)), z - 0.0165)), 0.0006)
    # The gate with its ring of wedge stones, and the hall behind.
    t = np.linspace(0, np.pi, 40); g = 0.0236; ring = np.r_[[(gx + g, -0.0285, 0.010)], np.stack([gx + np.cos(t) * g, np.full(40, -0.0285), 0.0300 + np.sin(t) * g], 1), [(gx - g, -0.0285, 0.010)]]
    s.add(sweep(ring, round_rect(0.0080, 0.0062, 0.0010, 4), up=(0, 1, 0), attr=False), 0.0005)
    s.sub(arch_way(0.0400, 0.0505, -0.090, -0.010, -0.0035).xf(t=(gx, 0, 0)), 0.0008); s.sub(arch_way(0.0360, 0.0440, 0.020, 0.090, -0.0035).xf(t=(0.004, 0, 0)), 0.0008)
    s.sub(box(0.0660, 0.0345, 0.0900).xf(t=(0.002, 0.0207, 0.0415)), 0.003)      # the floor lies just under the sand
    for c, r, z in ((A, ra, za), (B, rb, zb)): s.sub(lathe([(0, -0.0035), (r - 0.0070, -0.0035), (r - 0.0070, z - 0.018), (0, z - 0.015)], 70).xf(t=(*c, 0)), 0.002)
    s.sub(box(0.0500, 0.0330, 0.0620).xf(t=(0.002, -0.0050, 0.0275)), 0.002)

    def window(c, r, deg, z, w, h, sill=True):      # round-headed, with a raised frame
        a = math.radians(deg); M_ = rot("z", deg + 90); p = (c[0] + r * math.cos(a), c[1] + r * math.sin(a), z)
        if sill:
            k = w / 2 + 0.0012; fr = np.r_[[(k, 0, 0)], np.stack([np.cos(t) * k, 0 * t, h - w / 2 + np.sin(t) * k], 1), [(-k, 0, 0)]]; s.add(sweep(fr, round_rect(0.0024, 0.0036, 0.0006, 3), up=(0, 1, 0), closed=False, attr=False).xf(M_, p), 0.0004); s.add(box(w + 0.0070, 0.0050, 0.0022).xf(t=(0, 0, -0.0008)).xf(M_, p), 0.0004)
        cut = arch_way(w, h, -0.012, 0.012); cut.V[:, 2] = np.maximum(cut.V[:, 2], 0); s.sub(cut.xf(M_, p))
    for deg, z in ((-78, 0.0960), (-165, 0.0700), (100, 0.1020)): window(A, ra - 0.0004, deg, z, 0.0098, 0.0190)
    for deg, z in ((-82, 0.0720), (10, 0.0560), (80, 0.0760)): window(B, rb - 0.0004, deg, z, 0.0086, 0.0160)
    for deg, z, c, r in ((-88, 0.0480, A, ra), (-20, 0.1030, A, ra), (-84, 0.0330, B, rb)):      # arrow slits
        a = math.radians(deg); p = (c[0] + r * math.cos(a), c[1] + r * math.sin(a), z); s.sub(box(0.014, 0.0022, 0.0150).xf(rot("z", deg), p)); s.sub(box(0.014, 0.0078, 0.0022).xf(rot("z", deg), (p[0], p[1], z + 0.0020)))
    for x in (-0.0100, 0.0120): window((x, 0.050), 0.0520, -90, 0.0790, 0.0084, 0.0150)
    for x in (-0.0160, 0.0220): window((x, -0.008), 0.0520, 90, 0.0620, 0.0084, 0.0160)

    def where(P):      # course, block and distance to the joint; round the towers the blocks follow the curve
        P = P + 0.0005 * np.stack([fbm(P, 110, 2, 5), fbm(P, 110, 2, 6), fbm(P, 110, 2, 7)], 1); da, db = np.hypot(P[:, 0] - A[0], P[:, 1] - A[1]), np.hypot(P[:, 0] - B[0], P[:, 1] - B[1])
        u = np.where(da < ra + 0.0045, np.arctan2(P[:, 1] - A[1], P[:, 0] - A[0]) * ra, np.where(db < rb + 0.0045, np.arctan2(P[:, 1] - B[1], P[:, 0] - B[0]) * rb, P[:, 0] + P[:, 1]))
        t_ = (P[:, 2] + 0.0120) / 0.0067; row = np.floor(t_); rz = np.minimum(t_ - row, 1 - t_ + row) * 0.0067; bl = 0.0125; q = u / bl + _h(row, 3) * 3; w_ = q + 0.16 * np.sin(np.floor(q) * 2.7 + row * 1.3); col = np.floor(w_); ru = np.minimum(w_ - col, 1 - w_ + col) * bl
        gate = np.hypot(P[:, 0] - gx, np.maximum(P[:, 2] - 0.0300, 0)); arch_ = (np.abs(gate - g) < 0.0046) & (P[:, 1] < -0.0285) & (P[:, 2] > 0.004); v = np.where(P[:, 2] > 0.0300, np.arctan2(P[:, 2] - 0.0300, P[:, 0] - gx) / np.pi * 9, P[:, 2] / 0.0075 + 50); k = np.floor(v); rv = np.minimum(v - k, 1 - v + k) * 0.0080
        return np.where(arch_, rv, np.minimum(rz, ru)), np.where(arch_, _h(k.astype(int), 21), _h((row * 7 + col * 3).astype(int), 9))

    def blocks(P):
        d, k = where(P); up = smoothstep(P[:, 2], 0.012, 0.018); far = np.hypot(P[:, 0] - A[0], P[:, 1] - A[1]) > ra + 0.0045; d = np.where(far & ((P[:, 2] > 0.1070) | ((P[:, 2] > 0.0735) & (P[:, 1] < -0.0222) & (np.abs(P[:, 0]) < 0.0240))), 1.0, d)      # battlements are single stones
        return up * ((k - 0.5) * 0.0010 - 0.00115 * (1 - smoothstep(d, 0.00015, 0.0009))) + (1 - up) * (0.0018 * fbm(P, 60, 4, 8, ridged=True) - 0.0009)
    s.displace(blocks); s.cut((0, 0, -0.0100), (0, 0, -1), mark=None, facet=0); s.despike(1); s.wear(2, 0.9, 70, 9); s.chip(110, (0.0012, 0.0050), 10, power=2.2, mark=None); s.scoop((B[0] + 0.012, B[1] - 0.020, 0.1150), 0.0065, 12, 0.12, mark=None)
    s.displace(lambda P: 0.00040 * fbm(P, 230, 4, 13) - 0.0010 * smoothstep(np.abs(fbm(P * [1, 1, 0.4], 26, 4, 14)), 0.012, 0.0) * smoothstep(fbm(P, 16, 2, 17), 0.05, 0.25)); s.grow(lambda P, up: moss_fn(0.42, 0.0017, 15, side=0.2)(P, up) * smoothstep(P[:, 2], 0.115, 0.02))
    m = s.finish(); m.at["rnd"] = where(m.V)[1].astype(F32); V = m.V
    room = ((np.abs(V[:, 0] - 0.002) < 0.0342) & (V[:, 1] > 0.0022) & (V[:, 1] < 0.0392) & (V[:, 2] < 0.0880)) | ((np.abs(V[:, 0] - 0.002) < 0.0265) & (np.abs(V[:, 1] + 0.005) < 0.0178) & (V[:, 2] < 0.0600))
    for c, r, z in ((A, ra, za), (B, rb, zb)): room |= (np.hypot(V[:, 0] - c[0], V[:, 1] - c[1]) < r - 0.0055) & (V[:, 2] < z - 0.013)
    m.at["brk"] = m.smooth(room.astype(F32), 4); parts = [Part(m, M, 10, seed=1, low=calm(m, 7))]
    # A steep tiled roof with a swept eave, and its ball.
    K = spline([(0.0292, 0.0), (0.0262, 0.0042), (0.0205, 0.0165), (0.0118, 0.0345), (0.0028, 0.0540), (0.0012, 0.0560)], 0.0006); rf = SDF.of(lathe(np.r_[[(0, 0.0010), (0.0285, -0.0008)], K, [(0, 0.0562)]], 260), 0.00040, band=8, pad=0.003)

    def tile(P):
        r = np.hypot(P[:, 0], P[:, 1]); v = (P[:, 2] + 0.25 * (0.03 - r)) / 0.0042 + 0.10 * fbm(P, 60, 2, 3); row = np.floor(v); f = v - row; n_ = 26; u = np.arctan2(P[:, 1], P[:, 0]) / (2 * np.pi) * n_ + 0.5 * (row % 2) + 0.12 * (_h(row, 4) - 0.5); k = np.floor(u); q = np.abs(u - k - 0.5) * 2
        fade = smoothstep(r, 0.0035, 0.0090); tongue = f - 0.38 * q ** 2.4 * 1.0      # rounded tail of each tile
        return fade * (0.0012 * np.where(tongue > 0, 1 - 0.75 * tongue, 0.15) - 0.0005 * smoothstep(q, 0.86, 1.0) + (_h(((k % n_) * 7 + row * 31).astype(int), 7) - 0.5) * 0.0006) - 0.0003
    rf.displace(tile); rf.despike(1); rf.wear(2, 0.8, 80, 5); rf.chip(26, (0.0010, 0.0032), 6, mark=None); rf.displace(lambda P: 0.0003 * fbm(P, 260, 3, 7)); rm = rf.finish()
    r = np.hypot(rm.V[:, 0], rm.V[:, 1]); v = (rm.V[:, 2] + 0.25 * (0.03 - r)) / 0.0042 + 0.10 * fbm(rm.V, 60, 2, 3); row = np.floor(v); u = np.arctan2(rm.V[:, 1], rm.V[:, 0]) / (2 * np.pi) * 26 + 0.5 * (row % 2) + 0.12 * (_h(row, 4) - 0.5); rm.at["rnd"] = _h(((np.floor(u) % 26) * 5 + row * 17).astype(int), 11).astype(F32)
    parts.append(Part(rm, T, 2.0, seed=2).xf(rot("y", 1.2), (*A, za - 0.0012)))
    parts.append(Part(lathe([(0, 0), (0.0030, 0), (0.0025, 0.0016), (0.0036, 0.0030), (0.0041, 0.0050), (0.0031, 0.0070), (0.0008, 0.0082), (0, 0.0086)], 40), M, tris=90, seed=3).xf(t=(A[0] + 0.0011, A[1], za + 0.0535)))
    return parts


# ------------------------------------------------------------------ skull
class Clay(SDF):
    """Sculpting block for wide soft blends: pieces are read with a margin as wide as the whole band, so that a blend never stops short."""

    def _raster(s, m):
        g = vdb.FloatGrid.createLevelSetFromPolygons(m.V.astype(F32), triangles=m.T.astype(np.uint32) if len(m.T) else None, quads=m.Q.astype(np.uint32) if len(m.Q) else None, transform=s.tr, halfWidth=s.B / s.vox)
        w = int(s.B / s.vox) + 2; lo = np.clip(np.floor(m.V.min(0) / s.vox).astype(int) - w - s.i0, 0, s.a.shape); hi = np.clip(np.ceil(m.V.max(0) / s.vox).astype(int) + w + 1 - s.i0, 0, s.a.shape)
        b = np.empty(tuple(hi - lo), F32); g.copyToArray(b, ijk=tuple(int(x) for x in lo + s.i0)); return tuple(slice(int(l), int(h)) for l, h in zip(lo, hi)), b


def bone():
    """Old bone: ivory on the domes, brown in the hollows. `sel` marks the teeth, `rnd` the hollow inside."""
    n = N("bone"); tooth, inner = n.attr("sel"), n.attr("rnd"); cav = n.sat(n.add(n.attr("cav"), n.mul(n.attr("cav2"), 0.8))); edge = n.sat(n.add(n.attr("edge"), n.mul(n.attr("edge2"), 0.5)))
    big = n.noise(26, 5, 0.6, 0.6, seed=3); mid = n.noise(120, 5, 0.64, 0.3, seed=4); fine = n.noise(1400, 3, 0.7, seed=5); pores = n.cells(900)
    c = n.mix(srgb("#8f7c5c"), srgb("#c2b294"), n.ss(n.add(n.mul(big, 0.7), n.mul(mid, 0.4)), 0.36, 0.66)); c = n.mix(c, srgb("#a3875a"), n.ss(n.noise(48, 5, 0.66, 0.8, seed=8), 0.50, 0.70, 0, 0.75)); c = n.mix(c, n.mix(c, srgb("#8c6f48"), 1.0, "MULTIPLY"), n.ss(n.add(n.mul(big, 0.5), n.mul(mid, 0.55)), 0.50, 0.66, 0, 0.75))
    c = n.mix(c, srgb("#d3c8ae"), n.mul(edge, n.ss(mid, 0.35, 0.6, 0.15, 0.55))); c = n.mix(c, srgb("#4a3a26"), n.mul(n.ss(cav, 0.08, 0.80), 0.8))
    t = n.mix(srgb("#a88f5f"), srgb("#d8cdae"), n.ss(n.add(mid, n.mul(n.sub(big, 0.5), 0.4)), 0.35, 0.62)); c = n.mix(c, n.mix(t, srgb("#4a3a26"), n.mul(n.ss(cav, 0.1, 0.8), 0.8)), n.ss(tooth, 0.3, 0.7)); c = n.mix(c, n.scale(c, 0.18), n.ss(inner, 0.25, 0.9))
    ht = n.add(n.mul(n.sub(fine, 0.5), 0.00016), n.add(n.mul(n.sub(mid, 0.5), 0.0007), n.mul(n.ss(pores, 0.22, 0.05), n.mul(n.ss(big, 0.45, 0.65), -0.00025))))
    c, r, ht, _ = overlays(n, c, n.sub(n.add(0.66, n.mul(n.sub(mid, 0.5), 0.3)), n.mul(tooth, 0.15)), ht, 0.44, 0.38, 0.95, seed=6)
    return n.finish(c, r, 0.0, ht)


def skull_cave():
    M = bone()
    # Braincase: along the head, half width, top, bottom. Everything is that of a person, a little over three quarters in size.
    K = spline(np.array([(-.0625, .0100, .0760, .0600), (-.0608, .0240, .0890, .0560), (-.0565, .0335, .0965, .0520), (-.0470, .0395, .1030, .0480), (-.0310, .0450, .1070, .0440), (-.0110, .0510, .1118, .0400), (.0090, .0540, .1130, .0340), (.0290, .0535, .1102, .0280),
                         (.0470, .0480, .1015, .0260), (.0595, .0385, .0890, .0300), (.0670, .0255, .0760, .0380), (.0700, .0100, .0630, .0480)]), n=8)
    t = np.linspace(0, 2 * np.pi, 140, endpoint=False); rings = []
    for y, hw, zt, zb in K:
        c, s_ = np.cos(t), np.sin(t); z = (zt + zb) / 2 + np.sign(s_) * np.abs(s_) ** 0.92 * (zt - zb) / 2; rings.append(np.stack([np.sign(c) * np.abs(c) ** 0.92 * hw * (1 + 0.05 * s_ - 0.06 * np.maximum(-s_, 0) ** 2), np.full_like(t, y), z], 1))
    s = Clay.of(loft(rings), 0.0005, band=24, pad=0.010)
    for sx in (-1, 1):
        s.add(ellipsoid((0.0120, 0.0240, 0.0190)).xf(t=(sx * 0.0310, -0.0250, 0.0450)), 0.010); s.add(ellipsoid((0.0170, 0.0230, 0.0160)).xf(t=(sx * 0.0320, 0.0120, 0.0360)), 0.010); s.sub(ellipsoid((0.0085, 0.0190, 0.0190)).xf(rot("z", sx * 14), (sx * 0.0545, -0.0290, 0.0570)), 0.012)      # temples
        s.add(ellipsoid((0.0085, 0.0105, 0.0165)).xf(rot("x", -16), (sx * 0.0395, 0.0220, 0.0190)), 0.014)
        s.add(sweep(spline([(0, -0.0625, 0.0605), (sx * 0.0140, -0.0640, 0.0645), (sx * 0.0290, -0.0590, 0.0655), (sx * 0.0405, -0.0480, 0.0600), (sx * 0.0430, -0.0435, 0.0540)], 0.001), circle(0.0048, 20), attr=False), 0.010)
        s.add(sweep(spline([(sx * 0.0425, -0.0450, 0.0570), (sx * 0.0438, -0.0420, 0.0450), (sx * 0.0410, -0.0430, 0.0330)], 0.001), circle(0.0046, 18, 0.0060), attr=False), 0.006)
    s.add(ellipsoid((0.0350, 0.0400, 0.0300)).xf(t=(0, 0.0230, 0.0210)), 0.010); s.add(ellipsoid((0.0340, 0.0360, 0.0220)).xf(t=(0, -0.0180, 0.0360)), 0.008)
    face = [(-0.009, .0175, -.0540, -.020), (0.007, .0190, -.0550, -.018), (0.0130, .0225, -.0610, -.016), (0.020, .0270, -.0620, -.012), (0.030, .0270, -.0590, -.010), (0.040, .0235, -.0575, -.008), (0.052, .0190, -.0570, -.006), (0.062, .0150, -.0560, -.004)]
    s.add(loft([np.c_[superellipse(h, a, b, 2.3, 110), np.full(110, z)] for z, h, a, b in face]), 0.007)
    for sx in (-1, 1):      # bone between eye and nose, cheek, and the arch back to the ear
        s.add(sweep(spline([(sx * 0.0065, -0.0600, 0.0600), (sx * 0.0100, -0.0605, 0.0420), (sx * 0.0170, -0.0590, 0.0270)], 0.001), circle(0.0042, 18), attr=False), 0.005)
        s.add(ellipsoid((0.0125, 0.0110, 0.0090)).xf(rot("z", sx * 32), (sx * 0.0355, -0.0460, 0.0315)), 0.009)
        s.add(sweep(spline([(sx * 0.0400, -0.0420, 0.0330), (sx * 0.0485, -0.0260, 0.0340), (sx * 0.0515, -0.0080, 0.0365), (sx * 0.0485, 0.0080, 0.0400), (sx * 0.0440, 0.0160, 0.0420)], 0.001), circle(0.0038, 16, 0.0050), attr=False), 0.005)
        s.add(sweep(spline([(sx * 0.0380, -0.0400, 0.0330), (sx * 0.0420, -0.0250, 0.0335), (sx * 0.0450, -0.0080, 0.0355), (sx * 0.0430, 0.0080, 0.0390), (sx * 0.0400, 0.0160, 0.0410)], 0.001), circle(0.0052, 16, 0.0050), attr=False), 0.003)      # a web behind the arch, as in any casting: a groove, not a slot
    s.add(sweep(spline([(0, -0.0610, 0.0600), (0, -0.0650, 0.0530), (0, -0.0700, 0.0450)], 0.001), circle(0.0062, 24, 0.0050), np.linspace(0.9, 1.15, len(spline([(0, -0.0610, 0.0600), (0, -0.0650, 0.0530), (0, -0.0700, 0.0450)], 0.001))), attr=False), 0.006)
    for sx in (-1, 1): s.add(ellipsoid((0.0042, 0.0085, 0.0100)).xf(t=(sx * 0.0425, -0.0410, 0.0560)), 0.004)      # the thin spot behind the outer rim of the eye
    # Roots stand out above the teeth.
    wide = (0.0066, 0.0053, 0.0059, 0.0054, 0.0054, 0.0076, 0.0074); teeth = []; gap = (1, 3)
    for sx in (-1, 1):
        q = 0.0
        for i, w in enumerate(wide):
            a = (q + w / 2) / 0.0265; q += w + 0.00035; p = np.array([sx * 0.0245 * math.sin(a), -0.0632 + 0.0330 * (1 - math.cos(a)), 0.0]); out = unit(np.array([sx * math.sin(a) * 1.3, -math.cos(a), 0])); turn = math.degrees(math.atan2(out[0], -out[1]))
            if i < 5: s.add(ellipsoid((w * 0.34, 0.0026, 0.0095 if i == 2 else 0.0075)).xf(rot("z", turn), p + [0, 0, 0.0165]), 0.004)
            if (sx, i) == gap: s.sub(ellipsoid((w * 0.40, 0.0030, 0.0040)).xf(rot("z", turn), p + [0, 0, 0.0085]), 0.001); continue
            d = (0.0062, 0.0056, 0.0070, 0.0078, 0.0078, 0.0092, 0.0090)[i]; h = (0.0098, 0.0090, 0.0100, 0.0086, 0.0082, 0.0076, 0.0070)[i]; zs = np.array([0.0, 0.10, 0.35, 0.70, 1.0]); ws = np.array([0.72, 0.94, 1.0, 0.90, 0.74]); ds = np.array([0.30 if i < 3 else 0.70, 0.55 if i < 3 else 0.92, 0.80 if i < 3 else 1.0, 1.0, 0.95])
            teeth.append(loft([np.c_[superellipse(w / 2 * a_, -d / 2 * b_, d / 2 * b_, 2.8, 40), np.full(40, 0.0112 - h + z * h)] for z, a_, b_ in zip(zs, ws, ds)]).xf(rot("x", 5)).xf(rot("z", turn + (3 if i % 2 else -3)), p))
    an = np.linspace(-1.50, 1.50, 60); s.add(sweep(np.stack([0.0240 * np.sin(an), -0.0618 + 0.0330 * (1 - np.cos(an)), np.full(60, 0.0150)], 1), circle(0.0052, 24, 0.0042), attr=False), 0.006)
    for q in teeth: s.add(q, 0.0004)
    # Eye sockets: squarish, hanging a little to the outside, and narrowing towards the middle of the head; the nose; the hollow head.
    for sx in (-1, 1):
        r_ = []
        for u, y in zip(np.linspace(0, 1, 12), np.linspace(-0.085, -0.008, 12)):
            k = 1.08 - 0.42 * max(u - 0.22, 0); x = np.sign(np.cos(t)) * np.abs(np.cos(t)) ** 0.78 * 0.0178 * k; z = np.sign(np.sin(t)) * np.abs(np.sin(t)) ** 0.78 * 0.0168 * k; a = math.radians(-sx * 9); r_.append(np.stack([x * math.cos(a) - z * math.sin(a) + sx * (0.0264 - 0.0060 * max(u - 0.22, 0)), np.full_like(t, y), x * math.sin(a) + z * math.cos(a) + 0.0468 + 0.006 * max(u - 0.3, 0)], 1))
        s.sub(loft(r_), 0.0022)
    nose = spline(np.array([(0, 0.0460), (0.0036, 0.0420), (0.0062, 0.0350), (0.0098, 0.0275), (0.0092, 0.0222), (0.0045, 0.0205), (0, 0.0222), (-0.0045, 0.0205), (-0.0092, 0.0222), (-0.0098, 0.0275), (-0.0062, 0.0350), (-0.0036, 0.0420)]), closed=True, n=10)[:-1]; pr = prism(nose, -0.095, -0.034); s.sub(Mesh(pr.V[:, [0, 2, 1]], pr.Q, pr.T).outward(), 0.0012)
    s.add(sweep(spline([(0, -0.0560, 0.0225), (0, -0.0640, 0.0222), (0, -0.0665, 0.0232)], 0.0008), circle(0.0016, 12), attr=False), 0.0018); s.add(box(0.0016, 0.030, 0.026).xf(rot("z", 3), (0.0008, -0.034, 0.033)), 0.0010)
    s.sub(ellipsoid((0.0410, 0.0520, 0.0370), 90, 50).xf(t=(0, 0.0100, 0.0670)), 0.004)
    # A broken way out at the back of the head, with cracks running from it.
    hole = np.array([0.0400, 0.0420, 0.0780]); hn = unit(np.array([0.70, 0.62, 0.34])); hx = unit(np.cross(hn, [0, 0, 1])); hz = np.cross(hx, hn); rng = np.random.default_rng(4); a = (np.arange(11) + rng.uniform(-0.3, 0.3, 11)) * 2 * np.pi / 11; r = 0.0175 * (1 + rng.uniform(-0.17, 0.17, 11)); pr = prism(np.stack([np.cos(a) * r, np.sin(a) * r], 1), -0.022, 0.030).xf(np.stack([hx, hz, hn], 1), hole); s.sub(pr, 0.0006)
    cracks = [(0.4, 0.045), (1.9, 0.040), (3.3, 0.034), (4.9, 0.028)]

    def seams(P):      # the seams of the skull plates wander like a coastline
        w = 0.0022 * fbm(P, 190, 3, 31) + 0.0016 * np.sin(P[:, 0] * 900 + 3 * fbm(P, 90, 2, 32)) * (np.abs(P[:, 0]) > 0) + 0.0016 * np.sin(P[:, 2] * 850 + P[:, 1] * 300)
        top = smoothstep(P[:, 2], 0.056, 0.066); cor = np.abs(P[:, 1] + 0.0130 - 0.10 * (0.113 - P[:, 2]) + w); sag = np.where(P[:, 1] > -0.0135, np.abs(P[:, 0] + w), 1); sag = np.where(P[:, 1] < 0.0470, sag, 1); lam = np.abs(P[:, 1] - 0.0490 + 0.34 * np.abs(P[:, 0]) + w)
        d = np.minimum(np.minimum(cor, lam), sag); g = -0.00075 * top * (1 - smoothstep(d, 0.0001, 0.0008))
        q = P - hole; u, v = q @ hx, q @ hz; rr = np.hypot(u, v); an = np.arctan2(v, u)
        for a0, ln in cracks:
            dd = np.abs(np.angle(np.exp(1j * (an - a0))) * rr + 0.0035 * fbm(P, 70, 3, 33)); g = g - 0.0017 * (1 - smoothstep(dd, 0.0001, 0.0010)) * smoothstep(rr, 0.0175 + ln, 0.018) * (q @ hn > -0.03)
        return g + 0.0009 * fbm(P, 42, 3, 34)
    s.displace(seams); s.cut((0, 0, -0.0030), (0, 0, -1), mark=None, facet=0); s.despike(1); s.wear(3, 0.8, 60, 35); s.chip(26, (0.0010, 0.0038), 36, mark=None); s.displace(lambda P: 0.00028 * fbm(P, 260, 4, 38))
    m = s.finish(broad=34); V = m.V; near = np.full(len(V), 1.0)
    tv = np.concatenate([q.V for q in teeth]); tree = KDTree(len(tv)); [tree.insert(q, i) for i, q in enumerate(tv.tolist())]; tree.balance()
    d = np.ones(len(V)); low_ = np.nonzero((V[:, 2] < 0.0115) & (V[:, 1] < -0.022))[0]; d[low_] = [tree.find(q)[2] for q in V[low_].tolist()]; m.at["sel"] = m.smooth(((d < 0.0016) & (V[:, 2] < 0.0095)).astype(F32), 2); q = (V - [0, 0.010, 0.067]) / [0.0430, 0.0540, 0.0390]; inn = np.linalg.norm(q, axis=1) < 1.0
    deep = smoothstep(V[:, 1], -0.050, -0.030) * (np.abs(V[:, 0]) < 0.040) * (np.abs(V[:, 2] - 0.0470) < 0.0175) * (V[:, 1] < 0.0); m.at["rnd"] = m.smooth(np.maximum(inn, deep * (np.abs(V[:, 0]) < 0.0385)).astype(F32), 4)
    return [Part(m, M, 10, seed=2).xf(rot("x", 0))]


# ------------------------------------------------------------------ barrel
def barnacle(r, rng, segs=54, light=False):
    """One barnacle: six ribbed plates leaning together round a slit that two smaller plates close."""
    h = r * rng.uniform(0.75, 1.15); mouth = rng.uniform(0.42, 0.56); ph, ph2 = rng.uniform(0, 6.28, 2); squash = rng.uniform(0.82, 1.0)
    p = np.array([(0, -0.35 * h), (1.12, -0.35 * h), (1.06, 0), (0.93, 0.25 * h), (0.78, 0.60 * h), (mouth + 0.10, 0.92 * h), (mouth + 0.03, h), (mouth - 0.07, 0.94 * h), (mouth - 0.10, 0.70 * h), (mouth * 0.55, 0.62 * h), (mouth * 0.10, 0.70 * h), (0, 0.62 * h)]); p = p[[0, 1, 4, 6, 8, 11]] if light else p; a = np.linspace(0, 2 * np.pi, segs, endpoint=False); V = []
    for q, z in p:
        out = smoothstep(q, 0.35, 0.60); rib = 1 + out * (0.045 * np.cos(a * 17 + ph) + 0.035 * np.cos(a * 29 + ph2) - 0.10 * np.exp(-((((a + ph) * 6 / (2 * np.pi)) % 1 - 0.5) / 0.07) ** 2)); rim = 0.10 * h * np.cos(a * 6 + ph2) * smoothstep(z, 0.6 * h, h) * out
        V.append(np.stack([np.cos(a) * q * r * rib, np.sin(a) * q * r * rib * squash, z + rim], 1))
    V = np.stack(V, 1).reshape(-1, 3); return Mesh(V, grid_faces(segs, len(p), True)).outward()


def shells():
    n = N("barnacle"); mid = n.noise(300, 4, 0.6, seed=2); big = n.noise(40, 3, 0.5, seed=3); ribs = n.noise(1, 4, 0.6, stretch=(900, 900, 160), seed=4); z = n.attr("sel")
    c = n.mix(srgb("#8a7f6c"), srgb("#cdc4b0"), n.ss(n.add(n.mul(ribs, 0.6), n.mul(mid, 0.45)), 0.38, 0.66)); c = n.mix(c, srgb("#9a8a8c"), n.ss(big, 0.50, 0.66, 0, 0.55)); c = n.mix(c, srgb("#6d6a48"), n.ss(z, 0.45, 0.0, 0, 0.6)); c = n.mix(c, srgb("#2e2923"), n.ss(n.attr("brk"), 0.3, 0.9, 0, 0.9))
    c, r, h, _ = overlays(n, c, 0.78, n.mul(n.sub(ribs, 0.5), 0.0005), 0.30, 0.30, 0.9, seed=4, aod=0.004); return n.finish(c, r, 0.0, h)


def barnacle_barrel():
    from a_metal import forge
    W = wood("wood", "reclaimed-pine", 5.0, "#77624b", 0.85, algae=0.45, silt=0.5, dirt=0.95, seed=3); Ir = metal("iron", "rusted-iron", tile=6.0, base="#5d544b", patina="rusted-iron", pat=0.78, polish=0.14, algae=0.32, silt=0.5, seed=4, rust=True, value=0.8); Sh = shells()
    H, R0, R1, th, n_ = 0.0735, 0.0392, 0.0462, 0.0058, 15; rad = lambda z: R1 - (R1 - R0) * np.abs(z / H) ** 2.1; rng = np.random.default_rng(8); lens = rng.uniform(-0.0022, 0.0012, n_ * 2); lens[[11, 12]] = (-0.0300, -0.0460)      # turned about Z first, laid down at the end; z = H is the open end
    gone = lambda k: lens[k.astype(int) % n_]
    s = SDF((-0.052, -0.052, -H - 0.004), (0.052, 0.052, H + 0.004), 0.0005, band=8)
    s.implicit(lambda X, Y, Z: np.maximum(np.maximum(np.sqrt(X * X + Y * Y) - rad(Z), rad(Z) - th - np.sqrt(X * X + Y * Y)), np.abs(Z) - H)); s.implicit(lambda X, Y, Z: np.maximum(np.sqrt(X * X + Y * Y) - rad(Z) + th * 0.5, np.abs(Z + H - 0.0078) - 0.0026))
    stave = lambda P: np.arctan2(P[:, 1], P[:, 0]) / (2 * np.pi) * n_ + 0.05 * np.sin(P[:, 2] * 40)

    def coop(P):
        u = stave(P); k = np.floor(u); f = np.minimum(u - k, 1 - u + k) * 2 * np.pi * np.hypot(P[:, 0], P[:, 1]) / n_; r = np.hypot(P[:, 0], P[:, 1]); head = (r < rad(P[:, 2]) - th * 1.05) & (P[:, 2] < -H + 0.014); board = P[:, 0] / 0.0165 + 0.3; kb = np.floor(board); fb = np.minimum(board - kb, 1 - board + kb) * 0.0165
        d = np.where(head, fb, f); j = np.where(head, _h(kb.astype(int) + 40, 4), _h(k.astype(int) + 20, 3)) - 0.5; q = np.stack([np.cos(u * 2 * np.pi / n_) * 0.045, np.sin(u * 2 * np.pi / n_) * 0.045, P[:, 2]], 1); g = np.where(head[:, None], P[:, [2, 0, 1]], q)
        thin = np.where(r < rad(P[:, 2]) - th * 0.5, 0.35, 1.0); return j * 0.0011 - 0.0016 * thin * (1 - smoothstep(d, 0.0002, 0.0012)) + 0.00045 * fbm(g, (420, 420, 16), 4, 5) + 0.0005 * fbm(g, (130, 130, 8), 3, 6) - 0.0011 * thin * smoothstep(np.abs(fbm(g, (110, 110, 7), 2, 7)), 0.030, 0.0) - 0.0003
    s.displace(coop)
    # Staves end unevenly, and two have broken off.
    idx, P = s.band(); k = np.floor(stave(P)); d = P[:, 2] - (H + gone(k) + 0.0030 * np.abs(fbm(P, (260, 260, 30), 3, 9)) * (gone(k) < -0.01) * np.sign(fbm(P, (170, 170, 20), 2, 10)) * 2.2)
    X, Y, Z = s.coords(); far = np.floor(np.arctan2(Y, X) / (2 * np.pi) * n_ + 0.05 * np.sin(Z * 40)); q = Z - (H + lens[far.astype(int) % n_]); s.a[:] = np.where(q > s.B * 1.2, s.B, s.a); s.a[idx] = np.clip(np.maximum(s.a[idx], d), -s.B, s.B)
    s.despike(1); s.wear(4, 0.95, 70, 11); s.chip(60, (0.0012, 0.0050), 12, mark="brk")
    for k, z in ((13, -0.018), (8, -0.030)): a = (k + 0.5) / n_ * 2 * np.pi; s.scoop((math.cos(a) * 0.0462, math.sin(a) * 0.0462, z), 0.0046, 13 + k, 0.2)      # knots that fell out
    m = s.finish(broad=18); r = np.hypot(m.V[:, 0], m.V[:, 1]); u = stave(m.V); m.at["rnd"] = _h(np.floor(u).astype(int) + 20, 8).astype(F32); a = np.arctan2(m.V[:, 1], m.V[:, 0]); m.at["pc"] = np.stack([a * 0.045 + np.floor(u) * 0.031, r, m.V[:, 2] + np.floor(u) * 0.057], 1).astype(F32); m.at["pn"] = np.tile(np.array([0.05, 1, 0.05], F32), (len(m.V), 1))
    head = (r < rad(m.V[:, 2]) - th * 1.05) & (m.V[:, 2] < -H + 0.014); kb = np.floor(m.V[:, 0] / 0.0165 + 0.3)      # the closed end: grain along its boards, not around the barrel
    m.at["rnd"][head] = _h(kb[head].astype(int) + 40, 8); m.at["pc"][head] = np.stack([m.V[:, 0] + kb * 0.031, m.V[:, 2], m.V[:, 1] + kb * 0.057], 1)[head]
    parts = [Part(m, W, 7, seed=1)]
    for i, (z, tip, lo) in enumerate(((-0.0640, 0, 0), (-0.0300, 1.0, 0), (0.0250, -1.2, 0), (0.0560, 3.5, 1))):      # the last hoop slipped when the staves went
        w, t_ = 0.0088, 0.0013; rr = lambda x: rad(z + x) + 0.0002 + 0.0006 * lo; sec = np.array([(rr(-w / 2), -w / 2), (rr(-w / 2) + t_, -w / 2), (rr(0) + t_ * 1.1, 0), (rr(w / 2) + t_, w / 2), (rr(w / 2), w / 2), (rr(0), 0)]); hp = SDF.of(lathe(sec, 220, True), 0.00035, band=8, pad=0.002)
        hp.displace(lambda P: 0.00035 * fbm(P, 150, 4, 20 + i) - 0.0009 * smoothstep(fbm(P, 90, 4, 30 + i), 0.20, 0.42)); hp.wear(3, 0.9, 80, 21 + i); parts.append(Part(hp.finish(broad=10), Ir, 0.75, seed=3 + i).xf(rot("x", tip), (0, 0, z)))
        for q in (0.0, 0.16):      # rivets where the strap overlaps
            an = 2.2 + i * 0.9 + q; rv = lathe([(0, -0.0008), (0.0017, -0.0008), (0.0015, 0.0005), (0.0009, 0.0011), (0, 0.0012)], 14); nn = np.array([math.cos(an), math.sin(an), 0]); parts.append(Part(rv.xf(np.stack([np.cross([0, 0, 1.0], nn), [0, 0, 1.0], nn], 1), nn * (rad(z) + t_ + 0.0003) + [0, 0, z]), Ir, tris=24, seed=30 + i))
    # Barnacles sit in crowds, big ones in the middle, and keep off the hoops' edges and the ground.
    hi, lo_, placed = [], [], []; rng = np.random.default_rng(12)
    for a0, z0, spread, count in ((5.72, -0.043, 0.010, 15), (4.28, 0.036, 0.012, 15), (4.45, -0.012, 0.010, 11), (5.66, 0.040, 0.009, 9), (3.30, -0.046, 0.013, 12), (2.70, 0.012, 0.014, 13)):
        for i in range(count):
            for _ in range(40):
                R = (0.0062 if i < 2 else 0.0046 if i < 6 else 0.0031) * rng.uniform(0.8, 1.15); a_ = a0 + rng.normal() * spread / R1; z = z0 + rng.normal() * spread
                if abs(z) > H - 0.004 or z > H + gone(np.floor(np.array([a_ / (2 * np.pi) * n_])))[0] - 0.004: continue
                p = np.array([math.cos(a_) * rad(z), math.sin(a_) * rad(z), z])
                if all(np.linalg.norm(p - q) > 0.74 * (R + r2) for q, r2 in placed): break
            else: continue
            placed.append((p, R)); nn = unit(np.array([math.cos(a_), math.sin(a_), 0]) + rng.normal(size=3) * 0.13); x = unit(np.cross(nn, rng.normal(size=3))); Q = np.stack([x, np.cross(nn, x), nn], 1); state = int(rng.integers(1 << 30)); on = any(abs(z - q) < 0.0050 for q in (-0.0640, -0.0300, 0.0250, 0.0560)); base = p + nn * (0.0010 if on else 0.0)
            b = barnacle(R, np.random.default_rng(state), 64); hz = b.V[:, 2] / max(b.V[:, 2].max(), 1e-6); rr = np.hypot(b.V[:, 0], b.V[:, 1]) / R; b.at["sel"] = np.clip(hz, 0, 1).astype(F32); b.at["brk"] = ((rr < 0.40) & (hz > 0.3)).astype(F32); b.at["pc"] = (b.V + rng.uniform(-1, 1, 3)).astype(F32); hi.append(b.xf(Q, base)); lo_.append(barnacle(R, np.random.default_rng(state), 8 if R > 0.004 else 6, True).xf(Q, base))
    low = merge([Mesh(q.V, None, q.tris()) for q in lo_]); parts.append(Part(merge(hi), Sh, tris=len(low.T), low=low, seed=50, solid=False))
    lay = rot("z", -4) @ rot("x", -62) @ rot("y", 90)
    for q in parts: q.xf(lay, (0, 0, 0.0360)).xf(rot("y", 2.5))
    return parts


RESIN = "Cast resin with a painted finish. Inert: it does not change hardness or pH."
ASSETS = {
    "rock-cave": (rock_cave, {"name": "Layered rock cave", "category": "shelter", "affectsWater": "neutral", "opts": {"clear": [(0.010, -0.030, 0.026, 0.034), (0, 0, 0.026, 0.036)], "spheres": 12},
                              "materialNote": RESIN + " The chamber has a wide doorway and a second way out at the side."}),
    "hollow-log": (hollow_log, {"name": "Hollow log", "category": "shelter", "affectsWater": "neutral", "opts": {"clear": [(x, 0, 0.040, 0.019) for x in (-0.10, -0.05, 0, 0.05, 0.10)], "spheres": 14},
                                "materialNote": RESIN + " Unlike real wood it never softens or tints the water. Open at both ends."}),
    "resin-castle": (resin_castle, {"name": "Castle with two towers", "category": "shelter", "affectsWater": "neutral", "opts": {"clear": [(0.001, -0.030, 0.026, 0.017), (0.002, 0.009, 0.030, 0.020), (0.004, 0.040, 0.022, 0.016)], "spheres": 13},
                                     "materialNote": RESIN + " The gate leads through a hollow hall to a second opening at the back."}),
    "skull-cave": (skull_cave, {"name": "Skull cave", "category": "shelter", "affectsWater": "neutral", "opts": {"clear": [(0.0262, -0.050, 0.047, 0.015), (-0.0262, -0.050, 0.047, 0.015), (0, 0.006, 0.065, 0.026)], "spheres": 12, "extrude": 0.0011},
                                "materialNote": RESIN + " The eye sockets open into the hollow head, and a gap at the back is the way out."}),
    "barnacle-barrel": (barnacle_barrel, {"name": "Barrel with barnacles", "category": "nautical", "affectsWater": "neutral", "opts": {"clear": [(x, 0, 0.036, 0.018) for x in (-0.045, -0.015, 0.015, 0.045, 0.075)], "spheres": 14},
                                          "materialNote": RESIN + " The wood, iron and shells are all part of the casting. One end is open."}),
}
