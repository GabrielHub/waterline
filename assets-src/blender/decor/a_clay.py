"""Fired clay: plain and painted amphorae, tipped garden pot, glazed stoneware cave, crackled celadon vase."""
import math
import numpy as np
from geo import *
from geo import _h
from common import *
from a_marble import arc


# ------------------------------------------------------------------ materials
def terracotta(name="terracotta", tile=6.5, tint="#eddcc6", algae=0.5, silt=0.6, dirt=0.85, paint=False, seed=0, bloom=0.5, dark=0.85, body="#b0603a", hue=0.505):
    n = N(name)
    p = n.plate("terracotta", tile); h = n.plate("terracotta", tile, "h")
    big = n.noise(18, 4, 0.55, 0.5, seed=seed + 3); mid = n.noise(95, 5, 0.6, seed=seed + 4); fine = n.noise(1500, 3, 0.7, seed=seed + 5); grit = n.cells(700)
    clay = n.hsv(n.mix(n.plate("terracotta", tile * 0.6), srgb(body), 0.55), hue, 0.72, dark)
    c = n.mix(clay, n.mix(n.hsv(p, hue, 0.78, 0.95), srgb(tint), 0.6, "MULTIPLY"), n.ss(n.add(n.mul(big, 0.7), n.mul(mid, 0.35)), 0.62 - 0.3 * bloom, 0.80 - 0.3 * bloom, 0.12, 1.0))
    c = n.mix(c, n.scale(c, 0.68), n.ss(mid, 0.52, 0.74, 0, 0.6))
    c = n.mix(c, srgb("#e8d3b8"), n.mul(n.ss(grit, 0.16, 0.07), 0.35))     # temper grains
    r = n.add(0.80, n.mul(n.sub(mid, 0.5), 0.2))
    if paint:       # iron-rich slip, worn thin on high spots
        s = n.attr("sel"); w = n.add(n.mul(n.attr("edge"), 0.6), n.mul(n.sub(n.noise(320, 5, 0.7, seed=seed + 8), 0.5), 1.25)); w = n.add(w, n.mul(n.sub(big, 0.5), 0.9))
        keep = n.mul(n.ss(s, 0.42, 0.58), n.inv(n.mul(n.ss(w, 0.12, 0.34), 0.88)))
        c = n.mix(c, n.mix(srgb("#1c1512"), srgb("#43281c"), n.ss(mid, 0.35, 0.75)), keep); r = n.mixf(r, 0.42, keep)
    c = n.mix(c, n.hsv(c, 0.5, 0.85, 1.22), n.mul(n.attr("edge"), 0.45))
    c = n.mix(c, n.mix(srgb("#c57a52"), srgb("#a35c3c"), n.ss(fine, 0.35, 0.65)), n.mul(n.attr("brk"), 0.8))
    ht = n.add(n.mul(n.sub(h, 0.5), 0.00035), n.add(n.mul(n.sub(fine, 0.5), 0.00020), n.mul(n.sub(mid, 0.5), 0.00055)))
    if not paint:   # barnacles and worm tubes
        s = n.attr("sel"); c = n.mix(c, n.mix(srgb("#cdc3af"), srgb("#8d8068"), n.ss(n.noise(700, 4, 0.7, seed=seed + 15), 0.35, 0.65)), s); r = n.mixf(r, 0.9, s)
    # Lime crust in raised islands.
    cr = n.mul(n.ss(n.add(n.mul(n.noise(55, 6, 0.65, 0.6, seed=seed + 12), 1.0), n.mul(n.attr("cav2"), 0.25)), 0.63, 0.70), bloom)
    c = n.mix(c, n.mix(srgb("#d5c8b0"), srgb("#a99a80"), n.ss(fine, 0.3, 0.7)), n.mul(cr, 0.85)); ht = n.add(ht, n.mul(cr, n.add(0.0004, n.mul(fine, 0.0005))))
    c, r, ht, _ = overlays(n, c, r, ht, algae, silt, dirt, seed=seed)
    return n.finish(c, r, 0.0, ht)


def stoneware(name="stoneware", seed=0):
    """Dark iron clay under a pooled ash glaze. `sel` is glaze coverage."""
    n = N(name); s = n.attr("sel")
    big = n.noise(26, 4, 0.55, 0.6, seed=seed + 3); mid = n.noise(120, 5, 0.6, seed=seed + 4); fine = n.noise(1500, 3, 0.7, seed=seed + 5); run = n.noise(1, 4, 0.6, 0.4, stretch=(210, 210, 24), seed=seed + 6)
    clay = n.mix(n.mix(srgb("#7b5236"), srgb("#54362a"), n.ss(mid, 0.3, 0.7)), n.hsv(n.plate("terracotta", 7.0), 0.5, 0.6, 0.55), 0.4)
    clay = n.mix(clay, srgb("#c9ab84"), n.mul(n.ss(n.cells(420), 0.15, 0.06), 0.5))
    thick = n.sat(n.add(n.add(n.mul(run, 0.9), n.mul(n.attr("cav"), 0.6)), n.sub(n.mul(n.attr("cav2"), 0.5), n.mul(n.add(n.attr("edge"), n.attr("edge2")), 0.45))))
    gl = n.mix(srgb("#8a5a2c"), srgb("#6f7a4e"), n.ss(thick, 0.22, 0.48)); gl = n.mix(gl, srgb("#33555a"), n.ss(thick, 0.48, 0.72)); gl = n.mix(gl, srgb("#a9b9a2"), n.mul(n.ss(big, 0.56, 0.72), 0.45))
    gl = n.mix(gl, srgb("#2b1a10"), n.mul(n.ss(n.cells(520, vec=n.scale(n.pc, (1, 1, 0.8))), 0.13, 0.05), 0.8))
    f = n.ss(s, 0.45, 0.55); c = n.mix(clay, gl, f); r = n.mixf(0.86, n.add(0.16, n.mul(n.ss(mid, 0.5, 0.8), 0.16)), f)
    c = n.mix(c, srgb("#a9825d"), n.mul(n.attr("brk"), 0.8)); r = n.mixf(r, 0.85, n.attr("brk"))
    ht = n.add(n.mul(n.inv(f), n.add(n.mul(n.sub(fine, 0.5), 0.0003), n.mul(n.sub(mid, 0.5), 0.0008))), n.mul(f, n.add(0.00025, n.mul(n.sub(big, 0.5), 0.0006))))
    c, r, ht, _ = overlays(n, c, r, ht, 0.40, 0.55, 0.8, seed=seed)
    return n.finish(c, r, 0.0, ht)


