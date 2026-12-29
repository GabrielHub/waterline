"""Sculpting core for hardscape assets (system Python: numpy, scipy, scikit-image, numba).

Every asset is a scalar field sampled on a voxel grid, meshed with marching cubes, then displaced by
relief taken from the reference plates. Blender frame: +Z up, -Y towards the viewer, metres.
"""
import os, tempfile, time
from pathlib import Path
import numpy as np
from numba import njit, prange
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[3]
PLATES = ROOT / "assets-src" / "plates"
CACHE = Path(os.environ.get("HS_CACHE", Path(tempfile.gettempdir()) / "aquarium-hardscape"))
CACHE.mkdir(parents=True, exist_ok=True)
J = dict(fastmath=True, nogil=True, error_model="numpy")


# ---------------------------------------------------------------- noise
@njit(inline="always", **J)
def h3(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 1274126177 + s * 974634777) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 16)) * 2246822519) & 0xFFFFFFFF
    return (n ^ (n >> 13)) & 0xFFFFFFFF


@njit(inline="always", **J)
def r01(n, sh):
    return ((n >> sh) & 1023) / 1023.0


@njit(inline="always", **J)
def _g(i, j, k, s, x, y, z):
    h = h3(i, j, k, s) & 15
    u = x if h < 8 else y
    v = y if h < 4 else (x if h == 12 or h == 14 else z)
    return (u if (h & 1) == 0 else -u) + (v if (h & 2) == 0 else -v)


@njit(**J)
def pn(x, y, z, s):
    """Perlin gradient noise, about -1..1."""
    fx, fy, fz = np.floor(x), np.floor(y), np.floor(z)
    i, j, k = int(fx), int(fy), int(fz)
    x -= fx; y -= fy; z -= fz
    u = x * x * x * (x * (x * 6 - 15) + 10); v = y * y * y * (y * (y * 6 - 15) + 10); w = z * z * z * (z * (z * 6 - 15) + 10)
    a = _g(i, j, k, s, x, y, z); b = _g(i + 1, j, k, s, x - 1, y, z)
    c = _g(i, j + 1, k, s, x, y - 1, z); d = _g(i + 1, j + 1, k, s, x - 1, y - 1, z)
    e = _g(i, j, k + 1, s, x, y, z - 1); f = _g(i + 1, j, k + 1, s, x - 1, y, z - 1)
    g = _g(i, j + 1, k + 1, s, x, y - 1, z - 1); h = _g(i + 1, j + 1, k + 1, s, x - 1, y - 1, z - 1)
    l0 = a + u * (b - a); l1 = c + u * (d - c); l2 = e + u * (f - e); l3 = g + u * (h - g)
    m0 = l0 + v * (l1 - l0); m1 = l2 + v * (l3 - l2)
    return m0 + w * (m1 - m0)


@njit(**J)
def fbm(x, y, z, s, octv=4, gain=0.5):
    a, t, f = 1.0, 0.0, 1.0
    for o in range(octv):
        t += a * pn(x * f, y * f, z * f, s + o * 17); a *= gain; f *= 2.03
    return t


@njit(**J)
def ridged(x, y, z, s, octv=4, gain=0.5):
    """0..1, crisp crests at 1."""
    a, t, f, n = 1.0, 0.0, 1.0, 0.0
    for o in range(octv):
        r = 1.0 - abs(pn(x * f, y * f, z * f, s + o * 17)); t += a * r * r; n += a; a *= gain; f *= 2.07
    return t / n


@njit(**J)
def worley(x, y, z, s):
    """F1, F2, hash of the nearest cell."""
    fx, fy, fz = np.floor(x), np.floor(y), np.floor(z)
    i, j, k = int(fx), int(fy), int(fz)
    b1 = b2 = 9.0; hid = 0
    for a in range(-1, 2):
        for b in range(-1, 2):
            for c in range(-1, 2):
                n = h3(i + a, j + b, k + c, s)
                dx = i + a + r01(n, 0) - x; dy = j + b + r01(n, 10) - y; dz = k + c + r01(n, 20) - z
                q = dx * dx + dy * dy + dz * dz
                if q < b1: b2 = b1; b1 = q; hid = n
                elif q < b2: b2 = q
    return np.sqrt(b1), np.sqrt(b2), hid


