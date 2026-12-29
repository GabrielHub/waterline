"""Cycles previews of the exported GLB files under aquarium-like light.

blender --background --factory-startup --python preview.py -- <id,id,...> <view,view,...> [variant] [samples]
views: front, close, tip, top, below, scatter, lods, lod1
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
OUT = os.path.join(ROOT, "assets-src", "renders", "plants2")
a = sys.argv[sys.argv.index("--") + 1:]
ids = a[0].split(",")
views = a[1].split(",")
variant = int(a[2]) if len(a) > 2 else 0
samples = int(a[3]) if len(a) > 3 else 64
FLOAT = {"frogbit", "red-root-floater", "duckweed", "salvinia", "water-lettuce"}


def run(pid):
    floating = pid in FLOAT

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    pr = bpy.context.preferences.addons["cycles"].preferences
    pr.compute_device_type = "OPTIX"
    pr.get_devices()
    for d in pr.devices:
        d.use = d.type == "OPTIX"
    sc.cycles.device = "GPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPTIX"
    sc.render.use_persistent_data = True
    sc.cycles.transparent_max_bounces = 48
    sc.cycles.max_bounces = 10
    sc.cycles.sample_clamp_indirect = 6
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.view_settings.exposure = 1.25

    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "public", "assets", "plants", pid + ".glb"))
    obs = {o.name: o for o in sc.objects if o.type == "MESH"}
    for o in obs.values():
        o.hide_render = True

    def leaf_shader(m, trans=0.42):
        nt = m.node_tree
        img = {}
        for n in nt.nodes:
            if n.type == "TEX_IMAGE":
                k = "normal" if "normal" in n.image.name else "orm" if "orm" in n.image.name else "base"
                img[k] = n.image
        nt.nodes.clear()
        N, L = nt.nodes.new, nt.links.new

        def tex(k, nc=False):
            t = N("ShaderNodeTexImage")
            t.image = img[k]
            if nc:
                t.image.colorspace_settings.name = "Non-Color"
            return t
        b, n, o = tex("base"), tex("normal", True), tex("orm", True)
        sep = N("ShaderNodeSeparateColor")
        L(o.outputs[0], sep.inputs[0])
        nm = N("ShaderNodeNormalMap")
        L(n.outputs[0], nm.inputs["Color"])
        vc = N("ShaderNodeVertexColor")
        vs = N("ShaderNodeSeparateColor")
        L(vc.outputs[0], vs.inputs[0])
        mul = N("ShaderNodeMix")
        mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
        mul.inputs[0].default_value = 0.0
        L(b.outputs[0], mul.inputs[6])
        p = N("ShaderNodeBsdfPrincipled")
        L(mul.outputs[2], p.inputs["Base Color"])
        L(sep.outputs[1], p.inputs["Roughness"])
        L(nm.outputs[0], p.inputs["Normal"])
        p.inputs["Specular IOR Level"].default_value = 0.3
        hs = N("ShaderNodeHueSaturation")
        hs.inputs["Saturation"].default_value = 1.12
        hs.inputs["Value"].default_value = 1.25
        L(mul.outputs[2], hs.inputs["Color"])
        t = N("ShaderNodeBsdfTranslucent")
        L(hs.outputs[0], t.inputs[0])
        L(nm.outputs[0], t.inputs["Normal"])
        mx = N("ShaderNodeMixShader")
        mx.inputs[0].default_value = trans
        L(p.outputs[0], mx.inputs[1])
        L(t.outputs[0], mx.inputs[2])
        tr = N("ShaderNodeBsdfTransparent")
        gt = N("ShaderNodeMath")
        gt.operation = "GREATER_THAN"
        gt.inputs[1].default_value = 0.45
        L(b.outputs[1], gt.inputs[0])
        m2 = N("ShaderNodeMixShader")
        L(gt.outputs[0], m2.inputs[0])
        L(tr.outputs[0], m2.inputs[1])
        L(mx.outputs[0], m2.inputs[2])
        out = N("ShaderNodeOutputMaterial")
        L(m2.outputs[0], out.inputs[0])

    for m in {o.data.materials[0] for o in obs.values()}:
        leaf_shader(m)

    # world: dim blue-green water glow, brighter towards the surface
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    g = nt.nodes.new("ShaderNodeTexGradient")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0, math.radians(90), 0)
    sx = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sx.inputs[0])
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs[1].default_value, mr.inputs[2].default_value = -1, 1
    nt.links.new(sx.outputs[2], mr.inputs[0])
    cr = nt.nodes.new("ShaderNodeValToRGB")
    cr.color_ramp.elements[0].color = (0.01, 0.018, 0.017, 1)
    cr.color_ramp.elements[1].color = (0.30, 0.42, 0.42, 1)
    e = cr.color_ramp.elements.new(0.5)
    e.color = (0.035, 0.07, 0.072, 1)
    nt.links.new(mr.outputs[0], cr.inputs[0])
    nt.links.new(cr.outputs[0], nt.nodes["Background"].inputs[0])

    def area(loc, target, size, power, col=(1, 1, 1)):
        l = bpy.data.lights.new("a", "AREA")
        l.size, l.energy, l.color = size, power, col
        o = bpy.data.objects.new("a", l)
        o.location = loc
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(o)

    def soil():
        bpy.ops.mesh.primitive_plane_add(size=3)
        p = bpy.context.object
        m = bpy.data.materials.new("soil")
        m.use_nodes = True
        n = m.node_tree
        v = n.nodes.new("ShaderNodeTexVoronoi")
        v.inputs["Scale"].default_value = 330
        r = n.nodes.new("ShaderNodeValToRGB")
        r.color_ramp.elements[0].color = (0.045, 0.028, 0.018, 1)
        r.color_ramp.elements[1].color = (0.012, 0.008, 0.006, 1)
        r.color_ramp.elements[1].position = 0.6
        tc = n.nodes.new("ShaderNodeTexCoord")
        n.links.new(tc.outputs["Object"], v.inputs["Vector"])
        n.links.new(v.outputs["Distance"], r.inputs[0])
        n.links.new(r.outputs[0], n.nodes["Principled BSDF"].inputs["Base Color"])
        b = n.nodes.new("ShaderNodeBump")
        b.invert = True
        b.inputs["Distance"].default_value = 0.002
        n.links.new(v.outputs["Distance"], b.inputs["Height"])
        n.links.new(b.outputs[0], n.nodes["Principled BSDF"].inputs["Normal"])
        n.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.8
        p.data.materials.append(m)
        p.location.z = -0.002

    def inst(o, loc, rz=0.0, s=1.0):
        c = o.copy()
        c.hide_render = False
        c.location = loc
        c.rotation_mode = "XYZ"
        base = o.matrix_world.to_euler()
        c.rotation_euler = (base.x, base.y, rz)
        c.scale = (s, s, s)
        sc.collection.objects.link(c)
        return c

    def bounds(o):
        P = np.array([o.matrix_world @ v.co for v in o.data.vertices])
        return P.min(0), P.max(0)

    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam

    def shoot(name, loc, target, lens=70, res=(1000, 1000), dof=None):
        cam.location = loc
        cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        cam.data.clip_start = 0.001
        cam.data.dof.use_dof = dof is not None
        if dof:
            cam.data.dof.focus_distance = (Vector(target) - Vector(loc)).length
            cam.data.dof.aperture_fstop = dof
        sc.render.resolution_x, sc.render.resolution_y = res
        sc.render.filepath = os.path.join(OUT, f"{pid}_{name}.png")
        bpy.ops.render.render(write_still=True)
        print("SHOT", sc.render.filepath, flush=True)

    main = obs[f"v{variant}"]
    lo, hi = bounds(main)
    size = float(max(hi - lo))
    H = float(hi[2])
    extra = []
    scale = max(size, 0.06)
    area((0.10*scale*4, -0.25*scale*4, 0.9*scale*3 + H), (0, 0, H*0.4), 0.5*scale*3, 3.4*(scale*3)**2*3.2, (1, 0.97, 0.92))
    area((-1.2*scale*2, -1.3*scale*2, 0.5*scale), (0, 0, H*0.4), 1.2*scale*2, 0.5*(scale*3)**2*1.5, (0.75, 0.9, 1))
    area((0.8*scale*2, 1.2*scale*2, 0.9*scale*1.6), (0, 0, H*0.4), 0.8*scale*2, 0.8*(scale*3)**2*1.5, (0.8, 1, 0.92))
    if not floating:
        soil()

    def clear():
        for o in extra:
            bpy.data.objects.remove(o)
        extra.clear()

    for vw in views:
        clear()
        mid = Vector((0, 0, (lo[2] + hi[2]) / 2))
        if vw == "front":
            extra.append(inst(main, (0, 0, 0)))
            d = size*2.35
            shoot("front", (0.15*d, -d, mid.z + (0.18*d if not floating else 0.12*d)), mid, 70, dof=None)
        elif vw == "close":
            extra.append(inst(main, (0, 0, 0)))
            t = Vector((0, 0, lo[2] + (hi[2]-lo[2])*(0.62 if not floating else 0.9)))
            d = size*(1.7 if pid == "moss-ball" else 0.95)          # the ball fills its bounds, so stay outside it
            shoot("close", (0.2*d, -d, t.z + 0.22*d), t, 70, dof=64)
        elif vw == "tip":
            extra.append(inst(main, (0, 0, 0)))
            P = np.array([main.matrix_world @ v.co for v in main.data.vertices])
            k = P[P[:, 2] > np.quantile(P[:, 2], 0.985)].mean(0)
            t = Vector(k)
            d = size*0.45
            shoot("tip", (t.x + 0.25*d, t.y - d, t.z + 0.45*d), t, 70, dof=64)
        elif vw == "top":
            extra.append(inst(main, (0, 0, 0)))
            shoot("top", (0, -0.35*size, H + size*1.9), (0, 0, H*0.8), 70)
        elif vw == "below":
            extra.append(inst(main, (0, 0, 0)))
            d = size*1.7
            shoot("below", (0.15*d, -d, lo[2]*0.5 - 0.35*d), (0, 0, lo[2]*0.35), 70)
        elif vw == "lods":
            gap = float(hi[0]-lo[0])*1.15
            for i, nme in enumerate(["v0", "v1", "v2", "v0_lod1", "v1_lod1", "v2_lod1"]):
                o = obs[nme]
                extra.append(inst(o, ((i % 3 - 1)*gap, 0.0, 0 if i < 3 else -(hi[2]-lo[2])*1.25)))
            if not floating:
                for o in sc.objects:
                    if o.name.startswith("Plane"):
                        o.hide_render = True
            d = max(gap*3, (hi[2]-lo[2])*2.4)*2.15
            shoot("lods", (0, -d, mid.z - (hi[2]-lo[2])*0.62 + d*0.12), (0, 0, mid.z - (hi[2]-lo[2])*0.62), 70, (1500, 1100))
            for o in sc.objects:
                if o.name.startswith("Plane"):
                    o.hide_render = False
        elif vw in ("scatter", "lod1"):
            rng = np.random.default_rng(3)
            sfx = "_lod1" if vw == "lod1" else ""
            pitch = size*0.62
            for i in range(-3, 4):
                for j in range(-3, 4):
                    o = obs[f"v{rng.integers(3)}{sfx}"]
                    p = (i + rng.uniform(-.3, .3))*pitch, (j + rng.uniform(-.3, .3))*pitch
                    s = rng.uniform(.88, 1.1)
                    extra.append(inst(o, (p[0], p[1], 0), rng.uniform(0, 6.28), s))
            d = size*3.6
            shoot(vw, (0.1*d, -d, d*0.55), (0, 0, 0), 60, (1300, 900))


for i in ids:
    run(i)
