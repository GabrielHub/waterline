"""Procedural surface looks. Each look is a node graph evaluated in object space (metres) and is later
baked to baseColor / ORM / normal. LOOKS[name] keeps the sockets that the baker reads."""
import math
import os
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
PLATES = os.path.normpath(os.path.join(HERE, "..", "..", "plates"))
LOOKS = {}


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


class G:
    """Tiny shader graph DSL. Methods return output sockets; numbers and tuples are accepted as inputs."""

    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.t = s.m.node_tree; s.t.nodes.clear(); s.name = name
        g = s.t.nodes.new("ShaderNodeNewGeometry"); s.P, s.N, s.TN = g.outputs["Position"], g.outputs["Normal"], g.outputs["True Normal"]
        s.decals = []

    def put(s, sock, v):
        if v is None: return
        if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, sock)
        elif isinstance(v, (int, float)) and sock.type in ("VECTOR", "RGBA"):
            sock.default_value = (v,) * 3 if sock.type == "VECTOR" else (v, v, v, 1)
        else: sock.default_value = v if not (sock.type == "RGBA" and len(v) == 3) else (*v, 1)

    def node(s, typ, props=None, out=0, **ins):
        n = s.t.nodes.new("ShaderNode" + typ)
        for k, v in (props or {}).items(): setattr(n, k, v)
        for k, v in ins.items():
            s.put(n.inputs[int(k[1:])] if k[0] == "i" and k[1:].isdigit() else n.inputs[k.replace("_", " ")], v)
        return n.outputs[out]

    # maths
    def op(s, o, a, b=None, c=None): return s.node("Math", {"operation": o}, i0=a, i1=b, i2=c)
    def add(s, a, b): return s.op("ADD", a, b)
    def sub(s, a, b): return s.op("SUBTRACT", a, b)
    def mul(s, a, b): return s.op("MULTIPLY", a, b)
    def inv(s, a): return s.op("SUBTRACT", 1.0, a)
    def mx(s, a, b): return s.op("MAXIMUM", a, b)
    def mn(s, a, b): return s.op("MINIMUM", a, b)

    def ramp(s, v, a, b, lo=0.0, hi=1.0, smooth=True):
        return s.node("MapRange", {"interpolation_type": "SMOOTHSTEP" if smooth else "LINEAR", "clamp": True},
                      Value=v, From_Min=a, From_Max=b, To_Min=lo, To_Max=hi)

    def mix(s, f, a, b, mode="MIX"):
        n = s.t.nodes.new("ShaderNodeMix"); n.data_type = "RGBA"; n.blend_type = mode; n.clamp_factor = True
        s.put(n.inputs[0], f); s.put(n.inputs[6], a); s.put(n.inputs[7], b)
        return n.outputs[2]

    def mixf(s, f, a, b):
        n = s.t.nodes.new("ShaderNodeMix"); n.data_type = "FLOAT"; n.clamp_factor = True
        s.put(n.inputs[0], f); s.put(n.inputs[2], a); s.put(n.inputs[3], b)
        return n.outputs[0]

    def vscale(s, v, k): return s.node("VectorMath", {"operation": "MULTIPLY"}, i0=v, i1=k)
    def vadd(s, a, b): return s.node("VectorMath", {"operation": "ADD"}, i0=a, i1=b)
    def dot(s, a, b): return s.node("VectorMath", {"operation": "DOT_PRODUCT"}, out="Value", i0=a, i1=b)
    def xyz(s, v):
        n = s.t.nodes.new("ShaderNodeSeparateXYZ"); s.put(n.inputs[0], v); return n.outputs
    def vec(s, x, y, z): return s.node("CombineXYZ", X=x, Y=y, Z=z)

    # textures; size is the feature size in metres
    def noise(s, size, detail=3, rough=0.55, v=None, stretch=None, dist=0.0, out=0):
        v = v or s.P
        k = 1 / size
        v = s.vscale(v, (k, k, k) if stretch is None else tuple(k / a for a in stretch))
        return s.node("TexNoise", out=out, Vector=v, Scale=1.0, Detail=detail, Roughness=rough, Distortion=dist)

    def voro(s, size, feature="F1", v=None, rand=1.0, out=0, warp=0.0):
        v = v or s.P
        if warp: v = s.vadd(v, s.vscale(s.vadd(s.noise(size * 2.2, 2, out=1), (-.5, -.5, -.5)), (warp,) * 3))
        return s.node("TexVoronoi", {"feature": feature}, out=out, Vector=v, Scale=1 / size, Randomness=rand)

    def ao(s, dist, normal=None, samples=16):
        return s.node("AmbientOcclusion", {"samples": samples}, out="AO", Distance=dist, Normal=normal)

    def image(s, path, v, ext="REPEAT", color=True, interp="Cubic"):
        im = bpy.data.images.load(path, check_existing=True)
        im.colorspace_settings.name = "sRGB" if color else "Non-Color"
        n = s.t.nodes.new("ShaderNodeTexImage"); n.image = im; n.extension = ext; n.interpolation = interp
        s.put(n.inputs[0], v)
        return n.outputs["Color"], n.outputs["Alpha"]

    def lum(s, c): return s.node("RGBToBW", Color=c)

    # ageing masks
    def edge(s, r=0.0012):
        """1 on convex or concave edges, from the difference between the bevelled and the true normal."""
        b = s.node("Bevel", {"samples": 8}, Radius=r)
        return s.ramp(s.dot(b, s.N), 0.995, 0.80)

    def crevice(s, d=0.006): return s.ramp(s.ao(d), 0.85, 0.35)

    def scratches(s, size=0.004, amount=0.5):
        """Sparse, thin, randomly oriented lines."""
        out = None
        for a, k in ((0.5, 1.0), (1.9, 1.35)):
            v = s.node("VectorRotate", {"rotation_type": "AXIS_ANGLE"}, Vector=s.P, Axis=(0.3, 0.5, 0.81), Angle=a)
            n = s.noise(size * k, 2, 0.6, v=v, stretch=(1, 24, 1))
            line = s.ramp(s.op("ABSOLUTE", s.sub(n, 0.5)), 0.012, 0.0)
            gate = s.ramp(s.noise(size * 6 * k, 1), 0.5, 0.7)
            line = s.mul(line, gate); out = line if out is None else s.mx(out, line)
        return s.mul(out, amount)

    def decal(s, png, centre, right, up, w, h, tint=None, rough=0.42, depth=0.01, emboss=0.0):
        """Project an RGBA image along right x up. Alpha is the ink."""
        s.decals.append((png, centre, right, up, w, h, tint, rough, depth, emboss)); return s

    def decal_cyl(s, png, centre, axis_z, w_deg, h, a0=-90, tint=None, rough=0.42, rmin=0.0):
        """Wrap an RGBA image around a vertical axis; a0 is the angle (deg) of the image centre, 0 is +X."""
        s.decals.append((png, centre, w_deg, h, a0, tint, rough, rmin)); return s

    def _apply_decals(s, col, rough, metal, h):
        for d in s.decals:
            if len(d) == 10:
                png, c, r, u, w, ht, tint, dr, depth, emb = d
                p = s.vadd(s.P, tuple(-x for x in c))
                n = (r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0])
                uu = s.add(s.mul(s.dot(p, tuple(r)), 1 / w), 0.5); vv = s.add(s.mul(s.dot(p, tuple(u)), 1 / ht), 0.5)
                gate = s.mul(s.ramp(s.dot(s.TN, n), 0.35, 0.5), s.op("LESS_THAN", s.op("ABSOLUTE", s.dot(p, n)), depth))
            else:
                png, c, wd, ht, a0, tint, dr, rmin = d; emb = 0
                p = s.xyz(s.vadd(s.P, tuple(-x for x in c)))
                a = math.radians(a0)
                # rotate so that the image centre sits at angle zero
                x = s.add(s.mul(p[0], math.cos(a)), s.mul(p[1], math.sin(a))); y = s.sub(s.mul(p[1], math.cos(a)), s.mul(p[0], math.sin(a)))
                ang = s.op("ARCTAN2", y, x)
                uu = s.add(s.mul(ang, 1 / math.radians(wd)), 0.5); vv = s.add(s.mul(p[2], 1 / ht), 0.5)
                rad = s.op("SQRT", s.add(s.mul(x, x), s.mul(y, y)))
                gate = s.op("GREATER_THAN", rad, rmin)
            c4, al = s.image(os.path.join(HERE, "decals", png), s.vec(uu, vv, 0.0), "CLIP")
            f = s.mul(al, gate)
            col = s.mix(f, col, srgb(tint) if tint else c4)
            rough = s.mixf(f, rough, dr); metal = s.mixf(f, metal, 0.0)
            if emb and h is not None: h = s.add(h, s.mul(f, emb))
        return col, rough, metal, h

    def done(s, color, rough, metal=0.0, height=None, depth=0.0002, bevel=0.0005, spec=0.5):
        """height is 0..1 and depth is what 1 means in metres; bevel rounds hard edges in the normal bake."""
        color, rough, metal, height = s._apply_decals(color, rough, metal, height)
        n = s.node("Bevel", {"samples": 12}, Radius=bevel) if bevel else None
        if height is not None: n = s.node("Bump", Strength=1.0, Distance=depth, Height=height, Normal=n)
        t = s.t
        hub = {}
        for k, v in (("color", color), ("rough", rough), ("metal", metal)):
            if not isinstance(v, bpy.types.NodeSocket):
                if k == "color": c = t.nodes.new("ShaderNodeRGB"); c.outputs[0].default_value = v if len(v) == 4 else (*v, 1); v = c.outputs[0]
                else: c = t.nodes.new("ShaderNodeValue"); c.outputs[0].default_value = v; v = c.outputs[0]
            hub[k] = v
        b = t.nodes.new("ShaderNodeBsdfPrincipled"); o = t.nodes.new("ShaderNodeOutputMaterial")
        t.links.new(hub["color"], b.inputs["Base Color"]); t.links.new(hub["rough"], b.inputs["Roughness"]); t.links.new(hub["metal"], b.inputs["Metallic"])
        if n is not None: t.links.new(n, b.inputs["Normal"])
        t.links.new(b.outputs[0], o.inputs[0])
        LOOKS[s.name] = dict(g=s, bsdf=b, out=o, **hub)
        return s.m


