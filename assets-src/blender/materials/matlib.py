"""Core image tools for the shared tiling materials (numpy / scipy only).

Every function that works on a finished tile treats it as periodic, so nothing after `make_tile` can bring a seam back.
Heights are in metres, positions in texels.
"""
import io
import os
import time

import numpy as np
from PIL import Image
from scipy import fft as sfft
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter, minimum_filter

SIZE = 1024
LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)


# ---------------------------------------------------------------- colour
def to_linear(s):
    return np.where(s <= 0.04045, s / 12.92, ((np.maximum(s, 0) + 0.055) / 1.055) ** 2.4).astype(np.float32)


def to_srgb(l):
    l = np.clip(l, 0, 1)
    return np.where(l <= 0.0031308, l * 12.92, 1.055 * l ** (1 / 2.4) - 0.055).astype(np.float32)


def luma(rgb):
    return rgb @ LUMA


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def hsv(rgb):
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn + 1e-6
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6
    return h, d / (mx + 1e-6), mx


# ---------------------------------------------------------------- plate loading
def load_plate(path):
    """Plate as sRGB float. The generator leaves a two pixel lattice near Nyquist that beats into a visible weave: low-pass it out."""
    a = np.asarray(Image.open(path).convert("RGB")).astype(np.float32) / 255
    pad = 32
    p = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), mode="reflect")
    fy = np.abs(np.fft.fftfreq(p.shape[0]))[:, None]
    fx = np.abs(np.fft.rfftfreq(p.shape[1]))[None, :]
    mask = (1 - smoothstep(0.455, 0.485, fy)) * (1 - smoothstep(0.455, 0.485, fx))
    # the same generator prints a faint 16 texel lattice: narrow notches at its harmonics
    base, width = 0.0622, 2.0 / a.shape[0]
    sy = np.fft.fftfreq(p.shape[0])[:, None]
    ny, nx = np.round(sy / base), np.round(fx / base)
    off = (sy - ny * base) ** 2 + (fx - nx * base) ** 2
    mask = mask * np.where((ny == 0) & (nx == 0), 1, 1 - np.exp(-off / (2 * width ** 2)))
    f = sfft.rfft2(p, axes=(0, 1), workers=4) * mask[..., None]
    out = sfft.irfft2(f, s=p.shape[:2], axes=(0, 1), workers=4)[pad:-pad, pad:-pad]
    return np.clip(out, 0, 1).astype(np.float32)


def blur_open(img, sigma):
    """Gaussian for non periodic images (reflecting border)."""
    s = (sigma, sigma) + (0,) * (img.ndim - 2)
    return gaussian_filter(img, s, mode="reflect", truncate=3)


def blur(img, sigma, sigma_x=None):
    """Periodic Gaussian. Anisotropic if sigma_x is given (sigma is then along y)."""
    sy, sx = sigma, sigma if sigma_x is None else sigma_x
    h, w = img.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.rfftfreq(w)[None, :]
    g = np.exp(-2 * np.pi ** 2 * ((fy * sy) ** 2 + (fx * sx) ** 2)).astype(np.float32)
    if img.ndim == 3:
        g = g[..., None]
    return sfft.irfft2(sfft.rfft2(img, axes=(0, 1), workers=4) * g, s=(h, w), axes=(0, 1), workers=4).astype(np.float32)


def flatten(img, sigma, amount, chroma=None):
    """Remove lighting gradients: divide out the large scale brightness (and, less strongly, colour) variation."""
    l = np.log(to_linear(img) + 0.01)
    low = blur_open(l, sigma)
    mean = l.mean((0, 1))
    ll = (low * LUMA).sum(-1, keepdims=True)
    lm = (mean * LUMA).sum(-1, keepdims=True)
    chroma = amount if chroma is None else chroma
    corr = amount * (ll - lm) + chroma * ((low - ll) - (mean - lm))
    return to_srgb(np.exp(l - corr) - 0.01)


