"""Builds the plants part 2 GLB files (stems, carpets, mosses, floaters).

blender --background --factory-startup --python build.py -- [id ...]
Needs the atlases written by textures.py. Output: public/assets/plants/<id>.glb and its entry in index.json.
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import species  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
TEX = os.path.join(ROOT, "assets-src", "renders", "plants2", "tex")
OUT = os.path.join(ROOT, "public", "assets", "plants")
MAX0, MAX1 = 7000, 1400


def material(pid):
    m = bpy.data.materials.new("leaf")
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    bs = nt.nodes["Principled BSDF"]

    def img(kind, srgb):
        im = bpy.data.images.load(os.path.join(TEX, f"{pid}_{kind}.png"))
        im.name = f"{pid}_{kind}"
        im.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = im
        return n
    a, n, o = img("base", True), img("normal", False), img("orm", False)
    nt.links.new(a.outputs["Color"], bs.inputs["Base Color"])
    cut = nt.nodes.new("ShaderNodeMath")
    cut.operation = "GREATER_THAN"
    cut.inputs[1].default_value = 0.45
    nt.links.new(a.outputs["Alpha"], cut.inputs[0])
    nt.links.new(cut.outputs[0], bs.inputs["Alpha"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(n.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"])
    sp = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(o.outputs["Color"], sp.inputs["Color"])
    nt.links.new(sp.outputs["Green"], bs.inputs["Roughness"])
    nt.links.new(sp.outputs["Blue"], bs.inputs["Metallic"])
    # occlusion goes through the exporter's settings group
    grp = bpy.data.node_groups.get("glTF Material Output") or bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    if not grp.interface.items_tree:
        grp.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    g = nt.nodes.new("ShaderNodeGroup")
    g.node_tree = grp
    nt.links.new(sp.outputs["Red"], g.inputs["Occlusion"])
    return m


def fib_dirs(n):
    i = np.arange(n) + 0.5
    z = 1 - 2*i/n
    r = np.sqrt(1 - z*z)
    p = math.pi*(1 + 5**0.5)*i
    return np.stack([r*np.cos(p), r*np.sin(p), z], 1)


def clump_ao(V, F, dist, strength=0.8, ndir=28, down=False, porous=0.7):
    """Occlusion inside the clump. Leaves are thin and alpha tested, so each hit only blocks part of the light."""
    tree = BVHTree.FromPolygons([Vector(v) for v in V], [tuple(map(int, f)) for f in F])
    D = fib_dirs(ndir)
    w = np.clip(0.35 + (-D[:, 2] if down else D[:, 2]), 0.08, None)
    w /= w.sum()
    occ = np.zeros(len(V))
    eps = dist * 0.02
    dirs = [Vector(d) for d in D]
    for i, v in enumerate(V):
        o = Vector(v)
        s = 0.0
        for d, ww in zip(dirs, w):
            hit = tree.ray_cast(o + d*eps, d, dist)
            if hit[0] is not None:
                near = 1 - hit[3]/dist
                s += ww*(porous + (1-porous)*near)
                h2 = tree.ray_cast(hit[0] + d*eps, d, dist)
                if h2[0] is not None:
                    s += ww*(1-porous)*(1-near)
        occ[i] = s
    lo, hi = np.percentile(occ, 2), max(np.percentile(occ, 98), 1e-3)
    k = np.clip((occ - lo) / max(hi - lo, 0.15), 0, 1)
    return 1 - strength*k**1.15


def mesh_object(name, B, mat, ao, round_normals=False):
    V, UV, F, R, G = B.arrays()
    me = bpy.data.meshes.new(name)
    me.from_pydata(V.tolist(), [], F.tolist())
    me.materials.append(mat)
    uv = me.uv_layers.new(name="UVMap")
    li = np.empty(len(me.loops), int)
    me.loops.foreach_get("vertex_index", li)
    uv.data.foreach_set("uv", UV[li].ravel())
    col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    c = np.stack([np.clip(R, 0, 1), np.clip(G, 0, 1), np.clip(ao, 0, 1), np.ones(len(V))], 1).astype(np.float32)
    col.data.foreach_set("color", c.ravel())
    me.color_attributes.active_color = col
    me.shade_smooth()
    me.update()
    if round_normals:                                      # a pile is lit like the ball it grows on, not like its single strips
        c = (V.max(0) + V.min(0)) / 2
        d = (V - c) / np.linalg.norm(V - c, axis=1, keepdims=True)
        n = np.array([v.normal[:] for v in me.vertices])
        n = d*0.8 + n*np.sign((n*d).sum(1, keepdims=True))*0.2
        me.normals_split_custom_set_from_vertices((n / np.linalg.norm(n, axis=1, keepdims=True)).tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def build(pid):
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sp = species.PLANTS[pid]
    atlas = json.load(open(os.path.join(TEX, f"{pid}.json")))
    mat = material(pid)
    stats, hmax, spread = [], 0.0, 0.0
    for v in range(3):
        for lod in (0, 1):
            B = sp["gen"](v, lod, atlas)
            if lod and pid in species.STEMS:
                S = species.STEMS[pid]
                k0 = S.get("keep1", 1.0)
                while B.tris > MAX1 and S.get("keep1", 1.0) > 0.1:
                    S["keep1"] = S.get("keep1", 1.0) * 0.94
                    B = sp["gen"](v, lod, atlas)
                S["keep1"] = k0
            V, UV, F, R, G = B.arrays()
            lim = MAX1 if lod else MAX0
            if len(F) > lim:
                raise SystemExit(f"{pid} v{v} lod{lod}: {len(F)} triangles, limit {lim}")
            ao = clump_ao(V, F, sp.get("ao", 0.05), sp.get("ao_k", 0.8), down=False, porous=sp.get("porous", 0.6), ndir=16 if lod else 24)
            if "ao_fix" in sp:
                ao = sp["ao_fix"](V, R, ao)
            mesh_object(f"v{v}" + ("_lod1" if lod else ""), B, mat, ao, sp.get("round", False))
            stats.append(f"{len(F)}")
            if lod == 0:
                hmax = max(hmax, float(V[:, 2].max()))
                spread = max(spread, float(np.ptp(V[:, 0])), float(np.ptp(V[:, 1])))
    os.makedirs(OUT, exist_ok=True)
    path, part = os.path.join(OUT, f"{pid}.glb"), os.path.join(OUT, f"{pid}.{os.getpid()}.part.glb")
    bpy.ops.export_scene.gltf(
        filepath=part, export_format="GLB", export_yup=True, export_apply=False, export_normals=True, export_tangents=False,
        export_image_format="WEBP", export_image_quality=90, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_animations=False, export_skins=False, export_morph=False, export_cameras=False, export_lights=False)
    for k in range(20):                                    # the viewer or another job may be reading the old file
        try:
            os.replace(part, path)
            break
        except PermissionError:
            time.sleep(0.5)
    entry = {"id": pid, "height": round(hmax, 3), "spread": round(spread, 3), "kind": sp["kind"], "covers": sp["covers"]}
    write_index(entry)
    print(f"BUILT {pid} tris {'/'.join(stats)} h {hmax:.3f} spread {spread:.3f} size {os.path.getsize(path)//1024} kB in {time.time()-t0:.1f}s", flush=True)


def write_index(entry):
    p = os.path.join(OUT, "index.json")
    for _ in range(20):
        try:
            cur = json.load(open(p, encoding="utf8")) if os.path.exists(p) else []
            cur = [e for e in cur if e["id"] != entry["id"]] + [entry]
            cur.sort(key=lambda e: e["id"])
            tmp = p + f".{os.getpid()}.tmp"
            json.dump(cur, open(tmp, "w", encoding="utf8"), indent=1)
            os.replace(tmp, p)
            return
        except (PermissionError, json.JSONDecodeError):
            time.sleep(0.3)


if __name__ == "__main__":
    ids = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    for i in ids or species.PLANTS:
        build(i)
