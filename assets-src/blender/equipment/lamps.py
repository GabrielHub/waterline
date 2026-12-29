"""Aquarium lamps. Rim lamps: rim at z = 0, long axis X. All light leaves through the material `emitter`."""
import math
import os
import numpy as np
from mathutils import Vector
from geo import *
from geo import Q
import look
from look import plastic, rubber, metal, flat, coated, plate, PLATES
from pipe import Asset
from heat_air import T, RIM, split_u

XG = .445   # centre line of the short glass panels of a 90 cm tank


def bar(profile, x0, x1, mat):
    """Extrusion along X from a (y, z) outline, cut at x = 0 for texture density. Ends stay open."""
    o = np.asarray(profile, float); xs = [x0, 0, x1]; n = len(o)
    V = [(x, p[0], p[1]) for x in xs for p in o]; F, U = [], []
    pc = np.r_[0, arclen(np.vstack([o, o[:1]]))[1:]]
    for i in range(2):
        for j in range(n):
            k = (j + 1) % n; q = [(i, j), (i + 1, j), (i + 1, k), (i, k)]
            F.append([a * n + b for a, b in q]); U += [(xs[a] + (0 if i == 0 else 0), pc[j if b == j else j + 1] + i * 2.0) for a, b in q]
    ob = mk(V, F, U, mat); return ob


def orient_out(ob, inside):
    """Make face normals point away from a reference axis point (y, z)."""
    c = 0
    for p in ob.data.polygons: c += (p.center.y - inside[0]) * p.normal.y + (p.center.z - inside[1]) * p.normal.z
    if c < 0: ob.data.flip_normals()
    return ob


def fins(w, z0, z1, n, base, r=.0003):
    """Heat-sink outline: a slab from -w/2 to w/2 with n fins on top. (y, z), counter-clockwise."""
    p = w / n; g = p * .46; o = [(-w / 2, z0), (w / 2, z0)]
    for i in range(n - 1, -1, -1):
        a = -w / 2 + i * p; b = a + p
        o += [(b - (0 if i == n - 1 else g / 2), z1), (a + (0 if i == 0 else g / 2), z1)]
        if i: o += [(a + g / 2, base), (a - g / 2, base)]
    return o


def rim_clamp(mat, pad, x, sgn, w=.062, y0=0):
    """Inverted U that sits on the short glass panel at x."""
    t = .0030; g = T / 2 + .0012; h = .0135
    o = [(-g - t, -h), (-g, -h), (-g, .0008), (g, .0008), (g, -h), (g + t, -h), (g + t, .0048), (-g - t, .0048)]
    o = fillet(o, [.0008, .0008, 0, 0, .0008, .0008, .0022, .0022], 3 if Q.hi() else 1, closed=True)
    M = Matrix(((1, 0, 0, x), (0, 0, 1, y0), (0, 1, 0, 0), (0, 0, 0, 1)))
    out = []
    a = prism(o, -w / 2, w / 2, mat, .0008, 2); a.data.transform(M); a.data.flip_normals(); out.append(a)
    if Q.hi():
        for s in (-1, 1): out.append(box((x + s * (g - .0004), y0, -.0055), (.0012, w * .86, .0095), pad, .0004, 1))
    return out


