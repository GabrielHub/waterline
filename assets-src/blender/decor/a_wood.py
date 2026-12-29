"""Timber and its fittings: treasure chest, bow of a wreck, ship's wheel on its stand."""
import math
import numpy as np
from geo import *
from geo import _h
from common import *
from a_marble import arc
from a_metal import forge, coin


# ------------------------------------------------------------------ chest
def chest():
    W_ = wood("wood", "oak", 5.0, "#7d6248", 0.85, algae=0.42, silt=0.55, dirt=0.95, seed=2); Ir = metal("iron", "rusted-iron", tile=6.0, base="#5d544b", patina="rusted-iron", pat=0.72, polish=0.18, algae=0.35, silt=0.5, seed=3, rust=True, value=0.8)
    Bs = metal("brass", "aged-brass", tile=8.0, base="#c39a50", pat=0.64, polish=0.55, algae=0.30, silt=0.45, seed=4, value=0.80); Au = metal("gold", "aged-brass", tile=9.0, base="#e2b250", pat=0.06, polish=1.0, algae=0.10, silt=0.35, dirt=0.95, seed=5, value=1.6)
    Ag = metal("silver", "blackened-steel", tile=9.0, base="#cdc8ba", patina="blackened-steel", pat=0.35, polish=0.9, algae=0.12, silt=0.35, dirt=0.95, seed=6, value=1.6)
    n = N("sand"); f = n.noise(900, 4, 0.7); c = n.mix(n.plate("natural-sand", 8.0), srgb("#8f7b5c"), 0.35, "MULTIPLY"); c, r, h, _ = overlays(n, c, 0.95, n.add(n.mul(n.sub(f, 0.5), 0.0006), n.mul(n.plate("natural-sand", 8.0, "h"), 0.0004)), 0.4, 0.2, 0.6); Sd = n.finish(c, r, 0.0, h)
    L, D, H, t = 0.148, 0.092, 0.062, 0.0062; body, lid = [], []

    def add(dst, m, mat, share, M=None, p=(0, 0, 0), seed=0, **k):
        q = Part(m, mat, share, seed=seed, **k).xf(M, p); dst.append(q); return q
    X90 = rot("y", 90)
    for i in range(3):      # front, back and end boards, slightly uneven
        h = H / 3; z = h * (i + 0.5)
        add(body, plank(L - 0.001, h - 0.0009, t, 100 + i, checks=3, chips=9), W_, 1.0, X90, (0.0004 * (i - 1), -D / 2 + t / 2 + 0.0003 * i, z), 1 + i)
        add(body, plank(L - 0.001, h - 0.0009, t, 110 + i, checks=2, chips=5), W_, 0.6, X90, (0, D / 2 - t / 2, z), 11 + i)
        for sx in (-1, 1): add(body, plank(D - 2 * t - 0.0004, h - 0.0009, t, 120 + i * 2 + sx, checks=2, chips=5), W_, 0.6, rot("z", 90) @ X90, (sx * (L / 2 - t / 2 - 0.0015), 0, z), 21 + i * 2 + sx)
    add(body, SDF.of(box(L - 0.010, D - 0.010, 0.006, (0, 0, 0.003)), 0.0008).finish(broad=0), W_, 0.15)
    # Lid: coopered staves on two arched end boards, turned about the back edge.
    hl = 0.030; ns = 8; el = lambda a: np.array([-(D / 2) * math.cos(a), hl * math.sin(a)])
    for k in range(ns):
        a0, a1 = np.pi * k / ns, np.pi * (k + 1) / ns; p0, p1 = el(a0), el(a1); mid = (p0 + p1) / 2; u = p1 - p0; wd = np.linalg.norm(u); ang = math.degrees(math.atan2(u[1], u[0])); nrm = np.array([-u[1], u[0]]) / wd
        if nrm @ mid < 0: nrm = -nrm
        M = np.stack([np.array([0, u[0] / wd, u[1] / wd]), np.array([0, nrm[0], nrm[1]]), np.array([1.0, 0, 0])], 1)
        if np.linalg.det(M) < 0: M[:, 0] *= -1
        c_ = mid - nrm * t * 0.35; add(lid, plank(L - 0.001 - 0.002 * (k % 2), wd - 0.0003, t * 0.92, 140 + k, checks=2, chips=6, rot_ends=0.006 if k == 3 else 0, ends=(False, True)), W_, 0.85, M, (0.0005 * (k % 3 - 1), c_[0], c_[1]), 40 + k)
    arch = np.array([el(a) * [0.90, 0.86] for a in np.linspace(0, np.pi, 40)])
    for sx in (-1, 1):
        s = SDF.of(prism(arch, -t / 2, t / 2).xf(np.array([[0, 0, 1], [1, 0, 0], [0, 1, 0]]), (0, 0, 0)).outward(), 0.0005); s.displace(lambda P: 0.0003 * fbm(P, (500, 22, 500), 4, 9) - 0.0003); s.wear(3, 0.9, 70, 8)
        add(lid, local(s.finish(broad=8, pc=lambda V: V[:, [2, 0, 1]])), W_, 0.35, None, (sx * (L / 2 - t * 0.8), 0, 0), 50 + sx)
    # Iron straps, brass corners, studs.
    sec = round_rect(0.0016, 0.0092, 0.0005, 4)
    for x in (-0.047, 0.047):
        P = [(x, D / 2 + 0.0008, 0.002), (x, D / 2 + 0.0008, H - 0.001)]; st = [sweep(P, sec, up=(0, 1, 0), attr=False), sweep([(x, -D / 2 - 0.0008, 0.0), (x, -D / 2 - 0.0008, H - 0.0015)], sec, up=(0, 1, 0), attr=False)]
        q = [(x, sy * (D / 2 + 0.0016), z) for z in (0.010, 0.030, 0.052) for sy in (-1, 1)]; st += studs(q, [(0, np.sign(v[1]), 0) for v in q], 0.0019); body.append(forge(st, Ir, 0.00045, 200, 0, 0.0003, 0.0002, 0.9, chips=5, broad=8))
        A = np.linspace(0.02, np.pi - 0.02, 60); C = np.array([el(a) for a in A]); N_ = np.gradient(C, axis=0); N_ = np.stack([-N_[:, 1], N_[:, 0]], 1); N_ /= np.linalg.norm(N_, axis=1, keepdims=True); N_ *= np.sign((N_ * C).sum(1))[:, None]; C = C + N_ * 0.0022
        sp = [sweep(np.c_[np.full(60, x), C], sec, up=(0, -1, 0.2), attr=False)]; idx = [5, 18, 30, 42, 54]; sp += studs([(x, *(C[i] + N_[i] * 0.0008)) for i in idx], [(0, *N_[i]) for i in idx], 0.0019); lid.append(forge(sp, Ir, 0.00045, 210, 0, 0.0003, 0.0002, 1.2, chips=5, broad=8))
    for sx in (-1, 1):      # brass angle irons down the front corners and along the lid ends
        ang = [box(0.0110, 0.0012, H * 0.98, (sx * (L / 2 - 0.0050), -D / 2 - 0.0004, H / 2)), box(0.0012, 0.0110, H * 0.98, (sx * (L / 2 + 0.0004), -D / 2 + 0.0050, H / 2))]
        q = [(sx * (L / 2 - 0.0060), -D / 2 - 0.0010, z) for z in (0.008, 0.024, 0.040, 0.055)]; ang += studs(q, [(0, -1, 0)] * 4, 0.0016); q = [(sx * (L / 2 + 0.0010), -D / 2 + 0.0060, z) for z in (0.008, 0.024, 0.040, 0.055)]; ang += studs(q, [(sx, 0, 0)] * 4, 0.0016)
        body.append(forge(ang, Bs, 0.0004, 220 + sx, 0.0004, 0.00012, 0.0002, 0.75, chips=8, broad=8))
        C = np.array([el(a) * 1.03 for a in np.linspace(0.02, np.pi - 0.02, 60)]); lid.append(forge([sweep(np.c_[np.full(60, sx * (L / 2 - 0.0030)), C], round_rect(0.0014, 0.0085, 0.0004, 4), up=(0, -1, 0.2), attr=False)], Bs, 0.00045, 230 + sx, 0, 0.00012, 0.0002, 0.7, chips=6, broad=8))
        # Bail handle on each end.
        a = np.linspace(-0.25, np.pi + 0.25, 40); hx = sx * (L / 2 + 0.0055); hd = [sweep(np.stack([np.full(40, hx + sx * 0.0012), np.cos(a) * 0.0135, 0.0370 - np.sin(a) * 0.0135], 1), circle(0.0017, 16), attr=False), box(0.0016, 0.0340, 0.0110, (sx * (L / 2 + 0.0002), 0, 0.0385))]
        for y in (-0.0130, 0.0130): hd.append(lathe([(0, 0), (0.0026, 0), (0.0026, 0.0070), (0.0012, 0.0084), (0, 0.0084)], 24).xf(rot("y", 90 * sx), (sx * (L / 2 + 0.0004), y, 0.0402)))
        body.append(forge(hd, Ir, 0.0004, 240 + sx, 0.0004, 0.00025, 0.0001, 0.7, broad=8))
    # Lock plate, keyhole, hasp.
    sh = np.array([(-0.0120, 0.0095), (0.0120, 0.0095), (0.0128, 0.0030), (0.0110, -0.0060), (0.0050, -0.0125), (0, -0.0150), (-0.0050, -0.0125), (-0.0110, -0.0060), (-0.0128, 0.0030)]); sh = spline(sh, 0.001, closed=True)[:-1]
    s = SDF.of(prism(sh, 0, 0.0016).xf(rot("x", 90), (0, -D / 2 + 0.0002, 0.0460)).outward(), 0.0004); s.add(prism(sh * 0.80, 0, 0.0024).xf(rot("x", 90), (0, -D / 2 + 0.0002, 0.0460)).outward())
    s.sub(lathe([(0, -0.004), (0.0016, -0.004), (0.0016, 0.004), (0, 0.004)], 24).xf(rot("x", 90), (0, -D / 2 - 0.0020, 0.0440))); s.sub(box(0.0015, 0.008, 0.0050, (0, -D / 2 - 0.0020, 0.0412)))
    for x, z in ((-0.0095, 0.0525), (0.0095, 0.0525), (-0.0092, 0.0410), (0.0092, 0.0410)): s.add(studs((x, -D / 2 - 0.0018, z), (0, -1, 0), 0.0012)[0])
    s.wear(3, 0.8, 80, 9); s.displace(lambda P: 0.00012 * fbm(P, 380, 4, 8)); body.append(Part(local(s.finish(broad=8)), Bs, 0.7, seed=60))
    lid.append(forge([box(0.0120, 0.0016, 0.0200, (0, -D / 2 - 0.0012, -0.0020)), sweep([(0, -D / 2 - 0.0012, 0.0070), (0, -D / 2 + 0.0035, 0.0145), (0, -D / 2 + 0.0085, 0.0195)], round_rect(0.0016, 0.0118, 0.0005, 3), up=(0, -1, 0.3), attr=False), lathe([(0, 0), (0.0030, 0), (0.0024, 0.0034), (0, 0.0040)], 24).xf(rot("x", 90), (0, -D / 2 - 0.0018, -0.0070))], Bs, 0.0004, 250, 0.0006, 0.00012, 0.0002, 0.6, broad=8))
    Rl = rot("x", -63) @ rot("z", 0.8); hinge = np.array([0, D / 2 - 0.002, H + 0.0005])
    for p in lid: p.xf(t=(0, -D / 2 + 0.002, 0.0)); p.xf(Rl, hinge)
    parts = body + lid
    # Contents: silted mound, coins spilling over, a string of pearls and a goblet.
    g = np.linspace(-1, 1, 90); GX, GY = np.meshgrid(g * (L / 2 - t - 0.001), g * (D / 2 - t - 0.001), indexing="ij"); P0 = np.stack([GX.ravel(), GY.ravel(), np.zeros(8100)], 1).astype(F32)
    hz = lambda x, y: 0.0455 + 0.0130 * np.exp(-((x - 0.012) / 0.040) ** 2 - ((y - 0.006) / 0.030) ** 2) + 0.0050 * np.exp(-((x + 0.038) / 0.022) ** 2 - ((y + 0.01) / 0.026) ** 2)
    P0[:, 2] = hz(P0[:, 0], P0[:, 1]) + 0.0012 * fbm(P0, 90, 4, 3); V = np.concatenate([P0, P0 * [1, 1, 0] + [0, 0, 0.004]]); q = grid_faces(90, 90); Q = np.concatenate([q[:, ::1], q[:, ::-1] + 8100])
    e = np.concatenate([np.arange(90) * 90, 89 * 90 + np.arange(1, 90), (np.arange(88, -1, -1)) * 90 + 89, np.arange(88, 0, -1)]); e2 = np.roll(e, -1); Q = np.concatenate([Q, np.stack([e, e2, e2 + 8100, e + 8100], 1)]); parts.append(Part(Mesh(V, Q).outward(), Sd, tris=420, seed=70))
    rng = np.random.default_rng(8); lib = [(coin(k, 300 + i), k) for i, k in enumerate(("cross", "ship", "sun", "shield"))]; disc = prism(circle(0.0112, 12), -0.0008, 0.0008)
    for i in range(46):
        x, y = rng.normal(0.010, 0.030), rng.normal(0.0, 0.021); x = np.clip(x, -L / 2 + 0.018, L / 2 - 0.018); y = np.clip(y, -D / 2 + 0.018, D / 2 - 0.018)
        if i >= 40: x, y = [(0.030, -0.066), (0.046, -0.074), (-0.012, -0.064), (0.012, -0.078), (0.056, -0.060), (-0.034, -0.070)][i - 40]
        m, k = lib[i % 4]; m = m.copy(); k2 = m.V[:, 0].max() / 0.0112; lo = disc.copy().xf(scale=(k2, k2, 1.1)); nx, ny = (hz(x + 0.001, y) - hz(x - 0.001, y)) / 0.002, (hz(x, y + 0.001) - hz(x, y - 0.001)) / 0.002
        tilt = rng.normal(size=2) * (0.30 if i < 40 else 0.10); nv = unit([-nx + tilt[0], -ny + tilt[1], 1.0]); u = unit(np.cross([0.2, 1, 0], nv)); M = np.stack([u, np.cross(nv, u), nv], 1) @ rot("z", rng.uniform(0, 360)); z = hz(x, y) + 0.0010 + rng.uniform(0, 0.0030) if i < 40 else 0.0016 + 0.0012 * abs(tilt[0])
        parts.append(Part(m, Ag if k == "cross" and i % 3 else Au, tris=44, low=lo, seed=80 + i, solid=False).xf(M * 0.92, (x, y, z)))
    pe = N("pearl"); c = pe.mix(srgb("#e9e1d2"), srgb("#cbbfae"), pe.noise(300, 3)); c, r, h, _ = overlays(pe, c, 0.22, 0.0, 0.15, 0.3, 0.6); Pe = pe.finish(c, r, 0.0, h)
    path = spline([(-0.052, 0.012, 0.0505), (-0.046, -0.012, 0.0530), (-0.034, -0.030, 0.0545), (-0.026, -0.0435, 0.0640), (-0.024, -0.0500, 0.0600), (-0.0225, -0.0510, 0.0480), (-0.0200, -0.0512, 0.0360)], 0.0050)
    b = merge([ellipsoid((0.0024,) * 3, 24, 14).xf(t=p) for p in path]); lo = merge([ellipsoid((0.0024,) * 3, 8, 6).xf(t=p) for p in path]); parts.append(Part(b, Pe, tris=len(lo.tris()), low=lo, seed=90))
    gp = [(0, 0), (0.0110, 0), (0.0112, 0.0010), (0.0050, 0.0030), (0.0024, 0.0060), (0.0036, 0.0085), (0.0024, 0.0110), (0.0040, 0.0140), (0.0100, 0.0190), (0.0128, 0.0260), (0.0132, 0.0330), (0.0122, 0.0330), (0.0116, 0.0262), (0.0090, 0.0205), (0, 0.0175)]
    gb = SDF.of(lathe(spline(gp, 0.0006), 160), 0.0004); gb.displace(lambda P: 0.0006 * np.abs(np.cos(np.arctan2(P[:, 1], P[:, 0]) * 6)) * smoothstep(P[:, 2], 0.013, 0.017) * smoothstep(P[:, 2], 0.027, 0.024) + 0.0001 * fbm(P, 400, 3, 4)); parts.append(Part(local(gb.finish(broad=8)), Bs, tris=620, seed=91).xf(rot("x", 52) @ rot("y", 16), (0.041, 0.006, 0.0530)))
    Rr = rot("z", -14) @ rot("y", 6) @ rot("x", 5)
    for p in parts[:-0 or None]:
        if p.m.V[:, 2].max() > 0.010 or abs(p.m.V[:, 1].mean()) < D / 2: p.xf(Rr, (0, 0, -0.0085))
        else: p.xf(rot("z", -14), (0, -0.004, 0.0))
    V = np.concatenate([p.m.V for p in parts]); c_ = (V.min(0) + V.max(0)) / 2
    for p in parts: p.xf(t=(-c_[0], -c_[1], 0))
    return parts


