"""Shared toolkit for the critter builders (runs inside Blender 5.2, numpy based).

Every animal is a list of Parts. A Part holds a light `low` mesh (ships in the GLB, carries UVs and COLOR_0) and a
high version: a parametric function (shells, limbs) or a dense sculpt, both painted and displaced per texel. finish() culls,
packs the UVs, bakes in numpy and writes the GLB.
Work frame: Blender Z up, snout +X, left side +Y. The exporter turns that into glTF Y up.
"""
import bpy, bmesh, math, os, sys, subprocess, time
import numpy as np

try:
    import scipy  # noqa
except ImportError:  # borrow scipy, Pillow and scikit-image from the system Python 3.13 (same ABI)
    out = subprocess.run(["python", "-c", "import scipy,os;print(os.path.dirname(os.path.dirname(scipy.__file__)))"], capture_output=True, text=True)
    sys.path.append(out.stdout.strip())
from scipy import ndimage
from scipy.spatial import cKDTree
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
PLATES = os.path.join(ROOT, "assets-src", "plates")
OUT = os.path.join(ROOT, "public", "assets", "critters")
WORK = os.path.join(ROOT, "assets-src", "renders", "critters")
Image.MAX_IMAGE_PIXELS = None

_T = [time.time()]
def tick(msg):
    n = time.time(); print(f"  [{n - _T[0]:6.1f}s] {msg}", flush=True); _T[0] = n

BODY, EYE, LEG, GILL, TAIL, ANTENNA, CLAW, FOOT = [i / 10 for i in range(8)]


# ---------------------------------------------------------------- numeric helpers
def lerp(a, b, t): return a + (b - a) * t
def clamp(x, a=0.0, b=1.0): return np.minimum(np.maximum(x, a), b)
def smooth(a, b, x):
    t = clamp((np.asarray(x, dtype=np.float64) - a) / (b - a))
    return t * t * (3 - 2 * t)
def bump(x, c, w): return np.exp(-((np.asarray(x) - c) / w) ** 2)
def norm(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def srgb2lin(c): c = np.asarray(c, dtype=np.float64); return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def lin2srgb(c): c = clamp(np.asarray(c)); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
def hexc(h): h = h.lstrip("#"); return srgb2lin(np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]))
def mix(a, b, t):
    t = np.asarray(t); t = t[..., None] if t.ndim else t
    return a * (1 - t) + b * t


class Curve1:
    """Smooth 1D curve through (x, y) keys (monotone cubic, no overshoot)."""
    def __init__(self, *keys):
        from scipy.interpolate import PchipInterpolator
        k = np.array(sorted(keys), dtype=float); self.f = PchipInterpolator(k[:, 0], k[:, 1], axis=0); self.lo, self.hi = k[0, 0], k[-1, 0]
    def __call__(self, x): return self.f(np.clip(x, self.lo, self.hi))


class Spline:
    """Catmull-Rom style curve through points, parameterised 0..1 by arc length."""
    def __init__(self, pts, samples=600, tight=False):
        from scipy.interpolate import CubicSpline, PchipInterpolator
        p = np.array(pts, dtype=float); d = np.r_[0, np.cumsum(np.maximum(np.linalg.norm(np.diff(p, axis=0), axis=1), 1e-9) ** (1.0 if tight else 0.5))]
        if len(p) == 2: q = lerp(p[0], p[1], np.linspace(0, 1, samples)[:, None])
        else: q = (PchipInterpolator if tight else CubicSpline)(d / d[-1], p, axis=0)(np.linspace(0, 1, samples))
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; self.length = s[-1]
        self.s, self.p = s / s[-1], q
    def __call__(self, u):
        u = np.asarray(u, dtype=float)
        return np.stack([np.interp(u, self.s, self.p[:, i]) for i in range(self.p.shape[1])], -1)


class Polyline(Spline):
    """Polyline with slightly rounded corners; knots() gives the arc parameter of each joint."""
    def __init__(self, pts, rnd=0.12, samples=900):
        p = np.array(pts, dtype=float); seg = np.linalg.norm(np.diff(p, axis=0), axis=1); s = np.r_[0, np.cumsum(seg)]
        self.k = s / s[-1]; x = np.linspace(0, 1, samples); q = np.stack([np.interp(x, self.k, p[:, i]) for i in range(p.shape[1])], -1)
        w = max(1, int(samples * rnd * seg.min() / s[-1]))
        if w > 1:
            pad = np.concatenate([q[0] - (q[1] - q[0]) * np.arange(w, 0, -1)[:, None], q, q[-1] + (q[-1] - q[-2]) * np.arange(1, w + 1)[:, None]])
            ker = np.ones(2 * w + 1) / (2 * w + 1); q = np.stack([np.convolve(pad[:, i], ker, "valid") for i in range(q.shape[1])], -1)
        self.length = s[-1]; self.s, self.p = x, q


# ---------------------------------------------------------------- noise and images
def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + iz.astype(np.int64) * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFF).astype(np.float32) / 0xFFFFFF

def vnoise(P, freq=1.0, seed=0):
    p = (np.asarray(P, dtype=np.float64) * freq); i = np.floor(p).astype(np.int64); f = (p - i).astype(np.float32); f = f * f * f * (f * (f * 6 - 15) + 10)
    x, y, z = i[..., 0], i[..., 1], i[..., 2]; r = 0
    for dx in (0, 1):
        wx = f[..., 0] if dx else 1 - f[..., 0]
        for dy in (0, 1):
            wy = f[..., 1] if dy else 1 - f[..., 1]
            for dz in (0, 1):
                r = r + _hash(x + dx, y + dy, z + dz, seed) * wx * wy * (f[..., 2] if dz else 1 - f[..., 2])
    return r * 2 - 1

