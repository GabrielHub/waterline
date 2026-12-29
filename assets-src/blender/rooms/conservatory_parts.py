"""Building blocks of the conservatory: living plants, painted ironwork, stone, terracotta, wicker and potting tools.
Frame and conventions as in roomlib: metres, +Y up, every piece stands on its own origin and faces +Z."""
import json, math, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import roomlib as R
from roomlib import *

TEX = ROOT / "assets-src/renders/conservatory/tex"
LEAF, STEM, IRON, STONE, CLAY = "own:foliage", "own:stem", "own:iron-paint", "own:stone", "own:clay"
BARK = "own:bark"
PINE, BRONZE, SOIL, MOSS, CANE, PLAIT = "mat:reclaimed-pine", "mat:verdigris-bronze", "own:soil", "own:moss", "own:wicker", "own:plait"
CELLS = {k: {n: np.array([c[n] for c in v]) for n in v[0]} for k, v in json.loads((TEX / "foliage.json").read_text()).items()}
UP = np.array([0, 1., 0])


def disc(r, y0, y1, mat, segs=24, smooth=45, density=1.0, up=True, uv_scale=None):
    """Flat round cap: rim (r, y0), centre height y1. Mapped flat, so grain and lightmap do not run into a point."""
    a = np.linspace(0, 2 * np.pi, segs + 1)
    k = np.array([0, .5, 1.0])
    P = np.stack([np.stack([r * q * np.cos(a), np.full(segs + 1, y1 + (y0 - y1) * q), -r * q * np.sin(a)], 1) for q in k], 1)
    st = P[..., [0, 2]] * [1, -1]
    g = grid(P, mat, uv=st * (uv_scale or 1), lm=st, smooth=smooth, density=density)
    q = g.v[np.maximum(g.f, 0)]
    n = np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])[:, 1].sum()
    return g if (n > 0) == up else g.flip()


def lathe(profile, mat, segs=32, arc=360.0, smooth=45, density=1.0, uv_scale=None):
    """roomlib's lathe, with every cap that closes on the axis replaced by a flat mapped disc."""
    p, out = np.asarray(profile, float), []
    if arc == 360 and len(p) > 2 and p[0, 0] < 1e-6 and p[1, 0] > .011:
        out.append(disc(p[1, 0], p[1, 1], p[0, 1], mat, segs, smooth, density, False, uv_scale))
        p = p[1:]
    if arc == 360 and len(p) > 1 and p[-1, 0] < 1e-6 and p[-2, 0] > .011:
        out.append(disc(p[-2, 0], p[-2, 1], p[-1, 1], mat, segs, smooth, density, True, uv_scale))
        p = p[:-1]
    if len(p) > 1:
        out.insert(0, R.lathe(p, mat, segs, arc, smooth, density, uv_scale))
    return merge(out)


def unit(a):
    a = np.asarray(a, float)
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


# ---------------------------------------------------------------------------------------------------------------
# leaves
# ---------------------------------------------------------------------------------------------------------------
def leaves(kind, base, d, n, L, ns=2, na=1, wide=1.0, bend=.3, fold=0.0, cup=0.0, twist=0.0, ripple=0.0, waves=3.5, tint=1.0, pick=None,
           lay=None, density=.45, pivot=True):
    """Many leaves of one kind in one Geo. base, d (direction of the midrib) and n (upper side) are (N,3), all other values
    numbers or (N,). A leaf is a sheet of ns x na quads that follows its own outline in the atlas, bends towards its
    underside by `bend` radians, folds along the midrib, cups, twists and ripples. lay = (origin, direction) (N,2) places
    the leaf in a shared lightmap chart (one flat frond), otherwise every leaf has its own chart."""
    base, d = np.asarray(base, float).reshape(-1, 3), unit(np.asarray(d, float).reshape(-1, 3))
    N = len(base)
    c, r = CELLS[kind], R.rng
    k = r.integers(0, len(c["aspect"]), N) if pick is None else np.broadcast_to(np.asarray(pick), (N,)) % len(c["aspect"])
    f_ = lambda a: np.broadcast_to(np.asarray(a, float), (N,))
    L, wide, bend, fold, cup, twist, ripple = map(f_, (L, wide, bend, fold, cup, twist, ripple))
    n = np.broadcast_to(np.asarray(n, float), (N, 3))
    n = unit(n - d * (n * d).sum(1, keepdims=True))
    side = np.cross(d, n)
    W = L * c["aspect"][k] * wide
    ub, t0 = c["base"][k], (c["joint"][k] if pivot else np.zeros(N))
    t = np.linspace(0, 1, ns + 1)
    grid_ = np.linspace(0, 1, 25)
    win = np.abs(grid_[None] - t[:, None]) <= .5 / ns + .021
    lo = np.stack([c["L"][k][:, w].min(1) for w in win], 1) - ub[:, None]               # (N, T), relative to the midrib
    hi = np.stack([c["R"][k][:, w].max(1) for w in win], 1) - ub[:, None]
    lo, hi = np.minimum(lo, -.004), np.maximum(hi, .004)
    if na == 1:
        lat = np.stack([lo, hi], 2)
        q = np.array([-1., 1.])
    else:
        q = np.linspace(-1, 1, na + 1)
        lat = np.where(q < 0, -q * lo[..., None], q * hi[..., None])
    lat = lat * W[:, None, None]                                                       # (N, T, A)
    tt = t[None] - t0[:, None]
    b = np.where(np.abs(bend) < 1e-3, 1e-3, bend)[:, None]
    th = b * tt
    X, Z = np.sin(th) / b * L[:, None], -(1 - np.cos(th)) / b * L[:, None]
    nn = d[:, None] * np.sin(th)[..., None] + n[:, None] * np.cos(th)[..., None]
    psi = (twist[:, None] * tt)[..., None]
    ss = side[:, None] * np.cos(psi) + nn * np.sin(psi)
    nn = nn * np.cos(psi) - side[:, None] * np.sin(psi)
    ph = r.uniform(0, 6.28, N)[:, None, None]
    h = np.abs(lat) * np.sin(fold)[:, None, None] + cup[:, None, None] * lat ** 2 / np.maximum(W, 1e-6)[:, None, None]
    h = h + (ripple * W)[:, None, None] * np.abs(q) ** 1.5 * np.sin(2 * np.pi * waves * t[None, :, None] + ph + (q > 0) * 1.9)
    P = base[:, None, None] + (d[:, None] * X[..., None] + n[:, None] * Z[..., None])[:, :, None] + ss[:, :, None] * (lat * np.cos(fold)[:, None, None])[..., None] + nn[:, :, None] * h[..., None]
    uv0 = c["uv"][k]
    U = uv0[:, 0, None, None] + (lat / W[:, None, None] + ub[:, None, None]) * (uv0[:, 2] - uv0[:, 0])[:, None, None]
    V = np.broadcast_to((uv0[:, 1, None] + t[None] * (uv0[:, 3] - uv0[:, 1])[:, None])[..., None], U.shape)
    s2 = np.stack([U, V], -1)
    a2 = np.broadcast_to((tt * L[:, None])[..., None], lat.shape)
    if lay is None:
        lm = np.stack([lat, a2], -1)
        ch = R._new("chart", N) + np.arange(N)
    else:
        o, e = (np.asarray(x, float) for x in lay[:2])
        e = unit(e)
        lm = o[:, None, None] + e[:, None, None] * a2[..., None] + np.stack([e[:, 1], -e[:, 0]], 1)[:, None, None] * lat[..., None]
        ch = np.asarray(lay[2])
    A = na + 1
    i, j = np.meshgrid(np.arange(ns), np.arange(na), indexing="ij")
    q4 = np.stack([i * A + j, i * A + j + 1, (i + 1) * A + j + 1, (i + 1) * A + j], -1).reshape(-1, 4)
    m = (ns + 1) * A
    F = (np.arange(N)[:, None, None] * m + q4[None]).reshape(-1, 4)
    pick_ = lambda a: a.reshape(-1, 2)[F]
    M = len(q4)
    col = np.broadcast_to(np.asarray(tint, float).reshape(-1, 1) if np.ndim(tint) == 1 and np.size(tint) == N and N != 3 else np.asarray(tint, float), (N, 3))
    return Geo(P.reshape(-1, 3), F, pick_(s2), pick_(lm), np.repeat(ch, M), LEAF, 180, density, part=np.repeat(R._new("part", N) + np.arange(N), M),
               col=np.repeat(col, M, 0)[:, None])


def tints(n, lo=.72, hi=1.0, warm=.06):
    """Natural differences between leaves: lighter and darker, a little more yellow or blue."""
    r = R.rng
    v, w = r.uniform(lo, hi, n), r.uniform(-warm, warm, n)
    return np.clip(np.stack([v * (1 + w), v, v * (1 - w * 1.4)], 1), 0, 1)


def stalk(path, r0, r1=None, segs=4, col=(.75, .8, .6), density=.35):
    p = np.asarray(path, float)
    rad = np.linspace(r0, r0 if r1 is None else r1, len(p))
    g = tube(p, rad, STEM, segs, density=density, caps=False)
    g.col[:] = col
    return g


def arch(base, az, el, L, droop, n=12, power=1.3, sway=0.0):
    """Path of a frond that rises at the angle el (radians) towards az and bends over by `droop` radians.
    Returns points, tangents and upper normals."""
    s = np.linspace(0, 1, n)
    e = el - droop * s ** power
    a = az + sway * s ** 1.5
    T_ = np.stack([np.cos(e) * np.cos(a), np.sin(e), np.cos(e) * np.sin(a)], 1)
    mid = (T_[1:] + T_[:-1]) / 2 * L / (n - 1)
    P = np.asarray(base, float) + np.vstack([[0, 0, 0], np.cumsum(mid, 0)])
    N_ = np.stack([-np.sin(e) * np.cos(a), np.cos(e), -np.sin(e) * np.sin(a)], 1)
    return P, T_, N_


