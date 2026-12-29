"""Carrara and travertine architecture: broken column, arch ruin, steps, temple ruin."""
import math
import numpy as np
from geo import *
from geo import _h
from mats import N, overlays, srgb
from pipeline import Part


# ------------------------------------------------------------------ materials
def marble(name="marble", algae=0.45, silt=0.6, dirt=0.75, tile=5.5, seed=0):
    n = N(name)
    c = n.plate("carrara-marble", tile); h = n.plate("carrara-marble", tile, "h")
    big = n.noise(14, 4, 0.55, 0.6, seed=seed + 3); mid = n.noise(70, 5, 0.6, seed=seed + 4); fine = n.noise(1500, 3, 0.7, seed=seed + 5)
    c = n.mix(c, n.mix(c, srgb("#f1e9d8"), 1.0, "MULTIPLY"), n.ss(big, 0.3, 0.7, 0.35, 1.0))
    c = n.mix(c, n.mix(c, srgb("#c79f68"), 1.0, "MULTIPLY"), n.mul(n.ss(n.add(n.mul(big, 0.7), n.mul(mid, 0.45)), 0.58, 0.8), 0.42))  # iron stain
    brk = n.attr("brk"); edge = n.sat(n.add(n.attr("edge"), n.mul(n.attr("edge2"), 0.6)))
    fresh = n.mix(srgb("#dcdad2"), srgb("#bdb9ae"), n.ss(fine, 0.35, 0.65))
    c = n.mix(c, fresh, n.mul(brk, 0.55))
    c = n.mix(c, n.hsv(c, 0.5, 0.8, 1.1), n.mul(edge, 0.6))
    r = n.add(0.5, n.add(n.mul(n.sub(mid, 0.5), 0.5), n.mul(brk, 0.25)))
    ht = n.add(n.mul(n.sub(h, 0.5), 0.00006), n.add(n.mul(n.sub(fine, 0.5), 0.00010), n.mul(n.sub(mid, 0.5), 0.0007)))
    ht = n.add(ht, n.mul(brk, n.mul(n.sub(n.noise(700, 4, 0.7, seed=seed + 9), 0.5), 0.0009)))
    c, r, ht, _ = overlays(n, c, r, ht, algae, silt, dirt, seed=seed)
    return n.finish(c, r, 0.0, ht)


def travertine(name="travertine", algae=0.42, silt=0.6, dirt=0.8, tile=6.0, seed=0):
    n = N(name)
    c = n.plate("travertine", tile); h = n.plate("travertine", tile, "h")
    big = n.noise(16, 4, 0.55, 0.5, seed=seed + 3); mid = n.noise(90, 5, 0.6, seed=seed + 4); fine = n.noise(1300, 3, 0.7, seed=seed + 5)
    c = n.mix(c, n.mix(c, srgb("#d8bd92"), 1.0, "MULTIPLY"), n.ss(big, 0.35, 0.7, 0.15, 0.8))
    c = n.mix(c, n.mix(c, srgb("#9c9284"), 1.0, "MULTIPLY"), n.mul(n.ss(n.add(n.mul(big, 0.6), n.mul(mid, 0.5)), 0.56, 0.78), 0.5))
    c = n.mix(c, n.hsv(c, 0.5, 0.85, 1.12), n.mul(n.attr("edge"), 0.6))
    c = n.mix(c, n.mix(srgb("#e6d9c0"), srgb("#c9b592"), n.ss(fine, 0.35, 0.65)), n.mul(n.attr("brk"), 0.45))
    pit = n.ss(h, 0.34, 0.08)
    c = n.mix(c, srgb("#5a4a35"), n.mul(pit, 0.55))
    r = n.add(0.72, n.mul(n.sub(mid, 0.5), 0.3))
    ht = n.add(n.mul(n.m("MINIMUM", n.sub(h, 0.45), 0.0), 0.0016), n.add(n.mul(n.sub(fine, 0.5), 0.00014), n.mul(n.sub(mid, 0.5), 0.0006)))
    c, r, ht, _ = overlays(n, c, r, ht, algae, silt, dirt, seed=seed)
    return n.finish(c, r, 0.0, ht)


# ------------------------------------------------------------------ classical vocabulary
def arc(c, r, a0, a1, k=10):
    a = np.radians(np.linspace(a0, a1, k)); return [(c[0] + r * math.cos(x), c[1] + r * math.sin(x)) for x in a]


def fluted(r0, r1, z0, z1, n=20, width=0.80, depth=0.55, entasis=0.012, ends=(True, True), per=16, dz=0.0005):
    """Shaft with round-ended flutes separated by flat fillets."""
    nz = int((z1 - z0) / dz) + 1; na = n * per
    z = np.linspace(z0, z1, nz); t = (z - z0) / (z1 - z0)
    R = r0 + (r1 - r0) * t + r0 * entasis * np.sin(np.pi * t)
    a = np.linspace(0, 2 * np.pi, na, endpoint=False)
    u = ((a * n / (2 * np.pi)) % 1.0 - 0.5)[:, None]
    pitch = 2 * np.pi * R / n; w = pitch * width / 2
    s = u * pitch
    over = np.zeros(nz)
    if ends[0]: over = np.maximum(over, (z0 + w * 1.6) - z)
    if ends[1]: over = np.maximum(over, z - (z1 - w * 1.6))
    d = np.sqrt(np.maximum(w ** 2 - s ** 2 - np.maximum(over, 0) ** 2, 0)) * depth * 2 * 0.62
    r = R - d
    V = np.stack([np.cos(a)[:, None] * r, np.sin(a)[:, None] * r, np.broadcast_to(z, r.shape)], -1)
    V = V.reshape(-1, 3); Q = grid_faces(na, nz, True)
    i = np.arange(na); j = (i + 1) % na; k = len(V)
    V = np.concatenate([V, [[0, 0, z0], [0, 0, z1]]])
    T = np.concatenate([np.stack([j * nz, i * nz, np.full(na, k)], 1), np.stack([i * nz + nz - 1, j * nz + nz - 1, np.full(na, k + 1)], 1)])
    return Mesh(V, Q, T).outward()


