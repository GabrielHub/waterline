"""Turns raw reference plates into tileable albedo + height pairs for the decor shaders.
Usage: python prep_plates.py [id ...]     (system Python: numpy, scipy, Pillow)
Output: assets-src/renders/decor/_tex/<id>_{a,h}.png  (cache, not shipped)"""
import sys, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
SRC = os.path.join(ROOT, "assets-src/plates/materials")
OUT = os.path.join(ROOT, "assets-src/renders/decor/_tex")
IDS = ["carrara-marble", "travertine", "terracotta", "aged-brass", "verdigris-bronze", "reclaimed-pine", "oak", "mossy-stone",
       "sandstone", "river-stone", "seiryu-stone", "slate", "driftwood", "concrete", "rusted-iron", "celadon-glaze", "coconut-shell",
       "algae-film", "mahogany-antique", "natural-sand", "lava-rock", "blackened-steel"]
# How strongly slow brightness drift is removed, and the high-pass radius (px) used for the height map.
FLAT = {"carrara-marble": 0.35, "travertine": 0.4}
HP = {"carrara-marble": 10, "travertine": 30, "aged-brass": 12, "celadon-glaze": 10}


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def tile(a, w=0.10, seed=1):
    """Make a texture periodic by rolling it half a period and healing the seam with the unrolled image."""
    n = a.shape[0]
    rng = np.random.default_rng(seed)
    for ax in (1, 0):
        r = np.roll(a, n // 2, axis=ax)
        wob = gaussian_filter(rng.normal(size=(n, n)), 14, mode="wrap")
        wob = wob / np.abs(wob).max() * 0.05
        t = np.abs(np.linspace(-0.5, 0.5, n, endpoint=False))
        t = t[None, :] if ax == 1 else t[:, None]
        m = smooth((w - (t + wob)) / (w * 0.6))
        edge = smooth((0.5 - t) / 0.08)  # never touch the outer border
        m = (m * edge)[..., None]
        a = r * (1 - m) + a * m
    return a


def run(i):
    p = f"{SRC}/{i}.png"
    if not os.path.exists(p):
        return False
    o = f"{OUT}/{i}_a.png"
    if os.path.exists(o) and os.path.getmtime(o) > os.path.getmtime(p):
        return True
    a = np.asarray(Image.open(p).convert("RGB").resize((1024, 1024), Image.LANCZOS), np.float32) / 255
    a = tile(a)
    lo = np.stack([gaussian_filter(a[..., c], 110, mode="wrap") for c in range(3)], -1)
    a = np.clip(a * (lo.mean((0, 1), keepdims=True) / np.maximum(lo, 0.02)) ** FLAT.get(i, 0.7), 0, 1)
    L = a @ np.array([0.3, 0.59, 0.11], np.float32)
    h = gaussian_filter(L, 0.7, mode="wrap") - gaussian_filter(L, HP.get(i, 24), mode="wrap")
    h = 0.5 + h / (np.percentile(np.abs(h), 97) + 1e-6) * 0.35
    Image.fromarray((a * 255 + 0.5).astype(np.uint8)).save(o)
    Image.fromarray((np.clip(h, 0, 1) * 65535).astype(np.uint16)).save(f"{OUT}/{i}_h.png")
    print("prepared", i, "mean", (a.mean((0, 1)) * 255).round().tolist())
    return True


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    miss = [i for i in (sys.argv[1:] or IDS) if not run(i)]
    print("missing:", " ".join(miss) or "none")
