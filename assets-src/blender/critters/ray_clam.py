"""Motoro stingray and Asian clam.
blender --background --factory-startup --python ray_clam.py -- [ids] [--shoot views] [--samples 64] [--res 1100x760] [--publish]
Without --publish everything stays in assets-src/renders/ray-clam. --publish writes the GLB and the cutout to public/assets/critters and changes only the two rows of index.json.
Work frame as in critlib: Z up, front +X, left side +Y.
"""
import json, os, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import warnings; warnings.simplefilter("ignore")
import critlib
from critlib import *
from scipy.spatial import Delaunay

AREA = os.path.join(ROOT, "assets-src", "renders", "ray-clam")
PUBLIC = critlib.OUT
critlib.WORK = critlib.OUT = AREA                                              # drafts never touch public/
os.makedirs(AREA, exist_ok=True)
RIM = 0.8                                                                      # part id 8: soft outer half of the disc
V3 = lambda *q: np.array(q, float)
along = lambda P: clamp(0.5 - P[..., 0])

# critlib.pack finds islands through shared vertices. Vertices that are doubled only for their colours have to look welded to it.
_pack = critlib.pack
def pack(parts, margin):
    keep = [(p, p.V, p.F) for p in parts]
    for p in parts:
        _, idx, inv = np.unique(np.round(p.V / 1e-6).astype(np.int64), axis=0, return_index=True, return_inverse=True); p.V, p.F = p.V[idx], inv.ravel()[p.F]
    try: _pack(parts, margin)
    finally:
        for p, V, F in keep: p.V, p.F = V, F
critlib.pack = pack

# The hidden-face test looks at four points per triangle, so a sliver can be missed. One extra ring of faces stays around everything visible.
# Parts marked whole keep all faces, because their copies stand elsewhere.
_cull = critlib.cull_hidden
def cull_hidden(parts):
    was = [(p.F, p.uv, p.param) for p in parts]; _cull(parts)
    for p, (F, uv, param) in zip(parts, was):
        seen = np.zeros(len(p.V), bool); seen[p.F] = True; k = np.ones(len(F), bool) if getattr(p, "whole", False) else seen[F].any(1); p.F, p.uv, p.param = F[k], uv[k], param[k]
critlib.cull_hidden = cull_hidden


def relax_uv(p, weight, island, cut, rounds=120):
    """As-rigid-as-possible unwrap that starts from the UVs the part already has. island: number per face. Corners of one vertex with a different cut stay apart."""
    for i in np.unique(island):
        m = island == i; _, first, F = np.unique(p.F[m].ravel() * 2 + cut[m].ravel(), return_index=True, return_inverse=True); q = Part(f"{p.name} island {i}"); q.F, q.uv = F.reshape(-1, 3), p.uv[m]; q.V = p.V[p.F[m].ravel()[first]]; _relax(q, weight[m], rounds); p.uv[m] = q.uv + [9 * i, 0]

def _relax(p, w, rounds):
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import splu
    n = len(p.V); U = np.zeros((n, 2)); c = np.zeros(n); np.add.at(U, p.F, p.uv); np.add.at(c, p.F, 1); U /= np.maximum(c, 1)[:, None]; T = p.V[p.F]; e1, e2 = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    l1 = np.linalg.norm(e1, axis=1); ax = e1 / np.maximum(l1, 1e-12)[:, None]; h = np.linalg.norm(np.cross(ax, e2), axis=1); X = np.stack([np.zeros((len(T), 2)), np.stack([l1, 0 * l1], -1), np.stack([(e2 * ax).sum(1), h], -1)], 1);
    area = lambda U_: np.cross(U_[p.F[:, 1]] - U_[p.F[:, 0]], U_[p.F[:, 2]] - U_[p.F[:, 0]]); turn = area(U).sum() < 0
    if turn: U[:, 0] *= -1
    pairs = [((k + 1) % 3, (k + 2) % 3, k) for k in range(3)]; cot = [clamp((((X[:, i] - X[:, k]) * (X[:, j] - X[:, k])).sum(1)) / np.maximum(np.abs(np.cross(X[:, i] - X[:, k], X[:, j] - X[:, k])), 1e-9), .05, 8) * w for i, j, k in pairs]
    I, J, W = [np.concatenate(q) for q in zip(*[(p.F[:, i], p.F[:, j], q) for (i, j, k), q in zip(pairs, cot)])]; L = coo_matrix((np.r_[W, W, -W, -W], (np.r_[I, J, I, J], np.r_[I, J, J, I])), shape=(n, n)).tocsc(); L = splu(L + coo_matrix((np.full(n, 1e-7), (range(n), range(n))), shape=(n, n)).tocsc())
    for _ in range(rounds):
        M = sum(q[:, None, None] * np.einsum("ni,nj->nij", U[p.F[:, i]] - U[p.F[:, j]], X[:, i] - X[:, j]) for (i, j, k), q in zip(pairs, cot)); a = np.arctan2(M[:, 1, 0] - M[:, 0, 1], M[:, 0, 0] + M[:, 1, 1]); R = np.stack([np.stack([np.cos(a), -np.sin(a)], -1), np.stack([np.sin(a), np.cos(a)], -1)], 1); b = np.zeros((n, 2))
        for (i, j, k), q in zip(pairs, cot): d = q[:, None] * np.einsum("nij,nj->ni", R, X[:, i] - X[:, j]); np.add.at(b, p.F[:, i], d); np.add.at(b, p.F[:, j], -d)
        U = L.solve(b)
    A = area(U); big = l1 * h > 1e-7; print(f"  {p.name}: unwrap, {int(((A < 0) & big).sum())} folded of {len(A)}, area ratio 5/50/95 % {np.percentile((A / np.maximum(l1 * h, 1e-12))[big & (w >= 1)], (5, 50, 95)).round(2)}")
    if turn: U[:, 0] *= -1
    p.uv = U[p.F]


# ================================================================ motoro stingray
CX = 0.2275                                                                    # centre of the disc; the front is at x = 0.5 and the tail tip at x = -0.5

class Around:
    """Smooth even function of the angle (degrees from the front, 0..180)."""
    def __init__(s, *keys, blur=3.0):
        s.d = np.linspace(-180, 180, 7201); r = Curve1(*keys)(np.abs(s.d)); r = ndimage.gaussian_filter1d(r[:-1], blur * 20, mode="wrap"); s.r = np.r_[r, r[0]]
    def __call__(s, th): return np.interp(np.degrees(th), s.d, s.r)

rho = Around((0, .2724), (6, .2712), (16, .2670), (40, .2600), (70, .2535), (95, .2525), (120, .2585), (140, .2700), (154, .2800), (163, .2800), (171, .2640), (180, .2440), blur=2.2)      # outline of the disc
core = Around((0, .74), (22, .72), (36, .66), (55, .55), (80, .50), (125, .50), (160, .52), (180, .55), blur=6)     # where the stiff middle ends, as a fraction of the outline
_th = np.linspace(0, np.pi, 4001); _xy = np.stack([CX + rho(_th) * np.cos(_th), rho(_th) * np.sin(_th)], -1); _arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(_xy, axis=0), axis=1))]; _arc = _arc / _arc[-1]

def polar(x, y): dx = x - CX; th = np.arctan2(y, dx); return np.hypot(dx, y) / rho(th), th
def rim_at(th): return np.interp(np.abs(th), _th, _arc)                         # 0 at the front, 1 at the back, the same on both sides
def tail_free(x, y): return 1 - (1 - smooth(.034, .080, np.abs(y))) * smooth(.12, .02, x)   # the disc does not move where the tail leaves it
def flex(x, y): r, th = polar(x, y); t = clamp((r - core(th)) / (1 - core(th))); return t ** 1.5 * tail_free(x, y)

# ---- tail: half width, half height, height of the lower fold
TW = Curve1((.12, .037), (.06, .0365), (0, .0345), (-.05, .0312), (-.12, .0260), (-.20, .0200), (-.28, .0145), (-.36, .0096), (-.44, .0056), (-.50, .0018))
TH = Curve1((.12, .024), (.06, .0238), (0, .0230), (-.05, .0212), (-.12, .0184), (-.20, .0152), (-.28, .0118), (-.36, .0082), (-.44, .0050), (-.50, .0016))
FOLD = Curve1((-.20, 0), (-.25, .0035), (-.32, .0070), (-.40, .0080), (-.46, .0060), (-.499, .0004))
TZ = lambda x: TH(x) + FOLD(x) * 0.95 + 0.0008 + .0040 * smooth(-.075, -.008, x)
EYE_C, EYE_R = V3(.3700, .0445, .0695), .0142
GAZE = norm(V3(.26, .84, .42))

def lift(x, y):
    """Resting shape of the soft rim: low, irregular waves, and the back edge draped over the pelvic fins."""
    r, th = polar(x, y); a = np.degrees(th); t = clamp((r - .55) / .45, 0, 1.2) ** 2
    w = .5 + .30 * np.sin(np.radians(a * 5 + 40)) + .22 * np.sin(np.radians(a * 9 - 75)) + .12 * np.sin(np.radians(a * 14 + 10))
    return t * tail_free(x, y) * .0058 * clamp(w, 0, 1.2) + .0055 * clamp(r, 0, 1.1) ** 4 * np.exp(-((np.abs(a) - 161) / 20) ** 2)

def under(x, y): r, _ = polar(x, y); return .0024 * clamp(r, 0, 1.1) ** 4 + lift(x, y)

def spiracle(x, y):
    """Normalised distance from the middle of the spiracle: 1 at its edge."""
    dx, dy = x - .3345, np.abs(y) - .0565; c, s = math.cos(math.radians(152)), math.sin(math.radians(152)); u, v = dx * c + dy * s, -dx * s + dy * c
    return np.sqrt((u / .0205) ** 2 + (v / (.0112 + .0024 * u / .0205)) ** 2)