def fbm(P, freq=1.0, octaves=4, seed=0, gain=0.5):
    r, a, t = 0, 1.0, 0
    for o in range(octaves): r = r + a * vnoise(P, freq * 2.03 ** o, seed + o * 17); t += a; a *= gain
    return r / t

def spots(P, spacing, seed=0, jitter=0.0):
    """Distance to blue-noise like feature points that lie on the surface, plus a random value per nearest point."""
    rng = np.random.default_rng(seed); n = len(P); pick = P[rng.permutation(n)[:min(n, 400000)]]
    key = np.floor(pick / spacing).astype(np.int64); _, idx = np.unique(key, axis=0, return_index=True); c = pick[idx]
    t = cKDTree(c); near = t.query_ball_point(c, spacing * 0.62, workers=-1); keep = np.ones(len(c), bool)
    for i, l in enumerate(near):
        if keep[i]:
            for j in l:
                if j > i: keep[j] = False
    c = c[keep]; d, i = cKDTree(c).query(P, k=2, workers=-1); rnd = rng.random(len(c))
    return d[:, 0], d[:, 1], rnd[i[:, 0]]

_img = {}
def plate(path, blur=0):
    """Plate as linear RGB, row 0 at the top."""
    key = (path, blur)
    if key not in _img:
        a = srgb2lin(np.asarray(Image.open(os.path.join(PLATES, path)).convert("RGB"), dtype=np.float32) / 255).astype(np.float32)
        _img[key] = ndimage.gaussian_filter(a, (blur, blur, 0)) if blur else a
    return _img[key]

def sample(img, x, y, wrap=False):
    """Bilinear sample in pixels. wrap uses mirrored repeat so that any plate tiles without seams."""
    h, w = img.shape[:2]
    if wrap:
        x = np.abs((x / w) % 2 - 1) * (w - 1); y = np.abs((y / h) % 2 - 1) * (h - 1)
    x = np.clip(x, 0, w - 1.001); y = np.clip(y, 0, h - 1.001); i, j = x.astype(int), y.astype(int); fx, fy = (x - i)[..., None], (y - j)[..., None]
    return (img[j, i] * (1 - fx) + img[j, i + 1] * fx) * (1 - fy) + (img[j + 1, i] * (1 - fx) + img[j + 1, i + 1] * fx) * fy

def triplanar(img, P, N, size, sharp=4):
    """size = metres covered by one tile."""
    w = np.abs(N) ** sharp; w = w / w.sum(-1, keepdims=True); k = img.shape[1] / size
    return (sample(img, P[..., 1] * k, -P[..., 2] * k, True) * w[..., :1] + sample(img, P[..., 0] * k + 311, -P[..., 2] * k + 97, True) * w[..., 1:2]
            + sample(img, P[..., 0] * k + 77, P[..., 1] * k + 503, True) * w[..., 2:3])

def lum(c): return c @ np.array([0.2126, 0.7152, 0.0722])


# ---------------------------------------------------------------- meshes
def grid(U, V, closed=False):
    """Quads for a len(U) x len(V) lattice. closed joins the last V column to the first."""
    nu, nv = len(U), len(V) if not closed else len(V) - 1
    i = np.arange(len(U) - 1)[:, None]; j = np.arange(len(V) - 1)[None, :]; J = (j + 1) % nv if closed else j + 1
    q = np.stack([i * nv + j + 0 * J, (i + 1) * nv + j, (i + 1) * nv + J, i * nv + J + 0 * j], -1).reshape(-1, 4)
    return q

def vnormals(V, Q, T=None):
    n = np.zeros_like(V)
    fs = [Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]] if len(Q) else []
    if T is not None and len(T): fs.append(T)
    for f in fs:
        c = np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]])
        for k in range(3):
            for a in range(3): n[:, a] += np.bincount(f[:, k], c[:, a], len(V))
    return norm(n)

def make_mesh(name, V, Q, T=None, uv=None, N=None, attrs=None):
    """Fast mesh creation. uv is per loop (quads first, then tris)."""
    T = np.zeros((0, 3), int) if T is None else T
    me = bpy.data.meshes.new(name); me.vertices.add(len(V)); me.vertices.foreach_set("co", np.asarray(V, np.float32).ravel())
    loops = np.concatenate([np.asarray(Q).ravel(), np.asarray(T).ravel()]).astype(np.int32); me.loops.add(len(loops)); me.loops.foreach_set("vertex_index", loops)
    nq, nt = len(Q), len(T); me.polygons.add(nq + nt)
    me.polygons.foreach_set("loop_start", np.concatenate([np.arange(nq) * 4, nq * 4 + np.arange(nt) * 3]).astype(np.int32))
    if uv is not None: me.uv_layers.new(name="UVMap").data.foreach_set("uv", np.asarray(uv, np.float32).ravel())
    for k, a in (attrs or {}).items():
        me.color_attributes.new(k, "FLOAT_COLOR", "POINT").data.foreach_set("color", np.asarray(a, np.float32).ravel())
    me.update(calc_edges=True); me.polygons.foreach_set("use_smooth", np.ones(nq + nt, bool))
    if N is not None: me.normals_split_custom_set_from_vertices(np.asarray(N, np.float32))
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


