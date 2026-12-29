"""CO2 glassware, circulation pump, lid and hand tools. Build space: glass wall at y = 0, tank at y < 0."""
import math
import numpy as np
from mathutils import Vector, noise
from geo import *
from geo import Q
import look
from look import plastic, rubber, metal, foam, sinter, flat, coated
from pipe import Asset
from heat_air import T, RIM, over_rim, cclip, wall_clip, airline_nipple, split_u


def co2_diffuser_glass(lod, A=None):
    A = A or Asset("co2-diffuser-glass", "Glass CO2 diffuser", "co2", "Borosilicate glass with a sintered ceramic membrane and an in-line bubble counter", 1024, "lowers")
    hi = Q.hi(); r, w = .0030, .0009; ys, yc = -.0150, -.0430
    zt = .1180; zb0, zb1 = .070, .096; rb = .0074
    # stem with the bubble counter blown into it
    zz = [zt, zb1 + .006, zb1 + .002] + [zb1 - (zb1 - zb0) * k for k in (.08, .2, .35, .5, .65, .8, .92)] + [zb0 - .002, zb0 - .006]
    f = lambda z: r + (rb - r) * max(0, 1 - ((z - (zb0 + zb1) / 2) / ((zb1 - zb0) / 2 + .002)) ** 2) ** .55
    up = [(0, ys, z) for z in zz]; low = fillet([(0, ys, zb0 - .010), (0, ys, .0040), (0, yc, .0040), (0, yc, .0165)], [0, .0120, .0120, 0], 9 if hi else 4)
    P = np.vstack([up, low]); R = np.r_[[f(z) if zb0 - .003 < z < zb1 + .003 else r for z in zz], np.full(len(low), r)]
    A.add(tube(P, R, None, 28, cap0=None, cap1=None, split=None, lo=10), "glass")
    if hi:
        A.add(tube(P, R - w, None, 20, cap0=None, cap1=None, inward=True, split=None), "glass")
        A.add(tube([(0, ys, zb1 + .001), (0, ys, zb1 - .0110)], .0014, None, 12, cap0=None, cap1=None, split=None), "glass")
    A.add(ring((0, ys, zt), (0, 0, 1), r - w / 2, w * .62, None, 28, 6), "glass")
    # cup
    rc = .0132
    cup = fillet([(r - .0002, .0155), (r, .0175), (.0060, .0240), (.0118, .0290), (rc, .0350), (rc, .0500)], [0, .003, .008, .008, .006, 0], 6 if hi else 3)
    inn = [(max(0, q[0] - .0011), q[1] + .0002) for q in cup][::-1]
    A.add(move(lathe(np.vstack([cup, [[rc - .0002, .0506], [rc - .0009, .0506]], inn]) if hi else cup, None, 76, lo=12), (0, yc, 0)), "glass")
    ce = sinter("cd_ceramic", "#dddcd5", "#efeee9", .00022, .00005, .10, flecks=0)
    A.add(move(lathe(fillet([(0, .0462), (rc - .0012, .0462), (rc - .0012, .0484), (0, .0486)], [0, 0, .0004, 0], 2), ce, 48, lo=14), (0, yc, 0)))
    A.add(move(ring((0, 0, .0484), (0, 0, 1), rc - .0014, .00055, rubber("cd_seal", "#d8d8d2", .4), 44, 6), (0, yc, 0)))
    for o in wall_clip(None, .0520, ys, r, .026, .0090): A.add(o, "silicone")
    if lod == 0:
        zr = RIM - .100
        A.role("hose", "hose", color=(.62, .66, .66, 1))
        A.line(tube(over_rim((0, ys, zt - .008), (0, 0, 1), zr, .012, -.10, .0030, slack=.006), .0036, None, 16, lo=14, split=None), "hose")
        A.shift = Vector((0, .029, -.0008))
        A.port("co2-out", (0, yc, .0490), (0, 0, 1), "a mist of very fine bubbles leaves the ceramic membrane", radius=.0115)
        A.port("bubble-counter", (0, ys, zb1 - .012), (0, 0, -1), "one drop-shaped bubble at a time", radius=.0050)
        A.port("co2-in", (0, ys, zt), (0, 0, 1), radius=.0030)
        A.mount = dict(type="suction", anchor=Vector((0, 0, .0520)), normal=[0, 0, 1], rimY=round(zr, 4))
        A.spheres((0, ys, .010), (0, ys, .112), .0085, 7); A.spheres((0, yc, .012), (0, yc, .040), .014, 2)
    return A


