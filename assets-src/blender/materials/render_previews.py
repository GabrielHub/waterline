"""Cycles check renders and thumbnails for the shared materials.

  blender --background --factory-startup --python assets-src/blender/materials/render_previews.py -- [ids...] [--mode check|thumb|both] [--spp 96]

check: assets-src/renders/materials/check/<id>.png   left: 3x3 tiles on a plane with a sphere on it; right: grazing close-up of a third of a tile
thumb: public/assets/materials/<id>/thumb.webp       256 px, lit, full bleed
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[3]
MATS = ROOT / "public/assets/materials"
CHECK = ROOT / "assets-src/renders/materials/check"

ap = argparse.ArgumentParser()
ap.add_argument("ids", nargs="*")
ap.add_argument("--mode", default="check")
ap.add_argument("--spp", type=int, default=48)
ap.add_argument("--device", default="gpu", choices=["gpu", "cpu"])
a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
if a.device == "gpu":
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    sc.cycles.device = "GPU"
sc.cycles.samples = a.spp
sc.cycles.use_denoising = True
sc.cycles.denoiser = "OPTIX" if a.device == "gpu" else "OPENIMAGEDENOISE"
sc.cycles.max_bounces = 4
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Medium High Contrast"
sc.render.image_settings.file_format = "PNG"


def world():
    """A quiet room to reflect: grey walls, one tall window with bars, a warm lamp glow."""
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    n.clear()
    out, bg = n.new("ShaderNodeOutputWorld"), n.new("ShaderNodeBackground")
    tc, sep, ramp = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeValToRGB")
    mr = n.new("ShaderNodeMapRange")
    mr.inputs[1].default_value = -1
    l.new(tc.outputs["Generated"], sep.inputs[0])
    l.new(sep.outputs["Z"], mr.inputs[0])
    l.new(mr.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.42, (0.05, 0.045, 0.04, 1)
    e[1].position, e[1].color = 0.95, (0.42, 0.42, 0.43, 1)
    m = ramp.color_ramp.elements.new(0.52)
    m.color = (0.20, 0.19, 0.18, 1)
    l.new(ramp.outputs[0], bg.inputs[0])
    l.new(bg.outputs[0], out.inputs[0])


def panel(loc, target, size, power, colour):
    d = bpy.data.lights.new("p", "AREA")
    d.shape, d.size, d.size_y, d.energy, d.color = "RECTANGLE", size[0], size[1], power, colour
    o = bpy.data.objects.new("p", d)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(o)
    return o


world()
for dx in (-0.95, 0.0, 0.95):  # three window panes, low and from the back left: raking light
    for dz in (0.0, 1.15):
        panel((-4.6 + dx * 0.55, 3.2 + dx * 0.84, 1.7 + dz), (0, 0, 0), (0.85, 1.05), 75, (1.0, 0.98, 0.95))
panel((3.5, -3.0, 4.0), (0, 0, 0), (2.4, 2.4), 120, (1.0, 0.93, 0.84))

bpy.ops.mesh.primitive_plane_add(size=3, location=(0, 0, 0))
plane = bpy.context.object
for lp in plane.data.uv_layers[0].data:
    lp.uv = (lp.uv[0] * 3, lp.uv[1] * 3)
bpy.ops.mesh.primitive_uv_sphere_add(segments=192, ring_count=96, radius=0.52, location=(0.32, -0.30, 0.52))
ball = bpy.context.object
bpy.ops.object.shade_smooth()
for lp in ball.data.uv_layers[0].data:
    lp.uv = (lp.uv[0] * 3, lp.uv[1] * 1.5)

mat = bpy.data.materials.new("m")
mat.use_nodes = True
nt = mat.node_tree
bsdf = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
tex = {}
for k in ("albedo", "normal", "orm"):
    t = nt.nodes.new("ShaderNodeTexImage")
    t.interpolation = "Cubic" if k == "normal" else "Linear"
    tex[k] = t
sep = nt.nodes.new("ShaderNodeSeparateColor")
nm = nt.nodes.new("ShaderNodeNormalMap")
aoMix = nt.nodes.new("ShaderNodeMix")
aoMix.data_type, aoMix.blend_type = "RGBA", "MULTIPLY"
aoMix.inputs[0].default_value = 0.6
L = nt.links
L.new(tex["albedo"].outputs[0], aoMix.inputs[6])
L.new(tex["orm"].outputs[0], sep.inputs[0])
L.new(sep.outputs[0], aoMix.inputs[7])
L.new(aoMix.outputs[2], bsdf.inputs["Base Color"])
L.new(sep.outputs[1], bsdf.inputs["Roughness"])
L.new(sep.outputs[2], bsdf.inputs["Metallic"])
L.new(tex["normal"].outputs[0], nm.inputs["Color"])
L.new(nm.outputs[0], bsdf.inputs["Normal"])
for o in (plane, ball):
    o.data.materials.append(mat)

cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
sc.collection.objects.link(cam)
sc.camera = cam


def look(loc, target, lens):
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens


def load(mid, entry):
    for k, t in tex.items():
        if t.image:
            bpy.data.images.remove(t.image)
        t.image = bpy.data.images.load(str(MATS / mid / f"{k}.webp"))
        t.image.colorspace_settings.name = "sRGB" if k == "albedo" else "Non-Color"
    nm.inputs["Strength"].default_value = entry["normalScale"]
    bsdf.inputs["Coat Weight"].default_value = entry["clearcoat"]
    bsdf.inputs["Coat Roughness"].default_value = 0.12


def shoot(path, w, h):
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


index = {e["id"]: e for e in json.loads((MATS / "index.json").read_text())}
CHECK.mkdir(parents=True, exist_ok=True)
for mid in a.ids or list(index):
    load(mid, index[mid])
    sc.render.image_settings.file_format = "PNG"
    if a.mode in ("check", "both"):
        ball.hide_render = False
        look((0.0, -3.05, 2.35), (0.0, -0.06, 0.12), 42)
        shoot(CHECK / f"{mid}-a.png", 800, 720)
        ball.hide_render = True
        look((0.10, -0.66, 0.36), (-0.36, -0.34, 0.0), 50)
        shoot(CHECK / f"{mid}-b.png", 800, 720)
    if a.mode in ("thumb", "both"):
        ball.hide_render = True
        look((0.0, -0.62, 1.16), (0.0, 0.02, 0.0), 58)
        sc.render.image_settings.file_format = "WEBP"
        sc.render.image_settings.quality = 90
        shoot(MATS / mid / "thumb.webp", 256, 256)
print("RENDERED")