def celadon(name="celadon", seed=0):
    n = N(name)
    p = n.plate("celadon-glaze", 9.0); mid = n.noise(110, 5, 0.6, seed=seed + 4); big = n.noise(20, 3, 0.5, seed=seed + 3)
    pool = n.sat(n.sub(n.add(n.mul(n.attr("cav"), 0.9), n.mul(n.attr("cav2"), 0.7)), 0.05)); thin = n.sat(n.add(n.mul(n.attr("edge"), 0.8), n.mul(n.attr("edge2"), 0.5)))
    c = n.mix(p, n.mix(p, srgb("#8fb39a"), 1.0, "MULTIPLY"), n.sat(n.mul(pool, 1.1))); c = n.mix(c, srgb("#dfe3cf"), n.mul(thin, 0.55))
    c = n.mix(c, n.mix(c, srgb("#c9b98e"), 1.0, "MULTIPLY"), n.ss(big, 0.52, 0.75, 0, 0.55))
    r = n.add(0.13, n.mul(n.ss(mid, 0.5, 0.8), 0.14))
    b = n.attr("brk"); c = n.mix(c, n.mix(srgb("#d9d2c2"), srgb("#b59c80"), n.ss(mid, 0.4, 0.7)), b); r = n.mixf(r, 0.8, b)
    foot = n.ss(n.sep(n.P, 2), 0.0035, 0.0015); c = n.mix(c, srgb("#8a5b3c"), n.mul(foot, 0.85)); r = n.mixf(r, 0.8, foot)
    # Old repair in lacquer and gold.
    s = n.ss(n.attr("sel"), 0.35, 0.6); g = n.mix(srgb("#d6a94e"), srgb("#8d6527"), n.ss(mid, 0.4, 0.75)); c = n.mix(c, g, s); r = n.mixf(r, 0.34, s)
    ht = n.add(n.mul(n.sub(n.plate("celadon-glaze", 9.0, "h"), 0.5), 0.00006), n.add(n.mul(n.sub(big, 0.5), 0.0006), n.mul(s, 0.00025)))
    c, r, ht, mt = overlays(n, c, r, ht, 0.34, 0.45, 0.55, metal=s, seed=seed)
    return n.finish(c, r, mt, ht)


# ------------------------------------------------------------------ thrown vessels
def vessel(ctrl, wall, floor=0.006, step=0.0010, lip=None):
    """Closed (r, z) profile of a thrown pot: outer wall up from the foot, rounded lip, inner wall back down to the axis."""
    o = spline(np.asarray(ctrl, float), step); o[:, 0] = np.maximum(o[:, 0], 0)
    t = np.gradient(o, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); nrm = np.stack([-t[:, 1], t[:, 0]], 1)
    i = o + nrm * wall; ok = (i[:, 0] > 0.0004) & (i[:, 1] > o[0, 1] + floor)
    i = i[ok]
    keep = [0]     # drop folds in the offset curve
    for k in range(1, len(i)):
        if (i[k] - i[keep[-1]]) @ t[ok][k] > 0: keep.append(k)
    i = i[keep][::-1]
    c = (o[-1] + i[0]) / 2; r = np.linalg.norm(o[-1] - i[0]) / 2; a0 = math.atan2(*(o[-1] - c)[::-1]); d = 1
    a = np.linspace(a0, a0 + math.pi, 9)[1:-1]; cap = c + r * np.stack([np.cos(a), np.sin(a)], 1)
    if (cap[3] - c) @ t[-1] < 0: a = np.linspace(a0, a0 - math.pi, 9)[1:-1]; cap = c + r * np.stack([np.cos(a), np.sin(a)], 1)
    p = np.concatenate([o, cap, i, [[0, i[-1, 1]]]])
    return p if p[0, 0] < 1e-4 else np.concatenate([[[0, p[0, 1]]], p])


def thrown(amp, pitch, seed):
    """Finger ridges left by the wheel, plus slight wobble."""
    def fn(P):
        a = np.arctan2(P[:, 1], P[:, 0]); r = np.hypot(P[:, 0], P[:, 1])
        return amp * np.sin((P[:, 2] / pitch + a / (2 * np.pi)) * 2 * np.pi + 1.5 * fbm(P, 30, 2, seed)) * (0.5 + 0.5 * fbm(P, 24, 2, seed + 1)) + 0.0009 * fbm(P, 16, 2, seed + 2) + 0.00018 * fbm(P, 400, 3, seed + 3)
    return fn