def thick(x, y):
    r, th = polar(x, y); ay = np.abs(y); q = 1 - r ** 2.1; wing = .0355 * np.sign(q) * np.abs(q) ** 1.12; edge = smooth(1.0, .86, r)
    w = np.interp(x, [-.06, .02, .10, .20, .30, .36, .41, .46], [.036, .046, .064, .078, .080, .068, .056, .044]); lon = Curve1((-.05, .70), (.0, .74), (.06, .78), (.12, .86), (.20, .97), (.28, 1.0), (.33, .97), (.37, .84), (.405, .58), (.44, .27), (.48, .03), (.52, 0))(x)
    h = wing + .0455 * np.exp(-(ay / w) ** 2.7) * lon * edge
    h = h + .0022 * np.exp(-((ay - .030) / .010) ** 2) * smooth(.12, .18, x) * smooth(.33, .27, x) - .0022 * np.exp(-(y / .007) ** 2) * smooth(.10, .16, x) * smooth(.35, .30, x)      # muscle on both sides of a shallow groove along the spine
    ridge = (TZ(x) + TH(x)) / (1 + (ay / (TW(x) * 1.25)) ** 3) * smooth(.16, .05, x) + .0008 - .0024 * smooth(.055, -.015, x); h = smax(h, np.where(x < .17, ridge * (.0 + smooth(1.0, .87, r)), 0), .010)      # the skin rises to the root of the tail
    d = np.sqrt(((x - .3690) / 1.12) ** 2 + (ay - .0400) ** 2); h = h + .0252 * np.exp(-(d / .0207) ** 3.4)                          # eye mounds
    q = spiracle(x, y); h = h + .0040 * np.exp(-((q - 1.20) / .26) ** 2) * (1 - .4 * smooth(.35, .32, x)) - .0250 * smooth(1.02, .52, q)
    return h + .0016 * np.exp(-((x - .425) / .02) ** 2 - (y / .02) ** 2)                                                                  # tip of the snout cartilage

def into_tail(x, y, z, side):
    """Both skins of the disc run into the tail at a flat angle, so neither the back nor the belly ends in a step there."""
    ay = np.abs(y); k = np.maximum(TH(x) * np.sqrt(np.maximum(1 - (ay / TW(x)) ** 2, 0)) - .0050, 0) * smooth(.032, .022, ay); return lerp(z, TZ(x) + side * k, smooth(.047, .030, ay) * smooth(.040, -.006, x))
def back(x, y): return np.stack([x, y, into_tail(x, y, under(x, y) + thick(x, y), 1)], -1)
def belly(x, y): return np.stack([x, y, into_tail(x, y, under(x, y), -1)], -1)

def field_normal(fn, x, y, h=1.5e-3): return norm(np.cross(fn(x + h, y) - fn(x - h, y), fn(x, y + h) - fn(x, y - h)))

