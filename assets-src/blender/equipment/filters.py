"""Filters. Rim-hung items are built with the inner glass face at y = 0 and the rim at z = 0, then shifted to a base-centre origin."""
import math
import numpy as np
from mathutils import Vector, noise
from geo import *
from geo import Q
import look
from look import plastic, rubber, metal, foam, sinter, flat, coated
from pipe import Asset
from heat_air import T, RIM, over_rim, cclip, wall_clip, airline_nipple, split_u, resample_loop
from scipy_free import smooth3


def hob_filter(lod, A=None):
    A = A or Asset("hob-filter", "Hang-on-back filter", "filter", "Charcoal ABS housing, waterfall lip, telescopic intake with slotted strainer", 2048)
    hi = Q.hi(); yb = 0.069; f0 = 0.016
    ab = plastic("hf_abs", "#1d1f21", 0.44, decals=[dict(png="max_level.png", centre=(0.021, f0 + .004, -0.036), right=(1, 0, 0), up=(0, 0, 1), w=0.060, h=0.0094, depth=0.006, rough=0.35, tint="#aeb2b3")])
    lidm = plastic("hf_lid", "#2a2c2e", 0.36, grain=0.0006, bite=0.00004, decals=[dict(png="flow_dial.png", centre=(-0.080, yb + 0.004, 0.047), right=(1, 0, 0), up=(0, 1, 0), w=0.040, h=0.040, depth=0.012, rough=0.4, tint="#c9cccd"), dict(png="hob_label.png", centre=(0.052, yb - 0.026, 0.0345), right=(1, 0, 0), up=(0, 1, 0), w=0.064, h=0.016, depth=0.004, rough=0.4, tint="#aeb2b3")])
    n = 8
    # housing with a waist groove and a stepped rim
    def S(w, d, r, z): return (rr(w, d, r, n), z, (0, yb))
    secs = [S(.170, .074, .010, -.1500), S(.1765, .0805, .0135, -.1490), S(.1800, .0840, .0150, -.1460), S(.1965, .0962, .0160, -.0620)]
    if hi: secs += [S(.1968, .0964, .0160, -.0605), S(.1950, .0946, .0152, -.0598), S(.1951, .0947, .0152, -.0586), S(.1971, .0967, .0160, -.0579)]
    secs += [S(.2090, .1055, .0165, .0090), S(.2130, .1095, .0185, .0100), S(.2136, .1100, .0190, .0112), S(.2136, .1100, .0190, .0230), S(.2120, .1084, .0182, .0238), S(.2060, .1024, .0160, .0238), S(.2060, .1024, .0160, .0180)]
    A.add(loft(secs, ab))
    # vertical ribs on the front, visible through the back glass
    if hi:
        for i in range(9): A.add(tube([(-0.066 + i * 0.0165, 0.0232 - 0.0010, -0.138), (-0.066 + i * 0.0165, 0.0208 - 0.0010, -0.070)], 0.0011, ab, 8, "flat", "flat"))
    # lid
    lid = [S(.2150, .1114, .0195, .0236), S(.2166, .1130, .0200, .0244), S(.2166, .1130, .0200, .0300), S(.2140, .1104, .0190, .0322), S(.1960, .0930, .0140, .0346), S(.1500, .0520, .0080, .0356)]
    A.add(loft(lid, lidm))
    if hi:
        for i in range(8): A.add(box((0.030 + i * 0.0072, yb + 0.030, 0.0353), (0.0034, 0.030, 0.0016), lidm, 0.0006, 1))
        A.add(box((0.02, 0.0135, 0.0268), (0.046, 0.010, 0.0050), lidm, 0.0022, 3))
    # flow knob
    kx, ky = -0.080, yb + 0.004
    A.add(move(lathe(fillet([(0, .030), (.0215, .030), (.0205, .0440), (0, .0452)], [0, 0, .0022, 0], 4), lidm, 48, lo=14), (kx, ky, 0)))
    if hi:
        for i in range(24):
            a = 2 * math.pi * i / 24; A.add(move(rib((0, 0, .0380), (.0014, .0018, .0085), lidm), (kx + .0212 * math.cos(a), ky + .0212 * math.sin(a), 0), (0, 0, math.degrees(a))), dens=.7)
    # waterfall lip
    xs, wd = 0.021, 0.142; p = fillet([(xs, .040, .0050), (xs, -.012, .0050), (xs, -.031, -.0010), (xs, -.0520, -.0235)], [0, .030, .030, 0], 8 if hi else 3)
    L = arclen(p); t = 0.0024
    def channel(s):
        h = 0.0150 * (1 - 0.72 * min(1, max(0, (s - 0.045) / (L[-1] - 0.045))) ** 0.8)
        o = [(-wd / 2, t), (wd / 2, t), (wd / 2, -h), (wd / 2 - t, -h), (wd / 2 - t, 0), (-wd / 2 + t, 0), (-wd / 2 + t, -h), (-wd / 2, -h)]
        return fillet(o, [.0020, .0020, .0008, .0008, .0012, .0012, .0008, .0008], 3 if hi else 1, closed=True)
    A.add(sweep(p, [channel(s) for s in L], ab, up=(1, 0, 0)))
    if hi:
        for i in range(7): A.add(tube([(xs - .054 + i * .018, .010, .0056), (xs - .054 + i * .018, -.010, .0056)], 0.0010, ab, 8, "flat", "flat"))
    # hood above the lip
    hp = fillet([(xs, .030, .0262), (xs, -.004, .0262), (xs, -.016, .0205)], [0, .014, 0], 6 if hi else 2)
    A.add(sweep(hp, rr(wd + .010, .0026, .0012, 3), lidm, up=(1, 0, 0)))
    # intake
    ix, iy = -0.0815, -0.0300; r = 0.0092
    tm = plastic("hf_tube", "#26282b", 0.30, grain=0.0008, bite=0.00001)
    A.add(tube(fillet([(ix, .034, .0125), (ix, iy, .0125), (ix, iy, -.088)], [0, .021, 0], 9 if hi else 3), r, tm, 30, lo=10))
    for q, d in (((ix, .0145, .0125), (0, -1, 0)), ((ix, iy, -.0800), (0, 0, -1))):
        A.add(move(lathe(fillet([(r * .9, 0), (r + .0024, 0), (r + .0024, .0095), (r * .9, .0095)], [0, .0009, .0009, 0], 3), ab, 36, lo=12), q, along(d)))
    A.add(tube([(ix, iy, -.085), (ix, iy, -.200)], 0.0076, tm, 28, lo=10))
    for o in strainer(ab, flat("hf_dark", "#08090a", 0.8), ix, iy, -.206, -.278, 0.0140, 16, 4, 0.0082): A.add(o)
    # motor pod
    mx = 0.046
    pod = [(0, -.1800), (.0270, -.1800), (.0300, -.1765), (.0300, -.1600), (.0325, -.1580), (.0325, -.1490), (0, -.1490)]
    A.add(move(lathe(fillet(pod, [0, .003, .003, .001, .001, 0, 0], 3), ab, 48, lo=14), (mx, yb, 0)))
    if hi:
        for i in range(20):
            a = 2 * math.pi * i / 20; A.add(move(rib((0, 0, -.1695), (.0024, .0020, .0120), ab), (mx + .0302 * math.cos(a), yb + .0302 * math.sin(a), 0), (0, 0, math.degrees(a))), dens=0.6)
    A.add(gland(rubber("hf_gland"), (mx, yb + .0300, -.1690), (0, 1, 0), 0.0045, 0.016), dens=0.7)
    # spacers that hold the box level against the glass
    for x in (-0.070, 0.070):
        A.add(move(lathe(fillet([(0, 0), (.0085, 0), (.0085, .0035), (.0040, .0045), (.0040, .0140), (0, .0140)], [0, .0008, .0008, .001, 0, 0], 2), rubber("hf_pad"), 24, lo=8), (x, T, -.130), (-90, 0, 0)))
    if lod == 0:
        p = spline([(mx, yb + .042, -.1690), (mx, yb + .054, -.1700), (mx - .004, yb + .064, -.182), (mx - .010, yb + .066, -.22), (mx - .012, yb + .060, -.32), (mx - .010, yb + .058, -RIM - .02)], 40)
        A.line(tube(p, 0.0028, None, 16, lo=14, split=None))
        A.shift = Vector((0, -0.036, 0.278))
        d = Vector(p[-1] - p[-2])
        A.port("outflow", (xs, -.0520, -.0235), (0, -0.62, -0.78), "a sheet of water leaves the lip along its full width", size=[wd - .006, .006])
        A.port("intake", (ix, iy, -.242), (0, 0, -1), "slotted strainer, water enters from all sides", radius=0.014, height=0.055, around=True)
        A.port("cable", (mx, yb + .0462, -.1690), (0, 1, 0), radius=0.0028)
        A.mount = dict(type="rim-hang", anchor=Vector((0, 0, 0)), normal=[0, 0, 1], rimY=0.278, glassMax=0.014, note="anchor is the inner top edge of the back glass; the housing hangs behind the tank")
        A.spheres((ix, iy, -.270), (ix, iy, -.010), 0.016, 9); A.spheres((xs - .05, -.036, -.008), (xs + .05, -.036, -.008), 0.020, 4)
    return A