def barnacles(s, n, seed, size=(0.0016, 0.0042), region=None):
    """Clustered crust of small volcano-shaped shells."""
    rng = np.random.default_rng(seed); idx = np.nonzero(np.abs(s.a) < s.vox * 0.7); P = s.pts(idx)
    if region is not None:
        k = region(P); idx = tuple(i[k] for i in idx); P = P[k]
    w = smoothstep(fbm(P, 38, 2, seed), 0.12, 0.4); w = w / w.sum()
    for q in rng.choice(len(P), n, replace=False, p=w):
        I = [i[q] for i in idx]
        g = unit(np.array([s.a[tuple(np.clip(I[k] + 2 * (k == ax), 0, s.a.shape[k] - 1) for k in range(3))] - s.a[tuple(np.clip(I[k] - 2 * (k == ax), 0, s.a.shape[k] - 1) for k in range(3))] for ax in range(3)]))
        r = rng.uniform(*size) * rng.uniform(0.6, 1); h = r * rng.uniform(0.7, 1.1)
        a = np.linspace(0, 2 * np.pi, 40, endpoint=False); prof = np.array([(0, -h * 0.5), (r, -h * 0.5), (r, 0), (r * 0.72, h * 0.6), (r * 0.50, h), (r * 0.36, h * 0.92), (r * 0.28, h * 0.45), (0, h * 0.4)])
        m = lathe(prof, 40); th = np.arctan2(m.V[:, 1], m.V[:, 0]); m.V[:, :2] *= (1 + 0.10 * np.cos(th * 6 + q))[:, None]
        z = np.array([0, 0, 1.0]); v = np.cross(z, g); c_ = float(z @ g); ang = math.degrees(math.acos(max(-1, min(1, c_))))
        s.add(m.xf(rot(v, ang) if np.linalg.norm(v) > 1e-5 else None, P[q]), 0.0006)
        s.marks.append(("sel", lambda X, c0=P[q].copy(), r0=r: np.maximum(np.linalg.norm(X - c0, axis=1) - r0 * 1.12, 0)))
    return s


def amphora_whole():
    M = terracotta("terracotta", tint="#dcb483", bloom=0.50, algae=0.72, silt=0.85, dirt=1.0, seed=2, body="#a5683c", hue=0.522, dark=0.80)
    c = [(0.0001, 0.0), (0.0075, 0.0005), (0.0095, 0.0060), (0.0088, 0.0150), (0.0115, 0.0260), (0.0235, 0.0480), (0.0345, 0.0760), (0.0400, 0.1060), (0.0395, 0.1290), (0.0330, 0.1450), (0.0205, 0.1555), (0.0148, 0.1640),
         (0.0138, 0.1780), (0.0145, 0.1950), (0.0158, 0.2010)]
    s = SDF.of(lathe(vessel(c, 0.0036, 0.034), 360), 0.00048, pad=0.004)
    s.add(lathe([(0.0135, 0.1985)] + arc((0.0165, 0.2020), 0.0040, -90, 90, 12) + [(0.0125, 0.2060), (0.0122, 0.2000)], 240, True), 0.0008)     # collar rim
    s.add(lathe([(0.0130, 0.1690)] + arc((0.0142, 0.1705), 0.0013, -80, 80, 6) + [(0.0130, 0.1720)], 200, True), 0.0006)
    for sx in (-1, 1):      # strap handles, thumb-pressed at the root, grooved along the back
        P = spline([(sx * 0.0135, 0, 0.1900), (sx * 0.0235, 0, 0.1945), (sx * 0.0330, 0, 0.1875), (sx * 0.0355, 0, 0.1700), (sx * 0.0335, 0, 0.1530), (sx * 0.0290, 0, 0.1440)], 0.0008)
        t = np.linspace(0, 1, len(P)); sec = round_rect(0.0050, 0.0105, 0.0022, 6)
        s.add(sweep(P, sec, 1 + 0.35 * smoothstep(np.abs(t - 0.5), 0.36, 0.5), up=(sx, 0, 0), attr=False), 0.0022)
        s.sub(sweep(P + [[sx * 0.0008, 0, 0.0008]], circle(0.0010, 10), up=(sx, 0, 0), attr=False).xf(t=(sx * 0.0018, 0, 0.0006)), 0.0012)
    s.displace(thrown(0.00028, 0.0052, 5))
    s.displace(lambda P: -0.0007 * (1 - smoothstep(np.abs(np.abs(P[:, 2] - 0.1335) - 0.0018), 0.0002, 0.0010)))     # incised shoulder lines
    s.wear(4, 0.8, 70, 7); s.chip(16, (0.0014, 0.0050), 8, maxcut=0.0012)
    s.cut((0.0185, -0.0070, 0.2070), (0.60, -0.30, 0.74), 0.0015, 120, 9)
    s.displace(lambda P: -0.0010 * (1 - smoothstep(np.abs(P[:, 0] * 0.9 + 0.010 * fbm(P, 30, 4, 10) - 0.012), 0.0001, 0.0006)) * (P[:, 1] < 0) * (P[:, 2] > 0.085) * (P[:, 2] < 0.146))   # hairline crack
    barnacles(s, 85, 11, size=(0.0012, 0.0038), region=lambda P: (P[:, 2] < 0.14) & (np.hypot(P[:, 0], P[:, 1]) > 0.012))
    m = local(s.finish())
    p = Part(m, M, 10, seed=1)
    # Lying on the bed, mouth lifted a little and turned to the viewer.
    p.xf(t=(0, 0, -0.100)).xf(rot("z", 25)).xf(rot("x", 81)).xf(rot("z", -52)); p.xf(t=(0, 0, 0.0305))
    c_ = (p.m.V.min(0) + p.m.V.max(0)) / 2; p.xf(t=(-c_[0], -c_[1], 0))
    return [p]