class Part:
    """low: V, F (tris), uv (per loop, metres), N, C (COLOR_0). Detail: paint(ctx) on either fn + param or a dense surface sV, sN.
    extr: weight of the normal (metres) when texels look up the dense surface. R, t: placement of a part that is sculpted in its own frame."""
    def __init__(s, name, mesh="body"): s.name, s.mesh, s.extr, s.uvscale, s.copies, s.fn, s.param, s.R, s.t = name, mesh, 0.02, 1.0, [], None, None, np.eye(3), np.zeros(3)

def weld(V, F, uv, *per_vertex, eps=1e-6):
    key = np.round(V / eps).astype(np.int64); _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    F = inv[F]; ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
    return (V[idx], F[ok], uv[ok], *[a[idx] for a in per_vertex])

def surface(name, fn, lowU, lowV, paint, anim, mesh="body", closed=False, uvscale=1.0, sew=False, flip=False, uvfn=None):
    """Parametric surface. fn(u, v) -> xyz. paint(ctx) returns dict(col, rough, disp, alpha, cav). anim(u, v, P) -> COLOR_0 RGBA."""
    p = Part(name, mesh); p.uvscale = uvscale
    lowU, lowV = np.asarray(lowU, float), np.asarray(lowV, float)
    # low
    U, V = np.meshgrid(lowU, lowV, indexing="ij"); L = fn(U, V); q = grid(lowU, np.r_[lowV] , False)
    # UV rectangle in metres: arc length along u, mean girth along v
    du = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=-1).mean(1))]; dv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=1), axis=-1).max(0))]
    if uvfn: uvv = uvfn(U, V, L)
    else: uvv = np.stack(np.meshgrid(du, dv, indexing="ij"), -1)
    uvv = uvv.reshape(-1, 2) * uvscale; P = L.reshape(-1, 3); t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    if closed: flip = np.einsum("ij,ij->i", P[t[:, 0]] - P.mean(0), np.cross(P[t[:, 1]] - P.mean(0), P[t[:, 2]] - P.mean(0))).sum() < 0
    if flip: t = t[:, ::-1]
    col = np.stack([np.broadcast_to(np.asarray(c, float), U.shape) for c in anim(U, V, L)], -1).reshape(-1, 4)
    prm = np.stack([U.ravel(), V.ravel()], -1); p.V, p.F, uvp, p.C = weld(P, t, np.concatenate([uvv[t], prm[t]], -1), col); p.uv, p.param = uvp[..., :2], uvp[..., 2:]
    p.N = vnormals(p.V, np.zeros((0, 4), int), p.F)
    if sew: m = np.abs(p.V[:, 1]) < 1e-6; p.V[m, 1] = 0; p.N[m, 1] = 0; p.N = norm(p.N)
    p.fn, p.paint = fn, paint; return p

def mirrored(p, phase=None, part=None, xf=None):
    """Second copy (default: reflected left to right) that shares the UV islands of p."""
    m = Part(p.name + ".m", p.mesh); m.src = p; m.V = p.V.copy(); m.N = p.N.copy(); m.C = p.C.copy(); m.F = p.F.copy()
    if xf is None: m.V[:, 1] *= -1; m.N[:, 1] *= -1; m.flip = True
    else: m.V, m.N, m.flip = xf(m.V, m.N)
    if phase is not None: m.C[:, 3] = phase
    if part is not None: m.C[:, 2] = part
    p.copies.append(m); return m


# ---------------------------------------------------------------- tubes and limbs
class Sweep:
    """Tube around a curve with parallel-transport frames. ra: half width along the side axis, rb: along the up axis."""
    def __init__(s, curve, ra, rb=None, up=(0, 0, 1), exp=2.0, twist=None, off=None):
        s.c, s.ra, s.rb, s.exp, s.twist, s.off = curve, ra, rb or ra, exp, twist, off
        n = 800; s.uu = np.linspace(0, 1, n); p = curve(s.uu); t = norm(np.gradient(p, axis=0)); A, B = np.zeros_like(p), np.zeros_like(p); b = np.array(up, float)
        for i in range(n):
            b = b - t[i] * (b @ t[i]); b = b / max(np.linalg.norm(b), 1e-9); B[i] = b; A[i] = np.cross(b, t[i])
        s.A, s.B, s.T = A, B, t
    def frame(s, u):
        f = lambda M: norm(np.stack([np.interp(u, s.uu, M[:, i]) for i in range(3)], -1)); return f(s.A), f(s.B), f(s.T)
    def __call__(s, u, v):
        A, B, _ = s.frame(u); a = 2 * np.pi * v + (s.twist(u) if s.twist else 0); c, d = np.cos(a), np.sin(a)
        if s.exp != 2: c, d = np.sign(c) * np.abs(c) ** (2 / s.exp), np.sign(d) * np.abs(d) ** (2 / s.exp)
        P = s.c(u) + A * (s.ra(u) * c)[..., None] + B * (s.rb(u) * d)[..., None]
        return P if s.off is None else P + s.off(u, v, A, B)

def tube(name, sweep, lowU, sides, paint, anim, **kw):
    """v runs around; the start angle sits underneath so that the UV seam hides."""
    v = np.linspace(-0.25, 0.75, sides + 1)
    return surface(name, sweep, lowU, v, paint, anim, closed=True, **kw)