def attic_base(r, z0, h):
    """Torus, scotia, torus on an axis; returns lathe profile up to shaft radius r at z0 + h."""
    H = h; p = [(0, z0)]
    t1 = H * 0.17; R1 = r * 1.42
    p += arc((R1 - t1, z0 + t1), t1, -90, 90, 16)
    z = z0 + 2 * t1
    p += [(R1 - t1 * 1.05, z), (R1 - t1 * 1.05, z + H * 0.05)]
    z += H * 0.05
    sc = H * 0.13
    p += [(R1 - t1 * 1.05 - sc * 1.0 - sc * 0.75 * math.sin(a), z + sc - sc * math.cos(a)) for a in np.linspace(0.05, np.pi - 0.05, 12)]
    z += 2 * sc
    p += [(R1 - t1 * 1.05 - sc * 0.72, z), (R1 - t1 * 1.05 - sc * 0.72, z + H * 0.04)]
    z += H * 0.04
    t2 = H * 0.115; R2 = r * 1.2
    p += arc((R2 - t2, z + t2), t2, -90, 90, 14)
    z += 2 * t2
    p += [(r * 1.09, z), (r * 1.09, z + H * 0.05)]
    z += H * 0.05
    e = z0 + H - z
    p += [(r + r * 0.09 * (1 - math.sin(a)), z + e * (1 - math.cos(a))) for a in np.linspace(0, np.pi / 2, 8)]
    p += [(0, z0 + H)]
    return p


def rubble(sizes, spots, mat, seed, vox=0.0005, share=0.05, sink=0.35, strata=None):
    """Angular broken lumps scattered on the bed."""
    out = []; rng = np.random.default_rng(seed)
    for i, (sz, (x, y)) in enumerate(zip(sizes, spots)):
        d = sz * rng.uniform([0.9, 0.65, 0.5], [1.2, 0.95, 0.75])
        s = SDF.of(box(*d), vox)
        for k in range(5):
            n = unit(rng.normal(size=3)); s.cut(n * sz * rng.uniform(0.28, 0.42), n, sz * 0.05, 1.6 / sz, seed + i * 7 + k)
        s.wear(4, 0.8, 1.5 / sz, seed + i)
        m = s.finish(broad=12)
        R = euler(rng.uniform(-25, 25), rng.uniform(-25, 25), rng.uniform(0, 360))
        m.at["pn"] = m.normals(); m.xf(R); m.xf(t=(x, y, -m.V[:, 2].min() - d[2] * sink))
        out.append(Part(m, mat, share * (sz / 0.02), seed=seed + i, name=f"rubble{i}"))
    return out


def ionic_volute(r=0.0135, turns=2.6, w=0.0026):
    """Spiral band as a swept half-round in the XZ plane, centred on the origin, spiralling to an eye."""
    t = np.linspace(0, turns * 2 * np.pi, 220)
    R = r * np.exp(-0.165 * t)
    P = np.stack([np.cos(t) * R, np.zeros_like(t), np.sin(t) * R], 1)
    m = sweep(P, round_rect(1, 1, 0.3, 4), np.stack([np.full_like(t, w * 1.3), w * (R / r) ** 0.75 * 1.05], 1), up=(0, 1, 0), attr=False)
    eye = ellipsoid((r * 0.17, w * 0.9, r * 0.17), 24, 12)
    return m, eye


def ionic_capital(r=0.0275):
    """Ionic capital, base on z = 0, facing -Y. Returns a list of closed meshes."""
    ms = []
    # Astragal and echinus with egg and dart.
    ms.append(lathe([(0, 0), (r * 0.98, 0)] + arc((r * 1.0, 0.0016), 0.0016, -90, 90, 8) + [(r * 0.99, 0.0036), (r * 1.02, 0.0042)] + arc((r * 1.02, 0.0105), 0.0063, -70, 60, 10) + [(r * 1.05, 0.0165), (0, 0.0165)], 200))
    for k in range(20):
        a = 2 * np.pi * k / 20
        e = ellipsoid((0.0029, 0.0027, 0.0048), 24, 14).xf(rot("x", -18)).xf(rot("z", math.degrees(a) - 90 + 180), (0, 0, 0))
        e.xf(t=(math.cos(a) * r * 1.19, math.sin(a) * r * 1.19, 0.0098)); ms.append(e)
        b = a + np.pi / 20
        ms.append(box(0.0010, 0.0011, 0.0085).xf(rot("x", -18)).xf(rot("z", math.degrees(b) + 90), (math.cos(b) * r * 1.165, math.sin(b) * r * 1.165, 0.0095)))
    # Cushions joining front and back volutes, waisted in the middle.
    R = 0.0142; D = r * 1.12
    for sx in (-1, 1):
        y = np.linspace(-D, D, 60); w = R * (0.72 + 0.28 * np.abs(y / D) ** 1.5) * 0.93
        prof = np.stack([w, y], 1); prof = np.concatenate([[[0, -D]], prof, [[0, D]]])
        c = lathe(prof, 96).xf(rot("x", 90)); c.xf(t=(sx * r * 1.32, 0, 0.0085)); ms.append(c.outward())
        for yb in (-0.006, 0, 0.006):
            ms.append(lathe([(0, -0.0011)] + arc((R * 0.70, 0), 0.0012, -90, 90, 8) + [(0, 0.0011)], 72).xf(rot("x", 90), (sx * r * 1.32, yb, 0.0085)))
        for sy in (-1, 1):
            v, eye = ionic_volute(R)
            for q in (v, eye):
                q.xf(rot("y", 90 if sx > 0 else 90)); q.xf(scale=(sx, sy, 1)); q.xf(t=(sx * r * 1.32, sy * (D + 0.0002), 0.0085)); ms.append(q.outward())
    # Canalis band linking the volutes.
    for sy in (-1, 1):
        x = np.linspace(-r * 1.32, r * 1.32, 40); z = 0.0215 - 0.0022 * np.cos(x / (r * 1.32) * np.pi / 2)
        for dz_, w in ((0.0008, 0.0022), (-0.0052, 0.0017)):
            ms.append(sweep(np.stack([x, np.full_like(x, sy * (D + 0.0004)), z + dz_], 1), round_rect(w, 0.0034, 0.0006, 4), up=(0, 0, 1), attr=False))
    ms.append(box(r * 2.6, 2 * D * 0.99, 0.0095, (0, 0, 0.0172)))
    # Abacus with a cyma edge.
    a0 = r * 1.22
    for k, (w, z0, z1) in enumerate(((a0 * 1.02, 0.0215, 0.0232), (a0 * 1.07, 0.0232, 0.0246), (a0 * 1.12, 0.0246, 0.0262), (a0 * 1.16, 0.0262, 0.0292))):
        ms.append(box(2 * w, 2 * w * 0.98, z1 - z0 + 0.0002, (0, 0, (z0 + z1) / 2)))
    return ms