@njit(inline="always", **J)
def sstep(a, b, x):
    t = (x - a) / (b - a)
    t = 0.0 if t < 0 else (1.0 if t > 1 else t)
    return t * t * (3 - 2 * t)


@njit(inline="always", **J)
def smin(a, b, k):
    h = max(k - abs(a - b), 0.0) / k
    return min(a, b) - h * h * h * k / 6.0


@njit(inline="always", **J)
def smax(a, b, k):
    return -smin(-a, -b, k)


@njit(inline="always", **J)
def mix(a, b, t):
    return a + (b - a) * t


# ---------------------------------------------------------------- polytope chunks
def chunk(rng, c, s, n=14, lean=(0, 0), jitter=(0.72, 1.0), squash=None):
    """Random polytope around an ellipsoid of half sizes `s`. Returns an (n, 4) plane array (normal, offset)."""
    v = rng.normal(size=(n, 3)); v /= np.linalg.norm(v, axis=1)[:, None]
    # Well spread normals so that no side stays open.
    for _ in range(60):
        d = v[:, None] - v[None]; r = np.linalg.norm(d, axis=2) + np.eye(n)
        v += 0.02 * (d / r[..., None] ** 3).sum(1); v /= np.linalg.norm(v, axis=1)[:, None]
    s = np.asarray(s, float)
    w = v / s; sup = 1 / np.linalg.norm(w, axis=1); nn = w * sup[:, None]     # tangent plane of the ellipsoid
    off = sup * rng.uniform(*jitter, size=n)
    lx, ly = np.tan(np.radians(lean))                                          # shear: the rock leans
    nn[:, 2] -= nn[:, 0] * lx + nn[:, 1] * ly
    L = np.linalg.norm(nn, axis=1); nn /= L[:, None]; off /= L
    return np.c_[nn, off + nn @ np.asarray(c, float)]


def pack(chunks):
    """Stack plane sets into one array plus start offsets."""
    return np.concatenate(chunks).astype(np.float64), np.cumsum([0] + [len(c) for c in chunks]).astype(np.int64)


@njit(**J)
def polys(x, y, z, P, O, kb, kc):
    """Smooth union (kc) of convex chunks with slightly bevelled edges (kb)."""
    d = 9.0
    for c in range(len(O) - 1):
        m = -9.0
        for i in range(O[c], O[c + 1]):
            q = P[i, 0] * x + P[i, 1] * y + P[i, 2] * z - P[i, 3]
            m = smax(m, q, kb) if i > O[c] else q
        d = smin(d, m, kc) if c else m
    return d


# ---------------------------------------------------------------- grid evaluation and meshing
def grid(lo, hi, h):
    lo = np.asarray(lo, float); n = np.ceil((np.asarray(hi, float) - lo) / h).astype(int) + 1
    print(f"  grid {n} = {n.prod()/1e6:.1f}M voxels at {h*1000:.2f} mm")
    return lo, n


def evaluate(field, lo, n, h, *args):
    @njit(parallel=True, **J)
    def run(lo, nx, ny, nz, h, args):
        out = np.empty((nx, ny, nz), np.float32)
        for i in prange(nx):
            x = lo[0] + i * h
            for j in range(ny):
                y = lo[1] + j * h
                for k in range(nz):
                    out[i, j, k] = field(x, y, lo[2] + k * h, *args)
        return out
    return run(lo, *map(int, n), h, args)


def at_points(fn, p, k, *args):
    """Evaluate fn(x, y, z, out_row, *args) for every point; k output channels."""
    @njit(parallel=True, **J)
    def run(p, k, args):
        out = np.zeros((len(p), k), np.float32)
        for i in prange(len(p)):
            fn(p[i, 0], p[i, 1], p[i, 2], out[i], *args)
        return out
    return run(np.ascontiguousarray(p, np.float64), k, args)


