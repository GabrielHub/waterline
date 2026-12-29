"""Numpy geometry kernel for the decor builders: noise, signed-distance sculpting (OpenVDB), swept and turned parts.
All lengths in metres, Blender frame (Z up, front faces -Y)."""
import math, os
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import openvdb as vdb

F32 = np.float32
VOX = float(os.environ.get("DECOR_VOX", 1))  # coarser voxels for quick lookdev
_pool = ThreadPoolExecutor(8)
_rng = np.random.default_rng(12345)
_G = _rng.normal(size=(256, 3)).astype(F32)
_G /= np.linalg.norm(_G, axis=1, keepdims=True)
_PERM = np.concatenate([_rng.permutation(256)] * 3).astype(np.int32)


def smoothstep(x, lo=0.0, hi=1.0):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def _chunks(fn, P, size=120_000):
    n = len(P)
    if n <= size:
        return fn(P)
    return np.concatenate(list(_pool.map(lambda i: fn(P[i:i + size]), range(0, n, size))))


def _perlin(P):
    i = np.floor(P).astype(np.int32)
    f = P - i
    i &= 255
    u = f * f * f * (f * (f * 6 - 15) + 10)
    out = np.zeros(len(P), F32)
    for dx in (0, 1):
        wx = u[:, 0] if dx else 1 - u[:, 0]
        a = _PERM[i[:, 0] + dx]
        for dy in (0, 1):
            wy = wx * (u[:, 1] if dy else 1 - u[:, 1])
            b = _PERM[a + i[:, 1] + dy]
            for dz in (0, 1):
                g = _G[_PERM[b + i[:, 2] + dz]]
                d = g[:, 0] * (f[:, 0] - dx) + g[:, 1] * (f[:, 1] - dy) + g[:, 2] * (f[:, 2] - dz)
                out += wy * (u[:, 2] if dz else 1 - u[:, 2]) * d
    return out * 1.6


def perlin(P, freq=1.0, seed=0):
    off = np.array([seed * 17.13 % 97, seed * 7.77 % 89, seed * 3.31 % 83], F32)
    return _chunks(lambda q: _perlin(q * freq + off), np.asarray(P, F32))


def fbm(P, freq, octaves=4, seed=0, gain=0.5, lac=2.03, ridged=False):
    """Fractal noise, roughly in [-1, 1]. `freq` may be a scalar or a per-axis triple (stretched grain)."""
    f = np.asarray(freq, F32)
    amp, tot, out = 1.0, 0.0, 0.0
    for o in range(octaves):
        n = perlin(P, f, seed + o * 11)
        out = out + amp * ((1 - 2 * np.abs(n)) if ridged else n)
        tot += amp
        amp *= gain
        f = f * lac
    return out / tot


def worley(P, freq=1.0, seed=0):
    """Returns (F1, F2, cell value) for a jittered cell pattern."""
    off = np.array([seed * 5.13 % 97, seed * 2.77 % 89, seed * 9.31 % 83], F32)
    f = np.asarray(freq, F32)

    def run(q):
        q = q * f + off
        i = np.floor(q).astype(np.int32)
        fr = q - i
        d1 = np.full(len(q), 9, F32); d2 = d1.copy(); idv = np.zeros(len(q), F32)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    h = _PERM[_PERM[_PERM[(i[:, 0] + dx) & 255] + ((i[:, 1] + dy) & 255)] + ((i[:, 2] + dz) & 255)]
                    j = _G[h] * 0.45 + 0.5
                    d = np.sqrt((dx + j[:, 0] - fr[:, 0]) ** 2 + (dy + j[:, 1] - fr[:, 1]) ** 2 + (dz + j[:, 2] - fr[:, 2]) ** 2)
                    near = d < d1
                    d2 = np.where(near, d1, np.minimum(d2, d))
                    idv = np.where(near, h / 255.0, idv).astype(F32)
                    d1 = np.minimum(d1, d)
        return np.stack([d1, d2, idv], 1)
    r = _chunks(run, np.asarray(P, F32), 60_000)
    return r[:, 0], r[:, 1], r[:, 2]


