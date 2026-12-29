"""Leaf variation: outline warps, colour grading, ageing and damage, plus height, normal and ORM maps."""
import colorsys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from plate import bleed


def noise(shape, scale, rng, octaves=3):
    """Smooth fractal noise in about [-1, 1]; `scale` is the feature size in pixels."""
    out = np.zeros(shape, np.float32)
    amp, tot = 1.0, 0.0
    for _ in range(octaves):
        gh, gw = int(np.ceil(shape[0] / scale)) + 3, int(np.ceil(shape[1] / scale)) + 3
        n = Image.fromarray(rng.standard_normal((gh, gw)).astype(np.float32))
        k = max(scale, 1.0)
        z = np.asarray(n.resize((int(np.ceil(gw * k)), int(np.ceil(gh * k))), Image.BICUBIC))
        oy, ox = int(k), int(k)
        out += amp * z[oy:oy + shape[0], ox:ox + shape[1]]
        tot += amp
        amp *= 0.5
        scale = max(scale / 2, 1.5)
    return np.clip(out / tot / 1.2, -1.6, 1.6)


def resize(img, w, h):
    """Alpha-correct resampling."""
    if img.shape[2] == 3:
        return np.stack([np.asarray(Image.fromarray(img[..., c]).resize((w, h), Image.LANCZOS)) for c in range(3)], -1).clip(0, 1)
    ch = [np.asarray(Image.fromarray(img[..., c]).resize((w, h), Image.LANCZOS)) for c in range(4)]
    return np.stack(ch, -1).clip(0, 1)


def lum(rgb):
    return rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def rgb2hsv(rgb):
    from skimage.color import rgb2hsv as f
    return f(rgb.clip(0, 1))


def hsv2rgb(hsv):
    from skimage.color import hsv2rgb as f
    return f(hsv).astype(np.float32)


def grade(rgb, hue=0.0, sat=1.0, val=1.0, gamma=1.0, tint=None, tint_amt=0.0):
    """Hue shift in turns, saturation, value, gamma, then a luminance-preserving pull toward a tint."""
    h = rgb2hsv(rgb)
    h[..., 0] = (h[..., 0] + hue) % 1
    h[..., 1] = (h[..., 1] * sat).clip(0, 1)
    h[..., 2] = ((h[..., 2] ** gamma) * val).clip(0, 1)
    out = hsv2rgb(h)
    if tint is not None:
        t = np.array(tint, np.float32)
        l = lum(out)[..., None]
        out = out * (1 - tint_amt) + tint_amt * (t / max(lum(t), 1e-3) * l)
    return out.clip(0, 1)


def flatten(img, amount, size):
    """Takes baked light and shade out of the plate: evens luminance at the scale of the relief, keeps veins and hue."""
    m = img[..., 3] > 0.5
    l = lum(bleed(img[..., :3], m)) + 0.02
    s = img.shape[0] * size
    local, wide = ndi.gaussian_filter(l, s), ndi.gaussian_filter(l, s * 7)
    k = np.clip((wide / local) ** amount, 0.5, 1.9)
    return np.concatenate([(img[..., :3] * k[..., None]).clip(0, 1), img[..., 3:]], -1)


def warp(img, rng, width=1.0, amp=0.02, taper=0.0, edge=0.0):
    """Changes the outline without moving the midrib: smooth displacement that is zero on the centre line."""
    h, w = img.shape[:2]
    hw = (w - 1) / 2
    pad = int(np.ceil(hw * max(0, width * (1 + abs(taper)) - 1 + 3 * amp + edge))) + 4
    img = np.pad(img, ((0, 0), (pad, pad), (0, 0)), mode="edge")
    img[:, :pad, 3] = 0
    img[:, -pad:, 3] = 0
    W = img.shape[1]
    y, x = np.mgrid[0:h, 0:W].astype(np.float32)
    u = (x - (W - 1) / 2) / hw
    v = y / h
    scale = width * (1 + taper * (v - 0.5) * 2)
    side = np.where(u > 0, 1.0, 0.0)
    nl, nr = noise((h, 1), h * 0.28, rng, 2), noise((h, 1), h * 0.28, rng, 2)
    scale = scale * (1 + amp * 3 * (nl * (1 - side) + nr * side))
    if edge:
        el, er = noise((h, 1), h * 0.035, rng, 2), noise((h, 1), h * 0.035, rng, 2)
        scale = scale * (1 + edge * np.clip(abs(u), 0, 1) ** 2 * (el * (1 - side) + er * side))
    dx = noise((h, W), h * 0.2, rng, 2) * amp * hw * np.clip(abs(u) * 2, 0, 1)
    dy = noise((h, W), h * 0.25, rng, 2) * amp * h * 0.35 * np.clip(abs(u) * 2, 0, 1)
    sx = u / scale * hw + (W - 1) / 2 + dx
    out = np.stack([ndi.map_coordinates(img[..., c], [y + dy, sx], order=1, mode="nearest" if c < 3 else "constant")
                    for c in range(4)], -1)
    cols = np.nonzero((out[..., 3] > 0.02).any(0))[0]
    m = int(max(abs(cols[0] - (W - 1) / 2), abs(cols[-1] - (W - 1) / 2))) + 4
    c = (W - 1) // 2
    m = min(m, c)
    return out[:, c - m:c + m + 1]


def rim(alpha):
    """Distance to the leaf edge as a fraction of the leaf's half width."""
    d = ndi.distance_transform_edt(np.pad(alpha > 0.5, 1))[1:-1, 1:-1]
    return d / max(d.max(), 1)


