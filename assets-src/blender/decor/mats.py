"""Layered weathering shaders for the decor high-poly meshes. Every material exposes colour, roughness, metalness and bump so the
pipeline can bake each channel. Reference plates are projected through the per-vertex coordinates `pc` / `pn` so texture follows each part."""
import os
import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
TEX = os.path.join(ROOT, "assets-src/renders/decor/_tex")


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def img(name, kind):
    p = f"{TEX}/{name}_{kind}.png"
    if not os.path.exists(p):
        raise FileNotFoundError(p)
    i = bpy.data.images.get(f"{name}_{kind}") or bpy.data.images.load(p)
    i.name = f"{name}_{kind}"
    i.colorspace_settings.name = "sRGB" if kind == "a" else "Non-Color"
    return i


def tri_group(name, kind):
    """Triplanar projection group. Local Z is the grain / vertical direction of the plate."""
    key = f"TRI:{name}:{kind}"
    if key in bpy.data.node_groups:
        return bpy.data.node_groups[key]
    g = bpy.data.node_groups.new(key, "ShaderNodeTree")
    g.interface.new_socket("P", in_out="INPUT", socket_type="NodeSocketVector")
    g.interface.new_socket("N", in_out="INPUT", socket_type="NodeSocketVector")
    g.interface.new_socket("C", in_out="OUTPUT", socket_type="NodeSocketColor")
    n = g.nodes; L = g.links.new
    gi, go = n.new("NodeGroupInput"), n.new("NodeGroupOutput")
    sp = n.new("ShaderNodeSeparateXYZ"); L(gi.outputs["P"], sp.inputs[0])
    ab = n.new("ShaderNodeVectorMath"); ab.operation = "ABSOLUTE"; L(gi.outputs["N"], ab.inputs[0])
    sn = n.new("ShaderNodeSeparateXYZ"); L(ab.outputs[0], sn.inputs[0])
    acc = None; tot = None
    for ax, (u, v) in enumerate(((1, 2), (0, 2), (0, 1))):
        c = n.new("ShaderNodeCombineXYZ"); L(sp.outputs[u], c.inputs[0]); L(sp.outputs[v], c.inputs[1])
        off = n.new("ShaderNodeVectorMath"); off.operation = "ADD"; off.inputs[1].default_value = (ax * 0.37, ax * 0.21, 0); L(c.outputs[0], off.inputs[0])
        t = n.new("ShaderNodeTexImage"); t.image = img(name, kind); t.interpolation = "Cubic" if kind == "h" else "Linear"; L(off.outputs[0], t.inputs[0])
        p = n.new("ShaderNodeMath"); p.operation = "POWER"; p.inputs[1].default_value = 5; L(sn.outputs[ax], p.inputs[0])
        m = n.new("ShaderNodeVectorMath"); m.operation = "SCALE"; L(t.outputs[0], m.inputs[0]); L(p.outputs[0], m.inputs["Scale"])
        if acc is None:
            acc, tot = m, p
        else:
            a = n.new("ShaderNodeVectorMath"); a.operation = "ADD"; L(acc.outputs[0], a.inputs[0]); L(m.outputs[0], a.inputs[1]); acc = a
            s = n.new("ShaderNodeMath"); s.operation = "ADD"; L(tot.outputs[0], s.inputs[0]); L(p.outputs[0], s.inputs[1]); tot = s
    r = n.new("ShaderNodeMath"); r.operation = "DIVIDE"; r.inputs[0].default_value = 1; L(tot.outputs[0], r.inputs[1])
    f = n.new("ShaderNodeVectorMath"); f.operation = "SCALE"; L(acc.outputs[0], f.inputs[0]); L(r.outputs[0], f.inputs["Scale"])
    L(f.outputs[0], go.inputs[0])
    return g


