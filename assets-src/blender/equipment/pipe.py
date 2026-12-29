"""Collects parts, bakes them into one atlas, writes the GLB and the index entry."""
import json
import math
import os
import struct
import tempfile
import time
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
import geo
import look

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
OUT = os.path.join(ROOT, "public", "assets", "equipment")

# Finished materials for everything that is not baked. Values go straight into the glTF JSON.
# "gl" holds the glTF material; tx = transmission, th = wall thickness in metres, att = (colour, distance).
def _m(color=(1, 1, 1, 1), rough=0.05, metal=0.0, tx=0.0, ior=1.47, th=0.0, att=None, emit=None, strength=1.0, blend=None, double=False, coat=0.0):
    m = {"pbrMetallicRoughness": {"baseColorFactor": list(color), "metallicFactor": metal, "roughnessFactor": rough}}
    x = {}
    if tx: x["KHR_materials_transmission"] = {"transmissionFactor": tx}; x["KHR_materials_ior"] = {"ior": ior}
    if th: x["KHR_materials_volume"] = {"thicknessFactor": th, **({"attenuationColor": list(att[0]), "attenuationDistance": att[1]} if att else {})}
    if coat: x["KHR_materials_clearcoat"] = {"clearcoatFactor": coat, "clearcoatRoughnessFactor": 0.06}
    if emit: m["emissiveFactor"] = list(emit); x["KHR_materials_emissive_strength"] = {"emissiveStrength": strength}
    if x: m["extensions"] = x
    if blend: m["alphaMode"] = blend
    if double: m["doubleSided"] = True
    return m


ROLES = {
    "glass": _m(rough=0.02, tx=1.0, ior=1.47, th=0.0014, att=((0.80, 0.93, 0.87), 0.02)),
    "float-glass": _m(rough=0.01, tx=1.0, ior=1.52, th=0.005, att=((0.62, 0.90, 0.78), 0.05)),
    "acrylic": _m(color=(0.96, 0.98, 0.98, 1), rough=0.08, tx=0.96, ior=1.49, th=0.0018),
    "smoke": _m(color=(0.33, 0.35, 0.37, 1), rough=0.12, tx=0.92, ior=1.52, th=0.002),
    "silicone": _m(color=(0.86, 0.90, 0.90, 1), rough=0.30, tx=0.80, ior=1.41, th=0.003, att=((0.72, 0.80, 0.78), 0.008)),
    "hose": _m(color=(0.70, 0.76, 0.75, 1), rough=0.28, tx=0.75, ior=1.45, th=0.004, att=((0.55, 0.66, 0.62), 0.012)),
    "emitter": _m(color=(0.95, 0.96, 1.0, 1), rough=0.6, emit=(1.0, 0.965, 0.92), strength=12.0),
    "cord": _m(color=(0.0075, 0.0075, 0.008, 1), rough=0.52),
    "fluid": _m(color=(0.05, 0.42, 0.10, 1), rough=0.12, emit=(0.02, 0.17, 0.035), strength=1.0, coat=1.0),
    "print": _m(rough=0.5, blend="BLEND", double=True),
    "netting": _m(rough=0.75, blend="BLEND", double=True),
}


