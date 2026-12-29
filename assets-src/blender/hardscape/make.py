"""Build hardscape assets from start to finish: sculpt, low-poly and charts, bake, GLB, index entry, preview.

python make.py <id> [<id> ...] [--from sculpt|low|bake|preview] [--to ...] [--size 1000] [--spp 128] [--views 0,1,2] [--limit 1400]
The ids share one turn in the queue (../slot.mjs); each stage runs all of them in one process, which saves start-up and
compile time. Previews are Cycles renders of the shipped GLB, joined in assets-src/renders/hardscape/<id>_q.png.
Set HS_CACHE to choose the scratch folder.
"""
import os, subprocess, sys, time
from pathlib import Path
HERE = Path(__file__).resolve().parent; BLENDER = os.environ.get("BLENDER", "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe"); STAGES = ["sculpt", "low", "bake", "preview"]
NOISE = ("Fra:", "Saved:", "Time:", "Blender 5", "INFO", "render  ", "Read prefs", "Deprecat", "use_nodes")


def module(id):
    for m in ("rocks", "woods", "botanicals"):
        if f'"{id}":' in (HERE / f"{m}.py").read_text("utf8"): return m
    raise SystemExit(f"unknown asset {id}")


def blender(script, *args):
    p = subprocess.Popen([BLENDER, "--background", "--factory-startup", "--python-exit-code", "1", "--python", str(HERE / script), "--", *args], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
    for l in p.stdout:
        if l.strip() and not any(k in l for k in NOISE): print(l.rstrip(), flush=True)
    if p.wait(): raise SystemExit(p.returncode)


def build(ids, a, b, preview):
    py = lambda *x: subprocess.run([sys.executable, *x], cwd=HERE, check=True); go = lambda s: a <= STAGES.index(s) <= b
    if go("sculpt"):
        for m in ("rocks", "woods", "botanicals"):
            if own := [i for i in ids if module(i) == m]: py(f"{m}.py", *own)
    if go("low"): blender("lowpoly.py", *ids)
    if go("bake"): py("bake.py", *ids)
    if go("preview"): blender("preview.py", *ids, *preview, "--join")


if __name__ == "__main__":
    a = sys.argv[1:]; inside = "--inside" in a; a = [x for x in a if x != "--inside"]; opt = {a[i][2:]: a[i + 1] for i in range(len(a) - 1) if a[i].startswith("--")}; ids = [x for i, x in enumerate(a) if not x.startswith("--") and (i == 0 or not a[i - 1].startswith("--"))]
    if inside: build(ids, STAGES.index(opt.get("from", "sculpt")), STAGES.index(opt.get("to", "preview")), [y for k in ("size", "spp", "views", "lod") if k in opt for y in (f"--{k}", opt[k])]); sys.exit()
    t = time.time(); r = subprocess.run(["node", str(HERE.parent / "slot.mjs"), "--limit", opt.get("limit", "1400"), "--", sys.executable, str(HERE / "make.py"), "--inside", *a])
    print(f"== {' '.join(ids)}: {'done' if r.returncode == 0 else f'FAILED {r.returncode}'} {time.strftime('%H:%M:%S')} after {time.time() - t:.0f} s", flush=True); sys.exit(r.returncode)