def u_pipe(A, x, yo, yi, r, zt, zi, mat, role, wall=None, zo=-0.095, bend=0.018, tail=None, seg=26):
    """Pipe that comes up behind the glass, crosses the rim and goes down inside."""
    pts = [(x, yo, zo), (x, yo, zt), (x, yi, zt), (x, yi, zi)] + (tail or [])
    p = fillet(pts, [0] + [bend] * (len(pts) - 2) + [0], 8 if Q.hi() else 4)
    A.add(tube(p, r, mat, seg, cap0="flat" if not wall else None, cap1=None, lo=10, split=0.25), role)
    if wall and Q.hi(): A.add(tube(p, r - wall, mat, seg - 8, cap0=None, cap1=None, inward=True, split=None), role)
    return p


def canister_intake_outflow_glass(lod, A=None):
    A = A or Asset("canister-intake-outflow-glass", "Glass lily pipes", "filter", "Hand-blown borosilicate glass, clear silicone suction cups and hose", 1024)
    hi = Q.hi(); yo, yi = T + 0.0160, -0.0190; r, w = 0.0064, 0.0011; zt = 0.0230
    xo, xi = 0.060, -0.060
    # ---- outflow: the pipe turns forward and opens into a lily
    pts = [(xo, yo, -.092), (xo, yo, zt), (xo, yi, zt), (xo, yi, -.0520)]
    p = fillet(pts + [(xo, yi - .0010, -.0730), (xo, yi - .080, -.0660)], [0, .0165, .0165, .010, .0190, 0], 7 if hi else 4)
    L = arclen(p); s0 = L[-1] - 0.060
    stem = p[L < s0 - 1e-4]
    end = lambda s: np.array([np.interp(s, L, p[:, k]) for k in range(3)])
    ss = np.linspace(0, 0.060, 15 if hi else 6)
    rad = np.interp(ss, [0, .010, .020, .030, .040, .048, .054, .058, .060], [r, .0070, .0092, .0136, .0194, .0240, .0272, .0296, .0312])
    # the bell axis lifts slightly, as on the real piece
    bell = np.array([end(s0 + s) + np.array([0, 0, 0.004 * (s / 0.06) ** 2]) for s in ss])
    P, R = bell, smooth3(rad, 1)
    seg = 60
    A.add(tube(np.vstack([stem, bell[:1]]), r, None, 22, cap0=None, cap1=None, split=None, lo=9), "glass")
    A.add(tube(P, R, None, seg, cap0=None, cap1=None, split=None, lo=14), "glass")
    if hi:
        A.add(tube(np.vstack([stem, bell[:1]]), r - w, None, 16, cap0=None, cap1=None, inward=True, split=None), "glass")
        A.add(tube(P, R - np.interp(ss, [0, .01], [w, .0010]), None, seg, cap0=None, cap1=None, inward=True, split=None), "glass")
    T_, N_, B_ = frames(P)
    A.add(ring(P[-1], T_[-1], R[-1] - 0.0004, 0.0009, None, seg, 5), "glass")
    # ---- intake: straight pipe with a slotted, slightly wider foot
    zs = -.228; ze = -.312; rb = 0.0088
    q = fillet([(xi, yo, -.092), (xi, yo, zt), (xi, yi, zt), (xi, yi, zs)], [0, .0165, .0165, 0], 9 if hi else 4)
    P2 = np.vstack([q, [[xi, yi, zs - .006], [xi, yi, zs - .011]]]); R2 = np.r_[np.full(len(q), r), r + (rb - r) * 0.6, rb]
    A.add(tube(P2, R2, None, 24, cap0=None, cap1=None, split=None, lo=10), "glass")
    if hi: A.add(tube(P2, R2 - w, None, 16, cap0=None, cap1=None, inward=True, split=None), "glass")
    if hi: A.add(move(glass_slots(rb, w, zs - .011, ze, 10, 4), (xi, yi, 0)), "glass")
    else: A.add(move(lathe(fillet([(0, ze), (rb, ze), (rb, zs - .011)], [0, rb * .9, 0], 3), None, 12, lo=10), (xi, yi, 0)), "glass")
    # rolled barbs at both hose ends
    for x in (xo, xi):
        for z in (-.0900, -.0830): A.add(ring((x, yo, z), (0, 0, 1), r - .0002, .0011, None, 24, 5), "glass")
        for z in ((-.036,) if x == xo else (-.045, -.190)):
            for o in wall_clip(None, z, yi, r, 0.027, 0.0100): A.add(move(o, (x, 0, 0)), "silicone")
    if lod == 0:
        for x, k in ((xo, 1), (xi, -1)):
            h = spline([(x, yo, -.071), (x, yo, -.110), (x + k * .002, yo + .004, -.20), (x + k * .010, yo + .010, -.33), (x + k * .014, yo + .012, -RIM - .02)], 36)
            A.line(tube(h, 0.0086, None, 22, split=None), "hose")
            A.line(tube(h[:2] + np.array([[0, 0, .0004], [0, 0, 0]]), 0.0067, None, 18, inward=True, split=None), "hose")
        A.shift = Vector((0, 0.022, -ze))
        d = T_[-1]
        A.port("outflow", P[-1], d, "round jet that spreads and lifts towards the surface", radius=0.029)
        A.port("intake", (xi, yi, (zs + ze) / 2 - .004), (0, 0, -1), "slits around the foot of the pipe", radius=rb, height=0.060, around=True)
        A.port("hose-in", (xo, yo, -.092), (0, 0, -1), "from the canister", radius=r); A.port("hose-out", (xi, yo, -.092), (0, 0, -1), "to the canister", radius=r)
        A.mount = dict(type="rim-hang", anchor=Vector((0, 0, 0)), normal=[0, 0, 1], rimY=round(-ze, 4), glassMax=0.014, note="anchor is the inner top edge of the glass; usually placed on the short side")
        A.spheres((xi, yi, ze + .01), (xi, yi, -.012), 0.011, 8); A.spheres((xo, yi, -.045), (xo, yi, -.010), 0.011, 2); A.spheres((xo, yi - .030, -.066), (xo, yi - .068, -.064), 0.026, 3)
    return A


