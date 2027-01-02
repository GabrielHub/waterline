"""Builds decor assets. blender --background --factory-startup --python build.py -- <id> [<id> ...] [--high] [--views az:el[:zoom[:x/y/z]],...]
--check re-imports, tests and renders each export in the same process.
--high renders the high poly straight away for lookdev and skips baking; --shape does the same as an untextured clay render."""
import importlib, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
import pipeline as pl
import studio

MODULES = ["a_marble", "a_stone", "a_clay", "a_metal", "a_wood", "a_misc", "a_store", "a_hides"]


def registry():
    r = {}
    for m in MODULES:
        if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), m + ".py")):
            r.update(importlib.import_module(m).ASSETS)
    return r


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:]
    shape = "--shape" in argv; high = "--high" in argv or shape; views = "25:14,-60:10"; ids = []; it = iter(argv)
    for a in it:
        if a == "--views": views = next(it)
        elif not a.startswith("--"): ids.append(a)
    reg = registry()
    for ident in (ids if ids != ["all"] else list(reg)):
        bpy.ops.wm.read_factory_settings(use_empty=True); pl.gpu()
        fn, info = reg[ident]
        parts = fn(); opts = dict(info.get("opts", {}))
        if high:
            pl.ship(ident, parts, info, high_only=True)
            V = np.concatenate([p.m.V for p in parts]); lo, hi = V.min(0), V.max(0)
            pl.log("size", (hi - lo).round(3).tolist(), "lo", lo.round(4).tolist(), "hi", hi.round(4).tolist())
            cam = studio.setup(lo, hi, samples=40, res=(900, 720))
            if shape:
                studio.clay()
            for k, v in enumerate(views.split(",")):
                q = v.split(":"); t = [float(x) for x in q[3].split("/")] if len(q) > 3 else None
                studio.shoot(cam, lo, hi, float(q[0]), float(q[1]), f"{pl.WORK}/{ident}_h{k}.jpg", float(q[2]) if len(q) > 2 else 1.0, t)
            pl.log("high preview done")
        else:
            pl.ship(ident, parts, info, **opts)
            if "--check" in argv:
                import preview
                del parts; preview.check(ident); preview.check(ident, "25:14", "lod1")