def jointed(name, pts, radii, paint, part, phase, mesh="body", sides=7, flat=1.0, up=(0.2, 0, 1), rnd=0.10, crease=0.86, swell=1.0, uvscale=1.0, copy=True):
    """Arthropod limb: one (r0, r1) pair per podomere, pinched at the joints. paint(ctx) sees ctx["joint"] = 1 at an articulation."""
    cv = Polyline(pts, rnd); kn = cv.k; rk, low = [], [0.0]
    for i in range(len(kn) - 1):
        a, b = kn[i], kn[i + 1]; w = b - a; r0, r1 = radii[i]; tip = i == len(kn) - 2
        rk += [(a + 0.015 * w + 1e-5, r0 * crease), (a + 0.10 * w, r0), (a + 0.55 * w, lerp(r0, r1, 0.5) * (1 + 0.10 * swell)), (b - 0.10 * w, r1), (b - 0.015 * w, r1 * (1 if tip else 0.95))] + ([(b, r1 * 0.42)] if tip and r1 > 0.003 else []); low += [a + 0.03 * w, a + 0.12 * w, (a + b) / 2, b - 0.12 * w] + ([b - 0.01 * w] if not tip else [b - 0.03 * w] if r1 > 0.003 else [])
    rc = Curve1(*rk); sw = Sweep(cv, rc, lambda u: rc(u) * flat, up=up); jo = lambda u: clamp(sum(bump(u, q, 0.05 * min(np.diff(kn))) for q in kn[1:-1]))
    def pp(c): j = jo(c["u"]); r = paint(dict(c, joint=j, kn=kn)); r["cav"] = np.asarray(r.get("cav", 1.0)) * (1 - 0.35 * j); return r
    p = tube(name, sw, np.unique(np.r_[low, 1.0]), sides, pp, lambda u, v, P: (clamp(0.5 - P[..., 0]), u, 0 * u + part, 0 * u + phase), mesh=mesh, uvscale=uvscale)
    if copy: mirrored(p, phase=(phase + 0.5) % 1)
    return p

def fringe(name, curve, width, direction, hairs, colour, part, phase, nu=6, alpha=0.9, curl=0.25, taper=((0, 1), (1, 1)), uvscale=1.6, copy=True, lean=0.5, seed=0):
    """Ribbon of setae: a strip along `curve` whose texture is a comb of tapering hairs."""
    d = np.array(direction, float); tp = Curve1(*taper); jit = np.random.default_rng(seed).random((3, hairs * 2 + 8))
    def fn(u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); t = norm(curve(np.minimum(u + 0.01, 1)) - curve(np.maximum(u - 0.01, 0))); n = norm(d - t * (t @ d)[..., None]); w = np.cross(t, n); q = (v * width * tp(u))[..., None]
        return curve(u) + n * q + t * q * lean + w * q * v[..., None] * curl
    def paint(c):
        x = c["u"] * hairs; v = clamp(c["v"]); a = 0
        for k in (0, 1):
            i = (np.floor(x + k * 0.5).astype(int) + k * hairs) % jit.shape[1]; f = (x + k * 0.5) % 1 - 0.5 + (jit[0][i] - 0.5) * 0.4 + 0.25 * v * v * (jit[1][i] - 0.5); ln = 0.6 + 0.4 * jit[2][i]
            a = np.maximum(a, smooth(1.0, 0.45, np.abs(f) / np.maximum(0.30 * (1 - v / ln), 0.02)) * (v < ln))
        return dict(col=(colour(c) if callable(colour) else np.broadcast_to(np.asarray(colour, float), (len(x), 3))) * (0.85 + 0.3 * v[:, None]), alpha=alpha * a, rough=0.5)
    p = surface(name, fn, np.linspace(0, 1, nu), [0, 0.5, 1], paint, lambda u, v, P: (clamp(0.5 - P[..., 0]), clamp(0.6 + 0.4 * v), 0 * u + part, 0 * u + phase), mesh="fins", uvscale=uvscale)
    if copy: mirrored(p, phase=(phase + 0.5) % 1)
    return p


# ---------------------------------------------------------------- signed distance modelling
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * 0.25
def smax(a, b, k): return -smin(-a, -b, k)
def ellipsoid(P, c, r, R=None):
    q = P - np.asarray(c, P.dtype)
    if R is not None: q = q @ np.asarray(R, P.dtype)
    r = np.asarray(r, P.dtype); k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1); return k0 * (k0 - 1) / np.maximum(k1, 1e-9)
def cone(P, a, b, ra, rb):
    a, b = np.asarray(a, P.dtype), np.asarray(b, P.dtype); ab = b - a; t = clamp(((P - a) @ ab) / max(ab @ ab, 1e-12)).astype(P.dtype)
    return np.linalg.norm(P - (a + t[..., None] * ab), axis=-1) - (ra + (rb - ra) * t)
def chain(P, pts, radii, k=0.0):
    d = None
    for i in range(len(pts) - 1):
        e = cone(P, pts[i], pts[i + 1], radii[i], radii[i + 1]); d = e if d is None else (smin(d, e, k) if k else np.minimum(d, e))
    return d
def rot(axis, deg):
    from mathutils import Matrix
    return np.array(Matrix.Rotation(math.radians(deg), 3, axis))