def glass_slots(r, w, z0, z1, ns, rows):
    """Closed glass foot from z0 down to z1 with rows of vertical slits cut right through."""
    zb = z1 + r * 0.95; H = z0 - zb
    zs = [z0]; cut = []
    for k in range(rows):
        a = z0 - H * (k + 0.16) / rows; b = z0 - H * (k + 0.92) / rows
        zs += [a, a - 0.0009, b + 0.0009, b]; cut += [(len(zs) - 4, 0), (len(zs) - 3, 1), (len(zs) - 2, 0)]
    kind = {i: f for i, f in cut}
    aw = 0.0021 / r; sec = 2 * math.pi / ns
    ang = []
    for i in range(ns): ang += [i * sec - aw / 2, i * sec, i * sec + aw / 2, i * sec + aw / 2 + (sec - aw) / 2]
    N = len(ang); V, F = [], []
    prof = [(r, z) for z in zs]
    k = 5
    for j in range(k + 1):
        t = j / k * math.pi / 2; prof.append((r * math.cos(t), zb - r * 0.95 * math.sin(t)))
    for rr_, z in prof[:-1]:
        for a in ang: V.append((rr_ * math.cos(a), rr_ * math.sin(a), z))
    V.append((0, 0, prof[-1][1])); last = len(V) - 1
    m = len(prof) - 1
    for i in range(m - 1):
        for j in range(N):
            if kind.get(i) == 1 and j % 4 in (0, 1): continue
            F.append((i * N + j, (i + 1) * N + j, (i + 1) * N + (j + 1) % N, i * N + (j + 1) % N))
    for j in range(N): F.append(((m - 1) * N + j, last, (m - 1) * N + (j + 1) % N))
    # the short rows above and below each slit close it with a point
    F2 = []
    for f in F: F2.append(f)
    ob = mk(V, F2, None, None)
    s = ob.modifiers.new("s", "SOLIDIFY"); s.thickness = w; s.offset = -1; s.use_rim = True
    return uv_box(apply_mods(ob))