NA, NR = 96, 7                                                                  # vertices around the rim, steps across the soft part
def rings():
    s = np.arange(NA) / (NA / 2); s = np.where(s > 1, s - 2, s); th = np.sign(s) * np.interp(np.abs(s), _arc, _th); th[NA // 2] = np.pi
    return th

def disc(name, fn, fine, paint, uvscale, top):
    """Structured rings in the soft half, a triangulated middle with small triangles where fine(x, y) asks for them."""
    th = rings(); t = np.linspace(0, 1, NR + 1); r = core(th)[None] * (1 - t[:, None]) + t[:, None]; R = r * rho(th)[None]; X, Y = CX + R * np.cos(th), R * np.sin(th); Y[np.abs(Y) < 1e-9] = 0
    ring = np.stack([X, Y], -1).reshape(-1, 2); inner = ring[:NA]
    rng = np.random.default_rng(5); pts = [p for p in inner]; x = .40                                                                        # left half by dart throwing, right half is its mirror image
    mids = []; x = CX + inner[0, 0] - CX - .012
    while x > inner[NA // 2, 0] + .008: mids.append((x, 0.0)); x -= float(fine(np.array([x]), np.array([0.0]))[0]) * .9
    pts += [np.array(m) for m in mids]; seeds = []
    if top:
        for q, n in ((1.02, 18), (.62, 12)):                                                                                                 # clean edge around the spiracle
            a = np.linspace(0, 2 * np.pi, n, endpoint=False); c, s = math.cos(math.radians(152)), math.sin(math.radians(152)); u, v = .0205 * q * np.cos(a), q * (.0112 + .0024 * q * np.cos(a)) * np.sin(a); seeds += list(zip(.3345 + u * c - v * s, .0565 + u * s + v * c))
    P = np.array(pts); cand = rng.random((60000, 2)) * [.40, .20] + [.03, 0]; ra, ta = polar(cand[:, 0], cand[:, 1]); cand = cand[ra < core(ta) * .965]; D = fine(cand[:, 0], cand[:, 1]); acc = [np.array(s) for s in seeds]; Q = np.array(list(P) + acc)
    for c, d in zip(cand, D):
        if 2 * c[1] < d or ((Q - c) ** 2).sum(1).min() < d * d: continue
        Q = np.vstack([Q, c]); acc.append(c)
    acc = np.array(acc); I = np.vstack([P[NA:], acc, acc * [1, -1]]); XY = np.vstack([ring, I]); nring = len(ring)
    mid = np.vstack([inner, I]); tri = Delaunay(mid).simplices; c = mid[tri].mean(1); rr, tt = polar(c[:, 0], c[:, 1]); a2 = np.cross(mid[tri[:, 1]] - mid[tri[:, 0]], mid[tri[:, 2]] - mid[tri[:, 0]]); tri = tri[(rr < core(tt) * 1.0005) & (np.abs(a2) > 1e-9)]
    dup = len(XY); XY = np.vstack([XY, inner])                                                                                              # the first ring exists twice: once stiff, once soft, so no triangle blends two part ids
    remap = np.r_[np.arange(NA) + dup, np.arange(len(I)) + nring]; F = [remap[tri]]; j = np.arange(NA); k = (j + 1) % NA
    for i in range(NR):
        a, b, c_, d_ = i * NA + j, (i + 1) * NA + j, (i + 1) * NA + k, i * NA + k; alt = (np.stack([a, b, c_], -1), np.stack([a, c_, d_], -1)) ; oth = (np.stack([a, b, d_], -1), np.stack([b, c_, d_], -1)); m = (j < NA // 2)[:, None]
        F += [np.where(m, alt[0], oth[0]), np.where(m, alt[1], oth[1])]                                                                       # mirrored diagonals
    F = np.vstack(F); e = XY[F]; w = np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]); bad = (w < 0) == top; F[bad] = F[bad][:, ::-1]
    p = Part(name); x, y = XY.T; p.fn, p.paint, p.param, p.uv = fn, paint, XY[F], XY[F] * uvscale; p.V, p.F = fn(x, y), F
    p.N = field_normal(fn, x, y) * (1 if top else -1); _, th_ = polar(x, y); soft = np.zeros(len(XY), bool); soft[:nring] = True
    p.C = np.stack([along(p.V), np.where(soft, flex(x, y), 0), np.where(soft, RIM, BODY), rim_at(th_)], -1); p.C[:NA, 1] = 0; return p


class Ocelli:
    """Eye spots of the back and the tail base, laid out in plan. Largest over the middle, small and simple towards the rim."""
    def __init__(s, seed=11):
        rng = np.random.default_rng(seed); n = 40000; x = rng.uniform(-.20, .50, n); y = rng.uniform(-.27, .27, n); r, th = polar(x, y); on = (r < .985) | ((x < .02) & (np.abs(y) < TW(np.maximum(x, -.5)) * np.interp(x, [-.05, .0], [1.25, .8]))); x, y, r = x[on], y[on], r[on]
        tail = np.maximum(smooth(.06, -.02, x) * (np.abs(y) < TW(x) * 1.3), 0); size = np.interp(r, [0, .35, .60, .80, .92, 1.0], [.0225, .0205, .0165, .0115, .0072, .0042]); size = np.where(tail > .5, np.interp(x, [-.20, -.08, .02], [.0042, .0068, .0095]), size); size = size * rng.uniform(.84, 1.12, len(x)); head = np.hypot(x - .385, np.abs(y) - .02); size = size * lerp(.62, 1, smooth(.03, .09, head))
        o = np.argsort(-size + rng.uniform(0, .006, len(x))); C = np.zeros((0, 3)); eye = np.array([[.370, .043], [.3345, .0565]])
        for i in o:
            if min(np.hypot(x[i] - e[0], abs(y[i]) - e[1]) for e in eye) < .021 + size[i]: continue
            if len(C) and (np.hypot(C[:, 0] - x[i], C[:, 1] - y[i]) < (C[:, 2] + size[i]) * 1.17 + .0022).any(): continue
            C = np.vstack([C, [x[i], y[i], size[i]]])
        s.c = C; s.rnd = rng.random((len(C), 6)); print(f"  {len(C)} ocelli")
    def __call__(s, x, y):
        """yellow core, position inside the core (0 middle, 1 edge), black ring, pale halo, random value of the spot"""
        W = np.stack([x, y, 0 * x], -1); w = np.stack([x + .0019 * fbm(W, 60, 2, 5) + .0003 * vnoise(W, 260, 8), y + .0019 * fbm(W, 60, 2, 6) + .0003 * vnoise(W, 260, 9)], -1); n = len(x); coreC, pos, ring, halo, rv = np.zeros(n), np.ones(n), np.zeros(n), np.zeros(n), np.zeros(n); t = cKDTree(w)
        for (cx, cy, R), q in zip(s.c, s.rnd):
            i = np.array(t.query_ball_point((cx, cy), R * 1.9), int)
            if not len(i): continue
            d = w[i] - [cx, cy]; a = q[0] * np.pi; e = 1 + .24 * q[1]; u, v = d[:, 0] * math.cos(a) + d[:, 1] * math.sin(a), -d[:, 0] * math.sin(a) + d[:, 1] * math.cos(a); k = np.hypot(u / e, v * e) / R
            small = float(smooth(.0105, .0050, R)); c0 = lerp(.56, .74, small) * (.92 + .16 * q[2]); aa = .055 + .0009 / R
            c = smooth(c0 + aa, c0 - aa, k); b = smooth(c0 - aa, c0 + aa, k) * smooth(1.05 + aa, .92 - aa, k) * lerp(1.0, .72, small); h = np.exp(-((k - 1.20) / .16) ** 2) * (1 - small * .6)
            coreC[i] = np.maximum(coreC[i], c); pos[i] = np.minimum(pos[i], k / c0); ring[i] = np.maximum(ring[i], b); halo[i] = np.maximum(halo[i], h); rv[i] = np.where(c > .01, q[3], rv[i])
        return coreC, pos, ring * (1 - coreC), halo, rv


def skin_top(c, eyes, yp=None):
    """Colour and relief of the upper side for the disc, the tail and the pelvic fins; x and y of the plan carry the pattern."""
    P, N = c["P"], c["N"]; x, y = P[:, 0], P[:, 1]; Q = P * [1, 1, .6]; r, th = polar(x, y); img, soft_ = plate("critters/snail-skin.png"), plate("critters/snail-skin.png", 9)
    g = lum(triplanar(img, P, N, .20)) / np.maximum(lum(triplanar(soft_, P, N, .20)), 1e-3); fine = lum(triplanar(img, P + 1.7, N, .095)) / np.maximum(lum(triplanar(soft_, P + 1.7, N, .095)), 1e-3)
    n1, n2, n3 = fbm(Q, 11, 4, 1), fbm(Q, 38, 4, 2), fbm(Q, 150, 3, 3); worm = 1 - np.abs(vnoise(Q + .004 * np.stack([n2, n3, n1], -1), 62, 4)) * 2.4
    col = mix(hexc("#38291a"), hexc("#745a39"), clamp(.46 + .55 * n1 + .36 * n2 + .22 * n3)); col = mix(col, hexc("#8c7049"), .40 * smooth(.30, .95, worm) * (.6 + .5 * n2)); col = mix(col, hexc("#221810"), .45 * smooth(.15, .75, vnoise(Q, 27, 7) + .4 * n3))
    d, _, q = spots(P, .0062, 21); col = mix(col, np.where((q < .5)[:, None], hexc("#2a1d12"), hexc("#a88d5d")), .55 * smooth(.0022, .0007, d) * (np.abs(q - .5) > .16))
    co, pos, ring, halo, rv = eyes(x, y if yp is None else yp); col = mix(col, hexc("#977a4b"), .42 * halo * (1 - ring)); col = mix(col, hexc("#110c08"), .93 * ring)
    yel = mix(hexc("#ee9f12"), hexc("#c96206"), clamp(.25 + .75 * smooth(.35, 1.0, pos) + .30 * n2 + .30 * (rv - .5))); yel = yel * (1 - .30 * smooth(.25, .75, n3 + .35 * n2) - .12 * smooth(.5, .0, pos))[:, None]; col = mix(col, yel, .97 * co)
    disc_ = smooth(1.03, .99, r); pale = smooth(.93, .985, r + .012 * n2) * disc_; col = mix(col, hexc("#a48a5e"), .38 * pale * (1 - .8 * co) * (1 - .6 * ring))
    col = col * (.70 + .30 * clamp(g, .2, 1.8))[:, None] * (.86 + .14 * clamp(fine, .2, 1.8))[:, None]
    dn, _, q2 = spots(P, .0088, 31); den = np.sqrt(clamp(1 - (dn / (.0011 + .0011 * q2)) ** 2)) * smooth(.75, .35, r) * (q2 > .25); col = mix(col, clamp(col * 1.5 + .012), .45 * den)                       # skin teeth along the middle
    rays = np.sin(np.abs(th) * 170 + 5 * n1 + 2 * n2) * smooth(-.3, .5, n2 + n1) * smooth(.45, .70, r) * smooth(1.0, .93, r) * disc_
    return col, dict(g=g, fine=fine, n1=n1, n2=n2, n3=n3, den=den, rays=rays, r=r, th=th, co=co, ring=ring)

def paint_back(eyes):
    def f(c):
        P = c["P"]; x, y = P[:, 0], P[:, 1]; col, a = skin_top(c, eyes); q = spiracle(x, y); hole = smooth(1.03, .88, q); lipq = np.exp(-((q - 1.10) / .16) ** 2)
        col = mix(col, hexc("#9d8a68"), .35 * lipq); col = mix(col, mix(hexc("#3b2a1b"), hexc("#070504"), smooth(.96, .60, q)), .985 * hole); e = np.linalg.norm(P - EYE_C * np.where(y[:, None] < 0, [1, -1, 1], [1, 1, 1]), axis=1); lid = np.exp(-((e - EYE_R * 1.10) / .0022) ** 2); col = col * (1 - .45 * lid)[:, None]
        pore = 0
        for s_ in (1, -1):                                                                                                                  # sensory canals on the head
            pore = np.maximum(pore, np.exp(-((y * s_ - (.074 + .035 * np.sin((x - .20) * 11))) / .0011) ** 2) * smooth(.14, .20, x) * smooth(.40, .34, x))
        return dict(col=col, rough=clamp(.37 + .06 * a["n3"] - .05 * a["ring"] + .05 * (1 - a["g"]), .2, .6) + .55 * hole, disp=.00030 * clamp(a["g"] - 1, -1, 1) + .00012 * clamp(a["fine"] - 1, -1, 1) + .00030 * a["den"] + .00009 * a["rays"] + .0009 * a["n2"] * smooth(1, .8, a["r"]) - .0004 * pore, cav=clamp(.80 + .20 * a["g"]) * (1 - .55 * hole) * (1 - .30 * lid))
    return f

def paint_belly(c):
    P, N = c["P"], c["N"]; x, y = P[:, 0], P[:, 1]; ay = np.abs(y); r, th = polar(x, y); img, soft_ = plate("critters/axolotl-skin.png"), plate("critters/axolotl-skin.png", 9); sk = triplanar(img, P, N, .30); g = lum(sk) / np.maximum(lum(triplanar(soft_, P, N, .30)), 1e-3); n1, n2, n3 = fbm(P, 9, 4, 41), fbm(P, 42, 4, 42), fbm(P, 170, 3, 43)
    col = mix(hexc("#efe7d8"), hexc("#e6cdbb"), clamp(.38 + .7 * n1 + .25 * n2)); col = mix(col, sk, .16); dusk = smooth(.76, 1.0, r + .070 * n1 + .050 * n2 + .05 * smooth(60, 150, np.degrees(np.abs(th)))) * (1 - smooth(.085, .040, ay) * smooth(.10, .03, x)); col = mix(col, mix(hexc("#5f5243"), hexc("#8a7a64"), clamp(.5 + .7 * n2 + .3 * n3)), .86 * dusk); d, _, q = spots(P, .011, 44); col = mix(col, hexc("#6d5d4b"), .5 * smooth(.0032, .0012, d) * (q < .5) * smooth(.55, .85, r)); col = mix(col, hexc("#efe6d2"), .35 * smooth(.975, .995, r))
    # mouth: a gently curved slit with folded lips, in front of it the nasal curtain with its two nostrils
    xm = .3880 - 9.0 * ay ** 2 + .0016 * np.exp(-(y / .006) ** 2); inside = smooth(.0290, .0205, ay); slit = np.exp(-((x - xm) / (.0019 + .0006 * fbm(P, 90, 2, 46))) ** 2) * inside; lips = (np.exp(-((x - xm - .0052) / .0030) ** 2) + np.exp(-((x - xm + .0056) / .0034) ** 2)) * smooth(.031, .024, ay); fold = np.sin(y * 1500 + 4 * n2) * lips; corner = np.exp(-((ay - .0275) / .0022) ** 2 - ((x - .3812) / .0060) ** 2)
    xn = .4075 - 5 * ay ** 2; fr = xn - .0080 + .0005 * np.sin(y * 1500); curtain = smooth(-.0006, .0006, x - fr) * smooth(.4185, .4125, x) * smooth(.0232, .0212, ay); hem = np.exp(-((x - fr) / .0009) ** 2) * smooth(.0232, .0212, ay); nos = np.exp(-(((x - .4085) / .0052) ** 2 + ((ay - .0262) / .0038) ** 2) ** 1.5)
    gill = np.zeros(len(x)); flap = np.zeros(len(x))
    for i in range(5):
        cx, cy, L = .3420 - .0195 * i, .0675 - .0010 * i - .0011 * i * i, .0128 - .0011 * i; a = math.radians(74 + 7 * i); u, v = (x - cx) * math.cos(a) + (ay - cy) * math.sin(a), -(x - cx) * math.sin(a) + (ay - cy) * math.cos(a); v = v + 9 * u * u; m = smooth(L * 1.05, L * .60, np.abs(u)); gill = np.maximum(gill, np.exp(-(v / (.0016 + .0005 * n2)) ** 2) * m); flap = flap + np.exp(-((v - .0046) / .0034) ** 2) * m
    clo = np.exp(-((y / .0017) ** 2 + ((x - .054) / .011) ** 2) ** 1.5); cl2 = np.exp(-((y / .0085) ** 2 + ((x - .054) / .017) ** 2)); girdle = np.exp(-((x - .082 - 3.2 * ay ** 2) / .010) ** 2) * smooth(.085, .055, ay); dark = clamp(slit + .85 * gill + .9 * nos + .8 * clo + .5 * hem + .5 * corner)
    col = mix(col, hexc("#d8a596"), clamp(.42 * clamp(lips) + .38 * clamp(flap) + .40 * cl2 + .20 * curtain)); col = mix(col, hexc("#3b211b"), .92 * dark); vein = smooth(.78, .97, 1 - np.abs(fbm(P, 24, 3, 47)) * 3.2); col = mix(col, hexc("#cf9a8c"), .20 * vein * (1 - dusk))
    return dict(col=col * (.86 + .14 * clamp(g, .3, 1.7))[:, None], rough=.34 + .05 * n3, disp=.0017 * clamp(lips) + .00012 * fold + .0013 * curtain + .0017 * flap - .0026 * slit - .0022 * gill - .0024 * nos - .0014 * clo + .0014 * cl2 + .0016 * girdle + .00018 * clamp(g - 1, -1, 1) + .0009 * n2 + .00016 * np.sin(np.abs(th) * 150) * smooth(.5, .75, r), cav=1 - .45 * dark)


def ray():
    eyes = Ocelli(); parts = []; top_at = lambda x, y: back(np.asarray(x, float), np.asarray(y, float))[..., 2]
    def fine_top(x, y):
        e = np.hypot(x - .3695, np.abs(y) - .0430); s = np.hypot(x - .3345, np.abs(y) - .0565); return np.minimum(np.interp(np.minimum(e, s), [0, .019, .030, .055], [.0062, .0062, .0095, .0150]), np.interp(np.hypot((x - .30) * .8, y), [0, .06, .12], [.0165, .0170, .0215]))
    def fine_bot(x, y): return np.interp(np.hypot((x - .385) * .8, y), [0, .03, .08], [.0115, .0150, .0320])
    parts += [disc("back", back, fine_top, paint_back(eyes), 1.0, True), disc("belly", belly, fine_bot, paint_belly, .50, False)]

    # ---- tail
    x0, x1 = .105, -.5; cx = lambda u: lerp(x0, x1, np.asarray(u, float)); line = lambda u: np.stack([cx(u), 0 * cx(u), TZ(cx(u)) + .004 * smooth(.03, .105, cx(u))], -1)
    def tfn(u, v):
        x = cx(u); a = 2 * np.pi * np.asarray(v, float); c_, s_ = np.cos(a), np.sin(a); k = np.where(s_ > 0, 1 - .10 * np.abs(c_) * np.abs(s_), 1.0); flat = np.where(s_ < 0, np.abs(s_) ** .80 * np.sign(s_), s_)              # slightly peaked above, flattened below
        return line(u) + np.stack([0 * x, TW(x) * c_ * k, TH(x) * flat * k + .0014 * np.exp(-((a % (2 * np.pi) - np.pi / 2) / .22) ** 2) * smooth(.03, -.03, x) * smooth(-.27, -.22, x)], -1)
    def tp(c):
        P, N, u, v = c["P"], c["N"], c["u"], c["v"]; x = P[:, 0]; ph = (v - .25 + .5) % 1 - .5; arc = -ph * 2 * np.pi * TW(x); col, a = skin_top(c, eyes, lerp(P[:, 1], arc, smooth(.0, -.05, x))); far = smooth(-.10, -.24, x); up = np.sin(2 * np.pi * v); n = a["n2"]; bar = np.sin(x * 205 + 2.2 * vnoise(P * [1, 0, 0], 30, 61) + .9 * np.sin(2 * np.pi * v)) + .7 * n; dark = mix(hexc("#2b1f14"), hexc("#4a3825"), clamp(.5 + n)); light = mix(hexc("#a98a55"), hexc("#d3ab62"), clamp(.5 + .8 * a["n1"] + .5 * n))
        col = mix(col, mix(dark, light, .85 * smooth(.25, .95, bar)), far); pale = mix(mix(hexc("#efe7d8"), hexc("#e6cdbb"), clamp(.38 + .7 * a["n1"] + .25 * n)), mix(hexc("#e6d8c2"), hexc("#b9a388"), clamp(.45 + .9 * n + .5 * far)), smooth(-.02, -.12, x)); col = mix(col, pale, smooth(-.35, -.80, up + .22 * n) * (1 - .55 * far)); return dict(col=col, rough=clamp(.37 + .06 * a["n3"], .2, .6), disp=.0003 * clamp(a["g"] - 1, -1, 1) + .0003 * a["den"] + .0005 * n * smooth(-.45, -.1, x), cav=clamp(.80 + .20 * a["g"]))
    tailG = lambda P: clamp((-.005 - P[..., 0]) / .495); lowu = np.linspace(0, 1, 28) ** 1.0
    parts.append(surface("tail", tfn, lowu, np.linspace(-.25, .75, 15), tp, lambda u, v, P: (along(P), tailG(P), 0 * u + TAIL, 0 * u + 1), closed=True, uvscale=.92, uvfn=lambda U, V, L: np.stack([(x0 - x1) * U, (V - .25) * np.pi * (TW(cx(U)) + TH(cx(U)))], -1)))
    tl = parts[-1]; tl.uv[..., 1] += 9 * (tl.param[..., 0].mean(1) > lowu[14])[:, None]
    crest = lambda x: TZ(x) + TH(x)
    # thorns: one irregular row along the crest, a few beside it; all share one island
    rng = np.random.default_rng(3); spots_ = [(x + rng.uniform(-.003, .003), rng.uniform(-.0016, .0016), rng.uniform(.8, 1.15) * np.interp(x, [-.24, -.05, .03], [.62, 1, .75])) for x in np.arange(-.012, -.232, -.0168)] + [(x, s * TW(x) * .52, .62) for x in (-.062, -.093, -.128, -.160) for s in (1, -1)]
    def thorn(x, y, k):
        z = TZ(x) + TH(x) * math.sqrt(max(1 - (y / float(TW(x))) ** 2, 0)); n_ = norm(V3(0, y / float(TW(x)) ** 2, (z - TZ(x)) / float(TH(x)) ** 2 + 1e-9)); back_ = V3(-1, 0, 0); return V3(x, y, z) - n_ * .0014, np.stack([back_, np.cross(n_, back_), n_], 1), k
    def thfn(u, v): a = 2 * np.pi * np.asarray(v); u = np.asarray(u, float); w = .0050 * (1 - u) ** .85; return np.stack([w * 1.35 * np.cos(a) + .0052 * u ** 1.5, w * .80 * np.sin(a), .0068 * u ** .9], -1)
    def place(o, R, k): return lambda V, N: (V @ R.T * k + o, N @ R.T, False)
    base = surface("thorn", thfn, [0, .45, 1], np.linspace(0, 1, 7), lambda c: dict(col=mix(hexc("#6d5838"), hexc("#bfa679"), smooth(.05, .75, c["u"] + .10 * vnoise(c["P"], 900, 2))), rough=.30), lambda u, v, P: (0 * u, 0 * u, 0 * u + TAIL, 0 * u + 1), closed=True, uvscale=3.0)
    first = None
    for s in spots_:
        f = place(*thorn(*s)); base.whole = True; m = mirrored(base, xf=f); g = tailG(np.array([[s[0], 0, 0]]))[0]; m.C[:, 0] = .5 - s[0]; m.C[:, 1] = g
        if first is None: first = m; o0, R0, k0 = thorn(*s); base.fn = lambda u, v: thfn(u, v) @ R0.T * k0 + o0                          # the bake needs the same frame as the mesh
    base.copies.remove(first); base.V, base.N, base.C = first.V, first.N, first.C; parts.append(base)                                          # the template takes the place of the first copy

    # ---- sting: a flat, serrated dagger that lies on the tail behind its middle
    s0, s1 = -.236, -.334; sx = lambda u: lerp(s0, s1, np.asarray(u, float)); sw = Curve1((0, .0042), (.12, .0052), (.5, .0048), (.8, .0033), (.95, .0012), (1, .0003))
    def sfn(u, v):
        x = sx(u); a = 2 * np.pi * np.asarray(v, float); ser = 1 + .16 * smooth(.18, .3, u) * smooth(1.0, .9, u) * (2 * ((np.asarray(u) * 17) % 1) - 1); z = np.maximum(crest(x), crest(s0) - .075 * (s0 - x)) - .0006 + .0006 * smooth(0, .25, u) + .0010 * smooth(.6, 1, u) - .0034 * smooth(.14, 0, u); w = sw(u)
        return np.stack([x, w * ser * np.cos(a), z + .0026 * np.sin(a) * (w / .0066) ** .5 * (1 - .35 * np.exp(-(np.cos(a) / .25) ** 2) * (np.sin(a) > 0))], -1)
    def sp(c): n = vnoise(c["P"] * [60, 900, 300], 1, 3); g = np.exp(-(np.cos(2 * np.pi * c["v"]) / .26) ** 2); root = smooth(.34, .10, c["u"]); col = mix(mix(hexc("#b99d6c"), hexc("#6e5331"), clamp(.30 + .5 * n + .6 * g)), hexc("#4a3825"), .85 * root); return dict(col=col, rough=.28, cav=1 - .25 * g, disp=-.0003 * g)
    parts.append(surface("sting", sfn, np.linspace(0, 1, 13), np.linspace(-.25, .75, 9), sp, lambda u, v, P: (along(P), tailG(P), 0 * u + TAIL, 0 * u + 1), closed=True, uvscale=1.0))

    # ---- pelvic fins: small rounded lobes under the back edge of the disc
    rootl = Spline([V3(.052, .020, 0), V3(-.010, .024, 0), V3(-.058, .021, 0)]); edge = Spline([V3(.052, .024, 0), V3(.034, .066, 0), V3(-.002, .098, 0), V3(-.038, .1085, 0), V3(-.064, .096, 0), V3(-.0755, .070, 0), V3(-.0745, .044, 0), V3(-.062, .0215, 0)])
    def pel(side):
        def fn(u, v):
            u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); p = rootl(v) * (1 - u[..., None]) + edge(v) * u[..., None]; q = 1 - clamp(u) ** 2.2; th_ = .0046 * q * (1 - .35 * np.abs(2 * v - 1)); out = smooth(.90, 1.02, polar(p[..., 0], p[..., 1])[0]); mid = .0016 + .0011 * u + .0008 * np.sin(v * 9 + 1) * u ** 2 + .0010 * out * u
            root = lerp(.0052, .0115, smooth(.030, -.010, p[..., 0]))      # starts just inside the belly and the side of the tail, then stays below both
            p[..., 2] = lerp(root, mid, smooth(0, .32, u)) + (th_ if side > 0 else -np.minimum(th_, .0014)) * smooth(.0, .30, u); return p
        def paint(c):
            P, u, v = c["P"], c["u"], c["v"]; n = fbm(P, 60, 3, 71); ray_ = np.sin(v * 95 + 2 * n) * smooth(.25, .6, u) * smooth(1, .9, u)
            if side > 0: col, a = skin_top(c, eyes); col = mix(col, hexc("#a98f63"), .55 * smooth(.80, 1.0, u + .06 * n)); g = a["g"]
            else: col = mix(mix(hexc("#efe7d8"), hexc("#e6cdbb"), clamp(.38 + n)), hexc("#7b6b57"), .75 * smooth(.62, 1.0, u + .16 * n)); g = 1 + .2 * n
            return dict(col=col, rough=.38, disp=.00010 * ray_ + .0004 * clamp(g - 1, -1, 1), cav=1)
        def anim(u, v, P): return along(P), flex(P[..., 0], P[..., 1]) * smooth(0, .35, u), 0 * u + RIM, rim_at(polar(P[..., 0], P[..., 1])[1])
        p = surface(f"pelvic{side}", fn, [0, .20, .44, .80, 1], np.linspace(0, 1, 19), paint, anim, uvscale=.85, flip=False)
        want = 1 if side > 0 else -1; c = np.cross(p.V[p.F[:, 1]] - p.V[p.F[:, 0]], p.V[p.F[:, 2]] - p.V[p.F[:, 0]])[:, 2].sum()
        if c * want < 0: p.F, p.uv, p.param = p.F[:, ::-1], p.uv[:, ::-1], p.param[:, ::-1]
        p.N = vnormals(p.V, np.zeros((0, 4), int), p.F); mirrored(p); return p
    parts += [pel(1), pel(-1)]

    # ---- eyes: gold iris, dark slit under a scalloped lid
    side_ = norm(np.cross(V3(0, 0, 1), GAZE)); upv = np.cross(GAZE, side_)
    def efn(u, v): a = 2 * np.pi * np.asarray(v, float); q = np.pi * np.asarray(u, float); return EYE_C + EYE_R * (GAZE * np.cos(q)[..., None] + side_ * (np.sin(q) * np.cos(a))[..., None] + upv * (np.sin(q) * np.sin(a))[..., None])
    def ep(c):
        n = norm(c["P"] - EYE_C); a, b, f = n @ side_, n @ upv, n @ GAZE; fl = vnoise(c["P"], 900, 3); fib = vnoise(np.stack([np.arctan2(b, a) * 9, 0 * a, np.hypot(a, b) * 6], -1), 1, 5); R = np.hypot(a, b); iris = smooth(.86, .80, R + .02 * fl) * (f > 0)
        gold = mix(hexc("#b9862f"), hexc("#3d2610"), clamp(.46 + .60 * fib + .40 * fl)); gold = mix(gold, hexc("#d9ae52"), .50 * np.exp(-((R - .47) / .07) ** 2)); lidc = mix(hexc("#5d482e"), hexc("#2b1f13"), clamp(.5 + fbm(c["P"], 260, 3, 6))); col = mix(lidc, gold, iris); col = mix(col, hexc("#1a110a"), .85 * np.exp(-((R - .84) / .05) ** 2))
        lap = .06 + .045 * np.cos(a * 34); pup = smooth(1.08, .92, np.sqrt((a / .52) ** 2 + ((b + .02) / .33) ** 2)) * smooth(lap + .03, lap - .03, b - .13 + .9 * a * a); return dict(col=mix(col, hexc("#030203"), pup), rough=.11 + .23 * (1 - iris))
    e = surface("eye", efn, np.linspace(0, 1, 10), np.linspace(0, 1, 15), ep, lambda u, v, P: (along(P), 0 * u, 0 * u + EYE, 0 * u + 1), closed=True, uvscale=1.9); mirrored(e); parts.append(e)
    def lfn(u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); a = 2 * np.pi * v; ca, sa = np.cos(a), np.sin(a); q0 = np.radians(50 + 15 * ca ** 2 - 7 * clamp(sa) + 2 * clamp(-sa)); q = lerp(q0, np.pi, clamp((u - .10) / .90)) - .06 * np.sin(np.pi * clamp(u / .2))
        d = GAZE * np.cos(q)[..., None] + side_ * (np.sin(q) * ca)[..., None] + upv * (np.sin(q) * sa)[..., None]; k = .97 + .13 * np.sin(np.pi / 2 * clamp(u / .16)) + .04 * smooth(.15, .5, u) + .10 * smooth(.2, .95, -d[..., 2]) * smooth(.0, .4, u); return EYE_C + d * (EYE_R * k)[..., None]
    def lp(c): col, a = skin_top(c, eyes); edge = smooth(.16, .04, c["u"]); col = mix(col, hexc("#a88a58"), .35 * np.exp(-((c["u"] - .17) / .05) ** 2)); return dict(col=mix(col, hexc("#1d140c"), .8 * edge), rough=.40, disp=.0003 * clamp(a["g"] - 1, -1, 1) + .0004 * a["n3"], cav=1 - .4 * edge)
    l = surface("lid", lfn, [0, .05, .10, .17, .30, .46, .66], np.linspace(0, 1, 17), lp, lambda u, v, P: (along(P), 0 * u, 0 * u + BODY, 0 * u + 1), closed=True, uvscale=1.2); mirrored(l); parts.append(l)

    # ---- soft skin that ends the disc, and the folds of the tail: translucent
    n_end = max(k for k in range(NA // 2) if rho(rings()[k]) * np.sin(rings()[k]) > .040 or k < 20); s_end = n_end / (NA // 2)
    def ang(u): s = lerp(-s_end, s_end, np.asarray(u, float)); return np.sign(s) * np.interp(np.abs(s), _arc, _th)
    def mfn(u, v):
        """Skirt that starts on the last strip of the back and runs a little past the edge."""
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); th = ang(u); c_, s_, rh = np.cos(th), np.sin(th), rho(th); r6 = core(th) + (1 - core(th)) * (NR - 1) / NR; z6, z7 = back(CX + rh * r6 * c_, rh * r6 * s_)[..., 2], back(CX + rh * c_, rh * s_)[..., 2]
        r = lerp(1 - .45 * (1 - r6), 1.020, v); k = (1 - r) / (1 - r6); z = z7 + (z6 - z7) * np.where(k > 0, k, .5 * k) + .00022 + .0005 * np.sin(np.degrees(th) * .9) * clamp(-k * 4); return np.stack([CX + rh * r * c_, rh * r * s_, np.maximum(z, .0002)], -1)
    def mp(c):
        P, v = c["P"], clamp(c["v"]); col, a = skin_top(c, eyes); r = a["r"]; o = smooth(.985, 1.018, r); st = .5 + .5 * np.sin(ang(c["u"]) * 260 + 4 * a["n2"]); return dict(col=mix(col, mix(hexc("#8f7550"), hexc("#b79d6e"), o), .50 * smooth(.978, 1.005, r + .010 * a["n2"])), alpha=smooth(.0, .30, v) * lerp(1, .22 + .16 * st, smooth(.992, 1.020, r)) * smooth(0, .035, c["u"]) * smooth(1, .965, c["u"]), rough=.36)
    m = surface("margin", mfn, np.linspace(0, 1, 2 * n_end + 1), [0, .40, .72, 1], mp, lambda u, v, P: (along(P), flex(CX + rho(ang(u)) * np.minimum(polar(P[..., 0], P[..., 1])[0], 1) * np.cos(ang(u)), rho(ang(u)) * np.minimum(polar(P[..., 0], P[..., 1])[0], 1) * np.sin(ang(u))), 0 * u + RIM, rim_at(ang(u))), mesh="fins", uvscale=1.0)
    m.uv[..., 1] += 9 * np.floor(m.param[..., 0].mean(1) * 9)[:, None]; parts.append(m)
    def fold(name, xa, xb, h, s, n):
        def fn(u, v): u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); x = lerp(xa, xb, u); z = TZ(x) + s * TH(x) * .82; return np.stack([x - .003 * v, .0012 * np.sin(x * 70) * v, np.maximum(z + s * v * (h(x) + TH(x) * .18), .0004)], -1)
        def fp(c): n_ = fbm(c["P"], 70, 3, 85); v = clamp(c["v"]); st = .5 + .5 * np.sin(c["P"][:, 0] * 900 + c["P"][:, 2] * 500); return dict(col=mix(mix(hexc("#3a2b1b"), hexc("#7a6240"), clamp(.4 + n_)), hexc("#b1935f"), .5 * v), alpha=(.95 - .50 * v + .12 * st * (1 - v)) * smooth(1.0, .92, v), rough=.32, disp=.0002 * st)
        return surface(name, fn, np.linspace(0, 1, n), [0, .5, 1], fp, lambda u, v, P: (along(P), tailG(P), 0 * u + TAIL, 0 * u + 1), mesh="fins", uvscale=1.6)
    parts += [fold("keel", -.322, -.4985, Curve1((-.322, 0), (-.355, .0042), (-.40, .0075), (-.45, .0062), (-.4985, .0004)), 1, 18), fold("lower-fold", -.205, -.4985, FOLD, -1, 22)]
    return parts