# ------------------------------------------------------------------ assets
def broken_marble_column():
    M = marble("marble", 0.5, 0.65, 0.85, seed=1)
    r = 0.0275
    base = lathe(attic_base(r, 0.008, 0.034), 320)
    shaft = fluted(r, r * 0.9, 0.0415, 0.29, 20)
    s = SDF.of([box(0.086, 0.086, 0.022, (0, 0, -0.002)), base, shaft], 0.00042)
    s.cut((0.0, 0, 0.214), (0.42, 0.10, 0.86), 0.0055, 60, 3)
    s.cut((-0.010, 0.0, 0.220), (-0.62, 0.15, 0.7), 0.004, 80, 8)
    s.cut((0.041, -0.040, 0.002), (0.72, -0.69, 0.02), 0.003, 90, 5)   # broken plinth corner
    # One flute arris spalled away in a long scar, plus general loss near the foot.
    s.cut((0.0215, -0.0165, 0.105), (0.77, -0.6, 0.12), 0.0016, 70, 17, bowl=-14)
    s.despike(); s.wear(5, 0.8, 70, 2)
    s.chip(40, (0.0014, 0.0065), 4, power=2.8)
    s.chip(34, (0.002, 0.006), 14, region=lambda P: P[:, 2] < 0.03)
    s.displace(lambda P: -0.0009 * smoothstep(fbm(P * [1, 1, 0.5], 60, 4, 21), 0.22, 0.5) + 0.00022 * fbm(P, 300, 3, 6))
    parts = [Part(s.finish(), M, 4.6, seed=1, offset=(0, 0, 0))]
    # Fallen drum.
    d = SDF.of(fluted(r * 0.93, r * 0.88, -0.045, 0.045, 20, ends=(False, False)), 0.00042)
    d.cut((0, 0, 0.030), (0.35, 0.2, 0.9), 0.0045, 70, 31)
    d.cut((0, 0, -0.036), (-0.2, 0.3, -0.93), 0.0045, 70, 37)
    d.despike(); d.wear(5, 0.8, 70, 5); d.chip(30, (0.0016, 0.007), 6)
    d.displace(lambda P: -0.0009 * smoothstep(fbm(P, 60, 4, 41), 0.2, 0.5) + 0.00022 * fbm(P, 300, 3, 7))
    m = d.finish(); m.at["pn"] = m.normals()
    m.xf(rot("x", 90)).xf(rot("y", 14)).xf(rot("z", 58), (0.074, -0.020, 0.0165))
    parts.append(Part(m, M, 2.0, seed=2))
    # Ionic capital fragment, slumped against the plinth with its volute towards the viewer.
    c = SDF.of(ionic_capital(r * 0.95), 0.0004)
    c.cut((0.020, 0.0, 0.012), (0.85, 0.35, 0.15), 0.004, 90, 51)
    c.wear(3, 0.75, 90, 9); c.chip(22, (0.0010, 0.0030), 11)
    c.displace(lambda P: 0.0002 * fbm(P, 300, 3, 8))
    m = c.finish(); m.at["pn"] = m.normals()
    m.xf(t=(0.010, 0, -0.014)).xf(rot("y", -34)).xf(rot("x", -20)).xf(rot("z", -16)).xf(t=(-0.066, -0.040, 0.0215))
    parts.append(Part(m, M, 4.2, seed=3))
    parts += rubble([0.017, 0.013, 0.010, 0.012, 0.008, 0.007], [(0.030, -0.062), (0.050, -0.070), (-0.018, -0.070), (0.034, 0.055), (0.012, -0.056), (0.041, -0.056)], M, 60)
    return parts


def local(m):
    """Freeze texture normals before a part is moved, so plates stay glued to it."""
    m.at["pn"] = m.normals(); return m


CORNICE = [(0, 0), (0.0012, 0.0002), (0.0012, 0.0022), (0.0024, 0.0034), (0.0040, 0.0044), (0.0046, 0.0052), (0.0046, 0.0060), (0.0092, 0.0062), (0.0092, 0.0102),
           (0.0099, 0.0104), (0.0104, 0.0114), (0.0121, 0.0133), (0.0141, 0.0146), (0.0150, 0.0160), (0.0151, 0.0178)]