def greek_paint(P):
    """Black-figure scheme on a neck amphora: returns slip coverage 0..1."""
    r = np.hypot(P[:, 0], P[:, 1]); a = np.arctan2(P[:, 1], P[:, 0]) / (2 * np.pi) % 1.0; z = P[:, 2]; out = np.zeros(len(P), F32)

    def band(z0, z1): return (z > z0) & (z < z1)
    for z0, z1 in ((-1, 0.0100), (0.0330, 0.0352), (0.0470, 0.0485), (0.0600, 0.0612), (0.0880, 0.0893), (0.1020, 0.1030), (0.1105, 0.1118), (0.1415, 0.1430), (0.1530, 0.2)): out[band(z0, z1)] = 1
    # Rays rising from the foot.
    q = band(0.0100, 0.0330); u = np.abs((a * 22) % 1 - 0.5) * 2; out[q & (u < 0.86 * (1 - (z - 0.0100) / 0.0225))] = 1
    # Key pattern, drawn on a 7 x 5 raster per repeat.
    key = np.array([[1, 1, 1, 1, 1, 1, 1, 0], [1, 0, 0, 0, 0, 0, 0, 0], [1, 0, 1, 1, 1, 1, 0, 0], [1, 0, 1, 0, 0, 1, 0, 0], [1, 0, 0, 0, 0, 1, 0, 0], [1, 1, 1, 1, 1, 1, 0, 1]], F32)[::-1]
    for z0, z1, nrep in ((0.0500, 0.0590, 20), (0.0905, 0.1010, 22)):
        q = band(z0, z1); v = np.clip(((z - z0) / (z1 - z0) * 6).astype(int), 0, 5); uu = np.clip(((a * nrep) % 1 * 8).astype(int), 0, 7); out[q] = np.maximum(out[q], key[v[q], uu[q]])
    # Running waves.
    q = band(0.0362, 0.0462); u = (a * 26) % 1; vv = (z - 0.0362) / 0.0100; cx = np.hypot((u - 0.52) * 1.05, (vv - 0.56) * 0.95); out[q & (((cx < 0.40) & (cx > 0.24)) | (vv < 0.20) | ((np.hypot((u - 0.45), vv - 0.55) < 0.10))) & ~((u < 0.42) & (vv < 0.5) & (vv > 0.2) & (cx > 0.24))] = 1
    # Fish frieze: a shoal circling the belly.
    q = band(0.0625, 0.0868); nf = 8; u = (a * nf) % 1 - 0.5; vv = (z - 0.0748) / 0.0105 - 0.18 * np.sin(np.floor(a * nf) * 2.2); x = u / 0.40
    bodyw = 0.62 * np.sqrt(np.clip(1 - np.abs(x * 1.18 + 0.10) ** 2.1, 0, 1)) * (1 - 0.18 * x); fish = np.abs(vv) < bodyw
    tail = (x > 0.70) & (x < 1.12) & (np.abs(vv) < (x - 0.62) * 1.75) & ~((x > 0.98) & (np.abs(vv) < (x - 0.98) * 3.2)); dor = (x > -0.35) & (x < 0.45) & (vv > 0) & (vv < bodyw + 0.32 * (1 - ((x - 0.0) / 0.45) ** 2)); ven = (x > -0.15) & (x < 0.25) & (vv < 0) & (vv > -bodyw - 0.26 * (0.25 - x))
    eye = np.hypot((x + 0.66) * 1.5, vv - 0.10) < 0.11; gill = np.abs(np.hypot((x + 0.72) * 1.1, vv) - 0.40) < 0.035; lines = (np.abs((vv * 5.5) % 1 - 0.5) < 0.09) & (x > -0.30) & (x < 0.62)
    out[q & (fish | tail | dor | ven) & ~((eye | (gill & (x > -0.72)) | lines) & fish)] = 1
    # Tongues on the shoulder and linked lotus on the neck.
    q = band(0.1045, 0.1100); out[q & (np.abs((a * 48) % 1 - 0.5) < 0.30)] = 1
    q = band(0.1125, 0.1190); out[q & (np.abs((a * 40) % 1 - 0.5) < 0.30)] = 1
    q = band(0.1255, 0.1405); u = (a * 9) % 1 - 0.5; vv = (z - 0.1255) / 0.0150
    for k in range(-3, 4):
        dx = u * 1.0 - 0.0; an = k * 0.42; px = dx * math.cos(an) - (vv - 0.12) * 0.42 * math.sin(an); py = dx * math.sin(an) + (vv - 0.12) * 0.42 * math.cos(an)
        out[q & (np.hypot(px / 0.034, (py - 0.20) / 0.17) < 1)] = 1
    return out