# ================================================================ Asian clam
HM, GROW, TURN = .775, .80, math.radians(147)                                  # hinge to lower edge, spiral growth rate, angle at which the beak ends
OPEN, TILT = math.radians(3.5), math.radians(17)
_m = np.array([(0, 0), (.055, -.012), (.125, -.045), (.215, -.108), (.310, -.200), (.385, -.305), (.424, -.410), (.418, -.505), (.366, -.603), (.268, -.690), (.130, -.754), (-.020, -.775), (-.170, -.753), (-.305, -.690), (-.410, -.592), (-.468, -.480), (-.480, -.385), (-.446, -.285), (-.365, -.182), (-.255, -.098), (-.140, -.036), (-.060, -.009), (0, 0)], float)
MARGIN = Spline(np.c_[_m[:, 0], 0 * _m[:, 0], _m[:, 1]], 2400)                  # edge of a valve in the plane where the two valves meet; the origin is the hinge
def open_(P, side): c, s = math.cos(OPEN), math.sin(OPEN) * side; return np.stack([P[..., 0], P[..., 1] * c - P[..., 2] * s, P[..., 1] * s + P[..., 2] * c], -1)
def pose(P): c, s = math.cos(TILT), math.sin(TILT); return np.stack([P[..., 0] * c + P[..., 2] * s + .176, P[..., 1], P[..., 2] * c - P[..., 0] * s + .487], -1) * .985