def isosurface(sdf, lo, hi, voxel):
    """Polygonise sdf(P) in slabs. Returns quads and tris from OpenVDB dual marching."""
    import openvdb
    lo, hi = np.array(lo, float), np.array(hi, float); n = np.ceil((hi - lo) / voxel).astype(int) + 1
    ax = [np.arange(k, dtype=np.float32) * voxel + l for k, l in zip(n, lo)]; D = np.empty(n, np.float32); step = max(1, int(4e6 // (n[1] * n[2])))
    for i in range(0, n[0], step):
        X, Y, Z = np.meshgrid(ax[0][i:i + step], ax[1], ax[2], indexing="ij"); D[i:i + step] = sdf(np.stack([X, Y, Z], -1).astype(np.float32))
    g = openvdb.FloatGrid(1.0); g.copyFromArray(D.astype(np.float32)); V, T, Q = g.convertToPolygons(isovalue=0.0, adaptivity=0.0)
    V, Q, T = V.astype(float) * voxel + lo, Q.astype(int), T.astype(int); c = V.mean(0); a, b, d = V[Q[:, 0]] - c, V[Q[:, 1]] - c, V[Q[:, 2]] - c
    return (V, Q[:, ::-1], T[:, ::-1]) if np.einsum("ij,ij->i", a, np.cross(b, d)).sum() < 0 else (V, Q, T)

def sculpt(name, sdf, lo, hi, voxel, tris, paint, anim, mesh="body", levels=2, relax=6, group=None, uvscale=1.0, extr=0.02, smart=False):
    """Organic part: SDF -> quad mesh -> smooth subdivided surface for the bake; decimated, unwrapped low.
    group(P, N) -> integer per vertex: UV seams run where it changes."""
    p = Part(name, mesh); p.extr, p.uvscale = extr, uvscale
    V, Q, T = isosurface(sdf, lo, hi, voxel); ob = make_mesh(name + "_base", V, Q, T); bpy.context.view_layer.objects.active = ob
    s = ob.modifiers.new("s", "SMOOTH"); s.factor, s.iterations = 0.5, relax
    dg = bpy.context.evaluated_depsgraph_get(); base = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); ob.modifiers.clear(); ob.data = base
    # low
    lo_ob = ob.copy(); lo_ob.data = base.copy(); bpy.context.scene.collection.objects.link(lo_ob); base.calc_loop_triangles(); nt = len(base.loop_triangles)
    m = lo_ob.modifiers.new("t", "TRIANGULATE"); m = lo_ob.modifiers.new("d", "DECIMATE"); m.ratio = min(1, tris / nt); m.use_symmetry = False
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(lo_ob.evaluated_get(dg)); lo_ob.modifiers.clear(); lo_ob.data = me
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    p.V, p.F, p.uv = unwrap(lo_ob, group, smart); p.uv = p.uv * uvscale
    nl = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("normal", nl); p.N = nl.reshape(-1, 3).astype(float)
    p.C = np.stack([np.broadcast_to(np.asarray(c, float), (len(p.V),)) for c in anim(p.V)], -1)
    # high
    if levels: s = ob.modifiers.new("u", "SUBSURF"); s.levels = s.render_levels = levels
    dg = bpy.context.evaluated_depsgraph_get(); hi_me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); hv, hQ, hT = read_mesh(hi_me)
    for o in (ob, lo_ob): bpy.data.objects.remove(o)
    print(f"  {name}: base {len(V)} high {len(hv)} low {len(p.F)} tris")
    p.sV, p.sN, p.paint = hv, vnormals(hv, hQ, hT), paint; return p

def read_mesh(me):
    V = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", V); n = len(me.polygons); tot = np.empty(n, np.int32); st = np.empty(n, np.int32)
    me.polygons.foreach_get("loop_total", tot); me.polygons.foreach_get("loop_start", st); L = np.empty(len(me.loops), np.int32); me.loops.foreach_get("vertex_index", L)
    q = st[tot == 4]; t = st[tot == 3]; return V.reshape(-1, 3).astype(float), L[q[:, None] + np.arange(4)].astype(int), L[t[:, None] + np.arange(3)].astype(int)

def unwrap(ob, group, smart=False):
    """Seams where the group label changes, then minimum-stretch unwrap scaled to metres. Returns V, F, uv."""
    me = ob.data; bpy.context.view_layer.objects.active = ob; bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True)
    if not me.uv_layers: me.uv_layers.new(name="UVMap")
    V, _, F = read_mesh(me); N = vnormals(V, np.zeros((0, 4), int), F)
    if group is not None and not smart:
        c = V[F].mean(1); fn = norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])); g = np.asarray(group(c, norm(N[F].mean(1) + 0.3 * fn))).astype(int)
        bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        for _ in range(8):  # majority filter: removes ragged seam lines and one-face islands
            new = g.copy()
            for f in bm.faces:
                nb = [g[e.link_faces[0].index if e.link_faces[1] is f else e.link_faces[1].index] for e in f.edges if len(e.link_faces) == 2]
                for k in nb:
                    if nb.count(k) >= 2 and k != g[f.index]: new[f.index] = k
            if (new == g).all(): break
            g = new
        for e in bm.edges: e.seam = bool(len(e.link_faces) != 2 or g[e.link_faces[0].index] != g[e.link_faces[1].index])
        bm.to_mesh(me); bm.free()
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    if group is None or smart: bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.002)
    else:
        bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.002)
        try: bpy.ops.uv.minimize_stretch(iterations=120)
        except Exception as e: print("  stretch:", e)
    bpy.ops.uv.select_all(action="SELECT"); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get("uv", uv); V, _, F = read_mesh(me); uv = uv.reshape(-1, 3, 2).astype(float)
    a3 = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1).sum(); e1, e2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    a2 = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum(); return V, F, uv * math.sqrt(a3 / max(a2, 1e-12))


