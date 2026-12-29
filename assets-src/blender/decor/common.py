"""Materials and parts shared by the stone, wood and metal builders."""
import math
import numpy as np
from geo import *
from geo import _h
from mats import N, overlays, srgb
from pipeline import Part


def local(m):
    """Freeze texture normals before a part is moved, so plates stay glued to it."""
    m.at["pn"] = m.normals(); return m


def moss_layer(n, col, rough, h):
    """Dense short moss where `sel` marks growth."""
    s = n.attr("sel")
    strands = n.cells(1500, vec=n.scale(n.P, (1, 1, 0.45))); clump = n.noise(260, 4, 0.65, vec=n.P, seed=31); big = n.noise(45, 3, 0.5, vec=n.P, seed=32)
    v = n.sat(n.add(n.mul(n.inv(strands), 0.7), n.mul(n.sub(clump, 0.35), 0.9)))
    c = n.mix(srgb("#161d0b"), srgb("#3a4a1c"), n.ss(v, 0.15, 0.6)); c = n.mix(c, srgb("#75803c"), n.mul(n.ss(v, 0.6, 1.0), 0.6))
    c = n.mix(c, n.mix(c, srgb("#b08d3c"), 1.0, "MULTIPLY"), n.ss(big, 0.48, 0.70, 0, 0.85))
    m = n.ss(n.add(s, n.add(n.mul(n.sub(clump, 0.5), 1.1), n.mul(n.sub(big, 0.5), 0.8))), 0.34, 0.56)
    return n.mix(col, c, m), n.mixf(rough, 0.95, m), n.add(h, n.mul(m, n.mul(v, 0.0011)))


def granite(name="granite", plate="river-stone", tile=8.0, tint="#cfc8b8", lichen=0.5, algae=0.5, silt=0.5, dirt=0.8, moss=True, seed=0, value=1.0, sat=0.8):
    """Weathered granite: speckled plate, lichen-crusted plate in patches, optional moss."""
    n = N(name)
    c = n.hsv(n.mix(n.plate(plate, tile), srgb(tint), 0.55, "MULTIPLY"), 0.5, sat, value * 1.25); h = n.plate(plate, tile, "h")
    big = n.noise(20, 4, 0.55, 0.5, seed=seed + 3); mid = n.noise(95, 5, 0.62, seed=seed + 4); fine = n.noise(1200, 3, 0.7, seed=seed + 5)
    old = n.hsv(n.plate("mossy-stone", 5.0), 0.5, 0.75, 0.92); oh = n.plate("mossy-stone", 5.0, "h")
    f = n.mul(n.ss(n.add(n.mul(big, 0.7), n.add(n.mul(mid, 0.4), n.mul(n.up, 0.08))), 0.66 - 0.22 * lichen, 0.80 - 0.22 * lichen), 0.92)
    c = n.mix(c, old, f); hh = n.mixf(n.mul(n.sub(h, 0.5), 0.00025), n.mul(n.sub(oh, 0.5), 0.0010), f)
    c = n.mix(c, n.mix(c, srgb("#8d7a5c"), 1.0, "MULTIPLY"), n.ss(mid, 0.55, 0.75, 0, 0.55))
    c = n.mix(c, n.hsv(c, 0.5, 0.8, 1.18), n.mul(n.attr("edge"), 0.55))
    c = n.mix(c, n.hsv(n.plate(plate, tile * 1.7), 0.5, 0.6, 1.25), n.mul(n.attr("brk"), 0.45))
    ht = n.add(hh, n.add(n.mul(n.sub(fine, 0.5), 0.00022), n.mul(n.sub(mid, 0.5), 0.0010)))
    c, r, ht, _ = overlays(n, c, n.add(0.78, n.mul(n.sub(mid, 0.5), 0.2)), ht, algae, silt, dirt, seed=seed)
    if moss:
        c, r, ht = moss_layer(n, c, r, ht)
    return n.finish(c, r, 0.0, ht)