def fern(n=34, L=.50, el=(1.45, .55), droop=(1.0, 1.9), pairs=24, pinna=.074, crown=.03, half=None, ns=1, tint=(.70, 1.0), density=.8, stipe=.12, wide=1.36):
    """Sword fern: arching fronds of paired leaflets, young ones upright in the middle, old ones hanging at the outside.
    half = (azimuth, half width) limits the directions, for ferns against a wall."""
    r = R.rng
    acc = {k: [] for k in ("b", "d", "n", "L", "bend", "tw", "lo", "ld", "ch", "t", "w")}
    out = []
    for i in range(n):
        q = (i + .5) / n
        az = 2.39996 * i + r.normal(0, .25)
        if half:
            az = half[0] + ((az / np.pi) % 2 - 1) * half[1]
        e = el[0] + (el[1] - el[0]) * q ** .8 + r.normal(0, .07)
        ln = L * (.58 + .42 * math.sin(min(q * 2.0, 1) * np.pi / 2)) * r.uniform(.82, 1.1)
        b0 = np.array([math.cos(az), 0, math.sin(az)]) * crown * q ** .5
        P, T_, N_ = arch(b0, az, e, ln, droop[0] + (droop[1] - droop[0]) * q + r.normal(0, .12), 9, 1.25, r.normal(0, .28))
        m = max(8, int(pairs * ln / L))
        s = stipe + (.985 - stipe) * np.linspace(0, 1, m) ** .96
        g = np.linspace(0, 1, 9)
        at = lambda A: np.stack([np.interp(s, g, A[:, k]) for k in range(3)], 1)
        p, t, nn = at(P), unit(at(T_)), unit(at(N_))
        sd = np.cross(t, nn)
        u = (s - stipe) / (1 - stipe)
        env = (.52 + .48 * np.clip(u / .30, 0, 1)) * np.clip(1 - u ** 2.1, .02, 1) ** .82
        fwd = .10 + .85 * u ** 2.2
        ch = R._new("chart")
        tb = tints(1, *tint)[0]
        for sg in (-1, 1):
            f = fwd + r.normal(0, .06, m)
            acc["b"].append(p + t * (sg * .0018))
            acc["d"].append(sd * (sg * np.cos(f))[:, None] + t * np.sin(f)[:, None] - nn * r.uniform(.02, .22, m)[:, None])
            acc["n"].append(nn + r.normal(0, .13, (m, 3)))
            acc["L"].append(pinna * ln / L * env * r.uniform(.90, 1.08, m))
            acc["bend"].append(r.uniform(.1, .55, m))
            acc["tw"].append(r.normal(0, .2, m))
            acc["w"].append(wide * np.clip(.82 + .5 * u, 0, 1.25))
            acc["lo"].append(np.stack([np.full(m, .0), s * ln], 1) + [0, sg * .001])
            acc["ld"].append(np.stack([sg * np.cos(f), np.sin(f)], 1))
            acc["ch"].append(np.full(m, ch))
            acc["t"].append(np.clip(tb * r.uniform(.93, 1.05, (m, 1)), 0, 1))
        out.append(stalk(P[[0, 1, 3, 5, 8] if L > .3 else [0, 2, 5, 8]], .0019, .0006, 3, (.62, .50, .30)))
    J = {k: np.concatenate(v) for k, v in acc.items()}
    dead = r.random(len(J["b"])) < .02
    return merge(leaves("pinna", J["b"], J["d"], J["n"], J["L"], ns, 1, J["w"], J["bend"], twist=J["tw"], tint=J["t"], lay=(J["lo"], J["ld"], J["ch"]), density=density).drop(np.repeat(~dead, ns)), out)


def palm(stems=3, fronds=3, h=.62, L=.95, pairs=17, leaf=.42, face=0.0, spread=2.1, density=.5):
    """Kentia palm: several young plants in one pot, slender green stalks, wide arching fronds with drooping leaflets.
    face is the azimuth it leans to, spread the half angle of the directions it uses."""
    r = R.rng
    B, D, N_, LL, BD, TW, TT, FO, out = [], [], [], [], [], [], [], [], []
    k = 0
    for i in range(stems):
        a0 = 2 * np.pi * i / stems + .5
        foot = np.array([.045 * math.cos(a0), 0, .045 * math.sin(a0)])
        out.append(stalk([foot, foot * 1.05 + [0, .10, 0], foot * 1.15 + [0, .20, 0]], .015, .010, 8, (.55, .58, .34)))
        for j in range(fronds):
            q = (k + .5) / (stems * fronds)
            k += 1
            az = face + spread * (((k * .618034) % 1) * 2 - 1)
            e = 1.42 - .42 * q + r.normal(0, .04)
            pet, ln = h * r.uniform(.85, 1.15) * (1.15 - .3 * q), L * r.uniform(.86, 1.08)
            tot = pet + ln
            P, T_, Nn = arch(foot * 1.1 + [0, .16 - .03 * j, 0], az, e, tot, 1.25 + .75 * q + r.normal(0, .1), 16, 1.75, r.normal(0, .2))
            out.append(stalk(P, .0068, .0016, 6, (.52, .60, .34), .5))
            m = int(pairs * ln / L)
            s = pet / tot + (1 - pet / tot) * np.linspace(.015, .995, m)
            g = np.linspace(0, 1, 16)
            at = lambda A: np.stack([np.interp(s, g, A[:, c]) for c in range(3)], 1)
            p, t, nn = at(P), unit(at(T_)), unit(at(Nn))
            sd = np.cross(t, nn)
            u = np.linspace(0, 1, m)
            env = (.70 + .30 * np.clip(u / .25, 0, 1)) * (1 - .52 * u ** 2.6)
            tb = tints(1, .70, .98, .04)[0]
            for sg in (-1, 1):
                f = .50 + .72 * u ** 1.6 + r.normal(0, .05, m)
                B.append(p)
                D.append(sd * (sg * np.cos(f))[:, None] + t * np.sin(f)[:, None] + nn * (.34 - .2 * u + r.normal(0, .06, m))[:, None])
                N_.append(nn - sd * (sg * .30) + r.normal(0, .05, (m, 3)))
                LL.append(leaf * env * r.uniform(.93, 1.06, m))
                BD.append(r.uniform(.75, 1.35, m) * (1 - .35 * u))
                TW.append(sg * r.uniform(-.25, .35, m))
                FO.append(r.uniform(.10, .32, m))
                TT.append(np.clip(tb * r.uniform(.94, 1.05, (m, 1)), 0, 1))
    c = np.concatenate
    g = leaves("palm", c(B), c(D), c(N_), c(LL), 4, 2, .84, c(BD), c(FO), twist=c(TW), tint=c(TT), density=density)
    return merge(g, out)


def nest_fern(n=17, L=.46, el=(1.35, .55), density=.7, half=None):
    """Bird's nest fern: a funnel of broad glossy straps."""
    r = R.rng
    q = (np.arange(n) + .5) / n
    az = 2.39996 * np.arange(n) + r.normal(0, .2, n)
    if half:
        az = half[0] + ((az / np.pi) % 2 - 1) * half[1]
    e = el[0] + (el[1] - el[0]) * q + r.normal(0, .06, n)
    out = np.stack([np.cos(az), 0 * az, np.sin(az)], 1)
    d = out * np.cos(e)[:, None] + UP * np.sin(e)[:, None]
    nn = -out * np.sin(e)[:, None] + UP * np.cos(e)[:, None]
    ln = L * (.55 + .5 * np.sin(np.clip(q * 1.5, 0, 1) * np.pi / 2)) * r.uniform(.85, 1.1, n)
    return leaves("strap", out * .018 + [0, .004, 0], d, nn, ln, 9, 4, 1.0, .35 + .9 * q + r.normal(0, .15, n), .28, -.10, r.normal(0, .22, n), .055, 4.2, tints(n, .72, .98), density=density)


def geranium(h=.26, stems=6, heads=3, lean=(0, 0), density=.5, size=.072, spread=.62):
    """Zonal pelargonium: knuckled stems, round scalloped leaves on their own stalks, coral flower heads above."""
    r = R.rng
    out, B, D, N_, S_, Q = [], [], [], [], [], []
    tops = []
    for i in range(stems):
        a = 2 * np.pi * (i + r.uniform(-.25, .25)) / stems
        s = spread * r.uniform(.35, 1)
        ln = h * r.uniform(.72, 1.08)
        d = unit([math.cos(a) * s + lean[0], 1, math.sin(a) * s + lean[1]])
        p = np.array([[0, 0, 0], d * ln * .35 + [0, .006, 0], d * ln * .7, d * ln + [0, ln * .10, 0]]) + [.012 * math.cos(a), 0, .012 * math.sin(a)]
        out.append(stalk(spline(p, 7), .0052, .0034, 5, (.56, .62, .36)))
        tops.append(p[-1])
        m = r.integers(7, 10)
        for j in range(m):
            t = .30 + .70 * (j + r.uniform(0, .6)) / m
            q0 = np.array([np.interp(t, np.linspace(0, 1, 4), p[:, c]) for c in range(3)])
            b = a + 2.4 * j + r.normal(0, .4)
            o = np.array([math.cos(b), 0, math.sin(b)])
            pl = r.uniform(.038, .075) * (1.15 - .45 * t)
            q1 = q0 + o * pl * .80 + UP * pl * .62
            out.append(stalk([q0, q1], .0015, .0011, 3, (.62, .70, .40), .2))
            B.append(q1); D.append(o + UP * r.uniform(-.35, .25)); N_.append(UP * r.uniform(.75, 1) + o * r.uniform(.1, .75) + r.normal(0, .16, 3))
            S_.append(size * r.uniform(.62, 1.08) * (1.12 - .35 * t))
            Q.append(4 if (t < .5 and r.random() < .16) else r.choice([0, 1, 2, 3, 5]))
    n = len(B)
    g = [leaves("pelargonium", B, D, N_, S_, 3, 2, 1.0, r.uniform(-.2, .7, n), r.uniform(.05, .30, n), twist=r.normal(0, .3, n), ripple=.05, waves=1.5, tint=tints(n, .70, .98), pick=Q, density=density)]
    fb, fd, fn, fs, bb, bd = [], [], [], [], [], []
    for i in range(heads):
        p0 = tops[i % stems]
        a = r.uniform(0, 6.28)
        c = p0 + [math.cos(a) * .03 + lean[0] * .05, h * r.uniform(.34, .52), math.sin(a) * .03 + lean[1] * .05]
        out.append(stalk(spline([p0 - [0, .03, 0], (p0 + c) / 2 + r.normal(0, .006, 3), c], 5), .0021, .0017, 4, (.62, .72, .42), .3))
        m = 17
        for j in range(m):
            y = 1 - 1.45 * (j + .5) / m
            w = math.sqrt(1 - y * y)
            o = np.array([w * math.cos(2.4 * j), y, w * math.sin(2.4 * j)])
            rr = .031 * r.uniform(.88, 1.12)
            if j % 2:
                out.append(stalk([c, c + o * rr], .0009, .0008, 3, (.62, .72, .42), .15))
            t = unit(np.cross(o, r.normal(0, 1, 3)))
            fb.append(c + o * rr); fd.append(t); fn.append(o + r.normal(0, .16, 3)); fs.append(r.uniform(.026, .032))
        for j in range(2):
            o = unit([r.normal(), -.1, r.normal()])
            bb.append(c); bd.append(o)
    if fb:
        m = len(fb)
        fl = leaves("floret", np.array(fb) - unit(np.array(fd)) * np.array(fs)[:, None] * .5, fd, fn, fs, 2, 2, 1, 0, cup=.75, tint=tints(m, .80, 1.0, .03), density=.8)
        g += [fl, leaves("bud", bb, bd, UP, .036, 1, 1, density=.4)]
    return merge(g, out)


