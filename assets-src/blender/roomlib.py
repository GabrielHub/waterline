"""roomlib - shared library for the aquarium rooms (Blender 5.2, headless).

Everything is authored in the FINAL glTF frame of docs/assets.md: metres, +Y up, +Z towards the viewer,
y = 0 is the tank underside, the floor is y = -0.75. Conversion to Blender's Z-up frame happens once, when
meshes are handed to Blender. See ROOMLIB.md for the guide.

Sections
  1  Geo container, transforms          5  furniture and props (books, lamps, chairs, vases, branches, clocks)
  2  primitives                         6  scene: lightmap packing, Blender meshes, Cycles materials
  3  profiles and swept mouldings       7  light rigs, renders, baking, panoramas
  4  architecture                       8  post (denoise, padding, encoding), GLB export and checks
"""
import json, math, os, struct, subprocess, sys, time
from pathlib import Path
import numpy as np

try:
    import bpy
    from mathutils import Matrix, Vector
except ImportError:  # geometry and post helpers also work in the system Python
    bpy = None

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MATERIALS = ROOT / "public/assets/materials"
PLATES = ROOT / "assets-src/plates"
FLOOR = -0.75
SYSTEM_PYTHON = os.environ.get("ROOM_PYTHON", "python")
rng = np.random.default_rng(7)


def seed(n):
    """Re-seed the library random generator, so that each room is reproducible."""
    global rng
    rng = np.random.default_rng(n)
    return rng


# ---------------------------------------------------------------------------------------------------------------
# 1  Geo: a polygon soup of quads and triangles with two UV sets
# ---------------------------------------------------------------------------------------------------------------
MATS = []            # material registry, faces store an index into it
_ids = {"chart": 0, "part": 0}


def mat_id(name):
    if name not in MATS:
        MATS.append(name)
    return MATS.index(name)


def _new(kind, n=1):
    a = _ids[kind]
    _ids[kind] += n
    return a


class Geo:
    """v (N,3); f (F,4) with -1 in the last column for triangles; uv and lm (F,4,2) in metres; ch chart id;
    part welding group for normals; mat material index; sm smoothing angle; dens lightmap density factor;
    col (F,4,3) linear vertex colour (exported only for materials that ask for it)."""
    KEYS = ("f", "uv", "lm", "ch", "part", "mat", "sm", "dens", "col")

    def __init__(s, v, f, uv, lm, ch, mat, smooth=50.0, density=1.0, part=None, col=None):
        n = len(f)
        s.v = np.asarray(v, float).reshape(-1, 3)
        s.f = np.asarray(f, np.int64).reshape(-1, 4)
        s.uv = np.asarray(uv, float).reshape(-1, 4, 2)
        s.lm = np.asarray(lm, float).reshape(-1, 4, 2)
        s.ch = np.broadcast_to(np.asarray(ch, np.int64), (n,)).copy()
        s.part = np.full(n, _new("part") if part is None else part, np.int64) if np.ndim(part) == 0 else part
        s.mat = np.full(n, mat_id(mat), np.int64) if isinstance(mat, str) else np.broadcast_to(mat, (n,)).copy()
        s.sm = np.broadcast_to(np.asarray(smooth, float), (n,)).copy()
        s.dens = np.broadcast_to(np.asarray(density, float), (n,)).copy()
        s.col = np.ones((n, 4, 3)) if col is None else np.broadcast_to(np.asarray(col, float), (n, 4, 3)).copy()

    @property
    def tris(s):
        return int(len(s.f) + (s.f[:, 3] >= 0).sum())

    def copy(s):
        g = Geo.__new__(Geo)
        g.v = s.v.copy()
        for k in Geo.KEYS:
            setattr(g, k, getattr(s, k).copy())
        # a copy is a new physical thing: new charts, new welding groups
        for k, kind in (("ch", "chart"), ("part", "part")):
            u, inv = np.unique(getattr(g, k), return_inverse=True)
            setattr(g, k, inv.reshape(-1) + _new(kind, len(u)))
        return g

    def tf(s, *Ms):
        """Transform in place. tf(A, B) applies B first, then A. Mirrors keep the winding outward."""
        M = np.eye(4)
        for m in Ms:
            M = M @ m
        s.v = s.v @ M[:3, :3].T + M[:3, 3]
        if np.linalg.det(M[:3, :3]) < 0:
            s.flip()
        return s

    def at(s, x=0, y=0, z=0, ry=0, rx=0, rz=0):
        return s.tf(T(x, y, z), RY(ry), RX(rx), RZ(rz))

    def flip(s):
        q = s.f[:, 3] >= 0
        for k in ("f", "uv", "lm", "col"):
            a = getattr(s, k)
            b = a.copy()
            b[q] = a[q][:, [3, 2, 1, 0]]
            b[~q] = a[~q][:, [2, 1, 0, 3]]
            setattr(s, k, b)
        return s

    def set(s, mat=None, density=None, smooth=None, col=None):
        if mat is not None:
            s.mat[:] = mat_id(mat)
        if density is not None:
            s.dens[:] = density
        if smooth is not None:
            s.sm[:] = smooth
        if col is not None:
            s.col[:] = np.asarray(col, float)
        return s

    def jitter_uv(s, amount=1.7):
        """Shift UV0 so that repeated parts do not show the same piece of wood or leather."""
        s.uv += rng.uniform(0, amount, 2)
        return s

    def bounds(s):
        used = np.unique(s.f[s.f >= 0])
        return s.v[used].min(0), s.v[used].max(0)

    def drop(s, keep):
        for k in Geo.KEYS:
            setattr(s, k, getattr(s, k)[keep])
        return s


def merge(*items):
    """Merge Geo objects and nested lists of them."""
    flat = []

    def walk(x):
        if x is None:
            return
        if isinstance(x, Geo):
            flat.append(x)
        else:
            for y in x:
                walk(y)
    walk(items)
    g = Geo.__new__(Geo)
    off, fs = 0, []
    for a in flat:
        fs.append(np.where(a.f >= 0, a.f + off, -1))
        off += len(a.v)
    g.v = np.concatenate([a.v for a in flat])
    g.f = np.concatenate(fs)
    for k in Geo.KEYS[1:]:
        setattr(g, k, np.concatenate([getattr(a, k) for a in flat]))
    return g


def T(x=0, y=0, z=0):
    m = np.eye(4)
    m[:3, 3] = (x, y, z)
    return m


def S(x=1, y=None, z=None):
    return np.diag([x, x if y is None else y, x if z is None else z, 1.0])


def _rot(a, i, j):
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    m = np.eye(4)
    m[i, i] = m[j, j] = c
    m[i, j], m[j, i] = -s, s
    return m


def RX(a): return _rot(a, 1, 2)
def RY(a): return _rot(a, 2, 0)
def RZ(a): return _rot(a, 0, 1)


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def spline(pts, n):
    """Catmull-Rom through the points, n samples, roughly even spacing."""
    p = np.asarray(pts, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    t = np.linspace(0, len(p) - 1, n * 8)
    i = np.minimum(t.astype(int), len(p) - 2)
    u = (t - i)[:, None]
    a, b, c, d = q[i], q[i + 1], q[i + 2], q[i + 3]
    c1 = .5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u ** 2 + (3 * b - a - 3 * c + d) * u ** 3)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c1, axis=0), axis=1))]
    s = np.linspace(0, L[-1], n)
    return np.stack([np.interp(s, L, c1[:, k]) for k in range(p.shape[1])], 1)


def noise1(x, seed_=0):
    """Smooth 1D value noise in -1..1."""
    r = np.random.default_rng(seed_).uniform(-1, 1, 512)
    x = np.asarray(x, float)
    i = np.floor(x).astype(int)
    u = x - i
    u = u * u * (3 - 2 * u)
    return r[i % 512] * (1 - u) + r[(i + 1) % 512] * u


def noise3(p, seed_=0):
    """Smooth 3D value noise in -1..1 for an (...,3) array."""
    p = np.asarray(p, float)
    i = np.floor(p).astype(np.int64)
    u = p - i
    u = u * u * (3 - 2 * u)

    def h(a):
        n = (a[..., 0] * 73856093) ^ (a[..., 1] * 19349663) ^ (a[..., 2] * 83492791) ^ (seed_ * 2654435761)
        n = (n ^ (n >> 13)) * 1274126177 & 0x7FFFFFFF
        return ((n ^ (n >> 16)) & 0xFFFF) / 32767.5 - 1
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (u[..., 0] if dx else 1 - u[..., 0]) * (u[..., 1] if dy else 1 - u[..., 1]) * (u[..., 2] if dz else 1 - u[..., 2])
                out = out + w * h(i + np.array([dx, dy, dz]))
    return out


# ---------------------------------------------------------------------------------------------------------------
# 2  Primitives
# ---------------------------------------------------------------------------------------------------------------
def _arc(P, axis):
    d = np.linalg.norm(np.diff(P, axis=axis), axis=-1).mean(axis=1 - axis)
    return np.r_[0, np.cumsum(d)]


def grid(P, mat, uv=None, lm=None, flip=False, smooth=60, density=1.0, swap_uv=False, uv_offset=None):
    """Quad sheet from an (m,n,3) array. The normal is dP/di x dP/dj. UV0 and the lightmap chart default to
    arc length (u along i, v along j). swap_uv makes the grain (v) run along i."""
    P = np.asarray(P, float)
    m, n = P.shape[:2]
    a, b = np.meshgrid(_arc(P, 0), _arc(P, 1), indexing="ij")
    st = np.stack([a, b], -1)
    uv = (st[..., ::-1] if swap_uv else st) if uv is None else np.asarray(uv, float)
    if uv_offset is not None:
        uv = uv + np.asarray(uv_offset)
    lm = st if lm is None else np.asarray(lm, float)
    idx = np.arange(m * n).reshape(m, n)
    q = lambda A: np.stack([A[:-1, :-1], A[1:, :-1], A[1:, 1:], A[:-1, 1:]], 2)
    g = Geo(P.reshape(-1, 3), q(idx).reshape(-1, 4), q(uv).reshape(-1, 4, 2), q(lm).reshape(-1, 4, 2),
            _new("chart"), mat, smooth, density)
    # drop quads that collapsed to nothing (poles become triangles in the exporter)
    p = g.v[g.f]
    area = np.linalg.norm(np.cross(p[:, 2] - p[:, 0], p[:, 3] - p[:, 1]), axis=1)
    g.drop(area > 1e-11)
    return g.flip() if flip else g


def quad(p0, p1, p2, p3, mat, grain=1, **kw):
    """Flat quad, counter-clockwise from the front. grain=1: v runs from p0 to p3."""
    P = np.array([[p0, p3], [p1, p2]], float)
    return grid(P, mat, swap_uv=grain == 0, **kw)


def polygon(pts, mat, normal, density=1.0, smooth=30, uv_axes=None):
    """Flat simple polygon (concave allowed), ear clipped. normal picks the side that is visible."""
    p = np.asarray(pts, float)
    n = np.asarray(normal, float) / np.linalg.norm(normal)
    a = np.array([1., 0, 0]) if abs(n[0]) < .9 else np.array([0, 0, 1.])
    a = a - n * (a @ n)
    a /= np.linalg.norm(a)
    b = np.cross(n, a)
    if uv_axes:
        a, b = map(np.asarray, uv_axes)
    q = np.stack([p @ a, p @ b], 1)
    idx = list(range(len(p)))
    x, y = (p @ np.cross(b, n) if False else q[:, 0]), q[:, 1]
    if np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y) * np.sign(np.cross(a, b) @ n) < 0:
        idx.reverse()
    sgn = np.sign(np.cross(a, b) @ n)
    cr = lambda o, u, w: sgn * ((q[u][0] - q[o][0]) * (q[w][1] - q[o][1]) - (q[u][1] - q[o][1]) * (q[w][0] - q[o][0]))
    f = []
    guard = 0
    while len(idx) > 3 and guard < 5000:
        guard += 1
        best = None
        for k in range(len(idx)):
            i, j, l = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            if cr(i, j, l) <= 1e-14:
                continue
            if any(cr(i, j, m) >= -1e-14 and cr(j, l, m) >= -1e-14 and cr(l, i, m) >= -1e-14 for m in idx if m not in (i, j, l)):
                continue
            best = k
            break
        if best is None:
            idx.pop(1)
            continue
        f.append([idx[best - 1], idx[best], idx[(best + 1) % len(idx)], -1])
        idx.pop(best)
    f.append([idx[0], idx[1], idx[2], -1])
    f = np.array(f)
    uv = q[np.maximum(f, 0)] - q.min(0)
    return Geo(p, f, uv, uv, _new("chart"), mat, smooth, density)