def led_bar_slim(lod, A=None):
    A = A or Asset("led-bar-slim", "Slim LED bar", "light", "Anodised black aluminium extrusion with cooling fins, opal diffuser, brushed steel legs", 2048)
    hi = Q.hi(); L = .800; W = .086; zb = .066
    an = metal("ls_alu", "#1c1d1f", .40, brush=(60, 1, 1), bite=.000010, wear=.25, metallic=.75, decals=[dict(png="led_label.png", centre=(.30, -W / 2, zb + .0052), right=(1, 0, 0), up=(0, 0, 1), w=.072, h=.0090, depth=.004, tint="#b9bcbf", rough=.5)])
    cap = metal("ls_cap", "#17181a", .42, bite=.000012, line=.0004, wear=.2, metallic=.6)
    st = metal("ls_steel", "#c0c2c4", .28, brush=(1, 30, 1), wear=.4); rub = rubber("ls_pad")
    xe = L / 2 - .004; nf = 22 if hi else 6
    A.add(bar(fins(W, zb + .0010, zb + .0150, nf, zb + .0078), -xe, xe, an))
    # lower frame around the diffuser
    for s in (-1, 1):
        o = fillet([(s * W / 2, zb + .0011), (s * W / 2, zb - .0008), (s * (W / 2 - .0100), zb - .0008), (s * (W / 2 - .0115), zb + .0011)], [0, .0012, .0008, 0], 3 if hi else 1)
        A.add(orient_out(bar(o, -xe, xe, an), (s * (W / 2 - .006), zb + .0011)), dens=.9)
    ex, ey = L / 2 - .034, W / 2 - .0110
    V = [(x, y, zb + .0004) for x in (-ex, 0, ex) for y in (-ey, ey)]
    A.add(mk(V, [(0, 1, 3, 2), (2, 3, 5, 4)], None, None), "emitter")
    for s in (-1, 1): A.add(box((s * (ex + .0152), 0, zb + .0000), (.0308, W - .018, .0016), an, .0004, 1))
    for s in (-1, 1):
        # end cap
        o = rr(W + .0020, .0176, .0030, 4); c = prism(o, 0, .0042, cap, .0009, 3)
        A.add(move(c, (s * (L / 2 - .0044), 0, zb + .0068), along((s, 0, 0), (0, 1, 0)) if False else Matrix(((0, 0, s, 0), (1, 0, 0, 0), (0, s, 0, 0), (0, 0, 0, 1)))))
        # folded steel leg with an elongated slot, knurled screws, rim clamp
        zc = .0048
        p = fillet([(s * (L / 2 - .030), 0, zb - .0020), (s * (L / 2 + .012), 0, zb - .0020), (s * XG, 0, zb - .034), (s * XG, 0, zc - .0004)], [0, .010, .012, 0], 7 if hi else 3)
        A.add(sweep(p, rr(.0460, .0018, .0008, 2), st, up=(0, 1, 0)))
        for y in (-.013, .013):
            A.add(move(lathe(fillet([(0, 0), (.0046, 0), (.0046, .0040), (0, .0046)], [0, .0004, .0010, 0], 2), cap, 28, lo=8), (s * (L / 2 - .016), y, zb - .0028), (180, 0, 0)))
            if hi:
                for i in range(14): q = 2 * math.pi * i / 14; A.add(move(box((0, 0, .0020), (.0007, .0009, .0030), cap, .0002, 1), (s * (L / 2 - .016) + .0046 * math.cos(q), y + .0046 * math.sin(q), zb - .0028), (180, 0, math.degrees(q))), dens=.5)
        for q in rim_clamp(cap, rub, s * XG, s): A.add(q)
    # touch control
    pw = plastic("ls_touch", "#0c0d0e", .16, grain=.002, bite=.000002, wear=.1, decals=[dict(png="power.png", centre=(L / 2 - .040, 0, zb + .0168), right=(1, 0, 0), up=(0, 1, 0), w=.010, h=.010, depth=.004, tint="#dfe6ea")])
    A.add(box((L / 2 - .040, 0, zb + .0125), (.0360, .0300, .0080), pw, .0016, 3), dens=1.4)
    A.add(gland(rubber("ls_gland"), (L / 2 - .030, W / 2 - .001, zb + .0065), (0, 1, 0), .0042, .015), dens=.8)
    if lod == 0:
        yb = .225 + .012
        p = spline([(L / 2 - .030, W / 2 + .012, zb + .0065), (L / 2 - .030, W / 2 + .030, zb + .0060), (L / 2 - .028, W / 2 + .090, zb - .006), (L / 2 - .024, yb - .010, zb - .052), (L / 2 - .022, yb + .004, zb - .12), (L / 2 - .024, yb + .006, -.25), (L / 2 - .022, yb + .006, -RIM - .02)], 60)
        A.line(tube(p, .0026, None, 16, lo=14, split=None))
        finish_lamp(A, .0135, 2 * ex, 2 * ey, zb + .0004, L, L / 2 - .045, .900)
    return A