def amphora_broken():
    M = terracotta("terracotta", bloom=0.42, algae=0.42, silt=0.55, paint=True, seed=8, dark=0.95, tint="#e3c3a4")
    c = [(0.0200, 0.0), (0.0240, 0.0012), (0.0246, 0.0060), (0.0190, 0.0100), (0.0170, 0.0125), (0.0260, 0.0270), (0.0385, 0.0520), (0.0450, 0.0780), (0.0440, 0.0970), (0.0360, 0.1120), (0.0245, 0.1215), (0.0200, 0.1290),
         (0.0192, 0.1420), (0.0215, 0.1540), (0.0262, 0.1590)]
    prof = vessel(c, 0.0032, 0.013)
    full = SDF.of(lathe(prof, 400), 0.00042, pad=0.004)
    for sx in (-1, 1):
        P = spline([(sx * 0.0185, 0, 0.1470), (sx * 0.0290, 0, 0.1500), (sx * 0.0385, 0, 0.1430), (sx * 0.0405, 0, 0.1270), (sx * 0.0385, 0, 0.1080)], 0.0008); t = np.linspace(0, 1, len(P))
        for dy in (-0.0026, 0.0026): full.add(sweep(P + [[0, dy, 0]], circle(0.0032, 20), 1 + 0.3 * smoothstep(np.abs(t - 0.5), 0.36, 0.5), up=(0, 1, 0), attr=False), 0.0016)
    full.displace(thrown(0.00016, 0.0046, 15))
    a0 = full.a.copy()

    def shard(cuts, seed, share, place, chips=14):
        """Same pot, different fracture planes, so the pieces really belong together."""
        s = SDF.__new__(SDF); s.vox, s.B, s.i0, s.tr, s.marks = full.vox, full.B, full.i0, full.tr, []; s.a = a0.copy()
        for q, n_, amp in cuts: s.cut(q, n_, amp, 60, seed + 1, facet=0.25)
        k = np.nonzero((s.a < s.B).any((1, 2)))[0]; j = np.nonzero((s.a < s.B).any((0, 2)))[0]; l = np.nonzero((s.a < s.B).any((0, 1)))[0]
        lo = np.maximum([k[0] - 2, j[0] - 2, l[0] - 2], 0); hi = [k[-1] + 3, j[-1] + 3, l[-1] + 3]
        s.a = s.a[lo[0]:hi[0], lo[1]:hi[1], lo[2]:hi[2]].copy(); s.i0 = s.i0 + lo
        s.wear(2, 0.7, 80, seed + 2); s.chip(chips, (0.0012, 0.0040), seed + 3, maxcut=0.0012)
        m = s.finish(broad=14); m.at["sel"] = greek_paint(m.V) * (1 - m.at["brk"]); outer = np.interp(m.V[:, 2], *np.array(sorted([(z, r) for r, z in spline(np.array(c), 0.001)])).T)
        m.at["sel"] = (m.at["sel"] * smoothstep(np.hypot(m.V[:, 0], m.V[:, 1]) - outer, -0.0022, -0.0012)).astype(F32)   # inside stays bare
        p = Part(local(m), M, share, seed=1, offset=(0, 0, 0)); place(p); return p
    up = (0.30, -0.42, 0.86); q0 = (0.004, -0.010, 0.0800)
    parts = [shard([(q0, up, 0.0055), ((-0.034, 0.018, 0.118), (-0.55, 0.30, 0.78), 0.004)], 20, 6.0, lambda p: p.xf(rot("y", -3.5), (-0.022, 0.012, -0.004)), 26)]

    def neck(p):    # neck and one handle, toppled in front
        p.xf(t=(0, 0, -0.140)).xf(rot("z", 20)).xf(rot("x", 98)).xf(rot("z", 38)); p.xf(t=(0.062, -0.042, 0)); p.xf(t=(0, 0, -0.0045 - p.m.V[:, 2].min()))
    parts.append(shard([((0, 0, 0.1165), (0.10, 0.12, -0.98), 0.0040), ((0.030, 0, 0.133), (0.94, 0.05, -0.30), 0.0020)], 30, 2.8, neck))

    def lay(x, y, yaw, tilt, roll=0):
        def f(p):
            cc = p.m.V.mean(0); ang = math.degrees(math.atan2(cc[1], cc[0])); p.xf(t=-cc); p.xf(rot("z", -ang)).xf(rot("y", -90 + tilt)).xf(rot("x", roll)).xf(rot("z", yaw)); p.xf(t=(x, y, 0)); p.xf(t=(0, 0, -0.0035 - p.m.V[:, 2].min()))
        return f
    # Belly sherds from the missing front, convex side up.
    A = [((0.004, -0.010, 0.0800), (-0.30, 0.42, -0.86), 0.0055)]
    parts.append(shard(A + [((0, 0, 0.1100), (0.1, 0, 1), 0.003), ((0.0, 0, 0.08), (-0.80, 0.58, 0.1), 0.004), ((0.02, -0.02, 0.09), (0.75, 0.62, 0.15), 0.004)], 40, 1.3, lay(0.020, -0.066, 30, 6, 5)))
    parts.append(shard(A + [((0, 0, 0.0980), (-0.1, 0.1, 1), 0.003), ((0.026, -0.012, 0.08), (-0.72, -0.68, 0.1), 0.004), ((0.02, 0.012, 0.09), (-0.28, 0.95, 0.1), 0.004)], 50, 1.1, lay(-0.040, -0.058, -65, -4, -6)))
    return parts


