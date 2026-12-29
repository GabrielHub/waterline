"""Cycles previews of the shipped GLB files, re-imported, under water-like top light.
blender --background --factory-startup --python preview.py -- <id>[,<id>] <view>[,<view>] [size] [samples]
views: row (three variants), v0/v1/v2 (three-quarter), close (leaf level), base, top, low, lod (LOD0 beside LOD1), group (all ids together)
"""
import math
import sys
from pathlib import Path
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "assets-src/renders/plants-leafy"
a = sys.argv[sys.argv.index("--") + 1:]
ids, views = a[0].split(","), a[1].split(",")
size = int(a[2]) if len(a) > 2 else 1000
samples = int(a[3]) if len(a) > 3 else 96


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    pr = bpy.context.preferences.addons["cycles"].preferences
    pr.compute_device_type = "OPTIX"
    pr.get_devices()
    for d in pr.devices:
        d.use = d.type == "OPTIX"
    c = sc.cycles
    c.device = "GPU"
    c.samples = samples
    c.use_denoising, c.denoiser, c.denoising_use_gpu = True, "OPENIMAGEDENOISE", True
    c.transparent_max_bounces, c.max_bounces, c.sample_clamp_indirect = 24, 8, 6
    c.caustics_reflective = c.caustics_refractive = False
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.render.image_settings.file_format = "PNG"
    sc.render.use_persistent_data = True
    return sc


def leaf_material(mat):
    """Rebuilds the surface from the embedded textures: COLOR_0 is animation data, so it must not tint the leaf.
    Adds a translucent lobe, because light shines through leaves."""
    nt = mat.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    tex = {n.image.name.split(".")[0]: n for n in nt.nodes if n.type == "TEX_IMAGE"}
    base = tex["base"]
    for l in list(b.inputs["Base Color"].links) + list(b.inputs["Alpha"].links):
        nt.links.remove(l)
    nt.links.new(base.outputs[0], b.inputs["Base Color"])
    b.inputs["Alpha"].default_value = 1
    b.inputs["Specular IOR Level"].default_value = 0.22  # wet leaf under water reflects little
    sat = nt.nodes.new("ShaderNodeHueSaturation")
    sat.inputs["Saturation"].default_value, sat.inputs["Value"].default_value = 1.12, 1.6
    tr, m1, m2 = nt.nodes.new("ShaderNodeBsdfTranslucent"), nt.nodes.new("ShaderNodeMixShader"), nt.nodes.new("ShaderNodeMixShader")
    gt, tp = nt.nodes.new("ShaderNodeMath"), nt.nodes.new("ShaderNodeBsdfTransparent")
    gt.operation = "GREATER_THAN"
    gt.inputs[1].default_value = 0.45
    m1.inputs[0].default_value = 0.40
    nt.links.new(base.outputs[0], sat.inputs["Color"])
    nt.links.new(sat.outputs[0], tr.inputs["Color"])
    nt.links.new(b.outputs[0], m1.inputs[1])
    nt.links.new(tr.outputs[0], m1.inputs[2])
    nt.links.new(base.outputs["Alpha"], gt.inputs[0])
    nt.links.new(gt.outputs[0], m2.inputs[0])
    nt.links.new(tp.outputs[0], m2.inputs[1])
    nt.links.new(m1.outputs[0], m2.inputs[2])
    nt.links.new(m2.outputs[0], out.inputs["Surface"])


def soil():
    m = bpy.data.materials.new("soil")
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc, mp, t = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeMapping"), nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(str(ROOT / "assets-src/plates/materials/aqua-soil.png"))
    mp.inputs["Scale"].default_value = (12, 12, 12)
    k = nt.nodes.new("ShaderNodeHueSaturation")
    k.inputs["Value"].default_value, k.inputs["Saturation"].default_value = 0.42, 0.75
    bp = nt.nodes.new("ShaderNodeBump")
    bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = 0.8, 0.002
    nt.links.new(tc.outputs["Object"], mp.inputs[0])
    nt.links.new(mp.outputs[0], t.inputs[0])
    nt.links.new(t.outputs[0], k.inputs["Color"])
    nt.links.new(k.outputs[0], b.inputs["Base Color"])
    nt.links.new(t.outputs[0], bp.inputs["Height"])
    nt.links.new(bp.outputs[0], b.inputs["Normal"])
    b.inputs["Roughness"].default_value = 0.85
    return m


