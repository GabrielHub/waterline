"""Rock sculpts. Each function writes <cache>/<id>.npz for build.py."""
import sys
import numpy as np
from core import *


def closing(d, h, r, blur):
    """Half-resolution field with every pit narrower than 2r filled in."""
    q = ndi.gaussian_filter(d, blur, truncate=2.5)[::2, ::2, ::2].copy(); H = 2 * h; w = int(r / H) + 2; s = np.pad(q, w, constant_values=1) >= 0
    c = (ndi.distance_transform_edt(ndi.distance_transform_edt(s) * H <= r) * -H + r)[w:-w, w:-w, w:-w]; return np.minimum(q, ndi.gaussian_filter(c.astype(np.float32), .9)), H


def finish(id, d, lo, h, attr_fn=None, nattr=0, names=(), args=(), relief=None, keep=1, low_step=2, low_blur=.9, extra=None, close=0.0, **meta):
    """Clean, mesh, displace by plate relief, evaluate attributes, save."""
    with Timer("clean"): d = clean(d, h, keep)
    with Timer("mesh"): v, f = mesh(d, lo, h)
    n = normals(v, f)
    cav = cavity(d, lo, h, v, (.0012, .004, .014))
    at = {"cav": cav}
    if attr_fn is not None:
        a = at_points(attr_fn, v, nattr, *args)
        for i, k in enumerate(names): at[k] = a[:, i]
    if extra: at.update(extra(v, n, cav, at))
    if close:                                                # pits narrower than 2 x close are left to the textures
        q, H = closing(d, h, close, low_blur); lv, lf = mesh(clean(q, H, keep), lo, H); np.savez(CACHE / f"{id}_field.npz", d=d.astype(np.float16), lo=lo, h=h)
    else: lv, lf = mesh(clean(ndi.gaussian_filter(d, low_blur, truncate=2.5), h, keep), lo, h, low_step)
    del d
    if relief:
        r = np.zeros(len(v), np.float32)
        for name, tile, amp in relief: r += tri_relief(plate(name), v, n, tile) * amp
        if "vein" in at: r = r * (1 - .75 * at["vein"])
        v = v + n * r[:, None]
    save(id, v, f, at, (lv, lf), **meta)


# ---------------------------------------------------------------- seiryu: karst-fluted limestone
@njit(**J)
def seiryu_vein(x, y, z, V, s):
    """Calcite: thin warped sheets that cut through the whole block, plus a hairline network."""
    wx = x + .010 * pn(x / .05, y / .05, z / .05, s + 1) + .0022 * pn(x / .011, y / .011, z / .011, s + 2)
    wy = y + .010 * pn(x / .05, y / .05, z / .05, s + 3) + .0022 * pn(x / .011, y / .011, z / .011, s + 4)
    wz = z + .010 * pn(x / .05, y / .05, z / .05, s + 5)
    t = 0.0
    for i in range(len(V)):
        q = abs(V[i, 0] * wx + V[i, 1] * wy + V[i, 2] * wz - V[i, 3])
        w = V[i, 4] * max(0.0, .55 + 1.3 * pn(wx / .035 + i * 7.3, wy / .035, wz / .035, s + 9))
        if w > 1e-5: t = max(t, 1 - sstep(w * .55, w * 1.15, q))
    f1, f2, hid = worley(wx / .032, wy / .032, wz / .032, s + 20)
    m = sstep(-.1, .35, pn(x / .045, y / .045, z / .045, s + 21))
    t = max(t, m * .75 * (1 - sstep(.012, .04, f2 - f1)))
    return t


@njit(**J)
def seiryu_f(x, y, z, P, O, V, R, s, rough):
    wx = x + .010 * fbm(x / .06, y / .06, z / .06, s, 2); wy = y + .010 * fbm(x / .06, y / .06, z / .06, s + 5, 2)
    wz = z + .007 * fbm(x / .06, y / .06, z / .06, s + 11, 2)
    d = polys(wx, wy, wz, P, O, .004, .022)
    if d > .012 or d < -.035: return d
    # Flutes and scallops: water dissolves bowls whose rims stay as knife edges. Stretched along the bedding dip.
    a = R[0, 0] * x + R[0, 1] * y + R[0, 2] * z; b = R[1, 0] * x + R[1, 1] * y + R[1, 2] * z; c = R[2, 0] * x + R[2, 1] * y + R[2, 2] * z
    a += .006 * pn(x / .03, y / .03, z / .03, s + 30); b += .006 * pn(x / .03, y / .03, z / .03, s + 31)
    m = sstep(-.45, .35, pn(x / .07, y / .07, z / .07, s + 40))
    f1, f2, hid = worley(a / .030, b / .030, c / .062, s + 50)
    d += rough * .0125 * m * (1 - min(1.0, f1 * 1.15) ** 2) * (.5 + r01(hid, 3))
    f1, f2, hid = worley(a / .0125, b / .0125, c / .024, s + 51)
    m2 = sstep(-.5, .4, pn(x / .04, y / .04, z / .04, s + 41))
    d += rough * .0060 * m2 * (1 - min(1.0, f1 * 1.15) ** 2) * (.4 + 1.2 * r01(hid, 3))
    f1, f2, hid = worley(a / .0052, b / .0052, c / .0085, s + 52)
    d += rough * .0011 * m2 * (1 - min(1.0, f1 * 1.1) ** 2)
    # Solution slots along joints, fading in and out.
    q = abs(pn(a / .05, b / .05, c / .16, s + 60)); w = sstep(.05, .5, pn(x / .05, y / .05, z / .05, s + 61))
    d += .011 * w * (1 - sstep(.0, .075, q))
    # Pin holes.
    f1, f2, hid = worley(x / .016, y / .016, z / .016, s + 70)
    if r01(hid, 5) > .70: d = smax(d, (.07 + .11 * r01(hid, 9) - f1) * .016, .0012)
    d += .00045 * fbm(x / .007, y / .007, z / .007, s + 80, 3)
    v = seiryu_vein(x, y, z, V, s)
    return d - .0002 * v