def wood(name="wood", plate="reclaimed-pine", tile=5.0, tint="#8f7a62", age=0.6, algae=0.5, silt=0.5, dirt=0.9, seed=0, moss=False, hue=0.5, sat=1.0):
    """Waterlogged timber. Grain runs along local Z. Raised grain comes from the plate and a stretched fibre noise."""
    n = N(name)
    rnd = n.attr("rnd")
    c = n.hsv(n.plate(plate, tile), hue, sat, 1.0); h = n.plate(plate, tile, "h")
    fib = n.noise(1, 5, 0.65, 0.2, stretch=(900, 900, 26), seed=seed + 1); ring = n.noise(1, 4, 0.6, 0.6, stretch=(230, 230, 9), seed=seed + 2); mid = n.noise(60, 5, 0.6, seed=seed + 4)
    c = n.mix(c, n.mix(c, srgb(tint), 1.0, "MULTIPLY"), age)
    grey = n.mix(srgb("#4a4238"), srgb("#8c8172"), n.ss(fib, 0.3, 0.7))
    c = n.mix(c, grey, n.mul(n.ss(n.add(mid, n.mul(n.sub(rnd, 0.5), 0.5)), 0.35, 0.72), 0.55 * age))
    c = n.mix(c, n.scale(c, 0.42), n.mul(n.ss(fib, 0.52, 0.30), 0.75))
    c = n.mix(c, n.scale(c, 0.55), n.ss(ring, 0.55, 0.36, 0, 0.6))
    c = n.scale(c, (1.0, 1.0, 1.0)); c = n.hsv(c, 0.5, 0.95, n.lin(rnd, 0, 1, 0.72, 1.18))
    c = n.mix(c, n.hsv(c, 0.5, 0.75, 1.35), n.mul(n.attr("edge"), 0.5))
    c = n.mix(c, n.hsv(n.plate(plate, tile), 0.5, 1.0, 0.75), n.mul(n.attr("brk"), 0.45))
    ht = n.add(n.mul(n.sub(h, 0.5), 0.00055), n.add(n.mul(n.sub(fib, 0.5), 0.00075), n.mul(n.sub(ring, 0.5), 0.0010)))
    c, r, ht, _ = overlays(n, c, n.add(0.72, n.mul(n.sub(mid, 0.5), 0.25)), ht, algae, silt, dirt, seed=seed)
    if moss:
        c, r, ht = moss_layer(n, c, r, ht)
    return n.finish(c, r, 0.0, ht)


def metal(name="brass", plate="aged-brass", tile=7.0, base="#c79a45", patina="verdigris-bronze", pat=0.5, polish=0.5, algae=0.35, silt=0.45, dirt=0.8, seed=0, rust=False, value=1.0):
    """Aged metal: bright worn high spots, brown oxide on the flats, green or rust corrosion in shelter and patches."""
    n = N(name)
    c = n.plate(plate, tile); h = n.plate(plate, tile, "h")
    big = n.noise(24, 4, 0.55, 0.6, seed=seed + 3); mid = n.noise(130, 5, 0.62, 0.3, seed=seed + 4); fine = n.noise(1400, 3, 0.7, seed=seed + 5)
    c = n.hsv(c, 0.5, 1.0, value)
    edge = n.sat(n.add(n.mul(n.attr("edge"), 1.1), n.mul(n.attr("edge2"), 0.8)))
    w = n.mul(n.ss(n.add(edge, n.mul(n.sub(mid, 0.5), 0.9)), 0.28, 0.75), polish)
    c = n.mix(c, srgb(base), w)
    r = n.add(n.mixf(0.52, 0.30, w), n.mul(n.sub(mid, 0.5), 0.30))
    a_ = n.ao(0.010); shelter = n.sat(n.add(n.inv(a_), n.add(n.mul(n.attr("cav"), 0.5), n.mul(n.attr("cav2"), 0.35))))
    f = n.add(n.add(n.mul(big, 0.85), n.mul(mid, 0.45)), n.sub(n.mul(shelter, 0.45), n.mul(w, 0.35)))
    lo = 1.02 - 0.55 * pat; p = n.ss(f, lo, lo + 0.16)
    pc = n.plate(patina, 6.0); ph = n.plate(patina, 6.0, "h")
    pc = n.mix(pc, n.scale(pc, 0.6), n.ss(fine, 0.55, 0.3))
    c = n.mix(c, pc, p); r = n.mixf(r, 0.88, p); mt = n.mul(1.0, n.inv(n.mul(p, 0.95 if not rust else 0.9)))
    ht = n.add(n.mul(n.sub(h, 0.5), 0.00005), n.add(n.mul(p, n.add(0.00012, n.mul(n.sub(ph, 0.5), 0.0009 if rust else 0.00045))), n.mul(n.sub(mid, 0.5), 0.00035)))
    c, r, ht, mt = overlays(n, c, r, ht, algae, silt, dirt, metal=mt, seed=seed, dirtcol=srgb("#2a2419"))
    return n.finish(c, r, mt, ht)


def rope_mat(name="rope", tint="#9c8258", algae=0.55, seed=0, dirt=1.0):
    n = N(name)
    f = n.noise(1, 4, 0.65, vec=n.pc, stretch=(1500, 1500, 260), seed=seed); mid = n.noise(150, 4, 0.6, seed=seed + 1)
    c = n.mix(n.scale(srgb(tint), 0.38), srgb(tint), n.ss(f, 0.3, 0.68)); c = n.mix(c, n.scale(c, 0.55), n.ss(mid, 0.5, 0.75))
    c, r, ht, _ = overlays(n, c, 0.92, n.mul(n.sub(f, 0.5), 0.0005), algae, 0.5, dirt, seed=seed, aod=0.005)
    return n.finish(c, r, 0.0, ht)