def lemon_tree(trunk=.62, crown=.30, n=330, fruit=8, density=.42):
    """Standard lemon: clear stem, clipped but natural head, glossy leaves in whorls at the shoots, ripe and green fruit."""
    r = R.rng
    top = np.array([.018, trunk, -.01])
    out = [tube(spline([(0, -.02, 0), (.010, trunk * .35, .006), (-.006, trunk * .7, .004), top, top + [.002, .02, 0]], 11), np.r_[.0165, np.linspace(.0135, .0105, 8), .013, .006], BARK, 9, density=.8, caps=False)]
    C = top + [0, crown * .72, 0]
    B, D, N_, S_ = [], [], [], []
    m = 26
    per = n // m
    for i in range(m):
        y = 1 - 1.72 * (i + .5) / m
        w = math.sqrt(max(0, 1 - y * y))
        o = np.array([w * math.cos(2.4 * i), y * .92, w * math.sin(2.4 * i)])
        e = C + o * crown * r.uniform(.72, 1.02)
        path = spline([top, top * .55 + C * .45 + o * crown * .20, C + o * crown * .5, e], 6)
        out.append(stalk(path, .0046, .0014, 4, (.44, .46, .27), .25))
        for j in range(per):
            t = r.uniform(.45, 1.0) ** .7
            q = np.array([np.interp(t, np.linspace(0, 1, 6), path[:, c]) for c in range(3)])
            a = unit(r.normal(0, 1, 3) + o * .9 + UP * .15)
            B.append(q); D.append(a); N_.append(UP * .9 + o * .5 + r.normal(0, .3, 3)); S_.append(r.uniform(.062, .098))
    n = len(B)
    g = [leaves("lemon", B, D, N_, S_, 3, 2, .92, r.uniform(.2, .9, n), r.uniform(.2, .5, n), twist=r.normal(0, .3, n), ripple=.02, tint=tints(n, .66, 1.0), density=density)]
    for i in range(fruit):
        a, y = 2.4 * i + .7, r.uniform(-.75, .15)
        o = np.array([math.cos(a), y, math.sin(a)])
        p = C + unit(o) * crown * r.uniform(.80, .96)
        prof = np.array([(0, -.041), (.005, -.040), (.0075, -.036), (.017, -.029), (.0245, -.013), (.0255, .002), (.021, .018), (.012, .028), (.004, .031), (0, .031)])
        f = lathe(prof * r.uniform(.88, 1.1), "own:lemon", 14, density=.7, smooth=80)
        f.col[:] = (1, 1, 1) if r.random() < .75 else (.62, .92, .55)
        out.append(f.at(*p, rx=r.normal(0, 16), rz=r.normal(0, 16)))
        out.append(stalk([p + [0, .029, 0], p + [0, .06, 0]], .0016, .0014, 3, (.5, .55, .3), .2))
    return merge(g, out)


def vine(path, out_dir, n_per_m=30, size=(.030, .058), kind="ivy", hang=.5, stem=.0016, density=.45, thin=1.0, wander=.012, both=False):
    """Ivy along a path. out_dir (a vector, or one per path point) is where the leaf faces look."""
    r = R.rng
    p = spline(path, max(6, int(len(path) * 5)))
    p = p + np.stack([noise1(np.linspace(0, len(p) / 3.5, len(p)), int(r.integers(1 << 30))) for _ in range(3)], 1) * wander * np.linspace(.2, 1, len(p))[:, None]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    O = np.broadcast_to(np.asarray(out_dir, float), (len(path), 3))
    O = np.stack([np.interp(np.linspace(0, 1, len(p)), np.linspace(0, 1, len(path)), O[:, c]) for c in range(3)], 1)
    T_ = unit(np.gradient(p, axis=0))
    n = max(3, int(s[-1] * n_per_m))
    q = np.sort(r.uniform(.01, 1, n)) * s[-1]
    at = lambda A: np.stack([np.interp(q, s, A[:, c]) for c in range(3)], 1)
    b, t, o = at(p), unit(at(T_)), unit(at(O))
    o = unit(o - t * (o * t).sum(1, keepdims=True) + 1e-6)
    sd = np.cross(t, o) * np.where(np.arange(n) % 2, 1, -1)[:, None]
    pl = r.uniform(.012, .034, n)[:, None]
    foot = b + sd * pl * .8 + o * pl * r.uniform(.3, .9, (n, 1))
    d = sd * r.uniform(.5, 1, (n, 1)) + t * r.uniform(.1, .6, (n, 1)) - UP * hang * r.uniform(.6, 1.4, (n, 1)) + o * .15
    sz = r.uniform(*size, n) * np.interp(q / s[-1], (0, .7, 1), (1, .95, .5)) * thin
    g = leaves(kind, foot, d, o + UP * .25 + r.normal(0, .22, (n, 3)), sz, 2, 2, 1.0, r.uniform(-.1, .7, n), r.uniform(.05, .35, n), twist=r.normal(0, .3, n), tint=tints(n, .68, 1.0), density=density)
    st = [stalk(p[::2] if len(p) > 12 else p, stem, stem * .5, 3, (.60, .48, .32), .25)]
    # leaf stalks as single thin triangles strips would alias: give every second one a real stalk
    for i in range(0, n, 3):
        st.append(stalk([b[i], foot[i]], .0009, .0008, 3, (.66, .55, .36), .15))
    return merge(g, st)


def seedlings(n=5, r0=.025, h=.05, density=.4):
    r = R.rng
    B, D, N_, out = [], [], [], []
    for i in range(n):
        a = 2.4 * i
        p = np.array([math.cos(a), 0, math.sin(a)]) * r0 * math.sqrt((i + .5) / n)
        t = p + [r.normal(0, .006), h * r.uniform(.7, 1.1), r.normal(0, .006)]
        out.append(stalk([p, t], .0011, .0008, 3, (.7, .85, .5), .2))
        for j in range(4):
            b = 1.571 * j + a
            o = np.array([math.cos(b), 0, math.sin(b)])
            B.append(t - UP * .010 * (j // 2)); D.append(o + UP * .35); N_.append(UP - o * .3)
    return merge(leaves("lemon", B, D, N_, r.uniform(.022, .034, len(B)), 2, 2, 1.0, .7, .25, tint=tints(len(B), .85, 1.0), pick=r.choice([1, 3], len(B)), density=density), out)


# ---------------------------------------------------------------------------------------------------------------
# moss, stone and floor
# ---------------------------------------------------------------------------------------------------------------
def cushion(rx, rz, h, density=.6, fringe=8, seed_=None):
    """Moss cushion on a ledge or in a corner, with loose sprigs round the edge. Faces +Y."""
    r = R.rng
    sd = int(r.integers(1 << 20)) if seed_ is None else seed_
    th, k = np.linspace(0, 2 * np.pi, 13), np.array([0, .36, .66, .88, 1.0])
    out = 1 + .30 * noise1(th * 1.6 + 3, sd)
    out[-1] = out[0]
    P = np.stack([np.stack([rx * a * out * np.cos(th), h * (1 - a ** 2.2) * (1 + .55 * noise3(np.stack([np.cos(th) * a * 3.1, np.sin(th) * a * 3.1, 0 * th], -1), sd)) - (.004 if a == 1 else 0), -rz * a * out * np.sin(th)], 1) for a in k], 1)
    g = grid(P, MOSS, uv=P[..., [0, 2]] + r.uniform(0, 1, 2), lm=P[..., [0, 2]] * [1, -1], smooth=180, density=density)
    q = g.v[np.maximum(g.f, 0)]
    if np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])[:, 1].mean() < 0:
        g.flip()
    if not fringe:
        return g
    a, d = r.uniform(0, 6.28, fringe), np.sqrt(r.uniform(.02, .95, fringe))
    o = np.stack([np.cos(a), 0 * a, np.sin(a)], 1) * d[:, None]
    b = o * [rx * .95, 0, rz * .95] + UP * (h * (1 - d ** 2.2) * .8)[:, None]
    return merge(g, leaves("sprig", b, o + UP * r.uniform(.5, 1.5, (fringe, 1)), unit(o + [0, .15, .4]), r.uniform(.009, .021, fringe), 1, 1, 1.7, .3, tint=tints(fringe, .55, .9), density=.3))


def damp(g, h, lo=.52):
    """Per stone tone is already in the colours; rising damp darkens and greens the foot of the wall."""
    y = g.v[np.maximum(g.f, 0)][..., 1]
    k = smoothstep(0, h, y)[..., None]
    g.col = g.col * (np.array([lo * .92, lo * 1.06, lo * .78]) * (1 - k) + k)
    return g