@njit(**J)
def seiryu_a(x, y, z, o, V, s):
    o[0] = seiryu_vein(x, y, z, V, s)
    o[1] = fbm(x / .05, y / .05, z / .05, s + 90, 3)


def seiryu(id, seed, chunks, lo, hi, dip=(20, 15), rough=1.0, h=.00055):
    rng = np.random.default_rng(seed)
    P, O = pack([chunk(rng, c, s, n, lean, (.7, 1.0)) for c, s, n, lean in chunks])
    V = []
    for i in range(9):
        n = rng.normal(size=3); n[2] *= .6; n /= np.linalg.norm(n); c = rng.uniform(lo, hi) * [.7, .7, .8]
        V.append([*n, n @ c, rng.choice([.0004, .0006, .0009, .0018], p=[.35, .3, .25, .1])])
    ax, ay = np.radians(dip); Rx = np.array([[1, 0, 0], [0, np.cos(ax), -np.sin(ax)], [0, np.sin(ax), np.cos(ax)]])
    Ry = np.array([[np.cos(ay), 0, np.sin(ay)], [0, 1, 0], [-np.sin(ay), 0, np.cos(ay)]]); R = Rx @ Ry
    lo, n = grid(lo, hi, h); V = np.array(V)
    with Timer("field"): d = evaluate(seiryu_f, lo, n, h, P, O, V, R, seed, rough)
    finish(id, d, lo, h, seiryu_a, 2, ("vein", "tone"), (V, seed), [("seiryu-stone", .15, .0008)], close=.0030)


# ---------------------------------------------------------------- pitted rocks: ohko, lava, holey limestone
@njit(**J)
def pits(d, x, y, z, s, size, prob, r0, r1, k, ax, stretch):
    """Subtract a field of random cavities. `ax` is the long axis of the holes."""
    t = x * ax[0] + y * ax[1] + z * ax[2]; q = t * (1 / stretch - 1)
    f1, f2, hid = worley((x + ax[0] * q) / size, (y + ax[1] * q) / size, (z + ax[2] * q) / size, s)
    if r01(hid, 4) > prob: return d
    return smax(d, (r0 + (r1 - r0) * r01(hid, 12) - f1) * size, k)


@njit(**J)
def dragon_f(x, y, z, P, O, ax, s):
    wx = x + .012 * fbm(x / .06, y / .06, z / .06, s, 2); wy = y + .012 * fbm(x / .06, y / .06, z / .06, s + 5, 2); wz = z + .008 * fbm(x / .06, y / .06, z / .06, s + 11, 2)
    d = polys(wx, wy, wz, P, O, .012, .02)
    if d > .012 or d < -.035: return d
    ux = x + .005 * fbm(x / .022, y / .022, z / .022, s + 20, 3); uy = y + .005 * fbm(x / .022, y / .022, z / .022, s + 24, 3); uz = z + .005 * fbm(x / .022, y / .022, z / .022, s + 28, 3)
    t = x * ax[0] + y * ax[1] + z * ax[2]
    f1, f2, hid = worley((ux - ax[0] * t * .55) / .026, (uy - ax[1] * t * .55) / .026, (uz - ax[2] * t * .55) / .026, s + 30)
    d += .0085 * (1 - min(1.0, f1 * 1.1) ** 2) * (.3 + r01(hid, 3))                        # scaly folds
    e = d
    d = pits(d, ux, uy, uz, s + 40, .040, .60, .28, .42, .0045, ax, 1.8)                    # big scoops
    d = pits(d, ux, uy, uz, s + 41, .021, .66, .27, .46, .0024, ax, 1.6)
    d = pits(d, ux, uy, uz, s + 42, .0105, .46, .24, .47, .0013, ax, 1.4)
    d = pits(d, ux, uy, uz, s + 43, .0052, .26, .22, .46, .0007, ax, 1.2)
    k = 1 - .75 * sstep(.0008, .006, d - e); r = ridged(ux / .015, uy / .015, uz / .015, s + 50, 3)                      # the insides stay smooth, as washed clay does
    return d + k * (-.0013 * r + .0005 * fbm(x / .005, y / .005, z / .005, s + 60, 3))


@njit(**J)
def tone_a(x, y, z, o, s):
    o[0] = fbm(x / .05, y / .05, z / .05, s + 90, 3); o[1] = fbm(x / .018, y / .018, z / .018, s + 95, 3)


