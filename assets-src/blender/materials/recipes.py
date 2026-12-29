"""One recipe per shared material: real size, tiling options, and how height, roughness and metalness are read from the picture.

A recipe function gets a `Ctx` (finished 1024 px seamless tile) and returns a dict:
  h       height in metres              rough   0..1
  metal   0..1 or an array              img     sRGB albedo if the recipe changes it
  ao      radius of the occlusion in metres
"""
import numpy as np
from scipy import fft as sfft
from scipy.ndimage import distance_transform_edt, gaussian_filter, label, maximum_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import cg
from skimage.segmentation import watershed

from matlib import (SIZE, band, blur, dilate, erode, fractal, hsv, luma, noise, norm, ridges, smoothstep, soft, to_linear, to_srgb)

MM = 1e-3


class Ctx:
    def __init__(self, img, mpt, seed):
        self.img, self.mpt, self.t, self.seed = img, mpt, mpt / SIZE, seed
        self.L = luma(img)
        self.logL = np.log(luma(to_linear(img)) + 0.012)
        self.H, self.S, self.V = hsv(img)

    # --- helpers that know the texel size
    def slope(self, x, rms):
        """Scale a height signal so that its RMS surface slope is `rms`."""
        gx = (np.roll(x, -1, 1) - np.roll(x, 1, 1)) / (2 * self.t)
        gy = (np.roll(x, -1, 0) - np.roll(x, 1, 0)) / (2 * self.t)
        return x * (rms / (np.sqrt((gx ** 2 + gy ** 2).mean()) + 1e-12))

    def shape(self, x, light=(0.0, -1.0), far=60.0, eps=0.012, mix=0.45):
        """Height from brightness, integrated in the Fourier domain. Two readings are mixed:
        shading (bright = tilted towards the light left in the plate) and depth (dark = low). `mix` is the share of the second.
        Frequencies across the light carry no shading information, so they are damped there instead of growing into streaks.
        light = (x, y) towards the light in picture axes, y down. `far` is the largest scale kept, in texels."""
        l = np.array(light, np.float64)
        l /= np.linalg.norm(l)
        fy = np.fft.fftfreq(SIZE)[:, None]
        fx = np.fft.rfftfreq(SIZE)[None]
        w = 2 * np.pi * np.hypot(fx, fy)
        d = -2j * np.pi * (fx * l[0] + fy * l[1])
        f = sfft.rfft2(x - x.mean(), workers=4)
        high = 1 - np.exp(-0.5 * (w * far) ** 2)
        shading = 1.6 * np.conj(d) / (np.abs(d) ** 2 + (0.8 * w) ** 2 + eps ** 2)
        depth = 1 / (w + 4 * eps)
        return sfft.irfft2(f * ((1 - mix) * shading + mix * depth) * high, s=(SIZE, SIZE), workers=4).astype(np.float32)

    def detail(self, sigma=40):
        """Log brightness without its large scale part."""
        return self.logL - blur(self.logL, sigma)

    def pits(self, d, lo, hi, grow=5):
        """Dark spots as a 0..1 depth: wide ones go deeper than narrow ones."""
        p = smoothstep(lo, hi, -blur(d, 0.8))
        return p * (0.45 + 0.55 * np.clip(blur(p, grow) * 1.6, 0, 1))


def periodic(fn, x, pad=96):
    """Run a filter or segmentation on a wrapped copy and return the middle."""
    r = fn(np.pad(x, pad, mode="wrap"))
    return r[pad:-pad, pad:-pad]