# ---------------------------------------------------------------- seamless tiling
def _features(img):
    g = blur_open(img, 1.2)
    fine = (img - blur_open(img, 6)) * 2.0
    return np.concatenate([g, blur_open(fine, 1.0)], -1)


def _viterbi(cost, lam, cyclic=False):
    """Cheapest path through cost[n, k] with a linear jump penalty. Cyclic paths start and end in the same state."""
    if cyclic:
        n = len(cost)
        mid = _viterbi(np.concatenate([cost, cost, cost]), lam)[n: 2 * n]
        pin = int(mid[0])
        c = cost.copy()
        c[0] = 1e9
        c[0, pin] = cost[0, pin]
        c = np.concatenate([c, c[:1]])
        return _viterbi(c, lam)[:n]
    n, k = cost.shape
    acc = cost[0].astype(np.float64).copy()
    back = np.zeros((n, k), np.int32)
    pen = lam * np.abs(np.arange(k)[:, None] - np.arange(k)[None, :])
    if lam < 0:  # hard limit of one step (seam carving style)
        pen = np.where(np.abs(np.arange(k)[:, None] - np.arange(k)[None, :]) <= 1, 0, 1e9)
    for i in range(1, n):
        t = acc[None, :] + pen
        back[i] = t.argmin(1)
        acc = t[np.arange(k), back[i]] + cost[i]
    path = np.zeros(n, np.int32)
    path[-1] = acc.argmin()
    for i in range(n - 1, 0, -1):
        path[i - 1] = back[i, path[i]]
    return path