def stone_wall(L, H, course=(.105, .20), length=(.16, .46), relief=.013, density=.9, split=.34):
    """Coursed rubble: broken faces with worn arrises, tight lime joints, now and then two thin stones in place of one.
    Local wall frame, face at z = 0."""
    r = R.rng
    back = quad((0, 0, -.007), (L, 0, -.007), (L, H, -.007), (0, H, -.007), STONE, density=density * .6)
    back.col[:] = (.72, .69, .60)
    out = [back]

    def block(x0, x1, y0, y1):
        w, h = x1 - x0, y1 - y0
        if w < .03 or h < .03:
            return
        nx, ny = max(4, int(w / .055) + 2), 5 if h > .10 else 4
        e = lambda n, m: np.r_[0, np.clip(.010 / m, .02, .2), np.linspace(0, 1, n - 1)[1:-1], 1 - np.clip(.010 / m, .02, .2), 1]
        u, v = np.meshgrid(e(nx, w), e(ny, h), indexing="ij")
        sd = int(r.integers(1 << 20))
        side, tb = (np.abs(u - .5) > .47), (np.abs(v - .5) > .44)
        X = x0 + w * u + .006 * noise1(v * 2.3 + 9, sd) * side + r.normal(0, .010) * (v - .5) * side
        Y = y0 + h * v + .006 * noise1(u * w * 13 + 4, sd + 1) * tb
        rim = np.minimum(np.minimum(u, 1 - u) * w, np.minimum(v, 1 - v) * h)
        q = np.stack([X * 9, Y * 11, 0 * X], -1)
        Z = relief * smoothstep(-.002, .013, rim) - .014 * (rim < 1e-6) + (.0085 * noise3(q, sd) + .004 * noise3(q * 2.7, sd + 3)) * smoothstep(0, .02, rim)
        Z = Z + (r.uniform(-.004, .007) + (u - .5) * r.normal(0, .006) + (v - .5) * r.normal(0, .006)) * (rim > 1e-6)
        st = np.stack([X - x0, Y - y0], -1)
        g = grid(np.stack([X, Y, Z - .004], -1), STONE, uv_offset=r.uniform(0, .7, 2), smooth=58, density=density)
        t = r.uniform(.70, 1.0)
        g.col[:] = np.clip(t * np.array([1 + r.normal(0, .045), 1, 1 - r.normal(.02, .06)]), 0, 1)
        out.append(g)
    y, j = 0, .0032
    while y < H - .02:
        h = r.uniform(*course)
        if H - y - h < course[0] * .75:
            h = H - y
        x = -r.uniform(0, length[0])
        while x < L:
            w = r.uniform(*length) * (1.15 if h > .16 else 1)
            a, b = max(x, 0) + j, min(x + w, L) - j
            if h > .135 and r.random() < split:
                k = y + h * r.uniform(.40, .60)
                c = a + (b - a) * r.uniform(.35, .65) if b - a > .30 else b
                block(a, c - (j if c < b else 0), y + j, k - j), block(a, b, k + j, y + h - j)
                if c < b:
                    block(c + j, b, y + j, k - j)
            else:
                block(a, b, y + j, y + h - j)
            x += w
        y += h
    return damp(merge(out), .34)


def coping(L, depth, t=.055, piece=.72, density=1.0, nose=.0):
    """Weathered coping slabs with a worn round nose. Local wall frame: top at y = 0, front edge at z = 0."""
    r = R.rng
    out, x = [], 0
    while x < L - 1e-6:
        w = piece * r.uniform(.82, 1.2)
        if L - x - w < piece * .4:
            w = L - x
        nx = max(4, int(w / .10))
        prof = np.array([(-depth, 0), (-depth * .62, .001), (-depth * .25, .001), (-.016, 0), (-.005, -.005), (0, -.017), (-.001, -t + .012), (-.010, -t), (-.05, -t)])
        xs = np.r_[x + .002, np.linspace(x + .012, x + w - .012, nx), x + w - .002]
        sd, dy = int(r.integers(1 << 20)), r.normal(0, .0016)
        P = np.zeros((len(xs), len(prof), 3))
        P[..., 0] = xs[:, None]
        P[..., 1], P[..., 2] = prof[:, 1] + dy, prof[:, 0]
        end = np.r_[1., np.zeros(nx), 1.][:, None]
        wob = noise3(np.stack([P[..., 0] * 16, P[..., 1] * 20, P[..., 2] * 16], -1), sd)
        P[..., 1] += wob * .0024 - end * .006 * (prof[:, 1] > -.03)
        P[..., 2] += (wob * .005 - end * .005) * (prof[:, 0] > -.03)
        g = grid(P.transpose(1, 0, 2), STONE, uv=None, smooth=60, density=density, uv_offset=r.uniform(0, .4, 2))
        q = g.v[np.maximum(g.f, 0)]
        n = np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])
        if n[:, 1].sum() < 0:
            g.flip()
        tone = r.uniform(.80, 1.0)
        g.col[:] = np.clip(tone * np.array([1 + r.normal(0, .03), 1, .97 + r.normal(0, .03)]), 0, 1)
        out.append(g)
        x += w
    prof = np.array([(-depth, -.006), (-.022, -.007), (-.011, -.020), (-.011, -t), (-.05, -t)])        # mortar in the joints
    bed = grid(np.stack([np.stack([np.full(5, x_), prof[:, 1], prof[:, 0]], 1) for x_ in (0, L)], 1), "own:mortar", smooth=60, density=density * .4)
    q = bed.v[np.maximum(bed.f, 0)]
    if np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])[:, 1].sum() < 0:
        bed.flip()
    return merge(out, bed)


def flags(x0, x1, z0, z1, y=FLOOR, course=(.27, .47), length=(.30, .78), gap=.0075, density=1.0, mat="own:slate"):
    """Old slate flags in courses of different width, each with its own tone, height and worn edge, on an earth bed."""
    r = R.rng
    out, ch = [], R._new("chart")
    z = z0
    while z < z1 - 1e-6:
        c = r.uniform(*course)
        if z1 - z - c < course[0] * .6:
            c = z1 - z
        x = x0 - r.uniform(0, length[0])
        while x < x1:
            w = r.uniform(*length)
            s, e = max(x, x0), min(x + w, x1)
            x += w
            if e - s < .05:
                continue
            g = rbox((e - s - gap, .02, c - gap), ((s + e) / 2, y - .010 + r.uniform(-.0011, .0011), z + c / 2), mat, .0042, "z" if r.random() < .5 else "x", "-y", density, jitter=False)
            g.uv += r.uniform(0, .9, 2)
            if r.random() < .5:
                g.uv = -g.uv
            g.v = g.v + np.stack([0 * g.v[:, 0], (g.v[:, 0] - (s + e) / 2) * r.normal(0, .0011) + (g.v[:, 2] - z - c / 2) * r.normal(0, .0014), 0 * g.v[:, 0]], 1)
            t = r.uniform(.68, 1.0)
            g.col[:] = np.clip(t * (1 + r.normal(0, .028, 3)), 0, 1)
            g.ch[:] = ch
            p = g.v[np.maximum(g.f, 0)]
            g.lm = np.stack([p[..., 0] - x0, z1 - p[..., 2]], -1)
            out.append(g)
        z += c
    return merge(out, quad((x0, y - .0065, z1), (x1, y - .0065, z1), (x1, y - .0065, z0), (x0, y - .0065, z0), "own:joint", density=density * .7))


# ---------------------------------------------------------------------------------------------------------------
# painted ironwork
# ---------------------------------------------------------------------------------------------------------------
GLAZING = np.array([(-.0105, -.012), (-.0105, .006), (-.0075, .012), (-.0035, .020), (-.0030, .030), (.0030, .030), (.0035, .020), (.0075, .012), (.0105, .006), (.0105, -.012)])
ROOFBAR = np.array([(-.0105, -.012), (-.0095, .008), (-.0032, .029), (.0032, .029), (.0095, .008), (.0105, -.012)])
MULLION = np.array([(-.026, -.022), (-.026, .014), (-.021, .020), (-.014, .021), (-.012, .030), (-.0085, .038), (0, .0415), (.0085, .038), (.012, .030), (.014, .021), (.021, .020), (.026, .014), (.026, -.022)])
ARCHBAR = np.array([(-.013, -.012), (-.013, .010), (-.008, .018), (-.004, .028), (.004, .028), (.008, .018), (.013, .010), (.013, -.012)])


def bar(path, out, prof, mat=IRON, density=.55, scale=1.0, smooth=40):
    """Cast bar: a profile of (side, out) points drawn along a path. out is one vector or one per path point."""
    p = np.asarray(path, float)
    prof = np.asarray(prof, float) * scale
    O = np.broadcast_to(np.asarray(out, float), p.shape)
    t = unit(np.gradient(p, axis=0))
    O = unit(O - t * (O * t).sum(1, keepdims=True))
    S_ = np.cross(t, O)
    P = p[:, None] + S_[:, None] * prof[None, :, :1] + O[:, None] * prof[None, :, 1:]
    return grid(P, mat, swap_uv=True, smooth=smooth, density=density, uv_offset=R.rng.uniform(0, .6, 2)).flip()


def ring(c, r0, thick=.0058, segs=14, normal=(0, 0, 1), depth=1.5, density=.4, sides=4):
    n = unit(normal)
    a = unit(np.cross(n, [0.3, 1, .2]))
    b = np.cross(n, a)
    t = np.linspace(0, 2 * np.pi, segs + 1)
    u = np.cos(t)[:, None] * a + np.sin(t)[:, None] * b
    ph = np.linspace(0, 2 * np.pi, sides + 1) + np.pi / sides
    P = np.asarray(c, float) + u[:, None] * (r0 + thick * np.cos(ph)[None, :, None]) + n * (thick * depth * np.sin(ph))[None, :, None]
    g = grid(P, IRON, swap_uv=True, smooth=50, density=density, uv_offset=R.rng.uniform(0, .6, 2))
    q = g.v[np.maximum(g.f, 0)]
    nn, m = np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1]), q.mean(1) - np.asarray(c)
    ax = m - n * (m @ n)[:, None]
    ax = unit(ax) * r0
    return g.flip() if ((m - ax) * nn).sum() < 0 else g


