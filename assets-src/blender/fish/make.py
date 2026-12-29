"""One command for the fish pipeline (system Python).

  python make.py <id> [<id> ...] [--no-preview] [--preview-only] [--prep-only] [--views side,tq,front,rear,top,head] [--jobs 4] [--size 1000] [--samples 40] [--device optix|cpu]

prep (textures, geometry) -> Blender export -> check of the GLB -> cutout + index entry -> Cycles preview sheet.
"""
import json
import os
import shutil
import struct
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
WORK = ROOT / "assets-src/renders/fish"
DEST = Path(os.environ.get("FISH_DEST") or ROOT / "public/assets/fish")  # FISH_DEST: trial export elsewhere
BLENDER = os.environ.get("BLENDER", "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe")
QUEUE = [] if os.environ.get("FISH_IN_SLOT") else ["node", str(HERE.parent / "slot.mjs"), "--limit", os.environ.get("FISH_LIMIT", "480"), "--"]  # shared queue for heavy jobs, see slot.mjs; FISH_IN_SLOT=1: this process already runs inside a slot


def sh(cmd, tag, keep):
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=HERE)
    out = r.stdout + r.stderr
    for line in out.splitlines():
        if line.startswith(keep):
            print(line, flush=True)
    if r.returncode or "Traceback" in out or "Error:" in out:
        print(out[-4000:])
        raise SystemExit(f"{tag} failed")


def blender(script, *args, keep=()):
    sh([*QUEUE, BLENDER, "--background", "--factory-startup", "--python-exit-code", "3", "--python", str(HERE / script), "--", *args], script, keep)


def index(ids):
    """Read-modify-write under a lock file: several agents share this index."""
    lock, path = DEST / ".index.lock", DEST / "index.json"
    for _ in range(300):
        try:
            os.close(os.open(lock, os.O_CREAT | os.O_EXCL))
            break
        except (FileExistsError, PermissionError):
            if lock.exists() and time.time() - lock.stat().st_mtime > 30:
                lock.unlink(missing_ok=True)
            time.sleep(.1)
    try:
        rows = json.loads(path.read_text()) if path.exists() else []
        new = {i: json.loads((WORK / i / "meta.json").read_text()) for i in ids}
        rows = sorted([r for r in rows if r["id"] not in new] + list(new.values()), key=lambda r: r["id"])
        tmp = path.with_suffix(f".{os.getpid()}.tmp")
        tmp.write_text("[\n" + ",\n".join("  " + json.dumps(r) for r in rows) + "\n]\n")
        os.replace(tmp, path)
    finally:
        lock.unlink(missing_ok=True)


def check(id_):
    """Validate the shipped GLB against docs/assets.md without Blender."""
    import io
    import numpy as np
    from PIL import Image
    b = (DEST / f"{id_}.glb").read_bytes()
    n = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + n])
    data = b[28 + n:]
    T = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
    W = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)

    def acc(i):
        a = g["accessors"][i]
        v = g["bufferViews"][a["bufferView"]]
        w, t = W[a["type"]], np.dtype(T[a["componentType"]])
        o = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        x = np.frombuffer(data, t, a["count"] * w, o).reshape(-1, w).astype(float)
        return x / np.iinfo(t).max if a.get("normalized") else x

    names, tris, bad, P, C = {m["name"]: m for m in g["meshes"]}, {}, [], {}, {}
    if sorted(names) != ["body", "fins"] or sorted(m["name"] for m in g["materials"]) != ["body", "fins"]:
        bad.append("mesh or material names")
    for k, m in names.items():
        p = m["primitives"][0]
        if len(m["primitives"]) != 1 or "COLOR_0" not in p["attributes"]:
            bad.append(f"{k}: primitives or COLOR_0")
        P[k], C[k] = acc(p["attributes"]["POSITION"]), acc(p["attributes"]["COLOR_0"])
        if g["accessors"][p["attributes"]["COLOR_0"]]["componentType"] == 5121:
            bad.append(f"{k}: COLOR_0 is 8 bit")
        tris[k] = g["accessors"][p["indices"]]["count"] // 3
    A = np.vstack(list(P.values()))
    lo, hi = A.min(0), A.max(0)
    if abs(lo[0] + .5) > .02 or abs(P["body"][:, 0].max() - .5) > .01:  # whiskers may reach past the snout
        bad.append(f"x range {lo[0]:.3f}..{hi[0]:.3f}")
    if np.abs(C["body"][:, 1]).max() > 0 or C["fins"][:, 1].max() < .9:
        bad.append("flexibility channel")
    for k in P:
        if np.abs(C[k][:, 0] - np.clip(.5 - P[k][:, 0], 0, 1)).max() > .01:
            bad.append(f"{k}: R channel is not the position along the body")
    parts = sorted({int(round(v * 10)) for k in C for v in C[k][:, 2]})
    if not {0, 1} <= set(parts) or len(parts) < 4:
        bad.append(f"parts {parts}")
    if not 1500 <= tris["body"] <= 3000 or not 400 <= tris["fins"] <= 1520:
        bad.append(f"triangles {tris}")
    img = []
    for i in g["images"]:
        v = g["bufferViews"][i["bufferView"]]
        im = Image.open(io.BytesIO(data[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]))
        img.append(f"{i['name']} {im.format} {im.size[0]}x{im.size[1]} {im.mode}")
    fm = next(m for m in g["materials"] if m["name"] == "fins")
    if fm.get("alphaMode") != "BLEND" or not fm.get("doubleSided"):
        bad.append("fins material alpha or sidedness")
    print(f"CHECK {id_}: {'OK' if not bad else 'PROBLEMS ' + '; '.join(bad)} | tris {tris} | y {lo[1]:.3f}..{hi[1]:.3f} z {lo[2]:.3f}..{hi[2]:.3f} | parts {parts} | {', '.join(img)} | {len(b) // 1024} KB")
    return not bad


def main():
    sys.stdout.reconfigure(line_buffering=True)
    a = sys.argv[1:]
    flag = lambda f: f in a and (a.remove(f) or True)
    val = lambda f, d: (lambda i: (a.pop(i), a.pop(i))[1])(a.index(f)) if f in a else d
    nop, only, prep_only = flag("--no-preview"), flag("--preview-only"), flag("--prep-only")
    views, jobs, size = val("--views", "side,tq,front,rear,top,head"), int(val("--jobs", "4")), val("--size", "1000")
    device, samples = val("--device", "optix"), val("--samples", "40")
    ids = a
    if not ids:
        raise SystemExit(__doc__)
    if not only:
        with ThreadPoolExecutor(jobs) as ex:
            list(ex.map(lambda i: sh([sys.executable, "prep.py", i], f"prep {i}", (i,)), ids))
        if prep_only:
            return
        blender("build_fish.py", *ids, keep=("BUILT",))
        ok = all([check(i) for i in ids])
        for i in ids:
            shutil.copyfile(WORK / i / "cutout.webp", DEST / f"{i}.webp")
        index(ids)
        if not ok:
            print("Fix the problems above.")
    if not nop:
        from sheet import sheet
        blender("preview.py", "--size", size, "--views", views, "--device", device, "--samples", samples, *ids, keep=("RENDERED",))
        for i in ids:
            print("SHEET", sheet(i, tuple(views.split(","))))


if __name__ == "__main__":
    main()