class N:
    """Tiny expression builder over a shader node tree. Arguments may be sockets, numbers or colours."""

    def __init__(s, name):
        s.mat = bpy.data.materials.new(name); s.mat.use_nodes = True
        s.t = s.mat.node_tree; s.t.nodes.clear()
        s.geo = s.t.nodes.new("ShaderNodeNewGeometry")
        s.pc, s.pn = s.attr("pc", True), s.attr("pn", True)
        s.P = s.geo.outputs["Position"]
        s.up = s.sep(s.geo.outputs["Normal"], 2)

    def _in(s, sock, v):
        if hasattr(v, "links") or hasattr(v, "is_output"):
            s.t.links.new(v, sock)
        elif isinstance(v, (tuple, list)):
            sock.default_value = tuple(v) + ((1,) if len(sock.default_value) == 4 and len(v) == 3 else ())
        elif hasattr(sock.default_value, "__len__"):
            sock.default_value = [v] * len(sock.default_value)
        else:
            sock.default_value = v

    def attr(s, name, vec=False):
        n = s.t.nodes.new("ShaderNodeAttribute"); n.attribute_name = name
        return n.outputs["Vector"] if vec else n.outputs["Fac"]

    def sep(s, v, k):
        n = s.t.nodes.new("ShaderNodeSeparateXYZ"); s._in(n.inputs[0], v)
        return n.outputs[k]

    def m(s, op, a, b=0.0, c=0.0, clamp=False):
        n = s.t.nodes.new("ShaderNodeMath"); n.operation = op; n.use_clamp = clamp
        s._in(n.inputs[0], a); s._in(n.inputs[1], b); s._in(n.inputs[2], c)
        return n.outputs[0]

    def add(s, a, b): return s.m("ADD", a, b)
    def sub(s, a, b): return s.m("SUBTRACT", a, b)
    def mul(s, a, b): return s.m("MULTIPLY", a, b)
    def pow(s, a, b): return s.m("POWER", s.m("MAXIMUM", a, 0.0), b)
    def inv(s, a): return s.m("SUBTRACT", 1.0, a)
    def sat(s, a): return s.m("ADD", a, 0.0, clamp=True)
    def mx(s, a, b): return s.m("MAXIMUM", a, b)

    def ss(s, x, lo, hi, a=0.0, b=1.0):
        n = s.t.nodes.new("ShaderNodeMapRange"); n.interpolation_type = "SMOOTHSTEP"
        for k, v in zip(("Value", "From Min", "From Max", "To Min", "To Max"), (x, lo, hi, a, b)):
            s._in(n.inputs[k], v)
        return n.outputs[0]

    def lin(s, x, lo, hi, a=0.0, b=1.0):
        n = s.t.nodes.new("ShaderNodeMapRange")
        for k, v in zip(("Value", "From Min", "From Max", "To Min", "To Max"), (x, lo, hi, a, b)):
            s._in(n.inputs[k], v)
        return n.outputs[0]

    def mix(s, a, b, f, mode="MIX"):
        n = s.t.nodes.new("ShaderNodeMix"); n.data_type = "RGBA"; n.blend_type = mode
        s._in(n.inputs[0], f); s._in(n.inputs[6], a); s._in(n.inputs[7], b)
        return n.outputs[2]

    def mixf(s, a, b, f):
        n = s.t.nodes.new("ShaderNodeMix"); n.data_type = "FLOAT"
        s._in(n.inputs[0], f); s._in(n.inputs[2], a); s._in(n.inputs[3], b)
        return n.outputs[0]

    def scale(s, v, k):
        n = s.t.nodes.new("ShaderNodeVectorMath"); n.operation = "MULTIPLY"; s._in(n.inputs[0], v)
        n.inputs[1].default_value = k if isinstance(k, (tuple, list)) else (k, k, k)
        return n.outputs[0]

    def noise(s, freq, detail=4, rough=0.55, dist=0.0, vec=None, stretch=None, seed=0.0):
        n = s.t.nodes.new("ShaderNodeTexNoise"); n.noise_dimensions = "4D"
        v = s.pc if vec is None else vec
        if stretch:
            v = s.scale(v, stretch)
        s._in(n.inputs["Vector"], v)
        n.inputs["W"].default_value = seed * 1.713
        n.inputs["Scale"].default_value = freq; n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough; n.inputs["Distortion"].default_value = dist
        return n.outputs[0]

    def cells(s, freq, feature="F1", vec=None, out="Distance"):
        n = s.t.nodes.new("ShaderNodeTexVoronoi"); n.feature = feature
        s._in(n.inputs["Vector"], s.pc if vec is None else vec); n.inputs["Scale"].default_value = freq
        return n.outputs[out]

    def ao(s, dist, inside=False):
        n = s.t.nodes.new("ShaderNodeAmbientOcclusion"); n.samples = 8; n.inside = inside; n.inputs["Distance"].default_value = dist
        return n.outputs["AO"]

    def plate(s, name, per_m, kind="a", vec=None):
        g = s.t.nodes.new("ShaderNodeGroup"); g.node_tree = tri_group(name, kind)
        s._in(g.inputs["P"], s.scale(s.pc if vec is None else vec, per_m)); s._in(g.inputs["N"], s.pn)
        return g.outputs[0]

    def hsv(s, c, h=0.5, sat=1.0, v=1.0):
        n = s.t.nodes.new("ShaderNodeHueSaturation"); s._in(n.inputs["Hue"], h); s._in(n.inputs["Saturation"], sat); s._in(n.inputs["Value"], v)
        s._in(n.inputs["Color"], c)
        return n.outputs[0]

    def lum(s, c):
        n = s.t.nodes.new("ShaderNodeRGBToBW"); s._in(n.inputs[0], c)
        return n.outputs[0]

    def finish(s, col, rough, metal=0.0, height=0.0, aod=0.05):
        """height is in metres. Creates one output network per bake channel."""
        t = s.t; L = t.links.new
        b = t.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = 1.0; b.inputs["Distance"].default_value = 1.0
        s._in(b.inputs["Height"], height)
        p = t.nodes.new("ShaderNodeBsdfPrincipled")
        s._in(p.inputs["Base Color"], col); s._in(p.inputs["Roughness"], rough); s._in(p.inputs["Metallic"], metal); L(b.outputs[0], p.inputs["Normal"])
        ec = t.nodes.new("ShaderNodeEmission"); s._in(ec.inputs[0], col)
        ao = s.mul(s.pow(s.ao(aod), 1.0), s.mixf(1.0, s.ao(aod * 0.2), 0.6))
        cb = t.nodes.new("ShaderNodeCombineColor"); s._in(cb.inputs[0], ao); s._in(cb.inputs[1], s.m("MINIMUM", s.mx(rough, 0.05), 1.0)); s._in(cb.inputs[2], metal)
        eo = t.nodes.new("ShaderNodeEmission"); L(cb.outputs[0], eo.inputs[0])
        out = t.nodes.new("ShaderNodeOutputMaterial")
        s.net = {"NORMAL": p.outputs[0], "COLOR": ec.outputs[0], "ORM": eo.outputs[0]}
        s.out = out
        s.use("NORMAL")
        return s

    def use(s, ch):
        s.t.links.new(s.net[ch], s.out.inputs[0])