# ------------------------------------------------------------------ vectors and transforms
def unit(v):
    v = np.asarray(v, F32)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def rot(axis, deg):
    a = math.radians(deg)
    x, y, z = unit(np.array({"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}[axis] if isinstance(axis, str) else axis, F32))
    c, s = math.cos(a), math.sin(a)
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
                     [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
                     [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]], F32)


def euler(x=0, y=0, z=0):
    return rot("z", z) @ rot("y", y) @ rot("x", x)


# ------------------------------------------------------------------ plain meshes: (V, list of quad and triangle index arrays)
class Mesh:
    """Triangle and quad soup with named per-vertex attributes."""

    def __init__(s, V, Q=None, T=None, attrs=None):
        s.V = np.asarray(V, F32).reshape(-1, 3)
        s.Q = np.zeros((0, 4), np.int32) if Q is None else np.asarray(Q, np.int32).reshape(-1, 4)
        s.T = np.zeros((0, 3), np.int32) if T is None else np.asarray(T, np.int32).reshape(-1, 3)
        s.at = attrs or {}

    def copy(s):
        return Mesh(s.V.copy(), s.Q.copy(), s.T.copy(), {k: v.copy() for k, v in s.at.items()})

    def xf(s, R=None, t=(0, 0, 0), scale=1.0):
        s.V = s.V * np.asarray(scale, F32)
        if R is not None:
            s.V = s.V @ np.asarray(R, F32).T
        s.V = s.V + np.asarray(t, F32)
        return s

    def deform(s, fn):
        s.V = np.asarray(fn(s.V), F32)
        return s

    def tris(s):
        return np.concatenate([s.T, s.Q[:, [0, 1, 2]], s.Q[:, [0, 2, 3]]]) if len(s.Q) else s.T

    def flip(s):
        s.Q, s.T = s.Q[:, ::-1], s.T[:, ::-1]
        return s

    def volume(s):
        T = s.tris(); V = s.V.astype(np.float64); V = V - V.mean(0); a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]      # thin wires need the precision
        return float((np.cross(a, b) * c).sum() / 6)

    def outward(s):
        return s.flip() if s.volume() < 0 else s

    def normals(s):
        T = s.tris()
        a, b, c = s.V[T[:, 0]], s.V[T[:, 1]], s.V[T[:, 2]]
        fn = np.cross(b - a, c - a)
        N = np.zeros_like(s.V)
        for k in range(3):
            for ax in range(3):
                N[:, ax] += np.bincount(T[:, k], fn[:, ax], len(s.V)).astype(F32)
        return unit(N)

    def edges(s):
        e = [s.T[:, [0, 1]], s.T[:, [1, 2]], s.T[:, [2, 0]], s.Q[:, [0, 1]], s.Q[:, [1, 2]], s.Q[:, [2, 3]], s.Q[:, [3, 0]]]
        e = np.sort(np.concatenate(e), 1)
        k = np.unique(e[:, 0].astype(np.int64) * len(s.V) + e[:, 1])
        return np.stack([k // len(s.V), k % len(s.V)], 1).astype(np.int32)

    def smooth(s, X=None, iters=10, lam=0.6):
        """Laplacian smoothing of any vertex array."""
        X = (s.V if X is None else X).astype(np.float64)
        E = s.edges(); n = len(s.V)
        one = X.ndim == 1
        if one:
            X = X[:, None]
        deg = np.maximum(np.bincount(E[:, 0], minlength=n) + np.bincount(E[:, 1], minlength=n), 1)[:, None]
        for _ in range(iters):
            S = np.stack([np.bincount(E[:, 0], X[E[:, 1], c], n) + np.bincount(E[:, 1], X[E[:, 0], c], n) for c in range(X.shape[1])], 1)
            X = X + lam * (S / deg - X)
        X = X.astype(F32)
        return X[:, 0] if one else X


def merge(ms):
    V, Q, T, n = [], [], [], 0
    keys = set.intersection(*[set(m.at) for m in ms]) if ms else set()
    for m in ms:
        V.append(m.V); Q.append(m.Q + n); T.append(m.T + n); n += len(m.V)
    return Mesh(np.concatenate(V), np.concatenate(Q), np.concatenate(T), {k: np.concatenate([m.at[k] for m in ms]) for k in keys})


def grid_faces(nu, nv, wrap_u=False, wrap_v=False):
    iu = np.arange(nu if wrap_u else nu - 1); iv = np.arange(nv if wrap_v else nv - 1)
    U, W = np.meshgrid(iu, iv, indexing="ij")
    U, W = U.ravel(), W.ravel()
    f = lambda a, b: (a % nu) * nv + (b % nv)
    return np.stack([f(U, W), f(U + 1, W), f(U + 1, W + 1), f(U, W + 1)], 1)


def resample(P, step):
    """Resample a polyline of any dimension at even spacing."""
    P = np.asarray(P, np.float64)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[:, :3] if P.shape[1] > 3 else P, axis=0), axis=1))]
    n = max(2, int(round(d[-1] / step)) + 1)
    t = np.linspace(0, d[-1], n)
    return np.stack([np.interp(t, d, P[:, k]) for k in range(P.shape[1])], 1).astype(F32)


