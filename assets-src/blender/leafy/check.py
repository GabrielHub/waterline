"""Re-imports shipped GLBs and prints axes, sizes, names, triangle counts, vertex colours and texture sizes.
blender --background --factory-startup --python check.py -- <id>[,<id>]|all"""
import json
import struct
import sys
from pathlib import Path
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
D = ROOT / "public/assets/plants"
sys.path.insert(0, str(Path(__file__).parent))
from covers import META

a = sys.argv[sys.argv.index("--") + 1:]
index = {e["id"]: e for e in json.loads((D / "index.json").read_text(encoding="utf8"))}
bad = 0
for sid in (list(META) if a[0] == "all" else a[0].split(",")):
    f = D / f"{sid}.glb"
    raw = f.read_bytes()
    n = struct.unpack("<I", raw[12:16])[0]
    doc = json.loads(raw[20:20 + n])
    err = []
    names = sorted(m["name"] for m in doc["meshes"])
    if names != sorted(["v0", "v1", "v2", "v0_lod1", "v1_lod1", "v2_lod1"]):
        err.append(f"names {names}")
    if [m["name"] for m in doc["materials"]] != ["leaf"]:
        err.append("materials")
    ymax = max(doc["accessors"][m["primitives"][0]["attributes"]["POSITION"]]["max"][1] for m in doc["meshes"])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(f))
    rows = []
    for o in sorted((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: o.name):
        me = o.data
        me.calc_loop_triangles()
        tris = len(me.loop_triangles)
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        ca = me.color_attributes[0]
        buf = np.empty(len(ca.data) * 4, np.float32)
        ca.data.foreach_get("color", buf)
        c = buf.reshape(-1, 4)
        nr = np.array([l.vector for l in me.corner_normals]) if len(me.corner_normals) else np.zeros((1, 3))
        cap = 1400 if o.name.endswith("lod1") else 7000
        if tris > cap:
            err.append(f"{o.name} tris {tris}")
        if not np.isfinite(co).all() or abs(np.linalg.norm(nr, axis=1) - 1).max() > 0.02:
            err.append(f"{o.name} bad normals or positions")
        if c[:, 0].min() > 0.02 or c[:, 0].max() < 0.9 or c[:, 3].min() < 0.99:
            err.append(f"{o.name} colours R {c[:, 0].min():.2f}..{c[:, 0].max():.2f}")
        base = np.abs(co[co[:, 2] < 0.01][:, :2].mean(0)).max() if (co[:, 2] < 0.01).any() else 9
        rows.append(f"  {o.name:8s} {tris:5d} tris  x[{co[:, 0].min():.3f},{co[:, 0].max():.3f}] up[{co[:, 2].min():.3f},{co[:, 2].max():.3f}] "
                    f"R {c[:, 0].min():.2f}-{c[:, 0].max():.2f} G#{len(np.unique(c[:, 1].round(3)))} B {c[:, 2].min():.2f}/{c[:, 2].mean():.2f}/{c[:, 2].max():.2f} base off {base:.3f}")
    im = " ".join(f"{i.name}:{i.size[0]}x{i.size[1]}" for i in bpy.data.images if i.size[0])
    if sid not in index:
        err.append("not in index")
    bad += bool(err)
    print(f"CHECK {sid} {len(raw) // 1024} KB up max {ymax:.3f} | {im} | {'OK' if not err else err}")
    print("\n".join(rows))
print("CHECK_DONE bad:", bad)