def dragon(id, seed, chunks, lo, hi, ax=(.15, .1, .98), h=.0006):
    rng = np.random.default_rng(seed); P, O = pack([chunk(rng, c, s, n, lean, (.72, 1.0)) for c, s, n, lean in chunks])
    ax = np.array(ax) / np.linalg.norm(ax); lo, n = grid(lo, hi, h)
    with Timer("field"): d = evaluate(dragon_f, lo, n, h, P, O, ax, seed)
    finish(id, d, lo, h, tone_a, 2, ("tone", "tone2"), (seed,), [("dragon-stone", .11, .0006)], low_blur=1.4, close=.0036)


@njit(**J)
def lava_f(x, y, z, P, O, ax, s):
    wx = x + .012 * fbm(x / .045, y / .045, z / .045, s, 3); wy = y + .012 * fbm(x / .045, y / .045, z / .045, s + 5, 3); wz = z + .012 * fbm(x / .045, y / .045, z / .045, s + 11, 3)
    d = polys(wx, wy, wz, P, O, .005, .012)
    if d > .012 or d < -.02: return d
    d += .0022 * fbm(x / .011, y / .011, z / .011, s + 20, 3)
    ux = x + .0016 * pn(x / .006, y / .006, z / .006, s + 21); uy = y + .0016 * pn(x / .006, y / .006, z / .006, s + 22); uz = z + .0016 * pn(x / .006, y / .006, z / .006, s + 23)
    d = pits(d, ux, uy, uz, s + 30, .021, .42, .20, .40, .0009, ax, 1.4)
    d = pits(d, ux, uy, uz, s + 31, .0105, .62, .24, .46, .0007, ax, 1.25)
    d = pits(d, ux, uy, uz, s + 32, .0055, .80, .26, .50, .0005, ax, 1.1)
    d = pits(d, ux, uy, uz, s + 33, .0030, .72, .28, .50, .0004, ax, 1.0)
    return d


def lava(id, seed, chunks, lo, hi, h=.0005):
    rng = np.random.default_rng(seed); P, O = pack([chunk(rng, c, s, n, lean, (.72, 1.0)) for c, s, n, lean in chunks])
    ax = np.array([.8, .2, .55]); ax /= np.linalg.norm(ax); lo, n = grid(lo, hi, h)
    with Timer("field"): d = evaluate(lava_f, lo, n, h, P, O, ax, seed)
    finish(id, d, lo, h, tone_a, 2, ("tone", "tone2"), (seed,), [("lava-rock", .09, .00035)], low_blur=1.6, close=.0060)


@njit(**J)
def holey_f(x, y, z, P, O, ax, s):
    wx = x + .012 * fbm(x / .07, y / .07, z / .07, s, 2); wy = y + .012 * fbm(x / .07, y / .07, z / .07, s + 5, 2); wz = z + .010 * fbm(x / .07, y / .07, z / .07, s + 11, 2)
    d = polys(wx, wy, wz, P, O, .022, .03)
    if d > .012 or d < -.06: return d
    ux = x + .007 * fbm(x / .035, y / .035, z / .035, s + 20, 2); uy = y + .007 * fbm(x / .035, y / .035, z / .035, s + 24, 2); uz = z + .007 * fbm(x / .035, y / .035, z / .035, s + 28, 2)
    d = pits(d, ux, uy, uz, s + 40, .052, .72, .30, .47, .009, ax, 1.25)
    d = pits(d, ux, uy, uz, s + 41, .027, .52, .26, .46, .005, ax, 1.2)
    d = pits(d, ux, uy, uz, s + 42, .012, .40, .24, .46, .0026, ax, 1.1)
    f1, f2, hid = worley(ux / .013, uy / .013, uz / .013, s + 44); d += .0016 * (1 - min(1.0, f1 * 1.1) ** 2)
    return d + .0005 * fbm(x / .006, y / .006, z / .006, s + 60, 3)


def holey(id, seed, chunks, lo, hi, h=.0006):
    rng = np.random.default_rng(seed); P, O = pack([chunk(rng, c, s, n, lean, (.8, 1.0)) for c, s, n, lean in chunks])
    ax = np.array([.5, .75, .35]); ax /= np.linalg.norm(ax); lo, n = grid(lo, hi, h)
    with Timer("field"): d = evaluate(holey_f, lo, n, h, P, O, ax, seed)
    finish(id, d, lo, h, tone_a, 2, ("tone", "tone2"), (seed,), [("holey-limestone", .16, .0004)], low_blur=1.4, close=.0044)


# ---------------------------------------------------------------- slate: cleavage laminae with stepped, splintered edges
@njit(**J)
def slab(x, y, z, S, E, a, b, s):
    """One cleaved slab. S = centre(3) rotation(9) half thickness, lamina height; E[a:b] = outline edges (nx, ny, d)."""
    x -= S[0]; y -= S[1]; z -= S[2]
    u = S[3] * x + S[4] * y + S[5] * z; v = S[6] * x + S[7] * y + S[8] * z; w = S[9] * x + S[10] * y + S[11] * z
    t, hl = S[12], S[13]
    if abs(w) > t + .012: return abs(w) - t
    w1 = w + .0011 * fbm(u / .04, v / .04, w / .04, s + 1, 2); lam = np.floor(w1 / hl); fr = w1 / hl - lam; il = int(lam)
    n = .0045 * fbm(u / .030, v / .030, il * 3.7, s + 3, 3) + .0012 * fbm(u / .006, v / .006, il * 5.1, s + 9, 2)      # every lamina breaks elsewhere
    lam2 = np.floor(w1 / (hl * 3.6)); n += .0075 * pn(u / .05, v / .05, lam2 * 9.3, s + 5)
    d = -9.0
    for i in range(a, b): d = max(d, E[i, 0] * u + E[i, 1] * v - E[i, 2])
    d += n + .0007 * (1 - sstep(0., .16, min(fr, 1 - fr)))
    # Faces: flakes that came off leave plateaus one or more laminae deep.
    q = np.floor(3.4 * (.5 + .75 * fbm(u / .055, v / .055, (1.0 if w > 0 else 2.0) * 5.5, s + 12, 3)))
    q = max(0.0, q); top = t - q * hl * .8 - .0005 * ridged(u / .02, v / .006, w / .02, s + 15, 3)
    return max(d, abs(w) - top)