def semicircle(cx, cy, r, n=16, z=0.0, a0=0.0, a1=np.pi):
    t = np.linspace(a0, a1, n + 1)
    return np.stack([cx + r * np.cos(t), cy + r * np.sin(t), np.full(n + 1, z)], 1)


def pane(p0, p1, p2, p3, density=.10):
    """One sheet of old glass, UV 0..1 so that the grime follows its putty lines."""
    g = quad(p0, p1, p2, p3, "own:window-glass", density=density)
    g.uv = np.array([[[0, 0], [1, 0], [1, 1], [0, 1]]], float)[:, [0, 1, 2, 3]] if len(g.f) == 1 else g.uv
    lo, hi = g.lm.reshape(-1, 2).min(0), g.lm.reshape(-1, 2).max(0)
    g.uv = (g.lm - lo) / (hi - lo)
    return g


def glazed_wall(L, bays, y0, spring, y1, y2, density=.6, segs=14, rings=4, last=True):
    """Victorian side light: moulded sill, mullions, two arched lights per bay under a round head, a transom, and a frieze of
    cast rings below the eaves beam. Local wall frame, glass at z = 0."""
    out, w = [], L / bays
    Z = np.array([0, 0, 1.])
    r = R.rng
    out.append(rbox((L, .052, .078), (L / 2, y0 + .026, .012), IRON, .007, "x", "-x +x -y", density))
    out.append(sweep([(0, y0 + .052, .030), (L, y0 + .052, .030)], [(.021, -.004), (.021, .0), (.010, .010), (.0, .013), (-.03, .014)], IRON, density=density))
    for i in range(bays + 1):
        x = i * w
        out.append(bar([(x, y0 + .05, 0), (x, y2, 0)], Z, MULLION, density=density))
        # small turned base and cap on the mullion
        for y, s in ((y0 + .058, 1), (spring - .02, 1), (y1 - .012, -1)):
            out.append(rbox((.064, .016, .058), (x, y + .008, .020), IRON, .005, "x", "-z", density * .8))
    for i in range(bays):
        x0, x1 = i * w + .024, (i + 1) * w - .024
        cx, rr = (x0 + x1) / 2, (x1 - x0) / 2
        out.append(bar([(cx, y0 + .05, 0), (cx, spring + rr * .02, 0)], Z, GLAZING, density=density))
        out.append(bar(semicircle(cx, spring, rr, segs + 4)[::-1], Z, ARCHBAR, density=density))
        for s in (-1, 1):
            out.append(bar(semicircle(cx + s * rr / 2, spring, rr / 2, segs - 4)[::-1], Z, GLAZING, density=density, scale=.9))
        out.append(ring((cx, spring + rr * .63, .006), rr * .235, .0068, segs + 2, density=density * .8))
        # spandrel leaves: a small ring in each upper corner
        for s in (-1, 1):
            q = min(.058, (y1 - spring) * .16)
            out.append(ring((cx + s * (rr - q * 1.05), y1 - .022 - q, .004), q * .86, .005, 10, density=density * .5))
        for s in (0, 1):
            a, b = (x0, cx) if s == 0 else (cx, x1)
            out.append(pane((a, y0 + .05, -.002), (b, y0 + .05, -.002), (b, y1, -.002), (a, y1, -.002)))
        fh = y2 - y1 - .05
        pitch = (x1 - x0) / rings
        for k in range(rings):
            c = (x0 + pitch * (k + .5), y1 + .035 + fh / 2 - .012, .006)
            out.append(ring(c, min(pitch, fh) * .46, .0062, 16 if segs > 13 else 12, density=density * .6))
        out.append(pane((x0, y1, -.004), (x1, y1, -.004), (x1, y2, -.004), (x0, y2, -.004)))
    out.append(rbox((L, .036, .060), (L / 2, y1 + .004, .012), IRON, .006, "x", "-x +x -z", density))
    out.append(sweep([(0, y1 - .022, .036), (L, y1 - .022, .036)], [(-.012, 0), (.002, .002), (.008, .010), (.008, .018), (.0, .024)], IRON, density=density * .7))
    out.append(rbox((L, .085, .090), (L / 2, y2 + .02, .020), IRON, .006, "x", "-x +x -z", density))
    out.append(sweep([(0, y2 + .0, .065), (L, y2 + .0, .065)], "crown_small", IRON, density=density))
    return merge(out)


def scroll(p0, turn=1, r0=.075, turns=1.45, n=26, start=0.0):
    """Flat spiral in the XY plane that leaves p0 upwards and curls to the side `turn`."""
    t = np.linspace(0, 1, n)
    a = start + turns * 2 * np.pi * t
    r = r0 * (1 - .80 * t ** .8)
    c = np.array([r0, 0])
    q = np.stack([c[0] - r * np.cos(a), r * np.sin(a)], 1)
    return np.stack([p0[0] + turn * q[:, 0], p0[1] + q[:, 1], np.full(n, p0[2])], 1)


def bracket(w=.34, h=.38, density=.5):
    """Cast eaves bracket: a quarter brace with two scrolls and a leaf tip. Lies in the XY plane, corner at the origin,
    runs down along -Y and out along +X."""
    Z = np.array([0, 0, 1.])
    flat = np.array([(-.0085, -.009), (-.0085, .009), (0, .0115), (.0085, .009), (.0085, -.009), (-.0085, -.009)])
    out = []
    t = np.linspace(0, np.pi / 2, 9)
    out.append(bar(np.stack([w * (1 - np.cos(t)), -h * (1 - np.sin(t)), 0 * t], 1), Z, flat, density=density))
    s1 = scroll((.018, -h * .52, 0), 1, .062, 1.4, 16)
    s2 = scroll((0, 0, 0), 1, .050, 1.4, 14) @ np.array([[0, -1, 0], [1, 0, 0], [0, 0, 1.]]) * [1, 1, 1] + [w * .50, -.022, 0]
    out += [bar(s1, Z, flat, density=density, scale=.8), bar(s2, Z, flat, density=density, scale=.8)]
    out.append(ring((w * .235, -h * .20, 0), .026, .005, 12, density=density * .6))
    return merge(out)


def column(h, density=.8):
    """Slender cast column with a water-leaf capital."""
    prof = _clean_([(.062, 0), (.062, .05), (.055, .056)] + arc_pts(.050, .068, .012, -80, 80, 5) + [(.046, .084), (.036, .10), (.0335, .16), (.0345, .30), (.032, .32)] +
                   [(.0295, h * .6), (.028, h - .20), (.028, h - .165)] + arc_pts(.030, h - .155, .009, -80, 80, 4) + [(.029, h - .142), (.032, h - .11), (.044, h - .060), (.056, h - .036), (.058, h - .028), (.050, h - .026)])
    return merge(lathe(prof, IRON, 18, smooth=42, density=density), rbox((.125, .026, .125), (0, h - .013, 0), IRON, .004, "x", "+y", density))


def _clean_(p):
    return R._clean(p)


# ---------------------------------------------------------------------------------------------------------------
# pots
# ---------------------------------------------------------------------------------------------------------------
def age(g, h):
    """Every pot has its own firing and its own years: pale and dusty, brick red, or dark and green at the foot."""
    r = R.rng
    kind = r.random()
    tone = np.array([1.0, 1.0, 1.0]) if kind < .35 else np.array([.90, .80, .74]) if kind < .65 else np.array([.80, .86, .80]) if kind < .85 else np.array([.95, .93, 1.0])
    tone = tone * r.uniform(.88, 1.0)
    y = g.v[np.maximum(g.f, 0)][..., 1] / h
    k = (smoothstep(r.uniform(.12, .45), 0, y) * r.uniform(.25, .95))[..., None]
    g.col = np.clip(tone * (1 - k) + tone * np.array([.60, .68, .52]) * k, 0, 1)
    return g


def pot(r=.10, h=None, kind="flower", segs=None, soil=.86, saucer=False, density=.9, mat=CLAY):
    """Hand thrown terracotta. flower: classic pot with a collar; long: tall Long Tom; pan: wide shallow fern pan;
    urn: big planter with a rolled rim and bands. soil = fill level, 0 = empty with a floor and a drain hole, None = only the
    upper inside, for pots inside a stack. Origin on the ground, returns (geo, soil height, soil radius)."""
    rr = R.rng
    segs = segs or int(np.clip(6 + r * 135, 12, 28))
    h = h or r * {"flower": 1.85, "long": 2.6, "pan": 1.0, "urn": 1.75}[kind]
    k = {"flower": .66, "long": .66, "pan": .74, "urn": .64}[kind]
    b, t = r * k, max(.0045, r * .055)
    ch = h * {"flower": .20, "long": .13, "pan": .24, "urn": .0}[kind]
    if kind == "urn":
        body = [(b - .006, 0), (b, .006)] + spline([(b, .006), (b + (r - b) * .62, h * .33), (r * .945, h * .68), (r * .93, h * .86)], 9)[1:].tolist()
        body += arc_pts(r * .945, h * .885, t * .9, -80, 80, 4) + arc_pts(r * .955, h - t * 1.7, t * 1.75, -85, 120, 8)
        top_in = [(r * .87, h - t * .8), (r * .85, h * .90)]
    else:
        body = [(b - .004, 0), (b, .004)]
        c0 = b + (r - t * 1.1 - b) * (h - ch) / h
        body += [(c0, h - ch - .001), (c0 + t * .85, h - ch + t * .35), (c0 + t * 1.15, h - ch + t * .9), (r - t * .10, h - t * 1.2)]
        body += arc_pts(r - t * .75, h - t * .75, t * .72, 10, 130, 2)
        top_in = [(r - t * 1.9, h - t * 1.2), (r - t * 2.1, h - ch)]
    sy, sr = h * (soil or 0), None
    if soil == 0:
        prof = _clean_([(.011, 0)] + body + top_in + [(b - t * .9, t * 1.3), (.011, t * 1.3), (.011, 0)])
    else:
        prof = _clean_(body + top_in + [(b + (top_in[-1][0] - b) * .80, h * min(soil - .06, .72) if soil else h * .60)])
    g = lathe(prof, mat, segs, smooth=48, density=density)
    g.v[:, 1] += (g.v[:, 0] * rr.normal(0, .006) + g.v[:, 2] * rr.normal(0, .006)) * (g.v[:, 1] / h)       # nothing hand thrown is level
    g.jitter_uv(.4)
    age(g, h)
    sr = float(np.interp(sy, *zip(*sorted((y, x) for x, y in top_in + [(b, 0)])))) * .995
    out = [g]
    if soil:
        a, q = np.linspace(0, 2 * np.pi, 13), np.array([0, .55, 1.0])
        sd = int(rr.integers(1 << 20))
        P = np.stack([np.stack([sr * k_ * np.cos(a), sy + .07 * r * (1 - k_ ** 2) + .05 * r * noise3(np.stack([np.cos(a) * k_ * 2.3, 0 * a, np.sin(a) * k_ * 2.3], -1), sd) * (k_ < 1), -sr * k_ * np.sin(a)], 1) for k_ in q], 1)
        s = grid(P, SOIL, uv=P[..., [0, 2]] + rr.uniform(0, 1, 2), lm=P[..., [0, 2]] * [1, -1], smooth=180, density=density * .6)
        w = s.v[np.maximum(s.f, 0)]
        if np.cross(w[:, 1] - w[:, 0], w[:, 2] - w[:, 0])[:, 1].mean() < 0:
            s.flip()
        out.append(s)
    if saucer:
        s = b * 1.42
        out.append(lathe(_clean_([(s * .86, 0), (s * .95, .003), (s, h * .055 + .010), (s - .003, h * .055 + .013), (s - .007, h * .055 + .011), (s * .90, .009), (b * .6, .008)]), mat, segs, density=density * .8).jitter_uv(.4))
        out[-1].col[:] = g.col.reshape(-1, 3).mean(0) * .94
        for o in out[:-1]:
            o.v[:, 1] += .008
        sy += .008
    return merge(out), sy, sr