def terracotta_pot_tipped():
    M = terracotta("terracotta", bloom=0.72, algae=0.58, silt=0.65, seed=14, tile=5.5)

    def pot(k, seed, cuts=(), nch=22):
        c = [(0.0300, 0.0), (0.0318, 0.0006), (0.0328, 0.0040), (0.0375, 0.0300), (0.0440, 0.0640), (0.0462, 0.0760)]
        s = SDF.of(lathe(vessel(c, 0.0042, 0.0055) * k, 360), 0.00048, pad=0.007)
        rim = [(0.0425, 0.0735), (0.0490, 0.0735), (0.0502, 0.0750), (0.0512, 0.0880), (0.0505, 0.0905)] + arc((0.0482, 0.0915), 0.0024, 0, 170, 8) + [(0.0440, 0.0900), (0.0430, 0.0780)]
        s.add(lathe(np.array(rim) * k, 360, True), 0.0008)
        s.sub(lathe([(0, -0.01), (0.0062 * k, -0.01), (0.0068 * k, 0.012), (0, 0.012)], 60), 0.0012)
        s.displace(thrown(0.00022, 0.0060, seed))
        s.displace(lambda P: 0.0006 * np.maximum(np.cos((P[:, 2] / k - 0.0825) / 0.0014 * np.pi / 2), 0) * (np.abs(P[:, 2] / k - 0.0825) < 0.0014))    # tooled bead on the rim
        for q in cuts: s.cut(*q)
        s.wear(4, 0.85, 70, seed + 1); s.chip(nch, (0.0014, 0.0065), seed + 2, power=2.4, maxcut=0.0014)
        return s
    s = pot(1.0, 5, [((0.040, 0.026, 0.092), (0.66, 0.45, 0.60), 0.0030, 70, 6)])
    # Crack wandering down from the broken rim.
    s.displace(lambda P: -0.0016 * (1 - smoothstep(np.abs(np.arctan2(P[:, 1], P[:, 0]) - 0.45 - 0.35 * fbm(P, 28, 4, 7) - (0.09 - P[:, 2]) * 2.0) * 0.045, 0.0001, 0.0007)) * (P[:, 2] > 0.022))
    p = Part(local(s.finish()), M, 7, seed=1)
    p.xf(rot("z", 150)).xf(rot("x", 79)).xf(rot("z", -26)); p.xf(t=(-0.010, 0.012, -0.010 - p.m.V[:, 2].min()))
    # A smaller pot, half sunk and upright behind, with a big bite out of the rim.
    q = pot(0.62, 25, [((-0.012, -0.030, 0.050), (-0.30, -0.80, 0.52), 0.0040, 60, 26)], 14)
    b = Part(local(q.finish()), M, 2.4, seed=2); b.xf(euler(7, -9, 40), (0.058, 0.030, -0.011))
    parts = [p, b]
    rng = np.random.default_rng(9)
    for i, (x, y, sz, yaw) in enumerate(((0.052, -0.040, 0.026, 20), (0.030, -0.056, 0.017, 100), (0.066, -0.020, 0.013, 200))):     # curved sherds
        r = 0.045; f = SDF.of(box(0.012, sz, sz * 1.1, (r, 0, 0)), 0.00045)
        cyl = SDF.of(lathe([(r - 0.0021, -0.03), (r + 0.0021, -0.03), (r + 0.0021, 0.03), (r - 0.0021, 0.03)], 240, True), 0.00045)
        f = SDF.of(lathe([(r - 0.0021, -sz), (r + 0.0021, -sz), (r + 0.0021, sz), (r - 0.0021, sz)], 240, True), 0.00045) if False else f
        sh = cyl; hw = sz * 0.5
        for n_, d in (((0, 1, 0.15), hw), ((0, -0.9, 0.35), hw * 0.9), ((0, 0.1, 1), hw), ((0, -0.25, -1), hw * 0.95), ((0, 0.75, -0.7), hw * 0.95)): sh.cut(np.array([r, 0, 0]) + unit(n_) * d, n_, 0.0012, 90, 40 + i, facet=0.2)
        sh.cut((0, 0, 0), (-1, 0, 0), 0)
        sh.wear(2, 0.8, 80, 43); sh.chip(6, (0.001, 0.003), 44 + i)
        w = Part(local(sh.finish(broad=12)), M, 0.35, seed=5 + i); w.xf(t=(-r, 0, 0)).xf(rot("y", -84)).xf(rot("x", rng.uniform(-8, 8))).xf(rot("z", yaw)); w.xf(t=(x, y, -0.0025 - w.m.V[:, 2].min())); parts.append(w)
    return parts


