"""blender --background --factory-startup --python build.py -- id [id ...] [--ss 1] [--px 2048] [--samples 100] [--no-index] [--direct [--first]] [--count [--parts]]
Environment: EQ_DEVICE=CPU, EQ_THREADS=8."""
import importlib
import os
import sys
import traceback
import bpy

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import geo, look, pipe
MODS = ["heat_air", "filters", "co2_tools", "lamps"]


def registry():
    r = {}
    for m in MODS:
        if os.path.exists(os.path.join(HERE, m + ".py")):
            mod = importlib.import_module(m)
            for k, f in vars(mod).items():
                if callable(f) and getattr(f, "__module__", "") == m and "lod" in getattr(f, "__code__", f).co_varnames[:1]: r[k.replace("_", "-")] = f
    return r


def run(id, fn, ss, px, index, k):
    bpy.ops.wm.read_factory_settings(use_empty=True); look.LOOKS.clear()
    bpy.ops.preferences.addon_enable(module="cycles") if "cycles" not in bpy.context.preferences.addons else None
    a = None; note = []
    for lod, start, budget in ((0, 1.0, 13900), (1, 0.34, 2450)):
        f = start
        while True:
            geo.Q.f = f
            if a: a.lod = lod
            a = fn(lod, a)
            n = sum(geo.tris(o) for o in a.parts[lod])
            low = 0.58 if lod == 0 else 0.12
            if n <= budget or f <= low: break
            f = max(low, f * max(0.86, min(0.97, (budget / n) ** 0.6)))
            for o in a.parts[lod] + (a.cable if lod == 0 else []): bpy.data.objects.remove(o)
            a.parts[lod] = []
            if lod == 0: a = None
        note.append(f"lod{lod}: {n} tris at quality {f:.2f}")
    print(id, *note, flush=True)
    for q, v in list(a.images.items()): a.images[q] = v if os.path.isabs(v) else os.path.join(HERE, "decals", v)
    if px: a.px = px
    if '--count' in sys.argv:
        for lod in (0, 1):
            if '--parts' in sys.argv: print("  lod%d" % lod, sorted(((geo.tris(o), (o.data.materials[0].name if o.data.materials and o.data.materials[0] else o["role"])) for o in a.parts[lod]), reverse=True)[:16], flush=True)
        return
    if DIRECT: return direct(a)
    pipe.build(a, ss=ss, save_index=index, k=k)


DIRECT = "--direct" in sys.argv


def direct(a):
    """Quick look at the unbaked model with its procedural looks."""
    import preview
    from mathutils import Matrix, Vector
    for o in a.parts[1]: bpy.data.objects.remove(o)
    print("DIRECT", a.id, "tris", sum(geo.tris(o) for o in a.parts[0]), "cable", sum(geo.tris(o) for o in a.cable), flush=True)
    for o in a.parts[0] + a.cable:
        if o["role"] != "body": o.data.materials.clear(); o.data.materials.append(preview.quick(a, o["role"]))
        pipe.finish_normals(o)
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; pipe.gpu(sc)
    lo, hi = preview.bounds(a.parts[0]); preview.stage(sc, lo, hi)
    for v in (preview.VIEWS.get(a.id) or [["hero", 30, 20, None, None, 1.0]]):
        if "--first" in sys.argv and v != (preview.VIEWS.get(a.id) or [v])[0]: continue
        preview.camera(sc, v[1], v[2], Vector((v[3][0], -v[3][2], v[3][1])) - a.shift if v[3] else (lo + hi) / 2, v[4] or max(hi - lo) * 1.18, 640, v[5])
        preview.render(sc, os.path.join(preview.REN, f"direct_{a.id}_{v[0]}.png"), 32); print("  view", v[0], flush=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    opt = lambda n, d: int(args[args.index(n) + 1]) if n in args else d
    ss, px = opt("--ss", 1), opt("--px", 0); reg = registry()
    ids = [x for x in args if x in reg] or (list(reg) if "all" in args else [])
    print("registry:", ", ".join(reg))
    for i in ids:
        try: run(i, reg[i], ss, px, "--no-index" not in args, opt("--samples", 100) / 100)
        except Exception: traceback.print_exc(); print("FAILED", i, flush=True)