# ------------------------------------------------------------------ looks
def plastic(name, color, rough=0.42, grain=0.00045, bite=0.00003, wear=0.35, grime=0.35, bevel=0.0005, film="#6b6a4c", decals=()):
    """Injection-moulded plastic: spark-eroded grain, polished edges, faint dust and biofilm in the corners."""
    g = G(name); c = srgb(color)
    big = g.noise(0.03, 4); fine = g.noise(grain, 2, 0.6); smear = g.noise(0.012, 4, 0.65, stretch=(1, 1, 3))
    col = g.mix(g.ramp(big, 0.35, 0.7, 0, 0.35), c, tuple(min(1, x * 1.35 + 0.004) for x in c[:3]) + (1,))
    e = g.edge(0.0011); cr = g.crevice(0.007)
    col = g.mix(g.mul(g.mul(cr, g.ramp(smear, 0.3, 0.65)), grime), col, srgb(film))
    sc = g.scratches(0.005, wear)
    col = g.mix(g.mul(sc, 0.25), col, tuple(min(1, x * 1.8 + 0.03) for x in c[:3]) + (1,))
    r = g.add(rough, g.mul(g.sub(smear, 0.5), 0.16))
    r = g.sub(r, g.mul(e, 0.10 * (wear > 0))); r = g.add(r, g.mul(cr, 0.12)); r = g.sub(r, g.mul(sc, 0.08))
    h = g.sub(g.mul(fine, 1.0), g.mul(sc, 0.6))
    for d in decals: g.decal(**d) if "right" in d else g.decal_cyl(**d)
    return g.done(col, r, 0.0, h, bite * 2, bevel)


