"""Heaters, thermometer, air stones. Build space: the glass wall is the plane y = 0, the tank is at y < 0."""
import math
import numpy as np
from mathutils import Vector
from geo import *
from geo import Q
import look
from look import plastic, rubber, metal, foam, sinter, flat, coated
from pipe import Asset

T = 0.010          # glass thickness of the reference 90 x 45 x 45 cm tank
RIM = 0.45         # height of the rim above the tank underside


def over_rim(p0, d0, zr, x, z_end, r, slack=0.02, back=0.0):
    """Natural cable path: leaves p0 along d0, climbs the wall, crosses the rim at x and hangs behind the glass."""
    p0, d0 = Vector(p0), Vector(d0).normalized()
    top = zr - 0.03
    pts = [p0, p0 + d0 * 0.012, p0 + d0 * 0.03]
    q = pts[-1]
    if top - q.z > 0.05:
        n = max(1, int((top - q.z) / 0.09))
        for i in range(1, n + 1):
            f = i / (n + 1); w = math.sin(f * math.pi) * slack * (1 if i % 2 else -0.6)
            e = min(1, f * 1.6)
            pts.append(Vector((q.x + (x - q.x) * f + w, q.y + (-0.010 - q.y) * e, q.z + (top - q.z) * f)))
    pts += [Vector((x, -r - 0.004, zr - 0.022)), Vector((x, -r * 0.6, zr + r * 0.55)), Vector((x, T / 2, zr + r + 0.0012)), Vector((x, T + r * 0.6, zr + r * 0.45)), Vector((x, T + r + 0.002, zr - 0.024))]
    zz = zr - 0.12
    while zz > z_end + 0.05: pts.append(Vector((x + 0.004 * math.sin(zz * 21), T + r + 0.003 + back, zz))); zz -= 0.12
    pts.append(Vector((x, T + r + 0.003 + back, z_end)))
    return spline(pts, 72)


def cclip(mat, z, y, r, w=0.0024, h=0.011, gap=70):
    """Open ring clip around a vertical tube; the gap faces the viewer."""
    a = np.radians(np.linspace(-90 + gap / 2, 270 - gap / 2, Q.s(26, 9)))
    path = np.stack([(r + w / 2) * np.cos(a), y + (r + w / 2) * np.sin(a), np.full(len(a), z)], 1)
    return sweep(path, rr(h, w, w * 0.42, 1), mat, up=(0, 0, 1))


def wall_clip(mat, z, y, r, d=0.030, h=0.0105, cup=None):
    """Clip, neck and suction cup that hold a tube of radius r whose axis is at y (negative)."""
    end = y + r + 0.0012
    neck = tube([(0, end - 0.0008, z), (0, -h * 1.0, z)], [0.0044, 0.0036], mat, 14, cap0=None, cap1=None)
    return [cclip(mat, z, y, r), neck, move(suction_cup(cup or mat, d, h), (0, 0, z))]


