"""Reads a leaf plate (subject on black), mattes it and straightens it along its midrib.

Everything is sRGB float in [0, 1]. The result has the tip in row 0 and the blade base near the last row,
with the midrib on the centre column, so geometry can simply follow the image rows.
"""
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[3]
PLATES = ROOT / "assets-src/plates/plants"


def bleed(rgb, mask):
    """Extends the colours inside mask outward (nearest neighbour, then softened) so mips never pick up black."""
    idx = ndi.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    out = rgb[tuple(idx)]
    soft = np.stack([ndi.gaussian_filter(out[..., c], 2.0) for c in range(3)], -1)
    return np.where(mask[..., None], rgb, soft)


def matte(rgb, thr=0.055, fill=True, hole_px=60, keep=1):
    """Alpha and decontaminated colour of a subject on a black background."""
    lum = rgb.max(-1)
    m = ndi.gaussian_filter(lum, 0.8) > thr
    lab, n = ndi.label(m)
    if n > 1:
        size = ndi.sum(m, lab, np.arange(1, n + 1))
        order = np.argsort(size)[::-1]
        if keep:
            m = np.isin(lab, order[:keep] + 1)
        else:
            m = np.isin(lab, np.nonzero(size > 40)[0] + 1)
    if fill:
        # Truly black, not tiny gaps are pinholes and stay open. Everything else is dark tissue.
        full = ndi.binary_fill_holes(m)
        gap, k = ndi.label(full & ~m)
        if k:
            i = np.arange(1, k + 1)
            real = (ndi.sum(full & ~m, gap, i) >= 24) & (ndi.mean(lum, gap, i) < 0.045)
            m = full & ~np.isin(gap, np.nonzero(real)[0] + 1)
        else:
            m = full
    else:
        holes, k = ndi.label(~m)
        if k:
            sz = ndi.sum(~m, holes, np.arange(1, k + 1))
            m |= np.isin(holes, np.nonzero(sz < hole_px)[0] + 1)
    core = ndi.binary_erosion(m, iterations=2)
    core = core if core.any() else m
    ext = bleed(rgb, core)
    ratio = np.clip(lum / np.maximum(ext.max(-1), 1e-3), 0, 1)
    near = ndi.binary_dilation(m, iterations=2)
    a = np.where(core, 1.0, np.where(near, np.clip((ratio - 0.12) / 0.7, 0, 1), 0.0))
    return np.where(core[..., None], rgb, ext), a


def pinholes(col, a):
    """Small spots much darker than the tissue around them are holes that show the black backdrop:
    the larger ones are opened, the smallest are healed."""
    l = col.max(-1)
    ref = ndi.median_filter(l[::2, ::2], 21)
    ref = np.repeat(np.repeat(ref, 2, 0), 2, 1)[: l.shape[0], : l.shape[1]]
    inner = ndi.binary_erosion(a > 0.9, iterations=5)
    lab, k = ndi.label(ndi.binary_dilation(inner & (l < 0.42 * ref), iterations=1))
    if not k:
        return col, a
    i = np.arange(1, k + 1)
    area = ndi.sum(lab > 0, lab, i)
    spot = np.isin(lab, i[area < 900])
    hole = np.isin(lab, i[(area >= 60) & (area < 900)])
    grown = ndi.binary_dilation(spot, iterations=3)
    col = bleed(np.where(grown[..., None], 0, col), ~grown)
    a = a * (1 - np.clip(ndi.gaussian_filter(hole.astype(float), 0.8) * 1.6 - 0.2, 0, 1))
    return col, a


def ridge(gray, centre, half, local, stiff=2.0):
    """Follows the brightest smooth line near `centre` (the midrib) with dynamic programming, pinned at both ends."""
    h = gray.shape[0]
    k = 2 * half + 1
    off = np.arange(-half, half + 1)
    cols = np.clip(np.round(centre)[:, None].astype(int) + off, 0, gray.shape[1] - 1)
    val = gray - ndi.uniform_filter1d(gray, 31, axis=1)
    val = val[np.arange(h)[:, None], cols]
    val = val / (np.abs(val).std() + 1e-4)
    ends = np.minimum(np.arange(h), np.arange(h)[::-1]) / h
    pin = np.exp(-ends / 0.02)[:, None] * 40 + 0.25
    acc = -val * 0.5 + pin * (off / half)[None] ** 2
    acc += 30 * np.clip(np.abs(off)[None] - 0.30 * local[:, None] - 2, 0, None) / half  # stay near the middle where the blade is narrow
    back = np.zeros((h, k), int)
    for y in range(1, h):
        best = acc[y - 1].copy()
        arg = np.arange(k)
        for d in (-1, 1):
            sh = np.full(k, 1e9)
            if d == 1:
                sh[1:] = acc[y - 1][:-1] + 0.25 * stiff
            else:
                sh[:-1] = acc[y - 1][1:] + 0.25 * stiff
            better = sh < best
            best[better] = sh[better]
            arg[better] = (np.arange(k) - d)[better]
        acc[y] += best
        back[y] = arg
    j = int(np.argmin(acc[-1]))
    path = np.zeros(h, int)
    for y in range(h - 1, -1, -1):
        path[y] = j
        j = back[y, j]
    return cols[np.arange(h), path].astype(float)


def runs(row):
    d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]]))
    return np.stack([np.nonzero(d == 1)[0], np.nonzero(d == -1)[0]], 1)


