"""Builds plant GLBs. blender --background --factory-startup --python build.py -- <id>[,<id>]|all"""
import json
import os
import sys
import time
import zlib
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from geo import ROOT, Atlas, Merged, occlude, transfer_ao
import glb
from species import BUILD
from covers import META

OUT = ROOT / "public/assets/plants"
MAX0, MAX1 = 7000, 1400


def fit(plant, lod, cap):
    """Generates a LOD and lowers the leaf row count if it is over the triangle cap."""
    while True:
        m = Merged(plant.parts(lod))
        if len(m.tri) <= cap:
            return m
        nr, nc, pr, ps, u = plant.res[lod]
        res = list(plant.res)
        if nr > (4 if lod == 0 else 3):
            res[lod] = (nr - 1, nc, pr, ps, u)
        elif pr > 0:
            res[lod] = (nr, nc, pr - 1, ps, u)
        elif nc > 3:
            res[lod] = (nr, nc - 2, pr, ps, u)
        elif lod == 1 and len(plant.leaves) > 40:  # far away, a few inner leaves are not missed
            small = sorted(plant.leaves, key=lambda l: l.length)[: max(1, len(plant.leaves) // 25)]
            plant.clump.leaves = [l for l in plant.leaves if l not in small]
        else:
            print(f"Error: cannot fit {len(m.tri)} triangles in {cap}")
            raise SystemExit(1)
        plant.res = tuple(res)


def update_index(entry):
    p = OUT / "index.json"
    for _ in range(20):
        try:
            data = json.loads(p.read_text(encoding="utf8")) if p.exists() else []
            data = [e for e in data if e["id"] != entry["id"]] + [entry]
            tmp = p.with_suffix(f".leafy{os.getpid()}.tmp")
            tmp.write_text(json.dumps(sorted(data, key=lambda e: e["id"]), indent=1, ensure_ascii=False), encoding="utf8")
            os.replace(tmp, p)
            return
        except (json.JSONDecodeError, PermissionError):
            time.sleep(0.2)
    raise SystemExit("index.json busy")


def build(sid):
    t = time.time()
    at = Atlas(sid)
    meshes = {}
    stats = []
    for k in range(3):
        rng = np.random.default_rng(zlib.crc32(f"{sid}#{k}".encode()))
        pl = BUILD[sid](at, rng, k)
        hi = fit(pl, 0, MAX0)
        reach = max(np.ptp(hi.pos[:, 0]), np.ptp(hi.pos[:, 1]), np.ptp(hi.pos[:, 2])) * 0.45
        occlude(hi, reach)
        lo = fit(pl, 1, MAX1)
        transfer_ao(hi, lo)
        if META[sid][0] == "epiphyte":  # the origin sits between the rhizome and the middle of the canopy
            c = (hi.pos[:, :2].min(0) + hi.pos[:, :2].max(0)) / 4
            hi.pos[:, :2] -= c
            lo.pos[:, :2] -= c
        meshes[f"v{k}"], meshes[f"v{k}_lod1"] = hi, lo
        stats.append(f"v{k}: {len(pl.leaves)} leaves {len(hi.tri)}/{len(lo.tri)} tris res {pl.res[0][:3]}/{pl.res[1][:3]}")
    order = [f"v{k}" for k in range(3)] + [f"v{k}_lod1" for k in range(3)]
    tex = {n: (at.dir / f"{n}.webp").read_bytes() for n in ("base", "normal", "orm")}
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{sid}.glb"
    glb.write(path, {n: meshes[n] for n in order}, tex)
    h = float(np.mean([meshes[f"v{k}"].pos[:, 2].max() for k in range(3)]))
    s = float(np.mean([max(np.ptp(meshes[f"v{k}"].pos[:, 0]), np.ptp(meshes[f"v{k}"].pos[:, 1])) for k in range(3)]))
    kind, covers = META[sid]
    update_index({"id": sid, "height": round(h, 3), "spread": round(s, 3), "kind": kind, "covers": covers})
    print(f"BUILT {sid} {path.stat().st_size // 1024} KB h={h:.3f} s={s:.3f} {time.time() - t:.0f}s")
    for q in stats:
        print("  ", q)


a = sys.argv[sys.argv.index("--") + 1:]
for s in (list(BUILD) if a[0] == "all" else a[0].split(",")):
    build(s)