def periodic_labels(fn, x, pad=96):
    """Label regions on the torus: pieces of one region on both sides of the tile edge get the same number."""
    big = fn(np.pad(x, pad, mode="wrap"))
    n = int(big.max()) + 1
    yy, xx = np.indices(big.shape)
    core = big[(yy - pad) % SIZE + pad, (xx - pad) % SIZE + pad]  # label of the same texel inside the middle copy
    near = np.zeros(big.shape, bool)
    near[pad // 2:-pad // 2, pad // 2:-pad // 2] = True
    near[pad:-pad, pad:-pad] = False
    pairs, count = np.unique(np.stack([big[near], core[near]], 1), axis=0, return_counts=True)
    size = np.bincount(big[near].ravel(), minlength=n)
    keep = (count > 0.5 * size[pairs[:, 0]]) & (pairs[:, 0] != pairs[:, 1]) & (pairs.min(1) > 0)
    p = pairs[keep]
    _, comp = connected_components(coo_matrix((np.ones(len(p)), (p[:, 0], p[:, 1])), shape=(n, n)), directed=False)
    return comp[big[pad:-pad, pad:-pad]]


def torus_offset(lab, n):
    """Position of every texel relative to the centre of its region, on the torus."""
    out = []
    cnt = np.maximum(np.bincount(lab.ravel(), minlength=n), 1)
    for ax in (1, 0):
        g = np.indices((SIZE, SIZE))[ax].astype(np.float32)
        a = g * 2 * np.pi / SIZE
        m = np.arctan2(np.bincount(lab.ravel(), np.sin(a).ravel(), n) / cnt, np.bincount(lab.ravel(), np.cos(a).ravel(), n) / cnt) * SIZE / (2 * np.pi)
        out.append((g - m[lab] + SIZE / 2) % SIZE - SIZE / 2)
    return out


# ---------------------------------------------------------------- shared builders
def rock(c, light=(0, -1), form=0.4, far=50, pit=2.0, pit_at=(0.5, 1.4), grow=5, fine=0.18, micro=0.08, pigment=None, eps=0.012):
    d = c.detail(45)
    if pigment is not None:  # pale veins or stains are colour, not light
        fill = blur(d * (1 - pigment), 9) / (blur(1 - pigment, 9) + 0.05)
        d = d * (1 - pigment) + fill * pigment
    sd = d.std()
    s = soft(d / sd, 1.6)
    p = c.pits(d / sd, *pit_at, grow)
    h = c.slope(c.shape(s, light, far, eps), form) + c.slope(soft(band(d, 0.7, 3.5), 1.5), fine) + c.slope(noise(c.seed, 0.8) * (1 - 0.6 * p), micro) - pit * MM * p
    return h, p, d / sd


def straight_gaps(c, axis, count, sigma=1.2, run=60, min_sep=0.4):
    """Joints between boards that run the full tile. Returns (gap 0..1, board index, position 0..1 inside the board)."""
    L = c.L if axis == "y" else c.L.T
    dark, _ = ridges(L, sigma)
    line = blur(dark, run, 0.6)  # only marks that go on and on survive
    prof = line.mean(0) - blur(np.tile(line.mean(0), (4, 1)), 0.01, 25)[0]
    pos = []
    p = prof.copy()
    sep = int(SIZE / count * min_sep)
    top = None
    while len(pos) < count:  # `count` is the most there can be: a cut plate may have lost one
        i = int(p.argmax())
        if top is not None and p[i] < 0.22 * top:
            break
        top = p[i] if top is None else top
        pos.append(i)
        p[(np.arange(-sep, sep + 1) + i) % SIZE] = -1e9
    pos = np.sort(pos)
    count = len(pos)
    x = np.arange(SIZE)
    k = np.searchsorted(pos, x, side="right")
    left = np.concatenate([[pos[-1] - SIZE], pos])[k]
    right = np.concatenate([pos, [pos[0] + SIZE]])[k]
    u = np.broadcast_to(((x - left) / (right - left)).astype(np.float32), (SIZE, SIZE))
    idx = np.broadcast_to(k % count, (SIZE, SIZE))
    near = np.zeros(SIZE, np.float32)
    for i in pos:
        q = np.abs((x - i + SIZE // 2) % SIZE - SIZE // 2)
        near = np.maximum(near, 1 - smoothstep(3, 7, q))
    strength = blur(dark, 14, 0.7)
    gap = np.clip(strength / np.percentile(strength[:, pos], 60), 0, 1) * near[None]
    if axis != "y":
        gap, idx, u = gap.T, idx.T, u.T
    return gap.astype(np.float32), idx, u, pos


def boards(c, axis, count, gap_mm, grain, pore, cup, rough, rough_var, seed=0, light=None):
    """Boards: recessed joints, slightly cupped faces, grain relief and open pores."""
    gap, idx, u, pos = straight_gaps(c, axis, count)
    rng = np.random.default_rng(c.seed + seed)
    d = c.detail(16)
    al = (9, 0.5) if axis == "y" else (0.5, 9)
    fibre = blur(band(d, 0, 2.2), *al)
    pores = smoothstep(1.0, 2.6, -d / d.std())
    h = c.slope(fibre, grain) - pore * MM * blur(pores, 0.6)
    crown = 4 * u * (1 - u)
    count = len(pos)
    tilt = rng.uniform(-1, 1, count)[idx] * (u - 0.5)
    h = h + (crown * 0.6 + tilt) * cup * c.mpt / count * (1 - gap) - gap_mm * MM * gap
    r = rough + rng.uniform(-1, 1, count)[idx] * rough_var + soft(d / d.std(), 1.5) * -0.02 + pores * 0.12 + fractal(c.seed + 9, 4) * 0.015
    r = r * (1 - gap) + 0.9 * gap
    return h, r, gap, pores


def inflate(edge):
    """Blow every region between the edges up like a cushion: sqrt of the Poisson solution, which is an exact half ball for a disc.
    Returned in texels. Unlike a distance transform it has no roof ridges."""
    idx = -np.ones((SIZE, SIZE), np.int64)
    free = ~edge
    n = int(free.sum())
    idx[free] = np.arange(n)
    me = idx[free]
    rows, cols = [me], [me]
    vals = [np.full(n, 4.0)]
    for sh, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
        nb = np.roll(idx, sh, ax)[free]
        ok = nb >= 0
        rows.append(me[ok])
        cols.append(nb[ok])
        vals.append(np.full(int(ok.sum()), -1.0))
    A = coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(n, n)).tocsr()
    u, _ = cg(A, np.full(n, 4.0), rtol=1e-3, maxiter=600)
    out = np.zeros((SIZE, SIZE), np.float32)
    out[free] = np.sqrt(np.maximum(u, 0))
    return out


def find_grains(c, r_min, scales, thr=1.15, colour=0.6, weak=0.0):
    """Outline loose grains, light or dark ones alike: gaps are thin dark lines, touching grains differ in colour."""
    x = c.L - blur(c.L, r_min * 2)
    x = x / (np.sqrt(blur(x * x, r_min * 3)) + 0.004)  # same contrast in black sand and in white
    e = 0
    for sg in scales:
        dark, _ = ridges(x, sg)
        e = np.maximum(e, dark / np.percentile(dark, 93))
    g = 0
    for k in range(3):
        ch = blur(c.img[..., k], 0.8)
        g = g + (np.roll(ch, -1, 1) - np.roll(ch, 1, 1)) ** 2 + (np.roll(ch, -1, 0) - np.roll(ch, 1, 0)) ** 2
    g = np.sqrt(g)
    e = np.clip(e + colour * np.clip(g / np.percentile(g, 95), 0, 1), 0, 1.6).astype(np.float32)
    e = blur(e, 0.6)

    def seg(a):
        level = np.clip(gaussian_filter(a, r_min * 2.5) * thr, 0.15, 1.0)  # follows the picture, dark or pale, sharp or soft
        d = gaussian_filter(distance_transform_edt(a < level), r_min * 0.28)
        w = int(r_min) | 1
        mk = label((d == maximum_filter(d, size=w)) & (d > r_min * 0.22))[0]
        return watershed(a - 0.04 * np.minimum(d, 12), mk)

    lab = periodic_labels(seg, e)
    if weak:
        lab = merge_weak(lab, e, weak)
    edge = (lab != np.roll(lab, 1, 0)) | (lab != np.roll(lab, 1, 1))
    return lab, edge


def merge_weak(lab, e, limit):
    """Join neighbours whose common border is hardly visible in the picture (a speckled pebble that was cut in two)."""
    for _ in range(2):
        n = lab.max() + 1
        ps, vs = [], []
        for ax in (0, 1):
            b = np.roll(lab, 1, ax)
            m = lab != b
            ps.append(np.stack([np.minimum(lab[m], b[m]), np.maximum(lab[m], b[m])], 1))
            vs.append(np.maximum(e, np.roll(e, 1, ax))[m])
        p, v = np.concatenate(ps), np.concatenate(vs)
        key, inv = np.unique(p[:, 0] * n + p[:, 1], return_inverse=True)
        cnt = np.bincount(inv)
        mean = np.bincount(inv, v) / cnt
        size = np.bincount(lab.ravel(), minlength=n)
        a, b = key // n, key % n
        long_ = cnt > 0.55 * np.sqrt(np.minimum(size[a], size[b]))  # a real cut is as long as the piece is wide
        ok = (mean < limit) & long_ & (size[a] + size[b] < 4200)
        order = np.argsort(mean)
        used, to = np.zeros(n, bool), np.arange(n)
        for i in order[ok[order]]:
            if not used[a[i]] and not used[b[i]]:
                to[b[i]] = a[i]
                used[a[i]] = used[b[i]] = True
        lab = to[lab]
    return np.unique(lab, return_inverse=True)[1].reshape(lab.shape)


def drop_specks(edge, size):
    """Forget outlines that are not part of the net: they would punch dimples into the grains."""
    part = periodic_labels(lambda a: label(a, np.ones((3, 3)))[0], edge.astype(np.uint8))
    cnt = np.bincount(part.ravel())
    return edge & (cnt[part] >= size)


def grains(c, r_min, scales, height, jitter, rough, tex=0.15, very_dark=None, colour=0.6, thr=1.15, weak=0.0):
    """Loose grains, each with its own rounded top and its own seat in the pile."""
    lab, edge = find_grains(c, r_min, scales, thr, colour, weak)
    if very_dark is not None:
        edge = edge | (blur(c.logL, 1.2) < very_dark)
    edge = drop_specks(edge, r_min * 14)
    top = inflate(edge)
    n = lab.max() + 1
    cnt = np.maximum(np.bincount(lab.ravel(), minlength=n), 1)
    peak = np.ones(n, np.float32)
    np.maximum.at(peak, lab.ravel(), top.ravel())
    q = top / peak[lab]
    rng = np.random.default_rng(c.seed)
    # small grains lie deep, big ones stick out
    seat = (rng.uniform(-1, 1, n) * jitter * peak).astype(np.float32)[lab]
    body = top * height + (seat + peak[lab] * 0.25) * smoothstep(0, 0.45, q)
    h = blur(body, 0.8) * c.t + c.slope(soft(band(c.logL, 0.5, 2.5), 1.4) * smoothstep(0.2, 0.7, q), tex)
    gap = 1 - smoothstep(0.1, 0.5, q)
    r = rough + rng.uniform(-0.07, 0.07, n).astype(np.float32)[lab]
    return h, r + gap * (0.95 - r), gap  # the bottom of a gap never mirrors a window


def balls(c, r_lo, r_hi):
    """Find the round granules with a ring detector and stack true spheres. Returns height in texels, granule id and 0..1 distance to the rim."""
    x = blur(c.logL, 0.8)
    x = x - blur(x, 40)
    F = sfft.rfft2(x, workers=4)
    fy, fx = np.indices((SIZE, SIZE))
    rr = np.hypot((fy + SIZE // 2) % SIZE - SIZE // 2, (fx + SIZE // 2) % SIZE - SIZE // 2)
    conv = lambda k: sfft.irfft2(F * np.conj(sfft.rfft2(k / k.sum(), workers=4)), s=(SIZE, SIZE), workers=4)
    radii = np.arange(r_lo, r_hi + 0.1, 1.0)
    score = np.stack([conv(1.0 * (np.abs(rr - r * 0.78) < r * 0.14 + 0.7)) - conv(1.0 * (np.abs(rr - r * 1.12) < r * 0.07 + 0.8)) for r in radii])
    k, best = score.argmax(0), score.max(0)
    cand = np.argwhere((best == maximum_filter(best, size=9, mode="wrap")) & (best > np.percentile(best, 60)))
    cand = cand[np.argsort(-best[cand[:, 0], cand[:, 1]])]
    got = np.zeros((0, 3))
    for y, xx in cand:
        r = radii[k[y, xx]]
        if len(got):
            d = np.hypot((got[:, 0] - y + SIZE / 2) % SIZE - SIZE / 2, (got[:, 1] - xx + SIZE / 2) % SIZE - SIZE / 2)
            if (d < 0.80 * (got[:, 2] + r) * 0.93).any():
                continue
        got = np.vstack([got, (y, xx, r)])
    z = np.full((SIZE, SIZE), -1e9, np.float32)
    lab = np.zeros((SIZE, SIZE), np.int32)
    rim = np.zeros((SIZE, SIZE), np.float32)
    bright = blur(c.logL, 3)
    ref = np.median([bright[int(g[0]), int(g[1])] for g in got])
    for i, (y, xx, r) in enumerate(got):
        m = int(r) + 2
        yy, xg = np.mgrid[-m:m + 1, -m:m + 1]
        d2 = (yy ** 2 + xg ** 2) / (r * 1.03) ** 2
        seat = np.clip(bright[int(y), int(xx)] - ref, -0.8, 0.5) * 9 + r * 0.35  # granules in shadow sit lower
        cap = np.where(d2 < 1, seat + r * np.sqrt(np.maximum(1 - d2, 0)), -1e9)
        iy, ix = (yy + int(y)) % SIZE, (xg + int(xx)) % SIZE
        win = cap > z[iy, ix]
        z[iy, ix] = np.where(win, cap, z[iy, ix])
        lab[iy, ix] = np.where(win, i + 1, lab[iy, ix])
        rim[iy, ix] = np.where(win, np.sqrt(np.maximum(1 - d2, 0)), rim[iy, ix])
    hole = z < -1e8
    # what lies between and below: the plate's own dark floor, read as depth
    base = np.percentile(z[~hole], 1) - 5 + soft(band(c.logL, 1.5, 8), 1.5) * 3
    return np.maximum(z, base).astype(np.float32), lab, rim, len(got)


def lift(c, shade, amount, floor=0.25):
    """Take part of the baked occlusion out of the albedo (the runtime adds its own)."""
    return to_srgb(to_linear(c.img) / np.maximum(shade, floor)[..., None] ** amount)


# ---------------------------------------------------------------- stones
def seiryu(c):
    vein = blur(smoothstep(0.60, 0.78, c.V) * (1 - smoothstep(0.10, 0.22, c.S)), 0.8)
    h, p, d = rock(c, form=0.42, far=60, pit=3.0, pit_at=(0.8, 2.4), fine=0.22, micro=0.09, pigment=vein)
    h = h + vein * 0.35 * MM
    r = 0.74 - vein * 0.18 + p * 0.12 + fractal(c.seed, 3) * 0.03 - d * 0.015
    return dict(h=h, rough=r, ao=9 * MM)


def dragon(c):
    h, p, d = rock(c, form=0.55, far=70, pit=5.0, pit_at=(0.7, 2.0), grow=9, fine=0.28, micro=0.12)
    return dict(h=h, rough=0.88 + p * 0.06 + fractal(c.seed, 3) * 0.03, ao=12 * MM, lift=0.25)


def lava(c):
    h, p, d = rock(c, form=0.45, far=22, pit=2.4, pit_at=(0.7, 1.8), grow=6, fine=0.42, micro=0.12, eps=0.03)
    return dict(h=h, rough=0.86 + p * 0.08 + fractal(c.seed, 2) * 0.03, ao=5 * MM, lift=0.25)


def slate(c):
    h, p, d = rock(c, form=0.30, far=80, pit=1.6, pit_at=(1.1, 3.0), grow=3, fine=0.14, micro=0.05, eps=0.008)
    bright = smoothstep(1.0, 3.0, d)
    return dict(h=h, rough=0.58 + p * 0.25 + bright * 0.12 + fractal(c.seed, 6) * 0.045, ao=10 * MM)


def river(c):
    # water-worn: the grains are cut flush, only a satin skin with tiny frosting between the minerals
    d = c.detail(20)
    dark = smoothstep(0.7, 1.8, -d / d.std())
    pale = smoothstep(0.5, 1.5, d / d.std())
    h = c.slope(fractal(c.seed, 6, 5), 0.03) + c.slope(soft(band(d, 0.8, 4), 1.5), 0.055) + c.slope(noise(c.seed + 3, 0.7), 0.03)
    return dict(h=h, rough=0.50 - dark * 0.13 + pale * 0.05 + fractal(c.seed + 5, 5) * 0.04, ao=2 * MM)


def petrified(c):
    d = c.detail(30)
    agate = smoothstep(0.55, 0.8, c.V) * (1 - smoothstep(0.25, 0.5, c.S))  # silica bands polish to glass
    dark, _ = ridges(c.L, 1.0)
    crack = smoothstep(0.35, 0.9, dark / np.percentile(dark, 99.5))
    h = c.slope(c.shape(soft(d / d.std()), (0, -1), 26), 0.050) * (1 - 0.7 * agate) + c.slope(soft(band(d, 0.7, 3), 1.5), 0.035) * (1 - 0.8 * agate) - 0.22 * MM * blur(crack, 0.6)
    return dict(h=h, rough=0.46 - agate * 0.22 + crack * 0.3 + fractal(c.seed, 4) * 0.035, ao=3 * MM)


def sandstone(c):
    h, p, d = rock(c, form=0.34, far=60, pit=1.8, pit_at=(1.3, 3.2), grow=3, fine=0.20, micro=0.16, eps=0.01)
    return dict(h=h, rough=0.90 + fractal(c.seed, 2) * 0.03 + p * 0.05, ao=9 * MM)


def mossy(c):
    green = blur(smoothstep(0.17, 0.22, c.H) * (1 - smoothstep(0.36, 0.45, c.H)) * smoothstep(0.18, 0.38, c.S), 1.2)
    h, p, d = rock(c, form=0.36, far=60, pit=3.0, pit_at=(1.0, 2.6), fine=0.26, micro=0.10)
    tuft = blur(np.random.default_rng(c.seed).standard_normal((SIZE, SIZE)).astype(np.float32), 1.3)
    h = h + green * 1.6 * MM + c.slope(tuft, 0.5) * green
    return dict(h=h, rough=0.86 + green * 0.1 + p * 0.05 + fractal(c.seed, 3) * 0.03, ao=9 * MM)


# ---------------------------------------------------------------- polished stone
def polished(c, body, vein_rough, vein):
    """Slabs are optically flat (an 8 bit normal map can only add ripples to a mirror). The veins just take a duller polish."""
    haze = fractal(c.seed, 10, 5)
    r = body + (vein_rough - body) * vein + haze * 0.010 + noise(c.seed + 2, 1.0) * 0.004
    return dict(h=np.zeros((SIZE, SIZE), np.float32), rough=np.clip(r, 0.06, 1), ao=1 * MM)


def carrara(c):
    d = c.logL - blur(c.logL, 70)
    vein = smoothstep(0.04, 0.32, -d)
    return polished(c, 0.095, 0.15, vein)


def nero(c):
    vein = smoothstep(0.22, 0.6, c.V)
    return polished(c, 0.085, 0.17, vein)


def verde(c):
    vein = smoothstep(0.38, 0.72, c.V)
    return polished(c, 0.09, 0.16, vein)


def travertine(c):
    d = c.detail(22)
    sd = d.std()
    p = c.pits(d / sd, 1.7, 3.6, grow=5)
    h = -2.2 * MM * blur(p, 0.7) + c.slope(soft(band(d, 0.8, 5), 1.5), 0.02)
    r = 0.33 + p * 0.5 + soft(-d / sd, 1.5) * 0.02 + fractal(c.seed, 6) * 0.025
    return dict(h=h, rough=r, ao=4 * MM)


def terrazzo(c):
    chip = blur(smoothstep(0.10, 0.22, c.S), 1.0)
    rim = np.abs(chip - blur(chip, 2.5))
    return dict(h=np.zeros((SIZE, SIZE), np.float32), rough=0.20 - chip * 0.075 + rim * 0.12 + fractal(c.seed + 3, 8) * 0.014, ao=1 * MM)


# ---------------------------------------------------------------- wood
def driftwood(c):
    h, p, d = rock(c, form=0.50, far=70, pit=4.5, pit_at=(0.9, 2.6), grow=7, fine=0.24, micro=0.05)
    return dict(h=h, rough=0.80 + p * 0.12 - soft(d, 1.5) * 0.035 + fractal(c.seed, 4) * 0.03, ao=9 * MM, lift=0.2)


def spider(c):
    h, p, d = rock(c, form=0.17, far=45, pit=1.6, pit_at=(1.6, 4.0), grow=5, fine=0.12, micro=0.03)
    return dict(h=h, rough=0.62 + p * 0.25 - soft(d, 1.5) * 0.02 + fractal(c.seed, 4) * 0.025, ao=5 * MM)


def walnut(c):
    h, r, gap, pores = boards(c, "y", 8, gap_mm=0.7, grain=0.022, pore=0.04, cup=0.010, rough=0.42, rough_var=0.025)
    return dict(h=h, rough=r, ao=2 * MM)


def oak(c):
    h, r, gap, pores = boards(c, "y", 8, gap_mm=0.8, grain=0.040, pore=0.09, cup=0.010, rough=0.55, rough_var=0.03)
    return dict(h=h, rough=r, ao=2 * MM)


def pine(c):
    h, r, gap, pores = boards(c, "y", 7, gap_mm=3.0, grain=0.12, pore=0.35, cup=0.022, rough=0.74, rough_var=0.03)
    grey = 1 - smoothstep(0.22, 0.45, c.S)
    d = c.detail(30)
    h = h + c.slope(c.shape(soft(d / d.std()), (0.3, -1), 14, 0.04), 0.06)
    return dict(h=h, rough=r + grey * 0.10, ao=8 * MM)


def mahogany(c):
    d = c.detail(8)
    pores = smoothstep(1.2, 3.0, -d / d.std())
    h = c.slope(blur(d, 5, 0.7), 0.010) - 0.02 * MM * blur(pores, 0.6) + c.slope(fractal(c.seed, 12, 4), 0.006)
    rub = fractal(c.seed + 4, 14, 4)
    # the plate is a pure red; old polished mahogany is a red-brown (same grade as regrade.py, so a rebuild keeps it)
    grade = np.array([[0.92, 0.10, 0.0], [0.19, 0.95, 0.0], [0.13, 0.10, 0.95]], np.float32)
    return dict(h=h, rough=0.27 + pores * 0.10 + rub * 0.035, ao=1 * MM, img=np.clip(c.img @ grade.T, 0, 1))


def parquet(c):
    # joints run at 45 degrees either way: look for dark lines that go on along those directions
    dark, _ = ridges(c.L, 1.1)
    fy = np.fft.fftfreq(SIZE)[:, None]
    fx = np.fft.rfftfreq(SIZE)[None]
    F = sfft.rfft2(dark, workers=4)
    lines = 0
    ang = joint_angle(dark)
    for a in (ang, -ang):
        u, v = fx * np.cos(a) + fy * np.sin(a), -fx * np.sin(a) + fy * np.cos(a)
        lines = np.maximum(lines, sfft.irfft2(F * np.exp(-2 * np.pi ** 2 * ((u * 16) ** 2 + (v * 0.7) ** 2)), s=(SIZE, SIZE), workers=4))
    lines = lines - blur(lines, 14)
    gap = smoothstep(0.30, 0.75, lines / np.percentile(lines, 98.5)).astype(np.float32)
    lab = periodic_labels(lambda g: watershed(g, label(distance_transform_edt(g < 0.35) > 14)[0]), gap, 160)
    n = lab.max() + 1
    rng = np.random.default_rng(c.seed)
    ox, oy = torus_offset(lab, n)
    tx, ty = rng.uniform(-0.007, 0.007, (2, n))
    plane = (ox * tx[lab] + oy * ty[lab]) * c.t
    d = c.detail(14)
    pores = smoothstep(1.1, 2.8, -d / d.std()) * (1 - gap)
    h = blur(plane, 0.8) + c.slope(soft(band(d, 0.6, 4), 1.5), 0.04) - 0.08 * MM * blur(pores, 0.6) - 0.9 * MM * blur(gap, 0.6)
    r = 0.36 + rng.uniform(-0.035, 0.035, n)[lab] + pores * 0.12 + gap * 0.35 + fractal(c.seed + 1, 10, 5) * 0.03
    return dict(h=h.astype(np.float32), rough=r, ao=2.5 * MM)


def joint_angle(dark):
    """Dominant angle of the parquet joints (about 45 degrees, but the plate decides)."""
    best = (0, np.pi / 4)
    fy, fx = np.fft.fftfreq(SIZE)[:, None], np.fft.rfftfreq(SIZE)[None]
    F = sfft.rfft2(dark - dark.mean(), workers=4)
    for a in np.radians(np.arange(36, 55, 1.0)):
        e = 0
        for s in (a, -a):
            u, v = fx * np.cos(s) + fy * np.sin(s), -fx * np.sin(s) + fy * np.cos(s)
            e += (np.abs(F * np.exp(-2 * np.pi ** 2 * ((u * 30) ** 2 + (v * 0.8) ** 2))) ** 2).sum()
        if e > best[0]:
            best = (e, a)
    return best[1]


# ---------------------------------------------------------------- metal
def brass(c):
    lin = to_linear(c.img)
    med = np.median(lin, (0, 1))
    # the plate shows the colour under flat light: move it up to the reflectance of tarnished brass
    lin = (lin / med) ** 0.85 * np.array([0.47, 0.315, 0.115])
    _, bright = ridges(c.L, 0.8)
    scratch = smoothstep(0.45, 1.0, bright / np.percentile(bright, 99.6))
    d = c.detail(60)
    tarnish = smoothstep(-0.1, 0.5, -blur(d, 3))
    green = smoothstep(0.24, 0.36, c.H) * smoothstep(0.1, 0.25, c.S)
    hair = blur(np.random.default_rng(c.seed).standard_normal((SIZE, SIZE)).astype(np.float32), 0.5, 14)
    h = -c.slope(blur(scratch, 0.5), 0.012) + c.slope(hair, 0.004) + c.slope(fractal(c.seed, 24, 3), 0.007)
    r = 0.29 + tarnish * 0.15 - scratch * 0.07 + norm(hair) * 0.03 + fractal(c.seed + 2, 5) * 0.022 + green * 0.35
    return dict(h=h, rough=r, metal=1 - 0.75 * green, img=to_srgb(np.minimum(lin, 0.92)), ao=1 * MM)


def verdigris(c):
    g = c.img[..., 1] - c.img[..., 0]
    patina = blur(smoothstep(0.02, 0.16, blur(g, 1.0)), 0.6)
    lin = to_linear(c.img)
    bare = 1 - blur(smoothstep(0.02, 0.16, blur(g, 2.2)), 1.2)  # wide mask: no single metal sparks inside the crust
    calm = to_linear(c.img * 0.4 + blur(c.img, 2.0) * 0.6)
    lin = lin * patina[..., None] + (calm * np.array([1.25, 0.92, 0.75])) * (1 - patina)[..., None]
    d = c.detail(20)
    h = 0.16 * MM * blur(patina, 1.0) + c.slope(soft(band(d, 0.6, 4), 1.4), 0.22) * (0.35 + 0.65 * patina) + c.slope(c.shape(soft(d / d.std()), (0, -1), 12, 0.04), 0.10)
    r = 0.47 + patina * 0.41 + fractal(c.seed, 3) * 0.03 + soft(-d / d.std(), 1.5) * 0.02
    return dict(h=h, rough=r, metal=np.clip(bare * 1.15 - 0.2, 0, 0.9), img=to_srgb(lin), ao=2 * MM)


def steel(c):
    lin = to_linear(c.img)
    rust = blur(smoothstep(0.02, 0.09, c.img[..., 0] - c.img[..., 2]), 0.8)
    scale = blur(smoothstep(0.03, 0.10, blur(c.L, 1.2) - blur(c.L, 40)), 0.8)  # paler flakes of mill scale
    lin = lin * (1 + (1 - rust)[..., None] * 0.8)
    d = c.detail(14)
    h = c.slope(blur(d, 0.6, 5), 0.022) + 0.03 * MM * scale + c.slope(noise(c.seed, 0.9), 0.012) + c.slope(noise(c.seed + 1, 1.0) * rust, 0.04) + c.slope(fractal(c.seed, 16, 4), 0.008)
    r = 0.47 - scale * 0.12 + rust * 0.35 + soft(d / d.std(), 1.5) * 0.015 + fractal(c.seed + 4, 6) * 0.03
    return dict(h=h, rough=r, metal=np.clip(0.95 - rust * 0.9, 0, 1), img=to_srgb(lin), ao=1 * MM)


# ---------------------------------------------------------------- walls
def concrete(c):
    d = c.detail(30)
    sd = d.std()
    gap, idx, u, pos = straight_gaps(c, "x", 8, run=80)
    rng = np.random.default_rng(c.seed)
    step = rng.uniform(-0.45, 0.45, len(pos))[idx]
    step = blur(step.astype(np.float32), 1.6, 0.5)
    p = c.pits(d / sd, 2.4, 4.5, grow=3) * (1 - gap)
    h = step * MM + c.slope(c.shape(soft(d / sd), (0, -1), 24), 0.075) + c.slope(noise(c.seed, 0.8), 0.045) - 2.2 * MM * p - 0.7 * MM * gap
    return dict(h=h, rough=0.80 + p * 0.1 + soft(-d / sd, 1.5) * 0.02 + fractal(c.seed + 2, 5) * 0.03, ao=5 * MM)


def limewash(c):
    d = c.detail(60)
    sd = d.std()
    speck = c.pits(d / sd, 3.0, 5.5, grow=2)
    h = c.slope(c.shape(soft(d / sd, 1.8), (-0.35, -1), 60, 0.010), 0.085) + c.slope(noise(c.seed, 0.9), 0.05) + c.slope(fractal(c.seed + 3, 6, 5), 0.03) - 0.6 * MM * speck
    return dict(h=h, rough=0.90 + fractal(c.seed + 1, 5) * 0.025, ao=8 * MM)


def brick_faces(c, courses=12):
    """Mark the brick faces. Joints are tracked as lines first, so lime bloom on a face is never mistaken for mortar."""
    pale = 1 - smoothstep(0.30, 0.60, blur(c.S, 1.2))
    bed = blur(pale, 2.5, 40)
    prof = bed.mean(1)
    ys, p, sep = [], prof.copy(), int(SIZE / courses * 0.55)
    while len(ys) < courses + 1 and (not ys or p.max() > 0.45 * prof.max()):
        i = int(p.argmax())
        ys.append(i)
        p[(np.arange(-sep, sep + 1) + i) % SIZE] = -1
    ys = sorted(ys)
    x = np.arange(SIZE)
    tracks = []
    for y in ys:  # follow the slight waves of every bed joint
        win = np.stack([bed[(y + o) % SIZE] - 0.004 * abs(o) for o in range(-12, 13)])
        off = blur((win.argmax(0) - 12).astype(np.float32)[None].repeat(4, 0), 0.01, 14)[0]
        tracks.append(y + off)
    grid = np.arange(SIZE, dtype=np.float32)[:, None]
    near = np.full((SIZE, SIZE), 1e3, np.float32)
    for t in tracks:
        near = np.minimum(near, np.abs((grid - t[None] + SIZE / 2) % SIZE - SIZE / 2))
    for i, t in enumerate(tracks):
        nxt = tracks[(i + 1) % len(tracks)] + (SIZE if i == len(tracks) - 1 else 0)
        f = np.linspace(0.27, 0.73, 24)[:, None]
        yy = np.round(t[None] * (1 - f) + nxt[None] * f).astype(int) % SIZE
        strip = blur(np.pad(pale[yy, x[None]], ((0, 0), (0, 0))), 0.01, 3)
        score = np.percentile(strip, 25, 0) + 0.5 * strip.mean(0)
        q = score - blur(score[None].repeat(4, 0), 0.01, 22)[0]
        row = np.zeros((SIZE, SIZE), bool)
        top = None
        while True:
            j = int(q.argmax())
            if q[j] < 0.12 or (top is not None and q[j] < 0.38 * top):
                break
            top = q[j] if top is None else top
            q[(np.arange(-155, 156) + j) % SIZE] = -1
            dx = np.abs((x - j + SIZE / 2) % SIZE - SIZE / 2)[None]
            inside = ((grid - t[None]) % SIZE) <= ((nxt - t) % SIZE)[None]
            near = np.where(inside, np.minimum(near, dx), near)
    # close to a joint line the picture decides, further away it is always brick
    face = np.clip(smoothstep(2.0, 5.0, near) * (1 - pale * (1 - smoothstep(10, 17, near))), 0, 1)
    return face, near, len(ys)


def brick(c):
    face, near, n = brick_faces(c)
    solid = blur(face, 1.6) > 0.5
    inside = periodic(distance_transform_edt, solid.astype(np.uint8))
    outside = periodic(lambda f: distance_transform_edt(1 - f), solid.astype(np.uint8))
    sd = blur((inside - outside).astype(np.float32), 1.2)
    prof = smoothstep(-3.0, 5.0, sd)
    round_ = 1 - np.exp(-np.maximum(sd, 0) / 6)
    lab = periodic_labels(lambda f: label(f)[0], (sd > 2).astype(np.uint8))
    rng = np.random.default_rng(c.seed)
    seat = blur(rng.uniform(-0.7, 0.7, lab.max() + 1)[lab].astype(np.float32) * (sd > 2), 2.0)
    d = c.detail(25)
    dn = d / d.std()
    p = c.pits(dn, 1.7, 3.6, grow=3) * smoothstep(3, 8, sd)
    mortar = 1 - prof
    h = (prof * 3.4 + round_ * 1.2 + seat) * MM + c.slope(c.shape(soft(dn), (0, -1), 14, 0.03, 0.8), 0.13) + c.slope(soft(band(d, 0.7, 4), 1.5), 0.11) + c.slope(noise(c.seed, 0.9), 0.05) + c.slope(noise(c.seed + 1, 1.6) * mortar, 0.08) - 1.3 * MM * p
    r = 0.83 + mortar * 0.10 + p * 0.05 + fractal(c.seed + 2, 3) * 0.03
    return dict(h=h, rough=r, ao=9 * MM, lift=0.15)


def terracotta(c):
    d = c.detail(14)
    lime = blur(1 - smoothstep(0.28, 0.55, c.S), 1.0)
    p = c.pits(d / d.std(), 2.0, 4.0, grow=2)
    h = 0.06 * MM * lime + c.slope(soft(band(d, 0.7, 3), 1.4), 0.10) + c.slope(fractal(c.seed, 8, 5), 0.03) - 0.5 * MM * p
    return dict(h=h, rough=0.77 + lime * 0.15 + fractal(c.seed + 1, 3) * 0.03, ao=2.5 * MM)


def damask(c):
    gold = blur(smoothstep(0.30, 0.42, c.img[..., 0]) * (1 - smoothstep(0.20, 0.27, c.H)), 0.7)
    rel = 0.18 * MM * smoothstep(0.1, 0.9, blur(gold, 1.6))
    d = c.detail(6)
    weave = c.slope(soft(band(d, 0.5, 2.5), 1.4), 0.05)
    h = rel + weave + c.slope(fractal(c.seed, 20, 3), 0.004)
    worn = smoothstep(0.5, 2.0, fractal(c.seed + 1, 6, 5))
    return dict(h=h, rough=0.80 - gold * (0.36 - 0.12 * worn) + soft(-d / d.std(), 1.5) * 0.02, metal=gold * 0.55, ao=1 * MM)


# ---------------------------------------------------------------- fabric, leather, books
def leather(c):
    _, b1 = ridges(c.L, 0.9)
    _, b2 = ridges(c.L, 2.0)
    crease = np.clip(b1 / np.percentile(b1, 98.5), 0, 1.3) * 0.7 + np.clip(b2 / np.percentile(b2, 98.5), 0, 1.3) * 0.5
    # grain: irregular cells about one millimetre across
    rng = np.random.default_rng(c.seed)
    pts = rng.uniform(0, SIZE, (int((c.mpt / 0.00115) ** 2), 2))
    from scipy.spatial import cKDTree
    yy, xx = np.mgrid[0:SIZE, 0:SIZE]
    dd, _ = cKDTree(pts, boxsize=SIZE).query(np.stack([yy, xx], -1).reshape(-1, 2), k=2, workers=4)
    cell = (dd[:, 1] - dd[:, 0]).reshape(SIZE, SIZE).astype(np.float32)
    pebble = blur(np.minimum(cell, 1.8), 0.6)
    h = c.slope(pebble, 0.085) - c.slope(blur(crease, 0.6), 0.13) + c.slope(fractal(c.seed + 2, 10, 5), 0.025)
    worn = norm(blur(c.L, 5))
    return dict(h=h, rough=0.41 + worn * 0.09 + np.clip(crease, 0, 1) * 0.06 + fractal(c.seed + 5, 6) * 0.02, ao=1.5 * MM)


def rug(c):
    d = c.logL - blur(c.logL, 3.5)
    loc = np.sqrt(blur(d * d, 7)) + 0.02
    knot = soft(blur(d / loc, 0.6), 1.5)
    h = c.slope(knot, 0.42) + c.slope(fractal(c.seed, 5, 4), 0.05)
    pile = fractal(c.seed + 1, 8, 5)
    return dict(h=h, rough=0.975 + pile * 0.012, ao=4 * MM)


def books(c):
    gap, idx, u, pos = straight_gaps(c, "y", 9, sigma=3.0, run=200, min_sep=0.55)
    w = np.diff(np.concatenate([pos, [pos[0] + SIZE]]))
    # rounded spines: a flattened half ellipse, 5 mm proud, falling into the joint
    x = np.abs(2 * u - 1)
    spine = (1 - np.clip(x, 0, 1) ** 3.2) ** 0.75 * 5.5 * MM
    gold = smoothstep(0.36, 0.55, c.V) * smoothstep(0.075, 0.095, c.H) * (1 - smoothstep(0.16, 0.2, c.H)) * smoothstep(0.35, 0.55, c.S)
    # raised bands: rows where the leather turns brown right across the spine
    brown = smoothstep(0.03, 0.055, c.H) * (1 - smoothstep(0.09, 0.11, c.H)) * smoothstep(0.45, 0.6, c.S)
    row = blur(c.V * (1 - gold), 1.5, 10)
    d = c.detail(18)
    dn = soft(d / d.std(), 1.6)
    form = c.shape(blur(dn * (1 - gold), 1.0, 12), (0, -1), 24, 0.02)
    h = spine + c.slope(form, 0.16) + c.slope(soft(band(d, 0.7, 4), 1.4) * (1 - gold), 0.11) - 0.12 * MM * blur(gold, 0.8)
    r = 0.50 - gold * 0.16 + soft(-dn, 1.5) * 0.03 + fractal(c.seed, 5) * 0.03
    deep = 1 - smoothstep(0, 0.10, 1 - x)
    return dict(h=h, rough=r * (1 - deep) + 0.9 * deep, metal=gold * 0.85, ao=8 * MM)


def coconut(c):
    d = c.detail(16)
    dn = d / d.std()
    coir = blur(smoothstep(0.9, 2.2, dn), 0.6)  # pale threads lie on top of the shell
    h = 0.35 * MM * blur(coir, 1.0) + c.slope(blur(d, 5, 0.7), 0.16) + c.slope(soft(band(d, 0.7, 3), 1.4), 0.13) + c.slope(noise(c.seed, 0.8), 0.04)
    return dict(h=h, rough=0.70 + coir * 0.18 + fractal(c.seed + 1, 5) * 0.03, ao=2.5 * MM)


def bamboo(c):
    d = c.detail(12)
    dn = d / d.std()
    h = c.slope(blur(d, 14, 0.8), 0.045) + c.slope(blur(d, 60, 6), 0.012) - 0.02 * MM * blur(smoothstep(1.4, 3.0, -dn), 0.8)
    return dict(h=h, rough=0.36 + smoothstep(0.8, 2.6, -dn) * 0.16 + fractal(c.seed, 6) * 0.03, ao=1.5 * MM)


# ---------------------------------------------------------------- objects: iron, glaze, biofilm, quartz
def rusted(c):
    h, p, d = rock(c, form=0.42, far=36, pit=1.8, pit_at=(1.0, 2.6), grow=5, fine=0.22, micro=0.08)
    orange = blur(smoothstep(0.10, 0.28, c.img[..., 0] - c.img[..., 2]), 1.0)
    return dict(h=h, rough=0.74 + orange * 0.18 + p * 0.05 + fractal(c.seed, 4) * 0.03, metal=0.25 * (1 - orange) * (1 - p), ao=6 * MM, lift=0.25)


def celadon(c):
    # the crackle lies under a fused, level glaze: only the open hairlines catch a little less light
    dark, _ = ridges(c.L, 1.0)
    crack = np.clip(dark / np.percentile(dark, 98.5), 0, 1)
    return dict(h=np.zeros((SIZE, SIZE), np.float32), rough=0.10 + blur(crack, 0.7) * 0.13 + fractal(c.seed, 5) * 0.012, ao=1 * MM)


def algae(c):
    green = blur(smoothstep(0.26, 0.48, c.S), 1.2)  # film against bare pale stone
    d = c.detail(20)
    dn = d / d.std()
    p = c.pits(dn, 2.0, 4.0, grow=3) * (1 - green)
    h = 0.25 * MM * green + c.slope(c.shape(soft(dn, 1.6), (0, -1), 22, 0.02), 0.12) + c.slope(soft(band(d, 0.7, 3.5), 1.4) * (0.4 + 0.6 * green), 0.12) - 0.8 * MM * p
    return dict(h=h, rough=0.86 - green * 0.14 + fractal(c.seed, 4) * 0.03, ao=3 * MM)


def limestone(c):
    stain = smoothstep(0.24, 0.42, c.S)
    h, p, d = rock(c, form=0.30, far=34, pit=1.7, pit_at=(1.0, 2.8), grow=4, fine=0.16, micro=0.07, pigment=0.6 * stain)
    return dict(h=h, rough=0.88 + p * 0.06 + fractal(c.seed, 4) * 0.025, ao=5 * MM, lift=0.2)


def quartz(c):
    # veils are inside the stone, so brightness says little about the surface: broad conchoidal faces, a step at stained cracks
    stain = blur(smoothstep(0.16, 0.36, c.S), 1.0)
    d = c.detail(40)
    dn = d / d.std()
    h = c.slope(c.shape(blur(soft(dn * (1 - stain)), 2.5), (0, -1), 60, 0.010, 0.7), 0.045) + c.slope(fractal(c.seed, 4, 3), 0.035) + c.slope(soft(band(d, 0.8, 3), 1.4), 0.030) + c.slope(noise(c.seed, 0.9), 0.035) - 0.30 * MM * stain
    return dict(h=h, rough=0.42 + stain * 0.32 + soft(dn, 1.5) * 0.025 + fractal(c.seed + 1, 5) * 0.03, ao=4 * MM)


# ---------------------------------------------------------------- substrates
def aqua_soil(c):
    z, lab, rim, n = balls(c, 9, 32)
    rng = np.random.default_rng(c.seed)
    d = c.logL - blur(c.logL, 7)
    hole = blur(smoothstep(1.2, 3.0, -d / d.std()) * smoothstep(0.45, 0.7, rim), 0.6)  # pores on the granules
    h = blur(z, 0.8) * c.t * 0.9 + c.slope(soft(band(c.logL, 0.6, 3), 1.4) * smoothstep(0.2, 0.5, rim), 0.26) - 0.10 * MM * hole
    r = 0.88 + rng.uniform(-0.04, 0.04, n + 1).astype(np.float32)[lab] + (1 - rim) * 0.06
    return dict(h=h, rough=r, ao=2.5 * MM, lift=0.3)


def sand(r_min, scales, rough, height=0.52, tex=0.10):
    def f(c):
        h, r, gap = grains(c, r_min, scales, height, 0.30, rough, tex)
        return dict(h=h, rough=r, ao=1.0 * MM, lift=0.2)
    return f


def gravel(c):
    h, r, gap = grains(c, 17, (2.6, 4.0), 0.55, 0.22, 0.50, tex=0.05, very_dark=-3.2, colour=0.0, thr=1.0, weak=0.5)
    shade = blur(gap, 0.7)[..., None]
    return dict(h=h, rough=r, ao=5 * MM, img=to_srgb(to_linear(c.img) * (1 - 0.6 * shade)))


# ---------------------------------------------------------------- table
ISO = dict(ox=[120], oy=[120], reach=0)            # fine, directionless: a wide cut hides best
VEIN = dict(ox=[8], oy=[8], tone=((90, 330),))     # long lines: keep the plate's own period, only align the ends
WIDE = range(8, 420, 6)                            # repeating patterns: look for the true period


def R(name, category, mpt, fn, tile=None, flat=(200, 0.8, 0.5), even=(130, 0.45), normal=1.0, clearcoat=0.0):
    return dict(name=name, category=category, mpt=mpt, fn=fn, tile=tile or {}, flat=flat, even=even, normal=normal, clearcoat=clearcoat)


RECIPES = {
    "seiryu-stone": R("Seiryu stone", "stone", 0.25, seiryu),
    "dragon-stone": R("Dragon stone", "stone", 0.20, dragon),
    "lava-rock": R("Lava rock", "stone", 0.15, lava, ISO, even=(90, 0.7)),
    "slate": R("Split slate", "stone", 0.35, slate),
    "river-stone": R("River stone", "stone", 0.18, river, ISO, even=(60, 0.8)),
    "petrified-wood": R("Petrified wood", "stone", 0.25, petrified),
    "sandstone": R("Sandstone", "stone", 0.30, sandstone),
    "mossy-stone": R("Mossy stone", "stone", 0.40, mossy),
    "driftwood": R("Driftwood", "wood", 0.25, driftwood),
    "spider-wood": R("Spider wood", "wood", 0.16, spider),
    "carrara-marble": R("Carrara marble", "stone", 1.20, carrara, dict(ox=range(8, 60, 8), oy=range(8, 60, 8)), even=(120, 0.6)),
    "nero-marquina-marble": R("Nero Marquina marble", "stone", 1.00, nero, dict(VEIN, tone=()), flat=(200, 0, 0), even=(200, 0)),
    "verde-marble": R("Verde Alpi marble", "stone", 0.90, verde, VEIN),
    "travertine": R("Travertine", "stone", 0.80, travertine, dict(reach=8)),
    "terrazzo": R("Terrazzo", "floor", 0.50, terrazzo, dict(ox=range(16, 160, 8), oy=range(16, 160, 8), reach=6)),
    "walnut": R("American walnut", "wood", 0.95, walnut),
    "oak": R("White oak", "wood", 1.00, oak),
    "mahogany-antique": R("Antique mahogany", "wood", 0.60, mahogany, clearcoat=0.6),
    "reclaimed-pine": R("Reclaimed pine", "wood", 1.00, pine, dict(reach=10)),
    "herringbone-parquet": R("Herringbone parquet", "floor", 1.05, parquet, dict(ox=WIDE, oy=WIDE, reach=6), clearcoat=0.2),
    "aged-brass": R("Aged brass", "metal", 0.40, brass, ISO, even=(80, 0.7)),
    "verdigris-bronze": R("Verdigris bronze", "metal", 0.35, verdigris, ISO, even=(80, 0.5)),
    "blackened-steel": R("Blackened steel", "metal", 0.60, steel, ISO, even=(80, 0.7)),
    "concrete": R("Board-formed concrete", "wall", 1.00, concrete),
    "limewash-plaster": R("Limewash plaster", "wall", 1.20, limewash, even=(110, 0.7)),
    "old-brick": R("Old brick", "wall", 0.90, brick, dict(ox=range(8, 330, 6), oy=range(4, 28, 4), reach=8)),
    "terracotta": R("Terracotta", "ceramic", 0.40, terracotta, ISO, even=(70, 0.7)),
    "damask-wallpaper": R("Damask wallpaper", "wall", 0.80, damask, dict(ox=WIDE, oy=WIDE, reach=6)),
    "tan-leather": R("Cognac leather", "fabric", 0.35, leather, ISO, even=(80, 0.6)),
    "persian-rug": R("Persian rug", "fabric", 1.20, rug, dict(ox=WIDE, oy=WIDE, reach=6)),
    "book-spines": R("Antique book spines", "fabric", 0.30, books, dict(reach=6), flat=(300, 0, 0), even=(300, 0)),
    "rusted-iron": R("Rusted iron", "metal", 0.25, rusted, ISO, even=(80, 0.6)),
    "celadon-glaze": R("Celadon crackle glaze", "ceramic", 0.20, celadon, ISO, even=(80, 0.7)),
    "coconut-shell": R("Coconut shell", "wood", 0.12, coconut, ISO, even=(80, 0.6)),
    "bamboo-culm": R("Tonkin bamboo", "wood", 0.15, bamboo, dict(reach=6)),
    "holey-limestone": R("Holey limestone", "stone", 0.25, limestone, ISO, even=(80, 0.6)),
    "milky-quartz": R("Milky quartz", "stone", 0.20, quartz),
    "algae-film": R("Algae film on stone", "stone", 0.25, algae, ISO, even=(90, 0.5)),
    "aqua-soil": R("Aqua soil", "substrate", 0.10, aqua_soil, ISO, even=(60, 0.7)),
    "black-sand": R("Black sand", "substrate", 0.09, sand(5, (0.8, 1.3), 0.58), ISO, even=(50, 0.8)),
    "natural-sand": R("Natural sand", "substrate", 0.09, sand(6, (0.9, 1.5), 0.70), ISO, even=(50, 0.8)),
    "river-gravel": R("River gravel", "substrate", 0.15, gravel, ISO, even=(60, 0.7)),
    "white-aragonite": R("White aragonite", "substrate", 0.09, sand(6, (0.9, 1.6), 0.78, 0.42, 0.2), ISO, even=(50, 0.8)),
}