class Asset:
    def __init__(s, id, name, category, note, size_px=2048, affects="neutral"):
        s.id, s.name, s.category, s.note, s.px, s.affects = id, name, category, note, size_px, affects
        s.parts = {0: [], 1: []}; s.cable = []; s.lod = 0
        s.ports, s.colliders, s.mount, s.extra = [], [], {}, {}
        s.roles = {}; s.images = {}
        s.shift = Vector((0, 0, 0))

    # ---- collecting
    def add(s, ob, role="body", dens=1.0):
        ob["role"] = role; ob["dens"] = dens
        s.parts[s.lod].append(ob); return ob

    def line(s, ob, role="cord"):
        """Cable or hose: its own node, so the app can replace it for other tank heights."""
        ob["role"] = role; ob["dens"] = 1.0
        if s.lod == 0: s.cable.append(ob)
        else: bpy.data.objects.remove(ob)
        return ob

    def role(s, name, base=None, image=None, **kw):
        """Override a shared material or register a new one for this asset."""
        m = json.loads(json.dumps(ROLES[base or name])) if (base or name) in ROLES else _m()
        for k, v in kw.items():
            if k == "color": m["pbrMetallicRoughness"]["baseColorFactor"] = list(v)
            elif k == "rough": m["pbrMetallicRoughness"]["roughnessFactor"] = v
            else: m[k] = v
        s.roles[name] = m
        if image: s.images[name] = image

    # ---- metadata, given in build space
    FLOW = {"outflow": "out", "bubbles": "out", "co2-out": "out", "emitter": "out", "heat": "out", "hose-out": "out", "uplift": "out",
            "intake": "in", "hose-in": "in", "air-in": "in", "co2-in": "in", "water-in": "in"}

    def port(s, name, p, d, note=None, **kw):
        """d points out of the opening, also where water or air flows in. around=True: the opening is the side of a cylinder, p its centre."""
        d = Vector(d).normalized()
        if name in s.FLOW: kw = {"flow": s.FLOW[name], **kw}
        s.ports.append((name, Vector(p), d, note, kw))

    def spheres(s, p0, p1, r, n):
        p0, p1 = Vector(p0), Vector(p1)
        for i in range(n): s.colliders.append((p0.lerp(p1, i / (n - 1) if n > 1 else 0.5), r))


def gl(v, nd=4): return [round(float(v[0]), nd) + 0.0, round(float(v[2]), nd) + 0.0, round(float(-v[1]), nd) + 0.0]


# ------------------------------------------------------------------ prepare and bake
def finish_normals(ob, angle=38):
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    ca = math.radians(angle)
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > ca) and len(e.link_faces) == 2 or len(e.link_faces) == 1
    for f in bm.faces: f.smooth = True
    bm.to_mesh(me); bm.free()
    w = ob.modifiers.new("wn", "WEIGHTED_NORMAL"); w.mode = "FACE_AREA_WITH_ANGLE"; w.weight = 50; w.keep_sharp = True
    geo.apply_mods(ob)


def triangulate(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method="BEAUTY", ngon_method="BEAUTY")
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(ob.data); bm.free()


def scale_uv(ob, k):
    l = ob.data.uv_layers.active; a = np.empty(len(l.data) * 2, np.float32)
    l.data.foreach_get("uv", a); l.data.foreach_set("uv", a * k)


def pack(objs, margin):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, rotate_method="CARDINAL", scale=True, margin_method="FRACTION", margin=margin, shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")


def gpu(sc):
    """OptiX by default. EQ_DEVICE=CPU avoids a crowded GPU; EQ_THREADS limits the cores used."""
    if os.environ.get("EQ_DEVICE", "GPU") == "CPU":
        sc.cycles.device = "CPU"; n = int(os.environ.get("EQ_THREADS", "0"))
        if n: sc.render.threads_mode = "FIXED"; sc.render.threads = n
        return
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "OPTIX"; p.get_devices()
    for d in p.devices: d.use = d.type == "OPTIX"
    sc.cycles.device = "GPU"


