"""Re-imports shipped GLBs, checks them against the asset contract and renders them.
blender --background --factory-startup --python preview.py -- <id> [<id> ...] [--views az:el[:zoom[:x,y,z]],...] [--lod1] [--size 1000x800]"""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from pipeline import OUT, WORK, gpu, from_object, log
import studio

def check(ident, views="25:14,-60:10", lod="lod0", res=(1000, 800)):
    """Re-import one GLB, print its problems, render the views."""
    index = {e["id"]: e for e in json.load(open(f"{OUT}/index.json", encoding="utf8"))}
    bpy.ops.wm.read_factory_settings(use_empty=True); gpu()
    bpy.ops.import_scene.gltf(filepath=f"{OUT}/{ident}.glb")
    obs = {o.name: o for o in bpy.data.objects if o.type == "MESH"}
    prob = []
    if set(obs) != {"lod0", "lod1"}: prob.append(f"names {sorted(obs)}")
    for n, lim in (("lod0", 14000), ("lod1", 2500)):
        k = len(obs[n].data.polygons)
        if k > lim: prob.append(f"{n} {k} tris")
        if len(obs[n].data.uv_layers) != 1: prob.append(f"{n} uv sets")
        if max(abs(x - 1) for x in obs[n].scale) > 1e-5 or obs[n].location.length > 1e-6: prob.append(f"{n} transform")
    m = from_object(obs["lod0"]); lo, hi = m.V.min(0), m.V.max(0)
    if lo[2] > -0.002: prob.append(f"base at {lo[2]:.4f}")
    if abs((lo[0] + hi[0]) / 2) > 0.12 * (hi[0] - lo[0]) or abs((lo[1] + hi[1]) / 2) > 0.12 * (hi[1] - lo[1]): prob.append(f"off centre {(lo + hi) / 2}")
    if m.volume() < 0: prob.append("inside out")
    e = index[ident]; sz = hi - lo
    if max(abs(e["size"][i] - sz[j]) for i, j in ((0, 0), (1, 2), (2, 1))) > 0.002: prob.append(f"index size {e['size']} vs {sz}")
    if not 4 <= len(e["colliders"]) <= 14: prob.append("collider count")
    if len(bpy.data.materials) != 1: prob.append(f"materials {len(bpy.data.materials)}")
    ims = {i.name: tuple(i.size) for i in bpy.data.images if i.size[0]}
    if len(ims) != 3: prob.append(f"images {ims}")
    log(ident, "OK" if not prob else "PROBLEMS " + "; ".join(prob), "| tris", len(obs["lod0"].data.polygons), len(obs["lod1"].data.polygons), "| size", np.round(sz, 3).tolist(),
        "| base", round(float(lo[2]), 4), "| tex", sorted(set(ims.values())), "|", os.path.getsize(f"{OUT}/{ident}.glb") // 1024, "KB")
    if views == "none":
        return
    for n, o in obs.items():
        o.hide_render = n != lod
    cam = studio.setup(lo, hi, res=res)
    for k, v in enumerate(views.split(",")):
        q = v.split(":")
        t = [float(x) for x in q[3].split("/")] if len(q) > 3 else None
        studio.shoot(cam, lo, hi, float(q[0]), float(q[1]), f"{WORK}/{ident}_{lod if lod != 'lod0' else 'v'}{k}.jpg", float(q[2]) if len(q) > 2 else 1.0, t)


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:]
    views, lod, res, ids = "25:14,-60:10", "lod0", (1000, 800), []
    it = iter(argv)
    for a in it:
        if a == "--views": views = next(it)
        elif a == "--lod1": lod = "lod1"
        elif a == "--size": res = tuple(int(x) for x in next(it).split("x"))
        else: ids.append(a)
    for ident in ids:
        check(ident, views, lod, res)