# ------------------------------------------------------------------------------------------------
def heater_rod(lod, A=None):
    A = A or Asset("heater-rod", "Glass rod heater, 200 W", "heater", "Borosilicate glass tube with a ceramic former, resistance coil and bimetal thermostat, ABS cap", 2048)
    hi = Q.hi(); y = -0.0300; R = 0.0120; w = 0.0011; H = 0.238
    c = lambda ob: move(ob, (0, y, 0))
    # glass
    dome = fillet([(0, 0), (R, 0), (R, H)], [0, R * 0.92, 0], 7)
    inner = fillet([(R - w, H), (R - w, w * 1.4), (0, w * 1.4)], [0, (R - w) * 0.92, 0], 7)
    A.add(c(lathe(np.vstack([dome, inner]) if hi else dome, None, 56, split=None, lo=14)), "glass")
    # heating core
    cer = flat("hr_ceramic", "#e9e4d8", 0.72); wire = metal("hr_wire", "#8c7f76", 0.38, bite=0, wear=0, tarnish="#4b3a3a")
    z0, z1 = 0.022, 0.122
    if hi:
        A.add(c(lathe(fillet([(0, z0), (0.0050, z0), (0.0050, z1), (0, z1)], [0, .0006, .0006, 0], 2), cer, 24, lo=8)), dens=0.8)
        A.add(c(tube(helix(0.0054, z0 + 0.003, z1 - 0.003, 40, 12), 0.00046, wire, 4, lo=4, split=0.12)), dens=0.6)
    else:
        A.add(c(lathe([(0, z0), (0.0052, z0), (0.0052, z1), (0, z1)], wire, 8, lo=6)), dens=0.7)
    disc = flat("hr_mica", "#c9b48c", 0.55)
    for z in (z0 - 0.004, z1 + 0.001, 0.228):
        A.add(c(lathe(fillet([(0, z), (R - w - 0.0006, z), (R - w - 0.0006, z + 0.0018), (0, z + 0.0018)], [0, .0003, .0003, 0], 1), disc, 24, lo=8)))
    lead = metal("hr_lead", "#b9bcc0", 0.28, bite=0, wear=0)
    cop = metal("hr_copper", "#c97b52", 0.30, bite=0, wear=0, tarnish="#7a4a34")
    if hi:
        A.add(c(tube(spline([(0.0062, -0.004, z0 + 0.002), (0.0083, -0.0035, 0.045), (0.0083, -0.003, 0.10), (0.0080, -0.002, 0.130), (0.0050, -0.0018, 0.146)], 16), 0.0006, lead, 6)))
        A.add(c(tube(spline([(-0.0050, 0.002, z1 - 0.006), (-0.0072, 0.0015, z1 + 0.004), (-0.0058, -0.0016, 0.142)], 10), 0.0006, lead, 6)))
        A.add(c(tube([(-0.0004, 0.0092, 0.0), (-0.0004, 0.0092, 0.0)], 0.0005, cer, 4)) if False else c(tube([(0, 0.0086, z0 - 0.003), (0, 0.0086, 0.229)], 0.0010, cer, 6)))
    # thermostat board and its parts
    pcb = plastic("hr_pcb", "#7a4a22", 0.38, wear=0.1, grime=0.1, decals=[dict(png="pcb.png", centre=(0, y + 0.001, 0.180), right=(1, 0, 0), up=(0, 0, 1), w=0.0168, h=0.082, depth=0.001, rough=0.3)])
    A.add(c(box((0, 0.0016, 0.180), (0.0168, 0.0013, 0.082), pcb, 0.0003, 1)))
    if hi:
        A.add(c(box((-0.0042, -0.0010, 0.187), (0.0040, 0.0006, 0.052), cop, 0.0002, 1)))
        A.add(c(sweep(spline([(0.0000, -0.0006, 0.158), (0.0004, -0.0032, 0.170), (0.0000, -0.0040, 0.190), (-0.0004, -0.0028, 0.212)], 14), rr(0.0044, 0.0005, 0.0001, 1), lead, up=(1, 0, 0))))
        A.add(c(box((0, -0.0014, 0.214), (0.0070, 0.0040, 0.0060), flat("hr_mag", "#26282b", 0.4), 0.0006, 2)))
        A.add(c(move(lathe(fillet([(0, 0), (0.0011, 0), (0.0011, 0.0024), (0, 0.0024)], [0, .0003, .0003, 0], 2), metal("hr_brass", "#d3ab62", 0.25, bite=0, wear=0), 12), (0, -0.0046, 0.204), (90, 0, 0))))
        A.add(c(move(lathe(fillet([(0, -0.0011), (0.0036, -0.0011), (0.0036, 0.0011), (0, 0.0011)], [0, .001, .001, 0], 3), plastic("hr_cap", "#1d63a8", 0.25, wear=0, grime=0), 20), (0.0046, -0.0012, 0.176), (90, 0, 0))))
        for x, z in ((-0.0055, 0.152), (0.0055, 0.150), (0.0055, 0.206)):
            A.add(c(move(lathe([(0, 0), (0.0013, 0), (0.0009, 0.0009), (0, 0.0011)], lead, 10, lo=6), (x, 0.0010, z), (90, 0, 0))))
        A.add(c(tube([(0.0046, -0.0014, 0.190), (0.0046, -0.0014, 0.199)], 0.0012, plastic("hr_res", "#c8a878", 0.4, wear=0, grime=0), 8, "round", "round")))
        A.role("pilot", "emitter", color=(0.9, 0.25, 0.08, 1), rough=0.2, emissiveFactor=[1.0, 0.28, 0.07])
        A.roles["pilot"]["extensions"]["KHR_materials_emissive_strength"]["emissiveStrength"] = 2.5
        A.add(c(tube([(0.0052, -0.0020, 0.2165), (0.0052, -0.0020, 0.2235)], 0.0016, None, 10, "round", "round")), "pilot")
    # cap
    abs_ = plastic("hr_abs", "#1b1c1e", 0.40)
    dial_ = plastic("hr_dial", "#b3261e", 0.34, decals=())
    zc = H - 0.010
    col = [(R + 0.0002, zc), (R + 0.0017, zc), (R + 0.0021, zc + 0.002), (R + 0.0021, zc + 0.010), (R + 0.0032, zc + 0.013), (R + 0.0032, zc + 0.029), (R + 0.0022, zc + 0.030), (0.004, zc + 0.030)]
    scale = plastic("hr_scale", "#1b1c1e", 0.42, decals=[dict(png="dial_c.png", centre=(0, y, zc + 0.0215), axis_z=1, w_deg=290, h=0.0088 * 1.0, a0=-90, rmin=R)])
    A.add(c(lathe(fillet(col, [0, .0005, .0005, .0015, .0012, .0008, .0005, 0], 3), scale, 48, lo=14)), dens=1.5)
    zd = zc + 0.0306
    # knurled dial
    n = Q.s(108, 14); a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    k = (np.cos(a * 36) * 0.5 + 0.5) ** 0.6 if hi else np.ones(n)
    def kn(r, amp): return np.stack([(r - amp * (1 - k)) * np.cos(a), (r - amp * (1 - k)) * np.sin(a)], 1)
    A.add(c(loft([(kn(R + 0.0008, 0), zd), (kn(R + 0.0014, .0002), zd + 0.0006), (kn(R + 0.0014, .0008), zd + 0.0016), (kn(R + 0.0010, .0008), zd + 0.0105), (kn(R + 0.0004, .0004), zd + 0.0120), (kn(R - 0.0020, 0), zd + 0.0126)] if hi
                 else [(kn(R + 0.0012, 0), zd), (kn(R + 0.0010, 0), zd + 0.0110), (kn(R - 0.0020, 0), zd + 0.0126)], dial_)))
    A.add(c(lathe(fillet([(0, zd + 0.0110), (R - 0.0028, zd + 0.0110), (R - 0.0028, zd + 0.0165), (0.0062, zd + 0.0215), (0, zd + 0.0215)], [0, 0, .002, .003, 0], 4), abs_, 32, lo=10)))
    A.add(c(box((0, -(R + 0.0016), zd + 0.0050), (0.0014, 0.0008, 0.0085), flat("hr_white", "#f0f0ee", 0.4), 0.0003, 1)))
    ztop = zd + 0.0205
    A.add(gland(rubber("hr_gland"), (0, y, ztop), (0, 0, 1), 0.0046, 0.018))
    # brackets
    rub = rubber("hr_rubber")
    for z in (0.052, 0.205):
        for o in wall_clip(rub, z, y, R, 0.031): A.add(o)
    if lod == 0:
        # printed text, wrapped just outside the glass
        ph = 0.080; pw = ph / 3; rp = R + 0.00022
        arc = math.degrees(pw / rp); pz = 0.148; ns = 24
        th = np.radians(np.linspace(-90 - arc / 2, -90 + arc / 2, ns + 1))
        V = [(rp * math.cos(t), y + rp * math.sin(t), z) for z in (pz, pz + ph) for t in th]
        Fc, U = [], []
        for i in range(ns):
            Fc.append((i, i + 1, ns + 2 + i, ns + 1 + i)); U += [(i / ns, 0), ((i + 1) / ns, 0), ((i + 1) / ns, 1), (i / ns, 1)]
        A.add(mk(V, Fc, U, None), "print"); A.images["print"] = "heater_print.png"
        zr = RIM - 0.075
        A.line(tube(over_rim((0, y, ztop + 0.014), (0, 0, 1), zr, 0.018, -0.075, 0.0027), 0.0027, None, 16, lo=14, split=None))
        A.shift = Vector((0, -y, 0))
        A.port("heat", (0, y, 0.072), (0, 0, 1), "centre of the heating coil; warm water rises from here", length=0.10, radius=R)
        A.port("indicator", (0.0052, y - 0.002, 0.220), (0, -1, 0), "pilot lamp, material pilot")
        A.port("cable", (0, y, ztop + 0.0182), (0, 0, 1), radius=0.0027)
        A.mount = dict(type="suction", anchor=Vector((0, 0, 0.052)), normal=[0, 0, 1], rimY=round(zr, 4), note="anchor lies on the inner face of the glass; rimY is the local height of the tank rim that the cable node is made for")
        A.spheres((0, y, 0.012), (0, y, 0.285), 0.016, 10)
    return A