@njit(**J)
def slate_f(x, y, z, S, E, O, s):
    d = 9.0
    for i in range(len(S)): d = min(d, slab(x, y, z, S[i], E, O[i], O[i + 1], s + i * 31))
    return d


@njit(**J)
def slate_a(x, y, z, o, S, E, O, s):
    m = 9.0; k = 0
    for i in range(len(S)):
        q = slab(x, y, z, S[i], E, O[i], O[i + 1], s + i * 31)
        if q < m: m = q; k = i
    A = S[k]; x -= A[0]; y -= A[1]; z -= A[2]
    o[0] = A[3] * x + A[4] * y + A[5] * z; o[1] = A[6] * x + A[7] * y + A[8] * z; o[2] = A[9] * x + A[10] * y + A[11] * z
    o[3] = r01(h3(k, 3, 7, s), 4); o[4] = fbm(x / .05, y / .05, z / .05, s + 90, 3)


def euler(rx, ry, rz):
    a, b, c = np.radians([rx, ry, rz]); X = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    Y = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]]); Z = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    return Z @ Y @ X


def outline(pts):
    """Edges of a convex counter-clockwise polygon as half planes."""
    p = np.asarray(pts, float); e = np.roll(p, -1, 0) - p; n = np.c_[e[:, 1], -e[:, 0]]; n /= np.linalg.norm(n, axis=1)[:, None]
    return np.c_[n, (n * p).sum(1)]


def slate(id, seed, slabs, lo, hi, h=.0005, keep=1):
    S = np.array([[*c, *R.T.ravel(), t, hl] for c, R, t, hl, _ in slabs]); E, O = pack([outline(p) for *_, p in slabs]); lo, n = grid(lo, hi, h)
    with Timer("field"): d = evaluate(slate_f, lo, n, h, S, E, O, seed)
    finish(id, d, lo, h, slate_a, 5, ("lu", "lv", "lw", "rnd", "tone"), (S, E, O, seed), [("slate", .13, .00045)], keep=keep)


def slate_stack():
    rng = np.random.default_rng(5); z = -.012; out = []
    for i in range(8):
        k = 1 - i * .058; t = rng.uniform(.0055, .0095); a, b = .098 * k * rng.uniform(.92, 1.08), .066 * k * rng.uniform(.9, 1.1)
        th = np.sort(rng.uniform(0, 2 * np.pi, 7) * .35 + np.arange(7) * 2 * np.pi / 7 * .95); pts = np.c_[a * np.cos(th), b * np.sin(th)] * rng.uniform(.9, 1.12, (7, 1))
        from scipy.spatial import ConvexHull
        pts = pts[ConvexHull(pts).vertices]; z += t
        out.append(((rng.uniform(-.011, .011), rng.uniform(-.008, .008), z), euler(rng.uniform(-2.2, 2.2), rng.uniform(-2.5, 2.5), rng.uniform(-24, 24) + (180 if i % 2 else 0)), t, rng.uniform(.0013, .0024), pts)); z += t - .0012
    return out


def slate_shard():
    up = lambda lean, yaw, tilt=0: euler(0, 0, yaw) @ euler(90 + lean, 0, 0) @ euler(0, 0, tilt)
    return [((0, 0, .10), up(7, 14, 4), .0125, .0021, [(-.052, -.13), (.050, -.13), (.056, -.02), (.044, .10), (.010, .195), (-.012, .17), (-.046, .05)]),
            ((-.052, -.018, .045), up(15, -20, 14), .0085, .0018, [(-.036, -.08), (.036, -.08), (.040, .0), (.020, .085), (-.004, .118), (-.034, .03)]),
            ((.058, -.022, .02), up(-12, 34, -18), .0075, .0016, [(-.030, -.05), (.030, -.05), (.032, .015), (.006, .072), (-.024, .03)]),
            ((.012, .030, .05), up(-9, 4, -7), .0095, .0019, [(-.044, -.09), (.044, -.09), (.042, .02), (.022, .10), (-.03, .07)])]


# ---------------------------------------------------------------- water-worn stones
@njit(**J)
def pebble_f(x, y, z, A, s):
    k = min(A[0], A[1], A[2]); w = .10 * k; f = 1.3 * k
    x += w * pn(x / f, y / f, z / f, s); y += w * pn(x / f, y / f, z / f, s + 1); z += w * pn(x / f, y / f, z / f, s + 2)
    r = (abs(x / A[0]) ** A[3] + abs(y / A[1]) ** A[3] + abs(z / A[2]) ** A[3]) ** (1 / A[3])
    d = (r - 1) * k
    if abs(d) > .006: return d
    d += k * .035 * fbm(x / k, y / k, z / k, s + 5, 2)
    f1, f2, hid = worley(x / .0032, y / .0032, z / .0032, s + 8)
    return d + .00010 * fbm(x / .003, y / .003, z / .003, s + 9, 2) + (.00016 * (1 - sstep(.1, .30, f1)) if r01(hid, 3) > .93 else 0.0)