def ceramic_cave():
    M = stoneware("stoneware", 3)
    a = 0.074; b = 0.056; H = 0.074; th = 0.0046

    def dome(X, Y, Z, d):
        e = 2.4; q = (np.abs(X / (a - d)) ** e + np.abs(Y / (b - d)) ** e + np.abs(np.maximum(Z + 0.012, 0) / (H + 0.012 - d)) ** 2.2)
        return (q ** (1 / e) - 1) * (b - d) * 0.92
    s = SDF((-a - 0.006, -b - 0.010, -0.014), (a + 0.006, b + 0.006, H + 0.006), 0.0005)
    s.implicit(lambda X, Y, Z: np.maximum(np.maximum(dome(X, Y, Z, 0), -dome(X, Y, Z, th)), -0.012 - Z))
    # Front arch, back door, two portholes; every opening gets a rolled lip like coiled clay.
    def opening(P, r, n_out):
        lip = spline(P, 0.0012, closed=True)
        for it in range(6):      # snap the coil to the wall
            lip = lip - n_out * 0
        s.add(sweep(lip, circle(0.0034, 20), closed=True, attr=False), 0.0030)

    def wall_y(x, z, front=True):
        q = np.clip(1 - np.abs(x / a) ** 2.4 - np.abs(np.maximum(z + 0.012, 0) / (H + 0.012)) ** 2.2, 0, 1) ** (1 / 2.4) * b
        return -q if front else q
    t = np.linspace(0, 1, 40)
    ax = np.array([(-0.0230, -0.016), (-0.0240, 0.000), (-0.0220, 0.016), (-0.0140, 0.0290), (0.0010, 0.0345), (0.0150, 0.0300), (0.0230, 0.0170), (0.0250, 0.000), (0.0240, -0.016)]) + [-0.012, 0]
    ax = spline(ax, 0.0010)
    poly = np.concatenate([ax, [[0.012, -0.03], [-0.036, -0.03]]])
    s.sub(prism(poly, 0.0, 0.09).xf(rot("x", 90)).outward(), 0.0015)
    s.add(sweep(np.c_[ax[:, 0], [wall_y(x, z) + 0.0020 for x, z in ax], ax[:, 1]], circle(0.0036, 20), attr=False), 0.0026)
    for cx, cz, r, fr in ((0.040, 0.034, 0.0098, True), (0.030, 0.026, 0.0150, False), (-0.034, 0.036, 0.0088, False)):
        n0 = lathe([(0, -0.03), (r, -0.03), (r, 0.03), (0, 0.03)], 72).xf(rot("x", 90), (cx, wall_y(cx, cz, fr), cz)); s.sub(n0, 0.0012)
        an = np.linspace(0, 2 * np.pi, 90)[:-1]; px, pz = cx + (r + 0.0010) * np.cos(an), cz + (r + 0.0010) * np.sin(an)
        s.add(sweep(np.c_[np.r_[px, px[:1]], np.r_[[wall_y(x, z, fr) for x, z in zip(px, pz)], wall_y(px[0], pz[0], fr)] + (0.0018 if fr else -0.0018), np.r_[pz, pz[:1]]], circle(0.0030, 18), closed=True, attr=False), 0.0024)
    # Pinched ridge and finger dents of a hand-built piece.
    s.displace(lambda P: 0.0022 * fbm(P, 22, 2, 5) + 0.0011 * np.sin(P[:, 2] / 0.0078 * 2 * np.pi + 2.0 * fbm(P, 26, 2, 6)) * smoothstep(P[:, 2], 0.074, 0.055) + 0.00020 * fbm(P, 380, 3, 7))
    f1 = lambda P: worley(P * [1, 1, 0.9], 62, 8)[0]
    s.displace(lambda P: -0.0012 * np.clip(1 - f1(P) * 2.0, 0, 1) ** 1.2)
    s.wear(3, 0.7, 70, 9); s.chip(6, (0.0012, 0.0036), 14, region=lambda P: P[:, 2] < 0.022, maxcut=0.0014)
    m = s.finish()
    an = np.arctan2(m.V[:, 1], m.V[:, 0]); drip = 0.020 + 0.016 * fbm(np.stack([np.cos(an) * 5, np.sin(an) * 5, np.zeros_like(an)], 1), 1.6, 3, 12) + 0.011 * smoothstep(np.sin(an * 12 + 3 * np.sin(an * 3)), 0.15, 0.95) * -(0.55 + 0.45 * np.sin(an * 5 + 1.3))
    ins = -(np.abs(m.V[:, 0] / (a - th * 0.7)) ** 2.4 + np.abs(m.V[:, 1] / (b - th * 0.7)) ** 2.4 + np.abs(np.maximum(m.V[:, 2] + 0.012, 0) / (H + 0.012 - th * 0.7)) ** 2.2 - 1)
    m.at["sel"] = (smoothstep(m.V[:, 2] - drip, -0.0008, 0.0008) * (1 - smoothstep(ins, 0.0, 0.05)) * (1 - m.at["brk"])).astype(F32)
    # Glaze has body: thicken where it lies and bead at the drip line.
    edge = np.exp(-((m.V[:, 2] - drip - 0.0012) / 0.0011) ** 2)
    m.V = m.V + m.normals() * ((0.00035 + 0.0007 * edge) * m.at["sel"])[:, None]
    return [Part(m, M, 10, seed=1)]