def marble_arch_ruin():
    M = marble("marble", 0.52, 0.65, 0.85, seed=2)
    ri, ro, zs, w, dp = 0.060, 0.090, 0.128, 0.058, 0.074     # intrados, extrados, springing, pier width, depth
    xc = ri + w / 2
    parts = []
    for sx in (-1, 1):
        ms = [box(w, dp, zs + 0.012, (sx * xc, 0, (zs - 0.012) / 2)),
              mould_rect([(0.0065, -0.012), (0.0065, 0.012), (0.0052, 0.0126)] + [(0.0052 + 0.0022 * math.sin(a), 0.0148 - 0.0022 * math.cos(a)) for a in np.linspace(0.2, 2.9, 8)] +
                         [(0.0044, 0.0172), (0.0028, 0.0186), (0.0010, 0.0204), (0.0, 0.0222)], w / 2, dp / 2).xf(t=(sx * xc, 0, 0)),
              mould_rect([(0, zs - 0.0135), (0.0012, zs - 0.0130), (0.0012, zs - 0.0108), (0.0022, zs - 0.0098), (0.0040, zs - 0.0080), (0.0052, zs - 0.0060), (0.0052, zs - 0.0048),
                          (0.0064, zs - 0.0046), (0.0064, zs - 0.0002)], w / 2, dp / 2).xf(t=(sx * xc, 0, 0))]
        s = SDF.of(ms, 0.0005)
        # Sunk panel on the pier face.
        for sy in (-1, 1):
            s.sub(mould_rect([(0, -0.0024), (0.0, 0.0006), (0.0022, 0.0030), (0.0022, 0.006)], w / 2 - 0.013, 0.033).xf(rot("x", 90 if sy < 0 else -90), (sx * xc, sy * dp / 2, 0.069)))
        s.displace(ashlar(0.0348, 0.046, 3 + sx, 0.0222 - 0.0348, jitter=0.0004, y_joint=False, x0=sx * xc))
        if sx > 0:
            s.cut((xc + w / 2 + 0.002, -dp / 2, 0.060), (0.86, -0.46, 0.2), 0.0035, 70, 71, bowl=-14)
        s.cut((sx * (xc - w / 2 - 0.004), -dp / 2 - 0.004, 0.006), (-sx * 0.7, -0.7, 0.05), 0.003, 90, 75 + sx)
        s.despike(); s.wear(5, 0.85, 60, 20 + sx); s.chip(60, (0.0016, 0.0085), 22 + sx, power=2.6)
        s.displace(lambda P: -0.0007 * smoothstep(fbm(P, 55, 4, 24), 0.2, 0.5) + 0.00022 * fbm(P, 300, 3, 25))
        parts.append(Part(s.finish(), M, 2.6, seed=10, offset=(0.1, 0.2, 0.05 * sx)))
    # Arch ring, spandrels and entablature in one block above the imposts.
    H = 0.262; X = xc + w / 2
    top = [box(2 * X, dp * 0.94, H - 0.030 - zs, (0, 0, (H - 0.030 + zs) / 2)),
           mould_rect([(0.0, H - 0.036), (0.0014, H - 0.0355), (0.0014, H - 0.0285), (0.0030, H - 0.0280), (0.0030, H - 0.0205), (0.0044, H - 0.0195), (0.0044, H - 0.0178)], X, dp * 0.47),
           mould_rect([(o, z + H - 0.0178) for o, z in CORNICE], X, dp * 0.47)]
    nd = 33
    for i in range(nd):
        x = -X + 2 * X * (i + 0.5) / nd
        for sy in (-1, 1):
            top.append(box(0.0052, 0.0062, 0.0052, (x, sy * (dp * 0.47 + 0.0030), H - 0.0150)))
    for j in range(8):
        for sx in (-1, 1):
            top.append(box(0.0062, 0.0052, 0.0052, (sx * (X + 0.0030), -dp * 0.47 + dp * 0.94 * (j + 0.5) / 8, H - 0.0150)))
    s = SDF.of(top, 0.0005, pad=0.002)
    # Archivolt: a turned ring with three fasciae and a bead, then the opening is cut through.
    f = dp * 0.47
    ring = [(ri - 0.004, -f - 0.0014), (ri + 0.0085, -f - 0.0014), (ri + 0.0087, -f - 0.0026), (ri + 0.0175, -f - 0.0026), (ri + 0.0178, -f - 0.0038), (ri + 0.0245, -f - 0.0038)] + \
           [(ri + 0.0270 + 0.0022 * math.cos(a), -f - 0.0040 - 0.0022 * math.sin(a)) for a in np.linspace(np.pi, 0, 8)] + [(ro + 0.001, -f - 0.001)]
    ring = ring + [(r, -y) for r, y in ring[::-1]]
    s.add(lathe(ring, 360, True).xf(rot("x", -90), (0, 0, zs)))
    s.a[s.slab((-1, -1, -1), (1, 1, zs))] = s.B
    s.sub(lathe([(0, -0.1), (ri, -0.1), (ri, 0.1), (0, 0.1)], 360).xf(rot("x", 90), (0, 0, zs)))
    nv = 13

    def joints(P):
        """Voussoir joints on the ring, coursed ashlar on the spandrels."""
        x, z = P[:, 0], P[:, 2] - zs
        r = np.hypot(x, z); a = np.arctan2(z, x) / np.pi * nv; k = np.floor(a)
        d = np.minimum(a - k, 1 - a + k) * np.pi / nv * r
        on = r < ro + 0.0004
        v = (_h(k, 31) - 0.5) * 0.0011 - 0.0014 * (1 - smoothstep(d, 0.0003, 0.0014)) - 0.0012 * (1 - smoothstep(np.abs(r - ro - 0.0006), 0.0003, 0.0012))
        w_ = ashlar(0.0245, 0.052, 34, zs, jitter=0.0005, y_joint=False)(P)
        return np.where(on, v, np.where(P[:, 2] < H - 0.036, w_, -0.0012 * (1 - smoothstep(np.abs((P[:, 0] + 0.013) / 0.062 % 1 - 0.5) * 0.062, 0.0003, 0.0012))))
    s.displace(joints)
    # Keystone with a scrolled console.
    key = prism([(-0.0088, zs + ri - 0.0030), (0.0088, zs + ri - 0.0030), (0.0125, H - 0.0345), (-0.0125, H - 0.0345)], -0.0085, dp * 0.94 + 0.0085).xf(rot("x", 90), (0, dp * 0.47, 0))
    s.add(key.outward(), 0.0006)
    for sy in (-1, 1):
        for gx in (-0.0050, 0, 0.0050):
            pth = [(gx * 0.8, sy * (f + 0.0086), zs + ri + 0.004), (gx * 1.1, sy * (f + 0.0088), H - 0.043)]
            s.sub(sweep(resample(pth, 0.001), circle(0.0014, 12), attr=False), 0.0005)
        s.add(lathe([(0, -0.0095), (0.0030, -0.0095), (0.0030, 0.0095), (0, 0.0095)], 40).xf(rot("y", 90), (0, sy * (f + 0.0092), zs + ri + 0.0015)), 0.0008)
        s.add(lathe([(0, -0.0130), (0.0042, -0.0130), (0.0042, 0.0130), (0, 0.0130)], 40).xf(rot("y", 90), (0, sy * (f + 0.0088), H - 0.0385)), 0.0008)
    # Roundel with a rosette on each spandrel.
    for sx in (-1, 1):
        c = (sx * 0.0905, -f, zs + 0.066); R = 0.0128
        s.add(lathe([(0, -0.003), (R, -0.003)] + arc((R, 0.0012), 0.0016, -60, 160, 10) + [(R - 0.0026, 0.0006), (0, 0.0002)], 96).xf(rot("x", 90), c), 0.0004)
        for ring_, (n_, rr, ln) in enumerate(((8, 0.0058, 0.0048), (6, 0.0030, 0.0032))):
            for q in range(n_):
                a = 360 * (q + 0.5 * ring_) / n_
                s.add(ellipsoid((ln, ln * 0.52, 0.0018 + 0.0008 * ring_), 20, 12).xf(rot("y", -16), (rr, 0, 0.0014 + ring_ * 0.0008)).xf(rot("z", a)).xf(rot("x", 90), c), 0.0003)
        s.add(ellipsoid((0.0018, 0.0018, 0.0022), 16, 10).xf(t=(0, 0, 0.0028)).xf(rot("x", 90), c))
    # Collapse: the right end of the entablature and spandrel has fallen.
    s.cut((0.050, 0.0, 0.236), (0.72, -0.10, 0.68), 0.0075, 45, 41)
    s.cut((0.112, 0.0, 0.200), (0.98, -0.12, 0.15), 0.0060, 50, 43)
    s.cut((-0.118, -0.036, 0.262), (-0.70, -0.42, 0.62), 0.0045, 70, 47)
    s.despike(); s.wear(4, 0.85, 60, 45); s.chip(110, (0.0014, 0.0085), 46, power=2.8)
    s.displace(lambda P: -0.0007 * smoothstep(fbm(P, 55, 4, 48), 0.2, 0.5) + 0.00022 * fbm(P, 300, 3, 49))
    parts.append(Part(s.finish(), M, 6.4, seed=11, offset=(0.1, 0.2, 0)).xf(t=(0, 0, -0.0011)))
    # Fallen cornice block beside the right pier.
    c = SDF.of([box(0.034, 0.034, 0.030, (0, 0, -0.012)), mould_rect(CORNICE, 0.017, 0.017)] + [box(0.0052, 0.0062, 0.0052, (x, -0.0200, 0.0028)) for x in (-0.0122, -0.0041, 0.0041, 0.0122)], 0.0005)
    c.cut((0.012, 0, 0), (0.9, 0.2, 0.3), 0.004, 80, 61); c.cut((-0.016, 0.004, -0.008), (-0.8, 0.3, -0.5), 0.004, 80, 63)
    c.despike(); c.wear(5, 0.85, 60, 64); c.chip(20, (0.0016, 0.006), 65); c.displace(lambda P: 0.00025 * fbm(P, 280, 3, 66))
    parts.append(Part(local(c.finish()), M, 1.3, seed=12).xf(euler(28, 18, -32), (0.092, -0.066, 0.014)))
    parts += rubble([0.020, 0.014, 0.011, 0.016, 0.009, 0.012], [(0.058, -0.058), (0.040, -0.050), (0.120, -0.058), (0.060, 0.050), (0.028, -0.034), (0.118, 0.052)], M, 80, share=0.10)
    return parts