def rbox(size, center=(0, 0, 0), mat="mat:mahogany-antique", bevel=.003, grain="y", skip="", density=1.0, jitter=True):
    """Box with eased (chamfered) edges and face weighted normals, which shade as a small radius.
    grain is the axis the wood runs along. skip lists hidden faces, for example "-y -z"."""
    h = np.asarray(size, float) / 2
    c = np.asarray(center, float)
    b = min(bevel, h.min() * .95)
    skip = set(skip.split())
    gone = lambda k, s: f"{'+' if s > 0 else '-'}{'xyz'[k]}" in skip
    ins = np.array([[0 if gone(k, s) else b for s in (-1, 1)] for k in range(3)])
    g_ax = "xyz".index(grain)
    V, vid = [], {}
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                sg = (sx, sy, sz)
                for k in range(3):
                    p = [sg[m] * (h[m] - (0 if m == k else ins[m][(sg[m] + 1) // 2])) for m in range(3)]
                    vid[(sg, k)] = len(V)
                    V.append(p)
    V = np.array(V)
    F, UV, LM, CH = [], [], [], []
    charts = {}
    off = rng.uniform(0, 1.9, 2) if jitter else np.zeros(2)

    def add(ids, k, s, out):
        ids = list(ids)
        p = V[ids]
        n = np.cross(p[1] - p[0], p[2] - p[0]) if len(ids) == 3 else np.cross(p[2] - p[0], p[3] - p[1])
        if np.linalg.norm(n) < 1e-12:
            return
        if n @ np.asarray(out, float) < 0:
            ids.reverse()
            p = V[ids]
        a, bb = [m for m in range(3) if m != k]
        if bb != g_ax and a == g_ax:
            a, bb = bb, a
        st = p[:, [a, bb]]
        lm = st + h[[a, bb]]
        if len(ids) == 3:
            st, lm, ids = np.vstack([st, st[:1]]), np.vstack([lm, lm[:1]]), ids + [-1]
        F.append(ids)
        UV.append(st + off)
        LM.append(lm)
        CH.append(charts.setdefault((k, s), _new("chart")))
    for k in range(3):
        a, bb = [m for m in range(3) if m != k]
        for s in (-1, 1):
            if gone(k, s):
                continue
            ids = []
            for u, w in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                sg = [0, 0, 0]
                sg[k], sg[a], sg[bb] = s, u, w
                ids.append(vid[(tuple(sg), k)])
            out = [0, 0, 0]
            out[k] = s
            add(ids, k, s, out)
            for l in range(k + 1, 3):          # chamfers, unrolled onto the chart of the lower axis
                m = 3 - k - l
                for t in (-1, 1):
                    if gone(l, t):
                        continue
                    ids = []
                    for ax, w in ((k, -1), (k, 1), (l, 1), (l, -1)):
                        sg = [0, 0, 0]
                        sg[k], sg[l], sg[m] = s, t, w
                        ids.append(vid[(tuple(sg), ax)])
                    out = [0, 0, 0]
                    out[k], out[l] = s, t
                    add(ids, k, s, out)
    if b > 0:
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    sg = (sx, sy, sz)
                    if any(gone(k, sg[k]) for k in range(3)):
                        continue
                    add([vid[(sg, k)] for k in range(3)], 0, sx, sg)
    return Geo(V + c, F, UV, LM, CH, mat, 50, density)


def lathe(profile, mat, segs=32, arc=360.0, smooth=45, density=1.0, uv_scale=None):
    """Turned solid. profile: (radius, y) from bottom to top. Grain runs along the profile (v)."""
    p = np.asarray(profile, float)
    th = np.radians(np.linspace(0, arc, segs + 1))
    P = np.stack([p[None, :, 0] * np.cos(th)[:, None], np.broadcast_to(p[None, :, 1], (segs + 1, len(p))),
                  -p[None, :, 0] * np.sin(th)[:, None]], -1)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    r = max(p[:, 0].max(), 1e-4)
    a, b = np.meshgrid(th * r, L, indexing="ij")
    st = np.stack([a, b], -1)
    return grid(P, mat, uv=st if uv_scale is None else st * uv_scale, lm=np.stack([a * .8, b], -1), smooth=smooth, density=density)


def _frames(path, closed=False):
    """Parallel transport frames along a 3D path."""
    p = np.asarray(path, float)
    t = np.gradient(p, axis=0)
    if closed:
        t[0] = t[-1] = p[1] - p[-2]
    t /= np.linalg.norm(t, axis=1)[:, None] + 1e-12
    n = np.zeros_like(p)
    a = np.array([0, 1., 0]) if abs(t[0][1]) < .9 else np.array([1., 0, 0])
    n[0] = a - t[0] * (a @ t[0])
    n[0] /= np.linalg.norm(n[0])
    for i in range(1, len(p)):
        v = n[i - 1] - t[i] * (n[i - 1] @ t[i])
        n[i] = v / (np.linalg.norm(v) + 1e-12)
    return p, t, n, np.cross(t, n)


def tube(path, radius, mat, segs=10, smooth=60, density=1.0, closed=False, caps=True, flat=1.0):
    """Round (or flattened) bar along a 3D path. radius is a number or one value per path point."""
    p, t, n, b = _frames(path, closed)
    r = np.broadcast_to(np.asarray(radius, float), (len(p),))
    th = np.linspace(0, 2 * np.pi, segs + 1)
    P = p[None] + (np.cos(th)[:, None, None] * n[None] + flat * np.sin(th)[:, None, None] * b[None]) * r[None, :, None]
    out = [grid(P, mat, smooth=smooth, density=density)]
    if caps and not closed:
        for k, s in ((0, -1), (len(p) - 1, 1)):
            if r[k] > 4e-4:
                out.append(polygon(P[:-1, k], mat, t[k] * s, density))
    return merge(out)


def sphere(r, mat, segs=32, rings=16, density=1.0, uv01=False):
    """UV sphere. uv01=True gives UV0 as a 0..1 equirectangular map (for globes)."""
    a = np.linspace(-np.pi / 2, np.pi / 2, rings + 1)
    g = lathe(np.stack([r * np.cos(a), r * np.sin(a)], 1), mat, segs, density=density, smooth=180)
    if uv01:
        g.uv = g.lm / np.array([2 * np.pi * r * .8, np.pi * r])
    return g


def softbox(size, r, mat, n=8, puff=(0, 0, 0), density=1.0, skip="", shape=None):
    """Upholstery block: a box with radius r on every edge and faces that swell by puff metres.
    shape(P) may bend the finished points. Six smooth patches, one chart each."""
    h = np.asarray(size, float) / 2
    r = min(r, h.min() * .999)
    skip = set(skip.split())
    out = []
    part = _new("part")
    k_r = 5                                   # samples spent on the rounded edge
    for k in range(3):
        a, b = [(k + 1) % 3, (k + 2) % 3]
        for s in (-1, 1):
            if f"{'+' if s > 0 else '-'}{'xyz'[k]}" in skip:
                continue

            def axis(m):
                e = np.sin(np.linspace(0, np.pi / 4, k_r))      # half of the quarter round belongs to this face
                lin = np.linspace(-(h[m] - r), h[m] - r, n + 1)
                ang = np.linspace(0, np.pi / 4, k_r)
                return np.r_[-(h[m] - r) - np.tan(ang[1:][::-1]) * r, lin, (h[m] - r) + np.tan(ang[1:]) * r], e
            ua, ub = axis(a)[0], axis(b)[0]
            U, W = np.meshgrid(ua, ub, indexing="ij")
            q = np.zeros(U.shape + (3,))
            q[..., a], q[..., b], q[..., k] = U, W, s * h[k]
            core = np.clip(q, -(h - r), h - r)
            d = q - core
            nn = d / np.linalg.norm(d, axis=-1, keepdims=True)
            P = core + nn * r
            w = np.ones(U.shape)
            for m in (a, b):
                w = w * np.clip(1 - (P[..., m] / h[m]) ** 2, 0, 1) ** .55
            P = P + nn * (w * puff[k])[..., None]
            if shape is not None:
                P = shape(P)
            g = grid(P, mat, smooth=75, density=density, flip=s < 0)
            g.part[:] = part
            out.append(g)
    return merge(out)


# ---------------------------------------------------------------------------------------------------------------
# 3  Profiles and swept mouldings.  A profile is a list of (out, up) points in metres, from bottom to top.
# ---------------------------------------------------------------------------------------------------------------
def arc_pts(cx, cy, r, a0, a1, n=6, ry=None):
    t = np.radians(np.linspace(a0, a1, n + 1))
    return [(cx + r * math.cos(a), cy + (ry or r) * math.sin(a)) for a in t]


def quarter(p0, p1, convex=True, n=5):
    """Quarter ellipse from p0 to p1. convex bulges out (ovolo), otherwise hollow (cove)."""
    (x0, y0), (x1, y1) = p0, p1
    t = np.linspace(0, np.pi / 2, n + 1)
    if convex:
        return [(x0 + (x1 - x0) * math.sin(a), y0 + (y1 - y0) * (1 - math.cos(a))) for a in t]
    return [(x0 + (x1 - x0) * (1 - math.cos(a)), y0 + (y1 - y0) * math.sin(a)) for a in t]


def ogee(p0, p1, n=8, flip=False):
    """S curve (cyma) between two points."""
    (x0, y0), (x1, y1) = p0, p1
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    a = quarter((x0, y0), (mx, my), flip, n // 2)
    b = quarter((mx, my), (x1, y1), not flip, n // 2)
    return a + b[1:]


def _clean(p):
    q = [tuple(map(float, p[0]))]
    for a in p[1:]:
        if math.dist(a, q[-1]) > 1e-5:
            q.append(tuple(map(float, a)))
    return np.array(q)


PROFILES = {
    # room mouldings, heights in metres, out from the wall
    "baseboard": lambda: _clean([(.022, 0), (.022, .13)] + ogee((.022, .135), (.012, .165), 6, True) + [(.012, .172)] + arc_pts(.009, .178, .006, -60, 90, 4) + [(0, .184)]),
    "skirt_tall": lambda: _clean([(.028, 0), (.028, .16), (.024, .164)] + ogee((.024, .166), (.010, .206), 8, True) + arc_pts(.009, .214, .007, -70, 90, 5) + [(0, .221)]),
    "chair_rail": lambda: _clean([(0, 0)] + quarter((.004, 0), (.016, .016), False, 4) + [(.018, .019)] + ogee((.020, .021), (.040, .044), 8) + [(.044, .046), (.044, .056)] + arc_pts(.040, .060, .006, -30, 90, 4) + [(0, .068)]),
    "crown": lambda: _clean([(0, 0), (.012, 0), (.012, .018)] + arc_pts(.014, .025, .007, -90, 90, 5) + [(.014, .034)] + quarter((.018, .036), (.060, .092), False, 7) + [(.064, .094), (.064, .102)] + ogee((.068, .104), (.112, .156), 10) + [(.118, .158), (.118, .174), (0, .174)]),
    "crown_small": lambda: _clean([(0, 0), (.007, 0), (.007, .010)] + quarter((.009, .011), (.032, .042), False, 5) + [(.034, .043), (.034, .048)] + ogee((.036, .049), (.058, .074), 8) + [(.061, .075), (.061, .084), (0, .084)]),
    "picture_rail": lambda: _clean([(0, 0)] + quarter((.004, 0), (.014, .012), False, 3) + ogee((.016, .013), (.026, .030), 6) + arc_pts(.022, .036, .006, -40, 110, 5) + [(0, .040)]),
    "bead": lambda: _clean([(0, 0)] + arc_pts(0, .005, .005, -90, 90, 6) + [(0, .010)]),
    "plaster_cove": lambda: _clean([(0, 0), (.02, 0), (.02, .012)] + quarter((.024, .014), (.150, .140), False, 10) + [(.155, .142), (.155, .155)] + arc_pts(.165, .160, .008, 180, 0, 6) + [(.19, .16), (.19, .17)]),
}


def sweep(path, profile, mat, up=(0, 1, 0), closed=False, smooth=38, density=1.0, curved=False, caps=False, uv_flip=False):
    """Extrude a profile along a 3D polyline lying in a plane perpendicular to `up`, with true mitres.
    The moulding stands out on the side  direction x up, so walk a room as: left wall front to back, back wall
    left to right, right wall back to front. Each straight run is its own piece of wood, grain along the run."""
    p = np.asarray(path, float)
    prof = np.asarray(PROFILES[profile]() if isinstance(profile, str) else profile, float)
    U = np.asarray(up, float) / np.linalg.norm(up)
    if closed:
        p = np.vstack([p, p[:1]])
    d = np.diff(p, axis=0)
    ln = np.linalg.norm(d, axis=1)
    d = d / ln[:, None]
    O = np.cross(d, U)
    m = np.zeros_like(p)
    for i in range(len(p)):
        a = O[i - 1] if i > 0 else (O[-1] if closed else O[0])
        b = O[i] if i < len(O) else (O[0] if closed else O[-1])
        m[i] = (a + b) / (1 + a @ b)
    A = np.r_[0, np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))]
    ring = lambda i: p[i] + prof[:, :1] * m[i] + prof[:, 1:] * U
    out = []
    if curved:
        P = np.stack([ring(i) for i in range(len(p))])
        out.append(grid(P, mat, swap_uv=True, smooth=smooth, density=density, uv_offset=rng.uniform(0, 1.9, 2)))
    else:
        for i in range(len(d)):
            P = np.stack([ring(i), ring(i + 1)])
            s = (P - p[i]) @ d[i]
            a = np.broadcast_to(A, s.shape)
            lm = np.stack([s - s.min(), a], -1)
            uv = np.stack([a, s], -1) + rng.uniform(0, 1.9, 2)
            out.append(grid(P, mat, uv=uv, lm=lm, smooth=smooth, density=density))
    if caps and not closed:
        out.append(polygon(ring(0), mat, -d[0], density))
        out.append(polygon(ring(len(p) - 1), mat, d[-1], density))
    return merge(out)


def rect_path(w, h, z=0.0, cx=0.0, cy=0.0):
    """Counter-clockwise rectangle in the local XY plane, for frames that face +Z (use up=(0,0,1))."""
    a, b = w / 2, h / 2
    return [(cx - a, cy - b, z), (cx + a, cy - b, z), (cx + a, cy + b, z), (cx - a, cy + b, z)]


def frame_rect(w, h, profile, mat, cx=0, cy=0, z=0, **kw):
    """Mitred frame around a w x h opening, facing +Z. Profile points are (outwards from the opening, towards
    the viewer), listed from the outer edge to the inner edge."""
    return sweep(rect_path(w, h, z, cx, cy), profile, mat, up=(0, 0, 1), closed=True, **kw)


def rect_rings(w, h, steps, mat, cx=0, cy=0, grain="y", density=1.0, smooth=38, center=True):
    """Concentric rectangles facing +Z: steps = [(inset, z), ...] from outside to inside, closed by a flat field."""
    steps = np.asarray(steps, float)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(steps, axis=0), axis=1))]
    out = []
    ch = _new("chart")
    off = rng.uniform(0, 1.9, 2)
    part = _new("part")
    sx, sy = np.array([-1, 1, 1, -1]), np.array([-1, -1, 1, 1])
    P = np.stack([np.stack([sx * (w / 2 - i) + cx, sy * (h / 2 - i) + cy, np.full(4, z)], 1) for i, z in steps])
    e = L[-1] - L + (min(w, h) / 2 - steps[-1, 0])
    base = max(w, h) / 2 - min(w, h) / 2
    ex, ey = (e + base, e) if w > h else (e, e + base)
    C = np.stack([np.stack([sx * a, sy * b], 1) for a, b in zip(ex, ey)])
    C = C + np.array([ex[0], ey[0]])
    for k in range(4):
        l = (k + 1) % 4
        Q = np.stack([P[:, k], P[:, l]])
        c = np.stack([C[:, k], C[:, l]])
        g = grid(Q, mat, uv=(c if grain == "y" else c[..., ::-1]) + off, lm=c, smooth=smooth, density=density)
        g.ch[:], g.part[:] = ch, part
        out.append(g)
    if center:
        Q = np.array([[P[-1, 0], P[-1, 3]], [P[-1, 1], P[-1, 2]]])
        c = np.array([[C[-1, 0], C[-1, 3]], [C[-1, 1], C[-1, 2]]])
        g = grid(Q, mat, uv=(c if grain == "y" else c[..., ::-1]) + off, lm=c, smooth=smooth, density=density)
        g.ch[:], g.part[:] = ch, part
        out.append(g)
    return merge(out)


# ---------------------------------------------------------------------------------------------------------------
# 4  Architecture.  Local frame of wall parts: origin at the bottom left, x to the right, y up, +Z into the room.
# ---------------------------------------------------------------------------------------------------------------
def wall(w, h, mat, openings=(), density=1.0, grain="y", uv_offset=(0, 0)):
    """Flat wall with rectangular openings [(x, y, w, h), ...], one lightmap chart."""
    xs = sorted({0, w, *[c for o in openings for c in (o[0], o[0] + o[2])]})
    ys = sorted({0, h, *[c for o in openings for c in (o[1], o[1] + o[3])]})
    out, ch, part = [], _new("chart"), _new("part")
    for x0, x1 in zip(xs, xs[1:]):
        for y0, y1 in zip(ys, ys[1:]):
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            if any(o[0] < cx < o[0] + o[2] and o[1] < cy < o[1] + o[3] for o in openings):
                continue
            P = np.array([[(x0, y0, 0), (x0, y1, 0)], [(x1, y0, 0), (x1, y1, 0)]], float)
            c = P[..., :2]
            g = grid(P, mat, uv=(c if grain == "y" else c[..., ::-1]) + np.asarray(uv_offset), lm=c, density=density)
            g.ch[:], g.part[:] = ch, part
            out.append(g)
    return merge(out)


def fielded_panel(w, h, mat="mat:mahogany-antique", grain="y", depth=.016, margin=.045, stick=.020, density=1.0, panel=None):
    """Raised and fielded panel for a w x h opening whose frame face is at z = 0: mitred ovolo sticking,
    then the feathered margin and the raised field. Centre at the origin, facing +Z."""
    s, d = stick, depth
    # ovolo with a small fillet on each side, so that the moulding draws two crisp shadow lines
    prof = _clean([(0, 0), (-.0008, -.0022)] + [(-x, -y) for x, y in quarter((.0022, .0030), (s * .78, d * .92), False, 6)] + [(-s * .80, -d * 1.05), (-s, -d * 1.05)])
    a = frame_rect(w, h, prof, mat, density=density, smooth=42)
    m = margin
    rings = [(s, -d * 1.05), (s + .0005, -d * 1.05), (s + m, -d * .50), (s + m + .0008, -d * .14), (s + m + .0022, -d * .03), (s + m + .005, 0)]
    b = rect_rings(w, h, rings, panel or mat, grain=grain, density=density, smooth=26)
    return merge(a, b)


def panelling(w, h, cols, rows, mat="mat:mahogany-antique", stile=.085, rail=.085, bottom=None, top=None, depth=.016, margin=.045, density=1.0, grain="y", panel=None):
    """Frame-and-panel wainscot of size w x h: cols and rows are counts or lists of relative sizes.
    Returns a Geo with its frame face at z = 0 (stand it off the wall by the thickness you want)."""
    cols = [1] * cols if isinstance(cols, int) else list(cols)
    rows = [1] * rows if isinstance(rows, int) else list(rows)
    bottom, top = bottom or rail, top or rail
    pw = (w - stile * (len(cols) + 1)) * np.array(cols) / sum(cols)
    ph = (h - bottom - top - rail * (len(rows) - 1)) * np.array(rows) / sum(rows)
    out = []
    t, bv = .02, .0011
    sk = "-z"
    x = 0
    # outer stiles run full height, rails between them, inner stiles between rails
    for x0 in (0, w - stile):
        out.append(rbox((stile, h, t), (x0 + stile / 2, h / 2, -t / 2), mat, bv, "y", sk + " -y +y", density))
    iw = w - 2 * stile
    y = 0
    for i in range(len(rows) + 1):
        rh = bottom if i == 0 else top if i == len(rows) else rail
        out.append(rbox((iw, rh, t), (w / 2, y + rh / 2, -t / 2), mat, bv, "x", sk + " -x +x", density))
        y += rh
        if i < len(rows):
            x = stile
            for j, c in enumerate(pw):
                if j:
                    out.append(rbox((stile, ph[i], t), (x + stile / 2, y + ph[i] / 2, -t / 2), mat, bv, "y", sk + " -y +y", density))
                    x += stile
                out.append(fielded_panel(c, ph[i], mat, grain, depth, min(margin, min(c, ph[i]) * .22), density=density, panel=panel).at(x + c / 2, y + ph[i] / 2, 0))
                x += c
            y += ph[i]
    return merge(out)


def pilaster(w, h, mat="mat:mahogany-antique", flutes=5, depth=.028, base=.12, cap=.07, density=1.0):
    """Fluted pilaster, origin bottom left, front face at z = depth."""
    e = .018
    pitch = (w - 2 * e) / flutes
    r = pitch * .36
    pts = [(0, 0), (0, depth - .003), (.003, depth)]
    for i in range(flutes):
        c = e + pitch * (i + .5)
        pts += [(c - r - .001, depth)] + [(c + r * math.cos(a), depth - r * .8 * math.sin(a)) for a in np.linspace(np.pi, 0, 7)] + [(c + r + .001, depth)]
    pts += [(w - .003, depth), (w, depth - .003), (w, 0)]
    p = np.array(pts)
    P = np.stack([np.stack([p[:, 0], np.full(len(p), y), p[:, 1]], 1) for y in (base, h - cap)], 1)
    shaft = grid(P, mat, smooth=40, density=density, uv_offset=rng.uniform(0, 1.9, 2))
    b1 = rbox((w + .016, base * .72, depth + .012), (w / 2, base * .36, (depth + .012) / 2), mat, .002, "y", "-z -y", density)
    b2 = sweep([(-.004, base * .72, 0), (-.004, base * .72, depth + .003), (w + .004, base * .72, depth + .003), (w + .004, base * .72, 0)],
               _clean([(.004, 0)] + arc_pts(.002, .010, .009, -80, 80, 6) + [(.0, .021)] + quarter((.002, .022), (-.003, base * .28), False, 4)), mat, density=density)
    c1 = sweep([(0, h - cap, 0), (0, h - cap, depth), (w, h - cap, depth), (w, h - cap, 0)],
               _clean([(0, 0)] + arc_pts(.0, .006, .005, -90, 90, 5) + [(0, .013), (.001, cap * .5)] + quarter((.002, cap * .5), (.014, cap * .78), True, 4) + [(.016, cap * .8), (.016, cap), (-.02, cap)]), mat, density=density)
    return merge(shaft, b1, b2, c1)


def dentils(length, size=.024, gap=.016, depth=.018, mat="mat:mahogany-antique", density=.7):
    """Row of dentil blocks along +X, standing out towards +Z, top at y = 0."""
    n = int((length + gap) / (size + gap))
    x0 = (length - n * size - (n - 1) * gap) / 2
    return merge([rbox((size, size * 1.35, depth), (x0 + size / 2 + i * (size + gap), -size * .675, depth / 2), mat, .001, "y", "-z +y", density) for i in range(n)])


def _bed(x0, x1, y, z0, z1, mat, density=.12):
    """Closed ground under a floor of single pieces. Without it the sky shines up through the joints as white lines;
    with it the bake turns the joints dark by itself."""
    return quad((x0, y, z1), (x1, y, z1), (x1, y, z0), (x0, y, z0), mat, density=density)


def plank_floor(x0, x1, z0, z1, y=FLOOR, mat="mat:oak", width=.14, length=1.9, gap=.0012, axis="z", density=1.0, bevel=.0012):
    """Individual boards with random lengths and a shared planar lightmap chart."""
    out, ch = [], _new("chart")
    a0, a1, b0, b1 = (x0, x1, z0, z1) if axis == "z" else (z0, z1, x0, x1)
    a = a0
    while a < a1 - 1e-6:
        w = min(width, a1 - a)
        b = b0 - rng.uniform(0, length)
        while b < b1:
            L = length * rng.uniform(.7, 1.15)
            s, e = max(b, b0), min(b + L, b1)
            if e - s > .02:
                sz = (w - gap, .02, e - s - gap)
                c = ((a + w / 2), y - .01, (s + e) / 2)
                if axis == "x":
                    sz, c = sz[::-1], c[::-1]
                g = rbox(sz, c, mat, bevel, axis, "-y", density)
                g.ch[:] = ch
                p = g.v[np.maximum(g.f, 0)]
                g.lm = np.stack([p[..., 0] - x0, z1 - p[..., 2]], -1)
                out.append(g)
            b += L
        a += width
    return merge(out, _bed(x0, x1, y - .019, z0, z1, mat))


def herringbone_floor(x0, x1, z0, z1, y=FLOOR, mat="mat:oak", block=(.070, .42), gap=.0008, density=1.0, bevel=.0009, relief=.00035, angle=45):
    """Herringbone parquet of real eased blocks, each with its own piece of grain and a hair of height
    difference, clipped to the room and sharing one planar lightmap chart."""
    w, L = block
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    R = RY(angle)
    half = math.hypot(x1 - x0, z1 - z0) / 2 + L
    out, ch, part0 = [], _new("chart"), None
    n = int(half / w) + 3
    blocks = []
    # classic single herringbone lattice: blocks along local z and x, shifted by one width per course
    m = int(round(L / w))
    for i in range(-n, n + 1):
        for j in range(-n // m - 2, n // m + 3):
            ox, oz = i * w + j * L, i * w - j * L
            blocks.append((ox + w / 2, oz + L / 2, w, L, "z"))
            blocks.append((ox + w + L / 2, oz + w / 2 + (0), L, w, "x"))
    V, F, UV, LM, PT, SM = [], [], [], [], [], []
    vo = 0
    for bx, bz, sx, sz, g_ax in blocks:
        c = R[:3, :3] @ np.array([bx, 0, bz])
        if abs(c[0]) > (x1 - x0) / 2 + L * .5 or abs(c[2]) > (z1 - z0) / 2 + L * .5:
            continue
        hx, hz = sx / 2 - gap / 2, sz / 2 - gap / 2
        ii = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        yo = rng.uniform(-relief, relief)
        tilt = rng.normal(0, relief / w * .35, 2)
        top = np.array([(a * (hx - bevel), 0, b * (hz - bevel)) for a, b in ii])
        rim = np.array([(a * hx, -bevel, b * hz) for a, b in ii])
        pts = np.vstack([top, rim])
        pts[:, 1] += yo + pts[:, 0] * tilt[0] + pts[:, 2] * tilt[1]
        polys = [[3, 2, 1, 0]] + [[k, (k + 1) % 4, 4 + (k + 1) % 4, 4 + k] for k in range(4)]
        grain_v = pts[:, 2] if g_ax == "z" else pts[:, 0]
        grain_u = pts[:, 0] if g_ax == "z" else pts[:, 2]
        uv = np.stack([grain_u, grain_v], 1) + rng.uniform(0, 4, 2)
        w3 = (pts + [bx, 0, bz]) @ R[:3, :3].T + [cx, y, cz]
        for q in polys:
            poly, puv = w3[q], uv[q]
            for ax, lim, sg in ((0, x0, 1), (0, x1, -1), (2, z0, 1), (2, z1, -1)):
                poly, puv = _clip(poly, puv, ax, lim, sg)
                if len(poly) < 3:
                    break
            if len(poly) < 3:
                continue
            for a in range(1, len(poly) - 1, 2):
                ids = [0, a, a + 1] + ([a + 2] if a + 2 < len(poly) else [])
                F.append([vo + k for k in ids] + [-1] * (4 - len(ids)))
                k4 = (ids + [0])[:4]
                UV.append(puv[k4])
                LM.append(np.stack([poly[k4][:, 0] - x0, z1 - poly[k4][:, 2]], 1))
                PT.append(len(out))
            V.append(poly)
            vo += len(poly)
        out.append(1)
    g = Geo(np.vstack(V), F, UV, LM, ch, mat, 50, density, part=np.array(PT) + _new("part", len(out)))
    p = g.v[np.maximum(g.f, 0)]
    nrm = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    if (nrm[:, 1] < 0).mean() > .5:
        g.flip()
    return merge(g, _bed(x0, x1, y - .0035, z0, z1, mat))


def _clip(p, uv, ax, lim, sg):
    d = sg * (p[:, ax] - lim)
    if (d >= 0).all():
        return p, uv
    q, r = [], []
    for i in range(len(p)):
        j = (i + 1) % len(p)
        if d[i] >= 0:
            q.append(p[i]); r.append(uv[i])
        if (d[i] >= 0) != (d[j] >= 0):
            t = d[i] / (d[i] - d[j])
            q.append(p[i] + t * (p[j] - p[i])); r.append(uv[i] + t * (uv[j] - uv[i]))
    return np.array(q).reshape(-1, 3), np.array(r).reshape(-1, 2)


def tile_floor(x0, x1, z0, z1, y=FLOOR, mat="mat:travertine", size=(.6, .6), gap=.003, density=1.0, bevel=.0015, grout="mat:limewash-plaster", stagger=0.0):
    """Stone or ceramic tiles with eased edges on a grout bed."""
    out, ch = [], _new("chart")
    nz = int(math.ceil((z1 - z0) / size[1]))
    for j in range(nz):
        a = x0 - (j * stagger % 1) * size[0]
        zz0, zz1 = z0 + j * size[1], min(z0 + (j + 1) * size[1], z1)
        while a < x1:
            s, e = max(a, x0), min(a + size[0], x1)
            if e - s > .01:
                g = rbox((e - s - gap, .01, zz1 - zz0 - gap), ((s + e) / 2, y - .005 + rng.uniform(-.0002, .0002), (zz0 + zz1) / 2), mat, bevel, "z", "-y", density)
                g.ch[:] = ch
                p = g.v[np.maximum(g.f, 0)]
                g.lm = np.stack([p[..., 0] - x0, z1 - p[..., 2]], -1)
                out.append(g)
            a += size[0]
    bed = quad((x0, y - .002, z1), (x1, y - .002, z1), (x1, y - .002, z0), (x0, y - .002, z0), grout, density=.3)
    return merge(out, bed)


def sash_window(w, h, panes=(3, 2), mat="mat:mahogany-antique", reveal=.24, thick=.045, density=1.0, glass="own:window-glass", architrave=.095, sill=True, shutters=True, sill_out=.05, panel=None):
    """Double hung sash window. Local frame: opening centred on x = 0, bottom at y = 0, the room side wall
    plane is z = 0 and the reveal goes back to z = -reveal. panes = columns, rows per sash."""
    out = []
    zf = -reveal
    fr = .038
    sk = ""
    # outer box frame
    for sx in (-1, 1):
        out.append(rbox((fr, h, .11), (sx * (w / 2 - fr / 2), h / 2, zf + .055), mat, .002, "y", "-z", density))
    out.append(rbox((w - 2 * fr, fr, .11), (0, h - fr / 2, zf + .055), mat, .002, "x", "-z +y", density))
    out.append(rbox((w - 2 * fr, .05, .13), (0, .025, zf + .065), mat, .003, "x", "-z -y", density))
    iw, ih = w - 2 * fr, h - fr - .05
    sh = ih / 2 + .018
    st, bar = .044, .019
    for k, (yy, zz) in enumerate(((.05, zf + .07), (.05 + ih - sh, zf + .025))):   # lower sash is nearer to the room
        for sx in (-1, 1):
            out.append(rbox((st, sh, .038), (sx * (iw / 2 - st / 2), yy + sh / 2, zz), mat, .004, "y", "", density))
        for yb, hb in ((yy, .07 if k == 0 else .036), (yy + sh - (.036 if k == 0 else st), .036 if k == 0 else st)):
            out.append(rbox((iw - 2 * st, hb, .038), (0, yb + hb / 2, zz), mat, .004, "x", "-x +x", density))
        gx, gy0 = iw - 2 * st, yy + (.07 if k == 0 else .036)
        gy1 = yy + sh - (.036 if k == 0 else st)
        for i in range(1, panes[0]):
            out.append(rbox((bar, gy1 - gy0, .032), (-gx / 2 + gx * i / panes[0], (gy0 + gy1) / 2, zz), mat, .0065, "y", "-y +y", density))
        for j in range(1, panes[1]):
            for i in range(panes[0]):
                a = -gx / 2 + gx * i / panes[0]
                out.append(rbox((gx / panes[0] - bar, bar, .032), (a + gx / panes[0] / 2, gy0 + (gy1 - gy0) * j / panes[1], zz), mat, .0065, "x", "-x +x", density))
        out.append(quad((-gx / 2, gy0, zz), (gx / 2, gy0, zz), (gx / 2, gy1, zz), (-gx / 2, gy1, zz), glass, density=.15))
    # splayed or straight reveals, panelled like folded shutters
    d = reveal - .11
    for sx in (-1, 1):
        if shutters:
            p = panelling(d, h, 1, [1, 1.5, 1], mat, .034, .045, depth=.008, margin=.02, density=density * .8, panel=panel)
            p.tf(T(-w / 2 if sx < 0 else w / 2, 0, 0 if sx < 0 else -d), RY(90 if sx < 0 else -90))
        else:
            p = wall(d, h, mat).tf(T(-w / 2 if sx < 0 else w / 2, 0, 0 if sx < 0 else -d), RY(90 if sx < 0 else -90))
        out.append(p)
    for sx in (-1, 1):                                               # boxing, keeps the sky out of the panel joints
        out.append(wall(reveal + .02, h + .04, mat, density=.05).tf(T(sx * (w / 2 + .024), -.02, .01 if sx < 0 else -reveal - .01), RY(90 if sx < 0 else -90)))
    out.append(quad((-w / 2, h, -d), (w / 2, h, -d), (w / 2, h, 0), (-w / 2, h, 0), mat, grain=0, density=density * .7))
    if architrave:
        a = architrave
        prof = _clean([(a, 0), (a, .018)] + arc_pts(a - .005, .021, .005, 0, 180, 5) + [(a - .012, .017), (a * .62, .015)] + ogee((a * .60, .015), (a * .45, .010), 5) + [(.02, .009)] + arc_pts(.014, .009, .005, 0, 180, 5) + [(.004, .009), (0, .006), (0, -.01)])
        path = [(w / 2, -.0, 0), (w / 2, h, 0), (-w / 2, h, 0), (-w / 2, 0, 0)]
        out.append(sweep(path, prof, mat, up=(0, 0, 1), density=density))
    if sill:
        out.append(rbox((w + 2 * architrave + .04, .032, d + sill_out), (0, -.016 + .032, -d + (d + sill_out) / 2), mat, .007, "x", "-z", density))
    return merge(out)


def ndi_smooth(e):
    """Keep fold borders monotonic with a minimum width."""
    d = np.maximum(np.diff(e), .45 / (len(e) - 1))
    return np.r_[0, np.cumsum(d)] / d.sum()


def curtain(top_w, h, folds=7, fullness=2.3, mat="own:velvet", depth=.055, seed_=1, nu=None, nv=26, pinch=.10, spread=1.12, density=1.0, lean=0.0, puddle=.0):
    """Heavy lined curtain that hangs from y = h to y = 0, centred on x = 0, room side +Z. Pinch pleats at the
    heading open into deep, irregular pipe folds. Threads keep their length, so folds deepen where the cloth is narrow."""
    nu = nu or folds * 18
    u = np.linspace(0, 1, nu + 1)
    v = np.r_[np.linspace(0, .10, 6)[:-1], np.linspace(.10, 1, nv - 4)]
    r = np.random.default_rng(seed_)
    wid = r.uniform(.60, 1.45, folds)
    edges = np.r_[0, np.cumsum(wid)] / wid.sum()
    even = u * folds
    loose = np.interp(u, ndi_smooth(edges), np.arange(folds + 1))
    P = np.zeros((nu + 1, len(v), 3))
    amp_f = r.uniform(.55, 1.35, folds + 2)
    twist = r.uniform(-1, 1, folds + 2)
    for j, t in enumerate(v):
        k = smoothstep(.02, pinch, t)
        ph0 = even * (1 - .8 * k) + loose * .8 * k                               # regular at the tape, free below
        drift = .24 * noise1(ph0 * .7 + t * .55 + 3, seed_) * smoothstep(0, .8, t) + .09 * noise1(ph0 * 1.7 + t * 1.3, seed_ + 1) * smoothstep(.1, 1, t)
        ph = ph0 + drift
        w = top_w * (1 + (spread - 1) * smoothstep(.05, 1, t))
        a = np.interp(ph, np.arange(folds + 2) - .5, amp_f)
        a = 1 + (a - 1) * smoothstep(.05, .45, t)
        c = np.cos(2 * np.pi * ph)
        front = np.sign(-c) * np.abs(c) ** .82 + .16 * np.cos(4 * np.pi * ph + 2 * np.interp(ph, np.arange(folds + 2) - .5, twist)) * k
        d = depth * a * ((.42 + .10 * noise1(ph * 2 + 9, seed_ + 5)) * (1 - k) + k * (1 + .20 * noise1(ph0 * 1.1 + t * 1.6, seed_ + 2)))
        z = d * front
        z += (1 - k) * depth * .50 * np.exp(-((ph % 1 - .5) / .10) ** 2) * (1 + .35 * np.cos((ph % 1 - .5) * 2 * np.pi * 9))
        omega = .24 * k * np.sin(4 * np.pi * ph) / folds * w                     # folds overhang their valleys
        x = (u - .5) * w + omega * .8 + drift * w / folds * .5
        x = x + lean * t ** 1.6 + .016 * noise1(ph0 * .45 + t * 1.2, seed_ + 7) * t
        y = h * (1 - t) + 0 * u
        if puddle:
            q = smoothstep(.965, 1, t)
            z = z * (1 + .35 * q) + q * puddle * (1 + .6 * noise1(ph * 1.3, seed_ + 9))
        P[:, j] = np.stack([x, y, z + (.007 * noise1(ph0 * 2.1 + t * 5, seed_ + 3) + .012 * noise1(ph0 * .6 + t * 1.8, seed_ + 11)) * t], 1)
    # rows run downwards: normal = d/du x d/dv points to -Z, so flip
    arc_u = np.linspace(0, top_w * fullness, nu + 1)
    uv = np.stack(np.broadcast_arrays(arc_u[:, None], h * (1 - v)[None]), -1)
    lm = np.stack(np.broadcast_arrays((arc_u * .72)[:, None], h * v[None]), -1)
    return grid(P, mat, uv=uv, lm=lm, flip=True, smooth=80, density=density)


def curtain_pole(L, r=.016, mat="mat:mahogany-antique", rings=(), finial=.045, ring_mat="mat:aged-brass"):
    """Pole along X centred on the origin with turned finials and rings at the given x positions."""
    out = [tube([(-L / 2, 0, 0), (L / 2, 0, 0)], r, mat, 16)]
    f = finial
    prof = _clean([(r * 1.35, 0), (r * 1.35, .008), (r * .8, .012), (r * .7, .018)] + arc_pts(0, .018 + f * .62, f * .62, -65, 90, 9))
    prof[-1, 0] = 0
    out.append(lathe(prof, mat, 20).tf(T(L / 2, 0, 0), RZ(-90)))
    out.append(lathe(prof, mat, 20).tf(T(-L / 2, 0, 0), RZ(90)))
    for x in rings:
        th = np.linspace(0, 2 * np.pi, 19)
        out.append(tube(np.stack([np.full(19, x), -.006 + 1.5 * r * np.cos(th), 1.5 * r * np.sin(th)], 1), .0028, ring_mat, 6, closed=True, density=.4))
    return merge(out)


# ---------------------------------------------------------------------------------------------------------------
# 5  Furniture and props.  Origin on the ground under the centre, front towards +Z unless noted.
# ---------------------------------------------------------------------------------------------------------------
class SpineAtlas:
    """UV regions of the shared book texture. Region = (u0, v0, u1, v1) in Blender UV space."""

    def __init__(s, file):
        d = json.loads(Path(file).read_text())
        s.spines, s.pages, s.boards, s.base = d["spines"], d["pages"], d["boards"], d["board_base"]


def book(w, h, d, atlas, spine, mat="own:books", bands=False, tint=(1, 1, 1), density=1.0, full=False, wear=0.0):
    """Antique book standing on y = 0: spine towards +Z at z = 0, thickness w along x, depth d towards -Z.
    Rounded spine, boards that overhang the page block, head cap. bands=True models the raised bands."""
    s = atlas.spines[spine]
    u0, v0, u1, v1 = s["uv"]
    n = 6
    t = np.linspace(-1, 1, n + 1)
    bulge = w * (.16 if w > .03 else .12)
    a = np.arcsin(t * .92) / np.arcsin(.92)
    x = a * w / 2
    z0 = -bulge + bulge * np.sqrt(1 - (a * .92) ** 2) / 1.0
    z0 = z0 - z0.max()
    ys, add = [0, h], [0, 0]
    if bands:
        ys, add = [0, .003], [-.0012, 0]
        bh = .0032
        for b in s["bands"]:
            yb = b * h
            ys += [yb - bh * 1.5, yb - bh * .7, yb + bh * .7, yb + bh * 1.5]
            add += [0, .0022, .0022, 0]
        ys += [h - .003, h]
        add += [0, -.0012]
    ys, add = np.array(ys), np.array(add)
    k = np.clip(1.25 - np.abs(a) ** 4, 0, 1)
    P = np.stack([np.broadcast_to(x[:, None], (n + 1, len(ys))), np.broadcast_to(ys[None], (n + 1, len(ys))), z0[:, None] + k[:, None] * add[None]], -1)
    U = np.stack(np.broadcast_arrays((u0 + (u1 - u0) * (a + 1) / 2)[:, None], v0 + (v1 - v0) * (ys / h)[None]), -1)
    lm = np.stack(np.broadcast_arrays(((a + 1) / 2 * w)[:, None], ys[None]), -1)
    out = [grid(P, mat, uv=U, lm=lm, smooth=65, density=density)]
    B0, B1, B2, B3 = atlas.boards                                    # board leather is neutral, tinted per book
    bw, bh_ = (B2 - B0) * .125, B3 - B1
    cu0 = B0 + rng.uniform(0, B2 - B0 - bw)
    cu1, cv0, cv1 = cu0 + bw * h / .24, B1, B1 + bh_ * min(1, d / .165)
    bcol = np.asarray(s["board"]) / atlas.base * np.asarray(tint, float)
    zb = z0[0]
    bt = min(.0028, w * .12)
    for sx in (-1, 1):                                              # outer board faces
        X = sx * w / 2
        Q = np.array([[(X, 0, zb), (X, h, zb)], [(X, 0, -d), (X, h, -d)]], float)
        c = np.array([[(cu0, cv1), (cu1, cv1)], [(cu0, cv0), (cu1, cv0)]])
        out.append(grid(Q, mat, uv=c, density=density * .3, flip=sx < 0, smooth=30).set(col=bcol))
    top = []
    pu0, pv0, pu1, pv1 = atlas.pages
    ch = _new("chart")

    def flat(xa, xb, za, zb_, y, uvq):
        Q = np.array([[(xa, y, zb_), (xa, y, za)], [(xb, y, zb_), (xb, y, za)]], float)
        g = grid(Q, mat, uv=uvq, lm=np.stack([Q[..., 0] + w / 2, -Q[..., 2] + bulge], -1), flip=False, density=density * .7, smooth=30)
        g.ch[:] = ch
        return g
    mid_c = np.full((2, 2, 2), 0.) + np.array([(cu0 + cu1) / 2, (cv0 + cv1) / 2])
    top.append(flat(-w / 2, -w / 2 + bt, zb, -d, h, mid_c).set(col=bcol))
    top.append(flat(w / 2 - bt, w / 2, zb, -d, h, mid_c).set(col=bcol))
    pg = np.array([[(pu0, pv0), (pu0, pv1)], [(pu0 + (pu1 - pu0) * min(1, w / .06), pv0), (pu0 + (pu1 - pu0) * min(1, w / .06), pv1)]])
    top.append(flat(-w / 2 + bt, w / 2 - bt, zb, -d + .004, h - .0035, pg))
    # head cap: from the spine arc back to the joint line
    cap = np.stack([np.stack([x, np.full(n + 1, h), z0 + k * add[-1]], 1), np.stack([x * .9, np.full(n + 1, h - .0005), np.full(n + 1, zb - .002)], 1)], 1)
    g = grid(cap, mat, uv=np.broadcast_to(np.array([(u0 + u1) / 2, v1 - (v1 - v0) * .01]), (n + 1, 2, 2)) + 0,
             lm=np.stack([cap[..., 0] + w / 2, -cap[..., 2] + bulge], -1), density=density * .7)
    g.ch[:] = ch
    top.append(g)
    out += top
    if full:                                                        # fore edge and bottom for books that lie around
        Q = np.array([[(w / 2 - bt, .0035, -d + .004), (w / 2 - bt, h - .0035, -d + .004)], [(-w / 2 + bt, .0035, -d + .004), (-w / 2 + bt, h - .0035, -d + .004)]], float)
        out.append(grid(Q, mat, uv=pg[:, :, ::-1] if False else pg, density=density * .6))
        for sx in (-1, 1):
            xa, xb = sorted((sx * w / 2, sx * (w / 2 - bt)))
            Q = np.array([[(xb, 0, -d), (xb, h, -d)], [(xa, 0, -d), (xa, h, -d)]], float)
            out.append(grid(Q, mat, uv=mid_c, density=density * .3).set(col=bcol))
            X = sx * (w / 2 - bt)
            Q = np.array([[(X, 0, zb), (X, h, zb)], [(X, 0, -d), (X, h, -d)]], float)
            out.append(grid(Q, mat, uv=mid_c, density=density * .2, flip=sx > 0).set(col=bcol))
    for g in out:                                                   # spine, head cap and paper take the plain tint
        if (g.col == 1).all():
            g.col[:] = np.asarray(tint, float)
    return merge(out)


def fill_shelf(length, height, atlas, depth=.26, front=.012, density=1.0, hero=False, props=(), lean_chance=.16, sets=True, mean_w=.036, stack_chance=.35):
    """Books for one shelf: matching sets, single volumes, gaps with leaning books, small horizontal stacks.
    Local frame: x 0..length, y = 0 shelf top, z = 0 shelf front edge. props = [(x, width)] keeps places free."""
    out = []
    n_sp = len(atlas.spines)
    x = .004
    free = sorted(props)
    prev, recent = None, []
    while x < length - .02:
        blocked = next((p for p in free if p[0] - .01 < x + .03 < p[0] + p[1]), None)
        if blocked:
            x = blocked[0] + blocked[1]
            prev = None
            continue
        limit = min([p[0] for p in free if p[0] > x] + [length])
        if stack_chance and rng.random() < .05 * stack_chance * 2 and limit - x > .32 and height > .24:
            y = 0                                                    # horizontal stack
            L = rng.uniform(.20, .25)
            for _ in range(rng.integers(2, 5)):
                t = rng.uniform(.022, .045)
                if y + t > height - .05:
                    break
                l2 = L * rng.uniform(.88, 1.02)
                b = book(t, l2, rng.uniform(.14, .17), atlas, int(rng.integers(n_sp)), tint=_tint(), density=density, full=True, bands=hero)
                b.tf(T(x + L / 2 + rng.uniform(-.008, .008), y + t / 2, -front - .012 + rng.uniform(-.01, .008)), RY(rng.uniform(-4, 4)), RZ(90), T(0, -l2 / 2, 0))
                out.append(b)
                y += t
            x += L + .012
            prev = None
            continue
        sp = int(rng.integers(n_sp))
        while sp in recent:
            sp = int(rng.integers(n_sp))
        recent = (recent + [sp])[-7:]
        ratio = atlas.spines[sp]["aspect"]                            # width / height of the scanned spine
        h = min(height - rng.uniform(.018, .07), rng.uniform(.17, .30))
        w = float(np.clip(h * ratio * rng.uniform(.95, 1.1), .018, .062))
        k = int(rng.integers(3, 7)) if sets and rng.random() < .15 else 1
        tint = _tint()
        fz = -front - rng.uniform(0, .016)
        d = min(depth - front - .02, h * rng.uniform(.62, .72))
        for i in range(k):
            if x + w > limit - .003:
                x = limit if limit < length else length
                break
            b = book(w, h * rng.uniform(.998, 1.002), d, atlas, sp, tint=np.array(tint) * rng.uniform(.93, 1.05), density=density, bands=hero)
            if i == k - 1 and rng.random() < lean_chance and limit - (x + w) > .09 and k == 1 and h > .18:
                ang = rng.uniform(5, 12)                             # leans to the left on its neighbour
                a = math.radians(ang)
                b.tf(T(x + h * math.sin(a) + w * .5 * math.cos(a) + .001, w / 2 * math.sin(a), fz), RZ(ang))
                out.append(b)
                x += h * math.sin(a) + w + rng.uniform(.015, .04)
                break
            b.at(x + w / 2, 0, fz + rng.normal(0, .0016), ry=rng.normal(0, .5))
            out.append(b)
            x += w + rng.uniform(.0004, .0022)
        prev = sp
    return merge(out) if out else None


def _tint():
    g = rng.uniform(.72, 1.12)
    return np.clip(g * rng.normal(1, .045, 3), .4, 1.25)


def bookcase(w, h, atlas, mat="mat:mahogany-antique", panel=None, base_h=.80, depth=.32, base_depth=.36, shelves=(.30, .30, .28, .26, .24), doors=2, side=.05, hero_rows=(), density=1.0, props=None, back=True, bays=1, cornice="crown"):
    """Built-in library case. Origin at the bottom left against the wall, x to the right, front towards +Z.
    Panelled cupboards below, open shelves full of books above, cornice on top. props = {row: [(x, w), ...]}."""
    out, books = [], []
    zb = depth
    # base cupboard with plinth, doors and a moulded top
    out.append(sweep([(0, 0, 0), (0, 0, base_depth), (w, 0, base_depth), (w, 0, 0)], _clean([(0, 0), (.012, 0), (.012, .075)] + ogee((.012, .078), (.001, .098), 6, True) + [(0, .1)]), mat, density=density * .8))
    fh = base_h - .1 - .03
    dw = (w - 2 * .055 - (doors - 1) * .0) / doors
    for x0 in (0, w - .055):
        out.append(rbox((.055, fh, .03), (x0 + .0275, .1 + fh / 2, base_depth - .015), mat, .0015, "y", "-z -y +y", density))
    out.append(rbox((w - .11, .035, .03), (w / 2, .1 + fh - .0175, base_depth - .015), mat, .0015, "x", "-z -x +x", density))
    out.append(rbox((w - .11, .03, .03), (w / 2, .115, base_depth - .015), mat, .0015, "x", "-z -x +x", density))
    for i in range(doors):
        p = panelling(dw - .004, fh - .068, 1, 1, mat, .062, .066, density=density, panel=panel)
        out.append(p.at(.055 + i * dw + .002, .131, base_depth - .002))
        kx = .055 + i * dw + (dw - .034 if i % 2 == 0 else .034)
        knob = lathe(_clean([(.011, 0), (.011, .002), (.005, .004), (.0045, .012)] + arc_pts(0, .019, .0095, -55, 90, 7)), "mat:aged-brass", 14, density=.5)
        knob.v[knob.v[:, 0] ** 2 + knob.v[:, 2] ** 2 < 1e-9] *= [0, 1, 0]
        out.append(knob.tf(T(kx, .131 + (fh - .068) * .56, base_depth - .002), RX(90)))
    for sx, ry in ((0, -90), (w, 90)):                               # cupboard sides
        out.append(wall(base_depth, fh, mat, density=density * .6).tf(T(sx, .1, 0 if sx == 0 else base_depth), RY(-90 if sx == 0 else 90)))
    top_prof = _clean([(-.03, 0), (.0, 0)] + quarter((.002, .002), (.012, .011), False, 4) + [(.014, .012)] + arc_pts(.014, .021, .009, -90, 90, 7) + [(-.03, .030)])
    out.append(sweep([(0, base_h - .03, 0), (0, base_h - .03, base_depth), (w, base_h - .03, base_depth), (w, base_h - .03, 0)], top_prof, mat, density=density))
    out.append(quad((0, base_h, base_depth), (w, base_h, base_depth), (w, base_h, 0), (0, base_h, 0), mat, grain=0, density=density))
    # upper carcass
    uh = h - base_h
    if back:
        out.append(quad((0, base_h, .012), (w, base_h, .012), (w, h, .012), (0, h, .012), mat, density=density * .7))
    xs = [side + (w - 2 * side) * i / bays for i in range(bays + 1)]
    for sx in (0, 1):                                                # outer uprights with a beaded face frame
        x0 = 0 if sx == 0 else w - side
        out.append(rbox((side, uh, depth - .012), (x0 + side / 2, base_h + uh / 2, (depth + .012) / 2), mat, .002, "y", "-y +y -z", density))
        for q in (.013, side - .013):
            out.append(tube([(x0 + q, base_h + .02, depth), (x0 + q, h - .1, depth)], .0035, mat, 8, density=density * .5, caps=False))
    for i in range(1, bays):
        out.append(rbox((.03, uh, depth - .02), (xs[i], base_h + uh / 2, depth / 2), mat, .002, "y", "-y +y -z", density))
    shelves = np.array(shelves, float)
    frieze = .11
    sc = (uh - frieze - .024 * (len(shelves) - 1)) / shelves.sum()
    y = base_h
    for r_, sh in enumerate(shelves * sc):
        for i in range(bays):
            bx0 = xs[i] + (.015 if i else 0)
            bx1 = xs[i + 1] - (.015 if i < bays - 1 else 0)
            pr = (props or {}).get((r_, i), (props or {}).get(r_, []) if bays == 1 else [])
            g = fill_shelf(bx1 - bx0 - .004, sh, atlas, depth - .02, density=density, hero=r_ in hero_rows, props=pr)
            if g is not None:
                books.append(g.at(bx0 + .002, y + .0005, depth - .008))
            if r_ < len(shelves) - 1:
                out.append(rbox((bx1 - bx0, .024, depth - .02), ((bx0 + bx1) / 2, y + sh + .012, .012 + (depth - .02) / 2), mat, .004, "x", "-x +x -z", density))
        y += sh + .024
    out.append(rbox((w - 2 * side, frieze, .03), (w / 2, h - frieze / 2, depth - .017), mat, .002, "x", "-z -x +x", density))
    if cornice:
        prof = PROFILES[cornice]() if isinstance(cornice, str) else cornice
        out.append(sweep([(0, h - .03, 0), (0, h - .03, depth), (w, h - .03, depth), (w, h - .03, 0)], prof, mat, density=density * .8))
    return merge(out), (merge(books) if books else None)


def club_chair(mat="mat:tan-leather", wood="mat:mahogany-antique", w=.86, d=.88, h=.80, seat_h=.44, density=1.0, seed_=3):
    """English leather club chair: rolled arms, tight sprung back, loose feather cushion with a hollow, piping,
    brass nails on the arm fronts, turned feet. Front towards +Z, origin on the floor."""
    r = np.random.default_rng(seed_)
    out = []
    arm_w, ar = .19, .082
    z0, z1 = -d / 2 + .06, d / 2 - .02
    foot = .095
    wr = lambda P, a, f, s: a * noise3(P * f + s, seed_)

    def crease(P, amp=.004):
        """Broad slackness plus stretched, mostly horizontal wrinkles, as old hide shows."""
        q = P * np.array([9., 26., 9.])
        n = noise3(q + 4, seed_ + 1)
        return amp * (noise3(P * 6 + 1, seed_) * .9 + (1 - np.abs(n) * 2.2).clip(-1, 1) * .35 + noise3(P * 40, seed_ + 5) * .12)
    # arms: closed section swept from back to front
    # closed section: straight outer side, scroll that rolls outwards, straight inner side
    cxr, cyr, R = .010, .528, .080
    seg = lambda p, q, n: [tuple(np.array(p) + (np.array(q) - np.array(p)) * t) for t in np.linspace(0, 1, n, endpoint=False)]
    sec = np.array([(.052, foot)] + [(.0585, foot + .003), (.062, foot + .010)] + seg((.063, foot + .03), (.066, .40), 6) + [(.0655, .425), (.064, .444), (.0645, .458)] +
                   arc_pts(cxr, cyr, R, -47, 182, 24) + seg((-.0705, .50), (-.072, foot + .03), 7) + [(-.071, foot + .010), (-.068, foot + .003), (-.062, foot)])
    inset = lambda q, k: np.array([.0, .33]) + (q - np.array([.0, .33])) * k
    nz = 20
    zz = np.r_[np.linspace(z0 - .02, z1 - .035, nz - 5), z1 - .022, z1 - .012, z1 - .005, z1 - .0015, z1]
    for sx in (-1, 1):
        P = np.zeros((len(sec), nz, 3))
        for j, z in enumerate(zz):
            t = (z - zz[0]) / (zz[-1] - zz[0])
            q = sec.copy()
            q[:, 1] -= .010 * math.sin(math.pi * min(1, t * 1.02)) * smoothstep(.42, .60, q[:, 1])
            e = float(smoothstep(.955, 1, t))                          # rounds over at the front edge
            q[:, 0] = cxr * .5 + (q[:, 0] - cxr * .5) * (1 - .075 * e ** 2)
            q[:, 1] = np.where(q[:, 1] > .45, q[:, 1] - .006 * e ** 2, q[:, 1])
            P[:, j] = np.stack([q[:, 0], q[:, 1], np.full(len(q), z)], 1)
        off = np.zeros_like(P)
        dq = np.gradient(P, axis=0)
        nn = np.stack([dq[..., 1], -dq[..., 0], 0 * dq[..., 0]], -1)
        nn /= np.linalg.norm(nn, axis=-1, keepdims=True) + 1e-9
        P = P + nn * (crease(P * [1, 1, 1] + sx * 3, .0042) * smoothstep(foot, .2, P[..., 1]) * smoothstep(0, .06, z1 - P[..., 2]))[..., None]
        g = grid(P, mat, density=density, smooth=75, swap_uv=True, uv_offset=r.uniform(0, 2, 2))
        # front facing: the scroll panel with piping and nails
        fr = P[:, -1]
        fp = polygon(fr + [0, 0, .0005], mat, (0, 0, 1), density)
        under = polygon(P[[0, -1]][:, [0, -1]].reshape(-1, 3)[[0, 1, 3, 2]], wood, (0, -1, 0), .1)
        pipe = tube(fr[2:-2] + [0, 0, .001], .0045, mat, 7, density=density * .6)
        nails = []
        d2 = np.gradient(fr[:, :2], axis=0)
        n2 = np.stack([-d2[:, 1], d2[:, 0]], 1) / (np.linalg.norm(d2, axis=1)[:, None] + 1e-9)
        inner = (fr[:, :2] + n2 * .013)[3:-3]
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(inner, axis=0), axis=1))]
        for s in np.arange(.03, L[-1] - .02, .0165):
            p = [np.interp(s, L, inner[:, 0]), np.interp(s, L, inner[:, 1]), z1 + .001]
            nails.append(lathe([(.0052, 0), (.0040, .0026), (0, .004)], "mat:aged-brass", 6, density=.25).tf(T(*p), RX(90)))
        a = merge(g, fp, under, pipe, nails)
        if sx < 0:
            a.tf(S(-1, 1, 1))
        a.tf(T(sx * (w / 2 - arm_w / 2 - .012), 0, 0))
        out.append(a)
    iw = w - 2 * arm_w - .012
    # seat deck and front rail
    out.append(softbox((iw + .03, seat_h - foot - .13, d - .13), .03, mat, 6, (0, 0, .006), density, "-y", lambda P: P).at(0, foot + (seat_h - foot - .13) / 2, .035))
    # loose cushion with a sat-in hollow
    cd = d - .27

    def sat(P):
        q = P.copy()
        u, v = P[..., 0] / (iw / 2), P[..., 2] / (cd / 2)
        hol = np.exp(-(u ** 2 * 1.9 + (v + .1) ** 2 * 1.7))
        q[..., 1] -= hol * .034 * (P[..., 1] > 0) * smoothstep(0, .05, P[..., 1])
        q[..., 1] += (crease(P + 7, .0060) + .0035 * np.sin(np.arctan2(P[..., 0], P[..., 2] + .02) * 11 + 3 * noise3(P * 7, 5)) * smoothstep(.10, .24, np.hypot(P[..., 0], P[..., 2]))) * (P[..., 1] > -.02)
        q[..., 2] += (crease(P + 11, .006) + .012 * (1 - u ** 2)) * smoothstep(.6, 1, v)
        return q
    cush = softbox((iw - .006, .15, cd), .054, mat, 13, (.004, .030, .008), density, "", sat)
    cy, cz = seat_h - .13 + .078, d / 2 - .018 - cd / 2
    out.append(cush.jitter_uv().at(0, cy, cz, rx=1.5))
    for yy in (.052, -.052):                                         # piping round the cushion
        a, b = iw / 2 - .006, cd / 2 - .003
        th = np.linspace(0, 2 * np.pi, 73)
        e = .16
        px = np.sign(np.cos(th)) * np.abs(np.cos(th)) ** e * a
        pz = np.sign(np.sin(th)) * np.abs(np.sin(th)) ** e * b
        p = np.stack([px, np.full(73, yy) + .002 * np.sin(th * 5), pz + .010 * (1 - (px / a) ** 2) * (pz > 0)], 1)
        out.append(tube(p, .0045, mat, 6, closed=True, density=density * .5).at(0, cy, cz, rx=1.5))
    # back: thick raked pad with a rolled top

    def bend(P):
        q = P.copy()
        t = (P[..., 1] + .27) / .54
        q[..., 2] -= .055 * t + .05 * smoothstep(.72, 1.05, t) * (P[..., 2] > 0)
        q[..., 2] += (.022 * np.sin(np.clip(t, 0, 1) * np.pi) * (1 - (P[..., 0] / (w * .4)) ** 2) + crease(P + 17, .0055)) * (P[..., 2] > 0)
        q[..., 1] += -.028 * (P[..., 0] / (w * .5)) ** 2 * smoothstep(.6, 1, t) + crease(P + 23, .004)
        return q
    back = softbox((iw + .10, h - .27, .20), .078, mat, 11, (0, .006, .010), density, "", bend)
    out.append(back.jitter_uv().at(0, .27 + (h - .27) / 2, z0 + .085))
    # outside back
    out.append(softbox((iw + .09, h - foot - .035, .08), .035, mat, 4, (0, 0, .004), density * .6, "-y", lambda P: P - np.stack([0 * P[..., 0], 0 * P[..., 0], .05 * (P[..., 1] / h + .5)], -1)).at(0, foot + (h - foot - .035) / 2, z0 + .005))
    # feet: turned at the front with brass castors, square and raked behind
    tf = _clean([(.012, 0), (.013, .012), (.018, .018), (.020, .030), (.024, .034), (.024, .040), (.021, .044), (.030, .070), (.033, foot)])
    for sx in (-1, 1):
        out.append(lathe(tf, wood, 18, density=.7).at(sx * (w / 2 - .09), 0, z1 - .055))
        out.append(rbox((.036, foot, .036), (sx * (w / 2 - .10), foot / 2, z0 + .03), wood, .003, "y", "+y -y", .5))
    return merge(out)