def inset(v, d):
    """Point at the distance d inside the edge of the valve, measured across the edge; it runs out towards the hinge."""
    v = np.asarray(v, float); M = MARGIN(clamp(v)); T = norm(MARGIN(np.minimum(v + .012, 1)) - MARGIN(np.maximum(v - .012, 0))); e = smooth(.0, .07, v) * smooth(1, .93, v); return M + np.stack([T[..., 2], 0 * v, -T[..., 0]], -1) * (d * e * INWARD)[..., None]
INWARD = -float(np.sign(np.cross(MARGIN(np.array([.5]))[0, [0, 2]] - [0, -.4], (MARGIN(np.array([.51])) - MARGIN(np.array([.49])))[0, [0, 2]])))

_v = np.linspace(.001, .999, 999); _T = norm(MARGIN(_v + .001) - MARGIN(_v - .001)); REACH = _v, np.abs(MARGIN(_v)[:, 0] * _T[:, 2] - MARGIN(_v)[:, 2] * _T[:, 0])      # how far the growth lines are apart along the edge

def valve_point(u, v):
    """u < 0: lip and inner wall, 0..1: outer face from the edge up the spiral to the beak, > 1: closes the beak."""
    u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); M = MARGIN(v); mx, mz = M[..., 0], M[..., 2]; th = TURN * clamp(u); g = np.exp(-GROW * th); cap = clamp((u - 1) / .12)
    rest = 1 - (.012 * np.exp(-((g - .845) / .013) ** 2) + .010 * np.exp(-((g - .64) / .012) ** 2) + .008 * np.exp(-((g - .43) / .012) ** 2)) * smooth(.22, .55, np.interp(v, *REACH))      # winters: slight steps in the growth
    g_ = g * rest; shut = np.sqrt(np.maximum(1 - cap ** 2, 0)); zc = -.40 * g_; mx, mz = mx * shut, zc / g_ + (mz - zc / g_) * shut; dome = .021 * np.sin(np.pi / 2 * cap); w = clamp(-u); s1, s2 = clamp(w / .4), clamp((w - .4) / .6); I = inset(v, .026 * s1 + .044 * s2); mx, mz = np.where(u < 0, I[..., 0], mx), np.where(u < 0, I[..., 2], mz)
    x = mx * g_ + .045 * (1 - g); r = -mz * g_; return np.stack([x, r * np.sin(th) + .075 * -mz * s2 ** .8 + dome * np.cos(th), -r * np.cos(th) + dome * np.sin(th)], -1)

