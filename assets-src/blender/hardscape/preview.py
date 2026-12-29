"""Render finished GLBs in aquarium-like light with Cycles.

blender --background --factory-startup --python preview.py -- <id> [<id> ...] [--lod 0|1] [--size 1000] [--spp 128] [--views 0,2] [--cpu] [--join]
"""
import bpy, math, sys
import numpy as np
from pathlib import Path
from mathutils import Vector
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE)); ROOT = HERE.parents[2]
import jobs
from catalog import CATALOG
REN = ROOT / "assets-src" / "renders" / "hardscape"; REN.mkdir(parents=True, exist_ok=True); C = bpy.context
VIEWS = [(-25, 12, 1.0, (0, 0, 0)), (50, 32, 1.0, (0, 0, 0)), (14, 10, 2.6, (0, 0, .12))]     # azimuth, elevation, zoom, target offset


def stage(lo, hi):
    """A cool lamp panel overhead, dim blue-green surroundings, sand floor."""
    s = C.scene; lo, hi = Vector(lo), Vector(hi); c = (lo + hi) / 2; r = max((hi - lo).length / 2, .03)
    s.world = bpy.data.worlds.new("w"); s.world.use_nodes = True; b = s.world.node_tree.nodes["Background"]; b.inputs[0].default_value = (.16, .26, .3, 1); b.inputs[1].default_value = .8
    def area(p, size, e, col):
        l = bpy.data.lights.new("a", "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y = size[0] * r, size[1] * r; l.energy = e * r * r; l.color = col
        o = bpy.data.objects.new("a", l); C.collection.objects.link(o); o.location = c + Vector(p) * r; o.rotation_euler = (c - o.location).to_track_quat("-Z", "Y").to_euler()
    area((-.7, -.9, 3.0), (2.2, .9), 105, (.95, 1, .98)); area((3, -2.4, .8), (2, 2), 11, (.7, .9, 1))
    R = r * 30; me = bpy.data.meshes.new("floor"); me.from_pydata([(-R, -R, 0), (R, -R, 0), (R, R, 0), (-R, R, 0)], [], [(0, 1, 2, 3)]); C.collection.objects.link(bpy.data.objects.new("floor", me))
    m = bpy.data.materials.new("sand"); m.use_nodes = True; t = m.node_tree; p = t.nodes["Principled BSDF"]; p.inputs["Roughness"].default_value = .9
    n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 900; co = t.nodes.new("ShaderNodeTexCoord"); k = t.nodes.new("ShaderNodeValToRGB"); e = k.color_ramp.elements
    e[0].color = (.17, .135, .095, 1); e[1].color = (.40, .33, .24, 1); e[0].position = .3; e[1].position = .7; bu = t.nodes.new("ShaderNodeBump"); bu.inputs["Distance"].default_value = .0008
    for a, z in ((co.outputs["Object"], n.inputs["Vector"]), (n.outputs[0], k.inputs[0]), (k.outputs[0], p.inputs["Base Color"]), (n.outputs[0], bu.inputs["Height"]), (bu.outputs[0], p.inputs["Normal"])): t.links.new(a, z)
    me.materials.append(m); cam = bpy.data.cameras.new("c"); cam.lens = 60; cam.clip_start = .001; o = bpy.data.objects.new("c", cam); C.collection.objects.link(o); s.camera = o; return c, r, o


def run(id, lod, size, spp, cpu, only=None, join=False):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = C.scene; s.render.engine = "CYCLES"; p = C.preferences.addons["cycles"].preferences; p.compute_device_type = "OPTIX"; p.refresh_devices()
    for d in p.devices: d.use = d.type == "OPTIX"
    s.cycles.device = "CPU" if cpu else "GPU"; s.cycles.use_denoising = True; s.cycles.denoiser = "OPENIMAGEDENOISE" if cpu else "OPTIX"; s.cycles.samples = spp; s.cycles.max_bounces = 5
    bpy.ops.import_scene.gltf(filepath=str(ROOT / "public/assets/hardscape" / f"{id}.glb"))
    for o in [o for o in s.objects if o.type == "MESH"]:
        if o.name != f"lod{lod}": bpy.data.objects.remove(o)
        else: ob = o
    pts = np.array([ob.matrix_world @ Vector(q) for q in ob.bound_box]); lo, hi = pts.min(0), pts.max(0); lo[2] = max(lo[2], 0); c, r, cam = stage(lo, hi)
    s.render.resolution_x = s.render.resolution_y = size; s.render.image_settings.file_format = "PNG"; s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"
    shots = []
    for i, (az, el, zoom, tgt) in enumerate(CATALOG[id].get("views", VIEWS)):
        if only is not None and i not in only: continue
        a, e = math.radians(az), math.radians(el); d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))); cam.location = c + Vector(tgt) * r + d * r * 3.0 / zoom
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler(); s.render.filepath = str(REN / f"{id}_{i}{'_lod1' if lod else ''}.png"); bpy.ops.render.render(write_still=True); shots.append(s.render.filepath)
    if join:
        im = [bpy.data.images.load(p) for p in shots]; px = np.concatenate([np.array(i.pixels[:], np.float32).reshape(size, size, 4) for i in im], 1); o = bpy.data.images.new("sheet", px.shape[1], size); o.pixels.foreach_set(px.ravel()); o.filepath_raw = str(REN / f"{id}_q{'_lod1' if lod else ''}.png"); o.file_format = "PNG"; o.save()


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; opt = lambda k, d: int(a[a.index(k) + 1]) if k in a else d; vals = {a[i + 1] for i, x in enumerate(a[:-1]) if x in ("--lod", "--size", "--spp", "--views")}
    for i in [x for x in a if not x.startswith("--") and x not in vals]: print(i); run(i, opt("--lod", 0), opt("--size", 1000), opt("--spp", 128), "--cpu" in a, [int(k) for k in a[a.index("--views") + 1].split(",")] if "--views" in a else None, "--join" in a)