def bankers_lamp(brass="mat:aged-brass", glass="own:green-glass", opal="own:opal-glass", density=1.6, h=.36):
    """Brass library lamp with a cased glass trough shade. Origin at the base, shade along X, pull chain."""
    out = []
    # stepped oval base
    prof = _clean([(.0, 0), (.088, 0), (.090, .003), (.090, .009)] + quarter((.088, .011), (.074, .017), True, 4)[::1] + [(.070, .018)] + quarter((.066, .019), (.030, .030), False, 6) + [(.022, .031), (.020, .036)])
    out.append(lathe(prof[1:], brass, 48, density=density).tf(S(1.12, 1, .86)))
    stem = _clean([(.013, .034), (.013, .040)] + arc_pts(.009, .047, .009, -60, 60, 6) + [(.0085, .056), (.0065, .062), (.006, .10), (.0068, .15), (.010, .156)] + arc_pts(.008, .163, .0075, -50, 50, 5) + [(.007, .172), (.0055, .18), (.0055, h - .085)])
    out.append(lathe(stem, brass, 22, density=density))
    # yoke
    ys = h - .06
    L = .255
    yoke = spline([(-L / 2 - .008, ys, 0), (-L / 2 - .010, ys - .028, 0), (-L * .33, ys - .046, 0), (0, ys - .03, 0), (L * .33, ys - .046, 0), (L / 2 + .010, ys - .028, 0), (L / 2 + .008, ys, 0)], 40)
    out.append(tube(yoke, .0038, brass, 9, density=density * .7))
    for sx in (-1, 1):
        k = lathe(_clean([(.0, 0), (.009, 0), (.010, .003), (.007, .007), (.004, .009)] + arc_pts(0, .0145, .006, -60, 90, 6)), brass, 14, density=.7)
        out.append(k.tf(T(sx * (L / 2 + .002), ys, 0), RZ(-90 * sx)))
    # shade: section is a deep asymmetric arc, closed by rounded ends
    na, nx = 22, 20
    a = np.radians(np.linspace(-100, 104, na + 1))
    R = .062
    sec = np.stack([np.sin(a) * R * 1.18, np.cos(a) * R * .92], 1)

    def shell(off, mat, flip):
        x = np.linspace(-1, 1, nx + 1)
        x = np.sign(x) * (1 - (1 - np.abs(x)) ** 1.5)
        P = np.zeros((nx + 1, na + 1, 3))
        for i, t in enumerate(x):
            e = np.clip((abs(t) - .70) / .30, 0, 1)
            k = math.sqrt(max(0, 1 - e ** 2.6)) * .80 + .20 if e > 0 else 1
            k2 = 1 - .38 * e ** 2.2
            P[i, :, 0] = t * (L / 2 - off)
            P[i, :, 1] = (sec[:, 1] * (1 - off / R)) * k + (1 - k) * (-R * .20)
            P[i, :, 2] = sec[:, 0] * (1 - off / R) * k2
        return grid(P, mat, flip=flip, smooth=80, density=density)
    sh = [shell(0, glass, True), shell(.0032, opal, False)]
    # rim that closes the two skins
    for j in (0, na):
        A, B = [], []
        for s_, off in ((A, 0), (B, .0032)):
            pass
    g0, g1 = sh
    q = g0.v[np.maximum(g0.f, 0)]                                    # when lit, the glass is brightest around the bulb
    g0.col[:] = (.22 + .78 * np.exp(-(q[..., 0] / .062) ** 2) * (.45 + .55 * smoothstep(R, -.01, q[..., 1])))[..., None]
    n1 = na + 1
    v0, v1 = g0.v.reshape(nx + 1, n1, 3), g1.v.reshape(nx + 1, n1, 3)
    for j, fl in ((0, False), (na, True)):
        sh.append(grid(np.stack([v0[:, j], v1[:, j]], 1), glass, flip=fl, density=density * .5))
    for i, fl in ((0, True), (nx, False)):
        sh.append(grid(np.stack([v0[i], v1[i]], 1), glass, flip=fl, density=density * .5))
    out += [s.tf(T(0, ys, 0), RX(9)) for s in sh]
    # bulb and pull chain
    out.append(tube([(-.05, ys + .012, 0), (.05, ys + .012, 0)], .012, "own:bulb", 12, density=.4))
    ch = [(.045, ys - .008 - .0062 * i, .022 + .0008 * math.sin(i)) for i in range(15)]
    for p in ch:
        out.append(lathe([(0, -.0021), (.0021, 0), (0, .0021)], brass, 6, density=.2).at(*p))
    out.append(lathe([(0, 0), (.0035, .002), (.0045, .008), (.002, .015), (.001, .017)], brass, 10, density=.3).at(.045, ys - .008 - .0062 * 15 - .014, .022))
    return merge(out)