BEAK = .79                                                                      # the beak is a UV island of its own; the seam lies in the worn part
def valve(side):
    fn = lambda u, v: pose(open_(valve_point(u, v) * [1, side, 1], side)); sd = 0 if side > 0 else 40
    def uvfn(U, V, L): return np.stack([MARGIN(V)[..., 0], MARGIN(V)[..., 2]], -1)            # replaced below
    def paint(c):
        P, N, u, v = c["P"], c["N"], c["u"], c["v"]; g = np.exp(-GROW * TURN * clamp(u)); M = MARGIN(v); a = np.arctan2(M[:, 0], -M[:, 2]); uc = clamp(u, .002, .998); dg = (valve_point(uc + .002, v) - valve_point(uc - .002, v)) / (.004 * GROW * TURN * np.exp(-GROW * TURN * uc))[:, None]; T = norm(valve_point(uc, np.minimum(v + .002, 1)) - valve_point(uc, np.maximum(v - .002, 0))); room = np.linalg.norm(np.cross(dg, T), axis=1) / 1.6;      # true distance between two ribs, 0.78 in the middle
        full = smooth(.12, .34, room); deep = smooth(.16, .52, room); hair = smooth(.25, .60, room); S = P + sd * .37; n1, n2, n3 = fbm(S, 5, 4, 1), fbm(S, 22, 4, 2), fbm(S, 95, 3, 3)
        G3 = lambda f, k, sd_: vnoise(np.stack([g * f, a * k, 0 * a + sd], -1), 1, sd_); wob = .16 * G3(9, 2.2, 5) + .10 * G3(24, 5, 6)
        f = (1 - g) * 29 + wob; ph = f % 1; hgt = .75 + .25 * G3(29, 1.5, 7); ridge = lerp(.56, (np.sin(np.pi * ph ** .82) ** 1.25) * hgt, full); fine = (.65 * G3(95, 3, 8) + .35 * G3(170, 5, 9)) * hair                                   # rounded ribs, steeper towards the beak, with growth lines between them
        olive = mix(hexc("#8a6d28"), hexc("#b08f42"), clamp(.5 + .6 * n1 + .3 * fine)); brown = mix(hexc("#4b3012"), hexc("#7c5a22"), clamp(.5 + .7 * n1 + .35 * fine)); old = smooth(.98, .42, g + .10 * n1 + .05 * n2); col = mix(olive, brown, clamp(old * 1.0)); band = .75 * np.exp(-((g - .835 + .008 * n1) / .020) ** 2) + .85 * np.exp(-((g - .63 + .008 * n1) / .026) ** 2) + .8 * np.exp(-((g - .43) / .022) ** 2) + .35 * smooth(.35, .8, G3(12, .7, 11)); col = mix(col, hexc("#2d1b0b"), .72 * clamp(band))
        col = col * (.62 + .52 * ridge)[:, None]; col = mix(col, hexc("#c9ac60"), .28 * ridge ** 3 * (1 - .6 * old)); col = mix(col, hexc("#54401a"), .35 * smooth(.2, .7, fbm(S * [1, 1, .35], 16, 3, 12)) * smooth(-.1, .5, -a)); col = mix(col, hexc("#cbb068"), .45 * smooth(.965, .995, g))
        ero = g - .172 - .085 * n1 - .075 * n2 - .030 * n3 - .05 * (ridge - .5) * full; worn = smooth(.040, -.030, ero); rimw = np.exp(-((ero - .018) / .016) ** 2); d, _, q = spots(P, .075, 13 + sd); pits = .75 * smooth(1.0, .45, (d + .010 * n2 + .006 * n3) / (.003 + .015 * q ** 4)) * (q > .55) * smooth(.52, .28, g + .1 * n1); worn = np.maximum(worn, pits)
        chalk = mix(mix(hexc("#c9b995"), hexc("#94805c"), clamp(.50 + .9 * n2)), hexc("#94818a"), .40 * smooth(.05, .6, n1 + .5 * n3)); chalk = mix(chalk, hexc("#6f5228"), .70 * smooth(.25, .7, fbm(S, 48, 3, 14))) * (.88 + .16 * fine)[:, None]; col = mix(col * (1 - .35 * rimw)[:, None], chalk, .86 * worn * (.80 + .20 * ridge))
        silt = smooth(.17, -.04, P[:, 2] + .10 * n1 + .05 * n2) * (1 - ridge) * smooth(.15, .4, room); film = smooth(.10, .60, fbm(S, 13, 4, 15)) * smooth(.62, .25, g) * .22; col = mix(col, hexc("#56602c"), film); col = mix(col, hexc("#6e5b40"), .55 * silt); rough = clamp(.25 + .30 * silt + .06 * n3 + .34 * worn + .10 * (1 - ridge) + .15 * film, .15, .8); disp = (.0078 * (ridge * lerp(.45, 1, deep) + .3 * (1 - deep)) * (1 - .50 * worn) * smooth(.06, .16, g) + .0011 * fine - .0036 * worn + .0030 * (n2 + .5 * n3) * worn + .0010 * n2) ; cav = 1 - .42 * (1 - ridge) * (1 - worn)
        inner = smooth(-.05, -.25, u); nac = mix(hexc("#8b7142"), mix(hexc("#d9cfc4"), hexc("#a994ab"), clamp(.35 + .7 * n1 + .5 * clamp(-u))), smooth(-.12, -.45, u)); col = mix(col, nac, inner); rough = lerp(rough, .28, inner); disp = disp * (1 - inner) + .0006 * n2 * inner; cav = lerp(cav, 1, inner); return dict(col=col, rough=rough, disp=disp, cav=cav)
    lowu = np.r_[-1, -.42, -.17, 0, .010, .035, .075, .125, .18, .24, .305, .37, .44, .51, .58, .65, .72, .79, .86, .93, 1.0, 1.04, 1.08, 1.105, 1.12]
    p = surface("valve" + "LR"[side < 0], fn, lowu, np.linspace(0, 1, 49), paint, lambda u, v, P: (along(P), 0 * u, 0 * u + BODY, 0 * u + 1), uvfn=uvfn); p.open = True
    f = p.V[p.F]; n = np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0]); outer = (p.param[..., 0] > .1).all(1) & (p.param[..., 0] < .4).all(1)
    if (n[outer][:, 1] * side).sum() < 0: p.F, p.uv, p.param = p.F[:, ::-1], p.uv[:, ::-1], p.param[:, ::-1]
    p.N = vnormals(p.V, np.zeros((0, 4), int), p.F); U, V_ = p.param[..., 0], p.param[..., 1]; M = MARGIN(V_.ravel()).reshape(*V_.shape, 3); g = np.exp(-GROW * TURN * clamp(U)) * (1 + .11 * clamp(-U)); fan = np.stack([M[..., 0] * g + (.5 - V_) * .25 * (1 - g), M[..., 2] * g * 1.42], -1); r = ((1.12 - U) / (1.12 - BEAK))[..., None]; lid = np.stack([M[..., 0], M[..., 2] + .4], -1) * r * .25
    um = p.param[..., 0].mean(1); p.uv = np.where((um > BEAK)[:, None, None], lid, fan)
    relax_uv(p, np.where(um < -.02, .02, 1.0), (um > BEAK).astype(int), (p.param[..., 1] > .9999).astype(int) * (um < BEAK)[:, None])
    n = len(p.V); p.F = np.where((um < 0)[:, None], p.F + n, p.F); p.V, p.C = np.tile(p.V, (2, 1)), np.tile(p.C, (2, 1)); p.N = vnormals(p.V, np.zeros((0, 4), int), p.F); return p      # the lip is a sharp edge: outer and inner face keep their own normals