# ------------------------------------------------------------------ wreck
def wreck():
    W_ = wood("wood", "reclaimed-pine", 4.0, "#7c6852", 0.95, algae=0.55, silt=0.60, dirt=0.95, seed=7); Dk = wood("timber", "driftwood", 4.0, "#b09a80", 0.8, algae=0.58, silt=0.60, dirt=0.9, seed=8); Ir = metal("iron", "rusted-iron", base="#5d544b", patina="rusted-iron", pat=0.82, polish=0.1, rust=True, algae=0.4, silt=0.5, seed=9, value=0.8); Rp = rope_mat()
    L = 0.330; B = 0.070; Dp = 0.118; rng = np.random.default_rng(17); parts = []

    def hull(s, t, side):
        """Outer skin: s from stem (0) to the break (1), t from keel (0) to rail (1)."""
        s, t = np.asarray(s, np.float64), np.asarray(t, np.float64); e = np.clip(s, 0, 1.2); full = (1 - (1 - np.clip(e / 0.95, 0, 1)) ** 2.0) ** 0.62; pw = 0.92 - 0.42 * np.clip(e, 0, 1); g = np.clip(t, 0, 1.2) ** pw * (1 + 0.10 * np.sin(np.clip(t, 0, 1) * np.pi) * e)
        y = side * (0.0035 + (B * full - 0.0035 * (1 - full)) * g * (1 - 0.05 * np.clip(t - 0.75, 0, 1) * 4 * e)); z = Dp * t ** 1.05 + 0.036 * t * (1 - e) ** 2.2; x = L * (s - 0.5) - 0.062 * t ** 1.25 * (1 - e) ** 2.4 + 0.030 * (1 - t) ** 2 * (1 - e) ** 3
        return np.stack([x, y, z], -1)

    def normal(s, t, side):
        a = hull(s + 1e-3, t, side) - hull(s - 1e-3, t, side); b = hull(s, t + 1e-3, side) - hull(s, np.maximum(t - 1e-3, 0), side); n_ = np.cross(a, b); n_ /= np.linalg.norm(n_, axis=-1, keepdims=True) + 1e-12; return n_ * np.where((n_[..., 1] * side) < 0, -1, 1)[..., None]

    def strake(s0, s1, tc, dt, side, th, off, seed, share, ends, mat=W_, w=0.0155):
        ln = L * (s1 - s0); m = plank(ln, w, th, seed, 0.0005, rot_ends=min(0.018, ln * 0.2), ends=ends, checks=3, chips=5, grain=0.00034, nails=[(sx * w * 0.24, z) for z in np.arange(-ln / 2 + 0.012, ln / 2, 0.0415) for sx in (-1, 1)])
        p = Part(m, mat, share, seed=seed)

        def bend(P):
            s = s0 + (s1 - s0) * (P[:, 2] / ln + 0.5); t = tc + P[:, 0] / w * dt * (0.985); s = np.maximum(s, 0.004); return hull(s, t, side) + normal(s, t, side) * (P[:, 1] + off)[:, None]
        p.deform(bend)
        if p.m.volume() < 0: p.m.flip()
        return p
    ns = 9; dt = 0.96 / ns
    for side in (-1, 1):
        for k in range(ns):
            tc = 0.045 + dt * (k + 0.5); end = float(np.clip(1.0 - 0.30 * (k / ns) * rng.random() - 0.10 * rng.random(), 0.45, 1.0)); segs = [(0.004, end)]
            if side < 0:        # the near side is stove in, showing the frames
                if k in (4, 5): segs = [(0.004, 0.36 + 0.05 * (k - 4)), (0.70 - 0.06 * (k - 4), end * 0.97)]
                elif k == 6: segs = [(0.004, 0.47), (0.585, end * 0.9)]
                elif k == 3: segs = [(0.004, 0.62), (0.74, end)]
            elif k in (6, 7): segs = [(0.004, 0.52 + 0.1 * (7 - k)), (0.80, end)] if end > 0.88 else [(0.004, 0.55)]
            for j, (a, b) in enumerate(segs):
                if b - a < 0.05: continue
                parts.append(strake(a, b, tc, dt, side, 0.0042, 0.0004 * rng.uniform(-1, 1), 300 + k * 7 + j + (50 if side > 0 else 0), 1.15 * (b - a) + 0.15, (j > 0, True)))
        parts.append(strake(0.004, 0.86, 0.045 + dt * 6.98, dt * 0.55, side, 0.0052, 0.0040, 400 + side, 1.0, (False, True), Dk, 0.0085))       # wale
        parts.append(strake(0.004, 0.62, 1.005, 0.030, side, 0.0120, -0.0020, 410 + side, 0.8, (False, True), Dk, 0.0060))                      # cap rail
    # Frames: sawn ribs inside the skin, some standing proud where planking has gone.
    for i, s in enumerate((0.10, 0.20, 0.30, 0.40, 0.50, 0.60, 0.70, 0.79, 0.87, 0.945)):
        for side in (-1, 1):
            tp = min(1.0 + rng.uniform(-0.04, 0.10), 1.08) if s < 0.65 else rng.uniform(0.62, 1.05); ln = 0.150 * tp; m = plank(ln, 0.0085, 0.0085, 500 + i * 2 + side, 0.00055, rot_ends=0.010, ends=(False, True), checks=2, chips=6, grain=0.0004); p = Part(m, Dk, 0.62, seed=60 + i)

            def bend(P, s=s, side=side, ln=ln, tp=tp):
                t = np.clip((P[:, 2] / ln + 0.5) * tp, 0.004, 1.2); q = np.full(len(P), s); return hull(q, t, side) - normal(q, t, side) * (0.0068 + 0.0020 * (1 - t) - P[:, 1])[:, None] + np.stack([P[:, 0], 0 * t, 0 * t], 1)
            p.deform(bend)
            if p.m.volume() < 0: p.m.flip()
            parts.append(p)
    # Keel, keelson and curved stem with a scrolled billet head.
    parts.append(Part(plank(L * 1.06, 0.0150, 0.0100, 600, 0.00055, rot_ends=0.02, ends=(False, True), checks=4, chips=14, grain=0.0005), Dk, 1.5, seed=71).xf(rot("y", 90), (0.0165, 0, -0.0050)))
    parts.append(Part(plank(L * 0.92, 0.0100, 0.0110, 601, 0.00055, rot_ends=0.015, ends=(False, True), checks=3, chips=8, grain=0.0005), Dk, 0.9, seed=72).xf(rot("y", 90), (0.024, 0, 0.0085)))
    tt = np.linspace(-0.08, 1.14, 60); st = hull(np.full(60, 0.004), np.maximum(tt, 0), 1); st[:, 1] = 0; st[:, 0] -= 0.0040; st[tt < 0] = st[tt >= 0][0] + np.outer(tt[tt < 0], [-0.02, 0, 0.11]); st = resample(st, 0.001); ln = 0.001 * (len(st) - 1); T = np.gradient(st, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    p = Part(plank(ln, 0.0160, 0.0092, 602, 0.00055, checks=3, chips=14, grain=0.0005), Dk, 1.7, seed=73)

    def bend(P):
        i = np.clip((P[:, 2] / ln + 0.5) * (len(st) - 1), 0, len(st) - 1); f = np.stack([np.interp(i, np.arange(len(st)), st[:, k]) for k in range(3)], 1); d = np.stack([np.interp(i, np.arange(len(st)), T[:, k]) for k in range(3)], 1); n_ = np.stack([-d[:, 2], 0 * i, d[:, 0]], 1); return f + n_ * P[:, :1] + np.stack([0 * i, P[:, 1], 0 * i], 1)
    p.deform(bend)
    if p.m.volume() < 0: p.m.flip()
    parts.append(p)
    q = np.linspace(0, 1.55 * 2 * np.pi, 90); R = 0.0128 * np.exp(-0.17 * q); C = np.stack([st[-1, 0] - 0.0005 - np.sin(q) * R, 0 * q, st[-1, 2] - 0.0090 + 0.0128 - np.cos(q) * R + 0.0060], 1); s = SDF.of(sweep(C, round_rect(0.0100, 0.0052, 0.0014, 5), np.stack([np.ones(90), np.linspace(1.15, 0.45, 90)], 1), up=(0, 1, 0), attr=False), 0.0005)
    s.displace(lambda P: 0.0004 * fbm(P, 260, 4, 5) - 0.0008 * smoothstep(fbm(P, 90, 3, 6), 0.15, 0.45)); s.wear(4, 0.9, 70, 7); parts.append(Part(local(s.finish(broad=10)), Dk, 0.8, seed=74))
    # Fore deck on beams, planks tapering to the stem.
    for i, s in enumerate((0.16, 0.27, 0.38, 0.49)):
        hb = float(hull(s, 0.86, 1)[1]) - 0.004; m = plank(2 * hb, 0.0075, 0.0070, 620 + i, 0.00055, checks=2, chips=6, rot_ends=0.02 if i == 3 else 0, ends=(True, False)); parts.append(Part(m, Dk, 0.5, seed=80 + i).xf(rot("x", 90), (float(hull(s, 0.86, 1)[0]), 0, float(hull(s, 0.86, 1)[2]) - 0.0045)))
    for k in range(7):
        u0, u1 = -1 + 2 * k / 7, -1 + 2 * (k + 1) / 7; e = [0.50, 0.56, 0.41, 0.54, 0.60, 0.47, 0.52][k]; ln = L * (e - 0.05); w = 0.0140; m = plank(ln, w, 0.0034, 640 + k, 0.0005, rot_ends=0.022, ends=(False, True), checks=3, chips=5); p = Part(m, W_, 0.75, seed=90 + k)

        def bend(P, ln=ln, e=e, u0=u0, u1=u1, w=w):
            s = 0.05 + (e - 0.05) * (P[:, 2] / ln + 0.5); h = hull(s, np.full(len(P), 0.86), 1); u = (u0 + u1) / 2 + P[:, 0] / w * (u1 - u0) * 0.965; return np.stack([h[:, 0], u * (h[:, 1] - 0.0042), h[:, 2] + P[:, 1] + 0.0012 + 0.0025 * (1 - u * u)], 1)
        p.deform(bend)
        if p.m.volume() < 0: p.m.flip()
        parts.append(p)
    # Broken bowsprit, gammoned to the stem with rope.
    a, b = np.array([-0.095, 0.0, 0.1300]), np.array([-0.275, 0.004, 0.1930]); d = unit(b - a); ln = float(np.linalg.norm(b - a)); s = SDF.of(lathe([(0, 0), (0.0078, 0), (0.0062, ln), (0, ln)], 80), 0.0005, pad=0.003); s.cut((0, 0, ln - 0.016), (0.5, 0.2, 0.85), 0.0060, 110, 3, facet=0.2)
    s.displace(lambda P: 0.0005 * fbm(P, (420, 420, 16), 4, 4) - 0.0016 * smoothstep(np.abs(fbm(P, (90, 90, 5), 3, 5)), 0.05, 0.0)); s.wear(4, 0.9, 70, 6); x = unit(np.cross(d, [0, 1, 0])); M = np.stack([x, np.cross(d, x), d], 1); parts.append(Part(local(s.finish(broad=10)), Dk, 1.4, seed=100).xf(M, a))
    th = np.linspace(0, 5 * 2 * np.pi, 200); c0 = a + d * 0.066; coil = c0 + np.outer(np.cos(th) * 0.0086, x) + np.outer(np.sin(th) * 0.0086, [0, 1, 0]) + np.outer(th / (2 * np.pi) * 0.0036, d); parts.append(Part(rope(coil, 0.0017), Rp, tris=460, low=tube_low(coil, 0.0018, 5, step=0.0062), seed=101))
    drop = spline([coil[-1], coil[-1] + [0.002, -0.004, -0.018], coil[-1] + [0.012, -0.010, -0.052], coil[-1] + [0.018, -0.016, -0.080], coil[-1] + [0.024, -0.030, -0.104]], 0.003); parts.append(Part(rope(drop, 0.0016), Rp, tris=170, low=tube_low(drop, 0.0017, 5, step=0.0085), seed=102))
    # Hawse pipes, bolts and a shroud chainplate.
    fit = []
    for side in (-1, 1):
        h0, n0 = hull(0.13, 0.70, side), normal(0.13, 0.70, side); x = unit(np.cross(n0, [0, 0, 1])); M = np.stack([x, np.cross(n0, x), n0], 1); parts.append(forge([lathe([(0.0042, -0.004), (0.0078, -0.004), (0.0078, 0.0030)] + arc((0.0064, 0.0034), 0.0016, 0, 180, 8) + [(0.0042, 0.0020)], 60, True)], Ir, 0.00045, 110, pit=0.0003, share=0.5, place=lambda q: q.xf(M, h0 + n0 * 0.0014), broad=8))
        ss = np.arange(0.06, 0.80, 0.075); tb = 0.045 + dt * 6.98; pt = [hull(s, tb, side) + normal(s, tb, side) * 0.0064 for s in ss]; fit += studs(pt, [normal(s, tb, side) for s in ss], 0.0021)
    fl = merge([f for f in fit]); parts.append(Part(fl, Ir, tris=len(fl.tris()) if len(fl.tris()) < 700 else 700, seed=120))
    parts[-1].lod_tris = 0
    # Heel to port, bow up, keel sunk in the bed; loose planks beside the hole.
    R_ = rot("z", 16) @ rot("x", 13) @ rot("y", 4)
    for p in parts: p.xf(R_, (0.022, 0.010, -0.0035))
    for i, (x, y, yaw, ln, tl) in enumerate(((0.050, -0.098, 78, 0.120, 3), (-0.066, -0.110, 116, 0.085, -4), (0.128, -0.082, 40, 0.070, 5))):
        parts.append(Part(plank(ln, 0.0145, 0.0042, 700 + i, 0.0005, rot_ends=0.016, checks=3, chips=8), W_, 0.5, seed=130 + i).xf(rot("x", 90)).xf(rot("y", tl)).xf(rot("z", yaw), (x, y, 0.0022)))
    V = np.concatenate([p.m.V for p in parts]); c_ = (V.min(0) + V.max(0)) / 2
    for p in parts: p.xf(t=(-c_[0], -c_[1], 0))
    return parts


# ------------------------------------------------------------------ wheel
def wheel():
    Mh = wood("mahogany", "mahogany-antique", 6.0, "#8a6f56", 0.85, hue=0.516, sat=0.86, algae=0.42, silt=0.5, dirt=0.9, seed=3); Wd = wood("wood", "reclaimed-pine", 5.0, "#7c6852", 0.9, algae=0.52, silt=0.55, seed=5); Bs = metal("brass", "aged-brass", tile=8.0, base="#c39a50", pat=0.60, polish=0.55, algae=0.28, silt=0.4, seed=6, value=0.80); parts = []
    zc = 0.118; yw = -0.0205; top = []
    # Rim: eight felloes, moulded both edges, grain running round.
    r0, r1, th = 0.0500, 0.0625, 0.0100; h = th / 2
    prof = [(r0, -h * 0.55), (r0 + 0.0012, -h * 0.80), (r0 + 0.0026, -h * 0.80), (r0 + 0.0034, -h), (r1 - 0.0034, -h), (r1 - 0.0026, -h * 0.80), (r1 - 0.0012, -h * 0.80), (r1, -h * 0.50)]; prof = prof + [(r, -y) for r, y in prof[::-1]]
    s = SDF.of(lathe(prof, 360, True), 0.00042)

    def rim(P):
        a = np.arctan2(P[:, 1], P[:, 0]); r = np.hypot(P[:, 0], P[:, 1]); u = (a / (2 * np.pi) * 8 + 0.5) % 1; k = np.floor(a / (2 * np.pi) * 8 + 0.5); d = np.minimum(u, 1 - u) * 2 * np.pi * r / 8; return -0.0011 * (1 - smoothstep(d, 0.0002, 0.0010)) + (_h(k, 3) - 0.5) * 0.0006 + 0.00030 * fbm(np.stack([r, P[:, 2], a * r], 1), (520, 520, 16), 4, 5)
    s.displace(rim); s.wear(4, 0.9, 60, 6); s.chip(18, (0.0012, 0.0045), 7); s.cut((-0.0600, 0.0190, 0), (-0.93, 0.35, 0), 0.0016, 120, 8, bowl=-20)
    m = s.finish(broad=14); a = np.arctan2(m.V[:, 1], m.V[:, 0]); r = np.hypot(m.V[:, 0], m.V[:, 1]); nv = m.normals(); m.at["pc"] = np.stack([r, m.V[:, 2], a * 0.056], 1).astype(F32); m.at["pn"] = np.stack([nv[:, 0] * np.cos(a) + nv[:, 1] * np.sin(a), nv[:, 2], nv[:, 0] * 0], 1).astype(F32); top.append(Part(m, Mh, 3.2, seed=1))
    # Turned spokes and grips; one grip has snapped off.
    for k in range(8):
        pr = [(0, 0.012), (0.0050, 0.012), (0.0050, 0.0165), (0.0034, 0.0180), (0.0040, 0.0195), (0.0034, 0.0210), (0.0030, 0.0240), (0.0046, 0.0310), (0.0049, 0.0350), (0.0040, 0.0420), (0.0032, 0.0445), (0.0042, 0.0460), (0.0042, 0.0475), (0.0036, 0.0500), (0.0036, 0.0640), (0.0048, 0.0650), (0.0048, 0.0668), (0.0032, 0.0685),
              (0.0034, 0.0720), (0.0050, 0.0790), (0.0054, 0.0840), (0.0046, 0.0895), (0.0028, 0.0920), (0, 0.0925)]; sp = SDF.of(lathe(spline(pr, 0.0004), 96), 0.0004)
        if k == 5: sp.cut((0, 0, 0.0715), (0.4, 0.3, 0.87), 0.0022, 300, 9, facet=0.2)
        sp.displace(lambda P: 0.00026 * fbm(P, (600, 600, 20), 4, 20 + k) - 0.0009 * smoothstep(np.abs(fbm(P, (160, 160, 8), 2, 30 + k)), 0.035, 0.0)); sp.wear(3, 0.9, 70, 21 + k); sp.chip(4, (0.001, 0.003), 31 + k); top.append(Part(local(sp.finish(broad=12)), Mh, 1.05, seed=10 + k).xf(rot("x", -90)).xf(rot("z", 45 * k + 11)))
    hub = SDF.of(lathe([(0, -0.0100), (0.0120, -0.0100), (0.0150, -0.0082), (0.0172, -0.0070), (0.0180, -0.0050), (0.0180, 0.0050), (0.0172, 0.0070), (0.0150, 0.0082), (0.0120, 0.0100), (0, 0.0100)], 160), 0.0004); hub.displace(lambda P: 0.00022 * fbm(P, (420, 40, 420), 4, 40)); hub.wear(3, 0.9, 70, 41); hub.chip(8, (0.001, 0.003), 42); top.append(Part(local(hub.finish(broad=12)), Mh, 0.9, seed=30))
    for sy in (-1, 1):      # brass rings with screws, and hub cap
        ms = [lathe([(0.0528, h - 0.0004), (0.0592, h - 0.0004), (0.0592, h + 0.0007), (0.0586, h + 0.0010), (0.0534, h + 0.0010), (0.0528, h + 0.0007)], 240, True)]
        for k in range(16): a = 2 * np.pi * (k + 0.5) / 16; ms.append(lathe([(0, h), (0.0011, h), (0.0011, h + 0.0013), (0.0006, h + 0.0017), (0, h + 0.0017)], 12).xf(t=(math.cos(a) * 0.0560, math.sin(a) * 0.0560, 0)))
        ms.append(lathe([(0, 0.0095), (0.0110, 0.0095), (0.0110, 0.0108), (0.0092, 0.0116), (0.0085, 0.0112), (0.0060, 0.0124), (0.0052, 0.0150), (0.0036, 0.0166), (0, 0.0170)], 90)); g = merge(ms).xf(rot("x", 0 if sy > 0 else 180)); parts_ = [Mesh(q.V, q.Q, q.T).xf(rot("x", 0 if sy > 0 else 180)) for q in ms]
        top.append(forge(parts_, Bs, 0.00036, 50 + sy, 0, 0.00012, 0.0001, 1.9 if sy > 0 else 1.4, chips=6, broad=8))
    M = rot("x", 90) @ np.eye(3, dtype=F32)
    for p in top: p.xf(M).xf(rot("y", 6)).xf(rot("x", -3), (0, yw, zc))
    parts += top
    # Pedestal: chamfered post with a cap, brass axle bearing and knees on a scrap of deck.
    po = SDF.of([mould_rect([(0.0, 0.002), (0.0, 0.020), (-0.0030, 0.0235), (-0.0030, 0.128), (0.0, 0.1310), (0.0, 0.1375), (0.0022, 0.1390), (0.0032, 0.1410), (0.0032, 0.1445), (0.0010, 0.1460), (-0.0060, 0.1490)], 0.0135, 0.0125).xf(t=(0, 0.0060, 0))], 0.0005)
    po.displace(lambda P: 0.0004 * fbm(P, (420, 420, 15), 4, 60) - 0.0016 * smoothstep(np.abs(fbm(P, (75, 75, 5), 3, 61)), 0.045, 0.0)); po.cut((0.012, 0.018, 0.142), (0.7, 0.5, 0.5), 0.0040, 90, 62, facet=0.2); po.wear(5, 0.95, 60, 63); po.chip(24, (0.0014, 0.0055), 64); parts.append(Part(local(po.finish()), Wd, 1.7, seed=40))
    parts.append(forge([lathe([(0, -0.0085), (0.0040, -0.0085), (0.0040, 0.0125), (0.0062, 0.0125), (0.0062, 0.0155), (0, 0.0155)], 48).xf(rot("x", 90), (0, -0.0050, zc)), box(0.0220, 0.0018, 0.0280, (0, -0.0040, zc)), box(0.020, 0.0016, 0.008, (0, -0.0052, 0.030))], Bs, 0.0004, 70, 0.0004, 0.00012, 0.0001, 0.6, broad=8))
    for i, (x, w, ln, y) in enumerate(((-0.0520, 0.0200, 0.066, 0.004), (-0.0315, 0.0190, 0.082, -0.002), (-0.0110, 0.0200, 0.090, 0.001), (0.0098, 0.0195, 0.084, 0.003), (0.0300, 0.0190, 0.088, -0.003), (0.0505, 0.0200, 0.060, 0.006))): parts.append(Part(plank(ln, w, 0.0062, 800 + i, 0.0005, rot_ends=0.014, checks=3, chips=8, nails=[(sx * 0.005, z) for sx in (-1, 1) for z in (-0.022, 0.022)]), Wd, 0.75, seed=50 + i).xf(rot("x", 90), (x, y, 0.0008 + 0.0005 * (i % 2))))
    for y in (-0.022, 0.024): parts.append(Part(plank(0.112, 0.0090, 0.0090, 820 + int(y * 1000), 0.0005, rot_ends=0.010, checks=2, chips=8), Wd, 0.5, seed=60).xf(rot("y", 90), (0, y, -0.0062)))
    for sx in (-1, 1):      # sawn knees
        kn = SDF.of(prism([(0, 0), (0.0260, 0), (0.0245, 0.0035), (0.0130, 0.0090), (0.0060, 0.0200), (0.0040, 0.0330), (0, 0.0345)], -0.0045, 0.0045).xf(rot("x", 90)).outward(), 0.00045); kn.displace(lambda P: 0.0003 * fbm(P, (260, 420, 26), 4, 70)); kn.wear(4, 0.9, 70, 71); kn.chip(8, (0.001, 0.004), 72)
        parts.append(Part(local(kn.finish(broad=10)), Wd, 0.45, seed=62 + sx).xf(rot("z", 0 if sx > 0 else 180), (sx * 0.0118, 0.0060, 0.0036)))
    for p in parts: p.xf(t=(0, 0.004, 0))
    return parts


ASSETS = {
    "sunken-chest": (chest, {"name": "Sunken treasure chest", "category": "treasure", "affectsWater": "neutral", "opts": {"tris": 13800}, "materialNote": "Cast resin with an oak, iron and brass finish. Inert. Real oak would tint the water; real brass or coins would leach copper."}),
    "ship-bow-wreck": (wreck, {"name": "Wrecked ship's bow", "category": "nautical", "affectsWater": "lowers", "opts": {"tris": 13900, "margin": 0.0016, "lod1_parts": True, "spheres": 11}, "materialNote": "Weathered, pre-soaked softwood on an oak frame. Releases tannins that tint the water and nudge pH down, mostly in soft water. The open hull shelters shoaling fish."}),
    "ships-wheel": (wheel, {"name": "Ship's wheel", "category": "nautical", "affectsWater": "neutral", "opts": {"tris": 13800}, "materialNote": "Cast resin with a mahogany and brass finish. Inert."}),
}