def clean(d, h, keep=1, min_voxels=400):
    """Close the border, drop floating crumbs, fill voids that do not reach the outside."""
    for a in range(3):
        s = [slice(None)] * 3
        for e in (0, -1): s[a] = e; d[tuple(s)] = np.maximum(d[tuple(s)], h)
    lab, n = ndi.label(d < 0)
    if n > 1:
        c = np.bincount(lab.ravel()); c[0] = 0; order = np.argsort(c)[::-1]
        ok = np.zeros(n + 1, bool); ok[order[:keep] if keep else order] = True; ok &= c > min_voxels; ok[0] = True
        d[~ok[lab]] = h
    lab, n = ndi.label(d >= 0)
    if n > 1: d[(lab != lab[0, 0, 0]) & (d >= 0)] = -h
    return d


def mesh(d, lo, h, step=1):
    from skimage.measure import marching_cubes
    v, f, _, _ = marching_cubes(d, 0.0, step_size=step, allow_degenerate=False)
    return v.astype(np.float32) * h + np.asarray(lo, np.float32), f.astype(np.int32)                 # outward winding for "negative inside" fields


def normals(v, f):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    fn = np.cross(b - a, c - a); n = np.empty_like(v)
    for i in range(3):
        n[:, i] = sum(np.bincount(f[:, q], fn[:, i], len(v)) for q in range(3))
    return (n / np.maximum(np.linalg.norm(n, axis=1), 1e-20)[:, None]).astype(np.float32)


def cavity(d, lo, h, v, sig):
    """Concavity at each scale: 0 flat, + in cavities, - on crests (blurred occupancy at the surface)."""
    occ = np.clip(0.5 - d / h, 0, 1).astype(np.float32); out = []
    cur, sc, done = occ, 1.0, 0.0
    for s in sorted(sig):
        need = s / h
        while np.sqrt(max(need ** 2 - done ** 2, 0)) / sc > 6 and min(cur.shape) > 24:       # go coarser for wide blurs
            cur = ndi.gaussian_filter(cur, 1.0, truncate=2.5); done = np.hypot(done, sc)
            cur = cur[::2, ::2, ::2]; sc *= 2
        g = ndi.gaussian_filter(cur, np.sqrt(max(need ** 2 - done ** 2, 0.01)) / sc, truncate=3)
        q = ((v - np.asarray(lo, np.float32)) / (h * sc)).T
        out.append((ndi.map_coordinates(g, q, order=1, mode="nearest") - 0.5) * 2)
    return np.stack(out, 1).astype(np.float32)


# ---------------------------------------------------------------- plates
def wrap_blend(a, m=0.14):
    """Make a plate truly periodic by cross-fading a border with the opposite side."""
    for ax in (0, 1):
        a = np.moveaxis(a, ax, 0); n = len(a); k = int(n * m)
        t = np.linspace(0, 1, k); t = (t * t * (3 - 2 * t)).reshape(-1, *[1] * (a.ndim - 1))
        head, tail = a[:k].copy(), a[n - k:].copy(); body = a[k:n - k]
        s = np.sqrt(t * t + (1 - t) ** 2); mu = a.mean(axis=(0, 1), keepdims=True)[0] if a.ndim == 3 else a.mean()
        seam = (tail * (1 - t) + head * t - mu) / s + mu                                       # variance preserving
        a = np.moveaxis(np.concatenate([seam, body]), 0, ax)
    return a