def bake(objs, px, tmp, ss=1, ao_dist=0.03, k=1.0):
    """objs: joined body meshes sharing one atlas. Returns {albedo, orm, normal} png paths."""
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; gpu(sc)
    sc.cycles.use_denoising = False; sc.cycles.use_adaptive_sampling = False
    sc.render.bake.margin = 0; sc.render.bake.use_clear = False
    N = px * ss
    mats = {m for o in objs for m in o.data.materials}
    res = {}
    aux = {}
    for m in mats:
        L = look.LOOKS[m.name]; g = L["g"]; t = g.t
        aon = t.nodes.new("ShaderNodeAmbientOcclusion"); aon.samples = 8; aon.inputs["Distance"].default_value = ao_dist
        nn = L["bsdf"].inputs["Normal"].links
        comb = t.nodes.new("ShaderNodeCombineColor")
        t.links.new(aon.outputs["AO"], comb.inputs[0]); t.links.new(L["rough"], comb.inputs[1]); t.links.new(L["metal"], comb.inputs[2])
        em = t.nodes.new("ShaderNodeEmission"); tex = t.nodes.new("ShaderNodeTexImage"); t.nodes.active = tex; tex.select = True
        aux[m] = (comb, em, tex)
    for kind, spp in (("albedo", 14), ("orm", 24), ("normal", 20)):
        t1 = time.time()
        im = bpy.data.images.new("bake_" + kind, N, N, alpha=True, float_buffer=True); im.colorspace_settings.name = "Non-Color"
        im.generated_color = (0, 0, 0, 0)
        px0 = np.zeros(N * N * 4, np.float32); im.pixels.foreach_set(px0)
        for m in mats:
            comb, em, tex = aux[m]; L = look.LOOKS[m.name]; t = L["g"].t; tex.image = im
            if kind == "normal": t.links.new(L["bsdf"].outputs[0], L["out"].inputs[0])
            else:
                t.links.new(L["color"] if kind == "albedo" else comb.outputs[0], em.inputs[0]); t.links.new(em.outputs[0], L["out"].inputs[0])
        sc.cycles.samples = max(4, int(spp * k))
        for o in objs:
            for q in objs: q.hide_render = q is not o
            bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
            if kind == "normal": bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", margin=0, use_clear=False)
            else: bpy.ops.object.bake(type="EMIT", margin=0, use_clear=False)
        a = np.empty(N * N * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(N, N, 4)
        bpy.data.images.remove(im)
        t2 = time.time(); res[kind] = post(a, kind, ss, px, tmp); print(f"  {kind}: bake {t2 - t1:.1f}s post {time.time() - t2:.1f}s", flush=True)
    for o in objs: o.hide_render = False
    return res


def post(a, kind, ss, px, tmp):
    """Downsample with coverage weights, pad the islands, encode."""
    cov = (a[..., 3] > 0.5).astype(np.float32); rgb = a[..., :3] * cov[..., None]
    n = px
    rgb = rgb.reshape(n, ss, n, ss, 3).mean((1, 3)); cov = cov.reshape(n, ss, n, ss).mean((1, 3))
    ok = cov > 0.12
    rgb = np.where(ok[..., None], rgb / np.maximum(cov, 1e-6)[..., None], 0)
    fill = {"albedo": rgb[ok].mean(0), "orm": rgb[ok].mean(0), "normal": np.array([.5, .5, 1])}[kind]
    # push-pull padding, so that mip levels never see the background
    levels = [(rgb * ok[..., None], ok.astype(np.float32))]
    while levels[-1][1].shape[0] > 4:
        c, w = levels[-1]; k = c.shape[0] // 2
        c2 = c.reshape(k, 2, k, 2, 3).sum((1, 3)); w2 = w.reshape(k, 2, k, 2).sum((1, 3))
        levels.append((c2 / np.maximum(w2, 1e-6)[..., None] * (w2 > 0)[..., None], (w2 > 0).astype(np.float32)))
    up = np.where(levels[-1][1][..., None] > 0, levels[-1][0], fill)
    for c, w in reversed(levels[:-1]):
        up = np.where(w[..., None] > 0, c, np.repeat(np.repeat(up, 2, 0), 2, 1))
    out = up
    if kind == "normal":
        v = out * 2 - 1; v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6); out = v * 0.5 + 0.5
    if kind == "albedo":
        out = np.clip(out, 0, 1); out = np.where(out <= 0.0031308, out * 12.92, 1.055 * out ** (1 / 2.4) - 0.055)
    rng = np.random.default_rng(1)
    q = np.clip(np.floor(np.clip(out, 0, 1) * 255 + rng.random(out.shape[:2])[..., None]), 0, 255) / 255 if kind == "albedo" else np.clip(out, 0, 1)
    im = bpy.data.images.new("tmp_" + kind, px, px, alpha=False); im.colorspace_settings.name = "sRGB" if kind == "albedo" else "Non-Color"
    buf = np.ones((px, px, 4), np.float32); buf[..., :3] = q
    im.pixels.foreach_set(buf.ravel()); p = os.path.join(tmp, kind + ".png")
    im.filepath_raw = p; im.file_format = "PNG"; im.save(); bpy.data.images.remove(im)
    return p