def rubber(name, color="#141414", rough=0.62, grime=0.25):
    g = G(name); c = srgb(color)
    n = g.noise(0.0009, 3, 0.65); b = g.noise(0.012, 4)
    col = g.mix(g.ramp(b, 0.4, 0.75, 0, 0.4), c, tuple(x * 1.7 + 0.006 for x in c[:3]) + (1,))
    col = g.mix(g.mul(g.crevice(0.004), grime), col, srgb("#7a7763"))
    return g.done(col, g.add(rough, g.mul(g.sub(b, 0.5), 0.2)), 0.0, n, 0.00005, 0.0004)


def metal(name, color, rough=0.3, brush=(1, 1, 1), bite=0.000012, line=0.0002, wear=0.4, metallic=1.0, tarnish=None, bevel=0.0004, decals=()):
    """Machined or brushed metal. brush gives the stretch per axis: (40, 1, 1) brushes along X."""
    g = G(name); c = srgb(color)
    ln = g.noise(line, 3, 0.7, stretch=brush); big = g.noise(0.02, 4, 0.6); sc = g.scratches(0.006, wear)
    col = g.mix(g.ramp(ln, 0.3, 0.7), tuple(x * 0.86 for x in c[:3]) + (1,), c)
    if tarnish: col = g.mix(g.mul(g.ramp(g.add(g.mul(big, 0.7), g.mul(g.crevice(0.008), 0.5)), 0.42, 0.8), 0.75), col, srgb(tarnish))
    r = g.add(g.add(rough, g.mul(g.sub(big, 0.5), 0.14)), g.mul(g.sub(ln, 0.5), 0.12))
    r = g.sub(r, g.mul(g.edge(0.0008), 0.06))
    for d in decals: g.decal(**d) if "right" in d else g.decal_cyl(**d)
    return g.done(col, g.op("MAXIMUM", r, 0.06), metallic, g.sub(ln, g.mul(sc, 0.7)), bite * 2, bevel)


