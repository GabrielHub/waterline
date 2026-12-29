"""NumPy evaluation layer for the material formulas in materials.py: one row per texel, linear colour, metres."""
import numpy as np
from numba import njit, prange
from PIL import Image
import core
from core import J, CACHE, pn, worley

F = np.float32


@njit(parallel=True, **J)
def _fbm(p, f, o, det, rough, w):
    out = np.empty(len(p), F)
    for i in prange(len(p)):
        x, y, z = p[i, 0] * f, p[i, 1] * f, p[i, 2] * f
        s = w[i % len(w)] * 17.13; x += s; y += s * .7; z -= s * 1.3
        a = 1.0; t = 0.0; n = 0.0
        for k in range(det):
            t += a * pn(x, y, z, o + k * 19); n += a; a *= rough; x *= 2.03; y *= 2.03; z *= 2.03
        out[i] = t / n
    return out


@njit(parallel=True, **J)
def _worley(p, f, s):
    out = np.empty((len(p), 3), F)
    for i in prange(len(p)):
        a, b, h = worley(p[i, 0] * f, p[i, 1] * f, p[i, 2] * f, s); out[i, 0] = a; out[i, 1] = b; out[i, 2] = (h & 1023) / 1023
    return out


@njit(parallel=True, **J)
def _lookup(T, u, v, wrap):
    H, W, C = T.shape; out = np.empty((len(u), C), F)
    for i in prange(len(u)):
        a, b = u[i], 1 - v[i]
        if wrap: a -= np.floor(a); b -= np.floor(b)
        else: a = min(max(a, 0.0), 1.0); b = min(max(b, 0.0), 1.0)
        x = a * W - .5; y = b * H - .5; fx = np.floor(x); fy = np.floor(y); s = x - fx; t = y - fy; x0 = int(fx); y0 = int(fy)
        if wrap: x1 = (x0 + 1) % W; y1 = (y0 + 1) % H; x0 %= W; y0 %= H
        else: x1 = min(x0 + 1, W - 1); y1 = min(y0 + 1, H - 1); x0 = max(x0, 0); y0 = max(y0, 0)
        for c in range(C):
            out[i, c] = (T[y0, x0, c] * (1 - s) + T[y0, x1, c] * s) * (1 - t) + (T[y1, x0, c] * (1 - s) + T[y1, x1, c] * s) * t
    return out


@njit(parallel=True, **J)
def _hsv(c, h, s, v):
    out = np.empty_like(c)
    for i in prange(len(c)):
        r, g, b = max(c[i, 0], 0), max(c[i, 1], 0), max(c[i, 2], 0); mx = max(r, g, b); mn = min(r, g, b); d = mx - mn; H = 0.0
        if d > 1e-9: H = ((g - b) / d if mx == r else (2 + (b - r) / d if mx == g else 4 + (r - g) / d)) / 6
        S = d / mx if mx > 1e-9 else 0.0; H += h[i % len(h)] - .5; H -= np.floor(H); S = min(S * s[i % len(s)], 1.0); V = mx * v[i % len(v)]
        for k in range(3):
            q = ((5.0 - 2 * k) + H * 6) % 6; out[i, k] = V - V * S * max(0.0, min(q, 4 - q, 1.0))
    return out


def lin(a): return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4).astype(F)


def srgb(a):
    a = np.clip(a, 0, 1); return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


_tex = {}