def drop_checker(lod, A=None):
    A = A or Asset("drop-checker", "CO2 drop checker", "co2", "Blown glass sphere with bromothymol blue solution, material fluid carries the colour", 1024)
    hi = Q.hi(); y = -.0250; zc = .0150; R = .0140; w = .0011; r = .0036; xb = .0300
    c = lambda o: move(o, (0, y, 0))
    a = np.linspace(-math.pi / 2, math.pi / 2 - math.asin(r / R) * 1.35, Q.s(20, 7)); zn = zc + R * math.sin(a[-1])
    neck = fillet([(0, 0, zn + .0052), (0, 0, .0560), (xb, 0, .0560), (xb, 0, .0420)], [0, .0145, .0145, 0], 9 if hi else 4)
    bell = np.array([[xb, 0, z] for z in (.0400, .0375, .0350, .0325, .0300, .0275, .0250, .0230)]); rb = [r * 1.04, .0044, .0060, .0080, .0094, .0102, .0107, .0112]
    def blown(k):
        """Sphere, neck, bridge and bell as one continuous wall, k metres inside the outer surface."""
        zz = [zc + (R - k) * math.sin(t) for t in a] + [zn + .0010, zn + .0022, zn + .0036]
        rr_ = [(R - k) * math.cos(t) for t in a] + [r * q - k for q in (1.16, 1.06, 1.01)]; rr_[0] = 0.0
        return np.vstack([[(0, 0, z) for z in zz], neck, bell]), np.r_[rr_, np.full(len(neck), r - k), np.array(rb) - k]
    P, RR = blown(0); A.add(c(tube(P, RR, None, 44, cap0=None, cap1=None, split=None, lo=12)), "glass")
    A.add(c(ring((xb, 0, .0230), (0, 0, 1), .0112 - .0005, .0008, None, 44, 7)), "glass")
    if hi: P, RR = blown(w * .8); A.add(c(tube(P, RR, None, 32, cap0=None, cap1=None, split=None, inward=True)), "glass")
    # solution with a small meniscus
    ri = R - w * .8 - .00015; zl = zc + .0052; tl = math.asin((zl - zc) / ri)
    fl = [(ri * math.cos(t), zc + ri * math.sin(t)) for t in np.linspace(-math.pi / 2, tl, Q.s(16, 7))]; rl = fl[-1][0]
    fl += [(rl - .0008, zl - .0005), (rl - .0022, zl - .0008), (0, zl - .0009)]
    A.add(c(lathe(fl, None, 40, lo=14)), "fluid")
    # holder: glass peg in a clear cup
    A.add(tube([(0, y + R - .0006, zc), (0, -.0085, zc)], .0030, None, 16), "glass")
    A.add(move(suction_cup(None, .0270, .0090), (0, 0, zc)), "silicone")
    if lod == 0:
        A.shift = Vector((0, -y, -(zc - R)))
        A.port("water-in", (xb, y, .0222), (0, 0, -1), "mouth of the air bell", radius=.0100)
        A.mount = dict(type="suction", anchor=Vector((0, 0, zc)), normal=[0, 0, 1], rimY=round(RIM - .28, 4))
        A.extra["fluid"] = dict(material="fluid", colours=dict(low="#2b5fc4", good="#3fae3a", high="#d6c425"), note="set baseColor (and emissive at about 0.35 of it) from the dissolved CO2 level")
        A.spheres((0, y, zc), (0, y, zc), .0160, 1); A.spheres((0, y, .042), (0, y, .052), .006, 2); A.spheres((xb, y, .030), (xb, y, .050), .012, 2)
    return A


def bar4(w, h):
    return np.array([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)])