def heater_guarded(lod, A=None):
    A = A or Asset("heater-guarded", "Guarded heater, 300 W", "heater", "Titanium element inside a black ABS guard, digital controller head", 2048)
    hi = Q.hi(); y = -0.0375; Rg = 0.0185; H = 0.200
    c = lambda ob: move(ob, (0, y, 0))
    ab = plastic("hg_abs", "#17181a", 0.44); ti = metal("hg_ti", "#a39c93", 0.36, brush=(1, 1, 30), tarnish="#6f6a66")
    A.add(c(lathe(fillet([(0, 0.010), (0.0090, 0.010), (0.0090, H), (0, H)], [0, .004, 0, 0], 4), ti, 28, lo=8, split=None)))
    # guard: bars, rings and a slotted foot
    nb = 14 if hi else 8
    for i in range(nb):
        a = 2 * math.pi * (i + 0.5) / nb
        b = box((0, 0, (0.012 + H - 0.002) / 2 + 0.004), (0.0030, 0.0024, H - 0.012), ab, 0.0007, 1) if hi else box((0, 0, H / 2 + 0.008), (0.0046, 0.002, H - 0.012), ab, 0, 1)
        A.add(c(move(b, (Rg * math.cos(a - math.pi / 2), Rg * math.sin(a - math.pi / 2), 0), (0, 0, math.degrees(a)))))
    for z in ((0.050, 0.090, 0.130, 0.168) if hi else (0.09, 0.15)):
        A.add(c(lathe(fillet([(Rg - 0.0016, z), (Rg + 0.0014, z), (Rg + 0.0014, z + 0.0034), (Rg - 0.0016, z + 0.0034), (Rg - 0.0016, z)], [0, .0008, .0008, 0, 0], 2), ab, 40, lo=12)))
    foot = fillet([(0.0092, 0.004), (0.0092, 0.0), (0.0150, 0.0), (Rg + 0.0018, 0.004), (Rg + 0.0018, 0.0135), (Rg - 0.0016, 0.0135), (Rg - 0.0016, 0.006), (0.0092, 0.006)], [0, .0004, .003, .002, .0008, .0004, 0, 0], 3)
    A.add(c(lathe(foot, ab, 40, lo=12)))
    # controller head
    dec = [dict(png="readout_25.png", centre=(0, y - 0.022, H + 0.036), right=(1, 0, 0), up=(0, 0, 1), w=0.027, h=0.0135, rough=0.10, depth=0.006),
           dict(png="guard_print.png", centre=(0, y - 0.022, H + 0.0125), right=(1, 0, 0), up=(0, 0, 1), w=0.021, h=0.021, depth=0.006)]
    head = plastic("hg_head", "#17181a", 0.40, decals=dec)
    cr = lambda r: circle(r, Q.s(80, 16), math.pi / 4)
    def sq(w, d, r): return resample_loop(rr(w, d, r, 8), Q.s(80, 16))
    S = [(cr(Rg - 0.001), H - 0.012), (cr(Rg + 0.0022), H - 0.0112), (cr(Rg + 0.0024), H - 0.004), (sq(0.0425, 0.0425, 0.017), H), (sq(0.0440, 0.0410, 0.0100), H + 0.006), (sq(0.0440, 0.0400, 0.0085), H + 0.048), (sq(0.0425, 0.0385, 0.0085), H + 0.0515), (sq(0.038, 0.034, 0.0075), H + 0.0535)]
    A.add(c(loft(S, head)), dens=1.4)
    if hi:
        btn = rubber("hg_btn", "#2a2c2f", 0.5)
        for x in (-0.0095, 0.0095): A.add(c(move(lathe(fillet([(0, 0), (0.0036, 0), (0.0034, 0.0014), (0, 0.0017)], [0, 0, .0008, 0], 3), btn, 20), (x, -0.0199, H + 0.0265), (90, 0, 0))))
    A.add(gland(rubber("hg_gland"), (0, y + 0.004, H + 0.053), (0, 0, 1), 0.0050, 0.018))
    rub = rubber("hg_rubber")
    for z in (0.071, H + 0.022):
        A.add(tube([(0, y + 0.0165, z), (0, -0.0100, z)], [0.0062, 0.0040], ab, 16)); A.add(move(suction_cup(rub, 0.034, 0.0110), (0, 0, z)))
    if lod == 0:
        zr = RIM - 0.075
        A.line(tube(over_rim((0, y + 0.004, H + 0.066), (0, 0, 1), zr, -0.016, -0.075, 0.0029), 0.0029, None, 16, lo=14, split=None))
        A.shift = Vector((0, -y, 0))
        A.port("heat", (0, y, 0.10), (0, 0, 1), "warm water rises from here", length=0.18, radius=Rg)
        A.port("display", (0, y - 0.020, H + 0.036), (0, -1, 0), size=[0.027, 0.0135])
        A.port("cable", (0, y + 0.004, H + 0.0712), (0, 0, 1), radius=0.0029)
        A.mount = dict(type="suction", anchor=Vector((0, 0, 0.071)), normal=[0, 0, 1], rimY=round(zr, 4))
        A.spheres((0, y, 0.015), (0, y, H + 0.036), 0.021, 9)
    return A


