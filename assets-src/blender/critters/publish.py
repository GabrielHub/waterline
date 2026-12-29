"""Re-imports shipped critter GLBs, checks them against docs/assets.md, renders the cutouts and updates index.json.
blender --background --factory-startup --python publish.py -- [ids] [--check]   (--check skips the cutouts and the index)
"""
import json, os, struct, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from critlib import *
from mathutils import Vector

IDS = ["cherry-shrimp", "blue-velvet-shrimp", "amano-shrimp", "crystal-red-shrimp", "mystery-snail", "nerite-snail", "ramshorn-snail", "assassin-snail",
       "electric-blue-crayfish", "vampire-crab", "african-dwarf-frog", "axolotl"]
VIEW = {"vampire-crab": (52, 20), "african-dwarf-frog": (24, 22)}            # yaw towards the head, elevation (degrees); everything else is a plain side view


def raw(path):
    """GLB JSON chunk plus the pixel size of every embedded image."""
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + n]); o = 20 + n + 8; import io
    return j, [Image.open(io.BytesIO(b[o + j["bufferViews"][i["bufferView"]].get("byteOffset", 0):][:j["bufferViews"][i["bufferView"]]["byteLength"]])).size + (i["mimeType"],) for i in j["images"]]

def load(cid):
    reset(); path = os.path.join(OUT, cid + ".glb"); bpy.ops.import_scene.gltf(filepath=path); j, tex = raw(path); obs = {o.name: o for o in bpy.data.objects if o.type == "MESH"}; geo, err = {}, []
    if sorted(obs) != ["body", "fins"]: err.append(f"mesh names {sorted(obs)}")
    if sorted(m["name"] for m in j["materials"]) != ["body", "fins"]: err.append("material names")
    if any(t != (1024, 1024, "image/webp") for t in tex) or len(tex) != 6: err.append(f"textures {tex}")
    for m in j["meshes"]:
        a = m["primitives"][0]["attributes"]; c = j["accessors"][a["COLOR_0"]] if "COLOR_0" in a else None
        if not c or c["componentType"] not in (5123, 5126) or c["type"] != "VEC4": err.append(f"COLOR_0 of {m['name']}")
    for n, o in obs.items():
        me = o.data; k = len(me.vertices); V = np.empty(k * 3, np.float32); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3) @ np.array(o.matrix_world.to_3x3()).T + np.array(o.matrix_world.translation)
        ca = me.color_attributes[0]; L = np.empty(len(ca.data) * 4, np.float32); ca.data.foreach_get("color", L); C = L.reshape(-1, 4)
        if ca.domain == "CORNER": li = np.empty(len(me.loops), np.int32); me.loops.foreach_get("vertex_index", li); D = np.zeros((k, 4)); D[li] = C; C = D
        geo[n] = V, C, sum(len(p.vertices) - 2 for p in me.polygons)
    return obs, geo, err

def measure(cid, geo):
    V = np.concatenate([g[0] for g in geo.values()]); C = np.concatenate([g[1] for g in geo.values()]); part = np.round(C[:, 2] * 10).astype(int); core = V[np.isin(part, (0, 1, 4, 7))]; body = geo["body"][0][np.round(geo["body"][1][:, 2] * 10).astype(int) != 1]
    eb = geo["body"]; e = eb[0][(np.round(eb[1][:, 2] * 10) == 1) & (eb[0][:, 1] > 0)]; eye = [0.0, 0.0, 0.0]
    if len(e): c = (e.min(0) + e.max(0)) / 2; eye = [c[0], c[2], (e.max(0) - e.min(0)).max() / 2]
    r3 = lambda a: [round(float(x), 4) for x in a]; lo, hi = V.min(0), V.max(0); parts = {str(k): int((part == k).sum()) for k in sorted(set(part))}
    return dict(bodyHeight=round(float(core[:, 2].max() - core[:, 2].min()), 4), bodyWidth=round(float(core[:, 1].max() - core[:, 1].min()), 4), eye=r3(eye), bbox=dict(min=r3([lo[0], lo[2], -hi[1]]), max=r3([hi[0], hi[2], -lo[1]])), length=round(float(body[:, 0].max() - body[:, 0].min()), 4)), parts, C