def age(img, rng, algae=0.0, yellow=0.0, brown=0.0, holes=0, bites=0, hole_size=0.012, algae_col=(0.20, 0.17, 0.08)):
    """Specks and film of algae, chlorosis, dying rim, pinholes and nibbled edges."""
    img = img.copy()
    h, w = img.shape[:2]
    rgb, a = img[..., :3], img[..., 3]
    d = rim(a)
    v = np.linspace(0, 1, h)[:, None]
    if yellow:
        m = np.clip(noise((h, w), h * 0.16, rng) * 0.6 + (1 - d) * 0.9 - 0.45 + (1 - v) * 0.3, 0, 1) * yellow
        y = grade(rgb, val=1.25, tint=(0.62, 0.55, 0.14), tint_amt=0.75)
        rgb = rgb * (1 - m[..., None]) + y * m[..., None]
    if algae:
        film = np.clip(noise((h, w), h * 0.10, rng, 4) * 0.5 + (1 - d) * 0.7 - 0.35, 0, 1)
        dots = noise((h, w), max(3.0, h * 0.0075), rng, 2)
        dots = np.clip((dots - 0.62 + film * 0.5) * 5, 0, 1)
        m = np.clip(film * 0.55 + dots * (0.25 + film), 0, 1) * algae
        rgb = rgb * (1 - m[..., None]) + np.array(algae_col, np.float32) * m[..., None] * (0.7 + 0.5 * noise((h, w), 4, rng, 1)[..., None] * 0.4)
    if brown:
        n = noise((h, w), h * 0.05, rng, 3)
        m = np.clip((0.10 * brown - d + n * 0.06 * brown + 0.02) * 14, 0, 1)
        rgb = rgb * (1 - m[..., None] * 0.85) + np.array([0.27, 0.17, 0.07], np.float32) * m[..., None] * 0.85
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    solid = np.argwhere(d > 0.18)
    for _ in range(holes):
        cy, cx = solid[rng.integers(len(solid))]
        r = h * hole_size * rng.uniform(0.35, 1.0)
        ang = np.arctan2(yy - cy, xx - cx)
        rr = r * (1 + 0.25 * np.sin(ang * 2 + rng.uniform(0, 6)) + 0.15 * np.sin(ang * 3 + rng.uniform(0, 6)))
        q = np.hypot(yy - cy, (xx - cx) * rng.uniform(0.8, 1.6)) - rr
        a = a * np.clip(q / 1.5 + 0.5, 0, 1)
        halo = np.clip(1 - np.maximum(q, 0) / (r * 0.9 + 2), 0, 1)[..., None] ** 1.5 * 0.75
        rgb = rgb * (1 - halo) + np.array([0.30, 0.22, 0.09], np.float32) * halo
    edge = np.argwhere((d > 0.0) & (d < 0.05) & (v > 0.12) & (v < 0.85))
    for _ in range(bites):
        cy, cx = edge[rng.integers(len(edge))]
        r = h * hole_size * rng.uniform(1.0, 2.4)
        ang = np.arctan2(yy - cy, xx - cx)
        rr = r * (1 + 0.2 * np.sin(ang * 3 + rng.uniform(0, 6)) + 0.12 * np.sin(ang * 7 + rng.uniform(0, 6)))
        q = np.hypot(yy - cy, xx - cx) - rr
        a = a * np.clip(q / 1.5 + 0.5, 0, 1)
        halo = np.clip(1 - np.maximum(q, 0) / (r * 0.35 + 2), 0, 1)[..., None] * 0.8
        rgb = rgb * (1 - halo) + np.array([0.32, 0.24, 0.11], np.float32) * halo
    return np.concatenate([rgb.clip(0, 1), a[..., None]], -1).astype(np.float32)


def maps(img, src=None, veins=1.0, quilt=1.0, bumps=0.0, strength=1.0, rough=0.42, rough_var=0.10, rough_add=0.10, px=1.0):
    """Height from venation (pale veins are impressed, tissue between them is puffed up), then normal and ORM."""
    rgb, a = img[..., :3], img[..., 3]
    m = a > 0.5
    g = lum(bleed(rgb, m) if m.any() and not m.all() else rgb)
    dark = g
    if src is not None:  # relief comes from the plate before it was evened out and aged
        idx = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True)
        g = src[tuple(idx)]
    s = px
    fine = g - ndi.gaussian_filter(g, 2.2 * s)
    mid = ndi.gaussian_filter(g, 1.6 * s) - ndi.gaussian_filter(g, 7 * s)
    wide = ndi.gaussian_filter(g, 5 * s) - ndi.gaussian_filter(g, 20 * s)
    norm = lambda q: q / (np.abs(q[m]).std() * 2.5 + 0.004 if m.any() else 1)
    ht = -veins * (0.35 * norm(fine) + 0.9 * norm(mid)) * s - quilt * 2.2 * norm(wide) * s + bumps * 3.0 * norm(wide) * s
    ht = np.clip(ht, -6 * s, 6 * s)
    gy, gx = np.gradient(ndi.gaussian_filter(ht, 0.6))
    k = 0.55 * strength
    nx, ny = -gx * k, gy * k
    nz = np.ones_like(nx)
    l = np.sqrt(nx * nx + ny * ny + 1)
    nrm = np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5
    ao = np.clip(1 - 0.10 * np.maximum(-ht / s, 0), 0.55, 1)
    r = rough + rough_add + rough_var * np.clip(-norm(mid) * 0.3 + 0.5 * norm(fine), -1, 1) + 0.18 * np.clip(0.22 - dark, 0, 0.22) / 0.22
    orm = np.stack([ao, np.clip(r, 0.2, 0.9), np.zeros_like(r)], -1)
    return nrm.astype(np.float32), orm.astype(np.float32)