def rope(P, r, closed=False, strands=3, pitch=None, per=10, ends=0.0):
    """Laid rope along a polyline: three twisted strands in one watertight mesh each. Returns a merged Mesh with pc along the lay."""
    pitch = pitch or r * 7.5
    P = resample(P, r * 0.55); T, Nn, B = frames(P, closed=closed)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    turns = 2 * np.pi * L / pitch
    if closed:
        turns = turns * (round(turns[-1] / (2 * np.pi)) * 2 * np.pi / turns[-1])
    out = []
    for k in range(strands):
        a = turns + 2 * np.pi * k / strands
        C = P + (Nn * np.cos(a)[:, None] + B * np.sin(a)[:, None]) * r * 0.52
        out.append(sweep(C, circle(r * 0.56, per), closed=closed))
    m = merge(out)
    return m


def tube_low(P, r, k=6, closed=False, step=None):
    """Light stand-in used as the low poly for ropes, bars and rings."""
    P = resample(P, step or r * 2.2)
    return sweep(P, circle(r, k), closed=closed, attr=False)


def plank(L, w, t, seed=0, vox=0.00045, rot_ends=0.0, checks=2, nails=(), grain=0.00028, wear_=0.9, chips=6, ends=(True, True)):
    """Sawn plank, length along Z, width X, thickness Y, with raised grain, end checks, broken corners and nail holes."""
    rng = np.random.default_rng(seed + 400)
    s = SDF.of(box(w, t, L), vox, pad=0.0)
    if rot_ends:
        for sgn in [q for q, e in zip((-1, 1), ends) if e]:
            s.cut((rng.uniform(-0.3, 0.3) * w, 0, sgn * (L / 2 - rot_ends * rng.uniform(0.2, 0.9))), (rng.uniform(-0.55, 0.55), rng.uniform(-0.3, 0.3), sgn), rot_ends * 0.5, 0.9 / w * 1.2, seed + 3 + sgn, facet=0.2)
    s.wear(5, wear_, 70, seed + 5, lo=-0.5, hi=0.3)
    if chips:
        s.chip(chips, (0.0010, 0.0042), seed + 6, mark="brk", power=2)
    ck = [(rng.uniform(-0.4, 0.4) * w, rng.choice([-1, 1]), rng.uniform(0.12, 0.45) * L, rng.uniform(0.0004, 0.0010)) for _ in range(checks)]

    def f(P):
        d = grain * (fbm(P, (650, 650, 22), 3, seed + 7) + 0.7 * fbm(P, (190, 190, 7), 3, seed + 8)) - 0.0004
        for x0, sg, ln, wd in ck:
            z = L / 2 - P[:, 2] * sg
            x = x0 + 0.0016 * np.sin(P[:, 2] * 90 + x0 * 900) + 0.0008 * np.sin(P[:, 2] * 260)
            q = np.clip(1 - z / ln, 0, 1)
            d = d - 0.0022 * q ** 0.5 * (1 - smoothstep(np.abs(P[:, 0] - x), wd * 0.3 * q, wd * (0.6 + q)))
        for nx, nz in nails:
            d = d - 0.0016 * (1 - smoothstep(np.hypot(P[:, 0] - nx, P[:, 2] - nz), 0.0006, 0.0011))
        return d
    s.displace(f)
    m = s.finish(broad=12); m.lod = plank_lod(L - rot_ends * 0.5 * sum(ends), w - 0.0006, t - 0.0006)
    return local(m)


def plank_lod(L, w, t):
    """Bendable box with a few segments along Z: the LOD1 stand-in of a plank."""
    n = min(max(round(L / 0.070), 1), 5); z = np.linspace(-L / 2, L / 2, n + 1); c = np.array([(-1, -1), (1, -1), (1, 1), (-1, 1)]) * [w / 2, t / 2]
    V = np.concatenate([np.c_[c, np.full(4, q)] for q in z]); k = np.arange(4); Q = [[i * 4 + a, i * 4 + (a + 1) % 4, i * 4 + 4 + (a + 1) % 4, i * 4 + 4 + a] for i in range(n) for a in k] + [[3, 2, 1, 0], [n * 4, n * 4 + 1, n * 4 + 2, n * 4 + 3]]
    return Mesh(V, Q).outward()


def studs(pts, normals, r, h=None):
    """Hand-forged nail heads: slightly faceted domes."""
    out = []
    for i, (p, n) in enumerate(zip(np.atleast_2d(pts), np.atleast_2d(normals))):
        n = unit(n); x = unit(np.cross(n, [0.31, 0.77, 0.55])); M = np.stack([x, np.cross(n, x), n], 1); h_ = h or r * 0.6
        out.append(lathe([(0, -r * 0.4), (r, -r * 0.4), (r, h_ * 0.15), (r * 0.8, h_ * 0.62), (r * 0.42, h_), (0, h_)], 7).xf(rot("z", i * 23)).xf(M, p))
    return out
