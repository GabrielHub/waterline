"""Rebuilds only the LOD1 mesh of shipped GLBs (LOD0, atlas and bakes stay as they are).
blender --background --factory-startup --python relod.py -- <id> [<id> ...] [--check]   Needs the baked PNGs in assets-src/renders/decor/<id>/."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import pipeline as pl

for ident in [a for a in sys.argv[sys.argv.index("--") + 1:] if not a.startswith("--")]:
    glb = f"{pl.OUT}/{ident}.glb"; paths = {k: f"{pl.WORK}/{ident}/{k.lower()}.png" for k in ("COLOR", "ORM", "NORMAL")}
    if any(not os.path.exists(p) or os.path.getmtime(p) > os.path.getmtime(glb) for p in paths.values()):
        pl.log(ident, "PROBLEM: the bakes do not belong to this GLB"); continue
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=glb)
    low = bpy.data.objects["lod0"]; old = bpy.data.objects["lod1"]; bpy.data.objects.remove(old)
    for x in list(bpy.data.meshes) + list(bpy.data.materials) + list(bpy.data.images):
        if x != low.data and (x.users == 0 or not isinstance(x, bpy.types.Mesh)): bpy.data.batch_remove([x])
    low.data.name = "lod0"; low.data.materials.clear(); low.data.materials.append(pl.final_material(paths, ident))
    V = pl.from_object(low).V; l1 = pl.make_lod1(low, 2400, float(np.linalg.norm(V.max(0) - V.min(0)))); pl.export(ident, low, l1)
    if "--check" in sys.argv:
        import preview
        preview.check(ident, "25:14", "lod1")
