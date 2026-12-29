"""Cycles look-dev of shipped GLBs. blender ... --python preview.py -- <id> [--views side,front,top,rear,macro] [--res 1000x700] [--samples 80] [--engine CYCLES]"""
import os, sys, warnings
warnings.simplefilter("ignore")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from critlib import *
from mathutils import Vector

def look(cam, eye, at): cam.location = eye; cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()

def scene(sand=True, bright=1.7):
    sc = reset(); sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.cycles.use_denoising = True; sc.cycles.denoiser = "OPENIMAGEDENOISE"
    w = sc.world; w.use_nodes = True; b = w.node_tree.nodes["Background"]; b.inputs[0].default_value = (0.30, 0.42, 0.45, 1); b.inputs[1].default_value = 0.55 * bright
    def area(loc, at, size, power, col): l = bpy.data.lights.new("a", "AREA"); l.size = size; l.energy = power * bright; l.color = col; o = bpy.data.objects.new("a", l); sc.collection.objects.link(o); look(o, loc, at)
    area((0.5, 0.5, 3.0), (0, 0, 0), 1.4, 75, (1, 0.97, 0.92)); area((2.2, -2.2, 1.6), (0, 0, 0.2), 1.6, 14, (0.8, 0.92, 1)); area((-2.5, 1.5, 1.2), (0, 0, 0.2), 1.2, 12, (0.7, 0.95, 0.9))
    if sand:
        me = make_mesh("sand", np.array([(-8, -8, 0), (8, -8, 0), (8, 8, 0), (-8, 8, 0)], float), np.array([[0, 1, 2, 3]])); m = bpy.data.materials.new("s"); m.use_nodes = True; nt = m.node_tree; p = nt.nodes["Principled BSDF"]
        n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 130; n.inputs["Detail"].default_value = 8; r = nt.nodes.new("ShaderNodeValToRGB"); r.color_ramp.elements[0].color = (0.035, 0.026, 0.018, 1); r.color_ramp.elements[1].color = (0.16, 0.125, 0.085, 1); r.color_ramp.elements[0].position = 0.35; r.color_ramp.elements[1].position = 0.7
        g = nt.nodes.new("ShaderNodeTexCoord"); nt.links.new(g.outputs["Object"], n.inputs["Vector"]); nt.links.new(n.outputs["Fac"], r.inputs[0]); nt.links.new(r.outputs[0], p.inputs["Base Color"]); bp = nt.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.6; bp.inputs["Distance"].default_value = 0.01; nt.links.new(n.outputs["Fac"], bp.inputs["Height"]); nt.links.new(bp.outputs[0], p.inputs["Normal"]); p.inputs["Roughness"].default_value = 0.9; me.data.materials.append(m)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam; return sc, cam

VIEWS = {  # eye direction, target (x, y, z), distance, focal length
    "side": ((0.25, -1, 0.28), (0.05, 0, 0.14), 1.95, 62), "front": ((1, -0.55, 0.35), (0.12, 0, 0.12), 1.75, 62), "top": ((0.12, -0.35, 1), (0.05, 0, 0.05), 2.1, 62),
    "rear": ((-1, -0.8, 0.5), (-0.05, 0, 0.1), 1.8, 62), "macro": ((0.62, -1, 0.3), (0.30, 0, 0.13), 0.8, 62), "low": ((0.6, -1, 0.05), (0, 0, 0.1), 2.0, 62)}

def load(cid):
    """Import the GLB and take COLOR_0 (animation data) out of the shading, as the app does."""
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, cid + ".glb"))
    for m in bpy.data.materials:
        b = m.node_tree and m.node_tree.nodes.get("Principled BSDF")
        im = b and [n for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name == "sRGB"]
        if im: m.node_tree.links.new(im[0].outputs["Color"], b.inputs["Base Color"])
        for l in list(m.node_tree.links) if im and m.name.startswith("fins") else []:
            if l.to_socket == b.inputs["Alpha"]: m.node_tree.links.new(im[0].outputs["Alpha"], b.inputs["Alpha"])

def render(cid, views=("side", "front", "top", "macro"), res=(1000, 700), samples=80, out=WORK, engine="CYCLES"):
    sc, cam = scene(); sc.render.engine = engine; sc.eevee.taa_render_samples = 48; sc.eevee.use_raytracing = True; load(cid); sc.render.resolution_x, sc.render.resolution_y = res; sc.cycles.samples = samples; paths = []
    for v in views:
        d, at, dist, f = VIEWS[v]; e = Vector(at) + Vector(d).normalized() * dist; cam.data.lens = f; look(cam, e, at); sc.render.filepath = os.path.join(out, f"{cid}-{v}.png"); bpy.ops.render.render(write_still=True); paths.append(sc.render.filepath)
    if len(paths) > 1:
        ims = [Image.open(p).convert("RGB") for p in paths]; w, h = ims[0].size; cols = 2; sheet = Image.new("RGB", (w * cols, h * ((len(ims) + 1) // 2)))
        for i, im in enumerate(ims): sheet.paste(im, ((i % cols) * w, (i // cols) * h))
        sheet.save(os.path.join(out, f"{cid}-sheet.jpg"), quality=92)

if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; opt = {a[i][2:]: a[i + 1] for i in range(len(a) - 1) if a[i].startswith("--")}; ids = []
    i = 0
    while i < len(a):
        if a[i].startswith("--"): i += 2
        else: ids.append(a[i]); i += 1
    res = tuple(int(x) for x in opt.get("res", "1000x700").split("x"))
    for cid in ids: render(cid, opt.get("views", "side,front,top,macro").split(","), res, int(opt.get("samples", 80)), WORK, opt.get("engine", "CYCLES"))