def table_lamp(h=.62, base="mat:verdigris-bronze", shade="own:silk-shade", brass="mat:aged-brass", r_top=.13, r_bot=.21, shade_h=.24, density=1.0, floor_lamp=False, pleats=0):
    """Turned lamp with a tapered shade (pleats > 0 gives knife pleats). floor_lamp stretches the stem."""
    ys = h - shade_h
    if floor_lamp:
        prof = _clean([(.0, 0), (.14, 0), (.142, .008), (.135, .016)] + quarter((.12, .02), (.03, .05), False, 7) + [(.016, .06), (.013, .1), (.012, .5), (.018, .52), (.022, .535), (.014, .55), (.011, .60), (.010, ys + .04)])
    else:
        prof = _clean([(0, 0), (.075, 0), (.077, .006), (.075, .014), (.05, .022), (.03, .034)] + [tuple(p) for p in spline([(.03, .036), (.058, .09), (.074, .16), (.055, .235), (.022, .28), (.018, .30)], 20)] + [(.024, .306), (.024, .312), (.010, .32), (.008, ys + .04)])
    out = [lathe(prof[1:], base, 40, density=density)]
    n = 160 if pleats else 48
    th = np.linspace(0, 2 * np.pi, n + 1)
    wob = 1 + (.012 * np.where(np.arange(n + 1) % 2, 1, -1) if pleats else 0)
    for off, fl in ((0, False), (.002, True)):
        P = np.stack([np.stack([(r - off) * wob * np.cos(th), np.full(n + 1, y), -(r - off) * wob * np.sin(th)], 1) for r, y in ((r_bot, ys), ((r_bot + r_top) / 2 - .004, ys + shade_h / 2), (r_top, ys + shade_h))], 1)
        out.append(grid(P, shade if not fl else shade, flip=fl, smooth=20 if pleats else 60, density=density))
    for r, y in ((r_bot, ys), (r_top, ys + shade_h)):
        out.append(tube(np.stack([r * np.cos(th[::4]), np.full(len(th[::4]), y), r * np.sin(th[::4])], 1), .0028, shade, 6, closed=True, density=.4))
    out.append(tube([(0, ys + .03, 0), (0, ys + shade_h + .012, 0)], .003, brass, 8, density=.3))
    out.append(sphere(.03, "own:bulb", 14, 8, density=.3).at(0, ys + shade_h * .45, 0))
    return merge(out)


