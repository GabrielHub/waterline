"""Re-import every shipped GLB and test it against docs/assets.md.

blender --background --factory-startup --python check.py -- [<id> ...]
"""
import bpy, json, sys
import numpy as np
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
import jobs
from catalog import CATALOG
OUT = HERE.parents[2] / "public" / "assets" / "hardscape"; index = {e["id"]: e for e in json.loads((OUT / "index.json").read_text("utf8"))}; ids = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
bad = 0
for id in ids or index:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=str(OUT / f"{id}.glb")); e = index[id]; msg = []; obs = {o.name: o for o in bpy.data.objects if o.type == "MESH"}
    if set(obs) != {"lod0", "lod1"}: msg.append(f"names {sorted(obs)}")
    if len(bpy.data.materials) != 1: msg.append(f"{len(bpy.data.materials)} materials")
    tris, box = [], []; V0 = None
    for n, cap in (("lod0", 14000), ("lod1", 2500)):
        o = obs[n]; me = o.data; me.calc_loop_triangles(); t = len(me.loop_triangles); tris.append(t); v = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", v); v = v.reshape(-1, 3) @ np.array(o.matrix_world)[:3, :3].T + np.array(o.matrix_world)[:3, 3]; V0 = v if V0 is None else V0; box.append((v.min(0), v.max(0)))
        f = np.empty(t * 3, np.int32); me.loop_triangles.foreach_get("vertices", f); a, b, c = [v[f.reshape(-1, 3)[:, i]].astype(float) for i in range(3)]
        if t > cap: msg.append(f"{n} {t} tris")
        if (np.cross(a, b) * c).sum() <= 0: msg.append(f"{n} inside out")
        _, i = np.unique(np.round(v * 1e6), axis=0, return_inverse=True); _, k = np.unique(np.sort(i.ravel()[f.reshape(-1, 3)], 1), axis=0, return_counts=True); area = (k > 1).sum() * 2 / t
        if area > .01: msg.append(f"{n} {area:.0%} coincident faces")
        if len(me.color_attributes): msg.append(f"{n} vertex colours")
        if len(me.uv_layers) != 1: msg.append(f"{n} {len(me.uv_layers)} uv sets")
        if np.abs(np.array(o.matrix_world) - np.eye(4)).max() > 1e-5: msg.append(f"{n} has a transform")
    lo, hi = box[0]; size = (hi - lo)[[0, 2, 1]]; mid = (lo + hi)[:2] / 2; low = V0[V0[:, 2] < lo[2] + .02]                          # Blender is Z up again after import
    if not -.02 <= lo[2] <= 0: msg.append(f"base at {lo[2]:.4f}")
    if CATALOG[id].get("anchor") == "foot": mid = (low.min(0) + low.max(0))[:2] / 2
    if np.abs(mid).max() > .004: msg.append(f"off centre {mid.round(4)}")
    if np.abs(size - e["size"]).max() > .001: msg.append(f"size {size.round(3)} vs {e['size']}")
    if not .06 <= size.max() <= .47: msg.append(f"longest side {size.max():.3f}")                       # plausible sizes, not a rule of docs/assets.md: a handful of cones to a wide branch
    if max(np.abs(box[0][0] - box[1][0]).max(), np.abs(box[0][1] - box[1][1]).max()) > .012: msg.append("lod1 bounds differ")
    if not 4 <= len(e["colliders"]) <= 14: msg.append(f"{len(e['colliders'])} colliders")
    c = np.array(e["colliders"]); r = c[:, 3:]; blo, bhi = (c[:, :3] - r).min(0), (c[:, :3] + r).max(0)
    if (blo < np.array([lo[0], lo[2], -hi[1]]) - .02).any() or (bhi > np.array([hi[0], hi[2], -lo[1]]) + .02).any(): msg.append("colliders stick out")
    im = {i.name.rsplit("_", 1)[-1]: tuple(i.size) for i in bpy.data.images if i.size[0]}
    if len(im) != 3 or not all(s in ((1024, 1024), (2048, 2048)) for s in im.values()): msg.append(f"images {im}")
    bad += bool(msg); print(f"{'FAIL' if msg else 'ok  '} {id:24s} {tris[0]:6d}/{tris[1]:5d}  {size.round(3)}  base {lo[2]:.4f}  {next(iter(im.values()), (0,))[0]} px  {(OUT / f'{id}.glb').stat().st_size / 1e6:.1f} MB  {len(c)} colliders  {'; '.join(msg)}")
print("checked", len(ids or index), "failed", bad)
