"""Electric blue crayfish and vampire crab: blender ... --python crustaceans.py -- electric-blue-crayfish vampire-crab"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from critlib import *

along = lambda P: clamp(0.5 - P[..., 0])


def to_world(p, R, t):
    """Place a part sculpted in a local frame; its paint keeps seeing local coordinates."""
    p.V, p.N, p.R, p.t = p.V @ R.T + t, p.N @ R.T, R, np.asarray(t, float); p.C[:, 0] = along(p.V); return p

def claw_sdf(L, W, H, gape=11, teeth=7, tip=0.10):
    """Chela in a local frame: wrist at the origin, fingers towards +X, movable finger on the +Y side, opened by `gape` degrees.
    Palm with the fixed finger and the movable finger are each a rounded blade between two margin curves."""
    k = lambda s, *p: Curve1(*[(x * L, y * s) for x, y in p])
    lo = k(W, (0, -.17), (.07, -.27), (.26, -.46), (.48, -.49), (.70, -.39), (.88, -.22), (.96, -.11), (1, -.04)); hi = k(W, (0, .17), (.07, .27), (.24, .45), (.42, .46), (.50, .30), (.56, .02), (.64, -.13), (.84, -.10), (1, .02)); th = k(H, (0, .32), (.10, .40), (.30, .50), (.48, .45), (.62, .30), (.82, .20), (1, tip))
    lo2 = k(W, (.44, .14), (.53, .13), (.64, .08), (.82, .05), (.97, -.02)); hi2 = k(W, (.44, .40), (.52, .50), (.64, .47), (.80, .32), (.91, .16), (.97, .05)); th2 = k(H, (.44, .28), (.54, .37), (.70, .28), (.86, .18), (.97, tip))
    a = math.radians(gape); hinge = np.array([.47 * L, .28 * W]); ca, sa = math.cos(a), math.sin(a); rng = np.random.default_rng(3); bumps = []
    turn = lambda x, y, s: ((x - hinge[0]) * ca + s * (y - hinge[1]) * sa + hinge[0], -s * (x - hinge[0]) * sa + (y - hinge[1]) * ca + hinge[1])          # s = 1 into the frame of the movable finger, -1 back
    for i in range(teeth):
        x = L * (.62 + .30 * (i + 0.5) / teeth); r = H * (.085 - .045 * i / teeth) * (1.5 if i == 1 else 0.8 + 0.4 * rng.random()); bumps.append((np.array([x, float(hi(x)), 0]), r)); xd, yd = turn(x - 0.4 * L * .30 / teeth, float(lo2(x)), -1); bumps.append((np.array([xd, yd, 0]), r))
    def blade(x, y, z, l_, h_, t_, x0, x1):
        c = clamp(x, x0, x1); b, t, m = l_(c), h_(c), t_(c); w = np.maximum((t - b) / 2, 1e-4); r = (np.abs((y - (b + t) / 2) / w) ** 2.3 + np.abs(z / m) ** 2.3) ** (1 / 2.3); d = (r - 1) * np.minimum(w, m); e = x - c; return np.sqrt(np.maximum(d, 0) ** 2 + e ** 2) + np.minimum(d, 0)
    def f(P):
        x, y, z = (P[..., i].astype(np.float64) for i in range(3)); d = blade(x, y, z, lo, hi, th, 0, L); xd, yd = turn(x, y, 1); d = smin(d, blade(xd, yd, z, lo2, hi2, th2, .44 * L, .97 * L), 0.0035)
        for c, q in bumps: d = smin(d, np.linalg.norm(P - c, axis=-1) - q, 0.003)
        return d.astype(np.float32)
    return f


# ================================================================ crayfish
def crayfish():
    img = plate("critters/crayfish-shell.png"); soft_ = plate("critters/crayfish-shell.png", 9); parts = []
    deep, mid_, pale, cream = hexc("#0a2f9e"), hexc("#1761d8"), hexc("#69b4f2"), hexc("#dfe8ee")
    top = Curve1((-0.50, .075), (-0.36, .118), (-0.20, .152), (-0.05, .172), (0.02, .182), (0.10, .197), (0.20, .204), (0.30, .196), (0.38, .176), (0.44, .160))
    half = Curve1((-0.42, .050), (-0.36, .066), (-0.25, .084), (-0.10, .096), (0.0, .100), (0.10, .112), (0.20, .114), (0.30, .098), (0.38, .070), (0.42, .050))
    def skin(P, N, tile=0.30, light=0.0):
        c = triplanar(img, P, N, tile); g = lum(c) / np.maximum(lum(triplanar(soft_, P, N, tile)), 1e-3); m = clamp(lum(c) * 2.2 + 0.55 * fbm(P, 8, 4, 2) + light - 0.04)
        col = mix(mix(deep, mid_, clamp(m * 1.6)), pale, clamp(m - 0.60) * 0.9); vein = smooth(0.16, 0.02, np.abs(fbm(P, 17, 4, 12))) * smooth(-0.1, 0.35, fbm(P, 6, 3, 13)); col = mix(col, hexc("#071c4f"), 0.60 * vein); return col * (0.50 + 0.50 * clamp(g, 0.3, 1.8))[:, None], g
    def granules(P, spacing, size, amount, seed=1):
        d, _, r = spots(P, spacing, seed); d = d + spacing * 0.07 * vnoise(P, 2.2 / spacing, seed + 5); return (r < amount) * np.sqrt(clamp(1 - (d / (spacing * size * (0.35 + 0.80 * (r / amount) ** 0.8))) ** 2))
    an0 = lambda u, v, P: (along(P), 0 * u, 0 * u, 0 * u + 1)

    # ---- carapace: arched half shell with cervical groove, areola lines and granular cheeks
    pm = np.radians(134); xa, xb = 0.425, 0.012; cz = lambda x: (top(x), 0.050 + 0.035 * smooth(0.30, 0.42, x))
    groove = lambda x, q: x - (0.205 + 0.115 * smooth(0.1, 0.72, q) - 0.02 * bump(q, 0.95, 0.15))   # runs back over the midline, forward on the flanks
    def cf(u, q):
        s, c = np.minimum(u, 1), np.minimum(q, 1); ph = c * pm; x = lerp(xa, xb, s) - 0.085 * smooth(0.55, 1, c) * (1 - s) ** 2 + 0.016 * bump(c, 0.0, 0.5) * smooth(0.85, 1, s)
        t, b = cz(x); f = (1 - np.cos(ph)) / (1 - np.cos(pm)); inn = np.maximum(u - 1, 0) * 1.2 + np.maximum(q - 1, 0) * 1.1; y = half(x) * np.sin(ph) ** 0.82 * (1 - inn); z = lerp(lerp(t, b, f), (t + b) / 2, inn)
        g = 0.0045 * bump(groove(x, c), 0, 0.012); return np.stack([x, np.where(q <= 0, 0, y * (1 - g / 0.1)), z - g * np.cos(ph) * 0.8], -1)
    def cp(c):
        P, N, q = c["P"], c["N"], clamp(c["v"]); col, g = skin(P, N); gr = bump(groove(P[:, 0], q), 0, 0.007); ar = bump(np.abs(P[:, 1]), 0.012 + 0.012 * np.abs((P[:, 0] - 0.10) / 0.1) ** 1.5, 0.0022) * smooth(0.22, 0.18, P[:, 0])
        b = granules(P, 0.0115, 0.42, 0.7) * smooth(0.25, 0.55, q); b2 = granules(P, 0.030, 0.17, 0.35, 5) * smooth(0.3, 0.6, q) * (P[:, 0] > 0.2); rear = smooth(0.965, 0.985, c["u"])
        col = mix(col, pale, clamp(0.36 * b + 0.55 * b2 + 0.35 * rear + 0.30 * smooth(0.82, 1, q))) * (1 - 0.55 * gr - 0.35 * ar)[:, None]
        return dict(col=col, rough=0.26 + 0.10 * (1 - clamp(g)) + 0.08 * gr, disp=0.0009 * b + 0.0022 * b2 + 0.0005 * (g - 1) - 0.0022 * gr - 0.0012 * ar + 0.0010 * rear, cav=1 - 0.55 * gr - 0.35 * ar - 0.6 * smooth(1.0, 1.05, c["u"]))
    p = surface("carapace", cf, np.r_[np.linspace(0, 1, 17), 1.05], np.r_[np.linspace(0, 1, 12), 1.05], cp, an0, sew=True, flip=True); p.open = True; mirrored(p); parts.append(p)

    # ---- rostrum: concave blade with raised margins and lateral spines
    rw = Curve1((0, .026), (0.25, .0285), (0.55, .0235), (0.68, .0215), (0.72, .0125), (0.88, .0060), (1, .0006))
    def rf(u, v):
        a = 2 * np.pi * v; w = rw(u); c, s = np.cos(a), np.sin(a); rim = 0.0045 * np.abs(c) ** 3 * (1 - u) ** 0.4 * (s > 0) * smooth(0.05, 0.50, u)
        return np.stack([lerp(0.350, 0.500, u), w * c, lerp(0.1795, 0.172, u) - (0.0050 + 0.0165 * (w * c / 0.04) ** 2) * (1 - smooth(0.08, 0.55, u)) + 0.0050 * s * (1 - 0.6 * u) + rim], -1)
    def rp(c):
        col, g = skin(c["P"], c["N"]); e = np.abs(np.cos(2 * np.pi * c["v"])) ** 8; col = mix(col, pale, 0.22 * e * smooth(0.2, 0.6, c["u"]) + 0.25 * smooth(0.62, 0.9, c["u"])); return dict(col=mix(col, hexc("#e8b07a"), 0.7 * smooth(0.90, 1.0, c["u"])), rough=0.28, disp=0.0004 * (g - 1), cav=0.8 + 0.2 * e)
    parts.append(surface("rostrum", rf, [0, 0.2, 0.42, 0.62, 0.69, 0.73, 0.86, 1], np.linspace(-0.25, 0.75, 11), rp, an0, closed=True))

    # ---- abdomen: six tergites with pointed pleura
    xs = np.array([0.030, -0.038, -0.108, -0.172, -0.232, -0.288, -0.352])
    droop = lambda P: P + np.stack([0 * P[..., 0], 0 * P[..., 0], 0.020 * bump(P[..., 0], -0.15, 0.10) - 0.25 * np.maximum(-0.05 - P[..., 0], 0) ** 1.35], -1)
    def tergite(i):
        x0, ln = xs[i], xs[i] - xs[i + 1]; pmx = np.radians(118 if i < 5 else 150)
        def fn(u, q):
            s, c = np.minimum(u, 1), np.minimum(q, 1); ph = c * pmx; plv = smooth(0.62, 1.0, c); sx = lerp(s, 0.30 + 0.62 * s, plv * (0.85 if i < 5 else 0)); x = x0 - ln * sx - plv * ln * 0.10
            inn = 0.050 * (1 - smooth(-0.2, 0.35, s)) - 0.014 * smooth(0.75, 0.97, s) + np.maximum(u - 1, 0) * 1.5 + np.maximum(q - 1, 0) * 1.0; t, w = top(x), half(x) * (0.92 if i == 0 else 1.0); b = 0.046 + 0.018 * smooth(-0.2, -0.36, x)
            y = w * np.sin(np.minimum(ph, np.pi / 2 + 0.12)) ** 0.85 * (1 - inn); z = lerp(t, b - (0.010 * bump(s, 0.6, 0.35) if i < 5 else 0), (1 - np.cos(ph)) / (1 - np.cos(pmx))); return droop(np.stack([x, np.where(q <= 0, 0, y), lerp(z, (t + b) / 2, inn * 0.9)], -1))
        def pt(c):
            P, N, s, q = c["P"], c["N"], c["u"], clamp(c["v"]); col, g = skin(P, N); edge = bump(s, 0.955, 0.035); tr = bump(s, 0.30, 0.03) * smooth(0.75, 0.6, q); col = mix(col, pale, clamp(0.40 * edge + 0.38 * smooth(0.70, 0.98, q))); fr = smooth(0.30, 0.02, s); col = mix(col, deep * 0.8, 0.5 * fr)
            return dict(col=col * (1 - 0.30 * tr)[:, None], rough=0.25 + 0.08 * (1 - clamp(g)), disp=0.0004 * (g - 1) + 0.0010 * edge - 0.0012 * tr + 0.0012 * bump(q, 0.66, 0.03), cav=1 - 0.4 * tr - 0.5 * fr - 0.5 * smooth(1.0, 1.05, s))
        p = surface(f"tergite{i}", fn, np.r_[-0.18, np.linspace(0, 1, 6), 1.05], np.r_[np.linspace(0, 1, 10), 1.05], pt, an0, sew=True, flip=True); p.open = True; mirrored(p); return p
    parts += [tergite(i) for i in range(6)]

    # ---- body underneath
    def bf(u, v):
        x = lerp(0.395, -0.350, u); a = 2 * np.pi * v; e = np.sqrt(np.maximum(1 - (1 - np.minimum(u / 0.06, 1)) ** 2, 0)) * np.sqrt(np.maximum(1 - np.maximum((u - 0.94) / 0.06, 0) ** 2, 0)); t, b = top(x) - 0.010, 0.046 + 0.020 * smooth(0.25, 0.40, x) + 0.012 * smooth(-0.2, -0.36, x)
        return droop(np.stack([x, half(x) * 0.88 * np.cos(a) * e, (t + b) / 2 + (t - b) / 2 * np.sin(a) * e], -1))
    def bp(c):
        col, g = skin(c["P"], c["N"], light=0.25); P = c["P"]; st = np.sin(P[:, 0] * 190); y = np.abs(P[:, 1]); f = smooth(0.335, 0.365, P[:, 0]); col = mix(col, hexc("#8fb4cf"), clamp(0.45 * smooth(-0.3, -0.8, c["N"][:, 2]) + 0.30 * f * smooth(0.135, 0.10, P[:, 2])))
        jaw = f * clamp(bump(y, 0, 0.0013) * (P[:, 2] < 0.125) + bump(P[:, 2] + 0.35 * y, 0.128, 0.0016) + bump(P[:, 2] - 0.20 * y, 0.100, 0.0014) * (y < 0.036) + bump(y - 0.30 * (0.12 - P[:, 2]), 0.026, 0.0014) * (P[:, 2] < 0.122))        # epistome, mandibles and their sutures
        return dict(col=col * (1 - 0.6 * jaw)[:, None], rough=0.35, disp=0.0010 * st * (1 - f) - 0.0020 * jaw + 0.0010 * f * vnoise(P, 140, 5), cav=(0.85 + 0.15 * st * (1 - f)) * (1 - 0.4 * jaw))
    parts.append(surface("core", bf, np.r_[0, 0.012, 0.04, 0.09, np.linspace(0.15, 0.92, 10), 0.97, 1.0], np.linspace(-0.25, 0.75, 13), bp, an0, closed=True, uvscale=0.5))

    # ---- tail fan
    bz = droop(np.array([[-0.345, 0, 0.098]]))[0]
    def leaf(name, yaw, L_, W_, base, prof, ph, thick=0.0045, split=None, drop=4, copy=True):
        R = rot("Z", yaw) @ rot("Y", -drop); w = Curve1(*prof); base = np.array(base)
        def fn(u, v):
            a = 2 * np.pi * v; c, s = np.cos(a), np.sin(a); ww = W_ * w(u); z = thick * s * (1 - 0.55 * u) + 0.0032 * bump(c, 0, 0.16) * (s > 0) * (1 - 0.5 * u) - 0.018 * (c * ww / W_) ** 2 * u; return np.stack([-u * L_, ww * c, z], -1) @ R.T + base
        def pt(c):
            col, g = skin(c["P"], c["N"], 0.26); t = np.cos(2 * np.pi * c["v"]); ray = np.sin(t * 46 + 2 * vnoise(c["P"], 30, 3)) * smooth(0.45, 0.8, c["u"]); rib = bump(t, 0, 0.07); e = smooth(0.80, 1.0, np.maximum(np.abs(t), c["u"])); d = bump(c["u"], split, 0.012) if split else 0 * t
            return dict(col=mix(col, pale, clamp(0.55 * e + 0.22 * rib + 0.10 * ray)) * (1 - 0.45 * d)[:, None], rough=0.27, disp=0.0004 * ray + 0.0004 * (g - 1) - 0.0012 * d, cav=1 - 0.4 * d)
        p = surface(name, fn, [0, 0.12, 0.3, 0.5, 0.7, 0.86, 0.96, 1.0], np.linspace(-0.25, 0.75, 11), pt, lambda u, v, P: (along(P), 0.6 * u, 0 * u + TAIL, 0 * u + ph), closed=True); parts.append(p)
        if copy: mirrored(p, phase=1 - ph)
        def rim(u):  # distal margin that carries the setae
            a = np.pi * lerp(0.10, 0.90, np.asarray(u, float)); uu = np.minimum(0.62 + 0.38 * np.sin(a) ** 0.8, 0.985); y = np.cos(a) * W_ * w(uu) * 0.98; return np.stack([-uu * L_, y, -0.012 * (y / W_) ** 2], -1) @ R.T + base
        parts.append(fringe(name + "-setae", rim, 0.020, (-1, 0, 0), 60, hexc("#a9b9c4"), TAIL, ph, nu=9, alpha=0.8, curl=0.0, copy=copy, lean=0.0, seed=len(parts)))
    oval = ((0, .30), (.2, .62), (.5, .95), (.7, 1), (.88, .80), (.97, .42), (1, .02))
    leaf("telson", 0, 0.150, 0.046, bz + [0, 0, 0.004], ((0, .80), (.3, .92), (.6, .86), (.85, .72), (.96, .42), (1, .02)), 0.5, split=0.60, copy=False)
    leaf("uropod-in", 27, 0.158, 0.043, bz + [0.004, 0.024, -0.003], oval, 0.3); leaf("uropod-out", 54, 0.162, 0.048, bz + [0.006, 0.034, -0.008], oval, 0.3, split=0.62)

    # ---- limbs
    def leg_paint(tipcol="#e2a56c", tile=0.22):
        def f(c):
            col, g = skin(c["P"], c["N"], tile, 0.10); u = c["u"]; col = mix(col, hexc("#c9a58a"), 0.50 * c["joint"]); col = mix(col, hexc(tipcol), 0.75 * smooth(lerp(c["kn"][-2], 1, 0.55), 1, u)); b = granules(c["P"], 0.012, 0.25, 0.3, 4)
            return dict(col=mix(col, pale, 0.4 * b), rough=0.28, disp=0.0003 * (g - 1) + 0.0007 * b)
        return f
    lg, pl_ = leg_paint(), leg_paint("#69b4f2"); hz = 0.062
    def still(p):  # rigid base segments
        for r in [p] + p.copies: r.C[:, 1] = 0
        return p
    LEGS = [([(.235, .050, hz), (.300, .125, .118), (.330, .160, .095), (.372, .185, .035), (.392, .190, .002)], [(.0125, .0110), (.0095, .0115), (.0105, .0090), (.0065, .0012)], 0.10),
            ([(.185, .052, hz), (.225, .150, .128), (.236, .192, .098), (.250, .232, .028), (.256, .240, .001)], [(.0125, .0110), (.0095, .0115), (.0100, .0080), (.0060, .0012)], 0.35),
            ([(.135, .052, hz), (.120, .160, .128), (.108, .203, .096), (.085, .245, .024), (.076, .254, .001)], [(.0118, .0105), (.0090, .0105), (.0088, .0068), (.0050, .0008)], 0.60),
            ([(.085, .050, hz), (.028, .140, .122), (-.005, .178, .092), (-.055, .215, .022), (-.070, .222, .001)], [(.0110, .0098), (.0085, .0098), (.0080, .0062), (.0046, .0008)], 0.85)]
    for i, (pts, rr, ph) in enumerate(LEGS):
        rr = [(0.86 * a, 0.84 * b) for a, b in rr]
        parts.append(jointed(f"leg{i + 2}", pts, rr, lg, LEG, ph)); parts.append(fringe(f"leghair{i}", Spline(pts[2:4]), 0.014, (0, 0.4, -1), 26, hexc("#8f9aa5"), LEG, ph, nu=3, alpha=0.7, seed=i))
        if i < 2:
            a, b = np.array(pts[3]), np.array(pts[4]); parts.append(jointed(f"pinch{i}", [a + [.004, -.007, .006], lerp(a, b, .5) + [.007, -.006, .002], b + [.004, -.001, .002]], [(.0042, .0044), (.0040, .0008)], lg, LEG, ph, sides=5))
    # great claws: arm and sculpted chela
    wrist = np.array([.505, .150, .064]); parts.append(jointed("arm", [(.285, .058, .070), (.372, .128, .104), (.452, .158, .078), (.498, .152, .066)], [(.0150, .0165), (.0165, .0205), (.0200, .0160)], pl_, CLAW, 0.15, sides=9, crease=0.78)); L_, W_, H_ = 0.300, 0.096, 0.058
    def chp(c):
        P, N = c["P"], c["N"]; col, g = skin(P, N, 0.28); f = smooth(L_ * 0.50, L_ * 0.98, P[:, 0]); b = granules(P, 0.0125, 0.30, 0.55, 2) * (0.35 + 0.65 * smooth(-0.3, 0.5, np.abs(P[:, 1]) / (W_ * 0.5))) * (1 - 0.7 * f); d, _, _ = spots(P, 0.02, 9); pit = smooth(0.0022, 0.0008, d) * f
        col = mix(col, mix(pale, cream, 0.35), 0.50 * b); col = mix(col, hexc("#e39a56"), 0.85 * smooth(L_ * 0.86, L_ * 0.97, P[:, 0])); gap = smooth(0.012, 0.0, np.abs(P[:, 1] - 0.010)) * smooth(L_ * 0.55, L_ * 0.62, P[:, 0]); col = mix(col, cream * 0.8, 0.35 * gap)
        return dict(col=col * (1 - 0.4 * pit)[:, None], rough=0.27 + 0.05 * (1 - clamp(g)), disp=0.0016 * b + 0.0005 * (g - 1) - 0.0006 * pit)
    ch = sculpt("chela", claw_sdf(L_, W_, H_), (-0.02, -0.065, -0.040), (L_ + 0.015, 0.110, 0.040), 0.0028, 1300, chp, lambda V: (0 * V[:, 0], 0.35 + 0.65 * clamp(V[:, 0] / L_), 0 * V[:, 0] + CLAW, 0 * V[:, 0] + 0.15), relax=1, group=lambda P, N: np.where(N[:, 2] > 0, 0, 1), extr=0.012)
    to_world(ch, rot("Z", -9) @ rot("Y", 7) @ rot("X", -18), wrist); mirrored(ch, phase=0.65); parts.append(ch)

    # ---- head: eyes, antennae, mouthparts
    ec, er = np.array([.418, .037, .151]), .0135; efn = lambda u, v: ec + er * np.stack([np.sin(np.pi * u) * np.cos(2 * np.pi * v) * 1.1, np.cos(np.pi * u), np.sin(np.pi * u) * np.sin(2 * np.pi * v)], -1)
    e = surface("eye", efn, np.linspace(0, 1, 8), np.linspace(0, 1, 13), lambda c: dict(col=mix(hexc("#050506"), hexc("#1c1714"), 0.5 + 0.5 * vnoise(c["P"], 500, 2)), rough=0.10), lambda u, v, P: (along(P), 0 * u, 0 * u + EYE, 0 * u + 1), closed=True); mirrored(e); parts.append(e)
    parts.append(still(jointed("eyestalk", [(.388, .012, .148), (.404, .024, .150), (.416, .034, .151)], [(.010, .010), (.010, .011)], pl_, BODY, 1.0, sides=8)))
    parts.append(still(jointed("antenna-base", [(.375, .046, .106), (.418, .056, .112), (.452, .058, .118), (.482, .060, .124)], [(.0155, .0140), (.0125, .0110), (.0098, .0080)], pl_, ANTENNA, 0.0, sides=8)))
    parts.append(still(jointed("antennule-base", [(.390, .012, .132), (.430, .015, .136), (.460, .017, .140)], [(.0082, .0070), (.0060, .0045)], pl_, ANTENNA, 0.0, sides=6)))
    parts.append(jointed("maxilliped", [(.330, .016, .064), (.398, .019, .078), (.432, .018, .066), (.446, .014, .046), (.446, .009, .032)], [(.0125, .0120), (.0105, .0095), (.0082, .0070), (.0056, .0018)], pl_, LEG, 0.2, sides=7))
    parts.append(fringe("mxp-hair", Spline([(.340, .010, .062), (.398, .011, .072), (.440, .009, .052)]), 0.016, (0.2, -0.6, -0.8), 34, hexc("#b8a48c"), LEG, 0.2, nu=4))
    def scale_fn(u, v): t = 2 * v - 1; w = 0.0165 * Curve1((0, .5), (.4, 1), (.75, .75), (1, .05))(u); return np.stack([.402 + .082 * u, .068 + w * t + .010 * u, .126 + .004 * u - .010 * t * t], -1)
    s = surface("antennal-scale", scale_fn, np.linspace(0, 1, 6), np.linspace(0, 1, 5), lambda c: dict(col=mix(skin(c["P"], c["N"])[0], pale, 0.5 * np.abs(2 * c["v"] - 1)), rough=0.3, disp=0.001 * bump(c["v"], 0.7, 0.06)), lambda u, v, P: (along(P), 0 * u, 0 * u + ANTENNA, 0 * u)); s.open = True; mirrored(s); parts.append(s)
    def flag(name, pts, r0, ph, n, sides=5):
        cv = Spline(pts); rc = lambda u: r0 * (1 - 0.82 * np.asarray(u) ** 0.7)
        def fp(c):
            ring = np.abs(((c["u"] * cv.length / 0.0060) % 1) - 0.5) * 2; m = 0.5 + 0.5 * vnoise(c["P"], 60, 4); return dict(col=mix(mix(deep * 0.6, mid_, m), hexc("#8a5a4a"), 0.45 * smooth(0.1, 0.9, c["u"])) * (0.75 + 0.35 * smooth(0, 0.4, ring))[:, None], alpha=1 - 0.4 * c["u"] ** 2, rough=0.35)
        p = tube(name, Sweep(cv, rc), np.linspace(0, 1, n) ** 1.1, sides, fp, lambda u, v, P: (along(P), u, 0 * u + ANTENNA, 0 * u + ph), mesh="fins", uvscale=0.8); mirrored(p, phase=(ph + 0.5) % 1); parts.append(p)
    flag("antenna", [(.478, .060, .123), (.60, .085, .165), (.70, .19, .235), (.66, .34, .29), (.48, .47, .315), (.24, .55, .30)], .0036, 0.70, 34)
    flag("antennule-a", [(.456, .017, .139), (.53, .026, .165), (.60, .046, .205), (.65, .070, .235)], .0021, 0.15, 14, 4); flag("antennule-b", [(.456, .019, .137), (.53, .034, .145), (.605, .066, .150), (.66, .10, .140)], .0020, 0.40, 14, 4)
    # ---- swimmerets
    for i in range(1, 5):
        b = droop(np.array([[xs[i] - 0.03, 0.040, 0.056]]))[0]; cv = Spline([b, b + [-0.018, 0.004, -0.016], b + [-0.046, 0.006, -0.022]]); parts.append(jointed(f"swimmeret{i}", [b, b + [-0.020, 0.004, -0.017], b + [-0.048, 0.006, -0.024]], [(.0060, .0055), (.0060, .0020)], pl_, GILL, i / 5, sides=5, flat=0.5))
        parts.append(fringe(f"swim-hair{i}", cv, 0.016, (-0.5, 0, -1), 22, hexc("#9db0bd"), GILL, i / 5, nu=3, seed=i))
    return parts


# ================================================================ vampire crab
def crab():
    img = plate("critters/crab-shell.png"); soft_ = plate("critters/crab-shell.png", 9); parts = []; violet, deep, lilac, cream = hexc("#46206f"), hexc("#150a20"), hexc("#8f69b8"), hexc("#e4cf9c")
    def skin(P, N, patch, tile=0.20, seed=0, dark=0.0):
        c = triplanar(img, P, N, tile); g = lum(c) / np.maximum(lum(triplanar(soft_, P, N, tile)), 1e-3); m = 0.5 + 0.5 * fbm(P, 9, 4, seed + 3) + 0.30 * clamp(g - 1, -0.8, 0.8); col = mix(deep, violet, clamp(0.25 + 1.0 * m)); col = mix(col, lilac, 0.35 * smooth(0.62, 0.95, m)); col = mix(col, hexc("#130c12"), clamp(dark * (0.75 + 0.6 * fbm(P, 13, 4, seed + 21))))
        pf = patch + 0.30 * fbm(P * [1, 0, 1] + np.abs(P) * [0, 1, 0], 15, 5, seed + 8) + 0.16 * fbm(P, 38, 4, seed + 9); d, _, r = spots(P, 0.0082, seed + 10); pt = smooth(0.40, 0.60, pf) * (1 - 0.85 * smooth(0.0032, 0.0016, d) * (r > lerp(0.30, 0.95, smooth(0.45, 0.95, pf)))); col = mix(col, mix(mix(np.broadcast_to(cream, col.shape), hexc("#8d6a4a"), clamp(0.10 + 0.7 * fbm(P, 24, 4, seed + 12))), lilac, 0.06 + 0.20 * m), 0.95 * pt); return col * (0.42 + 0.58 * clamp(g, 0.25, 1.9))[:, None], g
    cz = 0.128; cw, cl, ch_ = 0.188, 0.168, 0.074                      # half width, half length, half height of the carapace
    def carapace(P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2] - cz; wy = cw * (1 - 0.24 * smooth(0.03, -0.17, x)); n = 4.6; r = (np.abs(x / cl) ** n + np.abs(y / wy) ** n) ** (1 / n)      # square front, narrower behind
        zz = np.where(z > 0, z / (ch_ * (1 - 0.34 * smooth(0.02, 0.17, x))), z / (ch_ * (0.94 - 0.18 * smooth(0.08, 0.17, x)))); d = ((r ** 4.2 + np.abs(zz) ** 2.7) ** (1 / 3.3) - 1) * 0.074; hole = lambda c, s, q: np.linalg.norm((P - np.array(c)) * s, axis=-1) - q
        for s in (1, -1):
            d = smin(d, ellipsoid(P, (cl * 0.955, s * 0.043, cz + 0.030), (0.020, 0.034, 0.013)), 0.016); d = smin(d, ellipsoid(P, (0.140, s * 0.029, 0.107), (0.021, 0.0275, 0.030)), 0.004)       # frontal lobes, third maxillipeds
            d = smax(d, -hole([cl * 1.00, s * 0.124, cz + 0.026], [1.10, 0.74, 1.15], 0.029), 0.010); d = smax(d, -hole([0.090, s * (cw + 0.006), cz + 0.026], [1.6, 1, 0.8], 0.013), 0.006)   # orbits, anterolateral notches
        return smax(d, -hole([cl * 1.06, 0, cz + 0.040], [1, 0.40, 1.4], 0.022), 0.012)
    def grooves(P):
        x, y = P[:, 0], np.abs(P[:, 1]); h = bump(y, 0.052 + 0.02 * np.sin(x * 26 + 1), 0.008) * smooth(-0.13, -0.06, x) * smooth(0.12, 0.05, x) + bump(x, -0.028 + 0.10 * y, 0.008) * smooth(0.085, 0.05, y)
        h = h + 0.7 * bump(x - 0.45 * (y - 0.06), 0.045, 0.007) * smooth(0.05, 0.08, y) * smooth(0.18, 0.14, y) + 0.8 * bump(y, 0, 0.006) * smooth(0.06, 0.12, x); return clamp(h) * smooth(-0.1, 0.4, (P[:, 2] - cz) / ch_)
    def granule(P, spacing, size, amount, seed): d, _, r = spots(P, spacing, seed); return np.sqrt(clamp(1 - (d / size) ** 2)) * (r < amount)
    def carp(c):
        P, N = c["P"], c["N"]; up = smooth(-0.15, 0.25, (P[:, 2] - cz) / ch_); pat = 1.02 * bump(P[:, 0], -0.075, 0.090) * bump(P[:, 1], 0, 0.140) + 0.30 * bump(P[:, 0], 0.060, 0.05) * bump(np.abs(P[:, 1]), 0.10, 0.05); col, g = skin(P, N, pat * up, dark=0.62 * smooth(-0.6, 0.3, (P[:, 2] - cz) / ch_)); gr = grooves(P)
        b = granule(P, 0.0105, 0.0036, 0.8, 3) * (0.35 + 0.65 * smooth(0.07, 0.17, np.abs(P[:, 1]) + 0.35 * np.maximum(P[:, 0], 0))); belly = smooth(-0.35, -0.8, N[:, 2]); face = (1 - up) * smooth(0.10, 0.15, P[:, 0]); col = mix(col, lilac * 0.8, 0.35 * face); st = bump(np.abs(P[:, 1]), 0.030, 0.0030) * face
        col = mix(mix(col, hexc("#8d7a95"), 0.5 * belly), lilac, 0.16 * b) * (1 - 0.5 * gr - 0.5 * st)[:, None]; return dict(col=col, rough=0.38 + 0.10 * (1 - clamp(g)), disp=0.0007 * b + 0.0004 * (g - 1) - 0.0040 * gr - 0.003 * st + 0.0026 * fbm(P, 22, 4, 5) * up + 0.0010 * fbm(P, 90, 3, 15), cav=1 - 0.5 * gr - 0.5 * st)
    parts.append(sculpt("carapace", carapace, (-0.19, -0.22, cz - 0.09), (0.19, 0.22, cz + 0.09), 0.0044, 1500, carp, lambda V: (along(V), 0 * V[:, 0], 0 * V[:, 0], 0 * V[:, 0] + 1), relax=3, group=lambda P, N: np.where(N[:, 2] > -0.15, 0, 1), extr=0.02))
    # eyes: large and bright yellow on short stalks
    ec, er = np.array([.160, .124, .156]), .0180; efn = lambda u, v: ec + er * np.stack([np.sin(np.pi * u) * np.cos(2 * np.pi * v), np.cos(np.pi * u) * 1.12, np.sin(np.pi * u) * np.sin(2 * np.pi * v)], -1)
    def ep(c):
        a = norm(c["P"] - ec) @ norm(np.array([0.84, 0.48, 0.20])); d, _, _ = spots(c["P"], 0.0016, 5); col = mix(hexc("#e8a21a"), hexc("#b4540c"), clamp(0.40 + 0.35 * fbm(c["P"], 260, 3, 3) + 0.55 * smooth(0.45, -0.3, a))); return dict(col=mix(col, hexc("#1a0d05"), 0.94 * smooth(0.86, 0.95, a + 0.02 * vnoise(c["P"], 420, 9))) * (0.8 + 0.2 * smooth(0, 0.0008, d))[:, None], rough=0.08)
    e = surface("eye", efn, np.linspace(0, 1, 10), np.linspace(0, 1, 15), ep, lambda u, v, P: (along(P), 0 * u, 0 * u + EYE, 0 * u + 1), closed=True); mirrored(e); parts.append(e)
    def lp(patch=0.0, tips="#d9c7a0", seed=0, dark=0.0):
        def f(c):
            u, kn = c["u"], c["kn"]; col, g = skin(c["P"], c["N"], patch + 0.0 * u, 0.17, seed, dark * (1 - 0.6 * smooth(0.45, 0.9, u))); col = mix(col, lilac, clamp(0.42 * sum(bump(u, k, 0.045) for k in kn[1:-1]))); col = mix(col, hexc(tips), 0.8 * smooth(lerp(kn[-2], 1, 0.72), 1, u)); b = granule(c["P"], 0.011, 0.0030, 0.6, 2)
            return dict(col=mix(col, lilac, 0.18 * b), rough=0.38, disp=0.0006 * b + 0.0004 * (g - 1))
        return f
    st = jointed("eyestalk", [(.118, .086, .150), (.140, .105, .152), (.155, .120, .155)], [(.0125, .0130), (.0130, .0150)], lp(), BODY, 1.0, sides=8); parts.append(st)
    for r in [st] + st.copies: r.C[:, 1] = 0
    # walking legs: flattened merus raised, dactyl planted
    L = [([(.088, .150, .100), (.190, .315, .190), (.235, .362, .165), (.292, .420, .066), (.318, .446, .001)], 0.10), ([(.030, .164, .100), (.062, .352, .208), (.076, .408, .178), (.094, .474, .068), (.104, .500, .001)], 0.35),
         ([(-.030, .156, .100), (-.072, .350, .202), (-.092, .402, .172), (-.126, .462, .064), (-.142, .486, .001)], 0.60), ([(-.088, .134, .098), (-.176, .290, .172), (-.212, .330, .144), (-.268, .376, .052), (-.290, .394, .001)], 0.85)]
    for i, (pts, ph) in enumerate(L):
        parts.append(jointed(f"leg{i}", pts, [(.0150, .0205), (.0165, .0175), (.0155, .0120), (.0085, .0012)], lp(0.05, seed=i, dark=0.50), LEG, ph, sides=8, flat=0.55, up=(1, 0, 0.1) if i in (1, 2) else (0.8, -0.5, 0.1), crease=0.72))
        for j, (a, b, w) in enumerate(((2, 3, .020), (3, 4, .015))):
            cv = Spline([pts[a], pts[b]]); parts.append(fringe(f"hair{i}{j}", cv, w, (0, 0.8, 0.5), 20 if j else 26, hexc("#5a4038"), LEG, ph, nu=2, alpha=0.85, seed=i * 2 + j, curl=0.1)); parts.append(fringe(f"hairb{i}{j}", cv, w, (0.3, -0.8, -0.3), 18, hexc("#5a4038"), LEG, ph, nu=2, alpha=0.85, seed=i * 2 + j + 20, curl=0.1))
    # claws
    parts.append(jointed("arm", [(.128, .115, .092), (.205, .200, .112), (.252, .205, .104), (.276, .186, .098)], [(.0165, .0215), (.0215, .0235), (.0220, .0180)], lp(0.1, "#a87fd0"), CLAW, 0.15, sides=9, crease=0.75)); CL, CW, CH = 0.190, 0.108, 0.068
    def chp(c):
        P, N = c["P"], c["N"]; f = smooth(CL * 0.66, CL * 1.0, P[:, 0]); col, g = skin(P, N, 0.16 + 0 * f, 0.17, 5); col = mix(col, lilac, 0.45 * smooth(0.0, 0.7, P[:, 1] / CW + 0.3) * (1 - f)); col = mix(col, cream, 0.75 * f); b = granule(P, 0.0098, 0.0033, 0.8, 6) * (1 - 0.8 * f)
        return dict(col=mix(col, lilac, 0.35 * b), rough=0.30, disp=0.0008 * b + 0.0004 * (g - 1))
    ch = sculpt("chela", claw_sdf(CL, CW, CH, gape=15, teeth=6, tip=0.13), (-0.02, -0.070, -0.044), (CL + 0.012, 0.110, 0.044), 0.0026, 1100, chp, lambda V: (0 * V[:, 0], 0.35 + 0.65 * clamp(V[:, 0] / CL), 0 * V[:, 0] + CLAW, 0 * V[:, 0] + 0.15), relax=1, group=lambda P, N: np.where(N[:, 2] > 0, 0, 1), extr=0.012)
    to_world(ch, rot("Z", -48) @ rot("Y", 24) @ rot("X", -38), np.array([.272, .190, .098])); mirrored(ch, phase=0.65); parts.append(ch)
    # short antennae between the eyes
    cv = Spline([(.158, .066, .148), (.196, .074, .168), (.232, .086, .178)]); t = tube("antenna", Sweep(cv, lambda u: .0040 * (1 - .8 * np.asarray(u))), np.linspace(0, 1, 6), 5, lambda c: dict(col=mix(violet, lilac, c["u"]), alpha=1 - .3 * c["u"], rough=0.35), lambda u, v, P: (along(P), u, 0 * u + ANTENNA, 0 * u + .3), mesh="fins"); mirrored(t, phase=.8); parts.append(t)
    return parts


BUILD = {"electric-blue-crayfish": (crayfish, dict(ao_dist=0.14)), "vampire-crab": (crab, dict(ao_dist=0.16))}
if __name__ == "__main__":
    ids = [a for a in sys.argv[sys.argv.index("--") + 1:]] or list(BUILD)
    for cid in ids: reset(); f, kw = BUILD[cid]; finish(cid, f(), body_double=True, ao_floor=0.25, **kw)