def drop(shapes, rng, cell=.0012, R=.12, tries=160, sink=.16, flat=14, spread=1.0):
    """Settle pieces one by one: many random poses, keep the one that lies lowest and closest to the middle.
    shapes: list of (points, flat axis is z). Returns rotation and offset per piece."""
    n = int(2 * (R + max(np.linalg.norm(p, axis=1).max() for p in shapes)) / cell) + 4; top = np.full((n, n), 0.0); out = []
    def maps(p):
        ij = np.floor((p[:, :2] + 0) / cell).astype(int); mn = ij.min(0); ij -= mn; w = ij.max(0) + 1; f = ij[:, 0] * w[1] + ij[:, 1]
        lo = np.full(w.prod(), 9.0); np.minimum.at(lo, f, p[:, 2]); hi = np.full(w.prod(), -9.0); np.maximum.at(hi, f, p[:, 2]); return mn, lo.reshape(w), hi.reshape(w)
    for i, p in enumerate(shapes):
        best = None; ht = np.ptp(p[:, 2])
        for t in range(tries):
            Q = euler(rng.normal(0, flat), rng.normal(0, flat), rng.uniform(0, 360)); q = p @ Q.T; mn, lo, hi = maps(q); w = lo.shape
            a = rng.uniform(0, 2 * np.pi); r = R * .8 * np.sqrt(rng.uniform()) * spread; c = (np.array([np.cos(a), np.sin(a) * .8]) * r / cell + n / 2 + mn).astype(int)
            if (c < 0).any() or c[0] + w[0] >= n or c[1] + w[1] >= n: continue
            T = top[c[0]:c[0] + w[0], c[1]:c[1] + w[1]]; ok = lo < 8; g = (T - lo)[ok]; base = T[ok].max() <= 0; z = g.max() - (sink * ht if base else .0008)
            sup = np.mean(g > g.max() - .0035)                                                  # contact area
            cost = z + (-lo[ok].min()) * 0 + .30 * r - .02 * sup + (0 if base else .35 * ht)
            if best is None or cost < best[0]: best = (cost, Q, np.array([(c[0] - mn[0] - n / 2) * cell, (c[1] - mn[1] - n / 2) * cell, z]), c, w, hi + z, ok)
        if best is None: out.append(None); continue
        _, Q, o, c, w, hi, ok = best; T = top[c[0]:c[0] + w[0], c[1]:c[1] + w[1]]; T[ok] = np.maximum(T[ok], hi[ok]); out.append((Q, o))
    return out


def join(parts):
    """Concatenate (v, f, attrs) pieces."""
    v = np.concatenate([p[0] for p in parts]); o = np.cumsum([0] + [len(p[0]) for p in parts]); f = np.concatenate([p[1] + o[i] for i, p in enumerate(parts)])
    return v, f, {k: np.concatenate([p[2][k] for p in parts]) for k in parts[0][2]}


def river_stones(id="river-stones", seed=21):
    rng = np.random.default_rng(seed); sizes = [.043, .037, .033, .029, .027, .024, .022, .020, .018, .017, .015, .014, .013, .012, .011]; hi, low = [], []
    for i, a in enumerate(sizes):
        A = np.array([a, a * rng.uniform(.68, .9), a * rng.uniform(.46, .66), rng.uniform(2.05, 2.5)]); h = max(a / 75, .00028); m = A[:3] * 1.25 + .002
        lo, n = grid(-m, m, h); d = clean(evaluate(pebble_f, lo, n, h, A, seed + i * 13), h); v, f = mesh(d, lo, h); cav = cavity(d, lo, h, v, (.0008, .002, .006)); lv, lf = mesh(d, lo, h, 3)
        hi.append((v, f, {"cav": cav, "loc": v.copy(), "rnd": np.full(len(v), (i * .381966 + .13) % 1), "idx": np.full(len(v), i)})); low.append((lv, lf, {}))
    pose = drop([l[0] for l in low], rng, R=.115)
    keep = [i for i, q in enumerate(pose) if q]; mv = lambda v, q: (v @ q[0].T + q[1]).astype(np.float32)
    hi = [(mv(hi[i][0], pose[i]), *hi[i][1:]) for i in keep]; low = [(mv(low[i][0], pose[i]), *low[i][1:]) for i in keep]
    v, f, at = join(hi); lv, lf, _ = join(low)
    save(id, v, f, at, (lv, lf))