def spline(P, step=None, n=24, closed=False):
    """Catmull-Rom through control points of any dimension; optional even resampling."""
    P = np.asarray(P, np.float64)
    Q = np.concatenate([P[-1:], P, P[:2]]) if closed else np.concatenate([2 * P[:1] - P[1:2], P, 2 * P[-1:] - P[-2:-1]])
    t = np.linspace(0, 1, n, endpoint=False)[:, None]
    out = []
    for i in range(len(Q) - 3):
        a, b, c, d = Q[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed:
        out.append(P[-1:])
    out = np.concatenate(out)
    if closed:
        out = np.concatenate([out, out[:1]])
    return resample(out, step) if step else out.astype(F32)


def lathe(profile, segs=256, closed_profile=False):
    """Turned solid around Z from an (r, z) polyline. An open profile must start and end on the axis (r = 0) to be watertight."""
    p = np.asarray(profile, F32)
    a = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    V = np.stack([np.outer(np.cos(a), np.maximum(p[:, 0], 1e-6)), np.outer(np.sin(a), np.maximum(p[:, 0], 1e-6)), np.tile(p[:, 1], (segs, 1))], -1).reshape(-1, 3)
    return Mesh(V, grid_faces(segs, len(p), True, closed_profile)).outward()


def prism(poly, z0, z1):
    """Extrude a closed 2D polygon (convex or star-shaped about its centroid) from z0 to z1."""
    p = np.asarray(poly, F32); n = len(p); c = p.mean(0)
    V = np.concatenate([np.c_[p, np.full(n, z0)], np.c_[p, np.full(n, z1)], [[c[0], c[1], z0], [c[0], c[1], z1]]]).astype(F32)
    i = np.arange(n); j = (i + 1) % n
    return Mesh(V, np.stack([i, j, j + n, i + n], 1), np.concatenate([np.stack([j, i, np.full(n, 2 * n)], 1), np.stack([i + n, j + n, np.full(n, 2 * n + 1)], 1)])).outward()


def box(sx, sy, sz, center=(0, 0, 0)):
    h = np.array([sx, sy, sz], F32) / 2
    V = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], F32) * h + np.array(center, F32)
    Q = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
    return Mesh(V, Q).outward()


def frames(P, up=(0, 0, 1), closed=False):
    """Rotation-minimising frames along a polyline: returns tangent, normal, binormal."""
    P = np.asarray(P, np.float64)
    T = np.gradient(P, axis=0)
    if closed:
        T[0] = T[-1] = P[1] - P[-2]
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
    u = np.asarray(up, np.float64)
    n = u - T[0] * (u @ T[0])
    if np.linalg.norm(n) < 1e-3:
        n = np.array([1.0, 0, 0]) - T[0] * T[0][0]
    n /= np.linalg.norm(n)
    N = [n]
    for i in range(1, len(P)):
        n = N[-1] - T[i] * (N[-1] @ T[i])
        N.append(n / max(np.linalg.norm(n), 1e-12))
    N = np.array(N)
    return T.astype(F32), N.astype(F32), np.cross(T, N).astype(F32)


def sweep(P, section, scale=None, up=(0, 0, 1), closed=False, twist=None, attr=True):
    """Sweep a closed 2D section (k, 2) along a path. Stores texture coords `pc` (grain along local Z) and capped ends."""
    P = np.asarray(P, F32); S = np.asarray(section, F32); n, k = len(P), len(S)
    T, N, B = frames(P, up, closed)
    sc = np.ones(n, F32) if scale is None else np.asarray(scale, F32)
    sc = sc[:, None] if sc.ndim == 1 else sc
    sec = S[None] * (sc[:, None, :] if sc.shape[1] == 2 else sc[:, :, None])
    if twist is not None:
        c, s_ = np.cos(twist)[:, None], np.sin(twist)[:, None]
        sec = np.stack([sec[..., 0] * c - sec[..., 1] * s_, sec[..., 0] * s_ + sec[..., 1] * c], -1)
    if closed:
        # Spread the frame's closing error evenly around the loop.
        err = math.atan2(float(N[-1] @ B[0]), float(N[-1] @ N[0]))
        a = -err * np.linspace(0, 1, n)
        N, B = N * np.cos(a)[:, None] + B * np.sin(a)[:, None], B * np.cos(a)[:, None] - N * np.sin(a)[:, None]
        P, N, B, sec, n = P[:-1], N[:-1], B[:-1], sec[:-1], n - 1
    V = P[:, None] + N[:, None] * sec[..., :1] + B[:, None] * sec[..., 1:]
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))].astype(F32)
    pc = np.concatenate([sec, np.repeat(L[:, None, None], k, 1)], -1).reshape(-1, 3)
    V = V.reshape(-1, 3); Q = grid_faces(n, k, closed, True); T3 = None
    if not closed:
        V = np.concatenate([V, P[:1], P[-1:]]); pc = np.concatenate([pc, [[0, 0, 0], [0, 0, L[-1]]]])
        i = np.arange(k); j = (i + 1) % k
        T3 = np.concatenate([np.stack([j, i, np.full(k, n * k)], 1), np.stack([(n - 1) * k + i, (n - 1) * k + j, np.full(k, n * k + 1)], 1)])
    m = Mesh(V, Q, T3, {"pc": pc.astype(F32)} if attr else {})
    return m.outward()