def canister_intake_outflow_black(lod, A=None):
    A = A or Asset("canister-intake-outflow-black", "Canister intake and spray bar", "filter", "Black ABS pipework with a 31 cm spray bar and a slotted intake strainer", 2048)
    hi = Q.hi(); r = 0.0083; yo, yi = T + 0.0175, -0.0225; zt = 0.0235; zb = -0.0420
    pm = plastic("cb_pipe", "#191a1c", 0.33, grain=0.0009, bite=0.000012); jm = plastic("cb_joint", "#1c1d1f", 0.46); rub = rubber("cb_rubber")
    xo, xi = 0.165, 0.215
    def collar(p, d, L=0.014, k=0.0024):
        prof = fillet([(r * .9, 0), (r + k, 0), (r + k, L), (r * .9, L)], [0, .0008, .0008, 0], 2)
        o = [move(lathe(prof, jm, 32, lo=10), p, along(d))]
        return o
    # outflow riser and elbow into the bar
    u_pipe(A, xo, yo, yi, r, zt, zb, pm, "body", tail=[(xo - .030, yi, zb)], bend=0.0165)
    for p, d in (((xo, yo, -.030), (0, 0, 1)), ((xo, yi, .000), (0, 0, -1)), ((xo - .020, yi, zb), (-1, 0, 0))):
        for o in collar(p, d): A.add(o)
    bar = split_u(tube([(xo - .025, yi, zb), (0, yi, zb), (-xo + .010, yi, zb)], 0.0076, pm, 28, lo=10, split=0.16))
    n = 16; xs = np.linspace(xo - .048, -xo + .024, n); el = math.radians(16); dh = Vector((0, -math.cos(el), math.sin(el)))
    if hi:
        cut = [move(lathe([(0, 0), (.0018, 0), (.0018, .010), (0, .010)], pm, 10), Vector((x, yi, zb)) + dh * 0.0045, along(dh)) for x in xs]
        bar = split_u(boolean(bar, cut))
    else:
        dk = flat("cb_dark", "#050505", 0.8)
        for x in xs: A.add(move(lathe([(.0018, 0), (0, .0002)], dk, 6), Vector((x, yi, zb)) + dh * 0.0076, along(dh)))
    A.add(bar)
    A.add(move(lathe(fillet([(0, 0), (.0098, 0), (.0098, .011), (0, .0125)], [0, .001, .0025, 0], 3), jm, 32, lo=10), (-xo + .016, yi, zb), along((-1, 0, 0))))
    for x in (0.105, 0.0, -0.115) if hi else (0.105, -0.115):
        for o in wall_clip(rub, 0, yi, 0.0077, 0.027, 0.0100): A.add(move(o, (x, 0, zb), (0, 90, 0)))
    # intake
    zi = -.262
    u_pipe(A, xi, yo, yi, r, zt, -.150, pm, "body", bend=0.0165)
    for p, d in (((xi, yo, -.030), (0, 0, 1)), ((xi, yi, .000), (0, 0, -1)), ((xi, yi, -.142), (0, 0, -1))):
        for o in collar(p, d): A.add(o)
    A.add(tube([(xi, yi, -.148), (xi, yi, zi)], 0.0070, pm, 28, lo=10))
    for o in strainer(jm, flat("cb_core", "#08090a", 0.8), xi, yi, zi - .004, -.345, 0.0155, 18, 5, 0.0078): A.add(o)
    for z in (-.105, -.225):
        for o in wall_clip(rub, z, yi, r if z > -.15 else 0.0070, 0.027, 0.0100): A.add(move(o, (xi, 0, 0)))
    # locking nuts on the hose side
    for x in (xo, xi):
        a = np.linspace(0, 2 * math.pi, 48 if hi else 12, endpoint=False); k = 0.0142 + (0.0007 * np.sign(np.cos(a * 12)) if hi else 0)
        o = np.stack([k * np.cos(a), k * np.sin(a)], 1)
        A.add(move(prism(o, -.092, -.074, jm, 0.0012, 2), (x, yo, 0)))
        A.add(move(lathe(fillet([(r, -.074), (.0125, -.074), (.0105, -.066), (r, -.065)], [0, .001, .002, 0], 2), jm, 32, lo=10), (x, yo, 0)))
    if lod == 0:
        A.role("hose-black", "cord", color=(0.012, 0.016, 0.014, 1), rough=0.38)
        for x, k in ((xo, -1), (xi, 1)):
            h = spline([(x, yo, -.088), (x, yo, -.130), (x + k * .002, yo + .004, -.22), (x + k * .008, yo + .010, -.34), (x + k * .012, yo + .012, -RIM - .02)], 32)
            A.line(tube(h, 0.0100, None, 22, split=None), "hose-black")
        A.shift = Vector((-0.03, 0.022, 0.345))
        A.port("outflow", Vector((0, yi, zb)) + dh * 0.0078 + Vector((xs.mean(), 0, 0)), dh, "a row of 16 jets along X", size=[float(abs(xs[0] - xs[-1])), 0.0036], count=n)
        A.port("intake", (xi, yi, -.306), (0, 0, -1), "slotted strainer", radius=0.0155, height=0.062, around=True)
        A.port("hose-in", (xo, yo, -.0960), (0, 0, -1), "from the canister", radius=r); A.port("hose-out", (xi, yo, -.0960), (0, 0, -1), "to the canister", radius=r)
        A.mount = dict(type="rim-hang", anchor=Vector((0, 0, 0)), normal=[0, 0, 1], rimY=0.345, glassMax=0.016)
        A.spheres((xi, yi, -.335), (xi, yi, -.010), 0.016, 7); A.spheres((-xo + .02, yi, zb), (xo, yi, zb), 0.014, 7)
    return A