@njit(**J)
def boulder_f(x, y, z, P, O, s):
    wx = x + .012 * fbm(x / .11, y / .11, z / .11, s, 2); wy = y + .012 * fbm(x / .11, y / .11, z / .11, s + 5, 2); wz = z + .010 * fbm(x / .11, y / .11, z / .11, s + 11, 2)
    d = polys(wx, wy, wz, P, O, .055, .03)
    if abs(d) > .012: return d
    f1, f2, hid = worley(x / .045, y / .045, z / .045, s + 20)
    if r01(hid, 3) > .55: d += .0030 * (1 - sstep(.1, .55, f1))                                  # old percussion scars, worn smooth
    q = abs(x * .35 + y * .2 + z * .9 - .06 + .006 * fbm(x / .06, y / .06, z / .06, s + 30, 3)); d += .0022 * (1 - sstep(.0002, .0022, q)) * sstep(-.1, .4, pn(x / .05, y / .05, z / .05, s + 31))
    f1, f2, hid = worley(x / .0055, y / .0055, z / .0055, s + 40)
    if r01(hid, 3) > .7: d += .0007 * (1 - sstep(.1, .42, f1))
    return d + .0005 * fbm(x / .010, y / .010, z / .010, s + 41, 4)


def boulder():
    rng = np.random.default_rng(31); P, O = pack([chunk(rng, (0, 0, .052), (.125, .088, .078), 12, (6, 3), (.80, 1.0))]); h = .0006; lo, n = grid((-.15, -.115, -.018), (.15, .115, .15), h)
    d = evaluate(boulder_f, lo, n, h, P, O, 31); finish("river-boulder", d, lo, h, tone_a, 2, ("tone", "tone2"), (31,))


# ---------------------------------------------------------------- petrified wood: splintered columns, rings, silica
@njit(**J)
def pet_c(x, y, z, A, s):
    """Grain frame: a, b across and c along the trunk, plus the ring radius measured from the lost pith."""
    a = A[0] * x + A[1] * y + A[2] * z; b = A[3] * x + A[4] * y + A[5] * z; c = A[6] * x + A[7] * y + A[8] * z
    a += .004 * pn(a / .05, b / .05, c / .09, s + 1); b += .004 * pn(a / .05, b / .05, c / .09, s + 2)
    r = np.sqrt((a + .055) ** 2 + (b - .035) ** 2) + .0035 * fbm(a / .035, b / .035, c / .10, s + 3, 3)
    return a, b, c, r


@njit(**J)
def pet_f(x, y, z, P, O, A, s):
    d = polys(x + .004 * pn(x / .05, y / .05, z / .05, s), y + .004 * pn(x / .05, y / .05, z / .05, s + 1), z, P, O, .003, .008)
    if d > .012 or d < -.03: return d
    a, b, c, r = pet_c(x, y, z, A, s)
    f1, f2, hid = worley(a / .016, b / .016, c / .085, s + 10); d += .0085 * (r01(hid, 4) - .25)
    f1, f2, hid = worley(a / .0065, b / .0065, c / .040, s + 11); d += .0032 * (r01(hid, 4) - .3)
    f1, f2, hid = worley(a / .0024, b / .0024, c / .017, s + 12); d += .0011 * (r01(hid, 4) - .3) + .0004 * (1 - sstep(0., .1, f2 - f1))
    q = abs(pn(a / .03, b / .03, c / .11, s + 20)); d += .004 * (1 - sstep(0., .06, q)) * sstep(0., .4, pn(x / .06, y / .06, z / .06, s + 21))
    return d + .00009 * np.sin(r / .0016) + .0003 * fbm(a / .0016, b / .0016, c / .018, s + 30, 3)


@njit(**J)
def pet_a(x, y, z, o, A, s):
    a, b, c, r = pet_c(x, y, z, A, s); o[0] = r; o[1] = c; o[2] = np.arctan2(b - .035, a + .055); o[3] = fbm(a / .03, b / .03, c / .08, s + 40, 3)
    f1, f2, hid = worley(a / .0065, b / .0065, c / .040, s + 11); o[4] = r01(hid, 14)
    q = abs(pn(a / .03, b / .03, c / .11, s + 20)); o[5] = (1 - sstep(.0, .10, q))


def petrified():
    rng = np.random.default_rng(44); h = .0005; A = euler(9, -13, 25).T.ravel()
    P, O = pack([chunk(rng, (0, 0, .085), (.062, .050, .125), 13, (12, -4), (.74, 1.0)), chunk(rng, (.050, -.012, .035), (.040, .038, .070), 12, (-6, 6), (.74, 1.0))])
    lo, n = grid((-.10, -.085, -.02), (.12, .085, .235), h); d = evaluate(pet_f, lo, n, h, P, O, A, 44)
    d = ndi.gaussian_filter(np.clip(d, -3 * h, 3 * h), 1.3, truncate=2.5)               # splinters step abruptly; without this their walls show voxel stairs
    finish("petrified-wood-a", d, lo, h, pet_a, 6, ("ring", "along", "ang", "tone", "rnd", "crack"), (A, 44))


# ---------------------------------------------------------------- sandstone: beds that weather at different rates
@njit(**J)
def strata(x, y, z, s): return z + .045 * x - .02 * y + .005 * fbm(x / .11, y / .11, z / .11, s + 1, 2) + .0012 * pn(x / .02, y / .02, z / .02, s + 2)


