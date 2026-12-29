"""Re-imports shipped GLBs, checks them and renders Cycles previews.
blender --background --factory-startup --python preview.py -- id [id ...] [--view name] [--px 1000] [--spp 160] [--lod1] [--thumb]"""
import json
import math
import os
import sys
import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pipe
from look import srgb
REN = os.path.normpath(os.path.join(HERE, "..", "..", "renders", "equipment")); os.makedirs(REN, exist_ok=True)

# view: azimuth from the front (+Y back, degrees to the right), elevation, target in glTF space (None = centre), framed height in metres
VIEWS = json.load(open(os.path.join(HERE, "views.json"))) if os.path.exists(os.path.join(HERE, "views.json")) else {}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if "cycles" not in bpy.context.preferences.addons: bpy.ops.preferences.addon_enable(module="cycles")
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; pipe.gpu(sc); return sc


def load(id, lod1=False, cable=True):
    bpy.ops.import_scene.gltf(filepath=os.path.join(pipe.OUT, id + ".glb"))
    obs = {o.name.split(".")[0]: o for o in bpy.context.selected_objects if o.type == "MESH"}
    keep = "lod1" if lod1 else "lod0"
    for k, o in list(obs.items()):
        if k in ("lod0", "lod1") and k != keep or (k == "cable" and not cable): bpy.data.objects.remove(o); del obs[k]
    return obs


def light(sc, name, loc, target, size, power, col=(1, 1, 1), sy=None):
    l = bpy.data.lights.new(name, "AREA"); l.energy = power; l.color = col; l.size = size; l.shape = "RECTANGLE"; l.size_y = sy or size
    o = bpy.data.objects.new(name, l); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); return o


def world(sc, top=(0.55, 0.70, 0.72), bottom=(0.05, 0.09, 0.09), k=0.5):
    w = bpy.data.worlds.new("w"); sc.world = w; t = w.node_tree; bg = next(n for n in t.nodes if n.type == "BACKGROUND")
    tc = t.nodes.new("ShaderNodeTexCoord"); sep = t.nodes.new("ShaderNodeSeparateXYZ"); r = t.nodes.new("ShaderNodeValToRGB")
    t.links.new(tc.outputs["Generated"], sep.inputs[0]); mr = t.nodes.new("ShaderNodeMapRange"); mr.inputs[1].default_value = -0.6; mr.inputs[2].default_value = 0.9
    t.links.new(sep.outputs[2], mr.inputs[0]); t.links.new(mr.outputs[0], r.inputs[0]); r.color_ramp.elements[0].color = (*bottom, 1); r.color_ramp.elements[1].color = (*top, 1)
    t.links.new(r.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = k


def camera(sc, az, el, tgt, h, px, aspect=1.0, lens=70):
    c = bpy.data.cameras.new("c"); c.lens = lens; c.sensor_width = 36; c.clip_start = 0.005; o = bpy.data.objects.new("c", c); sc.collection.objects.link(o); sc.camera = o
    a, e = math.radians(az), math.radians(el); d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    dist = h * max(1, aspect) / (2 * math.tan(math.atan(18 / lens)))
    o.location = Vector(tgt) + d * dist; o.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    sc.render.resolution_x = int(px * aspect); sc.render.resolution_y = px


def stage(sc, lo, hi, floor=True):
    """Neutral sweep, a big overhead panel like an aquarium lamp and two side strips for edge definition."""
    s = max(hi - lo); c = (lo + hi) / 2
    world(sc, (0.80, 0.86, 0.88), (0.16, 0.18, 0.18), 0.55)
    light(sc, "top", (c.x, c.y - s * 0.2, hi.z + s * 1.4), c, s * 1.5, 34 * s * s, (0.94, 0.98, 1.0), s * 0.8)
    light(sc, "l", (c.x - s * 1.7, c.y - s * 0.9, c.z + s * 0.5), c, s * 0.35, 9 * s * s, (0.9, 0.97, 1.0), s * 1.6)
    light(sc, "r", (c.x + s * 1.8, c.y + s * 0.5, c.z + s * 0.6), c, s * 0.35, 11 * s * s, (1, 0.97, 0.92), s * 1.6)
    if floor:
        n = 60; R = s * 6; prof = [(-R, 0)] + [(0 + s * 1.4 + s * 0.9 * math.sin(a), s * 0.9 * (1 - math.cos(a))) for a in np.linspace(0, math.pi / 2, 14)] + [(s * 2.3, R)]
        V = [(x, c.y + y, lo.z + z) for y, z in prof for x in (c.x - R, c.x + R)]
        F = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(prof) - 1)]
        me = bpy.data.meshes.new("f"); me.from_pydata(V, [], F); ob = bpy.data.objects.new("f", me); sc.collection.objects.link(ob)
        for p in me.polygons: p.use_smooth = True
        m = bpy.data.materials.new("f"); b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); b.inputs["Base Color"].default_value = srgb("#b4bab8"); b.inputs["Roughness"].default_value = 0.7; me.materials.append(m)