def internal_filter(lod, A=None):
    A = A or Asset("internal-filter", "Internal power filter", "filter", "Black ABS housing with a louvred cartridge bay, foam insert and swivelling nozzle", 2048)
    hi = Q.hi(); yc = -0.050; w, d = 0.076, 0.066
    ab = plastic("if_abs", "#18191b", 0.43); fm = foam("if_foam", "#1e4c7c", 0.0017, 0.10, 0.30)
    hd = plastic("if_head", "#1f2123", 0.38, decals=[dict(png="internal_label.png", centre=(0, yc - d / 2 - .001, 0.1655), right=(1, 0, 0), up=(0, 0, 1), w=0.034, h=0.034, depth=0.006, tint="#cfd2d3"),
                                                    dict(png="flow_dial.png", centre=(0, yc + 0.006, 0.236), right=(1, 0, 0), up=(0, 1, 0), w=0.030, h=0.030, depth=0.006, tint="#cfd2d3")])
    R4 = (.011, .011, .024, .024)
    def S(k, z, dy=0): return (rr(w - 2 * k, d - 2 * k, [max(.002, q - k) for q in R4], 7), z, (0, yc + dy))
    low = loft([S(.0030, 0), S(.0008, .0008), S(0, .003), S(0, .1470), S(.0010, .1482), S(.0030, .1482)], ab)
    if hi: low = boolean(low, [box((0, yc - d / 2, .0740), (.0560, .0240, .1220), ab, .0040, 3)])
    A.add(low)
    if hi:
        A.add(box((0, yc - d / 2 + .0140, .0740), (.0540, .0060, .1200), fm, .0010, 2), dens=1.3)
        # louvres
        for i in range(17):
            z = .0185 + i * .00695; A.add(move(box((0, 0, 0), (.0555, .0052, .0024), ab, .0008, 1), (0, yc - d / 2 + .0032, z), (-24, 0, 0)), dens=0.8)
        for x in (-.0100, .0100): A.add(box((x, yc - d / 2 + .0030, .0740), (.0030, .0056, .1200), ab, .0009, 2), dens=0.8)
    else:
        dk = flat("if_dark", "#0a0c10", 0.7); A.add(box((0, yc - d / 2 - .0002, .0740), (.0540, .0010, .1200), dk, 0, 1))
        for i in range(8): A.add(box((0, yc - d / 2 - .0010, .0220 + i * .0149), (.0555, .0020, .0060), ab, 0, 1))
    # head
    A.add(loft([S(.0010, .1492), S(-.0012, .1498), S(-.0012, .1530), S(-.0004, .1540), S(-.0004, .2140), S(.0010, .2195), S(.0050, .2232), S(.0120, .2250)], hd))
    # flow dial
    A.add(move(lathe(fillet([(0, .2235), (.0165, .2235), (.0158, .2335), (0, .2345)], [0, 0, .0020, 0], 3), hd, 40, lo=12), (0, yc + .006, 0)))
    if hi:
        for i in range(20):
            a = 2 * math.pi * i / 20; A.add(move(rib((0, 0, .2290), (.0012, .0016, .0070), hd), (.0162 * math.cos(a), yc + .006 + .0162 * math.sin(a), 0), (0, 0, math.degrees(a))), dens=.7)
    # nozzle: socket ring, ball and flattened spout
    zn = .1960; yf = yc - d / 2
    A.add(move(lathe(fillet([(.0110, -.002), (.0170, -.002), (.0165, .0050), (.0128, .0062), (.0110, .0050)], [0, 0, .002, .001, 0], 3), hd, 40, lo=12), (0, yf, zn), along((0, -1, 0))))
    A.add(move(lathe([(.0135 * math.sin(t), -.0135 * math.cos(t)) for t in np.linspace(0, math.pi, Q.s(14, 6))], ab, 32, lo=10), (0, yf + .0010, zn)))
    dn = Vector((0, -1, 0.16)).normalized(); no = Q.s(32, 12)
    el = lambda a, b: np.stack([a * np.cos(np.linspace(0, 2 * math.pi, no, endpoint=False)), b * np.sin(np.linspace(0, 2 * math.pi, no, endpoint=False))], 1)
    sp = loft([(el(.0082, .0082), .008), (el(.0085, .0082), .016), (el(.0112, .0068), .028), (el(.0135, .0058), .036), (el(.0137, .0060), .0365), (el(.0125, .0048), .0365), (el(.0118, .0045), .0300), (el(.0070, .0040), .0200)], ab, cap1=True)
    A.add(move(sp, (0, yf + .0010, zn), along(dn)))
    # air intake nipple, clips, gland
    if hi:
        A.add(airline_nipple(ab, (.020, yf + .0145, .2225), (0, 0, 1), 0.0018), dens=0.6)
        for s in (-1, 1): A.add(box((s * (w / 2 + .0012), yc, .1500), (.0030, .0180, .0230), hd, .0011, 3)); A.add(box((s * (w / 2 + .0026), yc, .1570), (.0016, .0140, .0022), hd, .0007, 2))
    A.add(gland(rubber("if_gland"), (-.018, yc + .021, .2235), (0, 0, 1), 0.0046, 0.016), dens=0.7)
    # back plate and cups
    A.add(box((0, yc + d / 2 + .0024, .1050), (.0480, .0036, .1700), ab, .0012, 2), dens=0.6)
    rub = rubber("if_rubber")
    for x in (-.0150, .0150):
        for z in (.0350, .1750): A.add(tube([(x, yc + d / 2 + .003, z), (x, -.0095, z)], .0040, ab, 14), dens=0.6); A.add(move(suction_cup(rub, 0.029, 0.0100), (x, 0, z)), dens=0.7)
    if lod == 0:
        zr = RIM - 0.110
        A.line(tube(over_rim((-.018, yc + .021, .2385), (0, 0, 1), zr, -.030, -.11, .0028, slack=.006), .0028, None, 16, lo=14, split=None))
        A.shift = Vector((0, -yc, 0))
        A.port("outflow", Vector((0, yf + .001, zn)) + dn * .0372, dn, "flat jet", size=[.024, .010])
        A.port("intake", (0, yf - .0005, .0740), (0, -1, 0), "louvred front", size=[.056, .122])
        A.port("cable", (-.018, yc + .021, .2400), (0, 0, 1), radius=.0028)
        A.mount = dict(type="suction", anchor=Vector((0, 0, .1050)), normal=[0, 0, 1], rimY=round(zr, 4))
        A.spheres((0, yc, .030), (0, yc, .205), .042, 6)
    return A