def world(sc):
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
    tc, sp, rp, mr = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeValToRGB"), nt.nodes.new("ShaderNodeMapRange")
    e = rp.color_ramp.elements
    e[0].position, e[1].position = 0.44, 0.95
    e[0].color, e[1].color = (0.012, 0.030, 0.030, 1), (0.16, 0.27, 0.26, 1)
    mr.inputs["From Min"].default_value = -1
    nt.links.new(tc.outputs["Generated"], sp.inputs[0])
    nt.links.new(sp.outputs["Z"], mr.inputs[0])
    nt.links.new(mr.outputs[0], rp.inputs[0])
    nt.links.new(rp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1.5


def area(sc, loc, look, sx, sy, power, col):
    l = bpy.data.lights.new("a", "AREA")
    l.shape, l.size, l.size_y, l.energy, l.color = "RECTANGLE", sx, sy, power, col
    o = bpy.data.objects.new("a", l)
    o.location = loc
    o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(o)


def load(sid):
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / f"public/assets/plants/{sid}.glb"))
    objs = {o.name.split(".")[0]: o for o in bpy.data.objects if o not in old and o.type == "MESH"}
    leaf_material(objs["v0"].data.materials[0])
    return objs


def stage(sc, hgt):
    bpy.ops.mesh.primitive_plane_add(size=5)
    bpy.context.object.data.materials.append(soil())
    world(sc)
    top = max(0.45, hgt + 0.22)
    k = (top / 0.5) ** 2
    area(sc, (0.04, 0.02, top), (0, 0, 0), 0.8, 0.25, 9.5 * k, (1.0, 0.97, 0.91))
    area(sc, (-0.5, -0.9, 0.45), (0, 0, 0.05), 0.9, 0.9, 1.6, (0.8, 0.95, 1.0))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    return cam


def bounds(objs):
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]
    return pts


def shoot(sc, cam, name, pts, az, el, fit=1.0, lens=60, centre=None, fstop=None, w=size, h=size):
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    lo.z = max(lo.z, 0)
    c = centre(lo, hi) if centre else (lo + hi) / 2
    sc.render.resolution_x, sc.render.resolution_y = w, h
    cam.data.lens = lens
    d = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    rm = cam.rotation_euler.to_matrix().transposed()
    half = cam.data.sensor_width / 2 / lens
    hx, hy = (half, half * h / w) if w >= h else (half * w / h, half)
    dist = max(max(abs((rm @ (p - c)).x) / hx, abs((rm @ (p - c)).y) / hy) + (rm @ (p - c)).z for p in pts[::3])
    dist *= fit
    cam.location = c + d * dist
    cam.data.clip_start = 0.002
    cam.data.dof.use_dof = fstop is not None
    if fstop:
        cam.data.dof.focus_distance, cam.data.dof.aperture_fstop = dist, fstop
    sc.render.filepath = str(OUT / f"{name}.png")
    bpy.ops.render.render(write_still=True)


F = -math.pi / 2
for sid in ids if views != ["group"] else []:
    sc = setup()
    objs = load(sid)
    hgt = max(o.dimensions.z for o in objs.values())
    cam = stage(sc, hgt)
    sx = max(objs[f"v{i}"].dimensions.x for i in range(3)) * 0.98

    def show(places):
        for n, o in objs.items():
            o.hide_render = n not in places
            if n in places:
                o.location = (places[n], 0, 0)
        return bounds([objs[n] for n in places])

    for v in views:
        if v == "row":
            p = show({"v0": -sx, "v1": 0, "v2": sx})
            r = min(1.0, max(0.36, hgt / (3 * sx) * 1.25 + 0.06))
            shoot(sc, cam, f"{sid}-row", p, F, 0.20, 1.02, w=int(size * 1.5), h=int(size * 1.5 * r))
        elif v in ("v0", "v1", "v2"):
            shoot(sc, cam, f"{sid}-{v}", show({v: 0}), F + 0.5, 0.32, 1.02)
        elif v == "close":
            shoot(sc, cam, f"{sid}-close", show({"v0": 0}), F + 0.35, 0.45, 0.42, 70, lambda lo, hi: Vector((hi.x * 0.25, lo.y * 0.25, hi.z * 0.62)), 11.0)
        elif v == "base":
            shoot(sc, cam, f"{sid}-base", show({"v0": 0}), F + 0.2, 0.22, 0.42, 70, lambda lo, hi: Vector((0, 0, hi.z * 0.14)), 16.0)
        elif v == "top":
            shoot(sc, cam, f"{sid}-top", show({"v0": 0}), F, 1.45, 1.0)
        elif v == "low":
            shoot(sc, cam, f"{sid}-low", show({"v1": 0}), F - 0.4, 0.06, 0.9, 50)
        elif v == "lod":
            shoot(sc, cam, f"{sid}-lod", show({"v0": -sx / 2, "v0_lod1": sx / 2}), F, 0.22, 1.02, w=int(size * 1.4), h=int(size * 0.8))
print("PREVIEW_DONE")