def quick(a, role):
    """Principled stand-in for a glTF material, for previews without an export."""
    if role + "_q" in bpy.data.materials: return bpy.data.materials[role + "_q"]
    g = a.roles.get(role) or pipe.ROLES[role]; m = bpy.data.materials.new(role + "_q"); t = m.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    pb = g["pbrMetallicRoughness"]; x = g.get("extensions", {}); I = b.inputs
    I["Base Color"].default_value = pb["baseColorFactor"]; I["Roughness"].default_value = pb["roughnessFactor"]; I["Metallic"].default_value = pb["metallicFactor"]
    I["Transmission Weight"].default_value = x.get("KHR_materials_transmission", {}).get("transmissionFactor", 0); I["IOR"].default_value = x.get("KHR_materials_ior", {}).get("ior", 1.5)
    if "emissiveFactor" in g: I["Emission Color"].default_value = (*g["emissiveFactor"], 1); I["Emission Strength"].default_value = x.get("KHR_materials_emissive_strength", {}).get("emissiveStrength", 1)
    if role in a.images:
        n = t.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(a.images[role]); t.links.new(n.outputs[0], I["Base Color"]); t.links.new(n.outputs[1], I["Alpha"])
    return m


def bounds(obs):
    P = np.vstack([np.array([o.matrix_world @ v.co for v in o.data.vertices]) for o in obs]); return Vector(P.min(0)), Vector(P.max(0))


def fit_camera(sc, obs, az, el, px, margin=1.10, lens=85):
    """Square frame that holds the whole object, centred on its projection."""
    camera(sc, az, el, (0, 0, 0), 1, px, 1.0, lens); cam = sc.camera; bpy.context.view_layer.update()
    P = np.vstack([np.array([o.matrix_world @ v.co for v in o.data.vertices]) for o in obs]); R = np.array(cam.matrix_world.to_3x3()); k = 18 / lens
    q = P @ R; c = (q.min(0) + q.max(0)) / 2; d = 1.0
    for _ in range(12):
        z = d - (q[:, 2] - c[2]); x, y = (q[:, 0] - c[0]) / z, (q[:, 1] - c[1]) / z
        c[0] += (x.max() + x.min()) / 2 * d; c[1] += (y.max() + y.min()) / 2 * d
        d *= max(np.ptp(x), np.ptp(y)) / 2 * margin / k
    cam.location = Vector(R @ np.array([c[0], c[1], c[2] + d]))


def thumb(id, px=512, spp=128):
    """Transparent product shot for the app's pickers, next to the GLB."""
    sc = reset(); obs = load(id, cable=False); main = list(obs.values()); lo, hi = bounds(main); stage(sc, lo, hi, floor=False)
    v = (VIEWS.get(id) or [["hero", 32, 18]])[0]; az, el = THUMB.get(id, (v[1], v[2]))
    fit_camera(sc, main, az, el, px); sc.cycles.film_transparent_glass = True; sc.cycles.film_transparent_roughness = .4
    p = os.path.join(pipe.OUT, id + ".webp"); render(sc, p, spp, True)


THUMB = {"led-bar-slim": (38, 24), "led-bar-wood-trim": (38, 22), "glass-lid": (30, 34), "matten-filter-panel": (32, 12), "canister-intake-outflow-black": (25, 14)}


def render(sc, path, spp, transparent=False):
    c = sc.cycles; c.samples = spp; c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE" if c.device == "CPU" else "OPTIX"; c.max_bounces = 24; c.transmission_bounces = 20; c.transparent_max_bounces = 24
    sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = 0.25
    sc.render.film_transparent = transparent; sc.render.image_settings.file_format = "WEBP" if path.endswith(".webp") else "PNG"; sc.render.image_settings.quality = 90; sc.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)


def report(id, obs):
    for k, o in obs.items():
        lo, hi = bounds([o]); me = o.data
        print(f"CHECK {id}/{k} tris={sum(len(p.vertices) - 2 for p in me.polygons)} glTF min=({lo.x:.3f},{lo.z:.3f},{-hi.y:.3f}) max=({hi.x:.3f},{hi.z:.3f},{-lo.y:.3f}) mats={[m.name for m in me.materials]} uv={len(me.uv_layers)} col={len(me.color_attributes)}")
    print("CHECK images", id, [(i.name, tuple(i.size)) for i in bpy.data.images if i.size[0]], flush=True)


if __name__ == "__main__":
    A = sys.argv[sys.argv.index("--") + 1:]
    opt = lambda n, d, t=int: t(A[A.index(n) + 1]) if n in A else d
    px, spp, only = opt("--px", 1000), opt("--spp", 96), opt("--view", None, str)
    vals = {A[i + 1] for i, x in enumerate(A) if x in ("--px", "--spp", "--view")}
    for id in [x for x in A if not x.startswith("--") and x not in vals]:
        if "--thumb" in A: thumb(id, spp=spp); print("THUMB", id, flush=True); continue
        views = VIEWS.get(id) or [["hero", 32, 18, None, None, 1.0]]
        for v in views:
            name, az, el, tgt, h, asp = v[:6]
            if only and name != only: continue
            sc = reset(); obs = load(id, "--lod1" in A, cable=name != "bare")
            if name == views[0][0]: report(id, obs)
            main = [o for k, o in obs.items() if k != "cable"]; lo, hi = bounds(main)
            stage(sc, lo, hi, floor=not (len(v) > 6 and v[6] == "nofloor"))
            t = (lo + hi) / 2 if tgt is None else Vector((tgt[0], -tgt[2], tgt[1]))
            camera(sc, az, el, t, h or max(hi - lo) * 1.18, px, asp)
            render(sc, os.path.join(REN, f"{id}_{name}{'_lod1' if '--lod1' in A else ''}.png"), spp)
            print("RENDERED", id, name, flush=True)