@lru_cache(maxsize=None)
def load(plate, thr=0.055, fill=True, midrib=True, base_frac=None, cordate=False, smooth=24, stub=0.02, turn=0, pin=False):
    """Returns dict(img HxWx4 straightened blade, petiole NxMx3 or None, attach) for one leaf plate."""
    im = Image.open(PLATES / f"{plate}.png").convert("RGB")
    if turn:
        im = im.rotate(turn, expand=True, resample=Image.BICUBIC)
    rgb = np.asarray(im, np.float32) / 255
    col, a = matte(rgb, thr, fill)
    if pin:
        col, a = pinholes(col, a)
    solid = a > 0.5
    ys = np.nonzero(solid.any(1))[0]
    y0, y1 = ys[0], ys[-1]
    n = y1 - y0 + 1
    left = np.array([np.nonzero(solid[y])[0][0] if solid[y].any() else -1 for y in range(y0, y1 + 1)], float)
    right = np.array([np.nonzero(solid[y])[0][-1] if solid[y].any() else -1 for y in range(y0, y1 + 1)], float)
    bad = left < 0
    if bad.any():
        g = np.nonzero(~bad)[0]
        left[bad] = np.interp(np.nonzero(bad)[0], g, left[g])
        right[bad] = np.interp(np.nonzero(bad)[0], g, right[g])
    width = right - left + 1
    wmax = ndi.gaussian_filter1d(width, 6).max()
    mid = (left + right) / 2
    # Blade base: the lowest row that is clearly wider than the petiole.
    # By default the blade runs down until it is about as narrow as the petiole, so the two meet without a step.
    pw = float(np.median(width[int(0.94 * n):n - 3]))
    lim = base_frac * wmax if base_frac else max(1.45 * pw, 0.05 * wmax)
    wide = np.nonzero(ndi.gaussian_filter1d(width, 3) > lim)[0]
    yb = int(wide[-1])
    attach = 0.0
    if cordate:
        # The stem is the run closest to the plate's lowest stem pixel; the notch apex is where it merges with the blade.
        x = mid[-1]
        ya = None
        for y in range(n - 1, 0, -1):
            r = runs(solid[y0 + y])
            c = r.mean(1)
            j = int(np.argmin(abs(c - x)))
            if r[j, 1] - r[j, 0] > 0.16 * wmax:
                ya = y
                break
            x = 0.7 * x + 0.3 * c[j]
        stem_x = x
        lobes = np.nonzero([(runs(solid[y0 + y])[:, 1] - runs(solid[y0 + y])[:, 0]).max() > 0.12 * wmax for y in range(n)])[0]
        yb = int(lobes[-1])
        attach = (yb - ya) / max(yb, 1)
        # Remove the stem from the notch.
        for y in range(ya + 1, n):
            r = runs(solid[y0 + y])
            c = r.mean(1)
            j = int(np.argmin(abs(c - stem_x)))
            if r[j, 1] - r[j, 0] < 0.12 * wmax:
                a[y0 + y, max(0, r[j, 0] - 3):r[j, 1] + 3] = 0
        spine = np.full(n, np.interp(ya, np.arange(n), mid))
        spine[:] = stem_x
    else:
        # Straight line from the tip to the top of the petiole, refined by tracking the pale midrib around it.
        cen = ndi.gaussian_filter1d(mid, smooth * 0.4, mode="nearest")
        tail = min(n - 1, yb + max(4, int(0.12 * (n - yb))))
        x0, x1 = float(np.median(mid[2:12])), float(np.median(mid[tail:min(n, tail + 24)]))
        cen[:tail] = np.interp(np.arange(tail), [0, tail], [x0, x1])
        if midrib:
            g = ndi.gaussian_filter(col.mean(-1), 1.4)[y0:y0 + tail]
            cen[:tail] = ridge(g, cen[:tail], max(6, int(0.20 * wmax)), ndi.gaussian_filter1d(width, 8)[:tail] / 2)
        cen = ndi.gaussian_filter1d(cen, smooth * 0.5, mode="nearest")
        spine = cen
    half = int(np.ceil(max((spine - left).max(), (right - spine).max()))) + 6
    H = min(n, yb + 1 + int(stub * n))
    xs = np.arange(-half, half + 1)
    yy = np.repeat(np.arange(H)[:, None] + y0, len(xs), 1).astype(float)
    xx = spine[:H, None] + xs[None]
    out = np.stack([ndi.map_coordinates(col[..., c], [yy, xx], order=1, mode="nearest") for c in range(3)]
                   + [ndi.map_coordinates(a, [yy, xx], order=1, mode="constant")], -1)
    pet = None
    if n - yb > 40:
        rows = np.arange(yb + int(0.1 * (n - yb)), n - 4)
        t = np.linspace(-0.82, 0.82, 32)
        l, r = left[rows], right[rows]
        if cordate:
            l, r = np.zeros(len(rows)), np.zeros(len(rows))
            x = mid[-1]
            for i in range(len(rows) - 1, -1, -1):
                rr = runs(solid[y0 + rows[i]])
                j = int(np.argmin(abs(rr.mean(1) - x)))
                l[i], r[i] = rr[j]
                x = rr[j].mean()
        xx = (l + r)[:, None] / 2 + (r - l)[:, None] / 2 * t[None]
        yy = np.repeat(rows[:, None] + y0, 32, 1).astype(float)
        pet = np.stack([ndi.map_coordinates(col[..., c], [yy, xx], order=1, mode="nearest") for c in range(3)], -1)
        petw = float(np.median(r - l)) / 2 / yb
    else:
        petw = 0.01
    return dict(img=out.astype(np.float32), petiole=pet, attach=attach, petw=petw, blade_rows=yb + 1)
