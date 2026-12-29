"""Blender stage (CPU only): decimate the sculpt to lod0 and lod1, cut charts, unwrap (pack.py packs the shared atlas).

blender --background --factory-startup --python lowpoly.py -- <id> [<id> ...]
"""
import bpy, os, sys, tempfile
import numpy as np
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
import charts, jobs
from catalog import CATALOG, TRIS
CACHE = Path(os.environ.get("HS_CACHE", Path(tempfile.gettempdir()) / "aquarium-hardscape")); C = bpy.context


def mesh_obj(name, v, f):
    me = bpy.data.meshes.new(name); me.vertices.add(len(v)); me.vertices.foreach_set("co", v.astype(np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set("vertex_index", f.astype(np.int32).ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(0, f.size, 3, dtype=np.int32))
    me.update(calc_edges=True); me.validate(); o = bpy.data.objects.new(name, me); C.collection.objects.link(o); return o


def decimate(o, tris):
    for _ in range(4):                                       # one pass can stop early on pinched topology
        if len(o.data.polygons) <= tris: return
        m = o.modifiers.new("d", "DECIMATE"); m.ratio = tris / len(o.data.polygons) * .998; m.use_collapse_triangulate = True
        bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); C.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier="d")


def uv_area(o):
    me = o.data; uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].uv.foreach_get("vector", uv); uv = uv.reshape(-1, 3, 2)
    a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; ar = np.empty(len(me.polygons), np.float32); me.polygons.foreach_get("area", ar)
    return np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum() / 2, ar.sum()


def hidden(c, n):
    """Undersides that rest in the substrate."""
    return np.clip((.03 - c[:, 2]) / .03, 0, 1) * np.clip((-n[:, 2] - .15) / .5, 0, 1)


def run(id):
    print(id); bpy.ops.wm.read_factory_settings(use_empty=True); z = np.load(CACHE / f"{id}.npz"); spec = CATALOG[id]
    if "lv" not in z.files: return print("  low-poly comes from the sculpt script")
    tris = spec.get("tris", TRIS)
    a = mesh_obj("lod0", z["lv"], z["lf"]); decimate(a, tris[0])
    b = a.copy(); b.data = a.data.copy(); b.name = "lod1"; C.collection.objects.link(b); decimate(b, tris[1])
    for i, (o, share, n) in enumerate(((a, 1.0, spec.get("charts", 60)), (b, .13, spec.get("charts1", 24)))):
        charts.unwrap(o, n, hidden); u, s = uv_area(o)
        l = o.data.uv_layers[0].uv; uv = np.empty(len(l) * 2, np.float32); l.foreach_get("vector", uv); l.foreach_set("vector", uv * np.sqrt(share * s / u))
        o.data.attributes.new("lod", "INT", "FACE").data.foreach_set("value", np.full(len(o.data.polygons), i, np.int32))
    bpy.ops.object.select_all(action="DESELECT"); a.select_set(True); b.select_set(True); C.view_layer.objects.active = a; bpy.ops.object.join()
    charts.report(a); me = a.data; nv, nf = len(me.vertices), len(me.polygons)
    v = np.empty(nv * 3, np.float32); me.vertices.foreach_get("co", v); f = np.empty(nf * 3, np.int32); me.loops.foreach_get("vertex_index", f)
    uv = np.empty(nf * 6, np.float32); me.uv_layers[0].uv.foreach_get("vector", uv)
    lod = np.empty(nf, np.int32); me.attributes["lod"].data.foreach_get("value", lod); ch = np.empty(nf, np.int32); me.attributes["chart"].data.foreach_get("value", ch)
    np.savez(CACHE / f"{id}_low.npz", v=v.reshape(-1, 3), f=f.reshape(-1, 3), uv=uv.reshape(-1, 3, 2), lod=lod, chart=ch + lod * 100000)


if __name__ == "__main__":
    for i in sys.argv[sys.argv.index("--") + 1:]: run(i)