def cutout(cid, obs, geo):
    """Transparent Cycles render under soft top light, cropped to the animal, 720 px wide, colour bled under the edge."""
    sc = bpy.context.scene
    for o in obs.values():  # COLOR_0 is animation data, not a tint
        for m in o.data.materials:
            nt = m.node_tree; b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"); t = next(n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name == "sRGB"); nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
            for l in list(b.inputs["Alpha"].links): nt.links.remove(l)
            if m.name.startswith("fins"): nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
            else: b.inputs["Alpha"].default_value = 1
    yaw, el = (math.radians(a) for a in VIEW.get(cid, (0, 8))); d = np.array([math.sin(yaw) * math.cos(el), math.cos(yaw) * math.cos(el), math.sin(el)]); V = np.concatenate([g[0] for g in geo.values()]); fw = -d; rt = norm(np.cross(fw, [0, 0, 1])); up = np.cross(rt, fw)
    x, y = V @ rt, V @ up; w, h = np.ptp(x), np.ptp(y); c = rt * (x.min() + x.max()) / 2 + up * (y.min() + y.max()) / 2 + d * 4
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); cam.data.type = "ORTHO"; cam.location = c; cam.rotation_euler = Vector(fw).to_track_quat("-Z", "Y").to_euler(); W = 1280; H = int(W * h / w * 1.04) + 8; cam.data.ortho_scale = max(w * 1.03, h * 1.03 if h > w else 0); sc.camera = cam
    if H > W: H, W = 1280, int(1280 * w / h * 1.04)
    wn = sc.world; wn.use_nodes = True; bg = next(n for n in wn.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs[0].default_value = (0.62, 0.74, 0.78, 1); bg.inputs[1].default_value = 0.55
    for loc, e, s, col in ((d * 0.6 + np.array([0.5, 0, 2.6]), 46, 1.3, (1, 0.97, 0.92)), (d * 2.4 + np.array([0.9, 0, 0.5]), 16, 1.6, (0.9, 0.97, 1)), (-d * 1.6 + np.array([-0.4, 0, 1.6]), 26, 1.0, (0.85, 0.95, 1))):
        l = bpy.data.objects.new("l", bpy.data.lights.new("l", "AREA")); sc.collection.objects.link(l); l.data.energy, l.data.size, l.data.color, l.location = e, s, col, loc; l.rotation_euler = Vector(-np.array(loc)).to_track_quat("-Z", "Y").to_euler()
    sc.render.film_transparent = True; sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100; sc.cycles.samples = 64; sc.cycles.use_denoising = True; sc.cycles.transparent_max_bounces = 32; sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"
    f = os.path.join(WORK, "work", cid, "cutout.png"); os.makedirs(os.path.dirname(f), exist_ok=True); sc.render.filepath = f; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.image_settings.color_depth = "8"; bpy.ops.render.render(write_still=True)
    a = np.asarray(Image.open(f).convert("RGBA"), np.float32) / 255; m = a[..., 3] > 0.03; r, q = np.nonzero(m.any(1))[0], np.nonzero(m.any(0))[0]; a = a[r[0]:r[-1] + 1, q[0]:q[-1] + 1]
    al = a[..., 3]; pm = np.dstack([a[..., :3] * al[..., None], al]); hh = round(720 * a.shape[0] / a.shape[1]); pm = np.dstack([np.asarray(Image.fromarray(pm[..., k]).resize((720, hh), Image.LANCZOS)) for k in range(4)]); al = clamp(pm[..., 3])
    rgb = clamp(pm[..., :3] / np.maximum(al, 1e-3)[..., None]); idx = ndimage.distance_transform_edt(al < 0.35, return_distances=False, return_indices=True); rgb = np.where((al < 0.35)[..., None], rgb[idx[0], idx[1]], rgb)   # solid colour under soft edges
    Image.fromarray((np.dstack([rgb, al]) * 255 + 0.5).astype(np.uint8), "RGBA").save(os.path.join(OUT, cid + ".webp"), quality=91, method=6, exact=True); return round(720 / hh, 4)


def update_index(entry):
    p = os.path.join(OUT, "index.json"); old = {e["id"]: e for e in json.load(open(p))} if os.path.exists(p) else {}; old[entry["id"]] = entry; order = {c: i for i, c in enumerate(IDS)}
    open(p, "w").write("[\n" + ",\n".join("  " + json.dumps(e) for e in sorted(old.values(), key=lambda e: order.get(e["id"], 99))) + "\n]\n"); print(f"  index.json: {len(old)} entries", flush=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]; check = "--check" in args; ids = [a for a in args if not a.startswith("--")] or IDS; bad = 0
    for cid in ids:
        obs, geo, err = load(cid); m, parts, C = measure(cid, geo)
        if C.min() < -1e-3 or C.max() > 1.001: err.append("COLOR_0 range")
        if m["bbox"]["min"][1] < -0.03 or m["bbox"]["min"][1] > 0.03: err.append(f"ground contact {m['bbox']['min'][1]}")
        bad += bool(err); print(f"  {cid}: tris body {geo['body'][2]} fins {geo['fins'][2]}; {json.dumps(m)}; verts per part {parts}; COLOR_0 R {C[:, 0].min():.2f}..{C[:, 0].max():.2f} G {C[:, 1].min():.2f}..{C[:, 1].max():.2f}; {'; '.join(err) or 'ok'}", flush=True)
        if not check: update_index({"id": cid, "aspect": cutout(cid, obs, geo), **m})
    if bad: raise SystemExit(f"{bad} critters failed the checks")