def marble_steps():
    M = marble("marble", 0.55, 0.75, 0.9, seed=5)
    W, n, tr, ri = 0.170, 5, 0.0275, 0.0205
    parts = []
    D = n * tr
    ms = []
    for i in range(n):
        y0, y1 = -D / 2 + i * tr, D / 2 + 0.004
        z0, z1 = i * ri - (0.012 if i == 0 else 0.001), (i + 1) * ri
        # Nosing: square fillet over a rounded lip.
        ms.append(box(W, y1 - y0, z1 - z0, (0, (y0 + y1) / 2, (z0 + z1) / 2)))
        ms.append(sweep([(-W / 2, y0 - 0.0008, z1 - 0.0040), (W / 2, y0 - 0.0008, z1 - 0.0040)], circle(0.0030, 24), attr=False))
        ms.append(box(W, 0.004, 0.0014, (0, y0 - 0.0022, z1 - 0.0007)))
    s = SDF.of(ms, 0.0005)

    def joints(P):
        i = np.clip(np.floor(P[:, 2] / ri - 1e-4), 0, n - 1)
        u = P[:, 0] / 0.062 + _h(i, 6) * 1.0; k = np.floor(u)
        d = np.minimum(u - k, 1 - u + k) * 0.062
        hz = np.abs(P[:, 2] - np.round(P[:, 2] / ri) * ri)
        fr = smoothstep((P[:, 1] + D / 2) % tr, tr * 0.35, 0.0)  # bed joints only read on the risers
        # Centuries of feet: each tread dished in the middle.
        dish = 0.0030 * np.exp(-((P[:, 0] - 0.008 * np.sin(i * 2.1)) / 0.038) ** 2)
        return (_h(i * 5 + k, 8) - 0.5) * 0.0010 - 0.0015 * (1 - smoothstep(d, 0.0004, 0.0017)) - dish - 0.0008 * fr * (1 - smoothstep(hz, 0.0003, 0.0011)) * 0
    s.displace(joints)
    s.cut((W / 2 - 0.004, -D / 2 + 0.004, 0.012), (0.75, -0.55, 0.36), 0.0045, 70, 11)
    s.cut((-0.050, -D / 2 + tr * 2 - 0.002, ri * 3), (-0.25, -0.75, 0.6), 0.0030, 80, 13, bowl=-20)
    s.cut((0.045, -D / 2 + tr * 3 - 0.001, ri * 4), (0.2, -0.75, 0.62), 0.0026, 80, 15, bowl=-22)
    s.despike(); s.wear(6, 0.9, 55, 17); s.chip(90, (0.0016, 0.0085), 18, power=2.4)
    s.displace(lambda P: -0.0006 * smoothstep(fbm(P, 60, 4, 19), 0.2, 0.5) + 0.0002 * fbm(P, 300, 3, 20))
    parts.append(Part(s.finish(), M, 5, seed=20))
    # Cheek walls: moulded pedestal at the foot, coping rising behind.
    for sx in (-1, 1):
        x = sx * (W / 2 + 0.0135); hw = 0.0135
        ped = mould_rect([(0.0035, -0.012), (0.0035, 0.0070), (0.0022, 0.0078), (0.0030, 0.0092), (0.0022, 0.0108), (0.0008, 0.0118), (0, 0.0135), (0, 0.0440), (0.0010, 0.0445), (0.0010, 0.0460),
                          (0.0030, 0.0480), (0.0042, 0.0492), (0.0042, 0.0530), (0.0030, 0.0536)], hw, 0.0150).xf(t=(x, -D / 2 + 0.006, 0))
        wall = [ped]
        poly = [(-D / 2 + 0.018, -0.012), (D / 2 + 0.004, -0.012), (D / 2 + 0.004, n * ri + 0.020), (D / 2 - 0.016, n * ri + 0.020), (-D / 2 + 0.018, 0.047)]
        wall.append(prism(poly, -hw * 0.82, hw * 0.82).xf(np.array([[0, 0, 1], [1, 0, 0], [0, 1, 0]]), (x, 0, 0)).outward())
        a, b = np.array([x, -D / 2 + 0.014, 0.0455]), np.array([x, D / 2 - 0.016, n * ri + 0.0215])
        wall.append(sweep([a, b], round_rect(0.0062, 2 * hw + 0.004, 0.0016, 4), up=(0, 0, 1), attr=False))
        wall.append(box(2 * hw + 0.004, 0.022, 0.0062, (x, D / 2 - 0.006, n * ri + 0.0212)))
        c = SDF.of(wall, 0.0005)
        c.displace(lambda P: -0.0014 * (1 - smoothstep(np.abs((P[:, 1] + 0.004) / 0.040 % 1 - 0.5) * 0.040, 0.0004, 0.0016)) * (P[:, 1] > -D / 2 + 0.024))
        if sx > 0:
            c.cut((x, 0.020, 0.090), (0.10, -0.30, 0.95), 0.0060, 60, 31)
            c.cut((x + hw, -D / 2 - 0.008, 0.050), (0.7, -0.6, 0.4), 0.0030, 80, 33)
        else:
            c.cut((x - hw, 0.050, 0.118), (-0.6, 0.3, 0.7), 0.0040, 70, 35)
        c.despike(); c.wear(5, 0.85, 60, 37 + sx); c.chip(50, (0.0016, 0.0075), 39 + sx)
        c.displace(lambda P: -0.0006 * smoothstep(fbm(P, 60, 4, 41), 0.2, 0.5) + 0.0002 * fbm(P, 300, 3, 42))
        parts.append(Part(c.finish(), M, 2.2, seed=21 + sx))
    # Finial ball: one still on its pedestal, the other rolled away and chipped.
    for k, (px, py, pz) in enumerate(((-(W / 2 + 0.0135), -D / 2 + 0.006, 0.0530), (0.058, -D / 2 - 0.040, -0.006))):
        prof = [(0, 0), (0.0110, 0), (0.0110, 0.0016)] + arc((0.0090, 0.0030), 0.0014, -90, 90, 8) + [(0.0068, 0.0050), (0.0058, 0.0064), (0.0060, 0.0076)] + arc((0, 0.0200), 0.0140, -62, 90, 40)
        f = SDF.of(lathe(prof, 160), 0.0004)
        if k: f.cut((0.004, 0.002, 0.008), (0.3, 0.3, -0.9), 0.002, 90, 51)
        f.wear(5, 0.8, 70, 52); f.chip(6, (0.002, 0.006), 53 + k); f.displace(lambda P: 0.00025 * fbm(P, 240, 4, 54))
        p = Part(local(f.finish()), M, 0.9, seed=30 + k)
        if k: p.xf(euler(70, 20, 30)); p.xf(t=(0, 0, -p.m.V[:, 2].min()))
        parts.append(p.xf(t=(px, py, pz)))
    parts += rubble([0.014, 0.010, 0.012, 0.008], [(0.092, -D / 2 - 0.024), (0.034, -D / 2 - 0.022), (-0.040, -D / 2 - 0.026), (0.078, -D / 2 - 0.050)], M, 90, share=0.08)
    return parts