def circle(r, k=24, ry=None):
    a = np.linspace(0, 2 * np.pi, k, endpoint=False)
    return np.stack([np.cos(a) * r, np.sin(a) * (r if ry is None else ry)], 1)


def round_rect(w, h, r, k=6):
    """Rounded rectangle section, counter-clockwise."""
    out = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        a = np.radians(np.linspace(a0, a0 + 90, k))
        out.append(np.stack([cx + r * np.cos(a), cy + r * np.sin(a)], 1))
    return np.concatenate(out)


def ellipsoid(r, segs=48, rings=24):
    t = np.linspace(-np.pi / 2, np.pi / 2, rings)
    m = lathe(np.stack([np.cos(t), np.sin(t)], 1), segs)
    return m.xf(scale=r)


# ------------------------------------------------------------------ signed distance sculpting
class SDF:
    """Dense narrow-band signed distance block. Negative inside."""

    def __init__(s, lo, hi, vox, band=6):
        vox = float(vox) * VOX
        s.vox = vox; s.B = band * s.vox
        s.i0 = np.floor(np.asarray(lo, np.float64) / vox).astype(int) - band - 2
        i1 = np.ceil(np.asarray(hi, np.float64) / vox).astype(int) + band + 2
        s.a = np.full(tuple(i1 - s.i0), s.B, F32)
        s.tr = vdb.createLinearTransform(s.vox)
        s.marks = []  # (kind, function) evaluated on the finished surface
        s.unions = 0

    @classmethod
    def of(cls, meshes, vox, band=6, pad=0.0):
        meshes = meshes if isinstance(meshes, (list, tuple)) else [meshes]
        lo = np.min([m.V.min(0) for m in meshes], 0) - pad; hi = np.max([m.V.max(0) for m in meshes], 0) + pad
        s = cls(lo, hi, vox, band)
        for m in meshes:
            s.add(m)
        return s

    def _raster(s, m):
        g = vdb.FloatGrid.createLevelSetFromPolygons(m.V.astype(F32), triangles=m.T.astype(np.uint32) if len(m.T) else None,
                                                     quads=m.Q.astype(np.uint32) if len(m.Q) else None, transform=s.tr, halfWidth=s.B / s.vox)
        lo = np.floor(m.V.min(0) / s.vox).astype(int) - 8 - s.i0; hi = np.ceil(m.V.max(0) / s.vox).astype(int) + 9 - s.i0
        lo = np.clip(lo, 0, s.a.shape); hi = np.clip(hi, 0, s.a.shape)
        b = np.empty(tuple(hi - lo), F32)
        g.copyToArray(b, ijk=tuple(int(x) for x in lo + s.i0))
        return tuple(slice(int(l), int(h)) for l, h in zip(lo, hi)), b

    def add(s, m, k=0.0):
        """Union, with optional smooth blend radius k. The block grows when the new piece sticks out of it."""
        lo = np.floor(m.V.min(0) / s.vox).astype(int) - 9; hi = np.ceil(m.V.max(0) / s.vox).astype(int) + 10
        p0 = np.maximum(s.i0 - lo, 0); p1 = np.maximum(hi - s.i0 - np.array(s.a.shape), 0)
        if p0.any() or p1.any():
            s.a = np.pad(s.a, [(int(x), int(y)) for x, y in zip(p0, p1)], constant_values=s.B); s.i0 = s.i0 - p0
        sl, b = s._raster(m)
        s._union(sl, b, k)
        return s

    def fuse(s):
        """Rebuild true distances after unions, so shapes that only touch have no hidden seam a later displacement could open."""
        if getattr(s, "unions", 0) > 1:
            m = s.mesh(0.5 * s.vox); s.a.fill(s.B)
            sl, b = s._raster(m); s.a[sl] = np.clip(b + 0.5 * s.vox, -s.B, s.B)
        s.unions = 0
        return s

    def _union(s, sl, b, k=0.0):
        s.unions = getattr(s, "unions", 0) + 1
        a = s.a[sl]
        if k > 0:
            h = np.maximum(k - np.abs(a - b), 0) / k; m = np.minimum(a, b)
            s.a[sl] = np.maximum(m - h * h * k * 0.25 * np.clip((s.B - m) / (0.25 * s.B), 0, 1), -s.B)      # no blend where both are clipped
        else:
            np.minimum(a, b, out=a)

    def sub(s, m, k=0.0):
        sl, b = s._raster(m)
        a = s.a[sl]
        if k > 0:
            h = np.maximum(k - np.abs(a + b), 0) / k; m = np.maximum(a, -b)
            s.a[sl] = np.minimum(m + h * h * k * 0.25 * np.clip((s.B + m) / (0.25 * s.B), 0, 1), s.B)
        else:
            np.maximum(a, -b, out=a)
        return s

    def inter(s, m):
        sl, b = s._raster(m)
        full = np.full_like(s.a, s.B); full[sl] = b
        np.maximum(s.a, full, out=s.a)
        return s

    def slab(s, lo, hi):
        l = np.clip(np.floor(np.asarray(lo) / s.vox).astype(int) - s.i0, 0, s.a.shape)
        h = np.clip(np.ceil(np.asarray(hi) / s.vox).astype(int) + 1 - s.i0, 0, s.a.shape)
        return tuple(slice(int(x), int(y)) for x, y in zip(l, h))

    def coords(s, sl=None):
        """Broadcastable coordinate arrays for a region."""
        sl = sl or tuple(slice(0, n) for n in s.a.shape)
        ax = [((np.arange(q.start, q.stop) + s.i0[k]) * s.vox).astype(F32) for k, q in enumerate(sl)]
        return ax[0][:, None, None], ax[1][None, :, None], ax[2][None, None, :]

    def pts(s, idx):
        return np.stack([(idx[k] + s.i0[k]) * s.vox for k in range(3)], 1).astype(F32)

    def band(s, w=None):
        w = s.B * 0.9 if w is None else w
        idx = np.nonzero(np.abs(s.a) < w)
        return idx, s.pts(idx)

    def displace(s, fn, w=None):
        """Offset the surface outward by fn(P) metres."""
        s.fuse()
        if w is None:
            # Only the shell the surface can move through needs updating.
            idx, P = s.band(s.vox * 0.6)
            w = min(s.B * 0.9, float(np.abs(fn(P[:: max(1, len(P) // 4000)])).max()) * 1.5 + 2.6 * s.vox)
        idx, P = s.band(w)
        v = s.a[idx] - fn(P)
        s.a[idx] = np.clip(v, -s.B, s.B)
        return s

    def implicit(s, f, k=0.0):
        """Union with an implicit function f(X, Y, Z) that is close to a true distance near its surface."""
        X, Y, Z = s.coords()
        s._union(tuple(slice(0, n) for n in s.a.shape), np.clip(f(X, Y, Z), -s.B, s.B).astype(F32), k)
        return s

    def grow(s, fn, w=None, mark="sel"):
        """Growth on the surface, e.g. moss. fn(P, up) returns thickness in metres; the covered area is recorded for the shader."""
        idx, P = s.band(w or s.B * 0.85)
        k = np.clip(idx[2], 1, s.a.shape[2] - 2)
        up = np.clip((s.a[idx[0], idx[1], k + 1] - s.a[idx[0], idx[1], k - 1]) / (2 * s.vox), -1, 1)
        h = fn(P, up)
        s.a[idx] = np.clip(s.a[idx] - h, -s.B, s.B)
        s.growth = getattr(s, "growth", []) + [(mark, fn)]
        return s

    def blurred(s, iters=4):
        a = s.a.copy()
        for _ in range(iters):
            for ax in range(3):
                b = np.moveaxis(a, ax, 0)
                c = b.copy()
                c[1:-1] = (b[:-2] + b[1:-1] * 2 + b[2:]) * 0.25
                a = np.moveaxis(c, 0, ax)
        return np.ascontiguousarray(a)

    def despike(s, iters=2):
        """Uniform light opening: removes needles and razor edges that no real stone keeps."""
        s.fuse()
        b = s.blurred(iters); np.maximum(s.a, b, out=s.a, where=np.abs(s.a) < s.B * 0.8)
        return s

    def wear(s, iters=8, amount=1.0, freq=60, seed=0, lo=-0.3, hi=0.5, keep=None):
        """Round convex edges unevenly, the way handling and currents do. Concave creases stay crisp."""
        s.fuse(); b = s.blurred(iters)
        idx, P = s.band(s.B * 0.8)
        m = smoothstep(fbm(P, freq, 3, seed), lo, hi) * amount
        if keep is not None:
            m = m * keep(P)
        a = s.a[idx]
        s.a[idx] = a + np.maximum(b[idx] - a, 0) * m
        return s

    def cut(s, q, n, amp=0.0, freq=60, seed=0, octaves=5, mark="brk", bowl=0.0, facet=0.5):
        """Remove everything on the +n side of a rough fracture plane."""
        s.fuse()
        q, n = np.asarray(q, F32), unit(n)
        t1 = unit(np.cross(n, [0.3, 0.8, 0.52])); t2 = np.cross(n, t1)

        def h(P):
            r = P - q
            X = np.stack([r @ t1, r @ t2, np.zeros(len(P), F32)], 1)
            v = fbm(X, freq, octaves, seed, 0.52)
            if facet:
                # Cleavage facets: each cell leans its own way, so the break reads as split crystal planes.
                w = X + fbm(X, freq * 1.1, 2, seed + 3)[:, None] * 0.35 / freq
                f1, f2, c = worley(w, freq * 0.8, seed + 5)
                lean = (X[:, 0] * np.cos(c * 40) + X[:, 1] * np.sin(c * 40)) * freq
                v = v * (1 - facet * 0.5) + facet * (0.45 * np.sin(lean * 2.2 + c * 17) + 0.35 * (c - 0.5))
            return amp * v - bowl * ((X ** 2).sum(1))
        # bowl < 0 scoops a hollow scar that dies out away from q; bowl > 0 leaves a domed break.
        X, Y, Z = s.coords()
        d = (X - q[0]) * n[0] + (Y - q[1]) * n[1] + (Z - q[2]) * n[2]
        if bowl:
            d = d + bowl * np.maximum((X - q[0]) ** 2 + (Y - q[1]) ** 2 + (Z - q[2]) ** 2 - d * d, 0)
        w = amp * 1.6 + s.B
        far = d > w
        near = (np.abs(d) <= w) & (s.a < s.B)
        s.a[far] = s.B
        del far
        idx = np.nonzero(near); del near
        P = s.pts(idx)
        f = d[idx] - (h(P) + (bowl * (((P - q) ** 2).sum(1) - ((P - q) @ n) ** 2) if bowl else 0))
        s.a[idx] = np.clip(np.maximum(s.a[idx], f), -s.B, s.B)
        if mark:
            s.marks.append((mark, lambda P: np.abs((P - q) @ n - h(P))))
        return s

    def scoop(s, c, r, seed=0, rough=0.05, mark="brk", reach=None, limit=None):
        """Conchoidal chip: subtract a noisy ball."""
        c = np.asarray(c, F32)
        if reach is None:
            sl = s.slab(c - r * 1.3 - s.B, c + r * 1.3 + s.B)
        else:
            sl = s.slab(reach[0] - reach[1], reach[0] + reach[1])
        X, Y, Z = s.coords(sl)
        d = np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2)
        a = s.a[sl]
        idx = np.nonzero((d < r * (1 + rough * 1.6) + s.B) & (a < s.B))
        if not len(idx[0]):
            return s
        P = np.stack([X[idx[0], 0, 0], Y[0, idx[1], 0], Z[0, 0, idx[2]]], 1)
        f = lambda P: r * (1 + rough * fbm(P, 2.2 / r, 4, seed)) - np.linalg.norm(P - c, axis=1)
        v = f(P)
        if limit is not None and (a[idx][v > 0] < -min(limit, s.B * 0.9)).any():
            return s  # would bore into the body instead of flaking the edge
        a[idx] = np.clip(np.maximum(a[idx], v), -s.B, s.B)
        if mark:
            s.marks.append((mark, lambda P: np.where(np.linalg.norm(P - c, axis=1) < r * 1.4, np.abs(f(P)), 1.0)))
        return s

    def edge_points(s, n, iters=6, thresh=0.35, seed=0, region=None):
        """Random surface points on convex edges, with outward directions."""
        rng = np.random.default_rng(seed)
        b = s.blurred(iters)
        idx = np.nonzero(np.abs(s.a) < s.vox * 0.7)
        conv = (b[idx] - s.a[idx]) / s.vox
        ok = np.nonzero(conv > thresh * np.percentile(conv, 99.5))[0]
        P = s.pts([i[ok] for i in idx])
        if region is not None:
            k = region(P); P, ok = P[k], ok[k]
        if not len(P):
            return P, P
        pick = rng.choice(len(P), min(n, len(P)), replace=False)
        I = [i[ok[pick]] for i in idx]
        g = np.stack([b[tuple(np.clip(I[k] + (k == ax), 0, s.a.shape[k] - 1) for k in range(3))] -
                      b[tuple(np.clip(I[k] - (k == ax), 0, s.a.shape[k] - 1) for k in range(3))] for ax in range(3)], 1)
        return P[pick], unit(g)

    def chip(s, n, size=(0.002, 0.008), seed=0, region=None, depth=0.3, power=2.0, rough=0.03, maxcut=1.0, **kw):
        """Flake chips off convex edges with shallow, large-radius cuts. Many small, few large."""
        rng = np.random.default_rng(seed + 99)
        P, N = s.edge_points(n, seed=seed, region=region)
        for i in range(len(P)):
            w = size[0] + (size[1] - size[0]) * rng.random() ** power
            r = w * rng.uniform(1.8, 4.0); t = w * depth * rng.uniform(0.6, 1.4)
            d = unit(N[i] + rng.normal(size=3) * 0.3)
            s.scoop(P[i] + d * (r - t), r, seed + i, rough=rough * w / r, reach=(P[i], w * 2.2 + s.B), limit=min(t * 1.3 + s.vox, maxcut), **kw)
        return s

    def pits(s, freq, depth, density=0.3, seed=0, stretch=(1, 1, 1), size=0.35):
        """Natural voids: cell pattern keeps only a share of the cells."""
        def fn(P):
            f1, _, c = worley(P * np.array(stretch, F32), freq, seed)
            r = size * (0.4 + 1.2 * np.clip(density - c, 0, 1) / max(density, 1e-3)) * (c < density)
            return -depth * np.clip(1 - f1 / np.maximum(r, 1e-4), 0, 1) ** 0.6
        return s.displace(fn)

    def mesh(s, iso=0.0):
        g = vdb.FloatGrid(s.B)
        g.copyFromArray(s.a, ijk=tuple(int(x) for x in s.i0), tolerance=0.0)
        g.transform = s.tr
        P, Q = g.convertToQuads(iso)
        return Mesh(P, Q.astype(np.int32))

    def sample(s, arr, P):
        q = P / s.vox - s.i0
        i = np.clip(np.floor(q).astype(int), 0, np.array(arr.shape) - 2); f = (q - i).astype(F32)
        out = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                    out = out + w * arr[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz]
        return out

    def finish(s, keep_largest=True, pc=None, fine=4, broad=30):
        """Mesh the block and attach the masks the shaders need."""
        m = s.fuse().mesh()
        if keep_largest:
            m = drop_floaters(m)
        b1 = s.blurred(fine)
        c1 = s.sample(b1, m.V) / s.vox
        # The broad curvature pass runs on a third-resolution copy.
        lowres = SDF.__new__(SDF); lowres.a = s.a[1::3, 1::3, 1::3].copy(); lowres.vox = s.vox * 3; lowres.i0 = (s.i0 + 1) / 3
        b2 = lowres.blurred(max(2, round(broad / 9)))
        c2 = (lowres.sample(b2, m.V) - lowres.sample(lowres.a, m.V)) / s.vox
        del b2, lowres
        m.at["edge"] = np.clip(c1 * 1.6, 0, 1).astype(F32)
        m.at["cav"] = np.clip(-c1 * 1.6, 0, 1).astype(F32)
        m.at["edge2"] = np.clip(c2 * 0.35, 0, 1).astype(F32)
        m.at["cav2"] = np.clip(-c2 * 0.35, 0, 1).astype(F32)
        for kind in {k for k, _ in s.marks} | {"brk"}:
            d = np.full(len(m.V), 1.0, F32)
            for k, f in s.marks:
                if k == kind:
                    d = np.minimum(d, f(m.V))
            m.at[kind] = (1 - smoothstep(d, s.vox * 0.8, s.vox * 2.5)).astype(F32)
        if getattr(s, "growth", None):
            nz = m.normals()[:, 2]
            for kind, f in s.growth:
                h = f(m.V, nz); m.at[kind] = np.maximum(m.at.get(kind, 0), smoothstep(h, 0.0, max(float(h.max()), 1e-6) * 0.4)).astype(F32)
        m.at["pc"] = m.V.copy() if pc is None else np.asarray(pc(m.V), F32)
        return m


def drop_floaters(m, min_share=0.01):
    """Remove disconnected crumbs left by cuts."""
    n = len(m.V); lab = np.arange(n)
    E = m.edges()
    while True:
        lo = np.minimum(lab[E[:, 0]], lab[E[:, 1]])
        new = lab.copy()
        np.minimum.at(new, lab[E[:, 0]], lo); np.minimum.at(new, lab[E[:, 1]], lo)
        new = new[new]
        if (new == lab).all():
            break
        lab = new
    u, inv, cnt = np.unique(lab, return_inverse=True, return_counts=True)
    ok = cnt[inv] >= cnt.max() * min_share
    if ok.all():
        return m
    idx = np.cumsum(ok) - 1
    Q = m.Q[ok[m.Q].all(1)] if len(m.Q) else m.Q
    T = m.T[ok[m.T].all(1)] if len(m.T) else m.T
    return Mesh(m.V[ok], idx[Q], idx[T], {k: v[ok] for k, v in m.at.items()})


# ------------------------------------------------------------------ masonry helpers
def mould_rect(profile, hw, hd):
    """Moulding that runs round a rectangle with mitred corners. profile: (projection, z) from bottom to top."""
    p = np.asarray(profile, F32); n = len(p)
    c = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]], F32)
    V = np.concatenate([np.c_[c * [hw + o, hd + o], np.full(4, z)] for o, z in p]).astype(F32)
    i = np.arange(n - 1)[:, None] * 4 + np.arange(4)[None]; j = np.arange(n - 1)[:, None] * 4 + (np.arange(4)[None] + 1) % 4
    Q = np.stack([i, j, j + 4, i + 4], -1).reshape(-1, 4)
    k = 4 * (n - 1)
    return Mesh(V, np.concatenate([Q, [[3, 2, 1, 0], [k, k + 1, k + 2, k + 3]]])).outward()


def _h(a, seed):
    return _PERM[(np.asarray(a).astype(np.int64) * 37 + seed * 101) & 511] / 255.0


def ashlar(course, block, seed=0, z0=0.0, groove=(0.0008, 0.0014), jitter=0.0006, y_joint=True, x0=0.0):
    """Displacement for coursed blocks: recessed joints with worn arrises, and every block set slightly differently."""
    def fn(P):
        P = P + (fbm(P, 90, 2, seed + 3) * 0.0006)[:, None]
        t = (P[:, 2] - z0) / course; row = np.floor(t); rz = np.minimum(t - row, 1 - t + row) * course
        u = (P[:, 0] - x0) / block + _h(row, seed) * 1.0; col = np.floor(u); rx = np.minimum(u - col, 1 - u + col) * block
        d = np.minimum(rz, rx)
        side = 0
        if y_joint:
            yo = (_h(row, seed + 5) - 0.5) * 0.5 * block
            d = np.minimum(d, np.abs(P[:, 1] - yo)); side = (P[:, 1] > yo) * 13
        j = (_h(row * 7 + col * 3 + side, seed + 9) - 0.5) * 2 * jitter
        return j - groove[1] * (1 - smoothstep(d, groove[0] * 0.35, groove[0] * 1.6))
    return fn


def mould_poly(profile, n=6, phase=0.0, cap=True):
    """Moulding on a regular polygon. profile: (apothem, z) bottom to top."""
    p = np.asarray(profile, F32); a = np.radians(np.arange(n) * 360 / n + phase); c = np.stack([np.cos(a), np.sin(a)], 1) / math.cos(math.pi / n)
    V = np.concatenate([np.c_[c * r, np.full(n, z)] for r, z in p] + [[[0, 0, p[0, 1]], [0, 0, p[-1, 1]]]]).astype(F32); k = len(p)
    i = np.arange(k - 1)[:, None] * n + np.arange(n)[None]; j = np.arange(k - 1)[:, None] * n + (np.arange(n)[None] + 1) % n
    Q = np.stack([i, j, j + n, i + n], -1).reshape(-1, 4)
    b = np.arange(n); b2 = (b + 1) % n; t = (k - 1) * n
    T = np.concatenate([np.stack([b2, b, np.full(n, k * n)], 1), np.stack([t + b, t + b2, np.full(n, k * n + 1)], 1)])
    return Mesh(V, Q, T).outward()


def loft(rings):
    """Closed solid through equal-length rings (n, k, 3), capped with fans."""
    R = np.asarray(rings, F32); n, k = R.shape[:2]
    V = np.concatenate([R.reshape(-1, 3), R[0].mean(0)[None], R[-1].mean(0)[None]])
    i = np.arange(k); j = (i + 1) % k; e = (n - 1) * k
    T = np.concatenate([np.stack([j, i, np.full(k, n * k)], 1), np.stack([e + i, e + j, np.full(k, n * k + 1)], 1)])
    return Mesh(V, grid_faces(n, k, False, True), T).outward()


def superellipse(hw, y0, y1, n=2.5, k=96):
    """Ring in XY with half width hw between front y0 and back y1."""
    t = np.linspace(0, 2 * np.pi, k, endpoint=False); c, s_ = np.cos(t), np.sin(t)
    return np.stack([np.sign(c) * np.abs(c) ** (2 / n) * hw, (y0 + y1) / 2 + np.sign(s_) * np.abs(s_) ** (2 / n) * (y1 - y0) / 2], 1)


def roof(n, ap, rise, eave=0.0030, lift=0.006, flare=0.10, top=0.12, sag=0.8, segs=240, rows=70, phase=0.0, soffit=0.0045):
    """Upswept temple roof on an n-sided plan. ap: apothem of the eave; corners rise by lift. Base plane z = 0 at mid eave."""
    a = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    q = ((a - math.radians(phase)) * n / (2 * np.pi)) % 1.0 - 0.5           # -0.5..0.5 across a side, corners at the ends
    ca = np.abs(q) * 2
    hexr = 1 / np.cos(q * 2 * np.pi / n)
    lf = lift * ca ** 3.2; R = ap * hexr * (1 + flare * ca ** 4)
    t = np.linspace(0, 1, rows)
    def pt(rho, z): return np.stack([np.cos(a) * R * rho, np.sin(a) * R * rho, z], 1)
    rings = [pt(0.30, np.full(segs, 0.0) + soffit * 0.6)]
    for u in (0.5, 0.8, 0.93): rings.append(pt(u, lf * u ** 5 + soffit * (1 - u)))
    rings.append(pt(0.992, lf * 0.97)); rings.append(pt(1.0, lf + eave * 0.3)); rings.append(pt(1.0, lf + eave * 0.85)); rings.append(pt(0.990, lf + eave))
    for u in t[1:]:
        rho = 0.99 + (top - 0.99) * u
        ridge = 0.0014 * smoothstep(ca, 0.90, 1.0)            # hip ribs
        rings.append(pt(rho, eave + lf * np.maximum(rho, 0) ** 5 + (rise - eave) * (u ** (1 + sag)) * 1.0 + ridge * (1 - u * 0.5)))
    return loft(rings)
