"""Validate the published shared materials.

  python assets-src/blender/materials/check_materials.py [ids...] [--sheet out.png]

Checks file presence and size, index fields, normal map sanity (OpenGL, unit length, no net tilt), plausible albedo, and the seam:
the step across the tile edge is compared with the steps between neighbouring rows / columns inside the decoded tile.
`look at` marks a tile whose edge is among the strongest 1 % of its own lines (often a real feature), `BAD` a real fault.
--sheet writes every tile rolled by half its size, so that the former edges cross in the middle of each picture.
"""
import argparse
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d

OUT = Path(__file__).resolve().parents[3] / "public/assets/materials"
CATEGORIES = {"wood", "stone", "metal", "wall", "floor", "fabric", "ceramic", "substrate"}


def seam(a):
    """Visible step across the tile edge. An eye sees a line when tone jumps the same way over a stretch of the edge, so the 4 texels on
    either side are averaged, smoothed along the edge and compared. Returns (RMS step in 8 bit levels, share of all inner lines with a smaller one)."""
    worst = (0, 0)
    for ax in (0, 1):
        c = np.cumsum(np.concatenate([a, a[:, :8]] if ax else [a, a[:8]], ax), ax)
        c = np.pad(c, [(1, 0) if i == ax else (0, 0) for i in range(3)])
        take = lambda i, j: np.take(c, range(i, j), ax)
        n = a.shape[ax]
        left, right = (take(4, n + 4) - take(0, n)) / 4, (take(8, n + 8) - take(4, n + 4)) / 4
        d = gaussian_filter1d(right - left, 6, axis=1 - ax, mode="wrap") * 255
        s = np.sqrt((d ** 2).mean((1 - ax, 2)))  # s[i] is the step at position i + 4
        edge, inner = s[n - 4], np.delete(s, n - 4)
        worst = max(worst, (float((inner < edge).mean()), float(edge)))
    return worst[1], worst[0]


def check(e):
    bad, look, d = [], [], OUT / e["id"]
    maps = {}
    for f, n in (("albedo", 1024), ("normal", 1024), ("orm", 1024), ("thumb", 256)):
        im = Image.open(d / f"{f}.webp")
        if im.size != (n, n) or im.format != "WEBP":
            bad.append(f"{f} is {im.format} {im.size}")
        maps[f] = np.asarray(im.convert("RGB")).astype(np.float32) / 255
    if e["category"] not in CATEGORIES or not re.fullmatch(r"#[0-9a-f]{6}", e["swatch"]) or not 0.02 < e["metersPerTile"] < 4 or not 0 < e["normalScale"] <= 1.5:
        bad.append("index entry")
    n = maps["normal"] * 2 - 1
    # rows of overhangs all facing one way leave a small mean tilt; 4:2:0 chroma shortens the vectors of the few lossy maps a little
    if abs(np.linalg.norm(n, axis=-1).mean() - 1) > 0.06 or np.abs(n[..., :2].mean((0, 1))).max() > 0.08 or (n[..., 2] < 0.05).mean() > 0.01:
        bad.append("normal map")
    res = []
    for k in ("albedo", "normal", "orm"):
        r, rank = seam(maps[k])
        res.append(f"{k} {r:4.1f} ({rank:.2f})")
        if rank > 0.99 and r > 1:  # may be a real feature that happens to lie on the edge: decide by eye
            look.append(k)
    r = np.percentile(maps["orm"][..., 1], [2, 50, 98])
    kb = sum((d / f"{f}.webp").stat().st_size for f in ("albedo", "normal", "orm")) // 1024
    print(f"{e['id']:22s} {'BAD ' + '; '.join(bad) if bad else 'look at ' + ' '.join(look) if look else 'ok':16s} seam {'  '.join(res)}  rough {r[0]:.2f} {r[1]:.2f} {r[2]:.2f}  metal {maps['orm'][..., 2].mean():.2f}  {kb} kB")
    return not bad, maps["albedo"]


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*")
    ap.add_argument("--sheet")
    a = ap.parse_args()
    rows = [e for e in json.loads((OUT / "index.json").read_text()) if not a.ids or e["id"] in a.ids]
    good, tiles = zip(*(check(e) for e in rows))
    print(f"{sum(good)} of {len(rows)} ok; folders without an index entry:", {p.name for p in OUT.iterdir() if p.is_dir()} - {e["id"] for e in rows} if not a.ids else "-")
    if a.sheet:
        w, s = 4, 760
        im = Image.new("RGB", (w * s, -(-len(rows) // w) * s))
        for i, t in enumerate(tiles):
            t = np.roll(t, (512, 512), (0, 1))
            im.paste(Image.fromarray(np.uint8(t * 255)).crop((136, 136, 888, 888)), (i % w * s, i // w * s))
        im.save(a.sheet)