def travertine_temple_ruin():
    M = travertine("travertine", 0.5, 0.65, 0.85, seed=7)
    parts = []; vox = 0.0005
    W, D = 0.286, 0.150
    # Crepidoma of three steps, in worn blocks.
    s = SDF.of([box(W, D, 0.026, (0, 0, 0.001)), box(W - 0.018, D - 0.018, 0.013, (0, 0, 0.0195)), box(W - 0.036, D - 0.036, 0.013, (0, 0, 0.0315))], 0.00055)
    zt = 0.038
    s.displace(ashlar(0.0120, 0.050, 3, 0.002, jitter=0.0007, y_joint=False))
    s.displace(lambda P: np.where(P[:, 2] > zt - 0.002, -0.0010 * (1 - smoothstep(np.minimum(np.abs((P[:, 0] / 0.036) % 1 - 0.5) * 0.036, np.abs((P[:, 1] / 0.036) % 1 - 0.5) * 0.036), 0.0003, 0.0014)), 0))
    s.cut((W / 2 - 0.020, -D / 2 + 0.006, 0.020), (0.72, -0.66, 0.22), 0.0060, 55, 5)
    s.cut((-W / 2 + 0.010, D / 2 - 0.016, 0.026), (-0.6, 0.7, 0.4), 0.0050, 60, 7)
    s.despike(); s.wear(6, 0.95, 50, 8); s.chip(90, (0.002, 0.010), 9, power=2.2)
    s.pits((90, 90, 190), 0.0012, 0.34, 10); s.displace(lambda P: 0.0003 * fbm(P * [1, 1, 2.2], 200, 4, 11))
    parts.append(Part(s.finish(), M, 3.2, seed=40))
    r = 0.0142; hc = 0.128; inset = 0.030
    xs = [-W / 2 + inset + k * (W - 2 * inset) / 3 for k in range(4)]; yf, yb = -D / 2 + inset, D / 2 - inset
    # (x, y, broken height or None for a full column)
    cols = [(xs[0], yf, None), (xs[1], yf, None), (xs[2], yf, 0.074), (xs[3], yf, 0.030), (xs[0], yb, None), (xs[1], yb, 0.050), (xs[3], yb, 0.096)]
    rng = np.random.default_rng(5)
    for i, (x, y, h) in enumerate(cols):
        ms = [fluted(r, r * 0.80, zt - 0.001, zt + hc - 0.0125, 16, width=0.94, depth=0.40, entasis=0.03, ends=(False, False), per=20)]
        if h is None:   # Doric capital: necking rings, echinus, abacus.
            z = zt + hc - 0.0125
            ms.append(lathe([(0, z - 0.003), (r * 0.80, z - 0.003), (r * 0.80, z)] + [(r * 0.80 + 0.0009 + 0.0003 * q, z + 0.0006 * q) for q in range(4)] +
                            [(r * 0.84, z + 0.0020), (r * 1.02, z + 0.0040), (r * 1.17, z + 0.0062), (r * 1.20, z + 0.0074), (r * 1.14, z + 0.0082), (0, z + 0.0082)], 160))
            ms.append(box(2 * r * 1.24, 2 * r * 1.24, 0.0052, (0, 0, z + 0.0104)))
        c = SDF.of(ms, 0.00042)
        # Drum joints, each drum turned and shifted a touch.
        zj = zt + np.cumsum(rng.uniform(0.026, 0.040, 5))
        c.displace(lambda P: sum(-0.0012 * (1 - smoothstep(np.abs(P[:, 2] - q), 0.0003, 0.0014)) for q in zj) + 0.0004 * np.sin(np.digitize(P[:, 2], zj) * 2.4 + np.arctan2(P[:, 1], P[:, 0])))
        if h is not None:
            c.cut((0, 0, zt + h), unit((rng.uniform(-0.45, 0.45), rng.uniform(-0.45, 0.1), 0.9)), 0.0038, 95, 60 + i)
        c.despike(); c.wear(5, 0.95, 60, 70 + i); c.chip(26, (0.0016, 0.0075), 80 + i, power=2.0)
        c.displace(lambda P: -0.0013 * smoothstep(fbm(P * [1, 1, 0.7], 55, 4, 90 + i), 0.12, 0.45) + 0.00025 * fbm(P * [1, 1, 2.2], 230, 4, 91))
        c.pits((110, 110, 240), 0.0010, 0.30, 92 + i)
        parts.append(Part(c.finish(), M, 1.55 if h is None else 0.9, seed=41 + i).xf(t=(x, y, 0)))
    # Surviving corner of the entablature: architrave, triglyph frieze, cornice and the springing of the pediment.
    z0 = zt + hc + 0.0004; w = 0.0155
    x0, x1 = xs[0] - w, xs[1] + 0.052; y0, y1 = yf - w, yb + w

    def ent(extra):
        lx, ly = (x0 + x1) / 2, yf; return [box(x1 - x0 + 2 * extra[0], 2 * (w + extra[0]), extra[2] - extra[1], (lx, ly, (extra[1] + extra[2]) / 2)),
                                            box(2 * (w + extra[0]), y1 - y0 + 2 * extra[0], extra[2] - extra[1], (xs[0], (y0 + y1) / 2, (extra[1] + extra[2]) / 2))]
    ms = []
    for o, a, b in ((0, 0, 0.0150), (0.0014, 0.0148, 0.0168), (-0.0006, 0.0166, 0.0330), (0.0014, 0.0328, 0.0346), (0.0055, 0.0344, 0.0362), (0.0068, 0.0360, 0.0394), (0.0078, 0.0392, 0.0408)):
        ms += ent((o, z0 + a, z0 + b))
    pitch = (xs[1] - xs[0]) / 2
    for k in range(-1, 6):
        for q in (-1, 0, 1):   # triglyph bars, guttae below
            ms.append(box(0.0026, 0.0030, 0.0160, (xs[0] + k * pitch + q * 0.0036, yf - w - 0.0002, z0 + 0.0248)))
            ms.append(box(0.0030, 0.0026, 0.0160, (xs[0] - w - 0.0002, yf + k * pitch + q * 0.0036, z0 + 0.0248)))
            ms.append(lathe([(0, 0), (0.0010, 0), (0.0007, 0.0020), (0, 0.0020)], 14).xf(t=(xs[0] + k * pitch + q * 0.0036, yf - w - 0.0008, z0 + 0.0130)))
    slope = 0.27
    ped = prism([(x0 - 0.004, z0 + 0.0405), (x1 + 0.05, z0 + 0.0405), (x1 + 0.05, z0 + 0.0405 + (x1 + 0.054 - x0) * slope), (x0 - 0.004, z0 + 0.0420)], -0.0060, 0.0060).xf(rot("x", 90), (0, yf - w + 0.0100, 0)).outward()
    ms.append(ped)
    a = np.array([x0 - 0.008, yf - w + 0.0070, z0 + 0.0425]); L = x1 + 0.05 - x0
    for off, hh, ww in ((0, 0.0040, 0.0260), (0.0036, 0.0026, 0.0300)):
        ms.append(sweep([a + [0, 0, off], a + [L, 0, L * slope + off]], round_rect(hh, ww, 0.0006, 3), up=(0, 0, 1), attr=False))
    e = SDF.of(ms, vox)
    e.displace(lambda P: -0.0013 * (1 - smoothstep(np.minimum(np.abs((P[:, 0] - xs[0]) / (2 * pitch) % 1 - 0.0) * 2 * pitch, np.abs(P[:, 2] - z0 - 0.0166)), 0.0003, 0.0014)) * (P[:, 0] > xs[0] + 0.02))
    e.cut((xs[1] + 0.026, yf, z0 + 0.020), (0.93, -0.05, 0.35), 0.0075, 50, 101)
    e.cut((xs[0] + 0.052, yf, z0 + 0.058), (0.66, 0.0, 0.75), 0.0060, 55, 103)
    e.cut((xs[0], yb - 0.004, z0 + 0.024), (0.0, 0.86, 0.5), 0.0060, 55, 105)
    e.despike(); e.wear(5, 0.95, 55, 107); e.chip(110, (0.0016, 0.0090), 108, power=2.2)
    e.displace(lambda P: -0.0011 * smoothstep(fbm(P, 50, 4, 109), 0.15, 0.48) + 0.00025 * fbm(P * [1, 1, 2.2], 230, 4, 110)); e.pits((100, 100, 220), 0.0011, 0.32, 111)
    parts.append(Part(e.finish(), M, 4.2, seed=52))
    # Fallen drum and an architrave block on the steps.
    d = SDF.of(fluted(r, r * 0.95, -0.017, 0.017, 16, width=0.94, depth=0.40, ends=(False, False), per=20), 0.00045)
    d.cut((0, 0, 0.013), (0.2, 0.3, 0.9), 0.003, 90, 121); d.despike(); d.wear(5, 0.95, 60, 122); d.chip(22, (0.002, 0.007), 123)
    d.pits((110, 110, 240), 0.0010, 0.3, 124); d.displace(lambda P: -0.0012 * smoothstep(fbm(P, 55, 4, 125), 0.12, 0.45))
    parts.append(Part(local(d.finish()), M, 0.8, seed=53).xf(euler(90, 12, 35), (0.112, -0.090, 0.008)))
    b = SDF.of([box(0.052, 0.026, 0.0150, (0, 0, 0)), box(0.052, 0.0290, 0.0024, (0, 0, 0.0068))], vox)
    b.cut((0.020, 0, 0), (0.9, 0.2, 0.3), 0.005, 70, 131); b.despike(); b.wear(5, 0.95, 60, 132); b.chip(24, (0.002, 0.007), 133); b.pits((110, 110, 240), 0.0010, 0.3, 134)
    parts.append(Part(local(b.finish()), M, 0.7, seed=54).xf(euler(8, -17, 24), (0.050, -0.052, zt + 0.0088)))
    parts += rubble([0.016, 0.012, 0.010, 0.014, 0.009], [(0.080, -0.088), (0.146, -0.062), (0.060, -0.084), (0.020, 0.0), (-0.02, -0.086)], M, 140, share=0.07)
    return parts