# ---------------------------------------------------------------- pack, bake, export
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = "CYCLES"; prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"; prefs.get_devices()
    for d in prefs.devices: d.use = d.type == "OPTIX"
    sc.cycles.device = "GPU"; sc.world = bpy.data.worlds.new("w"); return sc

def cull_hidden(parts):
    """Drop faces that nothing outside can see (inner whorls, limb roots, overlapped shell)."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    Vs, Fs, o = [], [], 0
    for q in parts:
        for r in [q] + q.copies: Vs.append(r.V); Fs.append((q.F if r is not q else r.F) + o); o += len(r.V)
    bvh = BVHTree.FromPolygons(np.concatenate(Vs).tolist(), np.concatenate(Fs).tolist())
    k = np.arange(90) + 0.5; ph = np.arccos(1 - 2 * k / 90); th = np.pi * (1 + 5 ** 0.5) * k; D = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], -1)
    before = after = 0
    for q in parts:
        tri = q.V[q.F]; n = norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])); keep = np.zeros(len(q.F), bool); both = q.mesh == "fins" or getattr(q, "open", False)
        for i in range(len(q.F)):
            pts = [tri[i].mean(0)] + [tri[i].mean(0) * 0.25 + tri[i][j] * 0.75 for j in range(3)]
            for c in pts:
                for s in ((1, -1) if both else (1,)):
                    e = Vector(c + n[i] * s * 2e-4)
                    for d in D[(D @ (n[i] * s)) > 0.05]:
                        if bvh.ray_cast(e, Vector(d), 4)[0] is None: keep[i] = True; break
                    if keep[i]: break
                if keep[i]: break
        before += len(q.F) * (1 + len(q.copies)); q.F = q.F[keep]; q.uv = q.uv[keep]; q.param = None if q.param is None else q.param[keep]; after += len(q.F) * (1 + len(q.copies))
    print(f"  culled {before - after} hidden tris of {before}")

def pack(parts, margin):
    """Pack all islands of the unique parts of one mesh into the unit square."""
    V = np.concatenate([p.V for p in parts]); o = np.cumsum([0] + [len(p.V) for p in parts]); F = np.concatenate([p.F + o[i] for i, p in enumerate(parts)])
    uv = np.concatenate([p.uv + np.array([[[i * 7.0, 0]]]) for i, p in enumerate(parts)]); ob = make_mesh("pack", V, np.zeros((0, 4), int), F, uv.reshape(-1, 2))
    bpy.context.view_layer.objects.active = ob; bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True); bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, rotate_method="ANY", scale=True, margin_method="FRACTION", margin=margin, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT"); a = np.empty(len(F) * 6, np.float32); ob.data.uv_layers.active.data.foreach_get("uv", a); a = a.reshape(-1, 3, 2); k = 0
    for p in parts: p.uv = a[k:k + len(p.F)].astype(float); k += len(p.F)
    e1, e2 = a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]; print(f"  uv coverage {np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum() / 2:.2f}"); bpy.data.objects.remove(ob)

def raster(uv, S):
    """Which triangle covers each texel centre. Returns flat texel index, triangle index, barycentrics. Row 0 is the top (v = 1)."""
    px = uv * S; px[..., 1] = S - px[..., 1]; tx, tt, tb = [], [], []
    lo = np.maximum(np.floor(px.min(1) - 0.5).astype(int), 0); hi = np.minimum(np.ceil(px.max(1) + 0.5).astype(int), S)
    for i, (a, b, c) in enumerate(px):
        d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(d) < 1e-9: continue
        x, y = np.arange(lo[i, 0], hi[i, 0]) + 0.5, np.arange(lo[i, 1], hi[i, 1])[:, None] + 0.5
        v = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / d; w = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / d; u = 1 - v - w; e = -1e-6
        r, q = np.nonzero((u >= e) & (v >= e) & (w >= e))
        if len(r): tx.append((r + lo[i, 1]) * S + q + lo[i, 0]); tt.append(np.full(len(r), i)); tb.append(np.stack([u[r, q], v[r, q], w[r, q]], -1))
    if not tx: return np.zeros(0, int), np.zeros(0, int), np.zeros((0, 3))
    tx, tt, tb = np.concatenate(tx), np.concatenate(tt), np.concatenate(tb); _, k = np.unique(tx, return_index=True); return tx[k], tt[k], tb[k]

def vertex_ao(parts, dist, rays=56):
    """Ambient occlusion per low vertex against the whole assembled animal and the ground."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    Vs, Fs, o = [], [], 0
    for q in parts:
        for r in [q] + q.copies: Vs.append(r.V); Fs.append(q.F + o); o += len(r.V)
    bvh = BVHTree.FromPolygons(np.concatenate(Vs).tolist(), np.concatenate(Fs).tolist()); k = np.arange(rays) + 0.5; ph = np.arccos(1 - 2 * k / rays); th = np.pi * (1 + 5 ** 0.5) * k
    D = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], -1); DV = [Vector(d) for d in D]
    for q in parts:
        q.ao = np.ones(len(q.V)); used = np.unique(q.F); C = D @ q.N.T
        for i in used:
            e = Vector(q.V[i] + q.N[i] * dist * 0.02); w = t = 0.0
            for j in np.nonzero(C[:, i] > 0.08)[0]:
                c = C[j, i]; h = bvh.ray_cast(e, DV[j], dist)[3]; w += c; t += c if h is None else c * (h / dist) ** 0.7
            q.ao[i] = t / max(w, 1e-6)