# ------------------------------------------------------------------ shared weathering layers
ALGAE = srgb("#55602a"); ALGAE_DK = srgb("#2c3216"); DIATOM = srgb("#80633a"); SILT = srgb("#a89677"); DIRT = srgb("#3a3326")


def overlays(n, col, rough, h, algae=0.5, silt=0.5, dirt=0.6, aod=0.012, dirtcol=DIRT, seed=0, algae_scale=1.0, metal=0.0):
    """Crevice dirt, patchy algae film and settled silt. Returns colour, roughness, height, metal."""
    a_near = n.ao(aod); a_far = n.ao(aod * 5)
    cav = n.sat(n.add(n.attr("cav"), n.mul(n.attr("cav2"), 0.6)))
    crev = n.sat(n.add(n.pow(n.inv(a_near), 1.15), n.mul(cav, 0.55)))
    g1 = n.noise(38, 6, 0.62, 0.4, seed=seed); g2 = n.noise(240, 5, 0.65, seed=seed + 1); g3 = n.noise(900, 3, 0.6, seed=seed + 2)
    # Dirt sits in creases and streaks out of them.
    d = n.sat(n.mul(n.ss(n.add(crev, n.mul(n.sub(g2, 0.5), 0.5)), 0.07, 0.52), dirt))
    col = n.mix(col, n.mix(col, dirtcol, 0.82), d)
    rough = n.mixf(rough, 0.88, d)
    # Tide line of humic stain where the piece meets the substrate.
    foot = n.mul(n.ss(n.add(n.sep(n.P, 2), n.mul(n.sub(g1, 0.5), 0.03)), 0.022, -0.002), 0.45 * min(1.0, dirt))
    col = n.mix(col, n.mix(col, srgb("#8a744f"), 1.0, "MULTIPLY"), foot)
    # Algae: likes light (upward faces), shelter and rough places; the film pattern comes from noise at three scales.
    lightf = n.lin(n.up, -0.5, 1.0)
    field = n.add(n.add(n.mul(g1, 1.15), n.mul(lightf, 0.28)), n.add(n.mul(crev, 0.22), n.mul(n.sub(g2, 0.5), 0.55)))
    lo = 0.92 - 0.5 * algae
    film = n.mul(n.ss(field, lo, lo + 0.30), min(1.0, 0.35 + algae * 0.75))
    tuft = n.mul(n.ss(field, lo + 0.17, lo + 0.36), min(1.0, algae * 1.1))
    acol = n.mix(n.mix(DIATOM, ALGAE, n.ss(n.add(g1, n.mul(lightf, 0.25)), 0.45, 0.75)), ALGAE_DK, n.ss(g3, 0.35, 0.75))
    col = n.mix(col, n.mix(n.mix(col, acol, 1.0, "MULTIPLY"), acol, 0.62), n.mul(film, 0.8))
    col = n.mix(col, acol, n.mul(tuft, n.ss(g3, 0.25, 0.6, 0.45, 0.95)))
    rough = n.mixf(rough, 0.82, film)
    # Silt settles on ledges and in upward-facing hollows.
    s_ = n.mul(n.ss(n.add(n.up, n.add(n.mul(n.sub(g1, 0.5), 0.9), n.mul(n.inv(a_far), 0.5))), 0.78, 1.25), silt)
    scol = n.mix(SILT, n.scale(SILT, 0.62), n.ss(g3, 0.3, 0.7))
    s_ = n.mul(s_, n.ss(g2, 0.25, 0.6, 0.45, 1.0))
    col = n.mix(col, scol, s_)
    rough = n.mixf(rough, 0.95, s_)
    h = n.add(h, n.add(n.mul(n.mul(tuft, g3), 0.00035), n.mul(n.mul(s_, g3), 0.00022)))
    metal = n.mul(metal, n.inv(n.sat(n.add(n.mul(tuft, 0.9), n.add(n.mul(s_, 0.95), n.mul(d, 0.7))))))
    return col, rough, h, metal