def wall_sconce(brass="mat:aged-brass", shade="own:silk-shade", density=1.3, pleats=36, reach=.105):
    """Single arm sconce with candle tube and a small pleated shade. Origin on the wall at the back plate centre."""
    out = [lathe(_clean([(0, 0), (.036, 0), (.038, .003), (.034, .007), (.026, .009), (.022, .014), (.012, .020), (.008, .026)]), brass, 30, density=density).tf(RX(90), S(1, 1, 1.55))]
    arm = spline([(0, 0, .02), (0, -.022, .045), (0, -.030, reach * .72), (0, -.008, reach), (0, .012, reach)], 26)
    out.append(tube(arm, np.linspace(.0052, .0042, 26), brass, 10, density=density * .8))
    pan = _clean([(.004, .008), (.012, .010), (.024, .016), (.0245, .018), (.012, .0135), (.0085, .016), (.0085, .022)])
    out.append(lathe(pan, brass, 24, density=density * .7).at(0, 0, reach))
    out.append(lathe([(.0072, .02), (.0072, .085), (.004, .087)], "own:candle", 14, density=.7).at(0, 0, reach))
    n = pleats * 2
    th = np.linspace(0, 2 * np.pi, n + 1)
    wob = 1 + .016 * np.where(np.arange(n + 1) % 2, 1, -1)
    y0, y1, r0, r1 = .068, .158, .066, .036
    for off, fl in ((0, False), (.0014, True)):
        P = np.stack([np.stack([(r - off) * wob * np.cos(th), np.full(n + 1, y), -(r - off) * wob * np.sin(th)], 1) for r, y in ((r0, y0), (r1, y1))], 1)
        out.append(grid(P, shade, flip=fl, smooth=15, density=density).at(0, 0, reach))
    for r, y in ((r0, y0), (r1, y1)):
        t2 = np.linspace(0, 2 * np.pi, 37)
        out.append(tube(np.stack([r * np.cos(t2), np.full(37, y), r * np.sin(t2)], 1), .0016, brass, 5, closed=True, density=.3).at(0, 0, reach))
    out.append(lathe([(0, .086), (.006, .09), (.009, .103), (.005, .118), (0, .126)], "own:bulb", 10, density=.3).at(0, 0, reach))
    return merge(out)


def picture(w, h, image_mat, frame="own:ebony", slip="own:gilt", width=.034, density=1.4, wire=False, mount=.0):
    """Framed picture facing +Z, centre at the origin, back on z = 0. UV0 of the picture is 0..1."""
    f = width
    prof = _clean([(f, 0), (f, .012)] + quarter((f, .012), (f * .62, .026), True, 5) + [(f * .58, .024)] + ogee((f * .55, .023), (f * .20, .015), 6, True) + [(f * .17, .015), (f * .17, .0125), (0.002, .0125)])
    out = [frame_rect(w + .012, h + .012, prof, frame, density=density)]
    out.append(frame_rect(w - .004, h - .004, _clean([(.010, .0125)] + arc_pts(.0055, .0125, .0035, 0, 180, 5) + [(0, .0125), (0, .008)]), slip, density=density))
    g = quad((-w / 2, -h / 2, .0085), (w / 2, -h / 2, .0085), (w / 2, h / 2, .0085), (-w / 2, h / 2, .0085), image_mat, density=density)
    g.uv = g.lm / np.array([w, h])
    out.append(g)
    return merge(out)


def picture_light(w=.30, mat="mat:aged-brass", reach=.17, density=1.4):
    """Brass picture light: swan arm from the frame top, half round trough shade along X. Origin at the arm foot."""
    out = []
    arm = spline([(0, -.03, .006), (0, .015, .010), (0, .058, .045), (0, .066, .10), (0, .046, reach - .012)], 26)
    out.append(tube(arm, .0042, mat, 10, density=density * .7))
    out.append(rbox((.03, .055, .005), (0, -.02, .0025), mat, .0015, "y", "-z", density))
    a = np.radians(np.linspace(-104, 96, 19))
    R = .021
    for off, fl, m in ((0, True, mat), (.0012, False, "own:opal-glass")):
        P = np.stack([np.stack([np.full(19, x), (R - off) * np.cos(a), (R - off) * np.sin(a)], 1) for x in (-w / 2, w / 2)])
        out.append(grid(P, m, flip=fl, smooth=70, density=density).tf(T(0, .03, reach), RX(40)))
    for sx in (-1, 1):
        p = np.stack([np.full(19, sx * w / 2), R * np.cos(a), R * np.sin(a)], 1)
        c = polygon(p, mat, (sx, 0, 0), density * .5).tf(T(0, .03, reach), RX(40))
        out.append(c)
    out.append(tube([(-w * .42, .030, reach - .002), (w * .42, .030, reach - .002)], .0075, "own:bulb", 10, density=.4))
    return merge(out)


def globe(r=.225, stand_h=.80, wood="mat:mahogany-antique", brass="mat:aged-brass", map_mat="own:globe", density=1.2, tilt=23.4, turn=0):
    """Georgian floor globe: four turned legs with stretchers, horizon ring, brass meridian. Origin on the floor."""
    out = []
    hr = r + .058
    hy = stand_h
    g = sphere(r, map_mat, 64, 32, density=density, uv01=True)
    out.append(g.tf(T(0, hy, 0), RY(0), RZ(-tilt), RY(turn)))
    # meridian ring in the XY plane
    m0, m1, t = r + .006, r + .026, .0032
    ring = _clean([(m0, -t), (m1, -t), (m1, t), (m0, t), (m0, -t)])
    out.append(lathe(ring, brass, 64, smooth=30, density=density * .7).tf(T(0, hy, 0), RX(90)))
    for s in (-1, 1):
        k = lathe(_clean([(0, 0), (.011, 0), (.011, .003), (.006, .006), (.006, .012)] + arc_pts(0, .016, .006, -40, 90, 5)), brass, 14, density=.5)
        out.append(k.tf(T(0, hy, 0), RZ(-tilt), RZ(0 if s > 0 else 180), T(0, r - .001, 0)))
    # horizon ring, flat top with a moulded edge
    h0 = m1 + .003
    prof = _clean([(h0, -.018), (hr + .010, -.018)] + arc_pts(hr + .012, -.012, .006, -90, 90, 5) + [(hr + .022, -.005)] + arc_pts(hr + .022, -.001, .004, -90, 90, 4) + [(h0, .003), (h0, -.018)])
    out.append(lathe(prof, wood, 72, density=density).at(0, hy, 0))
    # legs
    H = hy - .018
    leg = _clean([(.011, 0), (.017, .010), (.019, .022), (.015, .036), (.010, .042), (.012, .050), (.0165, .060), (.0165, .064), (.012, .070)] +
                 [tuple(p) for p in spline([(.013, .075), (.0145, .16), (.017, .24)], 7)] + [(.021, .246), (.021, .252), (.018, .256)])
    leg2 = _clean([(.018, .336), (.021, .340), (.021, .346), (.014, .354), (.018, .372), (.023, .384), (.018, .398), (.013, .404)] +
                  [tuple(p) for p in spline([(.0135, .41), (.021, .50), (.0215, .56), (.015, H - .09)], 12)] + [(.020, H - .084), (.020, H - .076), (.014, H - .07), (.016, H - .05), (.026, H - .02), (.028, H)])
    lr = hr - .012
    for k in range(4):
        a = math.radians(45 + 90 * k)
        x, z = lr * math.cos(a), lr * math.sin(a)
        out.append(merge(lathe(leg, wood, 18, density=density), lathe(leg2, wood, 18, density=density),
                         rbox((.038, .082, .038), (0, .296, 0), wood, .003, "y", "", density)).tf(T(x, 0, z), RY(-math.degrees(a))))
        s = lathe(spline([(.011, 0), (.009, .04), (.013, lr * .5), (.009, lr - .07), (.011, lr - .055)], 14), wood, 12, density=density * .7)
        out.append(s.tf(T(0, .296, 0), RY(-math.degrees(a)), RZ(-90), T(0, .04, 0)))
    hub = _clean([(0, -.055), (.008, -.052), (.012, -.042), (.007, -.034), (.012, -.026), (.055, -.018), (.058, -.012), (.058, .008), (.052, .013), (.016, .015), (.012, .022), (.014, .032), (.006, .042), (0, .045)])
    out.append(lathe(hub, wood, 28, density=density).at(0, .296, 0))
    out.append(tube([(0, .33, 0), (0, hy - m1, 0)], .007, brass, 10, density=.4))
    return merge(out)


def side_table(w=.42, d=.38, h=.60, mat="mat:mahogany-antique", drawer=True, density=1.5):
    """Small Georgian lamp table: eased top with an ogee edge, drawer with a brass knob, tapered legs."""
    out = [rbox((w - .012, .014, d - .012), (0, h - .007, 0), mat, .002, "x", "-y", density)]
    out.append(sweep([(-w / 2, h - .016, -d / 2), (-w / 2, h - .016, d / 2), (w / 2, h - .016, d / 2), (w / 2, h - .016, -d / 2), (-w / 2, h - .016, -d / 2)][:5],
                     _clean([(-.02, 0), (-.006, 0)] + ogee((-.006, .001), (0, .009), 6) + [(.001, .012), (-.001, .0155), (-.007, .016)]), mat, density=density))
    a, b = w / 2 - .035, d / 2 - .035
    ah = .085
    for sx in (-1, 1):
        for sz in (-1, 1):
            P = np.array([[(-1, 1), (1, 1), (1, -1), (-1, -1), (-1, 1)]])[0]
            t = .017
            rows = [(0, .010), (h * .5, .0135), (h - .02 - ah, t), (h - .018, t)]
            for k in range(4):
                p0, p1 = P[k], P[k + 1]
                Q = np.stack([np.stack([[p[0] * hw, y, p[1] * hw] for y, hw in rows]) for p in (p0, p1)])
                out.append(grid(Q, mat, smooth=30, density=density, uv_offset=rng.uniform(0, 1, 2)).at(sx * a, 0, sz * b))
        out.append(rbox((.016, ah, 2 * b - .034), (sx * (a + .004), h - .018 - ah / 2, 0), mat, .001, "z", "-z +z +y", density))
    out.append(rbox((2 * a - .034, ah, .016), (0, h - .018 - ah / 2, -b - .004), mat, .001, "x", "-x +x +y", density))
    out.append(rbox((2 * a - .034, .016, .016), (0, h - .018 - ah + .008, b + .004), mat, .001, "x", "-x +x", density))
    if drawer:
        dw, dh = 2 * a - .040, ah - .022
        out.append(rbox((dw, dh, .014), (0, h - .018 - dh / 2 - .002, b + .008), mat, .003, "x", "-z", density))
        out.append(lathe(_clean([(0, 0), (.009, 0), (.009, .002), (.004, .004), (.004, .011)] + arc_pts(0, .017, .0082, -50, 90, 6)), "mat:aged-brass", 16, density=.7).tf(T(0, h - .018 - dh / 2, b + .015), RX(90)))
    else:
        out.append(rbox((2 * a - .034, ah, .016), (0, h - .018 - ah / 2, b + .004), mat, .001, "x", "-x +x +y", density))
    return merge(out)


VASES = {
    "bottle": [(.0, 0), (.042, 0), (.045, .004), (.066, .05), (.074, .10), (.062, .155), (.030, .20), (.020, .24), (.021, .30), (.028, .325), (.030, .33), (.026, .328), (.018, .30), (.017, .25)],
    "ginger": [(.0, 0), (.055, 0), (.060, .006), (.080, .06), (.098, .13), (.095, .19), (.066, .235), (.050, .248), (.050, .268), (.054, .272), (.050, .274), (.046, .268), (.046, .25)],
    "bowl": [(.0, .0), (.035, 0), (.037, .008), (.034, .012), (.07, .035), (.105, .075), (.122, .105), (.125, .108), (.121, .107), (.102, .076), (.065, .038), (0, .022)],
    "beaker": [(.0, 0), (.05, 0), (.053, .004), (.047, .03), (.043, .10), (.047, .17), (.064, .235), (.068, .245), (.065, .245), (.046, .19), (.040, .10)],
}


def vase(kind="bottle", mat="mat:verdigris-bronze", scale=1.0, segs=32, density=1.2):
    """Turned vessel from VASES, or pass your own (r, y) profile."""
    p = np.array(VASES[kind] if isinstance(kind, str) else kind, float)
    q = np.vstack([p[1:3], spline(p[2:], 24)[1:]])
    return lathe(q * scale, mat, segs, density=density)


def branches(n=5, h=.7, spread=.32, mat="mat:driftwood", seed_=2, leaves=0, leaf_mat="own:leaf", r0=.0045, density=.5):
    """Bare or leafy twigs that rise from the origin, with side shoots and swollen buds."""
    r = np.random.default_rng(seed_)
    out = []

    def twig(p0, d0, L, rad, depth):
        m = 9 if depth == 0 else 6
        p, d = [np.array(p0, float)], np.array(d0, float)
        for i in range(m):
            d = d + r.normal(0, .13, 3) + np.array([0, .05, 0])
            d /= np.linalg.norm(d)
            p.append(p[-1] + d * L / m)
        p = np.array(p)
        rr = rad * np.linspace(1, .32, len(p))
        out.append(tube(spline(p, len(p) * 2 - 1) if depth == 0 else p, np.interp(np.linspace(0, 1, len(p) * 2 - 1), np.linspace(0, 1, len(p)), rr) if depth == 0 else rr, mat, 6 if depth == 0 else 4, density=density))
        if depth < 2:
            for i in range(2, len(p) - 1):
                if r.random() < (.85 if depth == 0 else .5):
                    a = r.normal(0, 1, 3)
                    a -= d * (a @ d)
                    a /= np.linalg.norm(a)
                    t = p[i] - p[i - 1]
                    t /= np.linalg.norm(t)
                    twig(p[i], t * .75 + a * .65, L * r.uniform(.22, .42) * (1 - i / len(p) * .4), rr[i] * .62, depth + 1)
        for i in range(2, len(p)):                                    # buds or leaves
            a = r.normal(0, 1, 3)
            a /= np.linalg.norm(a)
            if leaves and r.random() < leaves and depth > 0:
                out.append(_leaf(p[i], a + [0, .3, 0], r.uniform(.03, .055), leaf_mat, r))
            elif r.random() < .5:
                q = p[i] + a * rr[i]
                out.append(tube([q, q + a * .004, q + a * .008], [rr[i] * .7, .0021, .0006], mat, 4, density=.2, caps=False))
    for i in range(n):
        a = 2 * np.pi * (i + r.uniform(-.3, .3)) / n
        s = spread * r.uniform(.45, 1)
        twig((.008 * math.cos(a), 0, .008 * math.sin(a)), (s * math.cos(a), 1, s * math.sin(a)), h * r.uniform(.75, 1.08), r0 * r.uniform(.8, 1.1), 0)
    return merge(out)