def coated(name, color, rough=0.45, grain=0.0006, bite=0.00003, chip="#8d8f92", chips=0.0, bevel=0.0005, decals=()):
    """Powder-coated or painted metal with optional chipped edges."""
    g = G(name); c = srgb(color)
    fine = g.noise(grain, 3, 0.6); big = g.noise(0.03, 4); e = g.edge(0.0016)
    sm = g.noise(0.015, 5, 0.7)
    col = g.mix(g.ramp(big, 0.35, 0.75, 0, 0.3), c, tuple(min(1, x * 1.3 + 0.004) for x in c[:3]) + (1,))
    r = g.add(rough, g.mul(g.sub(sm, 0.5), 0.18)); m = 0.0
    if chips:
        k = g.mul(g.mul(e, g.ramp(g.noise(0.006, 4, 0.7), 0.60, 0.66)), chips)
        col = g.mix(k, col, srgb(chip)); r = g.mixf(k, r, 0.35); m = k
    for d in decals: g.decal(**d) if "right" in d else g.decal_cyl(**d)
    return g.done(col, r, m, fine, bite * 2, bevel)


def foam(name, color, pore=0.0022, deep=0.10, film=0.35, bite=0.0011):
    """Reticulated filter foam: curved struts of uneven thickness, torn open here and there, over dark layered pores."""
    g = G(name); c = srgb(color); shade = lambda k, o=0.0: tuple(min(1, x * k + o) for x in c[:3]) + (1,)

    def layer(offset, size, torn):
        v = g.vadd(g.P, g.vscale(g.TN, (-offset,) * 3))
        for f, k in ((1.7, 0.60), (0.6, 0.16)): v = g.vadd(v, g.vscale(g.vadd(g.noise(size * f, 2, v=v, out=1), (-.5, -.5, -.5)), (size * k,) * 3))
        # F2 - F1 swells where the pores stand further apart and thins between close ones, like stretched membranes do
        d = g.sub(*(g.node("TexVoronoi", {"feature": q}, Vector=v, Scale=1 / size, Randomness=0.95) for q in ("F2", "F1")))
        n = g.xyz(g.noise(size * 1.25, 2, v=v, out=1)); w = g.ramp(n[0], 0.32, 0.68, 0.05, 0.17)
        s = g.ramp(d, g.mul(w, 1.5), g.mul(w, 0.35)); return g.mul(s, g.ramp(n[1], torn, torn + 0.07)), n[2]
    (top, tone), (mid, _), (low, _) = layer(0.0, pore, 0.36), layer(pore * 0.8, pore * 0.95, 0.30), layer(pore * 1.7, pore * 0.9, 0.0)
    big = g.noise(0.035, 4, 0.6)
    col = g.mix(g.mul(low, 0.22), shade(deep), c); col = g.mix(g.mul(mid, 0.50), col, c)
    col = g.mix(top, col, g.mix(g.ramp(tone, 0.32, 0.68), shade(0.82), shade(1.45, 0.006)))
    # brown biofilm gathers in soft patches
    f = g.mul(g.ramp(g.add(big, g.mul(g.sub(g.noise(0.009, 3), 0.5), 0.4)), 0.45, 0.8), film)
    col = g.mix(f, col, g.mix(top, srgb("#15130c"), srgb("#4b4630")))
    h = g.mx(top, g.mul(mid, 0.55))
    return g.done(col, g.mixf(top, 0.95, 0.72), 0.0, h, bite, 0)