def bake(parts, size, ss):
    """Texel-exact bake without ray casting: parametric parts are re-evaluated at every texel, sculpted parts are projected onto their dense surface; paint runs per texel for both.
    The tangent frame is the derivative frame three.js uses when a mesh has no stored tangents."""
    S = size * ss; img = {k: np.zeros((S * S, 3), np.float32) for k in ("col", "aux", "nrm")}; ao = np.zeros(S * S, np.float32); cov = np.zeros(S * S, bool)
    for p in parts:
        ix, t, b = raster(p.uv.copy(), S)
        if not len(ix): continue
        F = p.F[t]; be = b[..., None]; Nl = norm((p.N[F] * be).sum(1))
        if p.fn is not None:  # parametric
            u, v = (p.param[t] * be).sum(1).T; h = 1e-4; P = p.fn(u, v); c = np.cross(p.fn(u + h, v) - p.fn(u - h, v), p.fn(u, v + h) - p.fn(u, v - h)); N = norm(c); N = np.where(np.linalg.norm(c, axis=-1, keepdims=True) < 1e-14, Nl, N)
            N = N * np.where((N * Nl).sum(-1, keepdims=True) < 0, -1, 1); ctx = dict(P=P, N=N, u=u, v=v)
        else:  # sculpted: drop the texel onto the smooth dense surface (continuous blend of tangent planes)
            Pl, Nq = ((p.V[F] * be).sum(1) - p.t) @ p.R, Nl @ p.R; d, i = cKDTree(np.c_[p.sV, p.sN * p.extr]).query(np.c_[Pl, Nq * p.extr], k=9, workers=-1)
            w = (np.maximum(d[:, -1:] - d, 0) / (d[:, -1:] * d + 1e-10)) ** 2; w = w / np.maximum(w.sum(1, keepdims=True), 1e-20); n_ = p.sN[i]; N = norm((n_ * w[..., None]).sum(1)); q = ((p.sV[i] - Pl[:, None]) * n_).sum(-1); P = Pl + N * (q * w).sum(1)[:, None]; ctx = dict(P=P, N=N)
        r = p.paint(ctx); full = lambda a, d: np.broadcast_to(np.asarray(d if a is None else a, float), (len(P),))
        col = clamp(np.broadcast_to(np.asarray(r["col"], float), (len(P), 3))); aux = np.stack([full(r.get("cav"), 1), clamp(full(r.get("rough"), 0.4), 0.04, 1), full(r.get("alpha"), 1)], -1)
        if r.get("disp") is not None:  # normal of the displaced surface from neighbouring texels
            D = np.full((S * S, 3), np.nan); D[ix] = N * full(r["disp"], 0)[:, None]; base = np.full((S * S, 3), np.nan); base[ix] = P; A = base + D
            def diff(X, s_): f, g = X[np.minimum(ix + s_, S * S - 1)], X[np.maximum(ix - s_, 0)]; m = X[ix]; return np.where(np.isnan(f), np.where(np.isnan(g), 0, m - g), np.where(np.isnan(g), f - m, (f - g) / 2))
            ax, ay, bx, by = diff(A, 1), diff(A, S), diff(base, 1), diff(base, S); g0, g1 = np.cross(bx, by), np.cross(ax, ay); s_ = np.where((g0 * N).sum(-1, keepdims=True) < 0, -1, 1); n1 = norm(g1 * s_); n0 = norm(g0 * s_)
            ok = (np.linalg.norm(g1, axis=-1) > 1e-15) & (np.linalg.norm(g0, axis=-1) > 1e-15); N = np.where(ok[:, None], norm(N + (n1 - n0)), N)
        if p.fn is None: N = N @ p.R.T
        e1, e2 = p.V[p.F[:, 1]] - p.V[p.F[:, 0]], p.V[p.F[:, 2]] - p.V[p.F[:, 0]]; d1, d2 = p.uv[:, 1] - p.uv[:, 0], p.uv[:, 2] - p.uv[:, 0]; q1, q0 = np.cross(e2[t], Nl), np.cross(Nl, e1[t])
        T = q1 * d1[t][:, :1] + q0 * d2[t][:, :1]; B = q1 * d1[t][:, 1:] + q0 * d2[t][:, 1:]; k = 1 / np.sqrt(np.maximum(np.maximum((T * T).sum(-1), (B * B).sum(-1)), 1e-30))[:, None]; T, B = T * k, B * k
        det = (np.cross(T, B) * Nl).sum(-1); det = np.where(np.abs(det) < 1e-6, 1, det); n = np.stack([(np.cross(N, B) * Nl).sum(-1) / det, (np.cross(T, N) * Nl).sum(-1) / det, (N * Nl).sum(-1)], -1); n[:, 2] = np.maximum(n[:, 2], 0.05)
        img["col"][ix], img["aux"][ix], img["nrm"][ix], ao[ix], cov[ix] = col, aux, norm(n), (p.ao[F] * b).sum(1), True
    img["ao"] = np.repeat(ao[:, None], 3, 1); cov = cov.reshape(S, S); w = cov.reshape(size, ss, size, ss).sum((1, 3)).astype(np.float32); idx = ndimage.distance_transform_edt(w == 0, return_distances=False, return_indices=True); out = {}
    for k, a in img.items(): a = (a.reshape(S, S, 3) * cov[..., None]).reshape(size, ss, size, ss, 3).sum((1, 3)) / np.maximum(w, 1)[..., None]; out[k] = a[idx[0], idx[1]]
    out["nrm"] = norm(out["nrm"]); return out