def _leaf(p, n, L, mat, r):
    t = r.normal(0, 1, 3)
    n = np.asarray(n, float) / np.linalg.norm(n)
    t -= n * (t @ n)
    t /= np.linalg.norm(t)
    b = np.cross(n, t)
    u = np.linspace(0, 1, 6)
    wd = L * .30 * np.sin(np.pi * u ** .8) + 1e-4
    P = np.stack([p + t * (u * L)[:, None] + b * (wd * s)[:, None] + n * ((abs(s) * .25 * wd) - .25 * L * u ** 2)[:, None] for s in (-1, 0, 1)])
    uv = np.stack(np.meshgrid(np.linspace(0, 1, 3), u, indexing="ij"), -1)
    return grid(P, mat, uv=uv, smooth=80, density=.4)


def ornament_box(w=.16, h=.07, d=.11, mat="mat:walnut"):
    """Small box with a brass edge, for shelves and tables."""
    return merge(rbox((w, h * .68, d), (0, h * .34, 0), mat, .003, "x", "-y"), rbox((w + .002, h * .30, d + .002), (0, h * .85, 0), mat, .006, "x", ""),
                 rbox((.012, .016, .003), (0, h * .67, d / 2 + .002), "mat:aged-brass", .001, "y", "-z"))


def longcase_clock(dial_mat="own:clock-dial", wood="mat:mahogany-antique", panel=None, brass="mat:aged-brass", density=1.0):
    """English long-case clock, 2.14 m: panelled plinth, trunk with a long door, arched hood with columns, brass
    finials. Origin on the floor at the centre of the back, front towards +Z."""
    out = []
    W, D = .47, .23
    out.append(rbox((W + .03, .09, D + .015), (0, .045, (D + .015) / 2), wood, .003, "x", "-y -z", density))
    out.append(sweep([(-W / 2, .09, 0), (-W / 2, .09, D), (W / 2, .09, D), (W / 2, .09, 0)], _clean([(.015, 0)] + ogee((.013, .002), (.001, .018), 6, True)), wood, density=density))
    out.append(panelling(W, .42, 1, 1, wood, .06, .06, density=density, panel=panel).at(-W / 2, .09, D))
    for sx in (-1, 1):
        out.append(wall(D, .42, wood, density=density * .6).tf(T(sx * W / 2, .09, 0 if sx < 0 else D), RY(-90 if sx < 0 else 90)))
    tw, td = .33, .185
    prof = _clean([(W / 2 - tw / 2, 0)] + [((W - tw) / 2 * (1 - q[0]), q[1]) for q in ogee((0, 0), (1, .055), 8)])
    y = .51
    out.append(sweep([(-tw / 2, y, 0), (-tw / 2, y, td), (tw / 2, y, td), (tw / 2, y, 0)], prof, wood, density=density))
    th = .86
    out.append(rbox((tw, th, td), (0, y + .05 + th / 2, td / 2), wood, .003, "y", "-z -y +y", density))
    out.append(fielded_panel(tw - .10, th - .10, wood, depth=.010, margin=.03, density=density, panel=panel).at(0, y + .05 + th / 2, td + .012))
    out.append(frame_rect(tw - .10, th - .10, _clean([(.018, -.012), (.018, .0), (.016, .002), (0, .002), (0, 0)]), wood, z=td + .010, cy=y + .05 + th / 2, density=density))
    for s in (-1, 1):                                                # quarter columns on the trunk
        out.append(lathe([(.012, 0), (.012, .02), (.009, .025), (.009, th - .10), (.012, th - .095), (.012, th - .075)], brass if False else wood, 14, density=.6).at(s * (tw / 2 - .012), y + .09, td - .004))
    y2 = y + .05 + th
    out.append(sweep([(-tw / 2, y2 - .055, 0), (-tw / 2, y2 - .055, td), (tw / 2, y2 - .055, td), (tw / 2, y2 - .055, 0)],
                     _clean([(0, 0)] + quarter((.002, .002), (W / 2 - tw / 2 - .006, .05), False, 8) + [(W / 2 - tw / 2 + .004, .055), (W / 2 - tw / 2 + .004, .064)]), wood, density=density))
    # hood
    hw, hd, hh = .44, .215, .40
    y3 = y2 + .009
    out.append(rbox((W + .02, .03, D + .012), (0, y3 + .015, (D + .012) / 2), wood, .006, "x", "-z", density))
    yb = y3 + .03
    for sx in (-1, 1):
        out.append(wall(hd - .02, hh, wood, density=density * .7).tf(T(sx * hw / 2, yb, 0 if sx < 0 else hd - .02), RY(-90 if sx < 0 else 90)))
        out.append(lathe(_clean([(.016, 0), (.016, .010), (.012, .016), (.0135, .024), (.0125, .06), (.0105, hh - .04), (.013, hh - .032), (.011, hh - .026), (.016, hh - .012), (.016, hh)]), wood, 18, density=density).at(sx * (hw / 2 - .018), yb, hd - .012))
        for yy in (.0, hh - .026):
            out.append(lathe([(.0168, 0), (.0172, .013), (.0168, .026)], brass, 18, density=.5).at(sx * (hw / 2 - .018), yb + yy, hd - .012))
    # door frame with an arched opening, dial behind it
    ow, spring, ar = .315, .30, .1575 * .62
    fr = [(-ow / 2, .035)] + [(ow / 2, .035)] + [(ow / 2, spring)] + [(.118 * math.cos(a), spring + .012 + .085 * math.sin(a)) for a in np.linspace(0, np.pi, 17)] + [(-ow / 2, spring)]
    fr = np.array([(x, yy, 0) for x, yy in fr])
    zf = hd - .03
    prof = _clean([(.012, -.004), (.012, .006)] + quarter((.010, .008), (.002, .003), True, 4) + [(0, 0), (0, -.012)])
    out.append(sweep(fr + [0, yb, zf], prof, brass, up=(0, 0, 1), closed=True, curved=False, density=density * .8))
    # face board around the opening
    xs = np.linspace(-hw / 2 + .03, hw / 2 - .03, 41)

    def top_y(x):
        return np.where(np.abs(x) < .118, spring + .012 + .085 * np.sqrt(np.clip(1 - (x / .118) ** 2, 0, 1)), np.where(np.abs(x) < ow / 2, spring, .035))
    face = np.stack([np.stack([xs, yb + top_y(xs), np.full(41, zf)], 1), np.stack([xs, np.full(41, yb + hh), np.full(41, zf)], 1)], 1)
    out.append(grid(face, wood, density=density, uv=np.stack([face[..., 0], face[..., 1]], -1), lm=face[..., :2] - face[..., :2].reshape(-1, 2).min(0)))
    out.append(quad((-hw / 2 + .03, yb, zf), (hw / 2 - .03, yb, zf), (hw / 2 - .03, yb + .035, zf), (-hw / 2 + .03, yb + .035, zf), wood, grain=0, density=density))
    dl = quad((-.17, yb + .03, zf - .012), (.17, yb + .03, zf - .012), (.17, yb + .03 + .40, zf - .012), (-.17, yb + .03 + .40, zf - .012), dial_mat, density=density * 1.5)
    dl.uv = dl.lm / np.array([.34, .40])
    out.append(dl)
    cy = yb + .03 + .137
    for ang, L, wd in ((-52, .066, .0042), (62, .098, .0032)):       # blued steel hands
        hnd = _clean([(-wd * .4, -.022), (wd * .4, -.022), (wd * .5, L * .55), (wd * 1.6, L * .66), (wd * .5, L * .80), (0, L), (-wd * .5, L * .80), (-wd * 1.6, L * .66), (-wd * .5, L * .55)])
        out.append(polygon([(x, yy, 0) for x, yy in hnd], "own:blued-steel", (0, 0, 1), .8).tf(T(0, cy, zf - .006 + L * .01), RZ(ang)))
    out.append(lathe([(.006, 0), (.005, .003), (0, .004)], brass, 12, density=.3).tf(T(0, cy, zf - .004), RX(90)))
    # frieze, cornice and flat top with finials
    y4 = yb + hh
    out.append(rbox((hw, .05, hd - .01), (0, y4 + .025, (hd - .01) / 2), wood, .002, "x", "-z -y", density))
    out.append(sweep([(-hw / 2, y4 + .03, 0), (-hw / 2, y4 + .03, hd - .01), (hw / 2, y4 + .03, hd - .01), (hw / 2, y4 + .03, 0)], "crown_small", wood, density=density))
    out.append(quad((-hw / 2 - .06, y4 + .112, hd + .05), (hw / 2 + .06, y4 + .112, hd + .05), (hw / 2 + .06, y4 + .112, 0), (-hw / 2 - .06, y4 + .112, 0), wood, grain=0, density=.4))
    fin = _clean([(.014, 0), (.014, .008), (.007, .014), (.006, .022)] + arc_pts(0, .040, .019, -70, 60, 9) + [(.006, .062), (.004, .072), (.0015, .092), (0, .094)])
    for x in (-hw / 2 + .01, 0, hw / 2 - .01):
        out.append(rbox((.034, .04, .034), (x, y4 + .132, hd - .02), wood, .002, "y", "-y", .5))
        out.append(lathe(fin, brass, 18, density=.7).at(x, y4 + .152, hd - .02))
    return merge(out)


def panelled_door(w=.86, h=2.05, mat="mat:mahogany-antique", panel=None, density=.5, architrave=.12):
    """Six panel door leaf with architrave, facing +Z, origin at the centre of the threshold."""
    out = [panelling(w, h, 2, [.55, 1.25, 1.1], mat, .11, .12, bottom=.22, top=.12, depth=.014, margin=.05, density=density, panel=panel).at(-w / 2, 0, .0)]
    a = architrave
    prof = _clean([(a, 0), (a, .028)] + arc_pts(a - .006, .030, .006, 0, 180, 5) + [(a * .6, .024)] + ogee((a * .58, .024), (a * .4, .016), 6) + [(.018, .015), (.012, .010), (0, .010), (0, -.02)])
    out.append(sweep([(w / 2, 0, 0), (w / 2, h, 0), (-w / 2, h, 0), (-w / 2, 0, 0)], prof, mat, up=(0, 0, 1), density=density))
    k = lathe(_clean([(0, 0), (.026, 0), (.027, .003), (.012, .008), (.010, .03)] + arc_pts(0, .055, .027, -65, 90, 8)), "mat:aged-brass", 24, density=.5)
    out.append(k.tf(T(w / 2 - .055, 1.0, 0), RX(90)))
    return merge(out)


# ---------------------------------------------------------------------------------------------------------------
# 6  Scene: lightmap packing, normals, Blender meshes, Cycles materials
# ---------------------------------------------------------------------------------------------------------------
def tank_density(p, near=1.0, far=.30):
    """Default lightmap density by distance from what the viewer looks at. Everything behind the viewer gets less."""
    d = np.linalg.norm((p - np.array([0, .35, -.3])) * np.array([.75, .8, 1.0]), axis=-1)
    k = near + (far - near) * smoothstep(1.2, 3.4, d)
    k = k * np.where(p[..., 2] > 2.4, .55, 1.0) * np.where(p[..., 1] > 1.75, .7, 1.0)
    return k


def _skyline(rects, W, H):
    """Skyline bottom-left packing. rects sorted by height, returns positions or None."""
    sky = [(0, 0, W)]                                  # x, y, width
    pos = np.zeros((len(rects), 2), np.int64)
    for i, (w, h) in enumerate(rects):
        best = None
        for a in range(len(sky)):
            x = sky[a][0]
            if x + w > W:
                break
            y, rem, b = 0, w, a
            while rem > 0:
                y = max(y, sky[b][1])
                rem -= sky[b][2]
                b += 1
            if y + h <= H and (best is None or y < best[0]):
                best = (y, a, x)
                if y == sky[0][1] and a == 0:
                    pass
        if best is None:
            return None
        y, a, x = best
        pos[i] = (x, y)
        end = x + w
        new = [(x, y + h, w)]
        b = a
        while b < len(sky) and sky[b][0] + sky[b][2] <= end:
            b += 1
        tail = []
        if b < len(sky) and sky[b][0] < end:
            sx, sy, sw = sky[b]
            tail = [(end, sy, sx + sw - end)]
            b += 1
        sky[a:b] = new + tail
        k = max(a - 1, 0)                              # merge equal neighbours
        while k < len(sky) - 1 and k <= a + 1:
            if sky[k][1] == sky[k + 1][1]:
                sky[k] = (sky[k][0], sky[k][1], sky[k][2] + sky[k + 1][2])
                del sky[k + 1]
            else:
                k += 1
    return pos


def pack_lightmap(g, size=4096, pad=3, density=tank_density, start=None):
    """Turn the per-chart metre coordinates g.lm into one packed 0..1 atlas (Blender convention, v up).
    Returns the texel density in pixels per metre near the tank."""
    t0 = time.time()
    ch, inv = np.unique(g.ch, return_inverse=True)
    inv = inv.reshape(-1)
    n = len(ch)
    valid = g.f >= 0
    lm = g.lm.copy()
    lm[~valid] = np.repeat(lm[:, :1], 4, 1)[~valid]
    lo, hi = np.full((n, 2), 1e9), np.full((n, 2), -1e9)
    np.minimum.at(lo, inv, lm.min(1))
    np.maximum.at(hi, inv, lm.max(1))
    ext = hi - lo
    cen = g.v[np.maximum(g.f, 0)].mean(1)
    cnt = np.bincount(inv, minlength=n)
    c = np.stack([np.bincount(inv, cen[:, k], n) / cnt for k in range(3)], 1)
    dens = np.bincount(inv, g.dens, n) / cnt * density(c)
    rot = ext[:, 1] > ext[:, 0]
    e = np.where(rot[:, None], ext[:, ::-1], ext) * dens[:, None]
    k = start or math.sqrt(size * size * .80 / max((e[:, 0] * e[:, 1]).sum(), 1e-9))
    for attempt in range(60):
        px = np.ceil(e * k).astype(np.int64) + 1
        px = np.minimum(px, size - 2 * pad)
        full = px + 2 * pad
        order = np.lexsort((-full[:, 0], -full[:, 1]))
        pos = _skyline([tuple(r) for r in full[order].tolist()], size, size) if (full[:, 0] * full[:, 1]).sum() < size * size else None
        if pos is not None:
            break
        k *= .965
    p = np.zeros((n, 2))
    p[order] = pos
    st = (lm - lo[inv][:, None]) / np.maximum(ext[inv][:, None], 1e-9)
    r = rot[inv]
    st[r] = np.stack([st[r][..., 1], 1 - st[r][..., 0]], -1)      # rotate, do not mirror
    q = (p[inv][:, None] + pad + .5 + st * (px[inv][:, None] - 1)) / size
    g.lm1 = q
    print(f"[lightmap] {n} charts, {k:.0f} px/m at density 1, fill {(px[:, 0] * px[:, 1]).sum() / size ** 2:.0%}, {time.time() - t0:.1f}s")
    return k


def corner_normals(g):
    """Area and angle weighted corner normals with a smoothing limit, inside each part only."""
    f, valid = g.f, g.f >= 0
    p = g.v[np.maximum(f, 0)]
    tri = ~valid[:, 3]
    n = np.where(tri[:, None], np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), np.cross(p[:, 2] - p[:, 0], p[:, 3] - p[:, 1]))
    area = np.linalg.norm(n, axis=1)
    fn = n / np.maximum(area, 1e-20)[:, None]
    F, K = np.nonzero(valid)
    q = np.round(g.v[f[F, K]] / 2e-5).astype(np.int64)
    with np.errstate(over="ignore"):
        h = (q[:, 0] * 73856093) ^ (q[:, 1] * 19349669 << 7) ^ (q[:, 2] * 83492791 << 13) ^ (g.part[F] * 2654435761 << 21)
    o = np.argsort(h, kind="stable")
    hs = h[o]
    start = np.r_[0, np.nonzero(np.diff(hs))[0] + 1]
    size = np.diff(np.r_[start, len(hs)])
    gi = np.repeat(np.arange(len(start)), size)
    # expand all ordered corner pairs within each group
    reps = size[gi]
    a = np.repeat(np.arange(len(hs)), reps)
    first = np.repeat(np.r_[0, np.cumsum(reps)[:-1]], reps)
    b = start[gi[a]] + (np.arange(len(a)) - first)
    ca, cb = o[a], o[b]
    fa, fb = F[ca], F[cb]
    lim = np.cos(np.radians(np.minimum(g.sm[fa], g.sm[fb])))
    ok = ((fn[fa] * fn[fb]).sum(1) >= lim - 1e-6) | (fa == fb)
    w = np.sqrt(area[fb]) * area[fb] * ok
    out = np.stack([np.bincount(ca, fn[fb][:, k] * w, len(F)) for k in range(3)], 1)
    ln = np.linalg.norm(out, axis=1)
    bad = ln < 1e-20
    out[bad] = fn[F[bad]]
    ln[bad] = 1
    N = np.zeros(f.shape + (3,))
    N[F, K] = out / ln[:, None]
    N[tri, 3] = N[tri, 0]
    g.nrm = N
    return N


TO_BL = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)       # glTF (x, y, z) -> Blender (x, -z, y)


def bl(p):
    """Point or direction from the glTF frame to a Blender Vector."""
    return Vector(TO_BL @ np.asarray(p, float))


def to_object(g, name, faces=None, collection=None):
    """Blender mesh object from a Geo (optionally some faces), with UV0, UV1, Col and custom normals."""
    sel = np.arange(len(g.f)) if faces is None else np.nonzero(faces)[0]
    f = g.f[sel]
    valid = f >= 0
    used, inv = np.unique(f[valid], return_inverse=True)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(used))
    me.vertices.foreach_set("co", (g.v[used] @ TO_BL.T).astype(np.float32).ravel())
    n = valid.sum(1)
    me.loops.add(int(n.sum()))
    me.loops.foreach_set("vertex_index", inv.reshape(-1).astype(np.int32))
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", np.r_[0, np.cumsum(n)[:-1]].astype(np.int32))
    mats = np.unique(g.mat[sel])
    me.polygons.foreach_set("material_index", np.searchsorted(mats, g.mat[sel]).astype(np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(f), bool))
    for uvname, arr in (("UV0", g.uv), ("UV1", g.lm1 if hasattr(g, "lm1") else g.lm)):
        l = me.uv_layers.new(name=uvname)
        l.data.foreach_set("uv", arr[sel][valid].astype(np.float32).ravel())
    c = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    rgba = np.concatenate([g.col[sel][valid], np.ones((valid.sum(), 1))], 1)
    c.data.foreach_set("color", rgba.astype(np.float32).ravel())
    me.update()
    if hasattr(g, "nrm"):
        me.normals_split_custom_set((g.nrm[sel][valid] @ TO_BL.T).astype(np.float32).tolist())
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    return ob, [MATS[m] for m in mats]


def hex_lin(h):
    c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


_index = None


def material_info(mid):
    global _index
    if _index is None:
        _index = {m["id"]: m for m in json.loads((MATERIALS / "index.json").read_text())}
    return _index[mid]