def celadon_vase():
    M = celadon("celadon", 5)
    c = [(0.0215, 0.0), (0.0225, 0.0010), (0.0225, 0.0045), (0.0232, 0.0080), (0.0275, 0.0350), (0.0375, 0.0700), (0.0440, 0.0980), (0.0425, 0.1170), (0.0320, 0.1300), (0.0180, 0.1365), (0.0122, 0.1420), (0.0114, 0.1490), (0.0128, 0.1545), (0.0185, 0.1590)]
    s = SDF.of(lathe(vessel(c, 0.0044, 0.0070), 400), 0.00040, pad=0.004)
    s.sub(lathe([(0, -0.01), (0.0185, -0.01), (0.0180, 0.0030), (0, 0.0034)], 200), 0.0008)      # turned foot ring
    s.add(lathe([(0.0110, 0.1395)] + arc((0.0132, 0.1405), 0.0011, -80, 80, 6) + [(0.0110, 0.1420)], 200, True), 0.0008)

    def carve(P):
        a = np.arctan2(P[:, 1], P[:, 0]) / (2 * np.pi); z = P[:, 2]; r = np.hypot(P[:, 0], P[:, 1]); d = np.zeros(len(P), F32)
        # Upright lotus petals round the lower body, each with a bevelled edge and centre rib.
        u = np.abs((a * 14) % 1 - 0.5) * 2; h = np.clip((z - 0.0095) / 0.0560, 0, 1.2); e = np.sqrt(np.clip(1 - h ** 3.2, 0, 1)) * 0.93; k = e - u
        d += (z > 0.0095) * (0.0011 * smoothstep(k, 0.0, 0.14) + 0.0004 * np.exp(-(u / 0.07) ** 2) * (k > 0)) * smoothstep(z, 0.0095, 0.0120)
        # Carved scrolling leaves on the shoulder.
        q = smoothstep(z, 0.074, 0.080) * smoothstep(z, 0.124, 0.119)
        v = (z - 0.099) / 0.024; w = (a * 5) % 1 - 0.5; stem = np.abs(v - 0.55 * np.sin(a * 5 * 2 * np.pi)); d -= q * 0.0009 * (1 - smoothstep(stem, 0.03, 0.12))
        for s0, cx, cy, rr in ((1, 0.25, -0.18, 0.60), (-1, -0.25, 0.18, 0.60)):
            x = (w - cx) * 4.2; y = (v - cy) * 1.25; rad = np.hypot(x, y); an = np.arctan2(y, x); pet = 0.52 + 0.20 * np.abs(np.cos(an * 3 + 0.4)) ; inn = 0.24 + 0.09 * np.abs(np.cos(an * 2.5))
            d += q * (0.0009 * smoothstep(pet - rad, 0.0, 0.10) - 0.0007 * np.exp(-((rad - inn) / 0.05) ** 2) - 0.0005 * (rad < pet) * (0.5 + 0.5 * np.cos(an * 18)) * smoothstep(rad, 0.28, 0.5))
        for z0 in (0.0705, 0.0725, 0.1255, 0.1275): d -= 0.0006 * np.exp(-((z - z0) / 0.0005) ** 2)
        return d * (r > np.interp(z, [0, 0.035, 0.07, 0.098, 0.117, 0.13, 0.14], [0.0212, 0.0260, 0.0360, 0.0425, 0.0410, 0.0305, 0.0100]))
    s.displace(carve)
    b = s.blurred(1); s.a = b                                         # the glaze softens every cut
    s.displace(lambda P: 0.0005 * fbm(P, 18, 2, 6))
    s.cut((0.0165, -0.0085, 0.1600), (0.70, -0.40, 0.58), 0.0010, 150, 9)
    m = s.finish(fine=6)

    def path(P):      # gold seam from the chip down over the shoulder, with one branch
        a = np.arctan2(P[:, 1], P[:, 0]); r = np.hypot(P[:, 0], P[:, 1]); z = P[:, 2]
        c0 = -0.50 - 0.55 * smoothstep(z, 0.150, 0.080) + 0.16 * fbm(np.stack([np.zeros_like(z), np.zeros_like(z), z], 1), 60, 4, 21); c1 = -0.95 + (0.112 - z) * 16 + 0.10 * fbm(np.stack([np.zeros_like(z), z, z], 1), 70, 4, 22)
        d = np.where(z > 0.074, np.abs(a - c0) * r, 1); d1 = np.where((z < 0.112) & (z > 0.088), np.abs(a - c1) * r * 0.55, 1)
        return np.minimum(d, d1)
    d = path(m.V); m.at["sel"] = (1 - smoothstep(d, 0.0006, 0.0011)).astype(F32); m.V = m.V + m.normals() * (0.00035 * (1 - smoothstep(d, 0.0002, 0.0012)))[:, None]
    return [Part(m, M, 10, seed=3).xf(t=(0, 0, -0.0035))]


T = "Unglazed terracotta. Inert once cured; porous walls host nitrifying bacteria."
ASSETS = {
    "amphora-whole": (amphora_whole, {"name": "Roman amphora", "category": "vessels", "affectsWater": "neutral", "materialNote": T + " The open mouth suits small cave dwellers."}),
    "amphora-broken": (amphora_broken, {"name": "Broken painted amphora", "category": "vessels", "affectsWater": "neutral", "materialNote": T + " Painted with fired iron slip, not enamel. Sand down any sharp sherds for scaleless fish."}),
    "terracotta-pot-tipped": (terracotta_pot_tipped, {"name": "Tipped terracotta pots", "category": "vessels", "affectsWater": "neutral", "materialNote": T + " A classic breeding cave for dwarf cichlids and plecos."}),
    "ceramic-cave": (ceramic_cave, {"name": "Glazed ceramic cave", "category": "shelter", "affectsWater": "neutral", "opts": {"clear": [(-0.012, -0.03, 0.012, 0.022), (0, 0, 0.02, 0.03)]},
                                    "materialNote": "High-fired stoneware with a lead-free ash glaze. Inert. Three openings let timid fish retreat."}),
    "celadon-vase": (celadon_vase, {"name": "Celadon vase", "category": "vessels", "affectsWater": "neutral", "materialNote": "Glazed porcelain with a gold-coloured lacquer repair. Inert if the glaze is modern and lead-free; do not submerge a genuine antique."}),
}