def resample_loop(o, n):
    """Even points around a closed outline, starting on the +x+y diagonal so that it lofts to a circle without twist."""
    P = resample(np.vstack([o, o[:1]]), n * 8 + 1)[:-1]
    k = int(np.argmin(np.abs(np.arctan2(P[:, 1], P[:, 0]) - math.pi / 4))); return np.roll(P, -k, 0)[::8]


def thermometer_glass(lod, A=None):
    A = A or Asset("thermometer-glass", "Glass thermometer", "test", "Glass tube with a printed card, dyed spirit column and steel ballast, clear suction cup", 1024)
    hi = Q.hi(); R = 0.0056; y = -0.0185; L = 0.112; w = 0.0006
    c = lambda ob: move(ob, (0, y, 0))
    o = fillet([(0, 0), (R, 0), (R, L), (0, L)], [0, R * .95, R * .95, 0], 7); i = fillet([(0, L - w), (R - w, L - w), (R - w, w), (0, w)], [0, R * .9, R * .9, 0], 7)
    A.add(c(lathe(o, None, 32, lo=12)), "glass")
    if hi: A.add(c(lathe(i, None, 32, lo=12)), "glass")
    ch = 0.0760; cw = ch / 8; cz = 0.0640
    card = plastic("th_card", "#f2f1ea", 0.55, grain=0.0004, bite=0.000006, wear=0, grime=0.1, decals=[dict(png="thermo_scale.png", centre=(0, y + 0.0004, cz), right=(1, 0, 0), up=(0, 0, 1), w=cw, h=ch, depth=0.002, rough=0.5)])
    A.add(c(box((0, 0.0007, cz), (cw, 0.0005, ch), card, 0.0001, 1)), dens=3.0)
    z_of = lambda t: cz - ch / 2 + (2048 - (1900 - t / 40 * 1700)) / 2048 * ch
    bulb = 0.0175
    A.role("fluid", "fluid", color=(0.55, 0.012, 0.012, 1), rough=0.08, emissiveFactor=[0.05, 0.001, 0.001])
    col = fillet([(0, bulb - 0.0052), (0.0021, bulb - 0.0052), (0.0021, bulb + 0.0030), (0.00042, bulb + 0.0060), (0.00042, z_of(25)), (0, z_of(25))], [0, .0019, .0018, .001, .0003, 0], 5)
    A.add(move(lathe(col, None, 14, lo=8), (0, y - 0.0012, 0)), "fluid")
    if hi:
        A.add(move(lathe([(0.00105, z_of(0) - 0.004), (0.00105, z_of(40) + 0.004)], None, 14), (0, y - 0.0012, 0)), "glass")
        st = metal("th_shot", "#9a9da1", 0.32, bite=0, wear=0, tarnish="#5a5c5e"); rng = np.random.default_rng(4)
        for k in range(15):
            a = k * 2.4; rad = 0.0029 * math.sqrt((k % 5 + 0.3) / 5); z = 0.0028 + 0.0019 * (k // 5) + rng.uniform(0, .0005)
            A.add(c(move(lathe([(.00115 * math.sin(q), -.00115 * math.cos(q)) for q in np.linspace(0, math.pi, 7)], st, 9, lo=6), (rad * math.cos(a), rad * math.sin(a), z))), dens=0.5)
        A.add(c(lathe([(0, 0.0095), (R - w - .0003, 0.0095), (R - w - .0003, 0.0108), (0, 0.0108)], flat("th_plug", "#d8d4c8", 0.8), 16)))
    for o in wall_clip(None, 0.086, y, R, 0.026, 0.0085): A.add(o, "silicone")
    if lod == 0:
        A.shift = Vector((0, -y, 0))
        A.mount = dict(type="suction", anchor=Vector((0, 0, 0.086)), normal=[0, 0, 1], rimY=round(0.45 - 0.29, 4))
        A.extra["fluid"] = dict(material="fluid", axis="y", y0=round(z_of(0), 4), y1=round(z_of(40), 4), valueAtY0=0, valueAtY1=40, shown=25, unit="C",
                                note="move the vertices of the fluid primitive with y > y0 so that the top sits at the measured temperature")
        A.spheres((0, y, 0.008), (0, y, 0.104), 0.009, 6)
    return A


# ------------------------------------------------------------------------------------------------ air
def airline_nipple(mat, p, d, r=0.0021):
    prof = [(0, -0.003), (r * 1.5, -0.003), (r * 1.5, 0), (r, 0.0006)] + [q for i in range(3) for q in ((r * 1.16, 0.002 + i * 0.003), (r * 0.94, 0.0046 + i * 0.003))] + [(r * 0.6, 0.0118), (0, 0.0118)]
    return move(lathe(prof, mat, 16), p, along(d))


def air_stone(lod, A=None):
    A = A or Asset("air-stone", "Cylinder air stone", "air", "Bonded mineral grains with a nylon nipple and clear silicone airline", 1024)
    hi = Q.hi(); R = 0.0135; H = 0.034; z0 = -0.004
    st = sinter("as_stone", "#5b7384", "#8297a2", 0.00058, 0.00034, flecks=.55)
    ob = lathe(fillet([(0, z0), (R * 0.95, z0), (R, z0 + H), (0, z0 + H)], [0, .0022, .0030, 0], 4), st, 84 if hi else 40, lo=16)
    if hi:
        # chip the silhouette so that the grains show at the outline
        bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.004], cuts=14, use_grid_fill=True)
        from mathutils import noise
        for v in bm.verts:
            k = noise.noise(v.co * 900) * 0.00022 + noise.noise(v.co * 260) * 0.00018; v.co += v.normal * k
        bm.to_mesh(ob.data); bm.free()
    A.add(ob)
    ny = plastic("as_nylon", "#d8d9d4", 0.35, wear=0.1)
    A.add(airline_nipple(ny, (0, 0, z0 + H), (0, 0, 1)))
    if lod == 0:
        zr = RIM - 0.060; x0 = 0.10       # the stone stands 10 cm in front of the back glass
        p = over_rim((0, -x0, z0 + H + 0.002), (0, 0, 1), zr, 0.03, -0.06, 0.003, slack=0.012)
        p = np.vstack([[0, -x0, z0 + H + 0.0018], p[1:]])
        A.line(move(tube(p, 0.0030, None, 16, lo=14, split=None), (0, x0, 0)), "hose")
        A.port("bubbles", (0, 0, z0 + H + 0.0005), (0, 0, 1), "emit from the whole top and, more weakly, from the side below it", radius=R, height=H, around=True)
        A.port("air-in", (0, 0, z0 + H + 0.0121), (0, 0, 1), radius=0.003)
        A.mount = dict(type="substrate", anchor=Vector((0, 0, 0)), normal=[0, 1, 0], rimY=round(zr, 4), wallZ=-x0, note="the cable node expects the back glass at z = wallZ")
        A.spheres((0, 0, 0.004), (0, 0, 0.022), 0.014, 4)
    return A