ASSETS = {
    "broken-marble-column": (broken_marble_column, {
        "name": "Broken marble column", "category": "ruins", "affectsWater": "raises",
        "materialNote": "Carrara marble. Calcium carbonate dissolves slowly and raises GH, KH and pH, faster in acidic water. Best in hard-water tanks."}),
    "marble-arch-ruin": (marble_arch_ruin, {
        "name": "Marble arch ruin", "category": "ruins", "affectsWater": "raises", "opts": {"clear": [(0, 0, 0.06, 0.05), (0, 0, 0.12, 0.05)]},
        "materialNote": "Carrara marble. Calcium carbonate dissolves slowly and raises GH, KH and pH, faster in acidic water. Best in hard-water tanks."}),
    "marble-steps": (marble_steps, {
        "name": "Worn marble steps", "category": "ruins", "affectsWater": "raises",
        "materialNote": "Carrara marble. Calcium carbonate dissolves slowly and raises GH, KH and pH, faster in acidic water. Best in hard-water tanks."}),
    "travertine-temple-ruin": (travertine_temple_ruin, {
        "name": "Travertine temple ruin", "category": "ruins", "affectsWater": "raises",
        "materialNote": "Travertine, a porous limestone. Raises GH, KH and pH. The open pores hold biofilm that shrimp graze on."}),
}
