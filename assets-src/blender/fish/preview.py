"""Blender: re-import shipped GLBs and render them in Cycles under water-like top light.
  blender --background --factory-startup --python preview.py -- [--size 1000] [--views side,tq,front,rear,top,head] <id> [...]
Writes renders/fish/<id>/view_<name>.png
"""
import os
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[3]
args = sys.argv[sys.argv.index("--") + 1:]
opt = {"--size": "1000", "--views": "side,tq,front,rear,top,head", "--samples": "40", "--device": "optix"}
ids = []
while args:
    a = args.pop(0)
    if a in opt:
        opt[a] = args.pop(0)
    else:
        ids.append(a)
size = int(opt["--size"])


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    if opt["--device"] == "optix":
        p = bpy.context.preferences.addons["cycles"].preferences
        p.compute_device_type = "OPTIX"
        p.get_devices()
        for d in p.devices:
            d.use = d.type == "OPTIX"
        sc.cycles.device = "GPU"
    else:  # useful when the GPU queue is full
        sc.cycles.device = "CPU"
    sc.cycles.samples = int(opt["--samples"])
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.cycles.denoising_use_gpu = opt["--device"] == "optix"
    sc.cycles.max_bounces = 6
    sc.cycles.transparent_max_bounces = 24
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.view_settings.exposure = .35
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
    tc, sep, ramp = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB")
    mp = nt.nodes.new("ShaderNodeMapRange")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    mp.inputs["From Min"].default_value, mp.inputs["From Max"].default_value = -1, 1
    nt.links.new(sep.outputs["Z"], mp.inputs["Value"])
    nt.links.new(mp.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0, (.035, .035, .022, 1)
    e[1].position, e[1].color = 1, (.55, .72, .74, 1)
    m = e.new(.5); m.color = (.030, .068, .062, 1)
    m = e.new(.72); m.color = (.10, .19, .19, 1)
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.0

    def area(loc, target, s, power, col, glossy=True):
        l = bpy.data.lights.new("a", "AREA")
        l.shape, l.size, l.size_y, l.energy, l.color = "RECTANGLE", s[0], s[1], power, col
        o = bpy.data.objects.new("a", l)
        o.location = loc
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(o)
        o.visible_camera = False
        o.visible_glossy = glossy

    area((.1, .25, 1.5), (0, 0, 0), (1.6, .5), 24, (1, .97, .92))       # tank lamp
    area((.5, 2.2, .3), (0, 0, 0), (1.5, 1.2), 9, (.85, .95, 1), False)  # room light through the front glass
    area((2.2, -.3, .4), (0, 0, 0), (1.2, 1.2), 7, (.85, .95, 1), False)
    area((0, -2.0, .4), (0, 0, 0), (1.5, 1.2), 4, (.8, 1, .95), False)
    area((0, .1, -1.2), (0, 0, 0), (2, 1.2), 5, (1, .9, .75), False)     # bounce from the substrate
    return sc


def drop_vertex_colours():
    """COLOR_0 is animation data; the importer multiplies it into the base colour, the runtime must not."""
    for m in bpy.data.materials:
        nt = m.node_tree
        b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        tex = next((n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name == "sRGB"), None)
        if tex:
            nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
            if m.name.startswith("fins"):
                nt.links.new(tex.outputs["Alpha"], b.inputs["Alpha"])


def fins_material():
    """Membranes scatter light through: half the diffuse is transmitted, as the runtime shader does."""
    m = bpy.data.materials.get("fins")
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = next(n for n in nt.nodes if n.type == "TEX_IMAGE")
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    tr, mix, tp, mix2 = nt.nodes.new("ShaderNodeBsdfTranslucent"), nt.nodes.new("ShaderNodeMixShader"), nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeMixShader")
    for l in list(b.inputs["Alpha"].links):
        nt.links.remove(l)
    b.inputs["Alpha"].default_value = 1
    nt.links.new(tex.outputs["Color"], tr.inputs["Color"])
    mix.inputs[0].default_value = .5
    nt.links.new(b.outputs[0], mix.inputs[1]); nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(tex.outputs["Alpha"], mix2.inputs[0])
    nt.links.new(tp.outputs[0], mix2.inputs[1]); nt.links.new(mix.outputs[0], mix2.inputs[2])
    nt.links.new(mix2.outputs[0], out.inputs["Surface"])


VIEWS = {  # direction from the target to the camera (Blender axes: +x snout, +y the fish's left side, +z up), lens crop, target x
    "side": ((0, 1, .03), 1.06, 0), "tq": ((.78, .72, .16), .80, .06), "front": ((1, .10, .04), .42, .2),
    "rear": ((-.72, .76, .22), .86, -.04), "top": ((0, .16, 1), 1.02, 0), "head": ((.62, .85, .10), .30, .36),
    "under": ((.35, .55, -.8), .9, 0), "right": ((.5, -.9, .12), .9, 0), "headtop": ((.75, .25, .6), .34, .34),
}

for id_ in ids:
    sc = setup()
    bpy.ops.import_scene.gltf(filepath=os.path.join(os.environ.get("FISH_DEST") or ROOT / "public/assets/fish", f"{id_}.glb"))
    drop_vertex_colours()
    fins_material()
    obs = [o for o in sc.objects if o.type == "MESH"]
    zs = [(o.matrix_world @ v.co).z for o in obs for v in o.data.vertices]
    tall = max(zs) - min(zs)
    mid = (max(zs) + min(zs)) / 2
    bz = [(o.matrix_world @ v.co).z for o in obs if o.name.startswith("body") for v in o.data.vertices if (o.matrix_world @ v.co).x > .3]
    hz, hh = (max(bz) + min(bz)) / 2, max(bz) - min(bz)
    cam = bpy.data.cameras.new("c")
    co = bpy.data.objects.new("c", cam)
    sc.collection.objects.link(co)
    sc.camera = co
    cam.type = "PERSP"
    cam.lens = 85
    for v in opt["--views"].split(","):
        d, width, tx = VIEWS[v]
        d = Vector(d).normalized()
        head = v in ("front", "head", "headtop")
        tgt = Vector((tx, 0, hz if head else mid * (1 if v != "top" else 0)))
        asp = 1.5 if v not in ("front", "head", "headtop") else 1.2
        need = max(width, (tall * 1.08) * asp) if not head else max(width, hh * 1.25 * asp)
        dist = need * cam.lens / 36
        co.location = tgt + d * dist
        up = Vector((0, -1, 0)) if v == "top" else Vector((0, 0, 1))
        r = (-d).cross(up).normalized()
        u = r.cross(-d).normalized()
        co.rotation_euler = Matrix((r, u, d)).transposed().to_euler()
        sc.render.resolution_x, sc.render.resolution_y = size, int(size / asp)
        sc.render.filepath = str(ROOT / f"assets-src/renders/fish/{id_}/view_{v}.png")
        bpy.ops.render.render(write_still=True)
    print("RENDERED", id_)