def final_material(name, maps=None, image=None):
    m = bpy.data.materials.new(name); t = m.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    def tex(p, cs):
        n = t.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(p, check_existing=False); n.image.colorspace_settings.name = cs
        n.image.name = name + "_" + os.path.splitext(os.path.basename(p))[0]; return n
    if maps:
        t.links.new(tex(maps["albedo"], "sRGB").outputs[0], b.inputs["Base Color"])
        o = tex(maps["orm"], "Non-Color"); s = t.nodes.new("ShaderNodeSeparateColor"); t.links.new(o.outputs[0], s.inputs[0])
        t.links.new(s.outputs[1], b.inputs["Roughness"]); t.links.new(s.outputs[2], b.inputs["Metallic"])
        n = t.nodes.new("ShaderNodeNormalMap"); t.links.new(tex(maps["normal"], "Non-Color").outputs[0], n.inputs["Color"]); t.links.new(n.outputs[0], b.inputs["Normal"])
    elif image:
        n = tex(image, "sRGB"); t.links.new(n.outputs[0], b.inputs["Base Color"]); t.links.new(n.outputs[1], b.inputs["Alpha"])
    return m


def log(t0, *m): print(f"  [{time.time() - t0:6.1f}s]", *m, flush=True)


def build(a, tmp=None, ss=1, save_index=True, k=1.0):
    """a.parts[0], a.parts[1] and a.cable are filled in build space; writes the GLB."""
    t0 = time.time(); tmp = tmp or tempfile.mkdtemp(prefix="eq_")
    M = Matrix.Translation(a.shift)
    bodies, extras = {}, {0: [], 1: []}
    for lod in (0, 1):
        body = []
        for o in a.parts[lod]:
            o.data.transform(M) if False else None
            if o["role"] == "body":
                scale_uv(o, o["dens"] * (1.0 if lod == 0 else 0.42)); body.append(o)
            else: extras[lod].append(o)
        if body:
            b = geo.join(body); b.name = f"body{lod}"; finish_normals(b); triangulate(b); bodies[lod] = b
        else: bodies[lod] = None
    maps = None
    obs = [b for b in bodies.values() if b]
    if obs:
        for o in obs: o.data.uv_layers.active = o.data.uv_layers["UVMap"]; o.data.uv_layers["UVMap"].active_render = True
        log(t0, "normals done", [geo.tris(o) for o in obs])
        pack(obs, 0.0022 if a.px >= 2048 else 0.004)
        # Extras cast no occlusion: they are glass or light sources.
        ex = [o for l in extras.values() for o in l] + a.cable
        for o in ex: o.hide_render = True
        log(t0, "packed")
        maps = bake(obs, a.px, tmp, ss, k=k)
        log(t0, "baked")
        for o in ex: o.hide_render = False
        bm = final_material("body", maps)
        for o in obs:
            o.data.materials.clear(); o.data.materials.append(bm)
            if "raw" in o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers["raw"])
            o.data.polygons.foreach_set("material_index", np.zeros(len(o.data.polygons), np.int32))
    mats = {}
    def mat(role):
        if role not in mats: mats[role] = final_material(role, image=a.images.get(role))
        return mats[role]
    nodes = []
    for lod in (0, 1):
        group = [bodies[lod]] if bodies[lod] else []
        for o in extras[lod]:
            o.data.materials.clear(); o.data.materials.append(mat(o["role"])); finish_normals(o); triangulate(o); group.append(o)
        ob = geo.join(group); ob.name = f"lod{lod}"; ob.data.name = f"lod{lod}"; nodes.append(ob)
    if a.cable:
        for o in a.cable:
            o.data.materials.clear(); o.data.materials.append(mat(o["role"])); finish_normals(o); triangulate(o)
        ob = geo.join(a.cable); ob.name = "cable"; ob.data.name = "cable"; nodes.append(ob)
    for ob in nodes:
        ob.data.transform(M); ob.parent = None
        for k in list(ob.keys()): del ob[k]
        for at in [x.name for x in ob.data.color_attributes]: ob.data.color_attributes.remove(ob.data.color_attributes[at])
    path = os.path.join(OUT, a.id + ".glb")
    bpy.ops.object.select_all(action="DESELECT")
    for ob in nodes: ob.select_set(True)
    raw = os.path.join(tmp, "raw.glb")
    bpy.ops.export_scene.gltf(filepath=raw, export_format="GLB", use_selection=True, export_yup=True, export_apply=False, export_image_format="WEBP",
                              export_image_quality=90, export_tangents=False, export_vertex_color="NONE", export_extras=False, export_animations=False, export_skins=False, export_morph=False)
    patch(raw, path, a)
    ntri = {ob.name: geo.tris(ob) for ob in nodes}
    lo = np.array([v.co for v in nodes[0].data.vertices])
    size = lo.max(0) - lo.min(0)
    e = {"id": a.id, "name": a.name, "category": a.category, "size": [round(float(size[0]), 4), round(float(size[2]), 4), round(float(size[1]), 4)],
         "materialNote": a.note, "affectsWater": a.affects,
         "colliders": [[*gl(p + a.shift), round(r, 4)] for p, r in a.colliders],
         "ports": [{"name": n, "position": gl(p + a.shift), "direction": gl(d), **kw, **({"note": note} if note else {})} for n, p, d, note, kw in a.ports],
         "mount": {k: (gl(v + a.shift) if isinstance(v, Vector) else v) for k, v in a.mount.items()},
         "materials": sorted({m.name for ob in nodes for m in ob.data.materials}),
         "triangles": ntri, "thumb": f"{a.id}.webp", **a.extra}
    if save_index: write_index(e)
    print(f"BUILT {a.id} tris={ntri} size={e['size']} kb={os.path.getsize(path) // 1024} t={time.time() - t0:.1f}s", flush=True)
    return path, e


