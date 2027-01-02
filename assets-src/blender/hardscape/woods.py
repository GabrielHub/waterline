"""Wood sculpts: branch skeletons with a grain frame that follows every limb.

Each point on the surface knows its limb, its position along it (s) and across it (a, b), so relief and colour
run with the fibres, bend around knots and blend where limbs join. bake.py calls texel_attrs() for every texel.
"""
import pickle, sys
import numpy as np
from core import *


# ---------------------------------------------------------------- skeletons
class Limbs:
    def __init__(s, seed): s.rng = np.random.default_rng(seed); s.b = []
    def curve(s, pts, r, wob=.004, lam=.05, ds=.0035, kink=0.0):
        """Smooth curve through control points with natural wobble. r: control radii."""
        from scipy.interpolate import PchipInterpolator, CubicSpline
        p = np.asarray(pts, float); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; n = max(4, int(t[-1] / ds)); u = np.linspace(0, t[-1], n)
        c = (CubicSpline(t, p, bc_type="natural") if len(p) > 2 else PchipInterpolator(t, p))(u); s0 = s.rng.uniform(0, 100, 3)
        k = np.arange(0, t[-1] + 3 * lam, lam); w = CubicSpline(k, s.rng.normal(0, wob, (len(k), 3)))(u) + CubicSpline(np.arange(0, t[-1] + 3 * lam, lam * .37)[:], s.rng.normal(0, wob * .3, (len(np.arange(0, t[-1] + 3 * lam, lam * .37)), 3)))(u)
        fade = np.clip(u / (lam * .6), 0, 1)[:, None]; c = c + w * fade; R = PchipInterpolator(np.linspace(0, t[-1], len(r)), r)(u)
        R = R * (1 + .10 * CubicSpline(np.arange(0, t[-1] + .09, .03), s.rng.normal(0, 1, len(np.arange(0, t[-1] + .09, .03))))(u).clip(-1.5, 1.5) * fade[:, 0]); return s.relax(c, R), R
    @staticmethod
    def relax(c, R, limit=.62):
        """Ease bends that are tighter than the limb is thick: there the inner side would fold over itself in ledges."""
        for _ in range(600):
            T = np.diff(c, axis=0); L = np.linalg.norm(T, axis=1); T /= L[:, None]; k = np.r_[0, np.linalg.norm(np.diff(T, axis=0), axis=1) / (.5 * (L[1:] + L[:-1])), 0] * R
            if k.max() < limit: break
            w = np.convolve(k > limit, np.ones(7), "same")[1:-1, None] > 0; c = c.copy(); c[1:-1] += .5 * w * ((c[2:] + c[:-2]) / 2 - c[1:-1])
        return c
    def add(s, pts, r, broken=False, knots=0, twist=None, **k):
        c, R = s.curve(pts, r, **k); s.b.append(dict(p=c, r=R, broken=broken, knots=knots, twist=s.rng.normal(0, 14) if twist is None else twist)); return len(s.b) - 1
    def fork(s, parent, t, d, L, r, along=.55, bend=(0, 0, 0), broken=False, knots=0, **k):
        """Child limb that leaves the parent along its fibres, then swings towards direction d."""
        b = s.b[parent]; i = int(np.clip(t * (len(b["p"]) - 1), 1, len(b["p"]) - 2)); p = b["p"][i]; T = b["p"][i + 1] - b["p"][i - 1]; T /= np.linalg.norm(T); d = np.asarray(d, float); d /= np.linalg.norm(d)
        r0 = min(r[0], b["r"][i] * .86); e = T * along + d * (1 - along); e /= np.linalg.norm(e); q = [p - T * r0 * .8]; m = 5
        for j in range(1, m + 1):
            f = j / m; v = e * (1 - f) + d * f; v = v / np.linalg.norm(v) + np.asarray(bend) * f; q.append(q[-1] + v / np.linalg.norm(v) * L / m)
        return s.add(q, [r0, *r[1:]], broken, knots, **k)
    def twigs(s, parent, n, L, r, spread=.9, up=.25, t=(.25, .97), depth=1, tip=.0013, wob=.005):
        """Random side shoots, recursively."""
        for j in range(n):
            f = s.rng.uniform(*t) if n > 1 else np.mean(t); b = s.b[parent]; i = int(np.clip(f * (len(b["p"]) - 1), 1, len(b["p"]) - 2)); T = b["p"][i + 1] - b["p"][i - 1]; T /= np.linalg.norm(T)
            v = s.rng.normal(size=3); v -= T * (v @ T); v /= np.linalg.norm(v); d = T * (1 - spread * .5) + v * spread + np.array([0, 0, up]); l = L * s.rng.uniform(.55, 1.25) * (1.15 - .5 * f); r0 = min(r * s.rng.uniform(.7, 1.1), b["r"][i] * .72)
            k = s.fork(parent, f, d, l, [r0, r0 * .62, max(tip, r0 * .25)], bend=s.rng.normal(0, .45, 3), wob=wob, lam=.03)
            if depth > 1: s.twigs(k, max(1, n // 2), L * .55, r0 * .7, spread, up, (.35, .9), depth - 1, tip, wob)
    def build(s, blend=.5, zmin=-.016, rmin=.0011):
        """Flatten to arrays for the kernels."""
        Sg, F0, F1, K, kn, kO = [], [], [], [], [], [0]
        for bi, b in enumerate(s.b):
            p, r = b["p"], np.maximum(b["r"], rmin); T = np.gradient(p, axis=0); e = np.r_[np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1)[::-1])[::-1], 0]; r = r if b["broken"] else r * np.clip(e / min(7 * r[-1], .016), .12, 1) ** .55      # natural ends run out to a point
            T /= np.linalg.norm(T, axis=1)[:, None]; N = np.zeros_like(p); v = np.cross(T[0], [.21, .53, .82]); N[0] = v / np.linalg.norm(v)
            for i in range(1, len(p)): v = N[i - 1] - T[i] * (N[i - 1] @ T[i]); N[i] = v / np.linalg.norm(v)            # parallel transport: no spurious twist
            B = np.cross(T, N); l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
            for i in range(len(p) - 1): Sg.append([*p[i], *p[i + 1], r[i], r[i + 1], l[i], l[i + 1], bi, *T[i], *T[i + 1]]); F0.append([*N[i], *B[i]]); F1.append([*N[i + 1], *B[i + 1]])
            K.append([max(.0012, blend * r[:max(3, len(r) // 6)].mean()), l[-1], float(b["broken"]), r[len(r) // 3], bi * 1.37 + .5, b["twist"], *p[-1], *T[-1], r[-1]])
            for j in range(b["knots"]): u = s.rng.uniform(.12, .92); kn.append([u * l[-1], s.rng.uniform(-np.pi, np.pi), np.interp(u, np.linspace(0, 1, len(r)), r) * s.rng.uniform(.22, .5)])
            kO.append(len(kn))
        Sg = np.array(Sg); lo = Sg[:, :6].reshape(-1, 2, 3).min((0, 1)) - .05; hi = Sg[:, :6].reshape(-1, 2, 3).max((0, 1)) + .05; c = .012; dim = np.ceil((hi - lo) / c).astype(int) + 1; cells = [[] for _ in range(dim.prod())]
        for i, q in enumerate(Sg):
            m = max(q[6], q[7]) * 1.35 + .012; a = np.maximum(((np.minimum(q[:3], q[3:6]) - m - lo) / c).astype(int), 0); z = np.minimum(((np.maximum(q[:3], q[3:6]) + m - lo) / c).astype(int), dim - 1)
            for x in range(a[0], z[0] + 1):
                for y in range(a[1], z[1] + 1):
                    for w in range(a[2], z[2] + 1): cells[(x * dim[1] + y) * dim[2] + w].append(i)
        off = np.cumsum([0] + [len(q) for q in cells]); idx = np.array([i for q in cells for i in q], np.int32)
        return dict(S=Sg, F0=np.array(F0), F1=np.array(F1), K=np.array(K), kn=np.array(kn).reshape(-1, 3), kO=np.array(kO), lo=lo, dim=dim.astype(np.int64), off=off.astype(np.int64), idx=idx, zmin=float(zmin))


# ---------------------------------------------------------------- grain frame
@njit(inline="always", **J)
def off_axis(x, y, z, S, g, t):
    """Vector from the limb axis at parameter t of segment g. The axis is a cubic, so bends show no facets."""
    L = S[g, 9] - S[g, 8]; u = t * (1 - t); a = u * (1 - t); b = u * t; px, py, pz = S[g, 3] - S[g, 0], S[g, 4] - S[g, 1], S[g, 5] - S[g, 2]
    return (x - S[g, 0] - t * px - a * (S[g, 11] * L - px) - b * (px - S[g, 14] * L), y - S[g, 1] - t * py - a * (S[g, 12] * L - py) - b * (py - S[g, 15] * L), z - S[g, 2] - t * pz - a * (S[g, 13] * L - pz) - b * (pz - S[g, 16] * L))


@njit(**J)
def locate(x, y, z, S, F0, F1, K, kn, kO, lo, dim, off, idx):
    """Smooth-union distance plus limb coordinates (s, a, b, radius, limb) of the two nearest limbs and their mix."""
    o = (9.0, 0., 0., 0., 1., 0, 0., 0., 0., 1., 0, 1.0)
    i, j, k = int((x - lo[0]) / .012), int((y - lo[1]) / .012), int((z - lo[2]) / .012)
    if x < lo[0] or y < lo[1] or z < lo[2] or i >= dim[0] or j >= dim[1] or k >= dim[2]: return o
    c = (i * dim[1] + j) * dim[2] + k; d = 9.0; d1 = d2 = 9.0; g1 = g2 = -1; t1 = t2 = 0.0; q = off[c]; e = off[c + 1]
    while q < e:
        b = int(S[idx[q], 10]); m = 9.0; mg = -1; mt = 0.0; ax = 9.0
        while q < e and int(S[idx[q], 10]) == b:
            g = idx[q]; px, py, pz = x - S[g, 0], y - S[g, 1], z - S[g, 2]
            # Slab between the two end planes: continuous along bends, where a plain projection would jump.
            e0 = px * S[g, 11] + py * S[g, 12] + pz * S[g, 13]; e1 = (x - S[g, 3]) * S[g, 14] + (y - S[g, 4]) * S[g, 15] + (z - S[g, 5]) * S[g, 16]
            t = 0.0 if e0 <= 0 else (1.0 if e1 >= 0 else e0 / (e0 - e1)); vx, vy, vz = off_axis(x, y, z, S, g, t)
            v = np.sqrt(vx * vx + vy * vy + vz * vz)          # pick by distance to the axis: with taper, the nearest surface belongs to another segment
            if v < ax: ax = v; m = v - (S[g, 6] + t * (S[g, 7] - S[g, 6])); mg = g; mt = t
            q += 1
        d = smin(d, m, K[b, 0]) if d < 9 else m
        if m < d1: d2 = d1; g2 = g1; t2 = t1; d1 = m; g1 = mg; t1 = mt
        elif m < d2: d2 = m; g2 = mg; t2 = mt
    if g1 < 0: return o
    s1, a1, b1, r1 = coords(x, y, z, g1, t1, S, F0, F1, K, kn, kO)
    if g2 < 0: return d, s1, a1, b1, r1, int(S[g1, 10]), s1, a1, b1, r1, int(S[g1, 10]), 1.0
    s2, a2, b2, r2 = coords(x, y, z, g2, t2, S, F0, F1, K, kn, kO); k = 1.6 * max(K[int(S[g1, 10]), 0], K[int(S[g2, 10]), 0])
    return d, s1, a1, b1, r1, int(S[g1, 10]), s2, a2, b2, r2, int(S[g2, 10]), .5 + .5 * sstep(0., 1., (d2 - d1) / k)


@njit(**J)
def coords(x, y, z, g, t, S, F0, F1, K, kn, kO):
    b = int(S[g, 10]); vx, vy, vz = off_axis(x, y, z, S, g, t); r = S[g, 6] + t * (S[g, 7] - S[g, 6]); s = S[g, 8] + t * (S[g, 9] - S[g, 8]); n = np.zeros(6)
    for i in range(6): n[i] = F0[g, i] + t * (F1[g, i] - F0[g, i])
    a, q = vx * n[0] + vy * n[1] + vz * n[2], vx * n[3] + vy * n[4] + vz * n[5]; h = np.arctan2(q, a); rho = np.sqrt(a * a + q * q)
    for i in range(kO[b], kO[b + 1]):                       # fibres flow around knots like water around a pier
        ds = (s - kn[i, 0]) * .62; dh = h - kn[i, 1]; dh -= 2 * np.pi * np.round(dh / (2 * np.pi)); w = dh * r; m = ds * ds + w * w; c = kn[i, 2]
        if m < 36 * c * c: h -= dh * min(.92, c * c / (m + 1e-9)) * (1 - m / (36 * c * c))
    h += K[b, 5] * s; return s + K[b, 4], rho * np.cos(h), rho * np.sin(h), r


@njit(**J)
def relief(s, a, b, r, B, z, st, K, kn, kO):
    """Height of the carved surface (positive = cut in). st: lobes, groove depth, groove size, fibre depth, crack depth, crack share, wear."""
    lob = pn(a / (r * 1.05), b / (r * 1.05), s / (K[B, 3] * 7 + .01), 5); d = -st[0] * r * lob
    g = st[2]; n = pn(a / g, b / g, s / (g * 13), 11) + .35 * pn(a / g * 2.1, b / g * 2.1, s / (g * 11), 12); v = 1 - abs(n) * 1.4; m = sstep(-.5, .35, pn(a / .02, b / .02, s / .07, 13))
    if v > 0: d += st[1] * m * v * v * v * min(1.0, r / .008)
    n = pn(a / g * 2.6, b / g * 2.6, s / (g * 6), 14); v = max(0.0, 1 - abs(n) * 1.5); d += st[1] * .32 * v * v * min(1.0, r / .006)
    c = abs(pn(a / .010, b / .010, s / .13, 21) + .12 * pn(a / .004, b / .004, s / .03, 22)); m = sstep(1 - st[5] * 2, 1.35 - st[5] * 2, pn(a / .028, b / .028, s / .075, 23) + .5)
    d += st[4] * (1 - sstep(.004, .055, c)) * m * min(1.0, r / .012); d += st[3] * fbm(a / .0013, b / .0013, s / .030, 31, 2)
    h = np.arctan2(b, a) - K[B, 5] * (s - K[B, 4])
    for i in range(kO[B], kO[B + 1]):
        ds = (s - K[B, 4] - kn[i, 0]) * .8; dh = h - kn[i, 1]; dh -= 2 * np.pi * np.round(dh / (2 * np.pi)); q = np.sqrt(ds * ds + (dh * r) ** 2) / kn[i, 2]
        if q < 3: q *= 1 + .38 * pn(a / (kn[i, 2] * 1.3), b / (kn[i, 2] * 1.3), s / (kn[i, 2] * 1.6), 61); d += kn[i, 2] * (-.32 * np.exp(-((q - 1.05) / .55) ** 2) + .38 * np.exp(-(q / .55) ** 2))
    return d


@njit(**J)
def wood_f(x, y, z, S, F0, F1, K, kn, kO, lo, dim, off, idx, zmin, st, seed, carve):
    wx = x + .0022 * pn(x / .025, y / .025, z / .025, seed); wy = y + .0022 * pn(x / .025, y / .025, z / .025, seed + 1); wz = z + .0022 * pn(x / .025, y / .025, z / .025, seed + 2)
    d, s1, a1, b1, r1, B1, s2, a2, b2, r2, B2, w = locate(wx, wy, wz, S, F0, F1, K, kn, kO, lo, dim, off, idx)
    if d > .012: return min(d, .02)
    if d > -.022:
        d += w * relief(s1, a1, b1, r1, B1, z, st, K, kn, kO)
        if w < .999: d += (1 - w) * relief(s2, a2, b2, r2, B2, z, st, K, kn, kO)
        if K[B1, 2] > 0:                                     # torn end: fibres snap at different lengths
            q = (wx - K[B1, 6]) * K[B1, 9] + (wy - K[B1, 7]) * K[B1, 10] + (wz - K[B1, 8]) * K[B1, 11]; R = K[B1, 12]
            if q > -4 * R - .02: d = smax(d, q + R * (.55 + 1.1 * abs(pn(a1 / (R * .55), b1 / (R * .55), 3.1, 41)) + .75 * pn(a1 / .0032, b1 / .0032, 7.7, 42)) * K[B1, 2] - .10 * R, .0012)
    for i in range(len(carve)):                              # rot pockets: ellipsoids eaten out of the heartwood
        c = carve[i]; e = np.sqrt(((x - c[0]) / c[3]) ** 2 + ((y - c[1]) / c[4]) ** 2 + ((z - c[2]) / c[5]) ** 2) - 1; e = e * min(c[3], min(c[4], c[5])) + .0035 * fbm(a1 / .006, b1 / .006, s1 / .05, 51, 3)
        d = smax(d, -e, .004)
    return max(d, zmin - z)


@njit(**J)
def wood_t(x, y, z, o, S, F0, F1, K, kn, kO, lo, dim, off, idx, seed):
    wx = x + .0022 * pn(x / .025, y / .025, z / .025, seed); wy = y + .0022 * pn(x / .025, y / .025, z / .025, seed + 1); wz = z + .0022 * pn(x / .025, y / .025, z / .025, seed + 2)
    d, o[0], o[1], o[2], o[3], B1, o[4], o[5], o[6], o[7], B2, o[8] = locate(wx, wy, wz, S, F0, F1, K, kn, kO, lo, dim, off, idx); o[9] = B1; o[10] = B2
    e = (wx - K[B1, 6]) * K[B1, 9] + (wy - K[B1, 7]) * K[B1, 10] + (wz - K[B1, 8]) * K[B1, 11]; o[11] = (1 - sstep(-2.2, -.4, -e / K[B1, 12])) * (K[B1, 2] > 0)
    h = np.arctan2(o[2], o[1]) - K[B1, 5] * (o[0] - K[B1, 4]); m = 9.0
    for i in range(kO[B1], kO[B1 + 1]):
        ds = (o[0] - K[B1, 4] - kn[i, 0]) * .8; dh = h - kn[i, 1]; dh -= 2 * np.pi * np.round(dh / (2 * np.pi)); m = min(m, np.sqrt(ds * ds + (dh * o[3]) ** 2) / kn[i, 2])
    o[12] = m


ORDER = ("S", "F0", "F1", "K", "kn", "kO", "lo", "dim", "off", "idx")


def texel_attrs(id, p, n):
    """Grain coordinates for the baker. Normals are turned into each limb's own frame by finite differences."""
    g = pickle.loads((CACHE / f"{id}_limbs.pkl").read_bytes()); a = tuple(g[k] for k in ORDER); c = at_points(wood_t, p, 13, *a, g["seed"]); e = .0004; J3 = []
    for i in range(3): q = p.astype(np.float64).copy(); q[:, i] += e; J3.append(at_points(wood_t, q, 13, *a, g["seed"]))
    out = {"q1": c[:, [0, 1, 2]], "q2": c[:, [4, 5, 6]], "w": c[:, 8], "r": c[:, 3], "limb": c[:, 9], "end": c[:, 11], "knot": c[:, 12]}
    for k, off, l in (("n1", 0, 9), ("n2", 4, 10)):
        # d(coord)/d(x) contracted with the normal; differences across a limb change are nonsense, so clamp them.
        v = sum(((J3[i][:, off:off + 3] - c[:, off:off + 3]) / e).clip(-1.6, 1.6) * (J3[i][:, l] == c[:, l])[:, None] * n[:, i:i + 1] for i in range(3)); v[:, 1:] += 1e-4; out[k] = (v / (np.linalg.norm(v, axis=1)[:, None] + 1e-9)).astype(np.float32)
    return out


def wood(id, L, style, seed, h=.0007, blend=.5, zmin=-.016, carve=(), pad=.02, thin=False, rmin=.0011):
    g = L.build(blend, zmin, rmin); g["seed"] = seed; (CACHE / f"{id}_limbs.pkl").write_bytes(pickle.dumps(g)); a = tuple(g[k] for k in ORDER); R = g["S"][:, 6:8].max(1)[:, None]
    lo = np.minimum(g["S"][:, :3], g["S"][:, 3:6]) - R; hi = np.maximum(g["S"][:, :3], g["S"][:, 3:6]) + R; lo, hi = lo.min(0) - pad * .6, hi.max(0) + pad * .6; lo[2] = zmin - .003; lo, n = grid(lo, hi, h)
    with Timer("field"): d = evaluate(wood_f, lo, n, h, *a, g["zmin"], np.array(style, float), seed, np.array(carve, float).reshape(-1, 6))
    d = clean(d, h); v, f = mesh(d, lo, h); cav = cavity(d, lo, h, v, (.0014, .004, .012)); low = mesh(clean(ndi.gaussian_filter(d, .55 if thin else .9, truncate=2), h), lo, h, 1 if thin else 2); save(id, v, f, {"cav": cav}, low)


# ---------------------------------------------------------------- the pieces
#            lobes groove size  fibre  crack share
DRIFT = (.24, .0030, .0062, .00030, .0075, .34)
SPIDER = (.17, .0011, .0040, .00014, .0022, .16)
MANZA = (.13, .0006, .0050, .00009, .0016, .14)


def malaysian_a():
    """A heavy limb that rises from the sand, with torn stubs and a root foot."""
    L = Limbs(101); t = L.add([(-.150, .010, -.014), (-.088, -.002, .034), (-.008, -.010, .072), (.066, .006, .124), (.112, .000, .200)], [.036, .039, .032, .023, .012], broken=True, knots=5, wob=.007, twist=5)
    k = L.fork(t, .34, (.95, -.28, .10), .215, [.026, .022, .016, .008], along=.65, bend=(.1, 0, -.62), knots=3, wob=.008); L.fork(k, .52, (.45, -.85, .25), .070, [.011, .008, .005], broken=True); L.fork(k, .70, (.6, .75, .15), .060, [.009, .006, .003])
    k = L.fork(t, .27, (-.35, .30, .90), .135, [.021, .016, .010], broken=True, knots=2, bend=(-.35, .1, 0)); L.fork(k, .5, (.75, .1, .6), .055, [.009, .007, .005], broken=True)
    L.fork(t, .13, (-.72, -.68, -.10), .100, [.024, .016, .006], bend=(0, 0, -.45)); L.fork(t, .20, (.10, -.98, -.10), .090, [.022, .015, .006], bend=(.2, 0, -.5)); L.fork(t, .16, (-.35, .92, -.12), .095, [.023, .015, .006], bend=(0, 0, -.45)); L.fork(t, .72, (-.55, -.45, .65), .055, [.011, .008, .005], broken=True)
    wood("malaysian-driftwood-a", L, DRIFT, 101, carve=[(-.052, -.034, .052, .028, .013, .017), (.050, -.012, .118, .020, .011, .010)])


def malaysian_b():
    """An upright, forked butt with a hollow at the foot."""
    L = Limbs(118); t = L.add([(-.012, 0, -.014), (-.008, .004, .055), (.012, -.004, .118), (.008, .006, .180), (-.030, .000, .252)], [.038, .032, .028, .021, .010], broken=True, knots=3, wob=.005, twist=9)
    k = L.fork(t, .42, (.62, -.12, .70), .150, [.025, .018, .010], broken=True, knots=2, bend=(.1, 0, .2)); L.fork(k, .6, (.7, -.5, .15), .055, [.010, .007, .004])
    L.fork(t, .62, (-.75, -.15, .55), .085, [.015, .011, .007], broken=True, knots=1); 
    for a, l, r, z in [(-18, .118, .021, .066), (64, .086, .018, .052), (118, .070, .016, .058), (176, .112, .021, .060), (236, .080, .017, .050), (298, .092, .019, .062)]:
        d = np.array([np.cos(np.radians(a)), np.sin(np.radians(a)), 0]); L.add([d * .010 + [-.008, 0, z], d * .034 + [-.008, 0, z * .55], d * (.040 + l * .35) + [-.010, 0, .014], d * (.040 + l * .75) + [-.010, 0, .002], d * (.040 + l) + [-.010, 0, -.014]], [r * .85, r, r * .74, r * .48, r * .22], knots=int(l > .09), wob=.006, lam=.05)
    wood("malaysian-driftwood-b", L, DRIFT, 117, carve=[(.004, -.034, .046, .017, .016, .030), (.012, -.026, .130, .009, .010, .022)])


def spider_a():
    """Azalea root: a knotted crown throwing sinuous limbs outwards."""
    L = Limbs(131); c = L.add([(-.030, .004, -.006), (-.008, .000, .028), (.022, -.004, .040), (.048, .002, .030)], [.017, .021, .019, .013], knots=4, wob=.005); lim = [
        (.35, (-.80, -.10, .60), .225, .0125, (.25, .1, .35)), (.55, (.45, .10, .88), .235, .0120, (.45, -.1, -.35)), (.80, (.95, -.15, .22), .200, .0115, (-.1, -.2, .5)), (.20, (-.92, .25, .08), .190, .0110, (.1, .1, .35)),
        (.60, (.10, -.90, .22), .125, .0100, (.4, 0, -.4)), (.45, (-.15, .85, .35), .130, .0100, (-.4, 0, .1)), (.90, (.75, .55, .10), .150, .0095, (.2, .1, .3)), (.30, (-.45, -.80, -.02), .140, .0095, (-.3, .1, -.1)), (.70, (.05, .15, 1.0), .165, .0090, (-.5, -.1, 0))]
    for t, d, l, r, bend in lim:
        k = L.fork(c, t, d, l, [r, r * .68, r * .42, .0017], bend=bend, knots=2, wob=.0085, lam=.042); L.twigs(k, 3, l * .50, r * .55, spread=.85, up=.22, depth=2, wob=.0055)
    wood("spider-wood-a", L, SPIDER, 131, h=.0008, blend=.7, thin=True, rmin=.0017)


def spider_b():
    """A sweeping arch with a fringe of root ends."""
    L = Limbs(149); t = L.add([(-.150, .010, -.012), (-.110, -.004, .070), (-.035, .010, .135), (.050, -.006, .150), (.125, .010, .115), (.185, -.004, .055)], [.0170, .0150, .0140, .0112, .0080, .0036], knots=3, wob=.0065, lam=.075, twist=16)
    for f, d, l, r, bend in [(.06, (-.7, -.6, -.1), .10, .012, (0, 0, -.3)), (.07, (.5, .8, -.15), .11, .012, (0, 0, -.3)), (.05, (.65, -.7, -.12), .10, .011, (0, 0, -.35)), (.30, (-.25, .1, .95), .125, .0095, (-.4, .2, 0)), (.44, (.35, -.35, .88), .135, .0095, (.5, 0, -.2)),
                             (.56, (.25, .55, .75), .115, .0085, (.5, .2, -.4)), (.68, (.6, -.55, -.35), .120, .0080, (.2, -.1, -.5)), (.82, (.75, .35, .45), .105, .0065, (.2, 0, .2))]:
        k = L.fork(t, f, d, l, [r, r * .66, r * .4, .0017], bend=bend, knots=1, wob=.0075, lam=.04); L.twigs(k, 3, l * .55, r * .58, spread=.85, up=.05, depth=2, wob=.005)
    L.twigs(t, 6, .06, .0045, spread=1.0, up=-.2, t=(.35, .95), depth=1); wood("spider-wood-b", L, SPIDER, 149, h=.0008, blend=.7, thin=True, rmin=.0017)


def manzanita():
    """Clean, angular forks that open like a hand."""
    L = Limbs(163); t = L.add([(-.035, 0, -.014), (-.030, .003, .050), (-.012, -.003, .100)], [.0140, .0125, .0115], knots=2, wob=.004)
    def split(p, f, dirs, l, r, depth):
        for d in dirs:
            k = L.fork(p, f, d, l * L.rng.uniform(.85, 1.2), [r, r * .88, r * (.74 if depth else .42)], along=.30, bend=L.rng.normal(0, .22, 3), knots=int(depth > 1), wob=.0045, lam=.05)
            if depth > 0:
                T = np.array(d) / np.linalg.norm(d); n = 2 if L.rng.uniform() < .8 else 3; ax = L.rng.normal(size=3); ax -= T * (ax @ T); ax /= np.linalg.norm(ax); nd = [T * .85 + ax * (.75 if j == 0 else -.65 if j == 1 else .1) + np.array([0, 0, .16]) + (np.cross(T, ax) * .7 if j == 2 else 0) for j in range(n)]
                split(k, .93, nd, l * .80, r * .70, depth - 1)
    split(t, .92, [(-.55, .20, .85), (.75, -.15, .70)], .110, .0100, 3); L.fork(t, .45, (.5, -.8, .35), .085, [.0070, .0055, .0035], broken=True); wood("manzanita-branch", L, MANZA, 163, h=.0008, blend=.55)


def stump():
    """An old bog stump: hollow heart, torn rim, roots gripping the ground."""
    L = Limbs(179); t = L.add([(0, 0, -.016), (.002, .002, .050), (-.004, .000, .110), (-.010, .004, .178)], [.066, .050, .044, .040], broken=.60, knots=5, wob=.004, twist=4)
    for i, a in enumerate(np.radians([12, 62, 118, 170, 222, 268, 318])):
        d = np.array([np.cos(a), np.sin(a) * .85, 0]); l = L.rng.uniform(.105, .150); r = L.rng.uniform(.019, .028); q = [d * .018 + [0, 0, .070], d * .044 + [0, 0, .042], d * (.060 + l * .3) + [0, 0, .016], d * (.060 + l * .7) + [0, 0, .004], d * (.060 + l) + [0, 0, -.014]]
        k = L.add(q, [r * .95, r, r * .72, r * .5, r * .26], knots=1, wob=.007, lam=.05)
        if i % 2 == 0: L.fork(k, .55, d * .8 + np.array([-d[1], d[0], 0]) * L.rng.choice([-.7, .7]) + [0, 0, -.10], l * .55, [r * .5, r * .35, r * .15])
    k = L.fork(t, .60, (.80, -.25, .55), .075, [.020, .015, .010], broken=True, knots=1); wood("bogwood-stump", L, (.20, .0036, .0075, .00034, .0095, .42), 179, carve=[(-.008, .002, .165, .026, .025, .085), (.012, -.048, .062, .016, .022, .030), (-.040, -.020, .105, .012, .014, .016)])


def mopani():
    """A short, heavy root of mopani: swollen, gnarled limbs worn smooth, blunt ends and a hollow eaten under the arch."""
    L = Limbs(211); t = L.add([(-.128, .012, -.010), (-.098, .004, .030), (-.042, -.006, .066), (.022, .004, .074), (.084, .000, .044), (.136, -.010, -.004)], [.0240, .0330, .0350, .0320, .0290, .0170], broken=.35, knots=6, wob=.006, twist=7)
    k = L.fork(t, .48, (.30, .12, .92), .074, [.0270, .0220, .0125], broken=.35, knots=2, along=.35, bend=(.35, 0, .1)); L.fork(k, .50, (-.85, .30, .35), .040, [.0130, .0110, .0070], broken=.3)
    k = L.fork(t, .30, (-.20, -.90, -.18), .078, [.0260, .0210, .0120], knots=2, along=.30, bend=(-.2, 0, -.35)); L.fork(k, .45, (.85, -.35, -.10), .040, [.0120, .0095, .0060], broken=.3)
    L.fork(t, .66, (.25, .90, -.20), .074, [.0240, .0190, .0105], knots=1, along=.30, bend=(.1, 0, -.4)); L.fork(t, .80, (.55, -.72, -.05), .060, [.0200, .0160, .0100], broken=.3, knots=1, along=.35, bend=(0, 0, -.35)); L.fork(t, .14, (-.55, .75, .10), .046, [.0190, .0150, .0100], broken=.3, along=.3)
    rng = np.random.default_rng(5); pits = [(rng.uniform(-.10, .11), rng.uniform(-.035, .030), rng.uniform(.045, .105), *(rng.uniform(.0035, .0085) * np.array([1.7, 1, 1]))) for _ in range(16)]
    wood("mopani-root", L, (.34, .0026, .0105, .00012, .0042, .20), 211, blend=.85, carve=[(.018, -.012, .018, .050, .034, .030), (-.040, -.040, .070, .020, .012, .011), (.060, -.026, .066, .015, .012, .010), *pits])


def bonsai():
    """A trained tree: fused trunk strands, root flare, layered bare branches to tie moss to."""
    L = Limbs(191); path = np.array([(-.022, 0, -.012), (-.026, .002, .040), (.010, .006, .085), (.026, -.002, .130), (.004, -.006, .175), (-.012, .002, .222)]); up = np.linspace(0, 1, 6); m = []
    for j in range(3):                                       # three strands wound around each other
        a = j * 2.094 + up * 4.2; R = np.interp(up, [0, .3, 1], [.0145, .0110, .0014]); m.append(L.add(path + np.c_[np.cos(a) * R, np.sin(a) * R, np.zeros(6)], [.0158, .0126, .0100, .0072, .0046, .0020], knots=1, wob=.0025, twist=18))
    for a in np.radians([5, 55, 110, 165, 215, 262, 312]):
        d = np.array([np.cos(a), np.sin(a), 0]); l = L.rng.uniform(.055, .095); L.add([path[1] * [1, 1, 0] + d * .006 + [0, 0, .036], d * .026 + path[0] * [1, 1, 0] + [0, 0, .014], d * (.03 + l * .5) + path[0] * [1, 1, 0] + [0, 0, .004], d * (.03 + l) + path[0] * [1, 1, 0] + [0, 0, -.013]], [.0105, .0100, .0065, .0025], wob=.004)
    for f, d, l, r in [(.40, (-.95, -.12, .18), .120, .0078), (.52, (.95, .10, .22), .115, .0074), (.63, (-.35, .88, .20), .080, .0060), (.70, (-.85, -.35, .30), .088, .0056), (.60, (.40, -.88, .20), .070, .0056), (.82, (.80, -.20, .42), .078, .0048), (.88, (-.55, .25, .75), .070, .0042), (.91, (.60, .30, .70), .060, .0038), (.95, (.05, -.55, .80), .050, .0032)]:
        k = L.fork(m[int(f * 10) % 3], f, d, l, [r, r * .72, r * .45, .0016], along=.30, bend=(0, 0, .28), wob=.0065, lam=.028); L.twigs(k, 5, l * .42, r * .5, spread=.95, up=.30, t=(.35, .98), depth=2, tip=.0011, wob=.003)
    wood("bonsai-tree-wood", L, (.20, .0014, .0042, .00016, .0028, .20), 191, h=.0007, blend=.6, thin=True, rmin=.0013)


# ---------------------------------------------------------------- cholla: a woody net around a hollow core
@njit(**J)
def cholla_q(x, y, z, A, s):
    """Tube coordinates: along the axis, angle, radius, distance to the rim of the nearest window (in metres, + in wood)."""
    a = A[0]; ca, sa = np.cos(a), np.sin(a); u = x * ca + z * sa; w = -x * sa + z * ca - A[1]; y = y - .010 * np.sin(u / .075 + .6); w = w - .006 * np.sin(u / .06 + 2); r = np.sqrt(y * y + w * w); h = np.arctan2(w, y) + .11 * pn(u / .05, 0.5, 1.5, s)
    n = 8.0; p = .0235; best = 9.0; g = h * n / (2 * np.pi); k0 = np.floor(g)
    for i in range(-1, 3):
        k = k0 + i; kk = k - n * np.floor(k / n); c = u / p + kk * .381 * 2.0; j0 = np.round(c)
        for j in (j0 - 1, j0, j0 + 1):
            e = h3(int(kk), int(j), 3, s); du = (c - j) * p + (r01(e, 0) - .5) * .003; dh = (g - k - .5 + (r01(e, 10) - .5) * .16) * 2 * np.pi / n * A[2]; L = .0088 * (.72 + .5 * r01(e, 20)); W = .0036 * (.62 + .62 * r01(e, 5)); q = np.sqrt((du / L) ** 2 + (dh / W) ** 2 + 1e-9)
            best = min(best, (q - 1) * W * (1 if q < 1 else 1.0))
    return u, h, r, best


@njit(**J)
def cholla_f(x, y, z, A, s):
    u, h, r, q = cholla_q(x, y, z, A, s); R = A[2] * (1 + .05 * pn(u / .06, 3.3, 4.4, s + 1) - .16 * sstep(.6, 1.0, abs(u) / A[3])); d = abs(r - R + .0026) - .0030
    if d > .008: return d
    net = min(max(q, -.004), .008); d = smax(d, -q, .0028)                                      # windows with rounded lips
    a, b = r * np.cos(h), r * np.sin(h); d -= .0011 * sstep(.0, .003, net) * (1 - sstep(.003, .0065, net)); d += .0008 * max(0., 1 - 1.6 * abs(pn(a / .0030, b / .0030, u / .030 + q / .02, s + 5))) ** 2 + .0002 * fbm(a / .0012, b / .0012, u / .018, s + 9, 2)
    e = abs(u) - A[3] - .005 * pn(a / .006, b / .006, (1.5 if u > 0 else 7.5), s + 12) - .003 * pn(a / .002, b / .002, 2.5, s + 13); return smax(d, e, .001)


@njit(**J)
def cholla_a(x, y, z, o, A, s):
    u, h, r, q = cholla_q(x, y, z, A, s); o[0] = u; o[1] = r * np.cos(h); o[2] = r * np.sin(h); o[3] = min(q, .02); o[4] = sstep(A[2] - .0042, A[2] - .0065, r)


def cholla():
    A = np.array([np.radians(3.0), .0195, .0235, .118]); h = .00045; lo, n = grid((-.130, -.036, -.012), (.130, .036, .055), h); d = evaluate(cholla_f, lo, n, h, A, 7); d = clean(d, h); v, f = mesh(d, lo, h)
    a = at_points(cholla_a, v, 5, A, 7); at = {"cav": cavity(d, lo, h, v, (.001, .003, .008)), "q1": a[:, :3], "rim": a[:, 3], "inner": a[:, 4]}; save("cholla-wood", v, f, at, mesh(ndi.gaussian_filter(d, .8, truncate=2), lo, h, 2))


# ---------------------------------------------------------------- bamboo
@njit(**J)
def cane(x, y, z, C, s):
    """C = foot(3) axis frame(9) radius length first node spacing cut slope, id. Returns distance, along, radius, node distance."""
    x -= C[0]; y -= C[1]; z -= C[2]; u = C[3] * x + C[4] * y + C[5] * z; v = C[6] * x + C[7] * y + C[8] * z; w = C[9] * x + C[10] * y + C[11] * z; b = .0025 * np.sin(w / .11 + C[17]); u -= b; r = np.sqrt(u * u + v * v)
    R = C[12] * (1 - .16 * w / C[13]); k = (w - C[14]) / C[15]; j = np.round(k); g = (k - j) * C[15]; jf = np.floor(k); gl = (k - jf) * C[15]; side = u * np.cos(jf * 3.14 + C[17]) + v * np.sin(jf * 3.14 + C[17])
    n = np.exp(-(g / .0011) ** 2) * .0011 - np.exp(-((g + .0021) / .0009) ** 2) * .0005 + np.exp(-((g - .0026) / .0013) ** 2) * .0007      # sheath scar, groove, root ring
    gr = .055 * R * np.exp(-((side - R) / (R * .42)) ** 2) * sstep(.003, .012, gl) * (1 - sstep(C[15] - .010, C[15] - .003, gl))                                 # branch groove, alternating sides
    d = r - R - n * R / .008 + gr; inner = R * .62 - r; top = w - C[13] - C[16] * u
    if abs(g) < .0035: inner = -.002                                                                                                    # solid diaphragm at the nodes
    d = smax(d, inner, .0006); d = smax(d, top, .0005); return max(d, -w - .001), w, r / R, g


@njit(**J)
def bamboo_f(x, y, z, C, s, zmin):
    d = 9.0
    for i in range(len(C)): d = min(d, cane(x, y, z, C[i], s)[0])
    if d < .004: d += .00006 * pn(x / .0012, y / .0012, z / .03, s)
    return max(d, zmin - z)


@njit(**J)
def bamboo_a(x, y, z, o, C, s):
    m = 9.0
    for i in range(len(C)):
        d, w, r, g = cane(x, y, z, C[i], s)
        if d < m: m = d; o[0] = w; o[1] = i; o[2] = g; o[3] = r; u = C[i, 3] * (x - C[i, 0]) + C[i, 4] * (y - C[i, 1]) + C[i, 5] * (z - C[i, 2]); v = C[i, 6] * (x - C[i, 0]) + C[i, 7] * (y - C[i, 1]) + C[i, 8] * (z - C[i, 2]); o[4] = np.arctan2(v, u); o[5] = C[i, 12]; o[6] = C[i, 13] - w + C[i, 16] * u


def bamboo():
    rng = np.random.default_rng(207); C = []; h = .0006
    for x, y, R, H, lx, ly in [(-.040, .006, .0098, .385, -3.5, 1), (-.012, -.008, .0110, .440, 1.0, -1), (.017, .010, .0092, .345, 2.5, 2.5), (.043, -.004, .0085, .270, 5.5, -2), (-.066, -.010, .0076, .225, -7, -3), (.006, .034, .0082, .300, -1, 5), (-.026, .031, .0072, .195, -4.5, 6.5), (.068, .014, .0068, .160, 9, 3)]:
        ax = np.array([np.sin(np.radians(lx)), np.sin(np.radians(ly)), 1.0]); ax /= np.linalg.norm(ax); u = np.cross(ax, [rng.normal(), rng.normal(), .1]); u /= np.linalg.norm(u); C.append([x, y, -.016, *u, *np.cross(ax, u), *ax, R, H, rng.uniform(.03, .07), R * 7.6 + rng.uniform(-.006, .008), rng.choice([.05, .9, .08]), rng.uniform(0, 6)])
    C = np.array(C); lo, n = grid((-.125, -.045, -.018), (.120, .085, .440), h); d = evaluate(bamboo_f, lo, n, h, C, 207, -.014); d = clean(d, h, keep=0); v, f = mesh(d, lo, h); a = at_points(bamboo_a, v, 7, C, 207)
    at = {"cav": cavity(d, lo, h, v, (.001, .003, .008)), "along": a[:, 0], "idx": a[:, 1], "node": a[:, 2], "rad": a[:, 3], "cs": np.c_[np.cos(a[:, 4]), np.sin(a[:, 4]), a[:, 5]], "top": a[:, 6]}
    save("bamboo-canes", v, f, at, mesh(d, lo, h, 2))


WOODS = {"malaysian-driftwood-a": malaysian_a, "malaysian-driftwood-b": malaysian_b, "spider-wood-a": spider_a, "spider-wood-b": spider_b, "manzanita-branch": manzanita, "cholla-wood": cholla, "bogwood-stump": stump, "mopani-root": mopani, "bonsai-tree-wood": bonsai, "bamboo-canes": bamboo}

if __name__ == "__main__":
    for i in sys.argv[1:] or WOODS: print(i, flush=True); WOODS[i]()