def clam():
    parts = [valve(1), valve(-1)]; gap = lambda z: np.abs(z) * math.sin(OPEN); img, soft_ = plate("critters/snail-skin.png"), plate("critters/snail-skin.png", 9)
    def flesh(c, dark):
        P, N = c["P"], c["N"]; n1, n2, n3 = fbm(P, 12, 3, 21), fbm(P, 60, 3, 22), fbm(P, 180, 2, 23); g = lum(triplanar(img, P, N, .30)) / np.maximum(lum(triplanar(soft_, P, N, .30)), 1e-3); col = mix(hexc("#dcc59c"), hexc("#b98f63"), clamp(.42 + .6 * n1 + .35 * n2)); col = mix(col, hexc("#e9a35a"), .30 * smooth(.2, .7, n2)); d, _, q = spots(P, .012, 24); blot = np.maximum(smooth(.05, .55, n1 * .7 + n2 * .8 + dark - .45), .8 * smooth(.0042, .0018, d) * (q < .30 + .5 * dark))
        return mix(col, hexc("#2b1a10"), clamp(blot * (.35 + .6 * dark))) * (.80 + .20 * clamp(g, .3, 1.7))[:, None], n2, n3, g

    # ---- mantle: closes the gap a little behind the lips
    collar = lambda M: smooth(-.18, -.27, M[..., 2]) * smooth(-.56, -.48, M[..., 2]) * (M[..., 0] < 0)                                     # behind the siphons the mantle swells and fills the gap
    lo, hi = .035, .965; at = lambda u: lerp(lo, hi, np.asarray(u, float))
    def mfn(u, v): u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); M = MARGIN(at(u)); mid = 1 - v * v; I = inset(at(u), .044 - mid * (.018 + .017 * collar(M)) + .0015 * np.sin(u * 160 + 2 * v)); w = gap(I[..., 2]) + .016 * smooth(0, .2, -M[..., 2]); return pose(np.stack([I[..., 0], v * w, I[..., 2]], -1))
    rear = lambda P: smooth(-.18, -.36, P[..., 0]) * smooth(.02, .16, P[..., 2])
    def mp(c): col, n2, n3, g = flesh(c, .25 + .45 * rear(c["P"])); v = c["v"] + .10 * n2; seam = np.exp(-(v / .10) ** 2); up = smooth(-.24, -.10, MARGIN(at(c["u"]))[:, 2]); col = mix(col, hexc("#2c1c10"), clamp(.80 * seam + .85 * up)); return dict(col=col * .80, rough=.30, disp=.0016 * n2 + .0008 * clamp(g - 1, -1, 1) + .0110 * np.sin(np.pi * clamp(np.abs(v))) ** .7, cav=.85 - .35 * seam)
    p = surface("mantle", mfn, np.linspace(0, 1, 46), [-1, -.4, .4, 1], mp, lambda u, v, P: (along(P), .15 * (1 - v * v), 0 * u + FOOT, .5 + .4 * u), uvscale=.8); p.open = True
    if np.einsum("ij,ij->i", np.cross(p.V[p.F[:, 1]] - p.V[p.F[:, 0]], p.V[p.F[:, 2]] - p.V[p.F[:, 0]]), p.V[p.F].mean(1) - pose(V3(0, 0, -.42))).sum() < 0: p.F, p.uv, p.param = p.F[:, ::-1], p.uv[:, ::-1], p.param[:, ::-1]
    p.N = vnormals(p.V, np.zeros((0, 4), int), p.F); parts.append(p)

    # ---- two siphons: the lower one draws water in and carries a crown of papillae, the upper one is a plain cone
    def siphon(name, pts, rx, ry, dark, hairs, crown, phase):
        cv = Spline(pts); sw = Sweep(cv, rx, ry, up=(1, 0, .3))
        def fn(u, v):
            u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); fold = clamp((u - .80) / .05); s = np.where(u < .80, u / .80, 1 - .42 * clamp((u - .84) / .16) - .012 * np.sin(np.pi / 2 * fold)); k = 1 - .20 * fold - .10 * clamp((u - .85) / .15); A, B, _ = sw.frame(s); a = 2 * np.pi * v; wav = 1 + .035 * np.sin(a * 5 + 1) * smooth(.5, .8, u)
            return pose(cv(s) + A * (rx(s) * k * wav * np.cos(a))[..., None] + B * (ry(s) * k * wav * np.sin(a))[..., None])
        def paint(c):
            u = c["u"]; dd = clamp(dark * smooth(.30, .74, u)); col, n2, n3, g = flesh(c, dd); ringd = np.exp(-((u - .735 + .02 * n2) / .030) ** 2); col = mix(col, hexc("#24140c"), .75 * ringd); lip = np.exp(-((u - .815) / .022) ** 2); col = mix(col, hexc("#e8c58e"), .45 * lip); inn = smooth(.84, .93, u); return dict(col=mix(col, hexc("#120a06"), .93 * inn), rough=.26 + .3 * inn, disp=.0005 * np.sin(u * 130 + 7 * n2) * smooth(.1, .3, u) * (1 - inn) + .0008 * clamp(g - 1, -1, 1) + .0006 * n2, cav=1 - .5 * inn)
        t = surface(name, fn, np.r_[np.linspace(0, .76, 11), .80, .825, .85, .90, 1.0], np.linspace(-.25, .75, 15), paint, lambda u, v, P: (along(P), clamp(np.where(u < .8, u / .8, 1)), 0 * u + FOOT, 0 * u + phase), closed=False, uvscale=1.3); t.open = True; o = pose(cv(.4))
        f = t.V[t.F]; n = np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0]); m = (t.param[..., 0] < .7).all(1); ax = pose(cv(clamp(t.param[..., 0].mean(1) / .8)))
        if ((n * (f.mean(1) - ax)).sum(1)[m]).sum() < 0: t.F, t.uv, t.param = t.F[:, ::-1], t.uv[:, ::-1], t.param[:, ::-1]
        t.N = vnormals(t.V, np.zeros((0, 4), int), t.F); parts.append(t); jit = np.random.default_rng(int(phase * 100)).random((2, 80))
        for row, (lean, ln, off) in enumerate(((1.0, 1.0, 0), (.62, .62, .5)) if crown > .02 else ((.55, 1.0, 0),)):
            def cf(u, v, lean=lean, ln=ln):
                u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); a = 2 * np.pi * u; one = np.ones_like(u); A, B, T = sw.frame(one); out = A * np.cos(a)[..., None] + B * np.sin(a)[..., None]; b = cv(one * .995) + A * (rx(1.0) * .93 * np.cos(a))[..., None] + B * (ry(1.0) * .93 * np.sin(a))[..., None]; an = lean * (1 - .35 * v); return pose(b + (T * np.cos(an)[..., None] + out * np.sin(an)[..., None]) * (v * crown * ln)[..., None])
            def cp(c, off=off):
                x = c["u"] * hairs + off; i = np.floor(x).astype(int) % hairs; q = np.abs(x % 1 - .5 + .25 * (jit[0][i] - .5)); v = clamp(c["v"]); L = .62 + .38 * jit[1][i]; w = .34 * np.sqrt(clamp(1 - v / L)) + .02; al = smooth(1.12, .85, q / w) * (v < L); col = mix(mix(hexc("#7a5232"), hexc("#c9a674"), smooth(.05, .8, v / L)), hexc("#2f1a0e"), .55 * smooth(.35, .0, v)); return dict(col=col, alpha=np.maximum(.86 * al, .9 * smooth(.12, .04, v)), rough=.28)
            parts.append(surface(f"{name}-papillae{row}", cf, np.linspace(0, 1, 23), [0, .5, 1], cp, lambda u, v, P: (along(P), 0 * u + 1, 0 * u + FOOT, 0 * u + phase), mesh="fins", uvscale=2.2))
    siphon("inhalant", [V3(-.330, 0, -.416), V3(-.410, 0, -.416), V3(-.468, 0, -.408), V3(-.518, 0, -.384), V3(-.556, 0, -.344)], Curve1((0, .018), (.45, .0205), (.60, .0235), (.72, .0305), (.88, .0385), (1, .0410)), Curve1((0, .038), (.4, .039), (.7, .040), (1, .0425)), .75, 38, .024, .2)
    siphon("exhalant", [V3(-.320, 0, -.318), V3(-.395, 0, -.316), V3(-.446, 0, -.300), V3(-.484, 0, -.268), V3(-.506, 0, -.226)], Curve1((0, .0135), (.45, .0155), (.58, .0175), (.72, .0235), (.88, .0280), (1, .0245)), Curve1((0, .034), (.4, .035), (.7, .035), (.9, .032), (1, .0280)), .60, 18, .006, .7)

    # ---- frilled edge of the mantle, one thin sheet along each lip
    for side in (1, -1):
        a0, a1 = .165, .850
        def ff(u, v, side=side):
            u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); e = smooth(0, .09, u) * smooth(1, .91, u); I = inset(lerp(a0, a1, u), .034 - (.024 + .006 * np.sin(u * 43 + 2 * side)) * v * e); w = gap(I[..., 2]); ruf = (.0045 * np.sin(u * 150 + side) + .003 * np.sin(u * 67)) * v; return pose(np.stack([I[..., 0], side * clamp(w * lerp(.98, .60, v) + ruf * e - .001, 0, w * .97), I[..., 2]], -1))
        def fp(c, side=side): col, n2, n3, g = flesh(c, .35 + .5 * rear(c["P"])); v = clamp(c["v"]); cr = .5 + .5 * np.sin(c["u"] * 520 + 3 * n2); return dict(col=mix(col, hexc("#e2c78e"), .5 * smooth(.6, .95, v)), alpha=lerp(.96, .62, v) * smooth(1.0, .90, v + .14 * cr) * smooth(0, .05, c["u"]) * smooth(1, .95, c["u"]), rough=.25, disp=.0006 * cr)
        parts.append(surface("frill" + "LR"[side < 0], ff, np.linspace(0, 1, 60), [0, .5, 1], fp, lambda u, v, P: (along(P), .15 + .85 * v, 0 * u + FOOT, .5 + .4 * u), mesh="fins", uvscale=1.0)); q = parts[-1]; q.uv[..., 1] += 9 * np.floor(q.param[..., 0].mean(1) * 3)[:, None]

    # ---- ligament: a horny brown band behind the beaks
    cl = Spline([V3(.010, 0, -.012), V3(-.030, 0, .000), V3(-.080, 0, -.009), V3(-.130, 0, -.031), V3(-.165, 0, -.052)]); lr = Curve1((0, .008), (.15, .0150), (.5, .0165), (.8, .0105), (1, .002))
    def lp(c): n = fbm(c["P"] * [1, 4, 4], 40, 3, 31); s_ = np.sin(c["v"] * 2 * np.pi * 9 + 3 * n); cr = smooth(.80, .97, 1 - np.abs(vnoise(c["P"], 60, 32)) * 2); return dict(col=mix(mix(hexc("#22140a"), hexc("#4c3219"), clamp(.45 + .5 * n + .25 * s_)), hexc("#120904"), .25 * cr), rough=.26, disp=.0007 * s_ - .0003 * cr + .0008 * n)
    sw = Sweep(cl, lr, lambda u: lr(u) * .95); parts.append(tube("ligament", type("W", (), {"__call__": lambda s, u, v: pose(sw(u, v))})(), np.linspace(0, 1, 12), 10, lp, lambda u, v, P: (along(P), 0 * u, 0 * u + BODY, 0 * u + 1), uvscale=1.3))
    return parts