@njit(**J)
def sand_f(x, y, z, P, O, s):
    wx = x + .010 * fbm(x / .06, y / .06, z / .09, s, 3); wy = y + .010 * fbm(x / .06, y / .06, z / .09, s + 5, 3)
    d = polys(wx, wy, z + .003 * pn(x / .06, y / .06, z / .06, s + 7), P, O, .007, .006)
    if d > .02 or d < -.03: return d
    t = strata(x, y, z, s); hard = .0
    for sz, am, k in ((.017, .0085, 0), (.0062, .0042, 1), (.0021, .0014, 2)):
        i = np.floor(t / sz + .35 * pn(t / sz, 3.3, .5, s + 9 + k)); fr = t / sz - i; e = r01(h3(int(i), k, 1, s), 4)
        e2 = r01(h3(int(i) + 1, k, 1, s), 4); hard += am * (mix(e, e2, sstep(.62, 1.0, fr)) - .35)
    d += hard * (.55 + .9 * sstep(-.4, .5, pn(x / .05, y / .05, z / .05, s + 20)))
    f1, f2, hid = worley(x / .03, y / .03, t / .011, s + 25); d += .0028 * (1 - min(1.0, f1 * 1.1) ** 2)
    q = abs(pn(x / .06, y / .06, z / .18, s + 30)); d += .007 * (1 - sstep(0., .05, q)) * sstep(.05, .4, pn(x / .07, y / .07, z / .07, s + 31))
    return d + .0007 * fbm(x / .006, y / .006, t / .0035, s + 40, 3)


@njit(**J)
def sand_a(x, y, z, o, s):
    o[0] = strata(x, y, z, s); o[1] = fbm(x / .05, y / .05, z / .05, s + 90, 3)


def sandstone():
    rng = np.random.default_rng(52); h = .00065
    P, O = pack([chunk(rng, (.005, .012, .022), (.115, .066, .050), 12, (0, 0), (.8, 1.0)), chunk(rng, (-.018, .004, .062), (.130, .080, .026), 12, (0, 0), (.82, 1.0)), chunk(rng, (.018, -.006, .092), (.152, .092, .026), 13, (0, 0), (.82, 1.0)),
                 chunk(rng, (-.050, .022, .112), (.090, .062, .026), 12, (0, 0), (.82, 1.0))])
    lo, n = grid((-.18, -.12, -.02), (.19, .12, .155), h); d = evaluate(sand_f, lo, n, h, P, O, 52)
    finish("sandstone-ledge", d, lo, h, sand_a, 2, ("bed", "tone"), (52,), [("sandstone", .16, .0010)])


# ---------------------------------------------------------------- quartz: a druse of hexagonal prisms on milky matrix
@njit(**J)
def crystal(x, y, z, C):
    """C = base(3) frame(9) radius length, six face offsets, six tip offsets. Returns distance and 0..1 along the axis."""
    x -= C[0]; y -= C[1]; z -= C[2]; w = C[9] * x + C[10] * y + C[11] * z; R, L = C[12], C[13]
    if w < -.03 or w > L + .01: return 9.0, 0.0
    u = C[3] * x + C[4] * y + C[5] * z; v = C[6] * x + C[7] * y + C[8] * z
    if u * u + v * v > (R * 1.7) ** 2: return 9.0, 0.0
    d = -9.0; tw = R * (1 - .10 * w / L)
    for i in range(6):
        a = i * np.pi / 3; q = u * np.cos(a) + v * np.sin(a); st = .00007 * pn(w / .0011, i * 3.7, C[0] * 90, 7) * sstep(-.2, .7, pn(w / .012, i * 1.9, C[1] * 90, 8))   # growth striations on the prism faces
        d = max(d, q - tw * C[14 + i] + st); d = max(d, (q * .787 + (w - L) * .617) - R * .30 * C[20 + i] + R * .30)
    return d, w / L


@njit(**J)
def quartz_f(x, y, z, P, O, C, s):
    wx = x + .006 * fbm(x / .04, y / .04, z / .04, s, 3); wy = y + .006 * fbm(x / .04, y / .04, z / .04, s + 5, 3); wz = z + .006 * fbm(x / .04, y / .04, z / .04, s + 11, 3)
    d = polys(wx, wy, wz, P, O, .003, .01)
    if d < .012:
        f1, f2, hid = worley(x / .018, y / .018, z / .018, s + 20); d += .0045 * (1 - min(1.0, f1 * 1.1) ** 2) - .001
        f1, f2, hid = worley(x / .0065, y / .0065, z / .0065, s + 21); d += .0016 * (1 - min(1.0, f1 * 1.2)) * (r01(hid, 4) - 1.1)      # sugary quartz grains
    for i in range(len(C)):
        q, w = crystal(x, y, z, C[i]); d = min(d, q)
    return d


@njit(**J)
def quartz_a(x, y, z, o, P, O, C, s):
    m = .0012; o[0] = 0; o[1] = 0
    for i in range(len(C)):
        q, w = crystal(x, y, z, C[i])
        if q < m: m = q; o[0] = max(.02, min(1.0, w)); o[1] = r01(h3(i, 5, 9, s), 4); o[3] = C[i, 12]
    o[2] = fbm(x / .03, y / .03, z / .03, s + 90, 4)