def potted(plant, r=.10, h=None, kind="flower", x=0, y=0, z=0, ry=None, **kw):
    """A pot with something growing in it, placed in the room."""
    g, sy, _ = pot(r, h, kind, **kw)
    return merge(g.at(0, 0, 0, R.rng.uniform(0, 360)), plant.at(0, sy - .004, 0, 0 if ry is None else ry)).at(x, y, z)


def nested_pots(n=5, r=.062, lying=False, density=.7):
    """A tower of empty flower pots pushed into one another, upright or lying on its side."""
    h = r * 1.85
    out = []
    for i in range(n):
        g, *_ = pot(r * R.rng.uniform(.985, 1.01), h, segs=16, soil=0 if i in (0, n - 1) else None, density=density)
        out.append(g.at(R.rng.normal(0, .0015), i * h * .235, R.rng.normal(0, .0015), R.rng.uniform(0, 360)))
    g = merge(out)
    return g.tf(T(0, r * .99, 0), RZ(-90 + 9.5)) if lying else g


# ---------------------------------------------------------------------------------------------------------------
# furniture and tools
# ---------------------------------------------------------------------------------------------------------------
BOARDS = (.196, .330, .4624, .593, .7236, .861)       # centres of the boards drawn in the shared pine texture, in metres


def pine(size, center, grain="x", bevel=.004, skip="", density=1.0):
    """Piece of reclaimed pine that shows wood of one single board, never a painted joint."""
    g = rbox(size, center, PINE, bevel, grain, skip, density, jitter=False)
    g.uv += [R.rng.choice(BOARDS) + R.rng.uniform(-.004, .004), R.rng.uniform(0, 1)]
    return g


def potting_table(w=1.26, d=.54, h=.82, density=1.1):
    """Reclaimed pine potting bench: thick worn top, slatted shelf below, raised back with a narrow shelf for small pots."""
    r = R.rng
    out = []
    n, t = 4, .034
    pw = d / n
    for i in range(n):
        e = r.uniform(-.004, .004)
        out.append(pine((w + e, t, pw - .003), (e / 2, h - t / 2 + r.normal(0, .0007), -d / 2 + pw * (i + .5)), "x", .0045, "", density))
    a, b, lg = w / 2 - .075, d / 2 - .055, .066
    for sx in (-1, 1):
        for sz in (-1, 1):
            out.append(pine((lg, h - t, lg), (sx * a, (h - t) / 2, sz * b), "y", .006, "+y", density))
        out.append(pine((.024, .095, 2 * b - lg), (sx * a, h - t - .050, 0), "z", .003, "-z +z", density))
        out.append(pine((.028, .055, 2 * b - lg), (sx * a, .175, 0), "z", .003, "-z +z", density * .8))
    for sz in (-1, 1):
        out.append(pine((2 * a - lg, .095, .024), (0, h - t - .050, sz * (b + .008)), "x", .003, "-x +x", density))
        out.append(pine((2 * a - lg, .055, .028), (0, .175, sz * b), "x", .003, "-x +x", density * .8))
    m = 5
    for i in range(m):
        out.append(pine((2 * a + lg - r.uniform(0, .01), .020, .078), (0, .213, -b + .01 + (2 * b - .02) * i / (m - 1)), "x", .003, "", density))
    # back: two posts, one board and the pot shelf
    for sx in (-1, 1):
        out.append(pine((.045, .40, .030), (sx * (w / 2 - .06), h + .20, -d / 2 + .018), "y", .004, "-y", density))
        out.append(pine((.022, .085, .085), (sx * (w / 2 - .06), h + .315, -d / 2 + .075), "y", .004, "", density * .7))
    out.append(pine((w - .02, .125, .020), (0, h + .0635, -d / 2 + .043), "x", .003, "-y", density))
    out.append(pine((w + .02, .022, .125), (0, h + .372, -d / 2 + .075), "x", .004, "", density))
    # clenched nail heads on the top
    for i in range(n):
        for sx in (-1, 1):
            for q in (-.03, .03):
                out.append(lathe([(.0042, 0), (.0038, .0011), (0, .0015)], "mat:rusted-iron", 8, density=.2).at(sx * a + r.normal(0, .003), h + .0004, -d / 2 + pw * (i + .5) + q))
    return merge(out)


def watering_can(density=1.3):
    """Long reach greenhouse can in verdigris bronze: oval body, half hood, braced spout with a brass rose, bow handle.
    The spout points to +X. Body 0.21 m high."""
    out = []
    rb, H = .098, .185
    bead = lambda y, r: arc_pts(r, y, .0042, -90, 90, 4)
    prof = _clean_([(.0, .004), (rb - .012, .004), (rb - .010, 0), (rb - .002, 0)] + bead(.006, rb - .001) + [(rb, .013), (rb, H * .5)] + bead(H * .5 + .004, rb) + [(rb, H * .5 + .010), (rb, H - .010)] + bead(H - .004, rb) + [(rb - .003, H + .002)])
    body = lathe(prof, BRONZE, 34, density=density)
    # hood over the front half, open at the back
    a = np.radians(np.linspace(-92, 92, 19))
    k = np.linspace(0, 1, 6)
    P = np.stack([np.stack([(rb - .003) * (1 - .97 * q) * np.cos(a) + .012 * q, H + .002 + .046 * np.sin(q * np.pi / 2) * np.clip(np.cos(a) + .25, 0, 1) ** .6, -(rb - .003) * (1 - .55 * q) * np.sin(a)], 1) for q in k], 1)
    hood = grid(P, BRONZE, smooth=60, density=density)
    inner = lathe([(rb - .003, H + .001), (rb - .004, H * .55), (rb - .008, H * .5), (0, H * .5)], BRONZE, 26, density=.5)
    out += [body, hood, inner]
    g = merge(out).tf(S(1.10, 1, .86))
    out = [g, tube([(-.0, H + .046, .062), (.0, H + .048, 0), (.0, H + .046, -.062)], .0036, BRONZE, 6, density=density)]
    # spout
    p = spline([(rb * 1.02, .040, 0), (rb * 1.02 + .085, .083, 0), (rb * 1.02 + .20, .172, 0), (rb * 1.02 + .295, .262, 0)], 16)
    out.append(tube(p, np.interp(np.linspace(0, 1, 16), (0, .12, 1), (.0235, .0190, .0086)), BRONZE, 14, density=density, caps=False))
    d = unit(p[-1] - p[-2])
    ax = np.eye(4)
    ax[:3, 1] = d
    ax[:3, 2] = (0, 0, 1)
    ax[:3, 0] = np.cross(ax[:3, 1], ax[:3, 2])
    ax[:3, 3] = p[-1] - d * .004
    out.append(lathe(_clean_([(.0098, 0), (.0112, .003), (.0112, .014), (.0095, .017), (.013, .026), (.0275, .047), (.0295, .049)] + arc_pts(.0285, .052, .0028, -60, 90, 4) + [(.020, .0585), (0, .062)]), "mat:aged-brass", 22, density=density).tf(ax))
    # brace between spout and hood, bow handle and back handle
    out.append(tube(spline([(rb * .52, H + .036, 0), (rb * 1.0, H + .038, 0), (p[9][0], p[9][1] + .010, 0)], 8), .0036, BRONZE, 7, density=density, caps=False))
    out.append(tube(spline([(rb * .30, H + .046, 0), (rb * .10, H + .098, 0), (-rb * .65, H + .120, 0), (-rb * 1.45, H + .066, 0), (-rb * 1.62, H - .03, 0), (-rb * 1.36, H - .098, 0), (-rb * 1.09, H - .118, 0)], 24), .0068, BRONZE, 9, density=density, caps=False))
    for x in (-rb * 1.08, rb * .30):
        out.append(rbox((.010, .030, .026) if x < 0 else (.03, .006, .026), (x, H - .118 if x < 0 else H + .044, 0), BRONZE, .002, "y", "", .6))
    return merge(out)