BUILD = {"motoro-stingray": (ray, dict(ao_dist=.10, ao_floor=.30, body_double=False, margin=.003)), "asian-clam": (clam, dict(ao_dist=.22, ao_floor=.25, body_double=True, margin=.004))}


# ---------------------------------------------------------------- pictures, checks, publishing
def vertex_colours(me):
    ca = me.color_attributes[0]; L = np.empty(len(ca.data) * 4, np.float32); ca.data.foreach_get("color", L); C = L.reshape(-1, 4)
    if ca.domain == "CORNER": li = np.empty(len(me.loops), np.int32); me.loops.foreach_get("vertex_index", li); D = np.zeros((len(me.vertices), 4)); D[li] = C; C = D
    return C

def shots(cid, views, res, samples, folder, wave=0.0):
    import preview
    from mathutils import Vector
    preview.OUT = folder
    preview.VIEWS.update({"ray-side": ((.10, -1, .16), (0, 0, .04), 1.85, 62), "ray-34": ((1, -.95, .62), (.03, 0, .02), 1.85, 62), "ray-front": ((1, -.10, .24), (.25, 0, .03), 1.35, 62), "ray-top": ((.001, -.02, 1), (0, 0, .02), 1.95, 62), "ray-eye": ((.75, -1, .55), (.355, -.03, .06), .42, 62), "ray-tail": ((-.55, -1, .55), (-.17, 0, .02), .85, 62), "ray-rear": ((-1, -.55, .6), (.0, 0, .02), .95, 62), "ray-belly": ((.02, -.12, -1), (.03, 0, .02), 1.95, 62), "ray-mouth": ((.10, -.10, -1), (.33, 0, .02), .62, 62), "ray-low": ((.45, -1, .10), (.22, 0, .03), 1.2, 62),
                          "clam-side": ((.10, -1, .16), (-.03, 0, .24), 2.4, 62), "clam-34": ((-.85, -1, .55), (-.03, 0, .20), 2.4, 62), "clam-front": ((1, -.35, .30), (0, 0, .26), 2.4, 62), "clam-top": ((-.10, -.30, 1), (0, 0, .16), 2.4, 62), "clam-siphon": ((-1, -.55, .50), (-.40, 0, .30), .95, 62), "clam-rear": ((-1, -.05, .35), (0, 0, .16), 1.85, 62), "clam-under": ((.3, -1, -.35), (0, 0, .14), 2.5, 62)})
    paths = []; under_ = [v for v in views if v in ("ray-belly", "ray-mouth", "clam-under")]
    for group, sand in (([v for v in views if v not in under_], True), (under_, False)):
        if not group: continue
        sc, cam = preview.scene(sand=sand); preview.load(cid); sc.render.resolution_x, sc.render.resolution_y = res; sc.cycles.samples = samples
        if wave:  # the movement the simulator adds, to see that the rings are fine enough
            for ob in [o for o in bpy.data.objects if o.type == "MESH" and o.data.color_attributes]:
                me = ob.data; C = vertex_colours(me); part = np.round(C[:, 2] * 10); V = np.array([v.co[:] for v in me.vertices]); ax = 2 if abs(ob.matrix_world[2][2]) > .5 else 1; V[:, ax] += np.where(part == 8, C[:, 1] * wave * (1 + np.sin(2 * np.pi * 1.6 * C[:, 3] + 1)), 0); me.vertices.foreach_set("co", V.astype(np.float32).ravel()); me.normals_split_custom_set_from_vertices(vnormals(V, np.zeros((0, 4), int), np.array([p.vertices[:] for p in me.polygons])).astype(np.float32)); me.update()
        if not sand:
            for loc in ((.6, -.6, -3.0), (-1.5, 1, -2)): l = bpy.data.lights.new("u", "AREA"); l.size = 1.6; l.energy = 70; o = bpy.data.objects.new("u", l); sc.collection.objects.link(o); preview.look(o, loc, (0, 0, 0))
        for v in group:
            d, at, dist, f = preview.VIEWS[v]; e = Vector(at) + Vector(d).normalized() * dist; cam.data.lens = f; preview.look(cam, e, at); sc.render.filepath = os.path.join(AREA, f"{cid}-{v.split('-', 1)[1]}{'-wave' if wave else ''}.png"); bpy.ops.render.render(write_still=True); paths.append(sc.render.filepath)
    print("  rendered " + ", ".join(os.path.basename(p) for p in paths)); return paths


def release(cid):
    """Checks the finished GLB, renders its cutout and replaces its row in index.json."""
    import shutil, publish
    shutil.copyfile(os.path.join(AREA, cid + ".glb"), os.path.join(PUBLIC, cid + ".glb")); publish.OUT, publish.WORK = PUBLIC, AREA; publish.VIEW.update({"motoro-stingray": (28, 34), "asian-clam": (-16, 12)})
    obs, geo, err = publish.load(cid); m, parts, C = publish.measure(cid, geo); V = geo["body"][0]; m["bodyWidth"] = round(float(np.ptp(V[:, 1])), 4); m["bodyHeight"] = round(float(np.ptp(V[:, 2])), 4)      # the soft disc belongs to the body
    print(f"  {cid}: body {geo['body'][2]} fins {geo['fins'][2]} tris; {json.dumps(m)}; verts per part {parts}; COLOR_0 min {C.min(0).round(3)} max {C.max(0).round(3)}; {'; '.join(err) or 'ok'}", flush=True)
    if err: raise SystemExit("; ".join(err))
    for o in obs.values():  # under water skin and shell mirror less than in air
        for mt in o.data.materials: next(n for n in mt.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Specular IOR Level"].default_value = {"motoro-stingray": .18, "asian-clam": .36}[cid]
    row = {"id": cid, "aspect": publish.cutout(cid, obs, geo), **m}; path = os.path.join(PUBLIC, "index.json"); rows = json.load(open(path, encoding="utf8")); before = {e["id"] for e in rows}; at = next((i for i, e in enumerate(rows) if e["id"] == cid), len(rows)); rows[at:at + 1] = [row]
    f, tmp = tempfile.mkstemp(dir=PUBLIC, suffix=".tmp"); os.close(f); open(tmp, "w", encoding="utf8").write("[\n" + ",\n".join("  " + json.dumps(e) for e in rows) + "\n]\n"); os.replace(tmp, path); after = {e["id"] for e in json.load(open(path, encoding="utf8"))}; print(f"  index.json: {len(after)} rows, lost {before - after or 'none'}")


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; opt = {a[i][2:]: a[i + 1] for i in range(len(a) - 1) if a[i].startswith("--") and not a[i + 1].startswith("--")}; ids = [x for x in a if x in BUILD] or list(BUILD)
    for cid in ids:
        if "--no-build" not in a: reset(); f, kw = BUILD[cid]; finish(cid, f(), **kw)
        if "shoot" in opt:
            kind = {"motoro-stingray": "ray-", "asian-clam": "clam-"}[cid]; views = [v for v in opt["shoot"].split(",") if v.startswith(kind)]; res = tuple(int(v) for v in opt.get("res", "1100x760").split("x"))
            if views: shots(cid, views, res, int(opt.get("samples", 64)), AREA)
            if "wave" in opt and cid == "motoro-stingray": shots(cid, ["ray-34", "ray-low"], res, int(opt.get("samples", 64)), AREA, float(opt["wave"]))
        if "--publish" in a: release(cid)