class Material:
    """Look of one material. For mat:<id> everything comes from public/assets/materials. For own:<name> pass:
    color (hex or linear rgb), rough, metal, coat, sheen (rgb), textures albedo/normal/orm (paths), tile (metres per
    repeat, 0 = UV0 is already 0..1), alpha, double, vcol, glow {rig: irradiance or rgb}: added to the lightmap so that
    lampshades and the garden view look lit in the app; light: the glow also lights the room in Cycles."""

    def __init__(s, name, **k):
        s.name = name
        if name.startswith("mat:"):
            i = material_info(name[4:])
            d = MATERIALS / name[4:]
            k = {**dict(color=i["swatch"], albedo=d / "albedo.webp", normal=d / "normal.webp", orm=d / "orm.webp", tile=i["metersPerTile"],
                        coat=i.get("clearcoat", 0), nscale=i.get("normalScale", 1), metal=1.0 if i["category"] == "metal" else 0.0), **k}
        s.__dict__.update({**dict(color="#808080", rough=.6, metal=0., coat=0., sheen=None, albedo=None, normal=None, orm=None, tile=0., alpha=1.,
                                  double=False, vcol=False, glow={}, light=False, nscale=1., glass=False, bake=True, shadow=True, coat_rough=.12, unlit=False), **k})
        s.rgb = hex_lin(s.color) if isinstance(s.color, str) else np.asarray(s.color, float)


def _img(path, data=False):
    im = bpy.data.images.load(str(path), check_existing=True)
    im.colorspace_settings.name = "Non-Color" if data else "sRGB"
    return im


def cycles_material(m, rig, target=None, gain=1.0):
    """Node material. target = bake image: diffuse only version with the bake target as active node."""
    bm = bpy.data.materials.new(m.name + ("/bake" if target else ""))
    bm.use_nodes = True
    nt = bm.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    out = N("ShaderNodeOutputMaterial")
    if m.glass and not target:
        a, b, mx, fr = N("ShaderNodeBsdfTransparent"), N("ShaderNodeBsdfGlossy"), N("ShaderNodeMixShader"), N("ShaderNodeFresnel")
        b.inputs["Roughness"].default_value = .01
        a.inputs["Color"].default_value = (.96, .98, .97, 1)
        fr.inputs["IOR"].default_value = 1.35
        L(fr.outputs[0], mx.inputs[0]); L(a.outputs[0], mx.inputs[1]); L(b.outputs[0], mx.inputs[2]); L(mx.outputs[0], out.inputs[0])
        return bm
    uv = N("ShaderNodeUVMap")
    uv.uv_map = "UV0"
    vec = uv.outputs[0]
    if m.tile:
        mp = N("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (1 / m.tile, 1 / m.tile, 1)
        L(vec, mp.inputs[0])
        vec = mp.outputs[0]

    def tex(path, data):
        t = N("ShaderNodeTexImage")
        t.image = _img(path, data)
        L(vec, t.inputs[0])
        return t.outputs[0]
    if m.albedo:
        col = tex(m.albedo, False)
    else:
        c = N("ShaderNodeRGB")
        c.outputs[0].default_value = (*m.rgb, 1)
        col = c.outputs[0]
    vc = None
    if m.vcol or m.glow:
        vc = N("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        vc = vc.outputs[0]
    if m.vcol:
        mu = N("ShaderNodeMix")
        mu.data_type, mu.blend_type = "RGBA", "MULTIPLY"
        mu.inputs[0].default_value = 1
        L(col, mu.inputs[6]); L(vc, mu.inputs[7])
        col = mu.outputs[2]
    emit = None
    e = m.glow.get(rig)
    if e is not None and (m.light or not target):
        em, mu, ad = N("ShaderNodeEmission"), N("ShaderNodeMix"), N("ShaderNodeMix")
        mu.data_type = ad.data_type = "RGBA"
        mu.blend_type = ad.blend_type = "MULTIPLY"
        mu.inputs[0].default_value = ad.inputs[0].default_value = 1
        L(col, mu.inputs[6])
        mu.inputs[7].default_value = (*np.broadcast_to(np.asarray(e, float) / np.pi / gain, 3), 1)
        L(mu.outputs[2], ad.inputs[6])
        if m.vcol:
            ad.inputs[7].default_value = (1, 1, 1, 1)
        else:
            L(vc, ad.inputs[7])
        L(ad.outputs[2], em.inputs[0])
        if not m.light:                                          # visible, but does not light the room
            lp, mt = N("ShaderNodeLightPath"), N("ShaderNodeMath")
            mt.operation = "SUBTRACT"
            mt.inputs[0].default_value = 1
            L(lp.outputs["Is Diffuse Ray"], mt.inputs[1])
            L(mt.outputs[0], em.inputs[1])
        emit = em.outputs[0]
    if target:
        d = N("ShaderNodeBsdfDiffuse")
        if m.metal > .5:
            mu = N("ShaderNodeMix")
            mu.data_type, mu.blend_type = "RGBA", "MULTIPLY"
            mu.inputs[0].default_value = 1
            mu.inputs[7].default_value = (.6, .6, .6, 1)
            L(col, mu.inputs[6])
            col = mu.outputs[2]
        L(col, d.inputs[0])
        sh = d.outputs[0]
        t = N("ShaderNodeTexImage")
        t.image = target
        t.select = True
        nt.nodes.active = t
    else:
        p = N("ShaderNodeBsdfPrincipled")
        L(col, p.inputs["Base Color"])
        p.inputs["Roughness"].default_value = m.rough
        p.inputs["Metallic"].default_value = m.metal
        if m.orm:
            sp = N("ShaderNodeSeparateColor")
            L(tex(m.orm, True), sp.inputs[0])
            L(sp.outputs[1], p.inputs["Roughness"]); L(sp.outputs[2], p.inputs["Metallic"])
        if m.normal:
            nm = N("ShaderNodeNormalMap")
            nm.uv_map = "UV0"
            nm.inputs["Strength"].default_value = m.nscale
            L(tex(m.normal, True), nm.inputs["Color"])
            L(nm.outputs[0], p.inputs["Normal"])
        if m.coat:
            p.inputs["Coat Weight"].default_value = m.coat
            p.inputs["Coat Roughness"].default_value = m.coat_rough
        if m.sheen is not None:
            p.inputs["Sheen Weight"].default_value = 1
            p.inputs["Sheen Tint"].default_value = (*m.sheen, 1)
            p.inputs["Sheen Roughness"].default_value = .35
        sh = p.outputs[0]
    if m.unlit and emit:
        sh = None
    if emit:
        if sh:
            a = N("ShaderNodeAddShader")
            L(sh, a.inputs[0]); L(emit, a.inputs[1])
            sh = a.outputs[0]
        else:
            sh = emit
    L(sh, out.inputs[0])
    return bm


class Room:
    """Collects geometry and materials of one room, then renders, bakes and exports it."""

    def __init__(s, rid, own, lightmap=4096, gain=None):
        s.id, s.size, s.gain = rid, lightmap, gain or {}
        s.parts, s.own = [], own
        s.cache = ROOT / f"assets-src/renders/{rid}/cache"
        s.out = ROOT / f"public/assets/rooms/{rid}"
        s.renders = ROOT / f"assets-src/renders/{rid}"
        for d in (s.cache, s.out, s.renders):
            d.mkdir(parents=True, exist_ok=True)
        s.g, s.mats, s.objs = None, {}, {}

    def add(s, *geos):
        s.parts.append(merge(*geos))
        return s

    def finish(s, pack=True, density=tank_density, start=None):
        s.g = merge(s.parts)
        for i in np.unique(s.g.mat):
            n = MATS[i]
            s.mats[n] = Material(n, **s.own.get(n, {}))
        if pack:
            s.texels = pack_lightmap(s.g, s.size, density=density, start=start)
        corner_normals(s.g)
        s.report()
        return s

    def report(s):
        t = 1 + (s.g.f[:, 3] >= 0)
        print(f"[{s.id}] {int(t.sum()):,} triangles")
        for i in np.unique(s.g.mat):
            print(f"    {MATS[i]:28s} {int(t[s.g.mat == i].sum()):8,}")

    def scene(s, rig):
        """Objects per material with the full look, for beauty renders and panoramas."""
        s.clear()
        for i in np.unique(s.g.mat):
            n = MATS[i]
            ob, _ = to_object(s.g, n, s.g.mat == i)
            m = s.mats[n]
            ob.data.materials.append(cycles_material(m, rig, gain=s.gain.get(rig, 1)))
            if not m.shadow:
                ob.visible_shadow = False
                ob.visible_diffuse = False
            s.objs[n] = ob
        return s

    def scene_bake(s, rig, image):
        """One joined object for everything that is baked, separate objects for glass, bulbs and backdrops."""
        s.clear()
        bake = np.array([s.mats[MATS[i]].bake if MATS[i] in s.mats else True for i in range(len(MATS))])[s.g.mat]
        ob, names = to_object(s.g, "bake", bake)
        for n in names:
            ob.data.materials.append(cycles_material(s.mats[n], rig, image, s.gain.get(rig, 1)))
        s.objs["bake"] = ob
        for i in np.unique(s.g.mat[~bake]):
            m = s.mats[MATS[i]]
            o2, _ = to_object(s.g, m.name, s.g.mat == i)
            o2.data.materials.append(cycles_material(m, rig, gain=s.gain.get(rig, 1)))
            if not m.shadow:
                o2.visible_shadow = False
                o2.visible_diffuse = False
        return ob

    def glow_map(s, rig):
        """Rasterise the glow of shades, bulbs and backdrops into lightmap space for roompost.py."""
        N = s.size
        val, on, rep = np.zeros((N, N, 3), np.float16), np.zeros((N, N), bool), np.zeros((N, N), bool)
        for i in np.unique(s.g.mat):
            m = s.mats[MATS[i]]
            e = m.glow.get(rig)
            if e is None and m.bake:
                continue
            e = np.broadcast_to(np.asarray(0 if e is None else e, float), 3)
            for k in np.nonzero(s.g.mat == i)[0]:
                quad_ = s.g.f[k, 3] >= 0
                q, c = s.g.lm1[k] * N - .5, s.g.col[k] if not m.vcol else np.ones((4, 3))
                for t in ((0, 1, 2), (0, 2, 3)) if quad_ else ((0, 1, 2),):
                    a, b, d = q[list(t)]
                    x0, y0 = np.floor(np.minimum(np.minimum(a, b), d)).astype(int).clip(0)
                    x1, y1 = np.ceil(np.maximum(np.maximum(a, b), d)).astype(int).clip(0, N - 1)
                    X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
                    den = (b[1] - d[1]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[1] - d[1])
                    if abs(den) < 1e-9:
                        continue
                    u = ((b[1] - d[1]) * (X - d[0]) + (d[0] - b[0]) * (Y - d[1])) / den
                    v = ((d[1] - a[1]) * (X - d[0]) + (a[0] - d[0]) * (Y - d[1])) / den
                    w = 1 - u - v
                    ok = (u > -.02) & (v > -.02) & (w > -.02)
                    cc = u[..., None] * c[t[0]] + v[..., None] * c[t[1]] + w[..., None] * c[t[2]]
                    yy, xx = N - 1 - Y[ok], X[ok]
                    val[yy, xx], on[yy, xx], rep[yy, xx] = np.clip(cc[ok], 0, 9) * e, True, not m.bake
        np.savez_compressed(s.cache / f"glow-{rig}.npz", value=val, mask=on, replace=rep)

    @staticmethod
    def clear():
        for d in (bpy.data.objects, bpy.data.meshes, bpy.data.lights, bpy.data.materials, bpy.data.worlds, bpy.data.cameras, bpy.data.curves):
            for x in list(d):
                d.remove(x)


# ---------------------------------------------------------------------------------------------------------------
# 7  Light rigs, renders, baking, panoramas
# ---------------------------------------------------------------------------------------------------------------
def setup_cycles(samples=128, denoise=True, bounces=8):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    pr = bpy.context.preferences.addons["cycles"].preferences
    pr.compute_device_type = "OPTIX"
    pr.refresh_devices()
    for d in pr.devices:
        d.use = d.type == "OPTIX"
    c = sc.cycles
    c.device = "GPU"
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = .01
    c.use_denoising = denoise
    c.denoiser = "OPENIMAGEDENOISE"
    c.max_bounces = bounces
    c.diffuse_bounces = bounces
    c.glossy_bounces = 4
    c.transmission_bounces = 8
    c.transparent_max_bounces = 12
    c.sample_clamp_indirect = 6
    c.caustics_reflective = c.caustics_refractive = False
    c.use_light_tree = True
    return sc


def _aim(ob, pos, target):
    ob.location = bl(pos)
    d = bl(target) - bl(pos)
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def area(pos, target, size, radiance, color=(1, 1, 1), spread=180, portal=False, camera=False):
    """Rectangular light given by its radiance, so that the size can change without a new exposure."""
    l = bpy.data.lights.new("area", "AREA")
    l.shape = "RECTANGLE"
    l.size, l.size_y = size
    l.color = color
    l.energy = radiance * np.pi * size[0] * size[1]
    l.spread = math.radians(spread)
    ob = bpy.data.objects.new("area", l)
    bpy.context.scene.collection.objects.link(ob)
    _aim(ob, pos, target)
    ob.visible_camera = ob.visible_glossy = camera
    if portal:
        l.cycles.is_portal = True
    return ob


def point(pos, watts, color=(1, 1, 1), radius=.02):
    l = bpy.data.lights.new("point", "POINT")
    l.energy, l.color, l.shadow_soft_size = watts, color, radius
    ob = bpy.data.objects.new("point", l)
    ob.location = bl(pos)
    bpy.context.scene.collection.objects.link(ob)
    ob.visible_camera = ob.visible_glossy = False
    return ob


def sun(direction, strength, color=(1, 1, 1), angle=5):
    """direction points from the room towards the sun (glTF frame)."""
    l = bpy.data.lights.new("sun", "SUN")
    l.energy, l.color, l.angle = strength, color, math.radians(angle)
    ob = bpy.data.objects.new("sun", l)
    bpy.context.scene.collection.objects.link(ob)
    _aim(ob, (0, 0, 0), -np.asarray(direction, float))
    return ob


def world_sky(zenith, horizon, ground):
    """Overcast sky: brighter overhead than at the horizon, dark ground below."""
    w = bpy.data.worlds.new("sky")
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    tc, sx, r, bg, out = N("ShaderNodeTexCoord"), N("ShaderNodeSeparateXYZ"), N("ShaderNodeValToRGB"), N("ShaderNodeBackground"), N("ShaderNodeOutputWorld")
    mr = N("ShaderNodeMapRange")
    mr.inputs[1].default_value, mr.inputs[2].default_value = -1, 1
    peak = max(max(zenith), max(horizon), max(ground), 1e-6)
    e = r.color_ramp.elements
    e[0].position, e[0].color = .46, (*np.array(ground) / peak, 1)
    e[1].position, e[1].color = 1, (*np.array(zenith) / peak, 1)
    h = e.new(.52)
    h.color = (*np.array(horizon) / peak, 1)
    bg.inputs[1].default_value = peak
    L(tc.outputs["Generated"], sx.inputs[0]); L(sx.outputs[2], mr.inputs[0]); L(mr.outputs[0], r.inputs[0])
    L(r.outputs[0], bg.inputs[0]); L(bg.outputs[0], out.inputs[0])
    bpy.context.scene.world = w
    w.cycles.sampling_method = "MANUAL"
    w.cycles.sample_map_resolution = 512
    return w


def world_black():
    return world_sky((0, 0, 0), (0, 0, 0), (0, 0, 0))


def window_portals(windows):
    """windows = [(centre, normal into the room, width, height)]. Guides sky light through the openings."""
    for c, n, w, h in windows:
        c, n = np.asarray(c, float), np.asarray(n, float)
        area(c, c + n, (w, h), 1, portal=True)


def rig_day(windows, sky=1.0, tint=(.86, .94, 1.0), sun_dir=None, sun_strength=0.0, sun_color=(1.0, .93, .82), sun_angle=9):
    """Soft grey daylight: overcast sky through the windows, with an optional hazy sun."""
    t = np.asarray(tint, float)
    world_sky(t * sky, t * sky * .62, np.array([.60, .58, .42]) * sky * .16)
    window_portals(windows)
    if sun_strength:
        sun(sun_dir, sun_strength, sun_color, sun_angle)


def rig_dusk(windows, sky=.05, tint=(.35, .52, 1.0)):
    """Last blue light outside, for the evening rig. Add the lamps of the room yourself."""
    t = np.asarray(tint, float)
    world_sky(t * sky, t * sky * .9 + np.array([.4, .25, .15]) * sky * .5, t * sky * .12)
    window_portals(windows)


def rig_glow(radiance=18.0, water=.16, color=(.92, .98, 1.0)):
    """Light of the aquarium alone: the contract's 1.0 x 0.3 m panel at y = 0.62 that shines down, and a dim water box
    that leaks scattered light to all sides. A stand proxy keeps the floor under the tank dark. Use the default
    brightness and GAIN 1 in every room, so that the lamp has the same strength everywhere; the wall behind the tank
    then peaks just below 8, the top of the encoding."""
    world_black()
    area((0, .62, 0), (0, 0, 0), (1.0, .3), radiance, color, spread=150)
    w, h, d = 1.0, .46, .36
    wc = np.asarray(color) * np.array([.62, .95, .90])
    for c, n, sz in (((0, h / 2, d / 2), (0, 0, 1), (w, h)), ((0, h / 2, -d / 2), (0, 0, -1), (w, h)), ((w / 2, h / 2, 0), (1, 0, 0), (d, h)), ((-w / 2, h / 2, 0), (-1, 0, 0), (d, h))):
        area(c, np.add(c, n), sz, radiance * water, tuple(wc))
    area((0, h + .005, 0), (0, 2, 0), (w, d), radiance * water * 1.4, tuple(wc))
    bpy.ops.mesh.primitive_cube_add(size=1, location=bl((0, -.37, 0)))
    ob = bpy.context.object
    ob.name = "stand proxy"
    ob.dimensions = (1.0, .34, .73)
    m = bpy.data.materials.new("proxy")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.03, .02, .015, 1)
    ob.data.materials.append(m)
    ob.visible_camera = False


def look(exposure=0.0, name="AgX - Medium High Contrast"):
    v = bpy.context.scene.view_settings
    v.view_transform = "AgX"
    try:
        v.look = name
    except TypeError:
        v.look = "AgX - Base Contrast"
    v.exposure = exposure


def render(path, pos, target, fov=45, res=(1280, 800), exposure=0.0, dof=None):
    """Beauty still. fov is the vertical field of view, as in three.js."""
    sc = bpy.context.scene
    cam = bpy.data.cameras.new("cam")
    ob = bpy.data.objects.new("cam", cam)
    sc.collection.objects.link(ob)
    _aim(ob, pos, target)
    cam.sensor_fit = "VERTICAL"
    cam.angle = math.radians(fov)
    cam.clip_start = .02
    if dof:
        cam.dof.use_dof, cam.dof.focus_distance, cam.dof.aperture_fstop = True, dof[0], dof[1]
    sc.camera = ob
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    look(exposure)
    sc.render.image_settings.file_format = "PNG" if str(path).endswith("png") else "WEBP"
    sc.render.image_settings.quality = 92
    sc.render.filepath = str(path)
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"[render] {path} {time.time() - t:.1f}s")