def _png(a, path): Image.fromarray((clamp(a) * 255 + 0.5).astype(np.uint8)).save(path); return path

def _final_material(name, tex, alpha, double):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    def img(k, data):
        n = nt.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(tex[k]); n.image.name = f"{name}_{k}"; n.image.colorspace_settings.name = "Non-Color" if data else "sRGB"; return n
    c, n, o = img("albedo", False), img("normal", True), img("orm", True); nt.links.new(c.outputs["Color"], b.inputs["Base Color"])
    if alpha: nt.links.new(c.outputs["Alpha"], b.inputs["Alpha"]); m.surface_render_method = "BLENDED"
    nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(n.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs[0], b.inputs["Normal"])
    s = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(o.outputs["Color"], s.inputs[0]); nt.links.new(s.outputs[1], b.inputs["Roughness"]); nt.links.new(s.outputs[2], b.inputs["Metallic"])
    g = bpy.data.node_groups.get("glTF Material Output")
    if not g: g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree"); g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gn = nt.nodes.new("ShaderNodeGroup"); gn.node_tree = g; nt.links.new(s.outputs[0], gn.inputs[0]); m.use_backface_culling = not double; return m

def finish(cid, parts, sizes=None, ss=2, ao_dist=0.35, ao_floor=0.35, bump_gain=1.0, body_double=False, margin=0.004, cull=True):
    """parts: unique parts (copies hang off them). Writes work textures and the GLB. CRITTER_SS=1 gives a quick draft bake."""
    t0 = time.time(); ss = int(os.environ.get("CRITTER_SS", ss)); sizes = sizes or dict(body=1024, fins=1024)
    tick("parts built")
    if cull: cull_hidden(parts); tick("cull")
    vertex_ao(parts, ao_dist); tick("ao")
    # normalise: ground at z = 0, centred in x is the builder's job
    wd = os.path.join(WORK, "work", cid); os.makedirs(wd, exist_ok=True); obs = []
    for mesh in ("body", "fins"):
        ps = [p for p in parts if p.mesh == mesh and len(p.F)]
        if not ps: continue
        pack(ps, margin); tick("pack " + mesh); maps = bake(ps, sizes[mesh], ss)
        tick("bake " + mesh); ao = clamp(ao_floor + (1 - ao_floor) * maps["ao"][..., 0]) * clamp(maps["aux"][..., 0]); rgb = lin2srgb(maps["col"]); al = maps["aux"][..., 2]
        n = maps["nrm"].astype(float); n[..., :2] *= bump_gain; n = norm(n); f = mesh == "fins"
        tex = dict(albedo=_png(np.dstack([rgb, al]) if f else rgb, f"{wd}/{mesh}_albedo.png"), normal=_png(n * 0.5 + 0.5, f"{wd}/{mesh}_normal.png"),
                   orm=_png(np.dstack([ao, maps["aux"][..., 1], np.zeros_like(ao)]), f"{wd}/{mesh}_orm.png"))
        Vs, Fs, UVs, Ns, Cs, o = [], [], [], [], [], 0
        for p in ps:
            for r in [p] + p.copies:
                fl = r is not p and r.flip; Vs.append(r.V); Ns.append(r.N); Cs.append(r.C); Fs.append((p.F[:, ::-1] if fl else p.F) + o); UVs.append(p.uv[:, ::-1] if fl else p.uv); o += len(r.V)
        V, F, uv, N, C = weld2(np.concatenate(Vs), np.concatenate(Fs), np.concatenate(UVs), np.concatenate(Ns), np.concatenate(Cs))
        ob = make_mesh(mesh, V, np.zeros((0, 4), int), F, uv.reshape(-1, 2), N, dict(Col=C)); ob.data.materials.append(_final_material(mesh, tex, f, f or body_double)); obs.append(ob)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs: ob.select_set(True)
    path = os.path.join(OUT, cid + ".glb"); os.makedirs(OUT, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_image_format="WEBP", export_image_quality=91, export_vertex_color="NAME", export_vertex_color_name="Col",
                              export_all_vertex_colors=False, export_animations=False, export_normals=True, export_tangents=False, export_apply=False)
    A = np.concatenate([np.array([v.co[:] for v in ob.data.vertices]) for ob in obs]); print(f"  {cid}: " + ", ".join(f"{ob.name} {len(ob.data.polygons)} tris" for ob in obs) +
        f"; bbox {A.min(0).round(3)} {A.max(0).round(3)}; {os.path.getsize(path) / 1e6:.2f} MB; {time.time() - t0:.0f}s"); return path

def weld2(V, F, uv, N, C, eps=1e-6):
    """Weld verts that agree in position, normal and colour (mirror halves along the midline)."""
    key = np.concatenate([np.round(V / eps), np.round(N * 200), np.round(C * 500)], 1).astype(np.int64); _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); F = inv.ravel()[F]
    used, inv2 = np.unique(F, return_inverse=True); return V[idx][used], inv2.reshape(-1, 3), uv, N[idx][used], C[idx][used]