def sponge_filter(lod, A=None):
    A = A or Asset("sponge-filter", "Air-driven sponge filter", "filter", "Open-cell polyether foam on an ABS base, clear uplift tube, silicone airline", 2048)
    hi = Q.hi(); R = 0.0500; z0, z1 = 0.0130, 0.1230
    fm = foam("sf_foam", "#383b3d", 0.0017, 0.10, 0.45, .0009); ab = plastic("sf_abs", "#191a1c", 0.42); rub = rubber("sf_rubber")
    n = Q.s(192, 32); a = np.linspace(0, 2 * math.pi, n, endpoint=False); lobes = 16
    f = 1 - 0.060 * (1 - np.abs(np.cos(a * lobes / 2)) ** 0.55) if hi else np.ones(n) * 0.975
    def ol(k): r = (R - k) * f; return np.stack([r * np.cos(a), r * np.sin(a)], 1)
    zz = [(.0050, z0), (.0016, z0 + .0010), (0, z0 + .0040)] + ([(0, z) for z in np.linspace(z0 + .014, z1 - .014, 9)] if hi else []) + [(0, z1 - .0050), (.0018, z1 - .0014), (.0060, z1)]
    sp = loft([(ol(k), z) for k, z in zz], fm)
    if hi:
        for v in sp.data.vertices:
            r2 = math.hypot(v.co.x, v.co.y)
            k = noise.noise(v.co * 60) * .0009 + noise.noise(v.co * 620) * .00055
            if r2 > .01: v.co.x += v.co.x / r2 * k; v.co.y += v.co.y / r2 * k
    A.add(sp, dens=1.15)
    # weighted base
    base = fillet([(0, -.004), (.0400, -.004), (.0440, .0), (.0440, .0070), (.0360, .0120), (.0200, .0135), (0, .0135)], [0, .002, .003, .003, .004, 0, 0], 4)
    A.add(lathe(base, ab, 56, lo=16))
    if hi:
        for i in range(20):
            q = 2 * math.pi * i / 20; A.add(move(box((0, 0, .0036), (.0022, .0046, .0068), ab, .0006, 1), (.0438 * math.cos(q), .0438 * math.sin(q), 0), (0, 0, math.degrees(q))), dens=0.5)
    # top collar and uplift
    zc = z1 - .002; rt = .0118
    A.add(lathe(fillet([(0, zc), (.0230, zc), (.0230, zc + .0060), (.0150, zc + .0100), (.0150, zc + .0240), (.0128, zc + .0240), (.0128, zc + .010)], [0, .001, .002, .003, .0008, .0004, 0], 3), ab, 48, lo=14))
    zt = .2700
    A.add(tube([(0, 0, zc + .012), (0, 0, zt)], rt, None, 40, cap0=None, cap1=None, split=None, lo=12), "acrylic")
    if hi: A.add(tube([(0, 0, zc + .012), (0, 0, zt)], rt - .0012, None, 36, cap0=None, cap1=None, split=None, inward=True), "acrylic")
    # elbow outlet
    dn = Vector((0, -1, .10)).normalized(); re = .0140
    p = fillet([(0, 0, zt - .014), (0, 0, zt + .018), (0, -.034, zt + .0214)], [0, .016, 0], 9 if hi else 4)
    A.add(tube(p, re, ab, 36, cap0="flat", cap1=None, lo=12))
    A.add(ring(p[-1], dn, re - .0008, .0012, ab, 40, 8))
    A.add(tube([Vector(p[-1]), Vector(p[-1]) - dn * .020], re - .0020, flat("sf_dark", "#0c0d0e", 0.7), 32, cap0=None, cap1="flat", split=None, inward=False, lo=10))
    A.add(lathe(fillet([(re - .001, zt - .0150), (re + .0016, zt - .0150), (re + .0016, zt - .0080), (re - .001, zt - .0070)], [0, .0008, .0008, 0], 2), ab, 40, lo=12))
    A.add(airline_nipple(ab, (0, .0040, zt + .0300), (0, .15, 1)))
    if hi:
        # rigid air tube and diffuser inside the uplift
        A.add(tube([(0, .0040, zt + .010), (0, .0010, .200), (0, 0, z1 + .020)], .0024, plastic("sf_air", "#d9dbd8", .35, wear=0), 12, split=.12), dens=0.7)
        A.add(lathe(fillet([(0, z1 + .008), (.0062, z1 + .008), (.0062, z1 + .024), (0, z1 + .026)], [0, .001, .0015, 0], 3), sinter("sf_stone", "#5a7484", "#8aa2ae", .0008, .0004), 24), dens=1.2)
    if lod == 0:
        zr = RIM - .060; x0 = .085
        q0 = Vector((0, .0040 - x0, zt + .0310)); d0 = Vector((0, .15, 1)).normalized()
        A.line(move(tube(over_rim(q0, d0, zr, .024, -.06, .0030, slack=.004), .0030, None, 16, lo=14, split=None), (0, x0, 0)), "hose")
        A.port("bubbles", Vector(p[-1]) + dn * .0035 + Vector((0, 0, .0070)), (0, -.35, 1), "large bubbles tumble over the lip of the elbow", radius=.0090)
        A.port("uplift", (0, 0, z1 + .026), (0, 0, 1), "bubbles also rise inside the clear tube, over this length", radius=.0100, length=round(zt - z1 - .02, 4))
        A.port("outflow", p[-1], dn, "water and bubbles leave the elbow", radius=.0120, bubbles=True)
        A.port("intake", (0, 0, (z0 + z1) / 2), (0, 0, 1), "water enters through the whole foam surface", radius=R, height=z1 - z0, around=True)
        A.port("air-in", (0, .0060, zt + .0425), d0, radius=.0030)
        A.mount = dict(type="substrate", anchor=Vector((0, 0, 0)), normal=[0, 1, 0], rimY=round(zr, 4), wallZ=-x0)
        A.spheres((0, 0, .030), (0, 0, .105), .051, 3); A.spheres((0, 0, .150), (0, 0, .280), .017, 6)
    return A