def panorama(path, pos=(0, .25, .4), res=(2048, 1024)):
    """Linear equirectangular capture as .npy (top row first). Matches three.js EquirectangularReflectionMapping:
    the image centre looks along +X, and u = 0.75 looks along +Z."""
    sc = bpy.context.scene
    cam = bpy.data.cameras.new("pano")
    cam.type = "PANO"
    cam.panorama_type = "EQUIRECTANGULAR"
    ob = bpy.data.objects.new("pano", cam)
    sc.collection.objects.link(ob)
    _aim(ob, pos, np.add(pos, (1, 0, 0)))
    sc.camera = ob
    sc.render.resolution_x, sc.render.resolution_y = res
    s = sc.render.image_settings
    s.file_format, s.color_depth = "OPEN_EXR", "32"
    exr = str(path) + ".exr"
    sc.render.filepath = exr
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(exr)
    im.colorspace_settings.name = "Non-Color"
    a = np.empty(res[0] * res[1] * im.channels, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(res[1], res[0], im.channels)[::-1, :, :3]
    np.save(path, a.astype(np.float32))
    os.remove(exr)


def bake(room, rig, lights, samples=512):
    """Bake diffuse irradiance (W/m2 scale, that is pi times the light seen on a white wall) into cache/<rig>.npy.
    lights() creates the rig after the scene was built."""
    im = bpy.data.images.new("lightmap", room.size, room.size, alpha=True, float_buffer=True, is_data=True)
    im.generated_color = (0, 0, 0, 0)
    ob = room.scene_bake(rig, im)
    lights()
    sc = setup_cycles(samples, denoise=False)
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.sample_clamp_indirect = 3
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    t = time.time()
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=0, use_clear=True, uv_layer="UV1", target="IMAGE_TEXTURES", save_mode="INTERNAL")
    a = np.empty(room.size * room.size * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(room.size, room.size, 4)[::-1]
    a[..., :3] *= np.pi
    np.save(room.cache / f"lm-{rig}.npy", a.astype(np.float16))
    print(f"[bake] {rig} {samples} spp {time.time() - t:.1f}s, median E {np.median(a[a[..., 3] > .5][:, :3]):.3f}, 99% {np.percentile(a[a[..., 3] > .5][:, :3], 99):.2f}")
    bpy.data.images.remove(im)


# ---------------------------------------------------------------------------------------------------------------
# 8  GLB export.  Denoising and encoding of the light data live in roompost.py (system Python, OIDN).
# ---------------------------------------------------------------------------------------------------------------
def export_glb(room, path=None):
    """One node and mesh per material, UV0 in metres (own: textured materials in texture space), UV1 lightmap,
    normals and UV1 quantised with KHR_mesh_quantization, textures embedded as WebP."""
    g = room.g
    path = Path(path or room.out / "room.glb")
    blob, views, acc, meshes, nodes, mats, texs, imgs = bytearray(), [], [], [], [], [], [], []
    ext = {"KHR_mesh_quantization"}
    req = {"KHR_mesh_quantization"}

    def view(b, target=None, stride=None):
        while len(blob) % 4:
            blob.append(0)
        v = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(b)}
        if target:
            v["target"] = target
        if stride:
            v["byteStride"] = stride
        blob.extend(b)
        views.append(v)
        return len(views) - 1

    def accessor(a, ctype, typ, norm=False, minmax=False, target=34962, stride=None):
        d = {"bufferView": view(a.tobytes(), target, stride), "componentType": ctype, "count": len(a), "type": typ}
        if norm:
            d["normalized"] = True
        if minmax:
            d["min"], d["max"] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(d)
        return len(acc) - 1
    seen = {}

    def texture(file):
        file = str(file)
        if file not in seen:
            ext.add("EXT_texture_webp")
            req.add("EXT_texture_webp")
            imgs.append({"bufferView": view(Path(file).read_bytes()), "mimeType": "image/webp", "name": Path(file).stem})
            texs.append({"sampler": 0, "extensions": {"EXT_texture_webp": {"source": len(imgs) - 1}}})
            seen[file] = len(texs) - 1
        return {"index": seen[file]}
    total = 0
    for i in np.unique(g.mat):
        m = room.mats[MATS[i]]
        s = g.mat == i
        f, p, n, uv, lm, col = g.f[s], g.v[np.maximum(g.f[s], 0)], g.nrm[s], g.uv[s].copy(), g.lm1[s], g.col[s]
        if m.name.startswith("own:") and m.tile:
            uv = uv / m.tile
        qd = f[:, 3] >= 0
        d02 = np.linalg.norm(p[:, 0] - p[:, 2], axis=1) <= np.linalg.norm(p[:, 1] - p[:, 3], axis=1)
        pick = np.concatenate([np.stack([np.nonzero(c)[0].repeat(3), np.tile(k, c.sum())], 1) for c, k in
                               ((~qd, [0, 1, 2]), (qd & d02, [0, 1, 2]), (qd & d02, [0, 2, 3]), (qd & ~d02, [0, 1, 3]), (qd & ~d02, [1, 2, 3])) if c.any()])
        a, b = pick[:, 0], pick[:, 1]
        P = p[a, b].astype(np.float32)
        t3 = P.reshape(-1, 3, 3)
        ok = np.repeat(np.linalg.norm(np.cross(t3[:, 1] - t3[:, 0], t3[:, 2] - t3[:, 0]), axis=1) > 1e-10, 3)
        a, b, P = a[ok], b[ok], P[ok]
        Nq = np.round(n[a, b] * 127).astype(np.int8)
        U = np.stack([uv[a, b][:, 0], 1 - uv[a, b][:, 1]], 1).astype(np.float32)
        Lq = np.round(np.clip(np.stack([lm[a, b][:, 0], 1 - lm[a, b][:, 1]], 1), 0, 1) * 65535).astype(np.uint16)
        C = np.round(np.clip(col[a, b] / 1.25 if m.vcol else col[a, b] * 0 + 1, 0, 1) * 65535).astype(np.uint16)
        key = np.concatenate([np.round(P * 5e4).astype(np.int64), Nq, np.round(U * 2e4).astype(np.int64), Lq, C], 1)
        _, first, inv = np.unique(np.ascontiguousarray(key).view(np.dtype((np.void, key.shape[1] * 8))).ravel(), return_index=True, return_inverse=True)
        idx = inv.reshape(-1).astype(np.uint32)
        nv = len(first)
        at = {"POSITION": accessor(P[first], 5126, "VEC3", minmax=True), "NORMAL": accessor(np.concatenate([Nq[first], np.zeros((nv, 1), np.int8)], 1), 5120, "VEC3", True, stride=4),
              "TEXCOORD_0": accessor(U[first], 5126, "VEC2"), "TEXCOORD_1": accessor(Lq[first], 5123, "VEC2", True)}
        if m.vcol:
            at["COLOR_0"] = accessor(np.concatenate([C[first], np.full((nv, 1), 65535, np.uint16)], 1), 5123, "VEC4", True)
        ia = accessor(idx if nv > 65535 else idx.astype(np.uint16), 5125 if nv > 65535 else 5123, "SCALAR", target=34963)
        k = 1.25 if m.vcol else 1.0                                     # tints above 1 are folded into the texture gain
        base = [1, 1, 1, m.alpha] if m.albedo else [*np.round(m.rgb, 5).tolist(), m.alpha]
        mj = {"name": m.name, "pbrMetallicRoughness": {"baseColorFactor": base, "roughnessFactor": 1.0 if m.orm else m.rough, "metallicFactor": 1.0 if m.orm else m.metal}}
        ex = {}
        if m.name.startswith("own:"):
            if m.albedo:
                mj["pbrMetallicRoughness"]["baseColorTexture"] = texture(m.albedo)
            if m.orm:
                mj["pbrMetallicRoughness"]["metallicRoughnessTexture"] = texture(m.orm)
                mj["occlusionTexture"] = texture(m.orm)
            if m.normal:
                mj["normalTexture"] = {**texture(m.normal), "scale": m.nscale}
            if m.coat:
                ex["KHR_materials_clearcoat"] = {"clearcoatFactor": m.coat, "clearcoatRoughnessFactor": m.coat_rough}
            if m.sheen is not None:
                ex["KHR_materials_sheen"] = {"sheenColorFactor": list(m.sheen), "sheenRoughnessFactor": .35}
            if m.alpha < 1:
                mj["alphaMode"] = "BLEND"
        else:                                                           # shared material: only a plain stand-in
            mj["pbrMetallicRoughness"].update(baseColorFactor=[*np.round(m.rgb, 5).tolist(), 1], roughnessFactor=.6, metallicFactor=m.metal)
        if m.double:
            mj["doubleSided"] = True
        if ex:
            mj["extensions"] = ex
            ext.update(ex)
        mats.append(mj)
        meshes.append({"name": m.name.replace(":", "_"), "primitives": [{"attributes": at, "indices": ia, "material": len(mats) - 1}]})
        nodes.append({"name": m.name.replace(":", "_"), "mesh": len(meshes) - 1})
        total += len(idx) // 3
    js = {"asset": {"version": "2.0", "generator": "roomlib"}, "scene": 0, "scenes": [{"name": room.id, "nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
          "materials": mats, "accessors": acc, "bufferViews": views, "extensionsUsed": sorted(ext), "extensionsRequired": sorted(req)}
    if texs:
        js.update(textures=texs, images=imgs, samplers=[{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}])
    while len(blob) % 4:
        blob.append(0)
    js["buffers"] = [{"byteLength": len(blob)}]
    j = json.dumps(js, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(blob)) + struct.pack("<I4s", len(j), b"JSON") + j + struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))
    print(f"[glb] {path} {path.stat().st_size / 1e6:.1f} MB, {total:,} triangles")
    return path


def check_glb(path, clear_box=((-1.2, 1.2), (-.745, 1.1), (-.45, 2.6))):
    """Re-import a room.glb with Blender's own importer and report names, bounds, UV ranges and contract breaches."""
    Room.clear()
    bpy.ops.import_scene.gltf(filepath=str(path))
    total, lo, hi, bad = 0, np.full(3, 1e9), np.full(3, -1e9), {}
    for ob in [o for o in bpy.data.objects if o.type == "MESH"]:
        me = ob.data
        me.calc_loop_triangles()
        n = len(me.vertices)
        co = np.empty(n * 3, np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3) @ np.array(ob.matrix_world)[:3, :3].T + np.array(ob.matrix_world)[:3, 3]
        p = co @ TO_BL                                                  # back to the glTF frame
        lo, hi = np.minimum(lo, p.min(0)), np.maximum(hi, p.max(0))
        tris = len(me.loop_triangles)
        total += tris
        inside = np.all([(p[:, k] > clear_box[k][0]) & (p[:, k] < clear_box[k][1]) for k in range(3)], axis=0).sum()
        if inside:
            bad[ob.name] = int(inside)
        uvs = []
        for l in me.uv_layers:
            u = np.empty(len(me.loops) * 2, np.float32)
            l.data.foreach_get("uv", u)
            u = u.reshape(-1, 2)
            uvs.append(f"{l.name} [{u.min(0).round(2)}..{u.max(0).round(2)}]")
        mt = me.materials[0]
        tex = [f"{x.image.name} {x.image.size[0]}x{x.image.size[1]}" for x in mt.node_tree.nodes if x.type == "TEX_IMAGE" and x.image]
        print(f"  {mt.name:26s} tris {tris:7,} verts {n:7,} {'; '.join(uvs)} {'COLOR' if me.color_attributes else ''} {tex}")
    print(f"[check] total {total:,} triangles, bounds x {lo[0]:.2f}..{hi[0]:.2f}  y {lo[1]:.2f}..{hi[1]:.2f}  z {lo[2]:.2f}..{hi[2]:.2f}")
    print("[check] vertices inside the clear box:", bad or "none")
    return total


def post(room, *args):
    """Run roompost.py with the system Python (needs numpy, scipy, Pillow)."""
    subprocess.run([SYSTEM_PYTHON, str(HERE / "roompost.py"), room.id, *map(str, args)], check=True)


def import_glb(path, pos, ry=0.0, scale=1.0, keep=None):
    """Place a finished asset in the current scene (glTF frame). keep = mesh name prefix, for models with variants."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    new = [o for o in bpy.data.objects if o not in before]
    root = bpy.data.objects.new("place", None)
    bpy.context.scene.collection.objects.link(root)
    for o in new:
        if o.type == "MESH" and keep and not (o.name.split(".")[0] == keep or o.data.name.split(".")[0] == keep):
            bpy.data.objects.remove(o)
        elif o.parent is None:
            o.parent = root
    root.location, root.rotation_euler, root.scale = bl(pos), (0, 0, math.radians(ry)), (scale,) * 3


def placeholder_tank(own, wood, panel, gain=1.0, lamp=7.0, layout=()):
    """Dressed aquarium for thumbnails only: panelled stand, glass box, water, sand bank, lamp and the assets in layout =
    [(glb path, (x, y, z), ry, scale, mesh name)], skipping files that do not exist."""
    W, H, D, sh = 1.0, .46, .40, -FLOOR
    look_ = {**own, "own:tank-glass": dict(glass=True), "own:sand": dict(albedo=MATERIALS / "natural-sand/albedo.webp", normal=MATERIALS / "natural-sand/normal.webp", tile=.25, rough=.9),
             "own:lamp": dict(color="#1a1a1b", rough=.35, metal=1), "own:back": dict(color="#12302f", rough=.6),
             "own:edge": dict(color="#8fb8ac", rough=.15), "own:silicone": dict(color="#0a0d0d", rough=.4)}
    sw, sd = W + .06, D + .06
    parts = [panelling(sw, sh - .12, 2, 1, wood, .075, .075, density=1, panel=panel).at(-sw / 2, FLOOR + .09, sd / 2),
             sweep([(-sw / 2, FLOOR, -sd / 2), (-sw / 2, FLOOR, sd / 2), (sw / 2, FLOOR, sd / 2), (sw / 2, FLOOR, -sd / 2)], _clean([(0, 0), (.014, 0), (.014, .075)] + ogee((.014, .078), (0, .098), 6, True)), wood),
             rbox((sw + .05, .035, sd + .05), (0, -.0185, 0), wood, .009, "x", "")]
    for sx in (-1, 1):
        parts.append(panelling(sd, sh - .12, 1, 1, wood, .07, .075, panel=panel).tf(T(sx * sw / 2, FLOOR + .09, sd / 2 if sx > 0 else -sd / 2), RY(90 * sx)))
    e = .004
    for y, w, d, m in ((0, W, D, "own:tank-glass"), (0, W - .016, D - .016, "own:tank-glass")):
        hh = H if w == W else H - .035
        for a, b in (((-w / 2, d / 2), (w / 2, d / 2)), ((w / 2, d / 2), (w / 2, -d / 2)), ((w / 2, -d / 2), (-w / 2, -d / 2)), ((-w / 2, -d / 2), (-w / 2, d / 2))):
            parts.append(quad((a[0], e, a[1]), (b[0], e, b[1]), (b[0], hh, b[1]), (a[0], hh, a[1]), m))
    n = 40
    xx, zz = np.meshgrid(np.linspace(-W / 2 + .01, W / 2 - .01, n), np.linspace(D / 2 - .01, -D / 2 + .01, n), indexing="ij")
    bank = .035 + .075 * smoothstep(D / 2, -D / 2, zz) * (1 - .45 * np.exp(-((xx - .08) / .16) ** 2)) + .006 * noise3(np.stack([xx * 9, 0 * xx, zz * 9], -1), 3)
    parts.append(grid(np.stack([xx, bank, zz], -1), "own:sand", smooth=80))
    for a, b, k in (((-1, 1), (1, 1), 0), ((1, 1), (1, -1), 1), ((-1, -1), (-1, 1), 2)):   # sand seen through the glass
        i = {0: (slice(None), 0), 1: (-1, slice(None)), 2: (0, slice(None, None, -1))}[k]
        top = np.stack([xx[i], bank[i], zz[i]], 1)
        parts.append(grid(np.stack([top * [1, 0, 1] + [0, .006, 0], top], 1), "own:sand"))
    parts.append(quad((-W / 2 + .01, .01, -D / 2 + .009), (W / 2 - .01, .01, -D / 2 + .009), (W / 2 - .01, H - .03, -D / 2 + .009), (-W / 2 + .01, H - .03, -D / 2 + .009), "own:back"))
    ring = lambda w, d, y, r_, m: tube([(-w / 2, y, d / 2), (w / 2, y, d / 2), (w / 2, y, -d / 2), (-w / 2, y, -d / 2)], r_, m, 6, closed=True)
    parts += [ring(W - .004, D - .004, H, .0032, "own:edge"), ring(W - .018, D - .018, .425, .0016, "own:edge")]      # polished rim, meniscus
    parts += [tube([(sx * (W / 2 - .006), .006, sz * (D / 2 - .006)), (sx * (W / 2 - .006), H, sz * (D / 2 - .006))], .003, "own:silicone", 6) for sx in (-1, 1) for sz in (-1, 1)]
    ripple = .425 + .0012 * noise3(np.stack([xx * 22, 0 * xx, zz * 22], -1), 9)
    parts.append(grid(np.stack([xx, ripple, zz], -1), "own:tank-glass", smooth=80))
    parts.append(rbox((1.0, .016, .10), (0, .628, 0), "own:lamp", .004, "x", ""))
    parts += [tube([(sx * .49, .63, 0), (sx * .49, .63, -D / 2 - .012), (sx * .49, .30, -D / 2 - .012)], .005, "own:lamp", 10) for sx in (-1, 1)]
    g = merge(parts)
    corner_normals(g)
    for i in np.unique(g.mat):
        m = Material(MATS[i], **look_.get(MATS[i], {}))
        ob, _ = to_object(g, "tank " + m.name, g.mat == i)
        ob.data.materials.append(cycles_material(m, ""))
    a = area((0, .618, 0), (0, 0, 0), (.96, .07), lamp / gain, (.93, .98, 1.0), spread=140)
    a.visible_glossy = True
    for f, pos, ry, sc, keep in layout:
        f = ROOT / "public/assets" / f
        if f.exists():
            y = float(np.interp(pos[2], [-D / 2, D / 2], [.10, .045])) if pos[1] is None else pos[1]
            import_glb(f, (pos[0], y, pos[2]), ry, sc, keep)


def probe(room, rig, mat, lo, hi):
    """Median irradiance (after gain) on the faces of one material inside a box, read from the raw bake."""
    a = np.load(room.cache / f"lm-{rig}.npy", mmap_mode="r")
    c = room.g.v[np.maximum(room.g.f, 0)].mean(1)
    f = np.nonzero((room.g.mat == mat_id(mat)) & np.all((c > lo) & (c < hi), 1))[0]
    out = []
    for q in room.g.lm1[f] * room.size:
        x0, x1, y0, y1 = int(q[:, 0].min()), int(q[:, 0].max()), int(q[:, 1].min()), int(q[:, 1].max())
        b = np.asarray(a[room.size - 1 - y1:room.size - y0, x0:x1 + 1], np.float32).reshape(-1, 4)
        out.append(b[b[:, 3] > .5][:, :3])
    v = np.concatenate(out) * room.gain.get(rig, 1)
    print(f"[probe] {rig} {mat}: E median {np.median(v, 0).round(3)}, 5% {np.percentile(v, 5):.3f}, 95% {np.percentile(v, 95):.3f}")


def argv():
    """Arguments after -- as a dict: --key value, or --flag."""
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    d, i = {}, 0
    while i < len(a):
        k = a[i].lstrip("-")
        if i + 1 < len(a) and not a[i + 1].startswith("--"):
            d[k] = a[i + 1]
            i += 1
        else:
            d[k] = True
        i += 1
    return d