def wave_pump(lod, A=None):
    A = A or Asset("wave-pump", "Magnetic wave pump", "filter", "Black ABS cage and motor on a ball joint, neodymium magnet mount", 1024)
    hi = Q.hi(); z = .0360; F = (0, -1, 0)
    ab = plastic("wp_abs", "#17181a", .42); gr = plastic("wp_grey", "#34373a", .36); rub = rubber("wp_rubber")
    ax = lambda o: move(o, (0, 0, z), along(F))   # local +Z runs into the tank
    # inner magnet, ball joint
    A.add(ax(lathe(fillet([(0, .0004), (.0215, .0004), (.0215, .0024), (0, .0024)], [0, .0006, .0006, 0], 2), rub, 48, lo=14)))
    A.add(ax(lathe(fillet([(0, .0024), (.0235, .0024), (.0235, .0100), (.0205, .0140), (.0120, .0150), (.0105, .0200), (0, .0200)], [0, .0008, .0025, .003, .002, .001, 0], 4), ab, 56, lo=14)))
    A.add(ax(lathe([(.0098 * math.sin(t), .0220 - .0098 * math.cos(t)) for t in np.linspace(.3, math.pi - .3, Q.s(12, 5))], gr, 32, lo=10)))
    # motor
    lab = plastic("wp_motor", "#17181a", .42, decals=[dict(png="pump_label.png", centre=(0, -.0410, z + .0190), right=(1, 0, 0), up=(0, 1, 0), w=.030, h=.0075, depth=.006, tint="#c9ccce")])
    A.add(ax(lathe(fillet([(0, .0270), (.0130, .0270), (.0190, .0300), (.0190, .0520), (.0170, .0540), (0, .0540)], [0, .002, .003, .001, .001, 0], 4), lab, 56, lo=14)), dens=1.3)
    if hi:
        for i in range(16):
            if i in (3, 4, 5): continue
            q = 2 * math.pi * i / 16; A.add(ax(move(box((0, 0, .0400), (.0018, .0016, .0170), lab, 0, 1), (.0191 * math.cos(q), .0191 * math.sin(q), 0), (0, 0, math.degrees(q)))), dens=.6)
    # flared cage
    zc0, zc1 = .0520, .0800; r0, r1 = .0200, .0315
    nb = 24 if hi else 9
    for i in range(nb):
        q = 2 * math.pi * (i + .5) / nb; cs, sn = math.cos(q), math.sin(q)
        pts = fillet([(r0 * cs, r0 * sn, zc0), (r1 * cs, r1 * sn, zc0 + .0120), ((r1 - .0004) * cs, (r1 - .0004) * sn, zc1 - .004)], [0, .008, 0], 4 if hi else 1)
        A.add(ax(sweep(pts, bar4(.0013, .0030) if hi else bar4(.002, .004), ab, up=(-sn, cs, 0))), dens=.7)
    for zz, rr0 in (((.0660, r1), (.0730, r1)) if hi else ((.070, r1),)):
        A.add(ax(lathe(fillet([(rr0 - .0014, zz - .0008), (rr0 + .0010, zz - .0008), (rr0 + .0010, zz + .0008), (rr0 - .0014, zz + .0008), (rr0 - .0014, zz - .0008)], [0] * 5, 1), ab, 80, lo=12)), dens=.7)
    A.add(ax(lathe(fillet([(r1 - .0016, zc1 - .0055), (r1 + .0022, zc1 - .0055), (r1 + .0022, zc1 - .0002), (r1 - .0016, zc1 + .0010), (r1 - .0016, zc1 - .0055)], [0, .0010, .0020, .0008, 0], 3 if hi else 1), gr, 96, lo=16)))
    # front guard: concentric rings on curved spokes
    dome = lambda q: zc1 + .0005 + .0042 * (1 - (q / r1) ** 2)
    for q in ((.0070, .0125, .0180, .0235) if hi else (.012, .021)):
        A.add(ax(lathe(fillet([(q - .0007, dome(q) - .0018), (q + .0007, dome(q) - .0018), (q + .0007, dome(q) + .0004), (q - .0007, dome(q) + .0004), (q - .0007, dome(q) - .0018)], [0] * 5, 1), gr, max(36, int(q * 3000)) if hi else 24, lo=10)), dens=.7)
    for i in range(8 if hi else 4):
        q = 2 * math.pi * i / (8 if hi else 4); cs, sn = math.cos(q), math.sin(q)
        pts = [(k * cs, k * sn, dome(k) - .0007 - .0011 * (k / r1) ** 8) for k in np.linspace(.0030, r1 - .0010, 7 if hi else 3)]   # the ends dive into the rim
        A.add(ax(sweep(pts, bar4(.0013, .0022), gr, up=(-sn, cs, 0))), dens=.7)
    A.add(ax(lathe(fillet([(0, dome(0) - .002), (.0046, dome(0) - .002), (.0042, dome(0) + .0010), (0, dome(0) + .0016)], [0, 0, .001, 0], 3), gr, 28, lo=8)))
    # propeller
    pr = plastic("wp_prop", "#c9cbc8", .30, wear=.1, grime=.2)
    A.add(ax(lathe(fillet([(0, .0560), (.0062, .0560), (.0062, .0700), (0, .0750)], [0, .001, .004, 0], 3), pr, 28, lo=8)))
    for k in range(3):
        V, Fc = [], []; ni, nj = (12, 9) if hi else (4, 3)
        for side in (1, -1):
            for i in range(ni):
                s = (i / (ni - 1)) ** .8; rad = .0048 + s * .0202; tw = math.radians(60 - 32 * s); ch = .0165 * math.sqrt(1 - ((s - .48) / .53) ** 2)
                th = .00085 * (1 - .55 * s)
                for j in range(nj):
                    e = math.sin((j / (nj - 1) - .5) * math.pi); u = e * ch / 2; w = side * th * math.sqrt(max(0, 1 - e * e)) - .0012 * (1 - e * e)
                    q = (u * math.sin(tw) - w * math.cos(tw)) / rad + 2 * math.pi * k / 3 + .35 * s
                    V.append((rad * math.cos(q), rad * math.sin(q), .0635 + u * math.cos(tw) + w * math.sin(tw)))
            o = 0 if side > 0 else ni * nj
            for i in range(ni - 1):
                for j in range(nj - 1):
                    f = (o + i * nj + j, o + (i + 1) * nj + j, o + (i + 1) * nj + j + 1, o + i * nj + j + 1); Fc.append(f if side > 0 else f[::-1])
        tip = [(ni - 1) * nj + j for j in range(nj)]; Fc += [(tip[j], ni * nj + tip[j], ni * nj + tip[j + 1], tip[j + 1]) for j in range(nj - 1)]
        b = mk(V, Fc, None, pr); bm = bmesh.new(); bm.from_mesh(b.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(b.data); bm.free()
        A.add(ax(uv_box(b)), dens=.9)
    # dry side magnet
    dry = lambda o: move(o, (0, T, z), along((0, 1, 0)))
    A.add(dry(lathe(fillet([(0, .0004), (.0215, .0004), (.0215, .0022), (0, .0022)], [0, .0006, .0006, 0], 2), rub, 40, lo=12)), dens=.7)
    A.add(dry(lathe(fillet([(0, .0022), (.0240, .0022), (.0240, .0150), (.0215, .0185), (.0090, .0175), (0, .0175)], [0, .001, .003, .003, .003, 0], 4), ab, 56, lo=14)), dens=.7)
    A.add(gland(rub, (0, -.0330, z - .0178), (0, .25, -1), .0036, .014), dens=.7)
    if lod == 0:
        zr = RIM - .270
        p = [(0, -.0296, z - .0310), (0, -.0265, z - .0420), (.010, -.0200, z - .0500), (.026, -.0120, z - .0440), (.038, -.0070, z - .010), (.042, -.0058, z + .040)]
        t = over_rim((.042, -.0058, z + .052), (0, 0, 1), zr, .042, -.25, .0022, slack=.004)
        A.line(tube(spline(p + [tuple(q) for q in t[::6]], 90), .0022, None, 16, lo=14, split=None))
        A.shift = Vector((0, .0420, -(z - .0325)))
        A.port("outflow", (0, -zc1 - .0068, z), F, "wide, fast, gentle jet", radius=.0290)
        A.port("intake", (0, -.0580, z), (0, 1, 0), "water enters from behind and from the sides, through the flared cage", radius=.0290, around=True)
        A.port("propeller", (0, -.0635, z), F, "spin axis", radius=.0255)
        A.mount = dict(type="magnet", anchor=Vector((0, 0, z)), normal=[0, 0, 1], rimY=round(zr - (z - .0325), 4), glassMax=.012)
        A.spheres((0, -.012, z), (0, -.075, z), .030, 4)
    return A


def glass_lid(lod, A=None):
    A = A or Asset("glass-lid", "Glass lid", "lid", "Low-iron tempered glass with polished edges, steel knob, clear polycarbonate clips", 1024)
    hi = Q.hi(); W, D, t = .872, .420, .005; zr = .0100
    A.role("glass-edge", "float-glass", color=(.62, .86, .78, 1), rough=.06)
    A.roles["glass-edge"]["extensions"]["KHR_materials_transmission"]["transmissionFactor"] = .72
    A.roles["glass-edge"]["extensions"]["KHR_materials_volume"] = dict(thicknessFactor=.03, attenuationColor=[.30, .72, .58], attenuationDistance=.03)
    x, y = W / 2, D / 2; nx, ny = .110, .028
    o = [(-x, -y), (x, -y), (x, y - ny), (x - nx, y - ny), (x - nx, y), (-x, y)]
    o = fillet(o, [.006, .006, .006, .010, .006, .006], 5 if hi else 2, closed=True)
    e = .0008
    side = loft([(inset(o, e), 0), (o, e), (o, t - e), (inset(o, e), t)], None, cap0=False, cap1=False)
    A.add(side, "glass-edge")
    q = inset(o, e); n = len(q)
    V = [(*p, 0) for p in q] + [(*p, t) for p in q]
    A.add(mk(V, [list(range(n))[::-1], [n + i for i in range(n)]], None, None), "float-glass")
    # knob
    st = metal("gl_steel", "#c4c6c8", .26, brush=(1, 1, 1), line=.00012, bite=.000006, wear=.3); ru = rubber("gl_rubber", "#1a1a1a")
    ky = -.150
    A.add(move(lathe(fillet([(0, t), (.0085, t), (.0085, t + .0010), (0, t + .0010)], [0, 0, .0003, 0], 2), ru, 40, lo=12), (0, ky, 0)))
    A.add(move(lathe(fillet([(0, t + .0010), (.0075, t + .0010), (.0062, t + .0060), (.0070, t + .0110), (.0115, t + .0160), (.0115, t + .0210), (.0100, t + .0225), (0, t + .0225)], [0, .0006, .004, .004, .002, .0010, .0010, 0], 5), st, 64, lo=16), (0, ky, 0)), dens=1.6)
    A.add(move(lathe(fillet([(0, 0), (0, -.0022), (.0060, -.0022), (.0080, -.0006), (.0080, 0)], [0, 0, .001, .0005, 0], 2), st, 32, lo=10), (0, ky, 0)))
    # clips that hang on the long sides and carry the lid just below the rim
    A.role("clip", "acrylic", rough=.12)
    wi = .215   # inner face of the front and back glass
    c = [(wi + T + .0004, zr - .0090), (wi + T + .0004, zr + .0004), (wi - .0004, zr + .0004), (wi - .0004, -.0004), (wi - .0170, -.0004), (wi - .0170, .0022)]
    th = .0018
    c = [(wi + T + .0004, zr - .0100), (wi + T + .0004 + th, zr - .0100), (wi + T + .0004 + th, zr + .0004 + th), (wi - .0004 - th, zr + .0004 + th), (wi - .0004 - th, -.0004), (wi - .0170, -.0004), (wi - .0170, -.0004 - th), (wi - .0004, -.0004 - th), (wi - .0004, zr + .0004), (wi + T + .0004, zr + .0004)]
    c = np.array(fillet(c, [.0006, .0006, .0018, .0018, .0010, .0006, .0006, .0018, .0006, .0006], 3 if hi else 1, closed=True))
    for sx in (-.30, .30):
        for sy in (-1, 1):
            k = prism(c, -.0110, .0110, None, .0005, 2)
            # outline (y, z) extruded along x
            M = Matrix(((0, 0, 1, sx), (sy, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
            k.data.transform(M)
            if M.determinant() < 0: k.data.flip_normals()
            A.add(k, "clip")
    if lod == 0:
        A.shift = Vector((0, 0, .0022))
        A.port("feeding-gap", (x - nx / 2, y - ny / 2, 0), (0, 0, -1), "notch for cables and hoses", size=[nx, ny])
        A.mount = dict(type="rim-rest", anchor=Vector((0, 0, zr)), normal=[0, 1, 0], rimY=round(zr + .0022, 4), note="anchor is the tank centre at rim height")
        A.extra["stretch"] = dict(axes=["x", "z"], length=[W, D], fixedEnds=[.13, .05], note="move vertices beyond the fixed ends outwards instead of scaling them; plain scaling is acceptable up to about 25 percent")
        A.spheres((-.35, 0, .0025), (.35, 0, .0025), .05, 8)
    return A


def feeding_ring(lod, A=None):
    A = A or Asset("feeding-ring", "Floating feeding ring", "food", "Clear acrylic tube ring on a sliding arm with a suction cup", 1024)
    hi = Q.hi(); R, r = .0420, .0046; yc = -.0700
    ab = plastic("fr_abs", "#1b1c1e", .40)
    a = np.radians(np.linspace(97, 443, 73 if hi else 25)); P = np.stack([R * np.cos(a), yc + R * np.sin(a), 0 * a], 1)
    A.add(tube(P, r, None, 20, cap0=None, cap1=None, split=None, lo=8), "acrylic")
    if hi: A.add(tube(P, r - .0010, None, 14, cap0=None, cap1=None, split=None, inward=True), "acrylic")
    # joint sleeve
    b = np.radians(np.linspace(82, 98, 9 if hi else 3)); A.add(tube(np.stack([R * np.cos(b), yc + R * np.sin(b), 0 * b], 1), r + .0011, ab, 24, lo=10))
    ys = yc + R
    # slider: guide rod on the cup, eye on the sleeve
    yg = -.0145
    A.add(tube([(0, ys + .003, 0), (0, yg - .004, 0)], .0024, ab, 16))
    A.add(move(lathe(fillet([(.0027, -.0042), (.0055, -.0042), (.0055, .0042), (.0027, .0042), (.0027, -.0042)], [0, .0008, .0008, 0, 0], 2), ab, 32, lo=10), (0, yg, 0)))
    A.add(tube([(0, yg, -.0320), (0, yg, .0260)], .0023, metal("fr_rod", "#c2c4c6", .25, brush=(1, 1, 30), wear=.2), 16))
    for z in (-.0320, .0260): A.add(move(lathe(fillet([(0, -.002), (.0040, -.002), (.0040, .002), (0, .002)], [0, .001, .001, 0], 2), ab, 20, lo=8), (0, yg, z)))
    A.add(tube([(0, yg - .001, -.0240), (0, -.0090, -.0240)], .0034, ab, 16))
    A.add(move(suction_cup(None, .0280, .0095), (0, 0, -.0240)), "silicone")
    if lod == 0:
        A.shift = Vector((0, -yc - .0 , .0380))
        A.port("feed", (0, yc, 0), (0, 0, -1), "food stays inside the ring", radius=R - r)
        A.mount = dict(type="surface", anchor=Vector((0, 0, -.0240)), normal=[0, 0, 1], waterY=.0380, note="put waterY on the water line; the ring slides on its rod")
        for i in range(10): q = 2 * math.pi * i / 10; A.colliders.append((Vector((R * math.cos(q), yc + R * math.sin(q), 0)), .010))
    return A


def algae_scraper(lod, A=None):
    A = A or Asset("algae-scraper", "Stainless algae scraper", "tool", "Brushed 304 stainless handle, knurled grip, replaceable carbon steel blade", 2048)
    hi = Q.hi(); H = .430
    st = metal("sc_steel", "#c3c5c7", .27, brush=(1, 1, 30), bite=.000010, wear=.5); hd = metal("sc_head", "#bfc1c3", .30, brush=(30, 1, 1), wear=.6)
    kn = metal("sc_knurl", "#b9bbbd", .30, bite=0, wear=.3, tarnish="#5e5c57"); rub = rubber("sc_rubber")
    r = .0052; z0 = .0420
    A.add(tube([(0, 0, z0), (0, 0, .240)], r, st, 32, lo=10, split=.12))
    # grip: slightly thicker, with real diamond knurling in the relief
    if hi:
        nz, na = 118, 44; V, F, U = [], [], []; gz = np.linspace(.240, .372, nz)
        for i, z in enumerate(gz):
            for j in range(na + 1):
                q = 2 * math.pi * j / na; k = ((i + j) % 2) * .00038 if 0 < i < nz - 1 else -.0004
                V.append(((r + .0010 + k) * math.cos(q), (r + .0010 + k) * math.sin(q), z))
        for i in range(nz - 1):
            for j in range(na):
                a, b, c_, d = i * (na + 1) + j, i * (na + 1) + j + 1, (i + 1) * (na + 1) + j + 1, (i + 1) * (na + 1) + j
                F += [(a, b, c_), (a, c_, d)] if (i + j) % 2 else [(a, b, d), (b, c_, d)]
                uv = lambda n_: ((n_ % (na + 1)) / na * .039 + (.05 if i >= nz // 2 else 0), gz[n_ // (na + 1)])
                U += [uv(x) for f in F[-2:] for x in f]
        g = mk(V, F, U, kn, smooth=False); bm = bmesh.new(); bm.from_mesh(g.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bm.to_mesh(g.data); bm.free()
        A.add(g)
    else: A.add(tube([(0, 0, .240), (0, 0, .372)], r + .0012, kn, 14, lo=10))
    for z in (.2385, .3705): A.add(lathe(fillet([(r - .001, z), (r + .0020, z), (r + .0020, z + .0030), (r - .001, z + .0030)], [0, .0008, .0008, 0], 3), st, 36, lo=10))
    A.add(tube([(0, 0, .373), (0, 0, .404)], r, st, 32, lo=10))
    A.add(lathe(fillet([(r - .0004, .4030), (r + .0014, .4030), (r + .0014, .4240), (0, H)], [0, .0008, .005, 0], 4), rub, 32, lo=10))
    A.add(ring((0, 0, H + .0040), (1, 0, 0), .0062, .0012, st, 32, 8))
    # head: folded plate that carries the blade at 35 degrees
    A.add(lathe(fillet([(0, .0340), (.0068, .0340), (.0068, .0520), (.0052, .0560), (0, .0560)], [0, .001, .001, .001, 0], 3), hd, 36, lo=10))
    tilt = 32
    B = lambda o: move(o, (0, -.0020, .0360), (tilt, 0, 0))
    o = fillet([(-.0300, -.0190), (.0300, -.0190), (.0300, -.0060), (.0100, .0030), (-.0100, .0030), (-.0300, -.0060)], [.002, .002, .006, .008, .008, .006], 5 if hi else 2, closed=True)
    for y0, y1, m in ((.0002, .0020, hd), (-.0022, -.0006, hd)):
        p = prism(o, y0, y1, m, .0005, 2); A.add(B(move(p, (0, 0, 0), (90, 0, 0))))
    bl = metal("sc_blade", "#d2d4d6", .16, brush=(40, 1, 1), bite=.000005, wear=.7, tarnish="#a49a8c",
               decals=[dict(png="blade_label.png", centre=(0, -.0146, .0148), right=(1, 0, 0), up=(0, math.sin(math.radians(tilt)) * -1, math.cos(math.radians(tilt))), w=.040, h=.0050, depth=.010, tint="#33363a")])
    # blade with a ground edge
    s = .0325; V = [(-s, .0002, -.0290), (s, .0002, -.0290), (s, .0003, -.0262), (-s, .0003, -.0262), (s, .0003, -.0100), (-s, .0003, -.0100), (s, -.0003, -.0100), (-s, -.0003, -.0100), (s, -.0003, -.0262), (-s, -.0003, -.0262)]
    F = [(1, 0, 3, 2), (2, 3, 5, 4), (4, 5, 7, 6), (6, 7, 9, 8), (8, 9, 0, 1), (0, 9, 3), (3, 9, 7, 5), (1, 2, 8), (2, 4, 6, 8)]
    A.add(B(mk(V, F, None, bl)), dens=1.6)
    if hi:
        br = metal("sc_brass", "#c9a25c", .28, bite=0, wear=.3)
        for x in (-.0165, .0165):
            A.add(B(hexhead(br, (x, -.0022, -.0090), (0, -1, 0), .0036, .0022)), dens=1.3); A.add(B(move(lathe(fillet([(0, 0), (.0040, 0), (.0040, .0022), (0, .0022)], [0, 0, .0006, 0], 2), st, 6, lo=6), (x, .0020, -.0090), (-90, 0, 0))))
    if lod == 0:
        A.port("blade", (0, .0133, .0114), (0, .53, -.85), "cutting edge, 65 mm wide", size=[.065, .0])
        A.mount = dict(type="hand", anchor=Vector((0, 0, .306)), normal=[0, 0, 1], note="anchor is the middle of the grip")
        zmin = .0360 + (-.0290) * math.cos(math.radians(tilt)); A.shift = Vector((0, 0, -zmin + .0002))
        A.spheres((0, 0, .030), (0, 0, .420), .012, 12)
    return A


def net(lod, A=None):
    A = A or Asset("net", "Fish net", "tool", "Coated steel frame, soft knitted nylon bag with real mesh transparency", 1024)
    hi = Q.hi(); W, Hh = .128, .102; zf = .1050
    co = coated("nt_coat", "#1f3f38", .38, chips=.6); rub = rubber("nt_grip", "#16181a", .58)
    # frame and handle: one bent wire, twisted together in the handle
    o = rr(W, Hh, .020, 8); f = np.array([(x, 0, zf + y) for x, y in o])
    k = int(np.argmin(np.abs(f[:, 0]) + (f[:, 2] < zf) * 9)); f = np.roll(f, -k, 0)
    f = np.vstack([[(.0022, 0, zf + Hh / 2)], f[f[:, 0] > .004][::-1] if False else f, [(-.0022, 0, zf + Hh / 2)]]) if False else np.vstack([f, f[:1]])
    hm = plastic("nt_hem", "#c6d3cd", .75, wear=0, grime=.3, bite=.00006)
    A.add(tube(resample(f, 90 if hi else 26), .0013 if hi else .0024, co if hi else hm, 10, cap0=None, cap1=None, lo=5))   # from afar only the hem shows
    zt = zf + Hh / 2
    for s in (-1, 1):
        n = 60 if hi else 10; t = np.linspace(0, 1, n); ph = s * math.pi / 2 + t * 2 * math.pi * 5
        A.add(tube(np.stack([.0014 * np.cos(ph), .0014 * np.sin(ph), zt - .0010 + t * .150], 1), .0013, co, 8, lo=5), dens=.8)
    hz = zt + .138
    g = [(0, hz), (.0044, hz), (.0064, hz + .008), (.0058, hz + .030), (.0066, hz + .055), (.0058, hz + .080), (.0068, hz + .108), (.0050, hz + .122), (0, hz + .1235)]
    gm = lathe(fillet(g, [0, .002, .01, .03, .03, .03, .01, .005, 0], 5), rub, 32, lo=10); move(gm, (0, 0, 0), None, (1.25, .85, 1)); A.add(gm)
    A.add(ring((0, 0, hz + .1290), (0, 1, 0), .0066, .0013, co, 28, 8))
    # bag: a slightly oversized pocket that is dropped into shape by a cloth simulation
    NR, NP, step = 29, 88, 1 if hi else 4
    G = net_cloth(W, Hh, zf, NR, NP); nr, npt = len(range(0, NR, step)), NP // step
    base = resample_loop_xy(rr0(W, Hh, .020), NP); per = float(arclen(np.vstack([base, base[:1]]))[-1]); tile = .0190
    V, F, U = [], [], []
    for i in range(0, NR, step):
        for j in range(npt + 1): V.append(G[i, (j * step) % NP])
    for i in range(nr - 1):
        for j in range(npt):
            a, b, c_, d = i * (npt + 1) + j, i * (npt + 1) + j + 1, (i + 1) * (npt + 1) + j + 1, (i + 1) * (npt + 1) + j
            F.append((a, b, c_, d))
            for n_ in (a, b, c_, d):
                ri, ji = (n_ // (npt + 1)) * step, (n_ % (npt + 1)) * step
                if i * step >= CAP: U.append((base[ji % NP][0] * cap_scale(ri) / tile + 9, base[ji % NP][1] * cap_scale(ri) / tile))
                else: U.append((ji / NP * round(per / tile), ri / CAP * DEPTH / tile))
    m = mk(V, F, U, None); A.role("netting", "netting", color=(.86, .95, .91, 1), rough=.7); A.images["netting"] = "netting.png"
    A.add(m, "netting")
    if hi:
        # hem folded over the wire
        top = np.roll(base, -int(np.argmin(np.abs(base[:, 0]) + (base[:, 1] < 0))), 0)   # the seam hides under the handle
        h = np.array([(x * .996, .0005, zf + z * .996) for x, z in np.vstack([top, top[:2]])])
        A.add(tube(h, .0024, hm, 13, cap0=None, cap1=None))
    if lod == 0:
        zmin = min(v[2] for v in V); A.shift = Vector((0, -.040, -zmin))
        A.port("mouth", (0, 0, zf), (0, -1, 0), "open side of the bag", size=[W, Hh])
        A.mount = dict(type="hand", anchor=Vector((0, 0, hz + .055)), normal=[0, 0, 1], note="anchor is the middle of the grip")
        A.spheres((-.03, .045, zf - .02), (.03, .045, zf - .02), .045, 3); A.spheres((0, 0, zt + .02), (0, 0, hz + .11), .012, 8)
    return A


_CLOTH = {}
CAP, DEPTH = 20, .092   # rings of the bag wall before the closed end starts, and its depth


def cap_scale(i): return 1.0 if i <= CAP else max(.02, 1 - (i - CAP) / 8 * .98)


def rr0(w, h, r):
    """Rounded rectangle at full quality, whatever the lod."""
    f, Q.f = Q.f, 1.0; o = rr(w, h, r, 8); Q.f = f; return o


def net_cloth(W, Hh, zf, nr, npt):
    """Simulate the bag, pinned along the frame, with gravity tilted as for a net held at an angle. Returns (nr, npt, 3)."""
    if "g" in _CLOTH: return _CLOTH["g"]
    import bpy
    base = resample_loop_xy(rr0(W, Hh, .020), npt); V = []
    for i in range(nr):
        s = min(1, i / CAP); y = .0010 + DEPTH * s + (.010 * (1 - cap_scale(i) ** 2) if i > CAP else 0)
        for x, z in base:
            sq = cap_scale(i) * (1 + .05 * math.sin(s * math.pi)) * (1 - .10 * s); n = noise.noise(Vector((x * 40, z * 40, s * 4))) * .003 * min(1, s * 4)
            V.append((x * sq + n, y, zf + z * sq + n))
    F = [(i * npt + j, i * npt + (j + 1) % npt, (i + 1) * npt + (j + 1) % npt, (i + 1) * npt + j) for i in range(nr - 1) for j in range(npt)] + [tuple((nr - 1) * npt + j for j in range(npt))]
    me = bpy.data.meshes.new("cloth"); me.from_pydata(V, [], F); ob = bpy.data.objects.new("cloth", me); sc_ = bpy.context.scene; sc_.collection.objects.link(ob)
    vg = ob.vertex_groups.new(name="pin"); vg.add(list(range(npt)), 1.0, "REPLACE")
    g0 = tuple(sc_.gravity); sc_.gravity = (0.4, 6.0, -7.6); sc_.frame_start, sc_.frame_end = 1, 70
    m = ob.modifiers.new("c", "CLOTH"); c = m.settings; c.vertex_group_mass = "pin"; c.quality = 10; c.mass = .012; c.air_damping = 2.2
    c.tension_stiffness = c.compression_stiffness = 6; c.shear_stiffness = 2; c.bending_stiffness = .012; c.tension_damping = c.compression_damping = 6; c.bending_damping = .4
    m.collision_settings.use_collision = False; m.collision_settings.use_self_collision = False; m.point_cache.frame_end = 70
    for f in range(1, 71): sc_.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg).to_mesh()
    P = np.array([v.co for v in ev.vertices]).reshape(nr, npt, 3)
    bpy.data.objects.remove(ob); sc_.gravity = g0; sc_.frame_set(1)
    # one relaxation pass takes the solver noise out without touching the hem
    for _ in range(2): P[1:-1] = P[1:-1] * .5 + (P[:-2] + P[2:] + np.roll(P, 1, 1)[1:-1] + np.roll(P, -1, 1)[1:-1]) * .125
    _CLOTH["g"] = P; return P


def resample_loop_xy(o, n):
    P = np.vstack([o, o[:1]]); return resample(P, n + 1)[:-1]