def matten_filter_panel(lod, A=None):
    A = A or Asset("matten-filter-panel", "Hamburg mat filter panel", "filter", "5 cm open-cell foam mat, ABS retaining strips and an air-lift outlet", 2048)
    hi = Q.hi(); W, D = .424, .050; z0, z1 = -.030, .370
    fm = foam("mf_foam", "#26415c", .0024, .10, .50, .0012); ab = plastic("mf_abs", "#1a1b1d", .42)
    ox, oz, ro = .130, .322, .0165
    nx, nz = (43, 41) if hi else (7, 7)
    def surf(x, z): return -D / 2 - .0022 * noise.noise(Vector((x * 7, z * 7, 0))) - .0012 * noise.noise(Vector((x * 24, z * 24, 3)))
    def edge(u): return 1 - max(0, 1 - u) ** 2.2
    # front sheet, rolled over at its borders
    xs = np.linspace(-W / 2, W / 2, nx); zs = np.linspace(z0, z1, nz); V, F, U = [], [], []
    e = .006
    if hi:
        xs = np.r_[-W / 2, -W / 2 + .0012, -W / 2 + .0032, np.linspace(-W / 2 + e, W / 2 - e, nx - 6), W / 2 - .0032, W / 2 - .0012, W / 2]; zs = np.r_[z0, z0 + .0012, z0 + .0032, np.linspace(z0 + e, z1 - e, nz - 6), z1 - .0032, z1 - .0012, z1]
    for z in zs:
        for x in xs:
            k = min(1, (W / 2 - abs(x)) / e); m = min(1, (z1 - z) / e, (z - z0) / e)
            r = e * (1 - math.sqrt(max(0, 1 - (1 - k) ** 2))) + e * (1 - math.sqrt(max(0, 1 - (1 - m) ** 2)))
            fine = noise.noise(Vector((x * 420, 0, z * 420))) * .00045 if hi else 0
            V.append((x + (fine if k < 1 else 0), surf(x, z) + min(r, e * 1.2), z + (fine if m < 1 else 0)))
    nx, nz = len(xs), len(zs)
    for j in range(nz - 1):
        for i in range(nx - 1):
            F.append((j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i)); U += [(xs[i], zs[j]), (xs[i + 1], zs[j]), (xs[i + 1], zs[j + 1]), (xs[i], zs[j + 1])]
    A.add(mk(V, F, U, fm), dens=1.0)
    # sides and back at lower density
    bk = box((0, e * .5, (z0 + z1) / 2), (W, D - e, z1 - z0), fm, .002, 2); bm = bmesh.new(); bm.from_mesh(bk.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y < -.9], context="FACES"); bm.to_mesh(bk.data); bm.free()
    A.add(bk, dens=.42)
    # retaining strips: L-profiles glued to the glass
    o = fillet([(0, 0), (.0160, 0), (.0160, .0026), (.0026, .0026), (.0026, .0180), (0, .0180)], [.0006, .0008, .0008, .0008, .0008, .0008], 2 if hi else 1, closed=True)
    for s in (-1, 1):
        for q in (-1, 1):
            pr = prism(o, z0 + .004, z1 - .006, ab, .0006, 2)
            A.add(move(pr, (s * (W / 2 + .0030), q * (D / 2 + .0032), 0), None, (-s, -q, 1)), dens=.6)
    # air-lift: flange, elbow mouth and riser behind the mat
    A.add(move(lathe(fillet([(ro - .001, -.004), (ro + .0085, -.004), (ro + .0085, .0010), (ro + .0020, .0030), (ro + .0020, .0300), (ro - .0008, .0310), (ro - .0022, .0300), (ro - .0022, 0)], [0, 0, .0012, .002, .0008, .0006, .0006, 0], 3), ab, 48, lo=14), (ox, -D / 2 - .0010, oz), along((0, -1, 0))))
    A.add(tube([(ox, -D / 2 - .002, oz), (ox, -D / 2 + .016, oz)], ro - .0015, flat("mf_dark", "#0a0b0c", .7), 36, cap0=None, cap1="flat", split=None, lo=10))
    p = fillet([(ox, D / 2 - .010, oz), (ox, D / 2 + .026, oz), (ox, D / 2 + .026, .020)], [0, .024, 0], 8 if hi else 3)
    A.add(tube(p, ro - .001, plastic("mf_tube", "#202224", .30, grain=.0009, bite=.000012), 32, lo=10), dens=.6)
    A.add(airline_nipple(ab, (ox, D / 2 + .0385, .045), (0, 1, .2)), dens=.6)
    if lod == 0:
        q = Vector((ox, D / 2 + .0400, .0455)); zr = RIM - .060
        pts = [q, q + Vector((0, .012, .003)), q + Vector((.006, .022, .020)), Vector((ox + .034, D / 2 + .040, .12)), Vector((ox + .036, D / 2 + .034, .25)), Vector((ox + .034, D / 2 + .030, .34)), Vector((ox + .034, D / 2 + .034, zr + .012)), Vector((ox + .034, D / 2 + .060, zr + .030))]
        A.line(tube(spline(pts, 48), .0030, None, 16, lo=14, split=None), "hose")
        A.port("outflow", (ox, -D / 2 - .0320, oz), (0, -1, 0), "water and bubbles leave just under the surface", radius=ro - .002, bubbles=True)
        A.port("intake", (0, -D / 2 - .0035, (z0 + z1) / 2), (0, -1, 0), "water is drawn slowly through the whole mat", size=[W, z1 - z0])
        A.port("bubbles", (ox, -D / 2 - .0350, oz + .0070), (0, -.35, 1), "the air lift pushes its bubbles out of the spout", radius=.0090)
        A.port("air-in", (ox, D / 2 + .050, .047), (0, 1, .2), radius=.0030)
        A.mount = dict(type="substrate", anchor=Vector((0, 0, 0)), normal=[0, 1, 0], rimY=round(zr, 4), wallZ=-.09, note="spans the 43 cm inner depth of the tank: rotate 90 degrees about Y and place 9 cm from a short side")
        A.extra["fits"] = dict(spanX=.43, waterY=.36)
        for x in (-.17, -.085, 0, .085, .17):
            for z in (.035, .305): A.colliders.append((Vector((x, 0, z)), .050))
        for x in (-.12, 0, .12): A.colliders.append((Vector((x, 0, .17)), .062))
    return A