def sinter(name, color, light, size=0.0007, bite=0.0004, film=0.3, flecks=1.0):
    """Bonded mineral grains, for air stones and ceramic media."""
    g = G(name); c, l = srgb(color), srgb(light)
    w = g.vadd(g.P, g.vscale(g.vadd(g.noise(size * 2, 2, out=1), (-.5, -.5, -.5)), (size * 0.6,) * 3))
    d = g.node("TexVoronoi", {"feature": "F1"}, Vector=w, Scale=1 / size, Randomness=1.0)
    r1 = g.xyz(g.node("TexVoronoi", {"feature": "F1"}, out="Color", Vector=w, Scale=1 / size, Randomness=1.0))
    e = g.node("TexVoronoi", {"feature": "DISTANCE_TO_EDGE"}, Vector=w, Scale=1 / size, Randomness=1.0)
    pore = g.ramp(g.noise(size * 2.6, 3, 0.6), 0.40, 0.30)
    col = g.mix(r1[0], c, l); col = g.mix(g.ramp(r1[1], 0.82, 0.9, 0, flecks), col, srgb("#d9d6cc")); col = g.mix(g.ramp(r1[2], 0.88, 0.94, 0, flecks), col, srgb("#22262b"))
    col = g.mix(g.ramp(e, 0.09, 0.0, 0, 0.25 + 0.5 * flecks), col, tuple(x * 0.25 for x in c[:3]) + (1,)); col = g.mix(g.mul(pore, 0.25 + 0.75 * flecks), col, tuple(x * 0.12 for x in c[:3]) + (1,))
    col = g.mix(g.mul(g.ramp(g.noise(0.012, 4), 0.45, 0.75), film), col, srgb("#5a5b3a"), "MULTIPLY")
    h = g.sub(g.mul(g.ramp(d, 0.6, 0.0), 0.7), g.mul(pore, 0.7))
    return g.done(col, 0.86, 0.0, h, bite, 0.0008)


def flat(name, color, rough=0.5, metallic=0.0, bevel=0.0003):
    """Simple small internal parts."""
    g = G(name); n = g.noise(0.003, 4)
    c = srgb(color)
    col = g.mix(g.ramp(n, 0.3, 0.7), tuple(x * 0.85 for x in c[:3]) + (1,), c)
    return g.done(col, g.add(rough, g.mul(g.sub(n, 0.5), 0.12)), metallic, n, 0.00002, bevel)


def plate(name, png, metres, along=0, rough=(0.45, 0.62), metallic=0.0, bite=0.00015, tint=None, gain=1.0, sat=1.0, coat_edges=None, bevel=0.0008, offset=(0, 0), contrast=1.0, decals=()):
    """Photographic plate, box-projected in object space. along = axis index that follows the plate's vertical (grain)."""
    g = G(name); p = g.xyz(g.vadd(g.P, (*offset, offset[0]) if len(offset) == 2 else offset)); k = 1 / metres
    others = [i for i in range(3) if i != along]
    path = os.path.join(PLATES, "materials", png + ".png")
    ax = [g.op("ABSOLUTE", x) for x in g.xyz(g.TN)]
    cols = []
    for i in range(3):
        if i == along:   # end grain: compress strongly so that it reads as rings, not as stripes
            u, v = g.mul(p[others[1]], k), g.mul(p[others[0]], k * 0.3)
        else:
            u, v = g.mul(p[[o for o in others if o != i][0]], k), g.mul(p[along], k)
        cols.append(g.image(path, g.vec(u, v, 0.0))[0])
    f0 = g.op("GREATER_THAN", ax[0], g.mx(ax[1], ax[2])); f1 = g.op("GREATER_THAN", ax[1], ax[2])
    col = g.mix(f0, g.mix(f1, cols[2], cols[1]), cols[0])
    lu = g.lum(col)
    if contrast != 1.0 or gain != 1.0:
        col = g.node("BrightContrast", Color=g.mix(1.0, col, (gain, gain, gain, 1), "MULTIPLY"), Contrast=contrast - 1.0)
    if sat != 1.0: col = g.node("HueSaturation", Color=col, Saturation=sat)
    if tint: col = g.mix(1.0, col, srgb(tint), "MULTIPLY")
    e = g.edge(0.002); cr = g.crevice(0.008)
    col = g.mix(g.mul(e, 0.25), col, coat_edges and srgb(coat_edges) or g.mix(0.3, col, (1, 1, 1, 1)))
    col = g.mix(g.mul(cr, 0.45), col, (0.02, 0.014, 0.01, 1))
    r = g.add(g.ramp(lu, 0.05, 0.6, rough[1], rough[0], False), g.mul(g.sub(g.noise(0.02, 5, 0.7), 0.5), 0.14))
    for d in decals: g.decal(**d) if "right" in d else g.decal_cyl(**d)
    return g.done(col, r, metallic, lu, bite, bevel)


def _cached(fn):
    """lod0 and lod1 share looks: a name is only built once per asset."""
    def f(name, *a, **k): return LOOKS[name]["g"].m if name in LOOKS else fn(name, *a, **k)
    f.__name__ = fn.__name__; f.__doc__ = fn.__doc__
    return f


for _n in ("plastic", "rubber", "metal", "coated", "foam", "sinter", "flat", "plate"): globals()[_n] = _cached(globals()[_n])