def plate(name, kind="materials", hp=38, flat=0.85):
    """Prepare <cache>/<name>_{alb,h}.png: de-lit periodic albedo and a relief map. Returns the relief as float32 -1..1."""
    alb, hgt = CACHE / f"{name}_alb.png", CACHE / f"{name}_h.png"; src = PLATES / kind / f"{name}.png"
    if not alb.exists() or alb.stat().st_mtime < src.stat().st_mtime:
        a = np.asarray(Image.open(src).convert("RGB")).astype(np.float32) / 255
        a = np.clip(wrap_blend(a), 0, 1); lum = a @ np.array([.3, .59, .11], np.float32)
        lo = ndi.gaussian_filter(lum, hp, mode="wrap"); mid = ndi.gaussian_filter(lum, 5, mode="wrap")
        gain = (lum.mean() / np.maximum(lo, .03)) ** flat                                      # flatten slow brightness
        # Pull painted-in shadows up: plates carry some baked shading in their pits.
        sh = np.clip(mid / np.maximum(lo, .03), .35, 1); gain *= sh ** (-0.45 * flat)
        Image.fromarray((np.clip(a * gain[..., None], 0, 1) * 255 + .5).astype(np.uint8)).save(alb)
        q = ndi.gaussian_filter(lum, .7, mode="wrap") - lo; q /= np.percentile(np.abs(q), 98)
        Image.fromarray((np.clip(q * .5 + .5, 0, 1) * 65535).astype(np.uint16)).save(hgt)
    return np.asarray(Image.open(hgt)).astype(np.float32) / 32767.5 - 1


@njit(**J)
def samp(T, u, v):
    """Bilinear periodic lookup; u to the right, v up, in tiles."""
    H, W = T.shape
    x = (u - np.floor(u)) * W; y = (1 - (v - np.floor(v))) * H
    i = int(x); j = int(y); a = x - i; b = y - j
    i0 = i % W; i1 = (i + 1) % W; j0 = j % H; j1 = (j + 1) % H
    return (T[j0, i0] * (1 - a) + T[j0, i1] * a) * (1 - b) + (T[j1, i0] * (1 - a) + T[j1, i1] * a) * b


@njit(parallel=True, **J)
def tri_relief(T, p, n, tile, sharp=6.0):
    """Triplanar relief lookup that matches the shader's mapping (see materials.py: triplanar)."""
    out = np.empty(len(p), np.float32)
    for i in prange(len(p)):
        x, y, z = p[i, 0] / tile, p[i, 1] / tile, p[i, 2] / tile
        a, b, c = abs(n[i, 0]) ** sharp, abs(n[i, 1]) ** sharp, abs(n[i, 2]) ** sharp; s = a + b + c + 1e-12
        out[i] = (samp(T, y, z) * a + samp(T, x + .37, z + .11) * b + samp(T, x + .71, y + .53) * c) / s
    return out


# ---------------------------------------------------------------- output
def crumbs(v, f, share=.003):
    """Drop loose bits that the coarser grid cut off."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.r_[f[:, :2], f[:, 1:]]; n, lab = connected_components(coo_matrix((np.ones(len(e), bool), (e[:, 0], e[:, 1])), (len(v), len(v))), directed=False)
    if n == 1: return v, f
    keep = np.bincount(lab[f[:, 0]], minlength=n) > share * len(f); f = f[keep[lab[f[:, 0]]]]; u, i = np.unique(f, return_inverse=True); return v[u], i.reshape(-1, 3)


def save(id, v, f, attrs, low=None, **meta):
    """Write the high-poly (and the lighter source for the low-poly) for the Blender stage."""
    import json
    v = np.asarray(v, np.float32); out = {"v": v, "f": f.astype(np.int32)}
    for k, a in attrs.items(): out["a_" + k] = np.asarray(a, np.float32)
    if low is not None:
        low = (*crumbs(low[0], low[1]), *low[2:])
        out["lv"], out["lf"] = low[0].astype(np.float32), low[1].astype(np.int32)
        if len(low) > 2: out["luv"] = low[2].astype(np.float32)
    out["meta"] = np.array(json.dumps(meta))
    np.savez(CACHE / f"{id}.npz", **out)
    print(f"  saved {id}: {len(f)/1e6:.2f}M tris, size {np.ptp(v, axis=0).round(3)}")


class Timer:
    def __init__(s, t): s.t = t
    def __enter__(s): s.a = time.time()
    def __exit__(s, *a): print(f"  {s.t}: {time.time()-s.a:.1f}s")