def patch(src, dst, a):
    """Set exact glTF materials, share the ORM texture as occlusion and drop exporter noise."""
    with open(src, "rb") as f: b = f.read()
    n = struct.unpack_from("<I", b, 12)[0]; j = json.loads(b[20:20 + n]); rest = b[20 + n:]
    used = set(j.get("extensionsUsed", []))
    for m in j.get("materials", []):
        name = m["name"].split(".")[0]; m["name"] = name
        if name == "body":
            pb = m["pbrMetallicRoughness"]
            m["occlusionTexture"] = {"index": pb["metallicRoughnessTexture"]["index"]}
            m.pop("doubleSided", None); m.pop("extensions", None); continue
        g = json.loads(json.dumps(a.roles.get(name) or ROLES[name]))
        old = m.get("pbrMetallicRoughness", {}).get("baseColorTexture")
        m.clear(); m["name"] = name; m.update(g)
        if old: m["pbrMetallicRoughness"]["baseColorTexture"] = {"index": old["index"]}
        used |= set(g.get("extensions", {}))
    have = {k for m in j.get("materials", []) for k in m.get("extensions", {})}
    used = {u for u in used if not u.startswith("KHR_materials") or u in have}
    if used: j["extensionsUsed"] = sorted(used)
    j["asset"]["generator"] = "aquarium equipment pipeline"
    js = json.dumps(j, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4)
    with open(dst, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(js) + len(rest))); f.write(struct.pack("<I4s", len(js), b"JSON")); f.write(js); f.write(rest)


def write_index(e):
    """Merge one entry. A lock file serialises parallel builds."""
    p = os.path.join(OUT, "index.json"); lock = p + ".lock"
    for _ in range(200):
        try: fd = os.open(lock, os.O_CREAT | os.O_EXCL); os.close(fd); break
        except FileExistsError: time.sleep(0.05)
    try:
        cur = json.load(open(p, encoding="utf8")) if os.path.exists(p) else []
        cur = [x for x in cur if x["id"] != e["id"]] + [e]; cur.sort(key=lambda x: x["id"])
        with open(p + ".tmp", "w", encoding="utf8") as f: json.dump(cur, f, indent=1)
        os.replace(p + ".tmp", p)
    finally:
        if os.path.exists(lock): os.remove(lock)