def trowel(blade=True, L=.30, density=1.2):
    """Hand trowel (or fork) lying along +X on y = 0: ash handle, forged neck, dished blade."""
    h = lathe(_clean_([(0, 0), (.009, .001), (.0135, .008), (.0125, .035), (.0145, .070), (.0118, .108), (.0128, .116), (.0118, .124), (.009, .125)]), "own:ash-handle", 14, density=density)
    out = [h.tf(T(0, .0145, 0), RZ(-90)), lathe([(.0122, 0), (.0125, .018), (.008, .021)], "mat:aged-brass", 12, density=.6).tf(T(.112, .0145, 0), RZ(-90))]
    out.append(tube(spline([(.13, .0145, 0), (.150, .018, 0), (.168, .014, 0), (.180, .008, 0)], 7), np.linspace(.0050, .0042, 7), "mat:blackened-steel", 8, density=.8, caps=False))
    if blade:
        u, v = np.meshgrid(np.linspace(0, 1, 9), np.linspace(-1, 1, 7), indexing="ij")
        w = .034 * np.clip(np.sin(np.clip(u * 1.9 + .55, 0, np.pi / 2)), 0, 1) * np.sqrt(np.clip(1 - np.clip((u - .55) / .45, 0, 1) ** 2.2, 0, 1)) + .0012
        P = np.stack([.172 + .135 * u, .0015 + .011 * v ** 2 * (1 - .5 * u) + .007 * (1 - u) ** 2, -w * v], -1)
        out += [grid(P, "mat:blackened-steel", smooth=70, density=density), grid(P - [0, .0012, 0], "mat:blackened-steel", smooth=70, density=.4, flip=True)]
    else:
        for z in (-.020, 0, .020):
            out.append(tube(spline([(.176, .010, 0), (.196, .010, z * .95), (.23, .006, z), (.300, .0025, z * 1.05)], 8), np.r_[np.full(6, .0034), .0026, .0008], "mat:blackened-steel", 6, density=.7, caps=False))
        out.append(tube([(.196, .010, -.020), (.196, .010, .020)], .0034, "mat:blackened-steel", 6, density=.5))
    return merge(out)


def twine(r=.036, density=1.0):
    """Ball of jute twine: wound strands over a core."""
    out = [sphere(r * .95, "own:jute", 20, 12, density=density)]
    rr = np.random.default_rng(8)
    for i in range(8):
        n = unit(rr.normal(0, 1, 3) + [0, .3, 0])
        a = unit(np.cross(n, [.3, .8, .5]))
        b = np.cross(n, a)
        t = np.linspace(0, 2 * np.pi, 15)
        off = rr.uniform(-.55, .55)
        q = (np.cos(t)[:, None] * a + np.sin(t)[:, None] * b) * math.sqrt(1 - off ** 2) + n * off
        out.append(tube(q * r * .965, .0022, "own:jute", 4, density=.4, closed=True))
    g = merge(out).at(0, r, 0)
    end = spline([(r * .5, r * 1.75, 0), (r * 1.15, r * .9, .01), (r * 1.4, .0022, .02), (r * 2.2, .0018, .055), (r * 3.4, .0018, .035), (r * 4.0, .0018, .065)], 20)
    return merge(g, tube(end, .0014, "own:jute", 4, density=.4))


def packet(i, w=.085, bulge=.004, density=1.3):
    """Old seed packet standing upright, face to +Z, slightly bowed. Origin at the lower edge."""
    c = CELLS["packet"]
    h = w / c["aspect"][i]
    u, v = np.meshgrid(np.linspace(0, 1, 5), np.linspace(0, 1, 5), indexing="ij")
    P = np.stack([(u - .5) * w, v * h, bulge * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 4) + .002 * np.sin(v * 4 + i)], -1)
    q = c["uv"][i]
    uv = np.stack([q[0] + u * (q[2] - q[0]), q[1] + v * (q[3] - q[1])], -1)
    return grid(P, LEAF, uv=uv, smooth=80, density=density)


def packet_box(n=9, w=.30, density=1.1):
    """Low pine tray with seed packets leaning back in two rows."""
    r = R.rng
    d, h, t = .115, .055, .009
    out = [pine((w, h, t), (0, h / 2, d / 2 - t / 2), "x", .0015, "-y", density), pine((w, h, t), (0, h / 2, -d / 2 + t / 2), "x", .0015, "-y", density)]
    for s in (-1, 1):
        out.append(pine((t, h + .012, d), (s * (w / 2 + t / 2), h / 2 + .006, 0), "z", .0015, "-y", density))
    out.append(pine((w, .006, d - 2 * t), (0, .005, 0), "x", .0005, "-y -x +x -z +z", .3))
    for i in range(n):
        k = i % 3
        x = (-1 + k) * w * .305 + r.normal(0, .003)
        z = d / 2 - .022 - .027 * (i // 3)
        out.append(packet([0, 3, 1, 4, 2, 0, 1, 4, 3][i % 9]).tf(T(x, .010 + r.uniform(0, .006), z), RX(-11 - 3 * (i // 3) + r.normal(0, 1.5)), RY(r.normal(0, 3)), RZ(r.normal(0, 2))))
    return merge(out)


def cloche(r=.105, h=.225, density=.8):
    """Hand blown bell glass with a knob, over a seedling."""
    prof = _clean_([(r + .004, 0), (r + .0045, .003), (r, .008), (r * .985, h * .35), (r * .93, h * .62), (r * .74, h * .85), (r * .42, h * .965), (.012, h * .995), (.008, h + .006)] + arc_pts(0, h + .022, .016, -62, 90, 7))
    return merge(lathe(prof, "own:bell-glass", 30, smooth=70, density=density * .4), ring((0, .004, 0), r + .002, .0026, 26, (0, 1, 0), 1.0, .3, 5).set(mat="own:glass-edge"))


def lantern(density=1.0):
    """Brass storm lantern with a candle. 0.30 m to the hood, ring handle above."""
    w = .062
    out = [rbox((.155, .014, .155), (0, .007, 0), "mat:aged-brass", .003, "x", "-y", density), rbox((.135, .012, .135), (0, .020, 0), "mat:aged-brass", .003, "x", "-y", density)]
    for sx in (-1, 1):
        for sz in (-1, 1):
            out.append(rbox((.0085, .205, .0085), (sx * w, .128, sz * w), "mat:aged-brass", .0015, "y", "-y +y", density))
    for k in range(4):
        q = T(0, 0, 0) @ RY(90 * k)
        out.append(rbox((2 * w, .008, .006), (0, .032, w), "mat:aged-brass", .001, "x", "-x +x", density).tf(q))
        out.append(rbox((2 * w, .008, .006), (0, .226, w), "mat:aged-brass", .001, "x", "-x +x", density).tf(q))
        g = quad((-w, .03, w), (w, .03, w), (w, .23, w), (-w, .23, w), "own:bell-glass", density=.2)
        out.append(g.tf(q))
        # pyramid hood
        a, b = .083, .026
        out.append(quad((-a, .232, a), (a, .232, a), (b, .286, b), (-b, .286, b), "mat:aged-brass", density=density).tf(q))
        out.append(quad((-a, .226, a), (a, .226, a), (a, .232, a), (-a, .232, a), "mat:aged-brass", density=density * .5).tf(q))
    out.append(lathe(_clean_([(.028, .284), (.028, .300), (.036, .303), (.036, .308), (.012, .322), (0, .324)]), "mat:aged-brass", 18, density=density))
    out.append(ring((0, .352, 0), .031, .0028, 20, (0, 0, 1), 1.0, .5, 6).set(mat="mat:aged-brass"))
    out.append(lathe(_clean_([(.026, .026), (.026, .085)] + arc_pts(.022, .088, .004, 0, 90, 3) + [(.012, .089), (0, .086)]), "own:candle", 18, density=density))
    out.append(tube([(0, .085, 0), (.0008, .097, 0)], .0011, "own:wick", 5, density=.2))
    out.append(lathe([(.0001, .094), (.0042, .101), (.0046, .107), (.0026, .119), (.0001, .130)], "own:flame", 8, density=.2, smooth=90))
    return merge(out)


def basket(r=.15, density=.6):
    """Half round wire hanging basket lined with moss, three chains to a hook. Rim at y = 0. Returns (geo, soil height)."""
    a = np.linspace(-np.pi / 2, 0, 7)
    prof = np.stack([r * np.cos(a) + 1e-4, r * .82 * np.sin(a)], 1)
    g = lathe(prof, MOSS, 22, smooth=80, density=density, uv_scale=1.0)
    n = unit(g.v)
    g.v += n * (.010 * noise3(g.v * 38, 5) + .006 * noise3(g.v * 90, 6))[:, None]
    out = [g, ring((0, .004, 0), r + .004, .0034, 26, (0, 1, 0), 1.0, .4, 6).set(mat="mat:blackened-steel")]
    for k in range(10):
        t = np.linspace(-np.pi / 2, 0, 9)
        q = 2 * np.pi * k / 10
        rr = r + .011
        out.append(tube(np.stack([rr * np.cos(t) * math.cos(q), rr * .84 * np.sin(t), rr * np.cos(t) * math.sin(q)], 1), .0015, "mat:blackened-steel", 4, density=.25, caps=False))
    for y in (-.06, -.10):
        x = math.sqrt(max(0, 1 - (y / (r * .84)) ** 2)) * (r + .011)
        out.append(ring((0, y, 0), x, .0015, 24, (0, 1, 0), 1.0, .25, 4).set(mat="mat:blackened-steel"))
    hk = .42
    for k in range(3):
        q = 2 * np.pi * k / 3 + .4
        out.append(tube([(r * math.cos(q), .004, r * math.sin(q)), (0, hk, 0)], .0016, "mat:blackened-steel", 4, density=.25, caps=False))
    return merge(out), hk


def wicker_chair(density=1.1, seed_=4):
    """Edwardian barrel chair in split cane: one woven shell that flows from the back into the arms, plaited rims,
    pole legs with a braced frame, a striped ticking cushion and a soft pillow. Seat height 0.40 m, front +Z."""
    out = []
    end = math.radians(122)

    def top(ph):
        q = np.abs(ph) / end
        return .60 + .29 * (1 - smoothstep(.18, .72, q)) - .055 * smoothstep(.72, 1, q)

    def shell(ph, y, off=0.0):
        lean = np.clip((y - .20) / .65, 0, 1)
        rx, rz = .315 + .055 * lean + off, .305 + .050 * lean + off
        back = np.clip(np.cos(ph), 0, 1)
        return np.stack([rx * np.sin(ph), y, -rz * np.cos(ph) - .055 * lean ** 1.3 * back + .02], -1)
    nph = 44
    ph = np.linspace(-end, end, nph + 1)
    for off, y0, flip, dn in ((0, .165, False, density), (-.016, .34, True, density)):
        v = np.linspace(0, 1, 11)
        Y = y0 + (top(ph)[:, None] - y0) * v[None]
        P = shell(ph[:, None], Y, off)
        arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[:, 5], axis=0), axis=1))]
        uv = np.stack([np.broadcast_to(arc[:, None], Y.shape), Y], -1)
        g = grid(P, CANE, uv=uv, lm=np.stack([uv[..., 0], Y - y0], -1), smooth=80, density=dn)
        q = g.v[np.maximum(g.f, 0)]
        nn, m = np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1]), q.mean(1) * [1, 0, 1]
        if ((nn * m).sum() < 0) != flip:
            g.flip()
        out.append(g)
    # plaited rim: up the front post, along the arm, over the back and down again
    rim = shell(ph, top(ph), -.008)
    f0, f1 = rim[0], rim[-1]
    drop = lambda e: np.array([[e[0] * .985, .03, e[2] + .030], [e[0] * .99, .20, e[2] + .028], [e[0] * .995, .38, e[2] + .024], [e[0], e[1] - .075, e[2] + .020], [e[0], e[1] - .018, e[2] + .012]])
    path = spline(np.vstack([drop(f0), rim[1:-1:2], drop(f1)[::-1]]), 84)
    out.append(tube(path, .0195, PLAIT, 9, density=density))
    # front apron, seat rail and lower rim
    s = np.linspace(-1, 1, 15)
    fx, fz = f1[0] * .97, f1[2] + .022
    front = np.stack([fx * s, 0 * s, fz + .115 * (1 - s ** 2) ** .8], 1)
    v = np.linspace(0, 1, 5)
    sag = lambda y: np.where(y < .2, .045 * (1 - np.abs(s)[:, None] ** 2.5), 0)
    Y = np.broadcast_to(.17 + .20 * v[None], (15, 5)) + .05 * (1 - v[None]) * (1 - s[:, None] ** 2)
    P = np.stack([np.broadcast_to(front[:, :1], Y.shape), Y, np.broadcast_to(front[:, 2:], Y.shape)], -1)
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(front, axis=0), axis=1))]
    out.append(grid(P, CANE, uv=np.stack([np.broadcast_to(arc[:, None], Y.shape), Y], -1), smooth=80, density=density))
    out.append(tube(front + [0, .372, .003], .015, PLAIT, 8, density=density))
    out.append(tube(np.stack([P[:, 0, 0], P[:, 0, 1], P[:, 0, 2] + .003], 1), .0085, CANE, 7, density=.8))
    out.append(tube(shell(ph[::2], np.full(23, .165), .002), .0105, CANE, 7, density=.8))
    out.append(tube(shell(ph[2:-2:2], np.full(21, .365), .004), .0062, CANE, 6, density=.6))
    # woven seat under the cushion
    q = np.linspace(-1, 1, 9)
    U, W_ = np.meshgrid(q, np.linspace(0, 1, 7), indexing="ij")
    zf = np.interp(U, s, front[:, 2])
    zb = -.285 * np.sqrt(np.clip(1 - (U * .98) ** 2, 0, 1)) + .02
    out.append(grid(np.stack([U * fx * .99, np.full(U.shape, .372), zf + (zb - zf) * W_], -1), CANE, smooth=60, density=.6))
    # back legs, stretchers and curved braces
    for sx in (-1, 1):
        a = np.array([sx * .235, .012, -.235])
        out.append(tube([a, a + [sx * .012, .20, -.012], a + [sx * .015, .38, -.018]], .0145, "own:cane-pole", 9, density=.7))
        fr = np.array([sx * abs(f1[0]) * .985, .10, f1[2] + .03])
        out.append(tube([a + [0, .085, 0], fr], .0085, "own:cane-pole", 7, density=.5))
        for p0, p1 in ((fr + [0, .08, -.0], fr + [-sx * .10, .10, .055]),):
            out.append(tube(spline([p0 - [0, .10, 0], (p0 + p1) / 2 + [-sx * .012, -.012, .01], p1], 7), .0068, "own:cane-pole", 6, density=.4))
        for y in (.045, .33):                                            # cane binding on the poles
            out.append(tube([a + [0, y - .014, 0], a + [sx * .001, y + .014, 0]], .0168, CANE, 9, density=.5))
    out.append(tube([(-.235, .10, -.235), (.235, .10, -.235)], .0085, "own:cane-pole", 7, density=.5))
    out.append(tube(np.stack([front[:, 0] * .985, np.full(15, .10), front[:, 2] * .80 + .03], 1), .0085, "own:cane-pole", 7, density=.5))
    # cushion and pillow
    def round_(P):
        k = np.clip((np.abs(P[..., 0]) / .262) ** 2.6, 0, 1)
        z = P[..., 2]
        P = P.copy()
        P[..., 2] = z * (1 - .30 * k) + .02 * (1 - k)
        P[..., 1] += .010 * noise3(P * 7, seed_) - .012 * np.exp(-((P[..., 0] ** 2 + P[..., 2] ** 2) / .022)) * (P[..., 1] > 0)
        return P
    c = softbox((.524, .092, .50), .034, "own:ticking", 4, (.004, .020, .004), density, "-y", round_)
    out.append(c.at(0, .425, .048))
    seam = np.array([(x, 0, z) for x, z in _outline(.262, .25, .034)])
    k = np.clip((np.abs(seam[:, 0]) / .262) ** 2.6, 0, 1)
    seam[:, 2] = seam[:, 2] * (1 - .30 * k) + .02 * (1 - k)
    for y in (.034, -.030):
        out.append(tube(seam * [1.004, 1, 1.004] + [0, .425 + y, .048], .0036, "own:ticking", 5, closed=True, density=.5))
    p = softbox((.40, .30, .10), .036, "own:pillow", 4, (.004, .004, .042), density, "", lambda P: P + np.stack([0 * P[..., 0], .012 * noise3(P * 8, 3), .010 * noise3(P * 9, 4)], -1) * 1.0)
    out.append(p.tf(T(-.035, .615, -.175), RX(-17), RZ(5)))
    return merge(out)