def quartz():
    rng = np.random.default_rng(63); h = .0005; P, O = pack([chunk(rng, (0, 0, .018), (.078, .058, .036), 14, (0, 0), (.76, 1.0)), chunk(rng, (-.032, .012, .032), (.045, .040, .036), 12, (6, 0), (.76, 1.0))]); C = []
    main = [((-.012, .006, .030), (-10, 4), .0170, .112), ((.024, .000, .024), (20, -4), .0130, .086), ((-.044, .002, .030), (-30, -6), .0115, .072), ((.004, -.024, .022), (6, -30), .0105, .064), ((.052, -.006, .016), (44, -12), .0085, .056),
            ((-.024, .030, .034), (-16, 24), .0105, .074), ((.020, .028, .026), (18, 28), .0090, .060), ((-.060, -.010, .020), (-52, -18), .0075, .048), ((.040, .022, .020), (36, 26), .0070, .046), ((-.022, -.030, .022), (-20, -40), .0080, .046)]
    for i in range(74):
        a = rng.uniform(0, 2 * np.pi); r = rng.uniform(.015, .062); c = np.array([np.cos(a) * r, np.sin(a) * r * .75, .026 - r * .18]); main.append((c, (np.degrees(np.sin(1.0) * c[0] * 14) + rng.normal(0, 10), np.degrees(c[1] * 13) + rng.normal(0, 10)), rng.uniform(.0020, .0062) * (1 if i % 3 else .7), rng.uniform(.012, .036)))
    for c, (lx, ly), R, L in main:
        ax = np.array([np.sin(np.radians(lx)), np.sin(np.radians(ly)), np.cos(np.radians(lx)) * np.cos(np.radians(ly))]); ax /= np.linalg.norm(ax); u = np.cross(ax, [.3, .9, .1]); u /= np.linalg.norm(u); v = np.cross(ax, u); t = rng.uniform(0, 1)
        u, v = u * np.cos(t) + v * np.sin(t), v * np.cos(t) - u * np.sin(t); tip = rng.uniform(.0, 1.0, 6); tip[rng.integers(6)] -= 1.6
        C.append([*c, *u, *v, *ax, R, L, *rng.uniform(.80, 1.0, 6), *tip])
    C = np.array(C); lo, n = grid((-.125, -.09, -.02), (.125, .095, .155), h); d = evaluate(quartz_f, lo, n, h, P, O, C, 63)
    finish("quartz-a", d, lo, h, quartz_a, 4, ("prism", "rnd", "tone", "rad"), (P, O, C, 63))


ROCKS = {
    # A leaning peak with two shoulders: the classic main stone.
    "seiryu-a": lambda: seiryu("seiryu-a", 11, [
        ((-.005, .004, .085), (.062, .05, .135), 16, (13, -4)), ((.052, .008, .035), (.066, .052, .078), 14, (-10, 5)),
        ((-.052, -.012, .022), (.062, .05, .062), 13, (16, 0))], (-.15, -.09, -.018), (.16, .09, .26)),
    # A long low ridge that climbs to one side.
    "seiryu-b": lambda: seiryu("seiryu-b", 27, [
        ((-.060, 0, .040), (.090, .055, .085), 15, (22, 0)), ((.045, .005, .025), (.095, .056, .058), 15, (18, 4)),
        ((.110, -.004, .010), (.055, .044, .036), 12, (10, 0))], (-.175, -.085, -.018), (.185, .085, .165), (15, -35), h=.0006),
    # Small companion stone.
    "seiryu-c": lambda: seiryu("seiryu-c", 35, [((0, 0, .030), (.056, .044, .056), 14, (-14, 4)), ((.034, .006, .014), (.040, .034, .032), 12, (8, 0))],
        (-.08, -.065, -.014), (.09, .065, .105), (30, 10), h=.0004),
    "dragon-a": lambda: dragon("dragon-a", 41, [((0, 0, .085), (.060, .050, .145), 14, (8, -5)), ((.042, -.006, .030), (.052, .046, .075), 13, (-10, 6))], (-.115, -.09, -.018), (.125, .09, .27)),
    "dragon-b": lambda: dragon("dragon-b", 58, [((-.040, 0, .040), (.082, .056, .070), 14, (14, 0)), ((.058, .006, .022), (.066, .050, .045), 13, (-6, 3))], (-.15, -.09, -.018), (.155, .09, .145), (.75, .1, .62)),
    "lava-a": lambda: lava("lava-a", 71, [((0, 0, .055), (.068, .056, .092), 14, (10, 4)), ((-.048, -.008, .022), (.044, .042, .048), 12, (0, 0))], (-.115, -.085, -.016), (.105, .085, .175)),
    "lava-b": lambda: lava("lava-b", 83, [((0, 0, .032), (.062, .048, .050), 14, (-8, 3))], (-.09, -.07, -.014), (.09, .07, .105), h=.00042),
    "slate-stack": lambda: slate("slate-stack", 5, slate_stack(), (-.135, -.105, -.018), (.135, .105, .15)),
    "slate-shard": lambda: slate("slate-shard", 9, slate_shard(), (-.13, -.075, -.018), (.125, .085, .32), keep=0, h=.00055),
    "river-stones": river_stones, "river-boulder": boulder, "petrified-wood-a": petrified, "sandstone-ledge": sandstone, "quartz-a": quartz,
    "texas-holey-rock": lambda: holey("texas-holey-rock", 92, [((0, 0, .075), (.105, .072, .110), 14, (8, 0)), ((.060, .004, .040), (.072, .060, .072), 12, (-6, 0))], (-.15, -.10, -.018), (.155, .10, .205), h=.0007),
}

if __name__ == "__main__":
    for i in sys.argv[1:] or ROCKS:
        print(i, flush=True); ROCKS[i]()