def texture(name, data, level):
    """Plate (periodic) or raw image ("raw:<path without extension>") as a small mip chain, linear light."""
    k = (name, data)
    if k not in _tex:
        if name.startswith("raw:") and data: a = (np.asarray(Image.open(name[4:] + "_h.png")).astype(F) / 32767.5 - 1)[..., None]
        elif name.startswith("raw:"): a = lin(np.asarray(Image.open(name[4:] + ".png").convert("RGB")).astype(F) / 255)
        elif data: a = core.plate(name)[..., None]
        else: core.plate(name); a = lin(np.asarray(Image.open(CACHE / f"{name}_alb.png")).astype(F) / 255)
        _tex[k] = [a]
    m = _tex[k]
    while len(m) <= level:
        a = m[-1]; a = np.pad(a, ((0, a.shape[0] % 2), (0, a.shape[1] % 2), (0, 0)), mode="edge")
        m.append((a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4)
    return m[level]


class S:
    """Array wrapper: scalars are (n,), vectors and colours (n, 3); mixes of both broadcast."""
    __array_ufunc__ = None
    def __init__(s, a): s.a = a
    def _o(s, o):
        if isinstance(o, S): o = o.a
        elif isinstance(o, (tuple, list)): o = np.asarray(o, F)[None]
        a = s.a
        if isinstance(o, np.ndarray):
            if o.ndim == 2 and a.ndim == 1: a = a[:, None]
            elif a.ndim == 2 and o.ndim == 1: o = o[:, None]
        return a, o
    def __add__(s, o): a, b = s._o(o); return S(a + b)
    def __sub__(s, o): a, b = s._o(o); return S(a - b)
    def __rsub__(s, o): a, b = s._o(o); return S(b - a)
    def __mul__(s, o): a, b = s._o(o); return S(a * b)
    def __truediv__(s, o): a, b = s._o(o); return S(a / b)
    def __pow__(s, o): a, b = s._o(o); return S(np.maximum(a, 0) ** b)
    __radd__ = __add__; __rmul__ = __mul__
    def xyz(s): return [S(s.a[:, i]) for i in range(3)]


def _raw(x): return x.a if isinstance(x, S) else np.asarray(x, F)


class Graph:
    def __init__(s, P, N, attrs, density):
        s.P, s.N, s.at, s.den, s.n = S(P), S(N), attrs, density, len(P)
    def attr(s, k, vec=False): return S(s.at[k])
    def full(s, v):
        a = _raw(v); return a if a.ndim and len(a) == s.n else np.full(s.n, float(a), F)
    def math(s, op, a, b=0.0):
        a, b = _raw(a), _raw(b)
        return S({"ABSOLUTE": lambda: np.abs(a), "FRACT": lambda: a - np.floor(a), "SINE": lambda: np.sin(a), "FLOOR": lambda: np.floor(a),
                  "MINIMUM": lambda: np.minimum(a, b), "MAXIMUM": lambda: np.maximum(a, b), "SQRT": lambda: np.sqrt(np.maximum(a, 0))}[op]())
    def vec(s, x, y, z): return S(np.stack([s.full(q) for q in (x, y, z)], 1).astype(F))
    def step(s, a, b, x):
        """Smoothstep from a (0) to b (1); a may be larger than b."""
        t = np.clip((_raw(x) - a) / (b - a), 0, 1); return S((t * t * (3 - 2 * t)).astype(F))
    def mix(s, a, b, t):
        a, b = [q.a if isinstance(q, S) else np.asarray(q, F)[None] for q in (a, b)]; t = np.clip(_raw(t), 0, 1)
        return S(a + (b - a) * (t[:, None] if t.ndim else t))
    def mixf(s, a, b, t): return t * (b - a) + a
    def noise(s, p, size, detail=3, rough=.5, dist=0.0, seed=0.0, ridged=False):
        """fBm at feature size `size` metres, about -1..1."""
        q = np.ascontiguousarray(p.a, F); w = np.atleast_1d(_raw(seed)).astype(F)
        if dist: q = q + F(dist * size) * np.stack([_fbm(q, 1 / size, 700 + i, 2, .5, w) for i in range(3)], 1)
        v = _fbm(q, 1 / size, 11, int(detail), rough, w) * F(1.5); return S(1 - np.abs(v)) if ridged else S(v)
    def cells(s, p, size, seed=0):
        a = _worley(np.ascontiguousarray(p.a, F), 1 / size, seed); return S(a[:, 0]), S(a[:, 1]), S(a[:, 2])
    def hsv(s, c, h=.5, sat=1.0, val=1.0): return S(_hsv(np.ascontiguousarray(c.a, F), *[np.atleast_1d(_raw(k)).astype(F) for k in (h, sat, val)]))
    def lum(s, c): return S(c.a @ np.array([.3, .59, .11], F))
    def ramp(s, x, stops):
        p = [q[0] for q in stops]; return S(np.stack([np.interp(x.a, p, [q[1][i] for q in stops]) for i in range(3)], 1).astype(F))
    def img(s, name, uv, data=False, tile=.1, wrap=True):
        """uv in tiles. The mip level follows from how many plate pixels fall into one texel."""
        W = texture(name, data, 0).shape[1]; lv = int(np.clip(round(np.log2(max(W / tile / s.den, 1)) - .25), 0, 5))
        r = _lookup(texture(name, data, lv), uv.a[:, 0], uv.a[:, 1], wrap); return S(r[:, 0] if data else r)
    def tri(s, name, tile, p=None, n=None, sharp=6, data=False):
        """Triplanar plate lookup. Same axes and offsets as core.tri_relief."""
        x, y, z = [a / tile for a in (p or s.P).xyz()]; w = [np.abs(a.a) ** sharp for a in (n or s.N).xyz()]; t = w[0] + w[1] + w[2] + 1e-9; r = 0
        for uv, k in zip(((y, z), (x + .37, z + .11), (x + .71, y + .53)), w):
            c = s.img(name, s.vec(*uv, 0.0), data, tile).a; r = r + c * (k / t if data else (k / t)[:, None])
        return S(r.astype(F))