def _outline(a, b, r, n=5):
    p = []
    for cx, cz, t0 in ((a - r, -(b - r), -90), (a - r, b - r, 0), (-(a - r), b - r, 90), (-(a - r), -(b - r), 180)):
        p += arc_pts(cx, cz, r, t0, t0 + 90, n)
    return p + [p[0]]


def iron_table(r=.215, h=.60, density=1.0):
    """Small cast-iron garden table: slate top in an iron rim, three cabriole legs with scroll feet."""
    out = [lathe(_clean_([(0, h - .016), (r - .006, h - .016), (r - .002, h - .012), (r - .002, h - .002), (r - .006, h), (0, h + .0002)]), "own:slate", 34, smooth=35, density=density),
           lathe(_clean_([(r - .012, h - .034), (r + .002, h - .034)] + arc_pts(r + .003, h - .028, .006, -90, 60, 4) + [(r + .002, h - .010), (r - .001, h - .006)]), IRON, 34, density=density * .8)]
    flat = np.array([(-.010, -.006), (-.010, .006), (0, .009), (.010, .006), (.010, -.006), (0, -.009), (-.010, -.006)])
    for k in range(3):
        leg = spline([(r - .012, h - .030, 0), (r - .055, h * .70, 0), (.045, h * .42, 0), (.075, h * .20, 0), (r * .86, .030, 0), (r * 1.02, .010, 0), (r * 1.05, .034, 0), (r * .96, .040, 0)], 26)
        out.append(bar(leg, (0, 0, 1), flat, density=.7).tf(RY(120 * k + 20)))
    out.append(ring((0, h * .42, 0), .046, .006, 18, (0, 1, 0), 1.0, .5, 6))
    return merge(out)


def teacup(density=1.6):
    cup = _clean_([(.0, .004), (.019, .004), (.020, 0), (.0225, 0), (.0225, .005), (.026, .010), (.036, .028), (.0405, .048), (.0425, .058), (.0415, .0585), (.0385, .046), (.033, .028), (.022, .012), (0, .010)])
    sau = _clean_([(.0, .002), (.026, .002), (.028, 0), (.031, 0), (.050, .009), (.070, .0155), (.0705, .017), (.050, .0115), (.031, .005), (0, .0045)])
    hnd = tube(spline([(.039, .046, 0), (.056, .050, 0), (.063, .036, 0), (.052, .021, 0), (.033, .021, 0)], 12), np.linspace(.0034, .0028, 12), "own:china", 7, density=.6)
    tea = disc(.0368, .042, .042, "own:tea", 22, density=.6)
    return merge(lathe(sau, "own:china", 24, density=density), merge(lathe(cup, "own:china", 22, density=density), hnd, tea).at(0, .0045, 0))


def staging(w=1.10, tiers=3, rise=.235, tread=.215, density=.9):
    """Stepped plant staging in pine, as in an auricula theatre. Origin on the floor at the middle of the back."""
    out = []
    H = rise * tiers
    for sx in (-1, 0, 1):
        x = sx * (w / 2 - .03)
        for i in range(tiers):
            y = H - rise * i
            z = .02 + tread * (i + .5)
            out.append(pine((.026, y - .022, .042), (x, (y - .022) / 2, z + tread * .30), "y", .003, "-y", density * .7))
            out.append(pine((.026, .045, tread), (x, y - .046, z), "z", .003, "", density * .6))
        out.append(pine((.026, H - .02, .042), (x, H / 2 - .01, .035), "y", .003, "-y", density * .5))
    for i in range(tiers):
        y = H - rise * i
        for k in range(2):
            pw = tread / 2
            out.append(pine((w + R.rng.uniform(-.006, .006), .022, pw - .006), (R.rng.normal(0, .002), y - .011, .02 + tread * i + pw * (k + .5)), "x", .003, "", density))
    return merge(out)