def _edge_alignment(fa, fb, reach, cyclic):
    """Displacement d(y) so that fa[y + d/2] looks like fb[y - d/2]. fa, fb: (n, overlap, channels)."""
    n = len(fa)
    y = np.arange(n)
    ds = np.arange(-reach, reach + 1)
    cost = np.empty((n, len(ds)), np.float32)
    mode = (lambda i: i % n) if cyclic else (lambda i: np.clip(i, 0, n - 1))
    for j, d in enumerate(ds):
        a = fa[mode(y + d - d // 2)]
        b = fb[mode(y - d // 2)]
        cost[:, j] = ((a - b) ** 2).mean((1, 2))
    cost = gaussian_filter(cost, (4, 0), mode="wrap" if cyclic else "nearest")
    scale = np.median(cost)
    cost = cost / (scale + 1e-9) + 0.02 * np.abs(ds)
    # one texel of shift per three rows at most, so the warp can stretch a little but never fold
    sub = cost[: n // 3 * 3].reshape(n // 3, 3, -1).mean(1)
    path = _viterbi(sub, -1.0, cyclic)
    d = np.interp(y, np.arange(n // 3) * 3 + 1, ds[path].astype(np.float32))
    d = gaussian_filter(d.astype(np.float32), 6, mode="wrap" if cyclic else "nearest")
    return d, float((sub[np.arange(len(sub)), path] * scale).mean())


def _warp_rows(img, d_left, d_right, falloff, cyclic):
    """Shift rows by d_left at the left edge and d_right at the right edge, fading out into the picture."""
    h, w = img.shape[:2]
    x = np.arange(w, dtype=np.float32)
    wl = 1 - smoothstep(falloff * 0.25, falloff, x)
    wr = 1 - smoothstep(falloff * 0.25, falloff, w - 1 - x)
    yy = np.arange(h, dtype=np.float32)[:, None] + d_left[:, None] * wl[None] + d_right[:, None] * wr[None]
    xx = np.broadcast_to(x[None], (h, w))
    touched = (wl + wr) > 0
    out = img.copy()
    cols = np.where(touched)[0]
    for c in range(img.shape[2]):
        out[:, cols, c] = map_coordinates(img[..., c], [yy[:, cols], xx[:, cols]], order=3, mode="grid-wrap" if cyclic else "nearest")
    return np.clip(out, 0, 1)


def _match_tone(img, o, cyclic, tone):
    """Spread the brightness and colour difference between the two ends over a wide zone: slow drifts far, quicker ones near."""
    w = img.shape[1]
    x = np.arange(w, dtype=np.float32)
    m = "wrap" if cyclic else "nearest"
    for sy, reach in tone:
        a = img[:, w - o:].mean(1)
        b = img[:, :o].mean(1)
        d = gaussian_filter(a - b, (sy, 0), mode=m)[:, None]
        wl = (1 - smoothstep(0, reach, x))[None, :, None]
        wr = (1 - smoothstep(0, reach, w - 1 - x))[None, :, None]
        img = img + d / 2 * wl - d / 2 * wr
    return np.clip(img, 0, 1).astype(np.float32)


def _multiband(a, b, mask, cyclic, levels=6):
    """Laplacian blend: large scales mix over a wide zone, fine detail is cut hard, so there is neither a seam nor a ghost."""
    m0 = "wrap" if cyclic else "nearest"
    out = np.zeros_like(a)
    ga, gb, gm = a, b, mask.astype(np.float32)
    s = 0.7
    for i in range(levels):
        na = gaussian_filter(a, (s * 2, s * 2, 0), mode=(m0, "nearest", "nearest"))
        nb = gaussian_filter(b, (s * 2, s * 2, 0), mode=(m0, "nearest", "nearest"))
        m = gaussian_filter(mask.astype(np.float32), (s, s), mode=(m0, "nearest"))[..., None]
        out += (ga - na) * m + (gb - nb) * (1 - m)
        ga, gb = na, nb
        s *= 2
        if s * 3 > a.shape[1] / 2:
            break
    m = gaussian_filter(mask.astype(np.float32), (s, s), mode=(m0, "nearest"))[..., None]
    # keep the outer borders of the overlap exact
    return out + ga * m + gb * (1 - m)


def _wrap_x(img, overlaps, reach, falloff, cyclic, straight, tone):
    """Make the picture periodic along x. Tries every overlap and keeps the one whose two ends agree best."""
    w = img.shape[1]
    f = _features(img)
    best = None
    for o in overlaps:
        o = int(o)
        m = min(o, 64)
        # compare the middle of the overlap, that is where the cut will run
        a = f[:, w - o:][:, (o - m) // 2:(o - m) // 2 + m]
        b = f[:, :o][:, (o - m) // 2:(o - m) // 2 + m]
        if reach:
            d, c = _edge_alignment(a, b, reach, cyclic)
        else:
            d, c = np.zeros(len(img), np.float32), float(((a - b) ** 2).mean())
        if best is None or c < best[0]:
            best = (c, o, d)
    cost, o, d = best
    if reach:
        img = _warp_rows(img, -d / 2, d / 2, max(falloff, o * 1.6), cyclic)
    img = _match_tone(img, o, cyclic, tone)
    f = _features(img)
    a, b = img[:, w - o:], img[:, :o]
    e = ((f[:, w - o:] - f[:, :o]) ** 2).sum(-1)
    e = gaussian_filter(e, 0.8)
    e = e + e.mean() * 0.05
    margin = max(2, o // 12)
    e[:, :margin] = e[:, -margin:] = 1e6
    path = np.full(len(img), int(e.mean(0).argmin())) if straight else _viterbi(e, -1.0, cyclic)
    mask = np.arange(o)[None] < path[:, None]  # True: still the right-hand end of the plate
    mix = _multiband(a, b, mask, cyclic)
    out = img[:, : w - o].copy()
    # fade to the untouched picture at both ends of the overlap
    t = np.arange(o, dtype=np.float32)
    k0 = smoothstep(0, margin, t)[None, :, None]
    k1 = smoothstep(0, margin, o - 1 - t)[None, :, None]
    mix = a * (1 - k0) + mix * k0
    mix = b * (1 - k1) + mix * k1
    out[:, :o] = mix
    return np.clip(out, 0, 1), {"overlap": o, "cost": round(cost * 1000, 3), "shift": round(float(np.abs(d).max()), 1)}


def make_tile(img, ox=range(8, 200, 8), oy=range(8, 200, 8), reach=20, falloff=110, first="x", straight=(), tone=((60, 330), (18, 110))):
    """Turn a plate into a seamless tile. Returns the tile at its native size and a report."""
    info = {}
    order = ("x", "y") if first == "x" else ("y", "x")
    for i, axis in enumerate(order):
        o = ox if axis == "x" else oy
        src = img if axis == "x" else img.transpose(1, 0, 2)
        src, info[axis] = _wrap_x(src, o, reach, falloff, i == 1, axis in straight, tone)
        img = src if axis == "x" else src.transpose(1, 0, 2)
    return img, info


def resample(img, size=SIZE):
    """Exact periodic resampling in the Fourier domain with a soft roll-off."""
    h, w = img.shape[:2]
    f = sfft.fftshift(sfft.fft2(img, axes=(0, 1), workers=4), axes=(0, 1))
    out = np.zeros((size, size) + img.shape[2:], f.dtype)
    ky, kx = min(h, size) // 2 - 1, min(w, size) // 2 - 1
    out[size // 2 - ky: size // 2 + ky + 1, size // 2 - kx: size // 2 + kx + 1] = f[h // 2 - ky: h // 2 + ky + 1, w // 2 - kx: w // 2 + kx + 1]
    fy = np.abs(np.arange(size) - size // 2)[:, None] / (size / 2)
    fx = np.abs(np.arange(size) - size // 2)[None] / (size / 2)
    m = (1 - smoothstep(0.9, 1.0, fy)) * (1 - smoothstep(0.9, 1.0, fx))
    out = out * (m[..., None] if img.ndim == 3 else m)
    r = sfft.ifft2(sfft.ifftshift(out, axes=(0, 1)), axes=(0, 1), workers=4).real * (size * size / (h * w))
    return np.clip(r, 0, 1).astype(np.float32)


def even_out(img, sigma, amount, chroma=None):
    """Periodic counterpart of `flatten`, run on the finished tile to calm blotches that would read as a repeat."""
    l = np.log(to_linear(img) + 0.01)
    low = blur(l, sigma)
    mean = l.mean((0, 1))
    ll, lm = (low * LUMA).sum(-1, keepdims=True), (mean * LUMA).sum(-1, keepdims=True)
    chroma = amount if chroma is None else chroma
    return to_srgb(np.exp(l - amount * (ll - lm) - chroma * ((low - ll) - (mean - lm))) - 0.01)


# ---------------------------------------------------------------- analysis
def norm(x, lo=1, hi=99):
    a, b = np.percentile(x, [lo, hi])
    return np.clip((x - a) / (b - a + 1e-9), 0, 1).astype(np.float32)


def band(x, s0, s1):
    """Difference of Gaussians, scaled to unit deviation."""
    d = (x if s0 <= 0 else blur(x, s0)) - blur(x, s1)
    return d / (d.std() + 1e-9)


def soft(x, k=1.5):
    """Compress outliers, keep the sign."""
    return np.tanh(x / k) * k


def noise(seed, sigma, sigma_x=None, size=SIZE):
    """Periodic Gaussian noise, unit deviation."""
    n = blur(np.random.default_rng(seed).standard_normal((size, size)).astype(np.float32), sigma, sigma_x)
    return n / n.std()


def fractal(seed, s0=2, octaves=6, gain=0.55, size=SIZE):
    """Periodic fractal noise: octave k has scale s0 * 2^k, the largest has weight 1."""
    out = 0
    for k in range(octaves):
        out = out + noise(seed + k, s0 * 2 ** k, size=size) * gain ** (octaves - 1 - k)
    return out / out.std()


def dilate(x, r):
    return maximum_filter(x, size=2 * r + 1, mode="wrap")


def erode(x, r):
    return minimum_filter(x, size=2 * r + 1, mode="wrap")


def ridges(x, sigma):
    """Bright and dark line strength at one scale from the Hessian. Returns (dark lines, bright lines), both >= 0."""
    b = blur(x, sigma) if sigma > 0 else x
    xx = np.roll(b, 1, 1) + np.roll(b, -1, 1) - 2 * b
    yy = np.roll(b, 1, 0) + np.roll(b, -1, 0) - 2 * b
    xy = (np.roll(np.roll(b, 1, 0), 1, 1) + np.roll(np.roll(b, -1, 0), -1, 1) - np.roll(np.roll(b, 1, 0), -1, 1) - np.roll(np.roll(b, -1, 0), 1, 1)) / 4
    t = np.sqrt(((xx - yy) / 2) ** 2 + xy ** 2)
    m = (xx + yy) / 2
    return np.maximum(m + t, 0) * sigma ** 2, np.maximum(-(m - t), 0) * sigma ** 2


# ---------------------------------------------------------------- maps from height
def normal_map(h, texel):
    """OpenGL (+Y) tangent space normals from a height field in metres. Row 0 is the top of the picture."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * texel)
    dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / (2 * texel)  # up is +V
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def occlusion(h, texel, radius, dirs=12, steps=10, strength=1.0):
    """Horizon based ambient occlusion on the periodic height field. radius in metres."""
    acc = np.zeros_like(h)
    rmax = max(radius / texel, 3)
    r = np.unique(np.round(np.geomspace(1, rmax, steps)).astype(int))
    for i in range(dirs):
        a = 2 * np.pi * (i + 0.5) / dirs
        best = np.zeros_like(h)
        for q in r:
            dx, dy = int(round(q * np.cos(a))), int(round(q * np.sin(a)))
            if dx == dy == 0:
                continue
            dist = np.hypot(dx, dy) * texel
            t = (np.roll(h, (dy, dx), (0, 1)) - h) / dist
            best = np.maximum(best, t * (1 - (q / (rmax * 1.15)) ** 2))
        s = best / np.sqrt(1 + best * best)
        acc += 1 - s * s
    return np.clip(1 - strength * (1 - acc / dirs), 0, 1).astype(np.float32)


# ---------------------------------------------------------------- output
def replace(tmp, path):
    """Atomic rename. Windows refuses while another program is reading the target, so try for a while."""
    for i in range(60):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            time.sleep(0.1 + 0.02 * i)
    raise PermissionError(f"{path} stayed locked")


def save_webp(path, arr, quality):
    """quality 0 = lossless. Written beside the target first, so a renderer never reads half a file. Returns the size in kB."""
    im = arr if isinstance(arr, Image.Image) else Image.fromarray(arr)
    buf = io.BytesIO()
    im.save(buf, "WEBP", method=6, **(dict(quality=quality) if quality else dict(lossless=True, quality=80)))
    return write(path, buf.getvalue())


def write(path, data):
    tmp = f"{path}.{os.getpid()}.tmp"
    with open(tmp, "wb") as f:
        f.write(data)
    replace(tmp, path)
    return len(data) // 1024


def save_data_map(path, arr, steps, quality, limit):
    """Normal and ORM maps. Lossy WebP halves the colour resolution, which wipes out half of a fine relief and leaves a block edge
    on the tile border. So: round each channel to `steps` levels (invisible) and store lossless while that stays below `limit` kB."""
    s = np.array(steps, np.float32)
    q = np.uint8(np.clip(np.round((arr.astype(np.float32) - 128) / s) * s + 128, 0, 255))
    q = np.where(arr >= 254, 255, q).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(q).save(buf, "WEBP", method=6, lossless=True, quality=80)
    if len(buf.getvalue()) <= limit * 1024:
        return write(path, buf.getvalue())
    return save_webp(path, arr, quality)