def finish_lamp(A, base, lx, ly, z, length, core, tank):
    A.shift = Vector((0, 0, base))
    A.port("emitter", (0, 0, z), (0, 0, -1), "area light, same size as the emitter face", size=[round(lx, 4), round(ly, 4)])
    A.mount = dict(type="rim-rest", anchor=Vector((0, 0, 0)), normal=[0, 1, 0], rimY=base, glassMax=.012, note="anchor is the tank centre at rim height; the feet sit on the short sides")
    A.extra["stretch"] = dict(axes=["x"], length=[round(2 * XG + T, 3)], core=[round(core, 4)], tankLength=tank,
                              note="for other tank lengths move vertices with |x| > core by half of the difference; there is no geometry with detail between -core and core, so plain X scaling also works")
    A.spheres((-length / 2, 0, z), (length / 2, 0, z), .05, 9)


def have(p): return os.path.exists(os.path.join(PLATES, "materials", p + ".png"))


def led_bar_wood_trim(lod, A=None):
    A = A or Asset("led-bar-wood-trim", "Walnut LED bar", "light", "Oiled American walnut over a black aluminium core, brass ferrules, blackened steel legs", 2048)
    hi = Q.hi(); L = .906; W = .118; H = .036; zb = .074
    wd = plate("lw_walnut", "walnut", .50, along=0, rough=(.36, .55), bite=.00012, bevel=.0010, offset=(.03, 0, 0))
    al = metal("lw_alu", "#18191b", .42, brush=(60, 1, 1), bite=.000010, wear=.2, metallic=.7); br = metal("lw_brass", "#c39a55", .27, bite=.000006, wear=.5, tarnish="#7b5a2c")
    sb = coated("lw_steel", "#151517", .42, chips=.35); rub = rubber("lw_pad")
    xe = L / 2; t = .0085
    # walnut body: a U-shaped section, solid end blocks
    o = fillet([(-W / 2, zb), (-W / 2 + t, zb), (-W / 2 + t, zb + H - .012), (-.0300, zb + H - .012), (-.0300, zb + H), (-W / 2, zb + H)], [.0030, .0010, 0, 0, .0012, .0095], 6 if hi else 2, closed=True)
    m = o * np.array([-1, 1]); xi = xe - .016
    A.add(bar(o, -xi, xi, wd)); A.add(orient_out(bar(m[::-1], -xi, xi, wd), (W / 2 - .012, zb + H - .008)))
    eo = fillet([(-W / 2, zb), (W / 2, zb), (W / 2, zb + H), (-W / 2, zb + H)], [.0030, .0030, .0095, .0095], 6 if hi else 2, closed=True)
    for s in (-1, 1):
        k = prism(eo, 0, .0162, wd, .0032, 4); k.data.transform(Matrix(((0, 0, s, s * (xi - .0002)), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
        if s < 0: k.data.flip_normals()
        A.add(k, dens=1.1)
    # heat sink let into the top
    f = np.array(fins(.0592, zb + H - .0110, zb + H - .0012, 15 if hi else 5, zb + H - .0072)); A.add(bar(f, -xi + .0004, xi - .0004, al), dens=.9)
    # underside tray
    ey = W / 2 - t - .008
    for s in (-1, 1):
        q = [(s * (W / 2 - t), zb + .0030), (s * (ey + .0002), zb + .0030), (s * (ey - .0010), zb + .0070)]
        A.add(orient_out(bar_open(q, -xi, xi, al), (s * (W / 2 - t), zb + .02)), dens=.8)
    ex = xi - .010
    A.add(mk([(x, y, zb + .0060) for x in (-ex, 0, ex) for y in (-ey, ey)], [(0, 1, 3, 2), (2, 3, 5, 4)], None, None), "emitter")
    for s in (-1, 1): A.add(box((s * (ex + .0050), 0, zb + .0050), (.0100, 2 * ey, .0040), al, .0006, 1), dens=.8)
    for s in (-1, 1):
        for y in (-.036, .036):
            A.add(tube([(s * XG, y, .0040), (s * XG, y, zb + .001)], .0032, sb, 24, lo=8))
            for z, d in ((zb + .0004, -1), (.0046, 1)):
                A.add(move(lathe(fillet([(0, 0), (.0068, 0), (.0068, .0030), (.0046, .0050), (.0046, .0080), (.0030, .0084)], [0, .0004, .0008, .0010, .0006, 0], 3), br, 36, lo=10), (s * XG, y, z), None if d > 0 else (180, 0, 0)), dens=1.2)
        for q in rim_clamp(sb, rub, s * XG, s, w=.098): A.add(q)
        # brass inlay on the end grain
        if hi: A.add(move(lathe(fillet([(0, 0), (.0040, 0), (.0040, .0006), (0, .0008)], [0, 0, .0003, 0], 2), br, 32), (s * (xe + .0000), 0, zb + H * .5), along((s, 0, 0))), dens=1.4)
    A.add(gland(rubber("lw_gland"), (L / 2 - .050, W / 2 - .001, zb + .0170), (0, 1, 0), .0042, .015), dens=.8)
    A.add(move(lathe(fillet([(0, 0), (.0068, 0), (.0066, .0050), (0, .0056)], [0, 0, .0010, 0], 4), br, 48, lo=12), (L / 2 - .050, -W / 2 + .0004, zb + H * .5), along((0, -1, 0))), dens=1.4)
    if lod == 0:
        yb = .225 + .012; x = L / 2 - .050
        p = spline([(x, W / 2 + .012, zb + .0170), (x, W / 2 + .030, zb + .0160), (x + .002, W / 2 + .085, zb + .002), (x + .005, yb - .010, zb - .052), (x + .006, yb + .004, zb - .13), (x + .004, yb + .006, -.25), (x + .006, yb + .006, -RIM - .02)], 60)
        A.line(tube(p, .0026, None, 16, lo=14, split=None))
        finish_lamp(A, .0135, 2 * ex, 2 * ey, zb + .0060, L, xi - .012 - .010, .900)
        A.extra["stretch"]["core"] = [round(L / 2 - .062, 4)]
    return A


def bar_open(o, x0, x1, mat):
    """Open strip extruded along X, cut at x = 0."""
    o = np.asarray(o, float); n = len(o); xs = [x0, 0, x1]; L = arclen(o); V = [(x, *p) for x in xs for p in o]; F, U = [], []
    for i in range(2):
        for j in range(n - 1):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]; F.append([a * n + b for a, b in q]); U += [(xs[a], L[b] + i * 2.0) for a, b in q]
    return mk(V, F, U, mat)


def cloth_cord(name):
    """Black braided textile cord, following the raw UVs of the tube."""
    g = look.G(name) if name not in look.LOOKS else None
    if g is None: return look.LOOKS[name]["g"].m
    n = g.t.nodes.new("ShaderNodeUVMap"); n.uv_map = "raw"; uv = g.xyz(n.outputs[0])
    a = g.op("SINE", g.add(g.mul(uv[0], 2 * math.pi / .0024), g.mul(uv[1], 2 * math.pi / .0030))); b = g.op("SINE", g.sub(g.mul(uv[0], 2 * math.pi / .0024), g.mul(uv[1], 2 * math.pi / .0030)))
    h = g.ramp(g.mx(a, b), -.2, 1.0)
    return g.done(g.mix(h, look.srgb("#070707"), look.srgb("#26241f")), .82, 0.0, h, .00025, 0)


def pendant_brass(lod, A=None):
    A = A or Asset("pendant-brass", "Brass dome pendant", "light", "Spun brass shade with a brown patina, cream enamel inside, textile cord", 2048)
    hi = Q.hi(); R = .1500; H = .128
    if have("aged-brass"): br = plate("pb_brass", "aged-brass", .34, along=2, rough=(.24, .46), metallic=1.0, bite=.00004, bevel=.0006, gain=1.9, sat=.80)
    else: br = metal("pb_brass", "#b98d4a", .30, line=.0004, bite=.000010, wear=.6, tarnish="#5f431f")
    tb = metal("pb_turned", "#b89a66", .27, line=.00025, brush=(1, 1, .4), bite=.000008, wear=.4, tarnish="#5b4a33")
    en = coated("pb_enamel", "#efe8d8", .22, grain=.004, bite=.00002, chips=0)
    # dome: elliptical shoulder that runs into a nearly vertical skirt, rolled lip
    t = np.linspace(0, 1, 26 if hi else 9); prof = [(R, .0030), (R - .0004, .0200)]
    a = np.linspace(0, math.pi / 2, 19 if hi else 6)[1:]
    prof += [(.0290 + (R - .0010 - .0290) * math.cos(q) ** .92, .0200 + (H - .0200) * math.sin(q) ** 1.02) for q in a[:-1]] + [(.0290, H)]
    A.add(lathe(prof, br, 120, lo=24), dens=1.35)
    inn = [(max(.0270, r - .0016), z - (.0014 if z > .05 else 0)) for r, z in prof][::-1]
    A.add(lathe(inn if not hi else inn[:3] + inn[3:-3:2] + inn[-3:], en, 96, lo=18), dens=.4)
    lip = [(R - .0004 + .0026 * math.cos(q), .0026 + .0026 * math.sin(q)) for q in np.linspace(-math.pi * 1.35, math.pi * .55, 9 if hi else 4)]
    A.add(lathe(lip, tb, 120, lo=24), dens=.8)
    if hi: A.add(lathe(fillet([(R - .0008, .0200), (R + .0008, .0208), (R + .0008, .0222), (R - .0010, .0230)], [0, .0005, .0005, 0], 1), tb, 120, lo=26))
    # turned neck, vented gallery and cord grip
    nk = [(.0285, H - .001), (.0330, H - .001), (.0330, H + .0040), (.0300, H + .0060), (.0270, H + .0100), (.0270, H + .0360), (.0300, H + .0390), (.0300, H + .0420), (.0240, H + .0480), (.0120, H + .0560), (.0090, H + .0600), (.0090, H + .0680), (.0062, H + .0700), (.0040, H + .0700)]
    A.add(lathe(fillet(nk, [0, .0008, .0010, .0020, .003, .003, .001, .001, .004, .006, .002, .001, .0008, 0], 3 if hi else 1), tb, 72, lo=12))
    if hi:
        dk = flat("pb_dark", "#120d07", .8)
        for i in range(12): q = 2 * math.pi * i / 12; A.add(move(tube([(0, 0, H + .0165), (0, 0, H + .0295)], .0021, dk, 10, "round", "round"), (.0258 * math.cos(q), .0258 * math.sin(q), 0)), dens=.6); 
        for i in range(3): q = 2 * math.pi * i / 3 + .4; A.add(hexhead(tb, (.0300 * math.cos(q), .0300 * math.sin(q), H + .0405), (math.cos(q), math.sin(q), 0), .0024, .0026), dens=1.2)
    # reflector lamp
    ce = plastic("pb_bulb", "#e9e7e1", .30, grain=.002, bite=.000006, wear=0, grime=.1); zl = .0360; rl = .0475
    A.add(lathe(fillet([(rl - .0020, zl - .0012), (rl, zl - .0010), (rl, zl + .0060), (.0300, zl + .0480), (.0190, zl + .0580), (.0190, H)], [0, .0008, .004, .010, .003, 0], 4), ce, 64, lo=16))
    lens = [(0, zl - .0046)] + [(rl * .955 * math.sin(q), zl - .0046 + .0040 * (1 - math.cos(q))) for q in np.linspace(.15, math.pi / 2, 8 if hi else 3)]
    A.add(lathe(lens, None, 64, lo=16), "emitter")
    pendant_cord(A, lod, H + .0690, zl - .0046, rl * .955, R, .06, "cloth")
    return A


def pendant_cord(A, lod, z0, ze, re, R, h, kind):
    if kind == "cloth" and Q.hi():
        A.add(keep_raw(tube([(0, 0, z0 - .002), (0, 0, z0 + .060)], .0032, cloth_cord("cord_cloth"), 16, cap0=None, cap1=None, split=None)), dens=1.4)
    elif kind == "cloth": A.add(tube([(0, 0, z0 - .002), (0, 0, z0 + .060)], .0032, cloth_cord("cord_cloth") if False else flat("cord_far", "#15130f", .85), 8, cap0=None, cap1=None, split=None))
    if lod: return
    top = z0 + 1.0
    A.role("cord-cloth", "cord", color=(.0085, .0078, .0065, 1), rough=.85)
    A.line(tube([(0, 0, z0 + .0595), (0, 0, z0 + .30), (0, 0, z0 + .65), (0, 0, top)], .0032, None, 18, lo=16, cap0=None, cap1=None, split=None), "cord-cloth")
    A.port("emitter", (0, 0, ze), (0, 0, -1), "spot or area light with this radius; the shade cuts it off at the rim", radius=re, shadeRadius=R)
    A.port("cord", (0, 0, z0 + .060), (0, 0, 1), "scale the cable node in Y about this point to reach the ceiling", radius=.0032)
    A.mount = dict(type="suspended", anchor=Vector((0, 0, 0)), normal=[0, 1, 0], aboveRim=.28, note="hang so that the base is about 28 cm above the rim")
    A.spheres((0, 0, .06), (0, 0, .06), R, 1); A.spheres((0, 0, z0 - .02), (0, 0, z0 + .30), .03, 4)


def pendant_black(lod, A=None):
    A = A or Asset("pendant-black", "Black spot pendant", "light", "Matt black aluminium heat sink with a faceted reflector, three steel wires", 2048)
    hi = Q.hi(); R = .0920
    bk = coated("pk_black", "#141416", .48, grain=.0005, bite=.00004); al = metal("pk_refl", "#d8dadc", .13, bite=0, wear=.1, tarnish=None); st = metal("pk_steel", "#b9bbbd", .28, bite=0)
    # lower ring and chamfered reflector mouth
    body = fillet([(R - .0110, .0), (R - .0010, .0), (R, .0010), (R, .0200), (R - .0060, .0240), (.0400, .0240)], [0, .0006, .0006, .0015, .002, 0], 3)
    A.add(lathe(body, bk, 120, lo=28))
    A.add(lathe(fillet([(.0560, .0200), (R - .0130, .0030), (R - .0110, .0)], [0, .002, 0], 3), bk, 96, lo=24))
    # faceted reflector: hammered dimples as geometry
    nr, na = (9, 60) if hi else (2, 20); V, F = [], []
    for i in range(nr + 1):
        s = i / nr; r = .0320 + .0240 * s; z = .0400 - .0200 * s ** .8
        for j in range(na):
            q = 2 * math.pi * (j + .5 * (i % 2)) / na; V.append((r * math.cos(q), r * math.sin(q), z))
    for i in range(nr):
        for j in range(na):
            a, b = i * na + j, i * na + (j + 1) % na; c, d = (i + 1) * na + j, (i + 1) * na + (j + 1) % na
            F += [(a, b, c), (b, d, c)] if i % 2 == 0 else [(a, d, c), (a, b, d)]
    rf = mk(V, F, None, al, smooth=False); A.add(rf)
    A.add(lathe([(0, .0385), (.0200, .0386), (.0325, .0395)], None, 48, lo=14), "emitter")
    # radial heat sink around a solid core
    A.add(lathe(fillet([(.0585, .0236), (.0585, .0405), (.0400, .0470), (.0400, .0600), (.0340, .0660), (0, .0670)], [0, .002, .002, .002, .002, 0], 3), bk, 64, lo=16))
    n = 48 if hi else 16
    prof = fillet([(.0570, .0236), (R - .0080, .0236), (R - .0080, .0480), (R - .0240, .0640), (.0390, .0640), (.0390, .0450), (.0570, .0390)], [0, 0, .006, .010, 0, 0, 0], 4 if hi else 1)
    for i in range(n):
        q = 360 * i / n; w = .0017 if hi else .004
        f = prism(prof, -w / 2, w / 2, bk, .0005 if hi else 0, 1); f.data.transform(Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))); A.add(move(f, (0, 0, 0), (0, 0, q)), dens=.45)
    # hub, wires, collector
    zt = .190
    for i in range(3):
        q = 2 * math.pi * i / 3 + math.pi / 6; p = Vector((.0300 * math.cos(q), .0300 * math.sin(q), .0650))
        A.add(move(lathe(fillet([(0, 0), (.0040, 0), (.0040, .0060), (.0020, .0085), (0, .0085)], [0, .0004, .001, .001, 0], 2), st, 24, lo=8), p))
        A.add(tube([p + Vector((0, 0, .008)), (.0040 * math.cos(q), .0040 * math.sin(q), zt)], .00055, st, 6, lo=4, split=.12))
    A.add(lathe(fillet([(0, zt - .004), (.0075, zt - .004), (.0075, zt + .0180), (.0050, zt + .0230), (0, zt + .0230)], [0, .001, .001, .001, 0], 3), bk, 40, lo=12))
    if hi: A.add(tube(spline([(0, 0, .0660), (.004, .002, .085), (.0085, .004, .120), (.0060, .003, .160), (.0015, 0, zt)], 24), .0024, rubber("pk_cable"), 10))
    pendant_cord(A, lod, zt + .0230, .0386, .0325, R, .05, "cloth")
    return A
