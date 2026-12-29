"""Texture helpers for own: materials (system Python: numpy, scipy, Pillow). Used by <room>_textures.py scripts."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[2]
ROOMS = ROOT / "assets-src/plates/rooms"


def load(path):
    return np.asarray(Image.open(path).convert("RGB"), np.float32) / 255


def save(path, a, q=90):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=q, method=6)
    print(path.name, a.shape[1], "x", a.shape[0], f"{path.stat().st_size / 1024:.0f} KB")


def lum(a):
    return a @ np.array([.2126, .7152, .0722], np.float32)


def resize(a, w, h):
    f = lambda c: np.asarray(Image.fromarray(c.astype(np.float32), "F").resize((w, h), Image.LANCZOS))
    return np.clip(np.stack([f(a[..., k]) for k in range(a.shape[2])], -1), 0, 1) if a.ndim == 3 else f(a)


def normal_map(height, strength=1.0, wrap=False):
    """OpenGL normal map from a height field in pixels (row 0 is the top)."""
    mode = "wrap" if wrap else "nearest"
    gx = ndi.sobel(height, 1, mode=mode) / 8 * strength
    gy = ndi.sobel(height, 0, mode=mode) / 8 * strength
    n = np.stack([-gx, gy, np.ones_like(height)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * .5 + .5


def fbm(h, w, scale, octaves=4, seed=0, wrap=True):
    """Smooth noise around 0, unit deviation."""
    r = np.random.default_rng(seed)
    out, amp = np.zeros((h, w), np.float32), 1.0
    for _ in range(octaves):
        out += amp * ndi.gaussian_filter(r.normal(0, 1, (h, w)).astype(np.float32), scale, mode="wrap" if wrap else "nearest") * scale * 3.5
        scale, amp = max(scale / 2.1, .4), amp * .55
    return (out - out.mean()) / out.std()


def orm(rough, metal=None, ao=None):
    m = np.zeros_like(rough) if metal is None else metal
    a = np.ones_like(rough) if ao is None else ao
    return np.stack([a, rough, m], -1)