def air_bar(lod, A=None):
    A = A or Asset("air-bar", "Air bar", "air", "Porous mineral bar in an ABS channel with suction feet and silicone airline", 2048)
    hi = Q.hi(); L = 0.300; z0 = 0.004
    st = sinter("ab_stone", "#566b77", "#7f929b", 0.00066, 0.00036, flecks=.55); ab = plastic("ab_abs", "#1a1b1d", 0.42)
    # porous insert: a half-round bar with a slightly uneven crown
    n = Q.s(100, 6); xs = np.linspace(-L / 2 + 0.008, L / 2 - 0.008, n)
    o = fillet([(0.0062, 0.0), (0.0062, 0.0058), (0.0032, 0.0092), (-0.0032, 0.0092), (-0.0062, 0.0058), (-0.0062, 0.0)], [0, .003, .004, .004, .003, 0], 4 if hi else 2)
    bar = sweep([(x, 0, z0 + 0.0035) for x in xs], np.column_stack([o[:, 1], o[:, 0]]), st, up=(0, 0, 1))
    if hi:
        from mathutils import noise
        for v in bar.data.vertices:
            v.co += Vector((0, 0.6 if v.co.y > 0 else -0.6, 1)) * (noise.noise(v.co * 700) * 0.00028 + noise.noise(v.co * 120) * 0.0002)
    A.add(split_u(bar))
    ch = fillet([(-0.0085, 0), (0.0085, 0), (0.0085, 0.0078), (0.0066, 0.0078), (0.0062, 0.0030), (-0.0062, 0.0030), (-0.0066, 0.0078), (-0.0085, 0.0078)], [.0015, .0015, .0007, .0005, 0, 0, .0005, .0007], 3 if hi else 1)
    A.add(split_u(sweep([(-L / 2 + 0.004, 0, z0), (0, 0, z0), (L / 2 - 0.004, 0, z0)], np.column_stack([ch[:, 1], ch[:, 0]]), ab, up=(0, 0, 1))))
    for s in (-1, 1): A.add(box((s * (L / 2 - 0.005), 0, z0 + 0.0063), (0.010, 0.0185, 0.0138), ab, 0.0022, 3))
    A.add(airline_nipple(ab, (L / 2 - 0.001, 0, z0 + 0.0065), (1, 0, 0)))
    for x in (-0.11, 0.0, 0.11): A.add(move(suction_cup(rubber("ab_rubber"), 0.024, 0.0060, 0.0045), (x, 0, -0.0035), (-90, 0, 0)))
    if lod == 0:
        zr = RIM - 0.060; x0 = 0.05
        pts = [(L / 2 + 0.002, -x0, z0 + 0.0065), (L / 2 + 0.030, -x0, z0 + 0.009), (L / 2 + 0.050, -x0 + 0.012, z0 + 0.026), (L / 2 + 0.055, -x0 + 0.030, z0 + 0.070), (L / 2 + 0.052, -0.011, 0.16), (L / 2 + 0.060, -0.007, 0.27)]
        tail = over_rim((L / 2 + 0.060, -0.007, 0.30), (0, 0, 1), zr, L / 2 + 0.056, -0.06, 0.003, slack=0.004)
        p = spline(pts + [tuple(q) for q in tail[::6]], 84)
        A.line(move(tube(p, 0.0030, None, 16, lo=14, split=None), (0, x0, 0)), "hose")
        m = 6; step = (L - 0.016) / m
        for i in range(m): A.port("bubbles", ((i + .5) * step - (L - 0.016) / 2, 0, z0 + 0.0125), (0, 0, 1), "one of six stretches of the porous bar", size=[round(step, 4), 0.012], radius=0.006)
        A.port("air-in", (L / 2 + 0.0112, 0, z0 + 0.0065), (1, 0, 0), radius=0.003)
        A.mount = dict(type="substrate", anchor=Vector((0, 0, 0)), normal=[0, 1, 0], rimY=round(zr, 4), wallZ=-x0)
        A.spheres((-L / 2 + 0.01, 0, 0.009), (L / 2 - 0.01, 0, 0.009), 0.013, 14)
    return A


def split_u(ob):
    """Cut long X strips at x = 0 in UV space, which doubles their share of the atlas."""
    me = ob.data; l = me.uv_layers.active
    for p in me.polygons:
        if p.center.x > 0:
            for li in p.loop_indices: l.data[li].uv.x += 0.31
    return ob
