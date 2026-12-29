"""Build the shared tiling materials from the reference plates.

  python assets-src/blender/materials/build_materials.py [ids...] [--jobs 5] [--only-missing]

Reads  assets-src/plates/materials/<id>.png (the two dry leaf plates there are cut-outs for the leaf litter models, not tiles)
Writes public/assets/materials/<id>/{albedo,normal,orm,thumb}.webp and merges public/assets/materials/index.json.
`thumb.webp` is first a flat lit swatch; render_previews.py replaces it with a Cycles render.
"""
import argparse
import json
import os
import sys
import time
import zlib
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

os.environ.setdefault("OMP_NUM_THREADS", "4")
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

from matlib import (blur, even_out, flatten, load_plate, luma, make_tile, normal_map, occlusion, replace, resample, save_data_map, save_webp, to_linear, to_srgb)  # noqa: E402
from recipes import RECIPES, Ctx, lift  # noqa: E402

ROOT = Path(__file__).resolve().parents[3]
PLATES = ROOT / "assets-src/plates/materials"
OUT = ROOT / "public/assets/materials"


def swatch_thumb(alb, nrm, rough, metal):
    """Lit swatch of the middle of the tile, used until the Cycles thumbnail exists."""
    l = np.array([-0.45, 0.55, 0.70])
    l /= np.linalg.norm(l)
    v = np.array([0, 0, 1.0])
    hv = (l + v) / np.linalg.norm(l + v)
    lin = to_linear(alb)
    nd = np.clip(nrm @ l, 0, 1)[..., None]
    a = np.maximum(rough, 0.05)[..., None] ** 2
    nh = np.clip(nrm @ hv, 0, 1)[..., None]
    spec = a * a / (np.pi * (nh * nh * (a * a - 1) + 1) ** 2) * 0.25
    f0 = 0.04 * (1 - metal[..., None]) + lin * metal[..., None]
    out = lin * (1 - metal[..., None]) * (0.35 + 0.9 * nd) + f0 * (np.minimum(spec, 4) + 0.55)
    im = Image.fromarray(np.uint8(to_srgb(out) * 255))
    return im.resize((256, 256), Image.LANCZOS)


def build(mid):
    t0 = time.time()
    r = RECIPES[mid]
    img = load_plate(PLATES / f"{mid}.png")
    s, a, ch = r["flat"]
    if a:
        img = flatten(img, s, a, ch)
    tile, info = make_tile(img, **r["tile"])
    tile = resample(tile)
    if r["even"][1]:
        tile = even_out(tile, *r["even"])
    c = Ctx(tile, r["mpt"], zlib.crc32(mid.encode()) % 100000)
    m = r["fn"](c)
    h = m["h"].astype(np.float32)
    ao = occlusion(h, c.t, m["ao"]) ** 1.1
    alb = m.get("img", tile)
    if m.get("lift"):
        c.img = alb
        alb = lift(c, blur(ao, 0.7), m["lift"])
    # keep dielectric albedo inside the physically plausible range
    lin = to_linear(alb)
    y = luma(lin)[..., None]
    lin = lin * np.minimum(1, 0.88 / np.maximum(y, 1e-4))
    alb = to_srgb(np.maximum(lin, 0.003))
    nrm = normal_map(h, c.t)
    rough = np.clip(m["rough"], 0.04, 1).astype(np.float32)
    metal = np.clip(np.broadcast_to(np.float32(m.get("metal", 0)), rough.shape), 0, 1)
    d = OUT / mid
    d.mkdir(parents=True, exist_ok=True)
    save_webp(d / "albedo.webp", np.uint8(np.clip(alb * 255 + 0.5, 0, 255)), 91)
    # shallow relief is stored steeper and scaled back by normalScale, otherwise 8 bits and WebP turn it into steps
    p99 = np.percentile(np.hypot(nrm[..., 0], nrm[..., 1]) / nrm[..., 2], 99)
    boost = float(np.round(np.clip(0.55 / max(p99, 1e-3), 1, 5) * 2) / 2) if p99 > 0 else 1.0
    enc = nrm / nrm[..., 2:] * np.array([boost, boost, 1], np.float32)
    enc /= np.linalg.norm(enc, axis=-1, keepdims=True)
    # rounding steps in 8 bit levels: what a surface of this gloss hides
    mid_rough = float(np.median(rough))
    ns, rs = (2, 2) if mid_rough < 0.4 else (4, 4) if mid_rough < 0.6 else (6, 6)
    save_data_map(d / "normal.webp", np.uint8(np.clip(np.round(enc * 127.5 + 127.5), 0, 255)), (ns, ns, 2 * ns), 92, 1900)
    orm = np.stack([ao, rough, metal], -1)
    save_data_map(d / "orm.webp", np.uint8(np.clip(np.round(orm * 255), 0, 255)), (8, rs, 8), 90, 600)
    save_webp(d / "thumb.webp", swatch_thumb(alb, nrm, rough, metal), 90)
    mean = to_srgb(to_linear(alb).mean((0, 1)))
    entry = dict(id=mid, name=r["name"], category=r["category"], metersPerTile=r["mpt"], normalScale=round(r["normal"] / boost, 3), clearcoat=r["clearcoat"],
                 swatch="#" + "".join(f"{int(round(v * 255)):02x}" for v in mean))
    slope = np.sqrt(((nrm[..., :2] / nrm[..., 2:]) ** 2).sum(-1).mean())
    rep = dict(tile=info, slope=round(float(slope), 3), rough=[round(float(v), 2) for v in np.percentile(rough, [2, 50, 98])], ao=round(float(ao.mean()), 2),
               metal=round(float(metal.mean()), 2), kb=[(d / f).stat().st_size // 1024 for f in ("albedo.webp", "normal.webp", "orm.webp")], s=round(time.time() - t0, 1))
    return entry, rep


def merge_index(entries):
    p = OUT / "index.json"
    cur = {e["id"]: e for e in (json.loads(p.read_text()) if p.exists() else [])}
    cur.update({e["id"]: e for e in entries})
    order = {k: i for i, k in enumerate(RECIPES)}
    rows = sorted(cur.values(), key=lambda e: order.get(e["id"], 999))
    tmp = p.with_suffix(".tmp")
    tmp.write_text("[\n" + ",\n".join("  " + json.dumps(e) for e in rows) + "\n]\n")
    replace(tmp, p)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--jobs", type=int, default=5)
    ap.add_argument("--only-missing", action="store_true")
    a = ap.parse_args()
    ids = a.ids or list(RECIPES)
    ids = [i for i in ids if (PLATES / f"{i}.png").exists()]
    if a.only_missing:
        ids = [i for i in ids if not (OUT / i / "orm.webp").exists()]
    OUT.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(min(a.jobs, max(1, len(ids)))) as ex:
        jobs = {ex.submit(build, i): i for i in ids}
        for f in as_completed(jobs):
            try:
                e, rep = f.result()
                merge_index([e])
                print(jobs[f], json.dumps(rep), flush=True)
            except Exception as err:  # keep the other materials going
                import traceback
                print("FAILED", jobs[f], repr(err), flush=True)
                traceback.print_exception(err)
