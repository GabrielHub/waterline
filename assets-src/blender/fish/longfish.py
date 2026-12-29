"""Long and large fish without a plate: fire eel, Senegal bichir, dwarf snakehead, spotted gar, redtail catfish.

  python longfish.py bake <id> [...]                 plain Python: skin, fins, geometry -> renders/longfish/<id>/ (LONG_SS=1 draft, 2 final)
  blender ... --python longfish.py -- render <id> [--views side,tq,front,top,head] [--size 1200] [--samples 32]    look at the bake
  blender ... --python longfish.py -- publish <id>   GLB and cutout into public/assets/fish, row into renders/longfish/<id>/row.json
  python longfish.py fins <id> [...]                 only the fins of a baked fish, in seconds
  python longfish.py index <id> [...]                writes the rows of these ids into index.json, all others stay

The body is a loft of rings, s = 0 at the snout to 1 at the tail tip, v = 0 at the belly midline, .25 left flank, .5 back, .75 right flank (v follows the arc
length). Every texel is evaluated on that loft: form() moves mesh and skin, detail() is relief for the normal map, paint() is colour. The skin lies in two
strips (head half, tail half) so that a long fish gets 2048 px along its length. Work frame: Blender Z up, snout +X, left side +Y.
"""
import json, math, os, sys, time, types
try:
    import bpy
    IN_BLENDER = True
except ImportError:  # baking runs in plain Python, critlib only needs these two names to exist
    IN_BLENDER = False
    for _n in ("bpy", "bmesh"): sys.modules[_n] = types.ModuleType(_n)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "critters"))
from critlib import *
from critlib import _hash

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
OUT = os.path.join(ROOT, "public", "assets", "fish")
WORK = os.path.join(ROOT, "assets-src", "renders", "longfish")
TEX, GUT, STRIP = 1024, 6, 466
SS = int(os.environ.get("LONG_SS", 2))
BODY, EYE, DORSAL, ANAL, CAUDAL, ADIPOSE, PELVIC, PECTORAL, BARBEL = 0, 1, 2, 3, 4, 5, 6, 8, 10
V3 = lambda *q: np.array(q, float)
line = lambda d, w: np.exp(-(np.asarray(d) / w) ** 2)


class Prof(Curve1):
    """Curve over s whose keys are joined in sqrt(s): a radius that starts at 0 makes a round snout instead of a spike."""
    def __init__(s, *keys): super().__init__(*[(math.sqrt(k), v) for k, v in keys])
    def __call__(s, x): return super().__call__(np.sqrt(np.maximum(x, 0)))


# ================================================================ body
class Fish:
    rings, sides, head_rings, split, tail_len, tail_pinch = 50, 26, 1.6, 0.40, 0.030, 0.55
    end, tail_round = 0.92, 8.0
    end_rings = 2.6       # extra rings where the body rounds off into the tail fin
    calm = (.0024, .0008)  # metres of skin around the snout tip over which the relief fades out
    tailskin = None       # (width, web colour, ray colour, rays): the skin takes on the tail fin before the body ends
    eye = None            # s, h, r, bulge, tilt
    seed = 1

    def __init__(f):
        f.fins, f.solids = [], []
        f.setup(); s = f.end * np.linspace(0, 1, 9000) ** 2; r = np.maximum(f.wid(s), (f.top(s) - f.bot(s)) / 2); f.ms = s; f.ml = np.r_[0, np.cumsum(np.hypot(np.diff(s), np.diff(r) * (s[1:] < 0.2)))]   # length along the skin: a blunt snout gets its share of rings and texels
        w = 1 + f.head_rings * np.exp(-(s / 0.16) ** 2) + 5.0 * np.exp(-f.ml / 0.012) + f.end_rings * np.exp(-((s - f.end) / 0.020) ** 2)
        c = np.r_[0, np.cumsum((w[1:] + w[:-1]) / 2 * np.diff(f.ml))]; f.st = np.interp(np.linspace(0, 1, f.rings), c / c[-1], s); f.st[0] = 4e-7
        f.isplit = int(np.argmin(np.abs(f.st - f.split * f.end))); f.vv = f.around()

    def around(f):
        """Ring vertices sit closer together where the cross section turns, so that a flat head keeps a round outline."""
        P = f.ring(np.linspace(.06, .55, 12) * f.end, np.linspace(0, .5, 401))[0][..., 1:]; d = np.diff(P, axis=1); a = np.unwrap(np.arctan2(d[..., 1], d[..., 0]), axis=1); k = ndimage.gaussian_filter1d(np.abs(np.diff(a, axis=1)).mean(0), 9, mode="nearest"); w = .45 * k.mean() + .55 * k
        c = np.r_[0, np.cumsum(w)]; h = np.interp(np.linspace(0, 1, f.sides // 2 + 1), c / c[-1], np.linspace(0, .5, len(c))); h[0], h[-1] = 0, .5; return np.r_[h, 1 - h[-2::-1]]

    # -- shape
    def height(f, s): return f.top(s) - f.bot(s)
    def ring(f, S, V):
        th = np.linspace(-np.pi / 2, np.pi / 2, 641); ct, st = np.cos(th), np.sin(th); V = np.asarray(V) % 1.0; h = 1 - np.abs(2 * V - 1); sg = np.where(V < 0.5, 1.0, -1.0)
        P, HG = np.empty((len(S), len(V), 3)), np.empty(len(S)); up = th >= 0
        top, bot, wid, mid, nt, nb = (np.broadcast_to(np.asarray(k(S), float), (len(S),)).copy() for k in (f.top, f.bot, f.wid, f.mid, f.nt, f.nb))
        q = clamp((S - (f.end - f.tail_len)) / f.tail_len); c0 = (top + bot) / 2; pin = (1 - f.tail_pinch * q ** 2.5) * np.sqrt(np.maximum(1 - (0.985 * q) ** f.tail_round, 0.02)); top, bot = c0 + (top - c0) * pin, c0 + (bot - c0) * pin; wid = wid * np.sqrt(np.maximum(1 - (0.99 * q) ** 2.5, 0.0004))
        for i in range(len(S)):
            zc = bot[i] + (top[i] - bot[i]) * mid[i]; y = np.where(up, ct ** (2 / nt[i]), ct ** (2 / nb[i])) * wid[i]
            z = zc + np.where(up, (top[i] - zc) * np.abs(st) ** (2 / nt[i]), -(zc - bot[i]) * np.abs(st) ** (2 / nb[i])); y[0] = y[-1] = 0
            a = np.r_[0, np.cumsum(np.hypot(np.diff(y), np.diff(z)))]; HG[i] = a[-1]; k = h * a[-1]; P[i, :, 0] = 0.5 - S[i]; P[i, :, 1] = np.interp(k, a, y) * sg; P[i, :, 2] = np.interp(k, a, z)
        return P, HG
    @staticmethod
    def normals(P): return norm(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)))
    def ctx(f, S, V):
        P, hg = f.ring(S, V); N = f.normals(P); s = np.repeat(S[:, None], len(V), 1); v = np.repeat((np.asarray(V) % 1)[None], len(S), 0); h = 1 - np.abs(2 * v - 1)
        c = types.SimpleNamespace(P0=P, N0=N, P=P, N=N, s=s, v=v, h=h, side=np.where(v < 0.5, 1.0, -1.0), hg=np.repeat(hg[:, None], len(V), 1)); c.x, c.y, c.z = P[..., 0], P[..., 1], P[..., 2]
        c.down = (1 - h) * c.hg                                         # metres of skin from the back midline
        if f.eye: E = f.eye_at(); c.de = np.linalg.norm(np.stack([c.x - E[0], np.abs(c.y) - E[1], c.z - E[2]], -1), axis=-1)
        return c
    def form(f, c): return 0 * c.s
    def detail(f, c): return 0 * c.s
    def point(f, s, h, side=1):
        """Skin point and normal."""
        e = 2e-4; S = np.array([s - e, s, s + e]); v = h / 2 if side > 0 else 1 - h / 2; V = np.array([v - 1e-3, v, v + 1e-3]); c = f.ctx_(S, V); P = c.P0 + c.N0 * np.asarray(f.form(c))[..., None]; return P[1, 1], f.normals(P)[1, 1]
    def ctx_(f, S, V): e, f.eye = f.eye, None; c = f.ctx(S, V); f.eye = e; c.de = 0 * c.s + 1; return c
    def eye_at(f):
        if not hasattr(f, "_E"): f._E, f._En = None, None; f._E, f._En = f.point(f.eye["s"], f.eye["h"])
        return f._E

    # -- mesh
    def low(f):
        S3 = np.minimum((f.st[:, None] + np.minimum(1.5e-4, 0.3 * f.st)[:, None] * np.array([-1, 0, 1])).ravel(), f.end); V = f.vv[:-1]; V3_ = (V[:, None] + np.array([-1.5e-3, 0, 1.5e-3])).ravel(); c = f.ctx(S3, V3_)
        P = c.P0 + c.N0 * np.asarray(f.form(c))[..., None]; L = P[1::3, 1::3].copy(); L[:, 0, 1] = 0; L[:, f.sides // 2, 1] = 0
        nr, ns = L.shape[:2]; tip = f.ring(np.array([1e-9]), np.array([0.0]))[0][0, 0]; V_ = np.concatenate([L.reshape(-1, 3), [tip], [L[-1].mean(0) - [0.0006, 0, 0]]]); T = []; UV = []
        f.px = f.columns(); H = STRIP - 2 * GUT; row = lambda k, j: 1 - (k * STRIP + GUT + (1 - np.interp(j, np.arange(ns + 1), f.vv)) * H) / TEX
        for i in range(nr - 1):
            k = 0 if i < f.isplit else 1; u0, u1 = f.px[k][i] / TEX, f.px[k][i + 1] / TEX
            for j in range(ns):
                a, b, c_, d = (i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1); idx = lambda q: q[0] * ns + q[1] % ns; uv = lambda q: (u0 if q[0] == i else u1, row(k, q[1]))
                for t in (((a, b, c_), (a, c_, d)) if j < ns // 2 else ((a, b, d), (b, c_, d))): T.append([idx(q) for q in t]); UV.append([uv(q) for q in t])
        o = nr * ns
        for j in range(ns):
            T.append([o, j, (j + 1) % ns]); u = f.px[0][0] / TEX; UV.append([(u, row(0, j + 0.5)), (u, row(0, j)), (u, row(0, j + 1))])
            T.append([(nr - 1) * ns + j, o + 1, (nr - 1) * ns + (j + 1) % ns]); u = f.px[1][nr - 1] / TEX; UV.append([(u, row(1, j)), (u, row(1, j + 0.5)), (u, row(1, j + 1))])
        T = np.array(T); N = vnormals(V_, np.zeros((0, 4), int), T); N[:o].reshape(nr, ns, 3)[:, [0, ns // 2], 1] = 0; N = norm(N); f.Lg, f.Ng = L, N[:o].reshape(nr, ns, 3)
        return V_, T, np.array(UV, float), N, f.colour(V_, 0 * V_[:, 0], BODY)
    @staticmethod
    def colour(V, g, part): return np.stack([clamp(0.5 - V[:, 0]), g, 0 * V[:, 0] + part / 10, 0 * V[:, 0] + 1], -1)
    def columns(f):
        """Pixel column of every ring, per strip. Denser towards the head."""
        out = []
        for a, b in ((0, f.isplit), (f.isplit, f.rings - 1)):
            s = f.st[a:b + 1]; m = (s[1:] + s[:-1]) / 2; w = np.diff(np.interp(s, f.ms, f.ml)) * (1 + 0.9 * np.exp(-(m / 0.17) ** 2)); c = np.r_[0, np.cumsum(w)]; p = np.full(f.rings, np.nan); p[a:b + 1] = GUT + c / c[-1] * (TEX - 2 * GUT); out.append(p)
        return out

    # -- skin
    def skin(f, img):
        for k, (a, b) in enumerate(((0, f.isplit), (f.isplit, f.rings - 1))):
            col = (np.arange(TEX * SS) + 0.5) / SS; px, st = f.px[k][a:b + 1], f.st[a:b + 1]; S = np.interp(col, px, np.sqrt(st)) ** 2
            if k == 0: m = col > px[-1]; S[m] = st[-1] + (col[m] - px[-1]) * (st[-1] - st[-2]) / (px[-1] - px[-2])
            else: m = col < px[0]; S[m] = st[0] + (col[m] - px[0]) * (st[1] - st[0]) / (px[1] - px[0])
            S = np.minimum(S + np.arange(len(S)) * 1e-9, f.end); rows = (np.arange(STRIP * SS) + 0.5) / SS; V = 1 - (rows - GUT) / (STRIP - 2 * GUT); V = V[::-1]     # v increasing, flipped back below
            c = f.ctx(S, V); D0 = np.asarray(f.form(c)); Pf = c.P0 + c.N0 * D0[..., None]; c.Pf = Pf; c.N = f.normals(Pf); c.P = Pf; c.x, c.y, c.z = Pf[..., 0], Pf[..., 1], Pf[..., 2]
            if f.eye: E = f.eye_at(); c.de = np.linalg.norm(np.stack([c.x - E[0], np.abs(c.y) - E[1], c.z - E[2]], -1), axis=-1)
            c.key = k; h = np.asarray(f.detail(c), float); r = f.paint(c); r["col"] = f.tail_base(c, r["col"]); h = h + np.asarray(r.get("disp", 0.0)); Pd = Pf + c.N * h[..., None]; n = f.normals(Pd); n = np.where((n * c.N).sum(-1, keepdims=True) < 0.1, c.N, n)
            # low normal, derivative frame of three.js
            fi = np.clip(np.searchsorted(f.st, S, "right") - 1, 0, f.rings - 2); rt = np.sqrt(f.st); tu = clamp((np.sqrt(S) - rt[fi]) / (rt[fi + 1] - rt[fi]))[:, None, None]; vj = np.interp(V % 1, f.vv, np.arange(f.sides + 1)); j = np.floor(vj).astype(int) % f.sides; tv = (vj - np.floor(vj))[None, :, None]; j1 = (j + 1) % f.sides; G = f.Ng
            Nl = norm((G[fi][:, j] * (1 - tu) + G[fi + 1][:, j] * tu) * (1 - tv) + (G[fi][:, j1] * (1 - tu) + G[fi + 1][:, j1] * tu) * tv)
            Pu, Pv = np.gradient(Pf, axis=0) * TEX * SS, np.gradient(Pf, axis=1) * TEX * SS; Pu = Pu - Nl * (Pu * Nl).sum(-1, keepdims=True); Pv = Pv - Nl * (Pv * Nl).sum(-1, keepdims=True)
            lu, lv = np.linalg.norm(Pu, axis=-1), np.linalg.norm(Pv, axis=-1); ru = clamp(lu / np.maximum(lv, 1e-9), 1, 1.6); rv = clamp(lv / np.maximum(lu, 1e-9), 1, 1.6)
            nt = np.stack([(n * norm(Pu)).sum(-1) * ru, (n * norm(Pv)).sum(-1) * rv, np.maximum((n * Nl).sum(-1), 0.15)], -1); nt = norm(nt); calm = smooth(f.calm[0], f.calm[1], np.interp(S, f.ms, f.ml))[:, None, None] if k == 0 else 0.0; nt = norm(nt * (1 - calm) + V3(0, 0, 1) * calm)   # all lines run together at the pole
            rad = 5 * SS; hb = ndimage.gaussian_filter(h, rad, mode="nearest"); cav = clamp(1 - 0.22 * clamp((hb - h) / 0.0008, -0.3, 2.5)) * np.asarray(r.get("cav", 1.0)); y0 = k * STRIP * SS; sl = slice(y0, y0 + STRIP * SS)
            put = lambda a: np.swapaxes(np.broadcast_to(a, (len(S), len(V)) + np.asarray(a).shape[2:]), 0, 1)[::-1]
            img["col"][sl] = put(np.asarray(r["col"])); img["nrm"][sl] = put(nt); img["orm"][sl] = np.stack([put(clamp(cav)), put(clamp(np.asarray(r.get("rough", 0.32)) + 0 * h, 0.05, 1)), put(clamp(np.asarray(r.get("metal", 0.0)) + 0 * h))], -1); tick(f"strip {k}")

    def tail_base(f, c, col):
        if not f.tailskin: return col
        w, web, ray, n = f.tailskin; z = (c.h - .5) * n; g = np.abs((z + .15 * c.n1) % 1 - .5) * 2; m = smooth(.35, .75, g); q = smooth(f.end - w, f.end - .22 * w, c.s + w * (.22 * (m - .5) + .20 * c.n2 + .12 * c.n1) - .18 * w * (2 * np.abs(c.h - .5)) ** 2)
        fin = mix(hexc(web), hexc(ray), m) * (1 + .16 * c.n2 + .10 * c.n3)[..., None]; return mix(col, fin, .94 * q)

    # -- eyes and small solid parts (tubular nostrils, snout lobes), all in the free band below the strips
    def eyes(f, img):
        e = f.eye; r = e["r"]; b = e.get("bulge", 0.42) * r; R = (r * r + b * b) / (2 * b); am = math.asin(min(1, r / R)); E = f.eye_at().copy(); n = norm(f._En + V3(*e.get("tilt", (0, 0, 0)))); up = norm(V3(0, 0, 1) - n * n[2]); fw = np.cross(up, n); fw = fw * np.sign(fw[0] or 1)
        C = E + n * (b - R - e.get("sink", 0.10) * r); nr, ns = 5, 16; V, UV = [C + n * R], [(0.0, 0.0)]; sx = e.get("oval", 1.0)
        for i in range(1, nr + 1):
            a = am * (i / nr) ** 0.9
            for j in range(ns): w = 2 * np.pi * j / ns; V.append(C + n * R * math.cos(a) + (fw * math.cos(w) * sx + up * math.sin(w)) * R * math.sin(a)); UV.append(((i / nr) ** 0.9 * math.cos(w), (i / nr) ** 0.9 * math.sin(w)))
        T = [(0, 1 + j, 1 + (j + 1) % ns) for j in range(ns)] + [t for i in range(nr - 1) for j in range(ns) for p, q in (((1 + i * ns + j), 1 + i * ns + (j + 1) % ns),) for t in ((p, p + ns, q + ns), (p, q + ns, q))]
        V, UV, T = np.array(V), np.array(UV), np.array(T); N = norm(V - C)
        if np.einsum("ij,ij->", np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), N[T[:, 0]]) < 0: T = T[:, ::-1]
        d = 84; cx, cy, rad = 6 + d / 2, 2 * STRIP + 4 + d / 2, d / 2 - 2; uv = np.stack([(cx + UV[:, 0] * rad) / TEX, 1 - (cy - UV[:, 1] * rad) / TEX], -1)
        y, x = np.mgrid[0:92 * SS, 0:96 * SS]; X, Y = ((x + 0.5) / SS - cx) / rad, -((y + 0.5) / SS + 2 * STRIP - cy) / rad; q = f.iris(np.hypot(X, Y), np.arctan2(Y, X), X, Y); sl = (slice(2 * STRIP * SS, (2 * STRIP + 92) * SS), slice(0, 96 * SS))
        img["col"][sl] = q; img["nrm"][sl] = (0, 0, 1); img["orm"][sl] = (1, 0.06, 0); M = V * [1, -1, 1], N * [1, -1, 1]; c = f.colour(V, 0 * V[:, 0], EYE); f.eye_box = V
        return [(V, T, uv[T], N, c), (M[0], T[:, ::-1], uv[T][:, ::-1], M[1], c)]
    def iris(f, r, a, X, Y): raise NotImplementedError
    def solid(f, pts, radii, colour, sides=6, rings=4, mirror=True, tip=0.4): f.solids.append((pts, radii, colour, sides, rings, mirror, tip))
    def solid_parts(f, img):
        out, x0 = [], 104
        for pts, radii, colour, ns, nr, mirror, tip in f.solids:
            w, hh = 60, 40; cv = Spline(pts); rc = Curve1(*radii); sw = Sweep(cv, rc, up=(0, 0.3, 1)); u = np.linspace(0, 1, nr); V, T, N, UV = tube_mesh(sw, u, ns); y0 = 2 * STRIP + 8; uv = np.stack([(x0 + 3 + UV[..., 0] * (w - 6)) / TEX, 1 - (y0 + 3 + (1 - UV[..., 1]) * (hh - 6)) / TEX], -1)
            y, x = np.mgrid[0:hh * SS, 0:w * SS]; uu, vv = clamp((x / SS - 3) / (w - 6)), 1 - clamp((y / SS - 3) / (hh - 6)); q = colour(uu, vv, sw(uu, vv - 0.25)); sl = (slice(y0 * SS, (y0 + hh) * SS), slice(x0 * SS, (x0 + w) * SS)); img["col"][sl] = q; img["nrm"][sl] = (0, 0, 1); img["orm"][sl] = (1, 0.34, 0); c = f.colour(V, 0 * V[:, 0], BODY); out.append((V, T, uv, N, c)); x0 += w + 4
            if mirror: out.append((V * [1, -1, 1], T[:, ::-1], uv[:, ::-1], N * [1, -1, 1], c))
        return out

    def pack_fins(f, wd):
        fp, tex = f.bake_fins(); Image.fromarray((clamp(tex) * 255 + 0.5).astype(np.uint8)).save(os.path.join(wd, "fins.webp"), quality=92, method=6, exact=True); o = np.cumsum([0] + [len(p[0]) for p in fp]); B = [np.concatenate([p[k] for p in fp]) for k in range(5)]; B[1] = np.concatenate([p[1] + o[i] for i, p in enumerate(fp)]); return {f"fins_{k}": a for k, a in zip("VTUNC", B)}
    def fins_only(f):
        """New fins on the body that was baked last."""
        wd = os.path.join(WORK, f.id); g = dict(np.load(os.path.join(wd, "geo.npz"))); g.update(f.pack_fins(wd)); np.savez(os.path.join(wd, "geo.npz"), **g); print(f"{f.id}: fins {len(g['fins_T'])} tris", flush=True)

    def bake(f):
        t0 = time.time(); n = TEX * SS; img = dict(col=np.zeros((n, n, 3), np.float32), nrm=np.zeros((n, n, 3), np.float32), orm=np.zeros((n, n, 3), np.float32)); img["nrm"][:] = (0, 0, 1); img["orm"][:] = (1, 0.4, 0); parts = [f.low()]; f.skin(img); parts += f.eyes(img) if f.eye else []; parts += f.solid_parts(img)
        down = lambda a: a.reshape(TEX, SS, TEX, SS, 3).mean((1, 3)); wd = os.path.join(WORK, f.id); os.makedirs(wd, exist_ok=True); col = down(img["col"]); col[2 * STRIP + 92:] = col[:2 * STRIP].mean((0, 1)); m = np.zeros((TEX, TEX), bool); m[2 * STRIP:] = col[2 * STRIP:].sum(-1) == 0
        if m.any(): col[m] = col[:2 * STRIP].mean((0, 1))
        save = lambda a, k, q: Image.fromarray((clamp(a) * 255 + 0.5).astype(np.uint8)).save(os.path.join(wd, k + ".webp"), quality=q, method=6, exact=True)
        save(lin2srgb(col), "body_albedo", 92); save(norm(down(img["nrm"])) * 0.5 + 0.5, "body_normal", 92); save(down(img["orm"]), "body_orm", 90)
        A = [np.concatenate([p[k] for p in parts]) for k in range(5)]; o = np.cumsum([0] + [len(p[0]) for p in parts]); A[1] = np.concatenate([p[1] + o[i] for i, p in enumerate(parts)]); g = {f"body_{k}": a for k, a in zip("VTUNC", A)}
        g.update(f.pack_fins(wd)); B = [g[f"fins_{k}"] for k in "VT"]; np.savez(os.path.join(wd, "geo.npz"), **g)
        s = np.linspace(0.001, f.end - f.tail_len, 400); E = (f.eye_box.min(0) + f.eye_box.max(0)) / 2; wmax = max(f.wid(s).max(), np.abs(f.Lg[..., 1]).max()); row = dict(id=f.id, aspect=0, bodyHeight=round(float(np.ptp(f.Lg[..., 2], axis=1).max()), 4), bodyWidth=round(float(2 * wmax), 4), eye=[round(float(E[0]), 4), round(float(E[2]), 4), round(f.eye["r"], 4)])
        row["avg"] = "#" + "".join(f"{int(v * 255 + .5):02x}" for v in lin2srgb(col[:2 * STRIP].mean((0, 1)))); json.dump(row, open(os.path.join(wd, "row.json"), "w")); X = np.concatenate([A[0], B[0]]); print(f"{f.id}: body {len(A[1])} fins {len(B[1])} tris; x {X[:, 0].min():.3f}..{X[:, 0].max():.3f} z {X[:, 2].min():.3f}..{X[:, 2].max():.3f}; {row}; {time.time() - t0:.0f}s", flush=True)

    # ================================================================ fins
    def fin(f, name, part, fn, na, nt, size, paint, flex=None, mirror=False, T=None, both=None): f.fins.append(types.SimpleNamespace(name=name, part=part, fn=fn, A=np.linspace(0, 1, na) if np.isscalar(na) else np.asarray(na), T=np.linspace(0, 1, nt) if np.isscalar(nt) else np.asarray(nt), size=size, paint=paint, flex=flex or (lambda a, t: t), mirror=mirror, tube=None))
    def barbel(f, pts, radii, paint, segs=7, sides=4, mirror=True, part=BARBEL, size=(180, 14), g=(0.0, 1.0), flat=1.0, up=(0, 0.3, 1), ease=0.9): f.fins.append(types.SimpleNamespace(name="tube", part=part, tube=(pts, radii, segs, sides, flat, up), size=size, paint=paint, mirror=mirror, g=g, ease=ease))
    def bake_fins(f):
        n = TEX * SS; tex = np.zeros((n, n, 4), np.float32); x = y = shelf = 0; out = []; g = 3
        for q in sorted(f.fins, key=lambda q: -q.size[1]):
            w, h = q.size
            if x + w > TEX: x, y, shelf = 0, y + shelf, 0
            if y + h > TEX: raise SystemExit(f"{f.id}: fin atlas full at {q.name}")
            shelf = max(shelf, h); rr, cc = np.mgrid[0:h * SS, 0:w * SS]; a = clamp(((cc + 0.5) / SS - g) / (w - 2 * g)).T; t = clamp(1 - ((rr + 0.5) / SS - g) / (h - 2 * g)).T
            if q.tube:
                pts, radii, segs, ns, flat, up = q.tube; rc = Curve1(*radii); sw = Sweep(Spline(pts), rc, lambda u: rc(u) * flat, up=up); us = np.linspace(0, 1, segs + 1) ** q.ease; V, F, N, UV = tube_mesh(sw, us, ns); fl = lerp(q.g[0], q.g[1], np.r_[np.repeat(us, ns), 1.0]); r = q.paint(types.SimpleNamespace(a=a, t=t, P=sw(a, t - 0.25)))
            else:
                fn = q.fn; Ag, Tg = np.meshgrid(q.A, q.T, indexing="ij"); L = fn(Ag, Tg); k = len(q.T); V = L.reshape(-1, 3); i = (np.arange(len(q.A) - 1)[:, None] * k + np.arange(k - 1)[None]).ravel(); F = np.concatenate([np.stack([i, i + k, i + k + 1], -1), np.stack([i, i + k + 1, i + 1], -1)])
                UV = np.stack([Ag, Tg], -1).reshape(-1, 2)[F]; ok = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) > 1e-10; F, UV = F[ok], UV[ok]; N = vnormals(V, np.zeros((0, 4), int), F); fl = np.asarray(q.flex(Ag, Tg) + 0 * Ag).reshape(-1); r = q.paint(types.SimpleNamespace(a=a, t=t, P=fn(a, t)))
            uv = np.stack([(x + g + UV[..., 0] * (w - 2 * g)) / TEX, 1 - (y + g + (1 - UV[..., 1]) * (h - 2 * g)) / TEX], -1); col = np.broadcast_to(np.asarray(r["col"], float), a.shape + (3,)); al = clamp(np.asarray(r.get("alpha", 1.0)) + 0 * a)
            tex[y * SS:(y + h) * SS, x * SS:(x + w) * SS] = np.concatenate([col, al[..., None]], -1).swapaxes(0, 1); C = f.colour(V, fl, q.part); out.append((V, F, uv, N, C))
            if q.mirror: C2 = C.copy(); C2[:, 2] = (q.part + (0 if q.part in (BARBEL, BODY) else 1)) / 10; out.append((V * [1, -1, 1], F[:, ::-1], uv[:, ::-1], N * [1, -1, 1], C2))
            x += w
        print(f"  fin atlas filled to row {y + shelf} of {TEX}"); al = tex[..., 3:]; pm = (tex[..., :3] * np.maximum(al, 1e-4)).reshape(TEX, SS, TEX, SS, 3).mean((1, 3)); am = np.maximum(al, 1e-4).reshape(TEX, SS, TEX, SS, 1).mean((1, 3)); return out, np.dstack([lin2srgb(pm / am), clamp(am[..., 0])])


def tube_mesh(sw, u, ns):
    """Closed at the tip. Returns V, F, N, uv per loop (0..1 along, 0..1 around)."""
    v = np.arange(ns) / ns - 0.25; U, W = np.meshgrid(u, v, indexing="ij"); V = sw(U, W).reshape(-1, 3); V = np.concatenate([V, [sw.c(np.array([1.0]))[0]]]); T, UV = [], []; vv = lambda j: j / ns
    for i in range(len(u) - 1):
        for j in range(ns): a, b = i * ns + j, i * ns + (j + 1) % ns; T += [(a, a + ns, b + ns), (a, b + ns, b)]; UV += [[(u[i], vv(j)), (u[i + 1], vv(j)), (u[i + 1], vv(j + 1))], [(u[i], vv(j)), (u[i + 1], vv(j + 1)), (u[i], vv(j + 1))]]
    o = (len(u) - 1) * ns
    for j in range(ns): T.append((o + j, len(V) - 1, o + (j + 1) % ns)); UV.append([(1, vv(j)), (1, vv(j + 0.5)), (1, vv(j + 1))])
    T, UV = np.array(T), np.array(UV, float); c = sw.c(np.r_[np.repeat(u, ns), 1.0]); f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    if (f * (V[T].mean(1) - c[T].mean(1))).sum() < 0: T, UV = T[:, ::-1], UV[:, ::-1]
    return V, T, vnormals(V, np.zeros((0, 4), int), T), UV


# ================================================================ skin toolkit
def front(c, mouth, hi=.62, lo=.27, w=.022):
    """h for colours. At the snout tip every h from belly to back meets in one point, so there the lips keep one tone each."""
    return lerp(c.h, np.where(c.h > mouth, np.maximum(hi, .25 * c.h + .75 * hi), np.minimum(lo, .25 * c.h + .75 * lo)), smooth(w, .0006, c.s))

def cycloid(X, Y, R=0.80, py=0.5):
    """Overlapping round scales. X backwards, Y around, one scale per unit of X, rows py apart. Returns distance to the free edge (0 at the edge), position
    along the scale (0 front, 1 free edge), random per scale, lateral position (-1..1)."""
    j0 = np.floor(Y / py).astype(int); best = np.full(X.shape, 9e9); e, k, r, l = (np.zeros(X.shape) for _ in range(4))
    for dj in (-1, 0, 1, 2):
        j = j0 + dj; off = 0.5 * (j % 2); i0 = np.floor(X - off).astype(int)
        for di in (-1, 0, 1):
            i = i0 + di; jx = 0.05 * (_hash(i, j, 0 * i, 7) - 0.5); jy = 0.05 * (_hash(i, j, 0 * i, 8) - 0.5); cx, cy = i + off + jx, j * py + jy; d = np.hypot(X - cx, (Y - cy) * 1.08); ok = (d < R) & (cx < best)
            best = np.where(ok, cx, best); e = np.where(ok, R - d, e); k = np.where(ok, (X - cx + R) / (2 * R), k); l = np.where(ok, (Y - cy) / R, l); r = np.where(ok, _hash(i, j, 0 * i, 3), r)
    return e, clamp(k), r, l

def rhombs(X, Y, slope=0.55, tilt=0.12, wob=0.05):
    """Ganoid scales: X backwards, Y down from the back. Rows run down and back, scales meet edge to edge. Returns distance to the nearest edge (0..0.5), random per
    scale, local coordinates (0..1 along the row, 0..1 across it)."""
    from critlib import vnoise; w = wob * vnoise(np.stack([X, Y, 0 * X], -1), 0.35, 5); a = X - slope * Y + w; b = Y + tilt * X + wob * vnoise(np.stack([X, Y, 0 * X + 9], -1), 0.35, 6); i, j = np.floor(a), np.floor(b); fa, fb = a - i, b - j
    return np.minimum(np.minimum(fa, 1 - fa), np.minimum(fb, 1 - fb)), _hash(i.astype(int), j.astype(int), 0 * i.astype(int), 11), fa, fb

def lattice(f, rows, stretch=1.0):
    """Coordinate along the body that keeps scales in proportion: returns fn(s) = number of scales from the snout when `rows` of them cover the half girth."""
    s = np.linspace(1e-4, f.end, 1200); hg = f.ring(s, np.array([0.0]))[1]; hg = np.maximum(hg, 0.25 * hg.max()); c = np.r_[0, np.cumsum(np.diff(s) * rows / hg[1:] / stretch)]; return lambda x: np.interp(x, s, c)

def rays(a, t, n, s1=0.35, s2=0.7, w0=0.17, w1=0.05, seed=0, forks=2):
    """Soft fin rays that fork twice. Returns ray mask, relief across a ray, random per ray, phase between the rays (0 at a ray, 1 midway)."""
    x = a * n; i = np.floor(x).astype(int); g = x - i - 0.5; rnd = _hash(i, 0 * i, 0 * i, seed + 40); o1 = 0.25 * clamp((t - s1 - 0.12 * rnd) / (1 - s1)) ** 0.9 * (forks > 0); o2 = 0.115 * clamp((t - s2 - 0.1 * rnd) / (1 - s2)) ** 0.9 * (forks > 1)
    d = np.abs(np.abs(np.abs(g) - o1) - o2); w = lerp(w0, w1, clamp(t) ** 0.8); m = smooth(w * 1.35, w * 0.55, d); return m, np.sqrt(clamp(1 - (d / (w * 1.25)) ** 2)), rnd, clamp(np.abs(g) * 2)

def joints(t, n, a, k, seed=0):
    """Fine cross lines of the segmented rays."""
    i = np.floor(a * k).astype(int); return smooth(0.30, 0.10, np.abs(((t * n + 0.35 * _hash(i, 0 * i, 0 * i, seed + 70)) % 1) - 0.5))

def frayed(a, t, n, depth=0.05, seed=0, soft=0.02):
    """Free edge: the membrane is notched between the ray tips."""
    x = a * n; i = np.floor(x).astype(int); g = np.abs(x - i - 0.5) * 2; e = 1 - depth * (0.35 * _hash(i, 0 * i, 0 * i, seed + 50) + 0.65 * g ** 2.0) - 0.012; return smooth(e, e - soft, t)

def rounded(paint, w0=0.2, w1=0.2, q=0.42):
    """Round corners: the rays in the first w0 and last w1 of the fin are shorter, and the painter's bands and rims follow that outline."""
    def fn(c): x0, x1 = clamp((w0 - c.a) / max(w0, 1e-6)), clamp((c.a - 1 + w1) / max(w1, 1e-6)); e = np.maximum(1 - x0 ** 2, 1e-3) ** q * np.maximum(1 - x1 ** 2, 1e-3) ** q; return paint(types.SimpleNamespace(a=c.a, t=c.t / e, P=c.P))
    return fn

def fan(C, axis, spread, a0, a1, L, base, cup=0.10, curl=0.0, wave=0.0, r0=0.0, hug=None, sink=0.0030):
    """Paired fin: rays start on a short base line through C (or r0 away from it, around a fleshy lobe) and open by a0..a1 degrees around `axis`.
    hug = the fish: the base line follows its skin, `sink` below it, so that no corner of the root stands clear of the body."""
    ax = norm(V3(*axis)); sp = V3(*spread); sp = norm(sp - ax * (ax @ sp)); nr = np.cross(ax, sp); nr = nr * np.sign(nr[1] or 1)
    if hug is not None:
        k = np.linspace(0, 1, 9); R = []
        for a in k:
            Q = C + sp * base * (a - .5); s = np.clip(.5 - Q[0], 1e-3, hug.end); H = np.linspace(.01, .99, 197); P = hug.ring(np.array([s]), H / 2)[0][0]; h = H[np.argmin(np.linalg.norm(P - Q, axis=1))]; p, n = hug.point(s, h); R.append(p - n * sink)
        R = np.array(R)
        def fn(a, t):
            ph = np.radians(lerp(a0, a1, a)); d = ax * np.cos(ph)[..., None] + sp * np.sin(ph)[..., None]; l = L(a); return np.stack([np.interp(a, k, R[:, i]) for i in range(3)], -1) + d * (r0 + l * t)[..., None] + nr * (l * (cup * t ** 2 + curl * t * (a - 0.5) + wave * t * np.sin(a * 9.0)))[..., None]
        return fn
    def fn(a, t):
        ph = np.radians(lerp(a0, a1, a)); d = ax * np.cos(ph)[..., None] + sp * np.sin(ph)[..., None]; l = L(a); return C + sp * (base * (a - 0.5))[..., None] + d * (r0 + l * t)[..., None] + nr * (l * (cup * t ** 2 + curl * t * (a - 0.5) + wave * t * np.sin(a * 9.0)))[..., None]
    return fn

def ribbon(f, s0, s1, H, lean, up=1, sink=0.005, wave=0.0, freq=20.0, bow=0.0, tipz=None):
    """Median fin on the back (up = 1) or belly (-1): root between s0 and s1, H(a) length of the rays, lean(a) degrees backwards, bow bends the rays back."""
    edge = f.top if up > 0 else f.bot
    def fn(a, t):
        s = lerp(s0, s1, a); h = H(a); an = np.radians(lean(a)) + bow * t; z = edge(np.minimum(s, f.end)) - up * sink * (1 - clamp(t * 3)); x = 0.5 - s - np.sin(an) * h * t; return np.stack([x, wave * smooth(1.0, .82, a) * np.sin(freq * a - 1.5 * t) * t ** 1.5, z + up * np.cos(an) * h * t], -1)
    return fn

def round_tail(f, s0, sc, rx, rz, psi, zc=0.0, root=0.8, wave=0.0, power=2.0, lobe=0.0, slant=0.0):
    """Rounded tail fin: roots along the end of the body at s0, tips on an ellipse around (sc, zc) with half axes rx, rz. lobe > 0 cuts a notch (forked tail)."""
    zt, zb = float(f.top(s0)), float(f.bot(s0)); m, hh = (zt + zb) / 2, (zt - zb) / 2 * root
    def fn(a, t):
        ps = np.radians(lerp(-psi, psi, a)); c, s = np.cos(ps), np.sin(ps); ex = sc + rx * np.sign(c) * np.abs(c) ** (2 / power) - lobe * np.exp(-((a - 0.5) / 0.22) ** 2); ez = zc + rz * np.sign(s) * np.abs(s) ** (2 / power); r = np.stack([s0 + slant * (a - 0.5) - 0.002 * (1 - (2 * a - 1) ** 2), m + hh * (2 * a - 1)], -1); e = np.stack([ex, ez], -1)
        c1 = r + np.stack([0.45 * (e[..., 0] - r[..., 0]), 0.30 * (e[..., 1] - r[..., 1])], -1); tt = t[..., None]; q = r * (1 - tt) ** 2 + 2 * c1 * tt * (1 - tt) + e * tt ** 2; return np.stack([0.5 - q[..., 0], wave * np.sin(a * 7) * t ** 2, q[..., 1]], -1)
    return fn

def dashes(c, rows, seed, noise):
    """Rows of broken lines. rows: list of (h(s) curve, half width in metres, [(s0, s1, mean dash, mean gap), ...]). Returns signed distance to the marks (metres, < 0 inside)."""
    out = np.full(c.s.shape, 9.0); wb = 1 + .55 * fbm(np.stack([c.s, .02 * c.h, .3 * c.side], -1), 95, 2, seed + 7); sway = .0016 * fbm(np.stack([c.s, .3 * c.side, 0 * c.s], -1), 38, 2, seed + 8)
    for sd in (1, -1):
        rng = np.random.default_rng(seed + (sd > 0) * 100); m = c.side == sd
        if not m.any(): continue
        s, h, hg, wm, sw = c.s[m], c.h[m], c.hg[m], wb[m] * lerp(.55, 1, clamp(c.hg[m] / .10)), sway[m]; best = np.full(s.shape, 9.0)
        for hc, hw, zones in rows:
            A, B, W, O = [], [], [], []
            for s0, s1, ln, gap in zones:
                x = s0
                while x < s1: l = ln * rng.uniform(0.45, 1.5); A.append(x); B.append(min(x + l, s1)); W.append(rng.uniform(0.72, 1.2)); O.append(rng.normal(0, 0.35)); x += l + gap * rng.uniform(0.4, 1.7) + 1e-4
            A, B, W, O = map(np.array, (A, B, W, O)); w = hw * W
            for k in (0, 1):
                i = np.clip(np.searchsorted(A, s, "right") - 1 + k, 0, len(A) - 1); wi = w[i] * wm; dx = np.maximum(np.maximum(A[i] + wi - s, s - B[i] + wi), 0); dy = (h - hc(s)) * hg - O[i] * hw * 1.1 - sw; best = np.minimum(best, np.hypot(dx, dy) - wi)
        out[m] = best
    return out + noise


def join_tail(dorsal, anal, f, tip=1.0, wave=0.0):
    """Tail fin of an eel: its outer rays are the last rays of the dorsal and anal fins, so the three fins read as one."""
    one = np.ones(1); q = {k: [fn(.988 * one, t * one)[0] for t in (0, .5, 1)] for k, fn in ((1, dorsal), (-1, anal))}
    def fn(a, t):
        ps = np.radians(lerp(-90, 90, a)); c, s = np.cos(ps), np.sin(ps); r, m, e = (np.where((s > 0)[..., None], q[1][i], q[-1][i]) for i in range(3)); w = (np.abs(s) ** 1.5)[..., None]; mid = lambda i: (q[1][i] + q[-1][i]) / 2
        R = mid(0) + (r - mid(0)) * (np.abs(s) ** 3)[..., None]; R[..., 0] = lerp(r[..., 0], .5 - f.end + .004, c); E = mid(2) + (e - mid(2)) * np.abs(s)[..., None]; E[..., 0] = lerp(e[..., 0], .5 - tip, np.maximum(c, 0) ** .76); C1 = 2 * m - .5 * (r + e); C0 = R + (E - R) * V3(.45, 0, .32); C1 = C0 * (1 - w) + C1 * w; tt = t[..., None]; out = R * (1 - tt) ** 2 + 2 * C1 * tt * (1 - tt) + E * tt ** 2; out[..., 1] = wave * np.sin(a * 7) * t ** 2 * c; return out
    return fn

def throat(curve, k=.20):
    """The gill edge rounds off where both sides meet under the throat."""
    return lambda h: curve(np.where(np.asarray(h) < k, np.asarray(h) ** 2 / (2 * k) + k / 2, h))


# ================================================================ 1. fire eel
class FireEel(Fish):
    id, end, tail_len, tail_pinch, split = "fire-eel", 0.955, 0.05, 0.3, 0.42
    eye = dict(s=0.0835, h=0.665, r=0.0062, bulge=0.36, tilt=(0.10, 0, 0.10))
    def setup(f):
        f.top = Prof((0, -.0105), (.004, -.0082), (.014, -.0068), (.024, -.0040), (.040, .0030), (.060, .0098), (.085, .0165), (.12, .0232), (.165, .0296), (.23, .0352), (.32, .0395), (.44, .0412), (.55, .0398), (.66, .0350), (.76, .0282), (.85, .0204), (.92, .0132), (.955, .0100))
        f.bot = Prof((0, -.0105), (.004, -.0130), (.014, -.0145), (.024, -.0165), (.040, -.0202), (.060, -.0236), (.085, -.0268), (.12, -.0305), (.165, -.0345), (.23, -.0386), (.32, -.0415), (.44, -.0420), (.55, -.0392), (.66, -.0338), (.76, -.0268), (.85, -.0190), (.92, -.0122), (.955, -.0092))
        f.wid = Prof((0, 0), (.004, .0022), (.014, .0036), (.024, .0060), (.040, .0096), (.060, .0132), (.085, .0170), (.12, .0215), (.165, .0262), (.23, .0294), (.32, .0308), (.44, .0300), (.55, .0268), (.66, .0214), (.76, .0154), (.85, .0098), (.92, .0056), (.955, .0038))
        f.mid = Curve1((0, .5), (.05, .42), (.12, .44), (.3, .47), (.6, .5), (.95, .5)); f.nt = Curve1((0, 2), (.06, 1.75), (.14, 1.9), (.35, 2.05), (.7, 1.9), (.95, 1.7)); f.nb = Curve1((0, 2), (.05, 2.3), (.14, 2.3), (.35, 2.15), (.7, 1.9), (.95, 1.7))
        f.zm = Curve1((0, -.0125), (.020, -.0130), (.040, -.0118), (.060, -.0098), (.080, -.0082)); f.gs = throat(Curve1((0, .128), (.12, .142), (.30, .160), (.48, .168), (.62, .166), (.74, .156), (.85, .140), (1, .12))); f.lx = lattice(f, 46, 1.25)
        red, ember = hexc("#b93212"), hexc("#e06324")
        # soft dorsal and anal fins run into the tail
        def median(up):
            def paint(c):
                n = fbm(c.P, 60, 3, 4 + up); m, rel, rnd, gap = rays(c.a, c.t, 78, 0.45, 0.8, 0.20, 0.09, 5 + up); base = mix(hexc("#4a3629"), hexc("#2a1e18"), clamp(0.5 + 0.7 * n)); col = base * (0.80 + 0.45 * rel * (0.7 + 0.6 * rnd))[..., None]
                W = c.P + 0.0024 * np.stack([fbm(c.P, 135, 2, 8), 0 * n, fbm(c.P, 135, 2, 9)], -1); d, _, r = spots(W.reshape(-1, 3), 0.0155, 31 + up); d, r = d.reshape(n.shape), r.reshape(n.shape); size = 0.0016 + 0.0030 * r; sp = smooth(size, size - 0.0016, d) * smooth(0.02, 0.16, c.t) * smooth(0.80, 0.60, c.t) * (r > 0.15)
                col = mix(col, mix(red, ember, r), 0.85 * sp); rim = smooth(0.76, 0.90, c.t + 0.05 * fbm(c.P, 180, 2, 3)); col = mix(col, mix(red, ember, 0.45 + 0.4 * n) * (0.8 + 0.3 * rel)[..., None], 0.94 * rim); al = lerp(0.98, 0.90, smooth(0.3, 1, c.t)) * lerp(0.88, 1, m); return dict(col=col, alpha=al * frayed(c.a, c.t, 78, 0.055, 3 + up))
            return paint
        hd = Curve1((0, .006), (.05, .013), (.2, .0205), (.5, .0255), (.8, .0265), (.93, .0250), (1, .0235)); ha = Curve1((0, .005), (.05, .012), (.2, .0200), (.5, .0255), (.8, .0268), (.93, .0250), (1, .0232)); ln = Curve1((0, 52), (.3, 42), (.75, 46), (1, 58))
        md, ma = ribbon(f, .535, .936, hd, ln, 1, .004, .0045, 26, .25), ribbon(f, .565, .936, ha, ln, -1, .004, .0045, 24, .25); f.fin("dorsal", DORSAL, md, 46, 5, (1000, 112), median(1)); f.fin("anal", ANAL, ma, 43, 5, (1000, 112), median(-1))
        # the free spines in front of the soft dorsal
        def spine(c): x = c.a * 33; g = (x % 1); m = smooth(0.30, 0.16, np.abs(g - 0.30 - 0.42 * c.t) / np.maximum(1.05 - c.t, 0.02) * 1.0) * smooth(1.0, 0.92, c.t); web = smooth(0.0, 0.35, 0.62 - c.t - 0.9 * np.maximum(g - 0.30, 0)) * (g > 0.28); return dict(col=mix(hexc("#5a4233"), hexc("#2c211c"), web * (1 - m)), alpha=np.maximum(0.95 * m, 0.75 * web))
        f.fin("spines", DORSAL, ribbon(f, .215, .545, Curve1((0, .004), (.15, .0072), (1, .0085)), Curve1((0, 40), (1, 40)), 1, .002), 22, 2, (1000, 24), spine, flex=lambda a, t: 0.25 * t)
        def tail(c):
            n = fbm(c.P, 60, 3, 14); m, rel, rnd, gap = rays(c.a, c.t, 22, 0.35, 0.7, 0.20, 0.08, 15); col = mix(hexc("#4a3629"), hexc("#2a1e18"), clamp(0.5 + 0.7 * n)) * (0.80 + 0.45 * rel * (0.7 + 0.6 * rnd))[..., None]
            col = mix(col, red, 0.7 * smooth(0.58, 0.80, vnoise(c.P, 150, 3) * 0.5 + 0.5) * smooth(0.75, 0.5, c.t)); rim = smooth(lerp(.86, .77, np.abs(2 * c.a - 1)), .92, c.t + 0.05 * n); col = mix(col, mix(red, ember, 0.35 + 0.4 * n) * (0.8 + 0.3 * rel)[..., None], 0.94 * rim); return dict(col=col, alpha=lerp(0.98, 0.90, c.t) * lerp(0.88, 1, m) * frayed(c.a, c.t, 22, 0.05, 6))
        f.fin("caudal", CAUDAL, join_tail(md, ma, f, 1.0, .001), 21, 7, (300, 200), tail)
        def pect(c):
            n = fbm(c.P, 70, 3, 24); m, rel, rnd, gap = rays(c.a, c.t, 21, 0.30, 0.68, 0.19, 0.06, 25); col = mix(hexc("#4a382d"), hexc("#241a16"), smooth(0.05, 0.65, c.t)) * (0.78 + 0.5 * rel)[..., None]; rim = smooth(0.74, 0.90, c.t + 0.07 * n); col = mix(col, mix(red, ember, 0.55 + 0.4 * n) * (0.8 + 0.35 * rel)[..., None], 0.95 * rim)
            return dict(col=col, alpha=lerp(1.0, 0.74, smooth(0.05, 0.6, c.t)) * lerp(0.76, 1, m) * (1 - 0.15 * rim) * frayed(c.a, c.t, 21, 0.06, 26) * smooth(.03, .26, c.t))
        p, n = f.point(.1765, .40); f.fin("pectoral", PECTORAL, fan(p, (-.84, .46, -.20), (.10, .20, 1), -62, 54, Curve1((0, .034), (.25, .047), (.5, .052), (.75, .048), (1, .034)), .013, .10, .22, .010, .001, f), 15, 6, (260, 220), rounded(pect, .30, .30), mirror=True)
        # tubular nostrils on both sides of the trunk
        f.solid([V3(.4815, .0032, -.0082), V3(.4865, .0048, -.0080), V3(.4905, .0060, -.0088), V3(.4930, .0066, -.0102)], ((0, .0020), (.5, .0015), (1, .0012)), lambda u, v, P: mix(mix(hexc("#4a382d"), hexc("#6a4534"), u), hexc("#2a1c17"), smooth(.90, .95, u)), sides=6, rings=4)
    def form(f, c):
        cheek = 0.0016 * line(np.hypot((c.s - .135) / 1.4, (c.h - .52) * .06), .022); return cheek - 0.0010 * line(c.s - .070, .010) * line(c.h - .62, .12) - 0.0012 * smooth(.0, .02, c.s - .172) * smooth(.03, .0, c.s - .172) * line(c.h - .38, .25)
    def detail(f, c):
        P = c.Pf; c.n1, c.n2, c.n3 = fbm(P, 22, 4, 1), fbm(P, 110, 3, 2), fbm(P, 520, 2, 3); c.g = edge_of(f, c, f.gs); c.dm = (c.z - f.zm(c.s)); on = smooth(.082, .070, c.s) * smooth(.010, .018, c.s); c.slit = line(c.dm, .00055) * on; c.lips = (line(c.dm - .0020, .0013) + .8 * line(c.dm + .0022, .0014)) * on
        X, Y = f.lx(c.s) * 1.0, (1 - c.h) * 46; sc = smooth(.150, .19, c.s); e, k, r, l = cycloid(X, Y); c.sc, c.sk, c.sr, c.se = sc, k, r, e; c.edge = line(c.g + .001, .0045) * smooth(.93, .80, c.h); c.gap = line(c.g - .0010, .0010) * smooth(.66, .52, c.h)
        c.lat = line((c.h - .565) * c.hg, .0006) * smooth(.17, .2, c.s); ring = line(c.de - f.eye["r"] * 1.12, .0011) * 0.0009 - line(c.de - f.eye["r"] * 0.98, .0006) * 0.0008; pores = spots(P.reshape(-1, 3), .0085, 5)[0].reshape(c.s.shape); c.pore = smooth(.0009, .0004, pores) * smooth(.17, .13, c.s) * (c.s > .03)
        nost = line(np.hypot(c.s - .0655, (c.h - .72) * c.hg), .0013); c.nost = nost
        return -0.0016 * c.slit + 0.0006 * c.lips + 0.0009 * smooth(-.012, 0, c.g) * smooth(.0016, -.0006, c.g) * smooth(.66, .48, c.h) - 0.0012 * c.gap + 0.00030 * sc * (k - .5) + 0.00012 * c.n3 + 0.00030 * c.n2 + ring - 0.0005 * c.pore - 0.0010 * nost - 0.00010 * c.lat
    def paint(f, c):
        P, s, h = c.Pf, c.s, c.h; n1, n2, n3 = c.n1, c.n2, c.n3; back, mid_, low = hexc("#30221a"), hexc("#523a2b"), hexc("#7c5a42"); red, ember, deep = hexc("#b93212"), hexc("#dd5f22"), hexc("#6f200e")
        col = mix(low, mid_, smooth(.06, .34, h + .10 * n1)); col = mix(col, back, smooth(.42, .82, h + .16 * n1)); col = col * (1 + .28 * n2 + .22 * n3)[..., None]; col = mix(col, hexc("#1b1411"), .42 * smooth(.10, .55, fbm(P, 46, 4, 9)))
        W = P + .0016 * np.stack([fbm(P, 300, 2, 11), fbm(P, 300, 2, 12), fbm(P, 300, 2, 13)], -1); d, _, r = spots(W.reshape(-1, 3), .0042, 6); d, r = d.reshape(s.shape), r.reshape(s.shape); col = mix(col, hexc("#120d0b"), .5 * smooth(.0012 * (.5 + r), .0004, d) * smooth(.15, .4, h))
        col = col * (1 + c.sc * (.16 * (c.sr - .5) - .34 * smooth(.16, .02, c.se)))[..., None]
        w = 1.0 * smooth(.02, .10, s) * lerp(1, .62, smooth(.55, .95, s)); C = lambda *k: Curve1(*k); rows = [
            (C((0, .60), (.045, .655), (.083, .665), (.12, .70), (.17, .735), (.3, .76), (.6, .78), (.95, .78)), .0023, [(.012, .175, .5, .001), (.19, .38, .026, .012), (.38, .93, .015, .014)]),
            (C((0, .5), (.09, .49), (.17, .535), (.3, .545), (.6, .53), (.95, .50)), .0030, [(.098, .24, .075, .009), (.24, .56, .032, .012), (.56, .94, .018, .013)]),
            (C((0, .4), (.09, .345), (.17, .33), (.3, .325), (.6, .31), (.95, .27)), .0026, [(.075, .165, .09, .004), (.205, .55, .020, .015), (.55, .93, .012, .014)]),
            (C((0, .2), (.2, .165), (.95, .15)), .0016, [(.24, .90, .010, .022)]), (C((0, .9), (.25, .905), (.95, .93)), .0014, [(.25, .56, .011, .022)])]
        d = dashes(c, rows, 7, .0021 * fbm(P, 150, 3, 21) + .0009 * fbm(P, 480, 2, 22) + .0007 * c.sc * (c.sr - .5)); mark = smooth(.0008, -.0007, d) * smooth(.010, .022, s) * (.82 + .18 * smooth(-.4, .3, n2)); core = smooth(-.0004, -.0022, d); sp, _, r2 = spots((P + .002 * np.stack([n2, 0 * n2, n1], -1)).reshape(-1, 3), .021, 17); sp, r2 = sp.reshape(s.shape), r2.reshape(s.shape); sz = .0007 + .0020 * r2; dots = smooth(sz + .0004, sz - .0007, sp) * (r2 > .25) * smooth(.18, .4, s) * smooth(.97, .9, h) * smooth(.04, .12, h) * (d > .003)
        fire = mix(mix(deep, red, smooth(.0004, -.0008, d)), ember, .75 * core * clamp(.75 + .8 * n2)); col = mix(col, hexc("#140e0c"), .55 * smooth(.0034, .0008, d) * (1 - mark)); col = mix(col, fire * (1 + .18 * n3 + c.sc * .25 * (c.sr - .5) - .25 * c.sc * smooth(.12, .0, c.se))[..., None], .96 * mark); col = mix(col, mix(deep, red, .7), .85 * dots)
        col = mix(col, hexc("#7d5a45"), .35 * c.lips); col = mix(col, hexc("#8a5a44"), .45 * smooth(.022, .004, s)); dark = clamp(.85 * c.slit + .75 * c.gap + .8 * c.nost + .35 * c.pore + .45 * line(c.de - f.eye["r"] * 1.0, .0009)); col = mix(col, hexc("#0c0807"), dark); col = col * (1 - .16 * c.edge)[..., None]
        return dict(col=col, rough=clamp(.30 + .07 * n2 - .05 * mark + .25 * dark, .18, .7), cav=1 - .45 * dark)
    def iris(f, r, a, X, Y):
        P = np.stack([X, Y, 0 * X], -1); st = fbm(np.stack([np.cos(a) * 9, np.sin(a) * 9, r * 2], -1), 1, 3, 3); col = mix(hexc("#7a5426"), hexc("#331f12"), clamp(.45 + .8 * st + .8 * (r - .55))); col = mix(col, hexc("#c08e44"), .8 * line(r - .50, .03)); col = mix(col, hexc("#c8481c"), .55 * line(Y, .16) * smooth(.5, .62, r)); col = mix(col, hexc("#050303"), smooth(.485, .455, np.hypot(X, Y))); return mix(col, hexc("#1a120e"), smooth(.80, .93, r))


def strokes(f, c, curves, smax=1.0, both=True):
    """Distance in space to curves on the skin given as (s, h) points: mouth line, bone sutures, gill edge. Mirrored to both sides."""
    Q = []
    for k in curves:
        q = Spline(k, 420)(np.sort(np.r_[np.linspace(0, 1, 420), np.linspace(0, .5, 260) ** 3])); o = np.argsort(q[:, 0], kind="stable"); S = np.maximum(q[o, 0], 1e-7); P = np.empty((len(S), 3))
        for i in range(0, len(S), 60): b = f.ring(S[i:i + 60], q[o][i:i + 60, 1] / 2)[0]; P[i:i + 60] = b[np.arange(len(b)), np.arange(len(b))]
        n = np.maximum(np.ceil(np.linalg.norm(np.diff(P, axis=0), axis=1) / 2.5e-4), 1).astype(int); i = np.repeat(np.arange(len(n)), n); fr = (np.arange(len(i)) - np.repeat(np.cumsum(n) - n, n)) / n[i]; P = P[i] + (P[i + 1] - P[i]) * fr[:, None]; Q += [P, P * [1, -1, 1]]
    d = np.full(c.s.shape, 1.0); m = c.s < smax
    if m.any(): d[m] = cKDTree(np.concatenate(Q)).query(c.P0[m], workers=4)[0]
    return d

def edge_of(f, c, curve, smax=1.0):
    """Signed distance to a line s = curve(h) around the body: negative in front of it."""
    h = np.linspace(0, 1, 60); return strokes(f, c, [np.stack([curve(h), h], -1)], smax) * np.sign(c.s - curve(c.h))

def cloud(f, spacing, seed):
    """Blue noise points on the whole body, the same for both texture strips."""
    if not hasattr(f, "_cl"): f._cl = {}; S = f.end * np.linspace(0.001, 1, 1500) ** 1.15; f._cp = f.ring(S, (np.arange(420) + .5) / 420)[0].reshape(-1, 3)
    if (spacing, seed) not in f._cl:
        rng = np.random.default_rng(seed); P = f._cp[rng.permutation(len(f._cp))] + rng.normal(0, 4e-4, f._cp.shape); _, i = np.unique(np.floor(P / spacing).astype(np.int64), axis=0, return_index=True); q = P[np.sort(i)]; keep = np.ones(len(q), bool)
        for i, l in enumerate(cKDTree(q).query_ball_point(q, spacing * .66)):
            if keep[i]: keep[[j for j in l if j > i]] = False
        q = q[keep]; f._cl[spacing, seed] = cKDTree(q), rng.random(len(q))
    return f._cl[spacing, seed]

def field(c, spacing, seed, warp=0.0, jit=300, f=None):
    """Dots on the skin (give f) or on a fin: distance to the nearest centre and a random number for it."""
    P = c.Pf if f else c.P
    if warp: P = P + warp * np.stack([fbm(P, jit, 2, seed + 50), fbm(P, jit, 2, seed + 51), fbm(P, jit, 2, seed + 52)], -1)
    if f: t, rnd = cloud(f, spacing, seed); d, i = t.query(P.reshape(-1, 3), workers=4); return d.reshape(P.shape[:2]), rnd[i].reshape(P.shape[:2])
    d, _, r = spots(P.reshape(-1, 3), spacing, seed); return d.reshape(P.shape[:2]), r.reshape(P.shape[:2])

def membrane(n, web, ray, alpha=(0.92, 0.55), seed=0, fork=(0.35, 0.7), w=(0.20, 0.07), fray=0.05, seg=26, more=None, forks=2, relief=0.40, rootfade=0.0):
    """Painter of a soft fin: branched, jointed rays with a thinner web between them. more(c, col, al, ray, n) changes the result."""
    web, ray = [hexc(q) for q in web], [hexc(q) for q in ray]
    def paint(c):
        nz = fbm(c.P, 55, 3, seed + 60); m, rel, rnd, gap = rays(c.a, c.t, n, fork[0], fork[1], w[0], w[1], seed, forks); j = joints(c.t, seg, c.a, n, seed); g = clamp(c.t + 0.18 * nz); col = mix(mix(web[0], web[-1], g), mix(ray[0], ray[-1], g) * (0.86 + 0.28 * rnd)[..., None], m)
        col = col * (1 - relief * 0.5 + relief * rel)[..., None] * (1 - 0.22 * j * m)[..., None]; col = col * (1 + 0.16 * fbm(c.P, 420, 2, seed + 61))[..., None]; body = lerp(alpha[0], alpha[1], smooth(0.02, 0.8, c.t)); al = lerp(body, lerp(0.99, 0.90, c.t), m)
        if more: col, al = more(c, col, al, m, nz)
        return dict(col=col, alpha=al * frayed(c.a, c.t, n, fray * .45, seed) * frayed(c.a, c.t, n * 2 ** forks, fray * .55, seed + 1) * (smooth(0, rootfade, c.t) if rootfade else 1))
    return paint


# ================================================================ 2. Senegal bichir
class Bichir(Fish):
    id, end, tail_len, tail_pinch, split = "senegal-bichir", 0.912, 0.05, 0.25, 0.43
    eye = dict(s=.0465, h=.630, r=.0074, bulge=.42, tilt=(.12, 0, .06)); ROWS = 21
    def setup(f):
        f.top = Prof((0, -.0060), (.004, .0020), (.012, .0085), (.03, .0185), (.06, .0290), (.10, .0375), (.16, .0445), (.28, .0495), (.42, .0505), (.56, .0480), (.68, .0415), (.78, .0335), (.86, .0265), (.912, .0225))
        f.bot = Prof((0, -.0060), (.004, -.0135), (.012, -.0195), (.03, -.0275), (.06, -.0345), (.10, -.0405), (.16, -.0455), (.28, -.0500), (.42, -.0505), (.56, -.0470), (.68, -.0400), (.78, -.0315), (.86, -.0240), (.912, -.0195))
        f.wid = Prof((0, 0), (.004, .0125), (.012, .0200), (.03, .0290), (.06, .0370), (.10, .0430), (.16, .0468), (.28, .0478), (.42, .0465), (.56, .0420), (.68, .0345), (.78, .0255), (.86, .0165), (.912, .0095))
        f.mid = Curve1((0, .5), (.03, .47), (.1, .44), (.3, .48), (.9, .5)); f.nt = Curve1((0, 2), (.04, 2.15), (.1, 2.35), (.2, 2.15), (.6, 2.0), (.91, 1.8)); f.nb = Curve1((0, 2), (.05, 2.5), (.15, 2.5), (.4, 2.2), (.91, 1.8))
        f.gs = throat(Curve1((0, .100), (.10, .118), (.25, .145), (.42, .164), (.60, .168), (.72, .163), (.84, .150), (1, .146))); f.lx = lattice(f, f.ROWS, 1.42); spot = lambda c, col, al, m, nz: (mix(col, hexc("#4d4a3a"), .45 * smooth(.35, .7, vnoise(c.P, 120, 9) * .5 + .5) * (1 - .3 * m)), al)
        # finlets: a stiff spine in front, the web of each hangs behind it
        x0 = np.linspace(.352, .842, 10)
        for i, s0 in enumerate(x0):
            L, H = .0490, (.0325, .0370, .0395, .0405, .0400, .0410, .0395, .0385, .0365, .0340)[i]; tl = (0, 2, -1, 1, 3, 0, -2, 2, 1, 4)[i]
            def fn(a, t, s0=s0, L=L, H=H, i=i, tl=tl):
                th = np.radians(lerp(38, 50, a) + tl); hgt = H * a; bx = s0 + hgt * np.tan(th) * .92; ln = L * lerp(1.0, .55, a ** 1.3); x = bx + ln * t; z = f.top(np.minimum(lerp(s0, x, .5 * t + .2), f.end)) - .004 * (1 - clamp(a * 5)) + hgt * (1 - .26 * t * a); return np.stack([.5 - x, .0022 * np.sin(t * 3 + i) * t * a, z], -1)
            def paint(c, i=i):
                nz = fbm(c.P, 90, 3, 70 + i); sp = smooth(.16, .09, c.t + .03 * c.a); r = c.a * 6.2 + .28 * c.t; g = np.abs(r % 1 - .5) * 2; m = smooth(.34, .14, 1 - g) * smooth(.05, .2, c.t); col = mix(mix(hexc("#777159"), hexc("#8d866c"), c.t + .3 * nz), hexc("#aea586"), .50 * m); col = mix(col, hexc("#6d6750"), .5 * smooth(.45, .75, vnoise(c.P, 150, 4) * .5 + .5) * (1 - sp))
                col = mix(col, mix(hexc("#7d765b"), hexc("#bab08f"), smooth(.02, .07, c.t)), sp); col = col * (1 - .4 * line(c.t - .165, .02))[..., None]; edge = np.maximum(np.maximum(1 - c.a ** 2.6, 0) ** .62, .15) * (.985 - .035 * (1 - g ** 2) * smooth(1, .7, c.a));   # the round outline is painted, the grid stays regular
                al = lerp(lerp(.86, .60, c.t), .95, m); al = np.maximum(al, sp) * smooth(edge, edge - .03, c.t) * smooth(1.01, .985, c.a); return dict(col=col, alpha=al)
            f.fin(f"finlet{i}", DORSAL, fn, np.array([0, .3, .58, .8, .93, 1]), 4, (108, 88), paint, flex=lambda a, t: a * (.35 + .65 * t))
        f.fin("caudal", CAUDAL, round_tail(f, .872, .930, .070, .0475, 86, .001, .86, .002), 21, 7, (330, 260), rounded(membrane(20, ("#7d775e", "#8b846a"), ("#948c70", "#aaa184"), (.98, .80), 4, (.25, .55), (.24, .08), .06, 30, spot), .11, .11, .30))
        f.fin("anal", ANAL, ribbon(f, .792, .838, Curve1((0, .030), (.3, .062), (.6, .074), (1, .056)), Curve1((0, 40), (1, 70)), -1, .006, .002, 6, .15), 13, 6, (200, 190), rounded(membrane(12, ("#857e64", "#928b70"), ("#9a9275", "#b0a789"), (.98, .80), 5, (.3, .6), (.24, .08), .06, 26, spot), .10, .22))
        p, n = f.point(.622, .13); f.fin("pelvic", PELVIC, fan(p, (-.86, .28, -.34), (.2, .8, .3), -24, 26, Curve1((0, .044), (.45, .058), (1, .042)), .012, .08, .1, hug=f), 9, 5, (150, 170), rounded(membrane(11, ("#948c70", "#a0987c"), ("#aca384", "#beb597"), (.97, .72), 6, (.3, .6), (.24, .08), .06, 22, rootfade=.20), .26, .26), mirror=True)
        # pectoral: scaly arm, then a fan of rays around its end
        p, n = f.point(.182, .335); ax = norm(V3(-.80, .56, -.10)); sp = norm(V3(.02, .22, 1) - ax * (ax @ V3(.02, .22, 1))); arm = [p - n * .014 - ax * .006, p - n * .003 + ax * .002, p + ax * .014, p + ax * .029]
        def lobe(c):   # small scales; towards its rim the arm takes the colour of the fin
            d, r = field(c, .0030, 8); nz = fbm(c.P, 70, 3, 3); col = mix(hexc("#928a6e"), hexc("#aba283"), clamp(.45 + .6 * nz)); col = col * (1.0 - .34 * smooth(.0009, .0019, d) + .20 * (r - .5))[..., None]; col = mix(hexc("#a49c80") * (1.0 - .30 * smooth(.0009, .0019, d) + .20 * (r - .5) + .10 * nz)[..., None], col, smooth(.50, .80, c.a)); return dict(col=mix(col, hexc("#978e72"), .75 * smooth(.66, .92, c.a + .06 * nz)), alpha=smooth(.36, .56, c.a))
        f.barbel(arm, ((0, .0085), (.30, .0100), (.62, .0128), (.86, .0112), (1, .0034)), lobe, 7, 12, True, PECTORAL, (120, 90), (0.0, .20), .27, tuple(np.cross(ax, sp)))
        def bars(c, col, al, m, nz): q = smooth(.35, .75, np.sin(c.t * 17 + 2.2 * nz) * .5 + .5) * smooth(.95, .6, c.t); return mix(col, hexc("#6b6550"), .30 * q), al
        C = p + ax * .017; f.fin("pectoral", PECTORAL, fan(C, ax, sp, -80, 80, Curve1((0, .040), (.2, .050), (.5, .058), (.8, .052), (1, .040)), .004, .06, .12, .03, .0085), 18, 6, (380, 210), rounded(membrane(27, ("#8a8268", "#988f74"), ("#a0977a", "#b8af91"), (.98, .74), 7, (.28, .6), (.26, .08), .06, 26, bars), .24, .24), flex=lambda a, t: .16 + .84 * t, mirror=True)
        f.solid([V3(.4900, .0080, .0005), V3(.4965, .0100, .0025), V3(.5010, .0122, .0030), V3(.5045, .0146, .0018)], ((0, .0026), (.4, .0021), (1, .0016)), lambda u, v, P: mix(mix(hexc("#5f5a47"), hexc("#837a60"), u), hexc("#1a1712"), smooth(.92, .96, u)), 7, 4)
    def form(f, c): return .0022 * line(np.hypot(c.s - .125, (c.h - .5) * c.hg), .035) - .0014 * smooth(0, .015, c.s - f.gs(c.h)) * smooth(.05, .015, c.s - f.gs(c.h)) + .0012 * line(np.hypot(c.s - .047, (c.h - .66) * c.hg), .012)
    MOUTH = [(0, .50), (.006, .47), (.02, .435), (.04, .415), (.058, .395), (.066, .37)]
    def detail(f, c):
        P, s, h = c.Pf, c.s, c.h; c.n1, c.n2, c.n3 = fbm(P, 16, 4, 1), fbm(P, 90, 3, 2), fbm(P, 420, 2, 3); c.g = edge_of(f, c, f.gs); c.sc = smooth(.0, .004, c.g)
        e, c.r, fa, fb = rhombs(f.lx(s), (1 - h) * f.ROWS, .62, .16, .10); c.e = e; r2 = _hash(np.floor(c.r * 9973).astype(int), np.floor(c.r * 77).astype(int), 0 * np.floor(c.r).astype(int), 2); c.pl = smooth(.0, .13, e)
        dm = strokes(f, c, [f.MOUTH], .09); up = np.sign(h - np.interp(s, [q[0] for q in f.MOUTH], [q[1] for q in f.MOUTH])); c.slit = line(dm, .0008); lip = line(dm - .0036, .0022); c.lip = lip
        seam = strokes(f, c, [[(.030, 1), (.07, 1), (.146, 1)], [(.046, 1), (.050, .90), (.044, .80), (.030, .74)], [(.086, 1), (.090, .88), (.082, .76), (.066, .70)], [(.150, .86), (.122, .80), (.090, .77)], [(.066, .56), (.084, .60), (.100, .66), (.112, .75)], [(.112, .75), (.116, .60), (.108, .44), (.088, .30), (.060, .24)], [(.080, .58), (.086, .48), (.082, .38)], [(.150, .30), (.130, .33), (.112, .37)], [(.020, .16), (.06, .12), (.095, .10)], [(.012, 0), (.05, 0), (.09, 0)]], .17); hd = 1 - c.sc; c.seam = line(seam, .00065) * hd * (.55 + .45 * smooth(-.3, .3, c.n2))
        c.gap = line(c.g - .0006, .0008); gran = fbm(P, 260, 3, 12); c.gran = gran; pd, pr = field(c, .0095, 5, f=f); c.pore = smooth(.00085, .0004, pd) * hd * (s > .012); c.nost = line(np.hypot(s - .034, (h - .74) * c.hg), .0012); ring = .0008 * line(c.de - f.eye["r"] * 1.16, .0014) - .0008 * line(c.de - f.eye["r"], .0007)
        plate = .00050 * c.pl + .00085 * (fa - .5) * (c.r - .5) + .0005 * (fb - .5) * (r2 - .5) + .00006 * c.n3
        return c.sc * plate + hd * (.00022 * gran + .00025 * c.n2 - .00036 * c.seam - .0004 * c.pore) - .0024 * c.slit + .0010 * lip * (1 + .5 * (up < 0)) + .0016 * smooth(-.010, 0, c.g) * smooth(.0014, -.0004, c.g) - .0012 * c.gap - .0009 * c.nost + ring
    def paint(f, c):
        P, s, h = c.Pf, c.s, c.h; q = front(c, .48) + .05 * c.n1 + .02 * c.n2; col = mix(hexc("#d6cbb0"), hexc("#a8a083"), smooth(.10, .32, q)); col = mix(col, hexc("#77735b"), smooth(.32, .58, q)); col = mix(col, hexc("#4b4838"), smooth(.56, .88, q)); col = mix(col, hexc("#8c8f7e"), .30 * line(h - .52, .16) * smooth(.15, .25, s))
        sc = c.sc; col = col * (1 + sc * (.40 * lerp(.30, 1, smooth(.12, .42, h)) * (c.r - .5)) + .14 * c.n2 + .10 * c.n3)[..., None]; col = col * (1 - .24 * sc * (1 - c.pl))[..., None]; col = mix(col, hexc("#e0d9bd"), .16 * sc * line(c.e - .24, .10) * smooth(.95, .4, h))
        blot = smooth(.0, .55, fbm(P, 30, 4, 9)); col = mix(col, hexc("#3f3d30"), .40 * blot * smooth(.2, .5, h)); d, r = field(c, .0052, 6, .0012, f=f); fre = smooth(.0010 * (.5 + r), .0003, d) * smooth(.25, .5, h); col = mix(col, hexc("#35342a"), .55 * fre * (1 - .55 * sc)); col = col * (1 - (1 - sc) * .16 * smooth(-.1, .5, c.gran))[..., None]
        col = mix(col, hexc("#b9a98a"), .35 * c.lip); dark = clamp(.9 * c.slit + .55 * c.gap + .9 * c.nost + .45 * c.pore + .20 * c.seam + .6 * line(c.de - f.eye["r"], .0011)); col = mix(col, hexc("#15130e"), dark)
        return dict(col=col, rough=clamp(lerp(.34, .24, sc * c.pl) + .16 * sc * (1 - c.pl) + .06 * c.n2 + .25 * dark, .15, .7), metal=.10 * sc * c.pl, cav=1 - .45 * dark - .18 * sc * (1 - c.pl))
    def iris(f, r, a, X, Y):
        st = fbm(np.stack([np.cos(a) * 8, np.sin(a) * 8, r * 2], -1), 1, 3, 3); col = mix(hexc("#7d6a42"), hexc("#3c3322"), clamp(.4 + .8 * st + .9 * (r - .55))); col = mix(col, hexc("#cda85c"), .8 * line(r - .57, .03)); col = mix(col, hexc("#050403"), smooth(.54, .51, np.hypot(X, Y))); return mix(col, hexc("#24221a"), smooth(.80, .94, r))


# ================================================================ 3. dwarf snakehead
class Snakehead(Fish):
    id, end, tail_len, tail_pinch, split, tail_round = "dwarf-snakehead", 0.845, 0.062, 0.22, 0.46, 3.0
    eye = dict(s=.0690, h=.640, r=.0120, bulge=.40, tilt=(.14, 0, .10)); ROWS = 13; tailskin = (.040, "#4b5656", "#5d6866", 13)
    def setup(f):
        f.top = Prof((0, -.0080), (.003, .0010), (.010, .0085), (.025, .0195), (.045, .0300), (.075, .0410), (.11, .0500), (.16, .0590), (.22, .0660), (.30, .0705), (.42, .0720), (.55, .0690), (.67, .0610), (.77, .0500), (.845, .0420))
        f.bot = Prof((0, -.0080), (.003, -.0180), (.010, -.0270), (.025, -.0370), (.045, -.0455), (.075, -.0540), (.11, -.0610), (.16, -.0680), (.22, -.0725), (.30, -.0745), (.42, -.0725), (.55, -.0670), (.67, -.0575), (.77, -.0460), (.845, -.0385))
        f.wid = Prof((0, 0), (.003, .0195), (.010, .0310), (.025, .0440), (.045, .0550), (.075, .0655), (.11, .0725), (.16, .0765), (.22, .0760), (.30, .0720), (.42, .0650), (.55, .0555), (.67, .0430), (.77, .0305), (.845, .0190))
        f.mid = Curve1((0, .5), (.03, .47), (.10, .43), (.3, .47), (.85, .5)); f.nt = Curve1((0, 2), (.03, 2.3), (.08, 2.7), (.16, 2.6), (.3, 2.2), (.6, 2.0), (.85, 1.9)); f.nb = Curve1((0, 2), (.05, 2.4), (.2, 2.4), (.4, 2.15), (.85, 1.9))
        f.gs = throat(Curve1((0, .165), (.12, .195), (.28, .232), (.44, .250), (.58, .250), (.70, .238), (.82, .214), (1, .20))); f.lx = lattice(f, f.ROWS, .92); teal, orange, cream = hexc("#3b7180"), hexc("#cf6f3a"), hexc("#ecd8ba")
        def edge(k0, bars, sd, wd=1.0):
            def more(c, col, al, m, nz):
                q = c.t + .035 * wd * nz; col = mix(col, teal, .62 * smooth(k0 - .34, k0 - .10, q) * (.75 + .25 * m)); o = smooth(k0, k0 + .05 * wd, q); col = mix(col, orange, .92 * o); col = mix(col, cream, .80 * smooth(k0 + .10 * wd, k0 + .16 * wd, q)); al = np.maximum(al, .88 * o); col = mix(col, hexc("#5a5a4a"), .85 * smooth(.20, .05, c.t + .06 * nz))
                if bars: col = mix(col, hexc("#26323a"), .42 * smooth(.5, .8, vnoise(c.P * [1, 1, .6], 70, sd) * .5 + .5) * smooth(k0 - .15, k0 - .35, q))
                return col, al
            return more
        w, r = ("#4e5a5c", "#3d505a"), ("#5d6a69", "#48646f")
        f.fin("dorsal", DORSAL, ribbon(f, .272, .822, Curve1((0, .026), (.06, .044), (.25, .058), (.6, .066), (.85, .072), (.96, .069), (1, .060)), Curve1((0, 48), (.4, 40), (.8, 46), (1, 66)), 1, .006, .005, 17, .20), 40, 5, (1000, 190), rounded(membrane(33, w, r, (.96, .82), 4, (.4, .72), (.17, .06), .055, 24, edge(.80, True, 3)), .03, .055))
        f.fin("anal", ANAL, ribbon(f, .462, .818, Curve1((0, .022), (.08, .040), (.3, .050), (.7, .057), (.94, .060), (1, .053)), Curve1((0, 50), (.4, 42), (.8, 48), (1, 68)), -1, .006, .004, 11, .20), 28, 5, (760, 160), rounded(membrane(22, w, r, (.96, .82), 5, (.4, .72), (.17, .06), .055, 22, edge(.80, False, 4)), .04, .08))
        f.fin("caudal", CAUDAL, round_tail(f, .800, .882, .118, .0700, 88, 0, .94, .003, 2.15), 23, 8, (400, 330), rounded(membrane(15, w, r, (.98, .84), 6, (.22, .55), (.22, .07), .03, 34, edge(.905, True, 5, .55)), .11, .11, .30))
        def bands(c, col, al, m, nz): q = c.t * 5.2 + .55 * nz + .16 * fbm(c.P, 140, 2, 81) - .4 * (2 * c.a - 1) ** 2; b = smooth(.34, .92, np.sin(q * 2 * np.pi) * .5 + .5 + .08 * (m - .5)) * smooth(.10, .20, c.t) * smooth(.93, .84, c.t); col = mix(col, hexc("#4d4c44"), .72 * smooth(.16, .02, c.t + .05 * nz)); col = mix(col, hexc("#3f4240"), (.56 + .08 * m) * b); return mix(col, hexc("#cf8a58"), .62 * smooth(.86, .95, c.t)), np.maximum(al, .66 * b)
        p, n = f.point(.266, .375); f.fin("pectoral", PECTORAL, fan(p, (-.84, .46, -.20), (.12, .30, 1), -60, 54, Curve1((0, .086), (.25, .108), (.5, .116), (.75, .108), (1, .084)), .022, .10, .20, .010, .001, f, .004), 19, 7, (380, 330), rounded(membrane(16, ("#857c62", "#a1865f"), ("#93845f", "#b4966c"), (.98, .60), 7, (.25, .58), (.20, .06), .05, 30, bands, rootfade=.20), .30, .30), mirror=True)
        p, n = f.point(.300, .10); f.fin("pelvic", PELVIC, fan(p, (-.84, .30, -.40), (.25, .75, .35), -22, 24, Curve1((0, .044), (.45, .058), (1, .040)), .011, .08, .1, hug=f), 9, 5, (140, 170), rounded(membrane(7, ("#8f8a74", "#a59c80"), ("#b9ad8d", "#cfc09a"), (.96, .62), 8, (.3, .6), (.22, .07), .06, 18, lambda c, col, al, m, nz: (mix(col, orange, .55 * smooth(.75, .95, c.t)), al), rootfade=.20), .26, .26), mirror=True)
        f.solid([V3(.4790, .0195, .0095), V3(.4825, .0215, .0130), V3(.4850, .0232, .0145), V3(.4875, .0248, .0143)], ((0, .0030), (.4, .0022), (1, .0016)), lambda u, v, P: mix(mix(hexc("#4f4836"), hexc("#736a50"), u), hexc("#14110c"), smooth(.92, .96, u)), 7, 4)
    MOUTH = [(0, .52), (.004, .485), (.015, .455), (.035, .435), (.060, .410), (.080, .375), (.090, .335)]
    def form(f, c): g = c.s - f.gs(c.h); return .0040 * line(np.hypot((c.s - .165) / 1.3, (c.h - .46) * c.hg), .045) - .0025 * smooth(0, .02, g) * smooth(.07, .02, g) + .0020 * line(np.hypot(c.s - .070, (c.h - .69) * c.hg), .020) + .0022 * line(np.hypot((c.s - .035) / 1.6, (c.h - .37) * c.hg), .020)
    def detail(f, c):
        P, s, h = c.Pf, c.s, c.h; c.n1, c.n2, c.n3 = fbm(P, 12, 4, 1), fbm(P, 70, 3, 2), fbm(P, 380, 2, 3); c.g = edge_of(f, c, f.gs); X, Y = f.lx(s), (1 - h) * f.ROWS; wob = .10 * vnoise(np.stack([X, Y, 0 * X], -1), .5, 3)
        e, c.k, c.r, l = cycloid(X + wob, Y + wob, 1.12, 1.0); c.e = e; body = smooth(-.004, .010, c.g); top = smooth(.082, .100, s) * smooth(.30, .40, h + .3 * smooth(.12, .2, s)); c.sc = np.maximum(body, .80 * top); c.body = body
        dm = strokes(f, c, [f.MOUTH], .12); lo = h < np.interp(s, [q[0] for q in f.MOUTH], [q[1] for q in f.MOUTH]); c.slit = line(dm, .0011); c.lip = np.where(lo, line(dm - .0058, .0036), .8 * line(dm - .0046, .0028))
        c.gap = line(c.g - .0012, .0014) * smooth(.88, .70, h); pre = strokes(f, c, [[(.150, .70), (.156, .55), (.146, .40), (.122, .30), (.095, .25)], [(.060, .22), (.10, .20), (.15, .17)]], .24); c.pre = line(pre, .0014); d, r = field(c, .016, 5, f=f); c.pore = smooth(.0014, .0006, d) * (1 - body) * (s > .012); c.nost = line(np.hypot(s - .046, (h - .74) * c.hg), .0016); c.lat = line((h - lerp(.60, .50, smooth(.36, .42, s))) * c.hg, .0011) * body * line(c.k - .75, .16); ring = .0013 * line(c.de - f.eye["r"] * 1.15, .0022) - .0014 * line(c.de - f.eye["r"], .0010)
        c.str = np.sin(np.arctan2(l, 1.25 - c.k) * 46); sc = .0019 * (c.k - .5) + .0009 * smooth(.0, .12, e) + .00006 * c.str * smooth(.3, .8, c.k)
        return c.sc * sc + (1 - c.sc) * (.00035 * c.n2 + .00016 * c.n3 - .0007 * c.pore) + .00010 * c.n3 - .0036 * c.slit + .0019 * c.lip + .0022 * smooth(-.014, 0, c.g) * smooth(.0026, -.0008, c.g) * smooth(.92, .75, h) - .0018 * c.gap - .0010 * c.pre - .0014 * c.nost - .0004 * c.lat + ring
    def paint(f, c):
        P, s, h = c.Pf, c.s, c.h; n_ = clamp(c.n1 + c.n2, -1, 1); q = front(c, .49) + .06 * c.n1 + .025 * c.n2; col = mix(hexc("#ccc8b4"), hexc("#979686"), smooth(.08, .28, q)); col = mix(col, hexc("#6a644e"), smooth(.28, .54, q)); col = mix(col, hexc("#3a3324"), smooth(.54, .84, q)); col = mix(col, hexc("#58777f"), .42 * line(h - .34, .13) * smooth(.02, .3, s)); W = c.sc
        col = col * (1 + W * .44 * lerp(.35, 1, smooth(.12, .42, h)) * (c.r - .5) + .16 * c.n2 + .10 * c.n3)[..., None]; col = col * (1 - .46 * W * smooth(.11, .012, c.e) - .30 * W * smooth(.60, .25, c.k))[..., None]; col = mix(col, hexc("#aab3a4"), .17 * (1 + .9 * n_) * W * line(c.e - .20, .085) * smooth(.98, .55, h)); col = col * (1 + .05 * W * c.str)[..., None]
        ph = (s - .30 - .16 * np.abs(h - .56)) / .078 + .22 * c.n1; bar = smooth(.10, .62, np.sin(ph * 2 * np.pi)) * smooth(.24, .32, s) * smooth(.34, .52, h) * smooth(1.02, .9, h); col = mix(col, hexc("#231f16"), .55 * bar); stripe = line((h - lerp(.60, .56, smooth(.08, .24, s))) * c.hg, .0075) * smooth(.075, .10, s) * smooth(.26, .20, s); col = mix(col, hexc("#2a261c"), .5 * stripe * (.8 + .4 * c.n2))
        d, r = field(c, .0075, 6, .0016, f=f); fre = smooth(.0017 * (.4 + r), .0005, d) * smooth(.25, .45, h); col = mix(col, hexc("#1f1d15"), .6 * fre * (1 - .45 * W)); d, r = field(c, .026, 8, .002, f=f); blue = smooth(.0042, .0016, d) * (r > .45) * smooth(.62, .45, h) * smooth(.12, .22, h) * (s < .5); col = mix(col, hexc("#6fb0ba"), .32 * blue)
        col = mix(col, hexc("#a79f86"), .45 * c.lip * smooth(.8, .3, h)); dark = clamp(.9 * c.slit + .55 * c.gap + .22 * c.pre + .85 * c.nost + .6 * c.pore + .26 * c.lat + .65 * line(c.de - f.eye["r"], .0016)); col = mix(col, hexc("#0f0e0a"), dark)
        return dict(col=col, rough=clamp(.30 - .05 * W * smooth(.3, .8, c.k) + .06 * c.n2 + .25 * dark, .16, .7), metal=.10 * W * smooth(.4, .8, c.k), cav=1 - .45 * dark - .20 * W * smooth(.10, .02, c.e))
    def iris(f, r, a, X, Y):
        st = fbm(np.stack([np.cos(a) * 9, np.sin(a) * 9, r * 2], -1), 1, 3, 3); col = mix(hexc("#7e5830"), hexc("#392718"), clamp(.4 + .8 * st + .9 * (r - .55))); col = mix(col, hexc("#c89a55"), .60 * line(r - .53, .030)); col = mix(col, hexc("#3d4a48"), .45 * smooth(.66, .82, r)); col = mix(col, hexc("#040303"), smooth(.51, .48, np.hypot(X, Y))); return mix(col, hexc("#16140e"), smooth(.84, .95, r))


# ================================================================ 4. spotted gar
class Gar(Fish):
    id, end, tail_len, tail_pinch, split = "spotted-gar", 0.905, 0.05, 0.25, 0.44
    eye = dict(s=.2060, h=.605, r=.0112, bulge=.38, tilt=(.05, 0, .06)); ROWS = 22; sides = 24; head_rings = 1.0
    def setup(f):
        f.top = Prof((0, -.0110), (.003, -.0052), (.010, -.0022), (.020, -.0028), (.045, -.0032), (.090, .0000), (.130, .0045), (.165, .0105), (.200, .0190), (.24, .0275), (.29, .0355), (.36, .0425), (.46, .0480), (.56, .0485), (.66, .0445), (.75, .0365), (.82, .0290), (.87, .0245), (.905, .0225))
        f.bot = Prof((0, -.0110), (.003, -.0160), (.010, -.0188), (.020, -.0190), (.045, -.0200), (.090, -.0222), (.130, -.0250), (.165, -.0288), (.200, -.0338), (.24, -.0396), (.29, -.0452), (.36, -.0500), (.46, -.0530), (.56, -.0515), (.66, -.0455), (.75, -.0350), (.82, -.0250), (.87, -.0195), (.905, -.0170))
        f.wid = Prof((0, 0), (.003, .0078), (.010, .0112), (.020, .0116), (.045, .0118), (.090, .0140), (.130, .0178), (.165, .0226), (.200, .0288), (.24, .0345), (.29, .0385), (.36, .0425), (.46, .0450), (.56, .0440), (.66, .0385), (.75, .0285), (.82, .0195), (.87, .0135), (.905, .0100))
        f.mid = Curve1((0, .5), (.10, .46), (.2, .42), (.3, .46), (.9, .5)); f.nt = Curve1((0, 2.2), (.10, 2.2), (.2, 2.4), (.3, 2.3), (.6, 2.05), (.9, 1.9)); f.nb = Curve1((0, 2.2), (.10, 2.4), (.25, 2.5), (.5, 2.2), (.9, 1.9))
        f.gs = throat(Curve1((0, .235), (.12, .255), (.28, .278), (.45, .288), (.62, .286), (.76, .272), (.88, .255), (1, .250))); f.lx = lattice(f, f.ROWS, 1.50)
        def dots(sp, r0, r1, seed, k=.85):
            def more(c, col, al, m, nz): d, r = field(c, sp, seed, .0018, 115); z = lerp(r0, r1, r); b = smooth(z + .0013, z - .0015, d); return mix(col, hexc("#221c11"), k * b), np.maximum(al, .93 * b)
            return more
        w, r = ("#6d6345", "#82775a"), ("#7a6f4c", "#958a68")
        f.fin("dorsal", DORSAL, ribbon(f, .790, .856, Curve1((0, .058), (.2, .078), (.5, .080), (.8, .066), (1, .050)), Curve1((0, 34), (.5, 47), (1, 62)), 1, .006, .003, 5, .10), 15, 7, (260, 260), rounded(membrane(8, w, r, (.96, .82), 4, (.25, .5), (.22, .06), .07, 26, dots(.0195, .0046, .0072, 21)), .22, .26))
        f.fin("anal", ANAL, ribbon(f, .762, .828, Curve1((0, .056), (.2, .074), (.5, .076), (.8, .062), (1, .048)), Curve1((0, 32), (.5, 45), (1, 62)), -1, .006, .003, 5, .10), 15, 7, (260, 250), rounded(membrane(8, w, r, (.96, .82), 5, (.25, .5), (.22, .06), .07, 26, dots(.0195, .0046, .0072, 23)), .22, .26))
        f.fin("caudal", CAUDAL, round_tail(f, .872, .926, .074, .0575, 82, .002, .88, .003, 2.05, 0, .024), 21, 8, (380, 330), rounded(membrane(13, w, r, (.98, .84), 6, (.18, .48), (.23, .06), .06, 34, dots(.0215, .0052, .0084, 25)), .11, .11, .30))
        p, n = f.point(.300, .205); f.fin("pectoral", PECTORAL, fan(p, (-.82, .50, -.22), (.15, .55, .80), -34, 38, Curve1((0, .052), (.35, .070), (.6, .071), (1, .050)), .013, .08, .12, hug=f), 13, 6, (220, 230), rounded(membrane(12, w, r, (.97, .72), 7, (.3, .6), (.22, .06), .06, 24, rootfade=.20), .28, .28), mirror=True)
        p, n = f.point(.560, .105); f.fin("pelvic", PELVIC, fan(p, (-.84, .34, -.36), (.25, .75, .35), -28, 30, Curve1((0, .046), (.4, .063), (.65, .063), (1, .045)), .012, .08, .1, hug=f), 9, 6, (180, 200), rounded(membrane(6, w, r, (.97, .74), 8, (.3, .55), (.20, .06), .07, 20, dots(.021, .0040, .0060, 27, .7), rootfade=.20), .28, .28), mirror=True)
        # needle teeth along the jaw
        def jaw(a, t):
            s = lerp(.0170, .1880, a); hm = np.interp(s, [q[0] for q in f.MOUTH], [q[1] for q in f.MOUTH]); sh = s.ravel(); P, hg = f.ring(np.maximum(sh, .001), np.linspace(.12, .38, 131)); j = (hm.ravel() / 2 + (t.ravel() - .5) * .0076 / hg / 2 - .12) / .26 * 130; j0 = np.clip(j.astype(int), 0, 129); i = np.arange(len(sh)); fr = (j - j0)[:, None]; Q = P[i, j0] * (1 - fr) + P[i, j0 + 1] * fr; return (Q + V3(0, .0011, 0)).reshape(s.shape + (3,))
        def teeth(c):
            out = np.zeros(c.a.shape); shade = np.ones(c.a.shape)
            for k, (n_, up, ln) in enumerate(((58, 1, .34), (58, 1, .20), (55, -1, .30), (55, -1, .18))): x = c.a * n_ + .5 * (k % 2); i = np.floor(x).astype(int); r_ = _hash(i, 0 * i + k, 0 * i, 5); q = (c.t - .5) * up / (ln * (.55 + .6 * r_)) + .16; m = smooth(1.0, .7, np.abs(x % 1 - .5 + .06 * q) / np.maximum(.21 * (1 - q), .008)) * (q > 0) * (q < 1); shade = np.where(m > out, 1 - .35 * (1 - clamp(q)), shade); out = np.maximum(out, m)
            return dict(col=hexc("#ece6d2") * shade[..., None], alpha=out)
        f.fin("teeth", BODY, jaw, 14, 2, (1000, 26), teeth, flex=lambda a, t: 0 * t, mirror=True)
    MOUTH = [(0, .50), (.004, .47), (.02, .455), (.06, .445), (.11, .435), (.155, .415), (.185, .385), (.200, .35)]
    def form(f, c): g = c.s - f.gs(c.h); return .0016 * line(np.hypot((c.s - .245) / 1.2, (c.h - .5) * c.hg), .028) - .0012 * smooth(0, .015, g) * smooth(.05, .015, g) + .0016 * line(np.hypot((c.s - .200) / 1.5, (c.h - .68) * c.hg), .012)
    def detail(f, c):
        P, s, h = c.Pf, c.s, c.h; c.n1, c.n2, c.n3 = fbm(P, 14, 4, 1), fbm(P, 90, 3, 2), fbm(P, 420, 2, 3); c.g = edge_of(f, c, f.gs); c.sc = smooth(.0, .004, c.g); e, c.r, fa, fb = rhombs(f.lx(s), (1 - h) * f.ROWS, .70, .22, .08); c.e = e; r2 = _hash(np.floor(c.r * 9973).astype(int), np.floor(c.r * 77).astype(int), 0 * np.floor(c.r).astype(int), 2); c.pl = smooth(.0, .14, e); hd = 1 - c.sc
        dm = strokes(f, c, [f.MOUTH], .24); c.slit = line(dm, .0010); c.lip = line(dm - .0030, .0016) * (s < .19); seam = strokes(f, c, [[(.03, 1), (.12, 1), (.248, 1)], [(.150, 1), (.156, .90), (.160, .78), (.150, .66)], [(.222, 1), (.226, .88), (.224, .74), (.214, .68)], [(.250, .86), (.236, .72), (.226, .60)], [(.226, .60), (.236, .48), (.226, .34), (.200, .24), (.17, .2)], [(.206, .50), (.212, .42), (.206, .34)], [(.262, .34), (.246, .30), (.226, .30)], [(.05, .72), (.10, .70), (.15, .66)], [(.03, .16), (.10, .14), (.18, .12), (.23, .10)], [(.012, 0), (.1, 0), (.23, 0)]], .30); c.seam = line(seam, .0006) * hd * (.55 + .45 * smooth(-.3, .3, c.n2))
        c.gap = line(c.g - .0010, .0013); stri = fbm(P * [.35, 1, 1], 520, 2, 12); c.gran = fbm(P, 300, 3, 14); c.nost = line(np.hypot(s - .0085, (h - .78) * c.hg), .0011) + line(np.hypot(s - .0120, (h - .74) * c.hg), .0010); ring = .0009 * line(c.de - f.eye["r"] * 1.14, .0016) - .0009 * line(c.de - f.eye["r"], .0008)
        plate = .00042 * c.pl + .0007 * (fa - .5) * (c.r - .5) + .0004 * (fb - .5) * (r2 - .5) + .00005 * c.n3
        return c.sc * plate + hd * (.00020 * c.gran + .00018 * stri + .0002 * c.n2 - .0006 * c.seam) - .0020 * c.slit + .0006 * c.lip + .0013 * smooth(-.010, 0, c.g) * smooth(.0014, -.0004, c.g) - .0011 * c.gap - .0008 * c.nost + ring
    def paint(f, c):
        P, s, h = c.Pf, c.s, c.h; q = lerp(h, .30 + .35 * h, smooth(.05, .0, s)) + .05 * c.n1 + .02 * c.n2; col = mix(hexc("#ddd5bd"), hexc("#aca17e"), smooth(.12, .30, q)); col = mix(col, hexc("#766b4a"), smooth(.30, .54, q)); col = mix(col, hexc("#4a422a"), smooth(.54, .82, q)); sc = c.sc
        d, r = field(c, .0235, 31, .0030, 85, f=f); z = lerp(.0052, .0098, r) * lerp(.62, 1, smooth(.03, .34, s)); sp = smooth(z + .0012, z - .0014, d) * smooth(.24, .36, q); body = sp * smooth(.95, .85, .6 * (h > .97)); d2, r2 = field(c, .0150, 33, .0024, 100, f=f); z2 = lerp(.0020, .0044, r2); hs = smooth(z2 + .0007, z2 - .0009, d2) * smooth(.30, .42, q); spot = lerp(hs, sp, smooth(.23, .31, s))
        col = col * (1 + sc * .34 * lerp(.30, 1, smooth(.12, .42, h)) * (c.r - .5) + .14 * c.n2 + .10 * c.n3)[..., None]; col = mix(col, hexc("#1d180d"), .90 * spot * (1 - .18 * sc * (1 - c.pl)) * (.9 + .25 * c.n2)); col = col * (1 - .22 * sc * (1 - c.pl))[..., None]; col = mix(col, hexc("#e6dfbf"), .10 * sc * line(c.e - .25, .10) * (1 - .6 * spot))
        col = mix(col, hexc("#3a3420"), .22 * smooth(.2, .7, fbm(P, 30, 4, 9)) * smooth(.3, .6, h)); col = col * (1 - (1 - sc) * .14 * smooth(-.1, .5, c.gran))[..., None]; dark = clamp(.9 * c.slit + .6 * c.gap + .9 * c.nost + .28 * c.seam + .6 * line(c.de - f.eye["r"], .0013)); col = mix(col, hexc("#120f08"), dark)
        return dict(col=col, rough=clamp(lerp(.33, .23, sc * c.pl) + .16 * sc * (1 - c.pl) + .06 * c.n2 + .25 * dark, .15, .7), metal=.08 * sc * c.pl, cav=1 - .45 * dark - .16 * sc * (1 - c.pl))
    def iris(f, r, a, X, Y):
        st = fbm(np.stack([np.cos(a) * 9, np.sin(a) * 9, r * 2], -1), 1, 3, 3); col = mix(hexc("#96864e"), hexc("#4f4426"), clamp(.35 + .8 * st + .7 * (r - .55))); col = mix(col, hexc("#e6cf86"), .8 * line(r - .50, .035)); col = mix(col, hexc("#221c0e"), .85 * line(Y - .02, .15) * smooth(.46, .56, r)); col = mix(col, hexc("#040403"), smooth(.48, .45, np.hypot(X, Y))); return mix(col, hexc("#2a2616"), smooth(.84, .95, r))


# ================================================================ 5. redtail catfish
class Redtail(Fish):
    id, end, tail_len, tail_pinch, split, tail_round = "redtail-catfish", 0.868, 0.058, 0.10, 0.47, 3.2
    eye = dict(s=.1120, h=.715, r=.0112, bulge=.50, tilt=(.08, 0, -.38), sink=.16); rings, sides, head_rings = 48, 28, 1.2; calm = (.0095, .0030); tailskin = (.060, "#b03c20", "#c24d28", 15)
    def setup(f):
        dz = .012; k = lambda *q: Prof(*[(a, b + dz) for a, b in q])
        f.top = k((0, -.0200), (.003, -.0050), (.010, .0068), (.025, .0180), (.05, .0288), (.09, .0380), (.14, .0515), (.20, .0640), (.27, .0770), (.335, .0830), (.42, .0785), (.50, .0695), (.60, .0585), (.70, .0490), (.78, .0425), (.835, .0405), (.868, .0415))
        f.bot = k((0, -.0200), (.003, -.0335), (.010, -.0432), (.025, -.0525), (.05, -.0608), (.09, -.0690), (.14, -.0810), (.20, -.0920), (.27, -.1000), (.335, -.1025), (.42, -.1000), (.50, -.0925), (.60, -.0765), (.70, -.0580), (.78, -.0435), (.835, -.0375), (.868, -.0385))
        f.wid = Prof((0, 0), (.003, .0400), (.010, .0620), (.025, .0800), (.05, .0940), (.09, .1060), (.14, .1140), (.20, .1165), (.27, .1110), (.335, .1010), (.42, .0870), (.50, .0740), (.60, .0570), (.70, .0410), (.78, .0290), (.835, .0215), (.868, .0170))
        f.mid = Curve1((0, .5), (.04, .44), (.12, .40), (.25, .42), (.4, .46), (.87, .5)); f.nt = Curve1((0, 2.2), (.05, 2.35), (.15, 2.35), (.3, 2.05), (.6, 2.0), (.87, 1.9)); f.nb = Curve1((0, 2.2), (.05, 2.6), (.2, 2.7), (.35, 2.4), (.6, 2.1), (.87, 1.9))
        f.gs = throat(Curve1((0, .150), (.12, .190), (.26, .232), (.40, .256), (.52, .262), (.64, .254), (.80, .24), (1, .23))); red, orange, slate = hexc("#c8321a"), hexc("#ea6a2c"), hexc("#3d3c3a")
        def tips(k0, k1, full=0.0):
            def more(c, col, al, m, nz): q = smooth(k0, k1, c.t + .10 * nz); q = np.maximum(q, full); fire = mix(red, orange, clamp(.38 + .30 * m + .26 * nz)); return mix(col, fire * (.85 + .25 * m)[..., None], .95 * q), np.maximum(al, .90 * q)
            return more
        g = ("#45423f", "#4c4845"), ("#4f4b46", "#59544e")
        f.fin("dorsal", DORSAL, ribbon(f, .335, .452, Curve1((0, .150), (.10, .146), (.35, .122), (.7, .088), (1, .055)), Curve1((0, 32), (.4, 40), (1, 58)), 1, .008, .003, 5, .22), 15, 7, (330, 330), rounded(membrane(8, *g, (.98, .84), 4, (.35, .62), (.20, .06), .06, 30, tips(.42, .78)), .10, .14))
        f.fin("adipose", ADIPOSE, ribbon(f, .640, .752, Curve1((0, .010), (.15, .030), (.45, .046), (.75, .050), (1, .036)), Curve1((0, 45), (.5, 48), (1, 72)), 1, .006, .001, 5, .15), 12, 4, (260, 130), rounded(membrane(22, ("#403e3b", "#4a4744"), ("#4c4a46", "#5d5853"), (1, .96), 5, (.6, .9), (.20, .10), .03, 12, tips(.62, .92), relief=.22), 0, .14))
        f.fin("anal", ANAL, ribbon(f, .690, .768, Curve1((0, .040), (.25, .076), (.55, .080), (1, .046)), Curve1((0, 36), (.5, 48), (1, 70)), -1, .008, .002, 5, .15), 11, 6, (260, 240), rounded(membrane(9, ("#8d867c", "#8a6a5a"), ("#a39a8e", "#b0785e"), (.98, .84), 6, (.3, .6), (.20, .06), .06, 28, tips(.35, .75)), .12, .24))
        f.fin("caudal", CAUDAL, round_tail(f, .838, .926, .098, .104, 72, .010, .93, .003, 2.6, .036), 21, 8, (420, 400), rounded(membrane(17, ("#bd3a1e", "#cb421f"), ("#cf4c26", "#da5a2a"), (1, .90), 7, (.16, .45), (.22, .06), .05, 40, tips(.02, .10)), .11, .11, .30))
        p, n = f.point(.276, .285); f.fin("pectoral", PECTORAL, fan(p, (-.78, .54, -.30), (.36, .42, .72), -38, 28, Curve1((0, .074), (.35, .104), (.75, .124), (1, .126)), .024, .07, .10, hug=f, sink=.005), 13, 6, (300, 330), rounded(membrane(9, *g, (.99, .84), 8, (.3, .6), (.22, .06), .06, 30, tips(.50, .85), rootfade=.20), .30, .10), mirror=True)
        p, n = f.point(.540, .135); f.fin("pelvic", PELVIC, fan(p, (-.82, .36, -.40), (.30, .72, .35), -28, 28, Curve1((0, .058), (.4, .079), (.7, .079), (1, .060)), .018, .08, .1, hug=f, sink=.004), 7, 5, (200, 230), rounded(membrane(6, ("#a09a90", "#8a6a5a"), ("#b7afa4", "#b0785e"), (.98, .82), 9, (.3, .55), (.20, .06), .06, 24, tips(.45, .80), rootfade=.20), .28, .28), mirror=True)
        def skin(top, low): return lambda c: dict(col=mix(hexc(low), hexc(top), smooth(.30, .62, np.sin((c.t - .25) * 2 * np.pi) * .5 + .5)) * (1 + .14 * fbm(c.P, 200, 2, 3))[..., None])
        q, n = f.point(.030, .47); f.barbel([q - n * .014 + V3(.002, 0, .001), q + n * .001 + V3(-.003, 0, 0), q + V3(-.026, .026, -.006), q + V3(-.080, .070, -.024), q + V3(-.165, .104, -.056), q + V3(-.250, .100, -.080), q + V3(-.325, .088, -.088), q + V3(-.385, .080, -.082)], ((0, .0088), (.035, .0072), (.10, .0050), (.4, .0034), (.8, .0020), (1, .0010)), skin("#45423d", "#b9b2a4"), 14, 5, size=(420, 20), ease=1.5)
        for s_, h_, w, l, r_, k, sg in ((.056, .20, .062, .200, .0036, "#a8a092", 8), (.044, .12, .036, .140, .0031, "#b8b0a2", 7)):
            q, n = f.point(s_, h_); f.barbel([q - n * .008, q + n * .001 + V3(-.003, 0, 0), q + V3(-.16 * l, .22 * w, -.016), q + V3(-.38 * l, .52 * w, -.028), q + V3(-.68 * l, .84 * w, -.036), q + V3(-l, w, -.040)], ((0, 1.5 * r_), (.08, r_), (.5, .62 * r_), (1, .24 * r_)), skin(k, "#ddd6c7"), sg, 4, size=(230, 18), ease=1.35)
    MOUTH = [(0, .47), (.003, .445), (.015, .425), (.035, .410), (.058, .390), (.074, .355)]
    def form(f, c): g = c.s - f.gs(c.h); return .0050 * line(np.hypot((c.s - .19) / 1.2, (c.h - .50) * c.hg), .055) - .0040 * smooth(0, .02, g) * smooth(.09, .03, g) * smooth(.9, .7, c.h) + .0030 * line(np.hypot(c.s - .112, (c.h - .77) * c.hg), .020) - .0030 * line(c.h - 1, .035) * smooth(.05, .12, c.s) * smooth(.27, .2, c.s)
    def detail(f, c):
        P, s, h = c.Pf, c.s, c.h; c.n1, c.n2, c.n3 = fbm(P, 10, 4, 1), fbm(P, 60, 3, 2), fbm(P, 340, 3, 3); c.g = edge_of(f, c, f.gs); lo = h < np.interp(s, [q[0] for q in f.MOUTH], [q[1] for q in f.MOUTH]); dm = strokes(f, c, [f.MOUTH], .11); c.slit = line(dm, .0013); c.lip = np.where(lo, line(dm - .0058, .0034), line(dm - .0056, .0034))
        c.gap = line(c.g - .0014, .0018) * smooth(.70, .52, h); fold = strokes(f, c, [[(.192, .52), (.196, .46), (.186, .34), (.150, .22), (.11, .15)], [(.074, .355), (.086, .31), (.090, .26)], [(.09, .10), (.15, .13), (.20, .18), (.236, .26)]], .28); c.fold = line(fold, .0019); shield = smooth(.10, .13, s) * smooth(.36, .33, s + .35 * (1 - h)) * smooth(.70, .78, h); c.sh = shield; gran, gr = field(c, .0062, 12, .001, f=f); c.gr = smooth(.0030, .0008, gran) * shield
        c.lat = line((h - lerp(.66, .54, smooth(.28, .6, s))) * c.hg, .0013) * smooth(.26, .30, s); wr = fbm(P * [2.2, 1, .7], 95, 3, 21); c.nost = line(np.hypot(s - .020, (h - .66) * c.hg), .0020) + line(np.hypot(s - .056, (h - .70) * c.hg), .0022); ring = .0010 * line(c.de - f.eye["r"] * 1.24, .0030) - .0009 * line(c.de - f.eye["r"], .0012); my = np.sin((s - .22 * np.abs(h - .54)) * 2 * np.pi / .0150 + .8 * c.n1) * smooth(.36, .5, s) * smooth(.95, .8, h) * smooth(.1, .25, h); c.my = my
        return -.0040 * c.slit + .0022 * c.lip + .0030 * smooth(-.016, 0, c.g) * smooth(.0032, -.0010, c.g) * smooth(.74, .54, h) - .0024 * c.gap - .0007 * c.fold + .00034 * c.n2 + .00012 * c.n3 + .00018 * wr * (1 - shield) + .0004 * c.gr - .0004 * c.lat - .0014 * c.nost + ring + .00005 * my
    def paint(f, c):
        P, s, h = c.Pf, c.s, c.h; n1, n2, n3 = c.n1, c.n2, c.n3; back = mix(hexc("#4a4740"), hexc("#2f2e2c"), smooth(.62, .95, front(c, .46, .70, .3) + .10 * n1)); back = mix(back, hexc("#5c5447"), .40 * smooth(.1, .6, fbm(P, 24, 4, 9))); white = mix(hexc("#f0e7d2"), hexc("#d9ccb1"), smooth(-.2, .6, n2 + .4 * n1)); belly = mix(hexc("#6a6660"), hexc("#4a4845"), smooth(-.3, .4, n1))
        up = np.interp(s, [0, .02, .06, .11, .18, .26, .36, .50, .65, .80, .87], [.475, .455, .455, .49, .525, .535, .555, .575, .585, .62, .66]); lo = np.interp(s, [0, .22, .27, .33, .45, .58, .68, .76, .87], [-.3, -.25, .16, .27, .31, .28, .16, -.1, -.3]); edge = .035 * fbm(P, 26, 4, 15) + .018 * fbm(P, 120, 3, 16); dU, dL = (h - up + edge) * c.hg, (h - lo + edge) * c.hg; w = smooth(.0040, -.0040, dU) * smooth(-.0060, .0060, dL)
        col = mix(np.where((h > (up + lo) / 2)[..., None], back, belly), white, w); col = mix(col, hexc("#8f867a"), .35 * line(dU, .006)); W = P
        d, r = field(c, .0118, 6, .0010, f=f); z = lerp(.0010, .0030, r ** 1.4); dot = smooth(z + .0004, z - .0007, d) * smooth(-.004, .006, dU) * smooth(.78, .5, s) * (r > .12) * smooth(.0002, .0009, s); col = mix(col, hexc("#100f0e"), .90 * dot); d, r = field(c, .0150, 8, .0012, f=f); z = lerp(.0008, .0024, r); sd = smooth(z + .0005, z - .0007, d) * (r > .35) * w * smooth(.36, .24, s) * smooth(.52, .40, h); col = mix(col, hexc("#57534d"), .75 * sd)
        d, r = field(c, .0046, 9, .0009, f=f); col = mix(col, col * .55, .55 * smooth(.0010 * (.4 + r), .0003, d) * (1 - .75 * w)); col = col * (1 + .16 * n2 + .14 * n3)[..., None]; col = mix(col, hexc("#cfa79a"), .22 * w * smooth(.0, .6, fbm(P, 40, 3, 33)) * smooth(.30, .05, s))
        dark = clamp(.88 * c.slit + .50 * c.gap + .07 * c.fold + .85 * c.nost + .12 * c.lat + .65 * line(c.de - f.eye["r"], .0014)); col = mix(col, hexc("#15120f"), dark); col = col * (1 + .10 * c.gr * (1 - w))[..., None]; return dict(col=col, rough=clamp(.34 + .06 * n2 + .05 * n3 + .08 * c.sh + .22 * dark, .18, .7), cav=1 - .42 * dark)
    def iris(f, r, a, X, Y):
        st = fbm(np.stack([np.cos(a) * 9, np.sin(a) * 9, r * 2], -1), 1, 3, 3); col = mix(hexc("#5d5644"), hexc("#2a2720"), clamp(.35 + .8 * st + .9 * (r - .55))); col = mix(col, hexc("#8f8260"), .7 * line(r - .57, .03)); col = mix(col, hexc("#040403"), smooth(.55, .52, np.hypot(X, Y))); return mix(col, hexc("#1f1d1a"), smooth(.80, .94, r))


ALL = {k.id: k for k in (FireEel, Bichir, Snakehead, Gar, Redtail)}


# ================================================================ Blender side
def material(name, wd):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    def tex(k, data): n = nt.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(os.path.join(wd, k + ".webp")); n.image.colorspace_settings.name = "Non-Color" if data else "sRGB"; return n
    if name == "body":
        c, n, o = tex("body_albedo", False), tex("body_normal", True), tex("body_orm", True); nt.links.new(c.outputs["Color"], b.inputs["Base Color"]); s = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(o.outputs["Color"], s.inputs[0]); nt.links.new(s.outputs[1], b.inputs["Roughness"]); nt.links.new(s.outputs[2], b.inputs["Metallic"])
        nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(n.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs[0], b.inputs["Normal"]); g = bpy.data.node_groups.get("glTF Material Output")
        if not g: g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree"); g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        gn = nt.nodes.new("ShaderNodeGroup"); gn.node_tree = g; nt.links.new(s.outputs[0], gn.inputs[0]); m.use_backface_culling = True
    else: c = tex("fins", False); nt.links.new(c.outputs["Color"], b.inputs["Base Color"]); nt.links.new(c.outputs["Alpha"], b.inputs["Alpha"]); b.inputs["Roughness"].default_value = 0.35; m.use_backface_culling = False; m.surface_render_method = "BLENDED"
    return m

def export(cid, folder):
    bpy.ops.wm.read_factory_settings(use_empty=True); wd = os.path.join(WORK, cid); g = np.load(os.path.join(wd, "geo.npz"))
    for n in ("body", "fins"):
        V, T, U, N, C = (g[f"{n}_{k}"] for k in "VTUNC"); ob = make_mesh(n, V, np.zeros((0, 4), int), T, U.reshape(-1, 2), N, dict(Color=C)); ob.data.materials.append(material(n, wd)); ob.data.color_attributes.active_color = ob.data.color_attributes[0]; ob.data.color_attributes.render_color_index = 0
    os.makedirs(folder, exist_ok=True); path = os.path.join(folder, cid + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_apply=False, export_image_format="AUTO", export_normals=True, export_tangents=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_skins=False, export_morph=False, export_extras=False, export_cameras=False, export_lights=False, export_materials="EXPORT")
    print(f"BUILT {cid} {os.path.getsize(path) // 1024} KB", flush=True); return path

VIEWS = {  # direction to the camera, field width, target x (as in preview.py), aspect
    "side": ((0, 1, .03), 1.06, 0, 2.2), "tq": ((.78, .72, .16), .80, .06, 1.5), "front": ((1, .10, .04), .30, .25, 1.2), "rear": ((-.72, .76, .22), .86, -.04, 1.5), "top": ((0, .16, 1), 1.04, 0, 2.6), "head": ((.62, .85, .10), .30, .36, 1.2), "headside": ((.05, 1, .06), .34, .345, 1.5),
    "under": ((.35, .55, -.8), .9, 0, 1.5), "headtop": ((.75, .25, .6), .34, .34, 1.2), "tail": ((-.25, 1, .1), .36, -.33, 1.5), "mid": ((.1, 1, .12), .36, 0, 1.5)}

def render(cid, folder, views, size, samples, tag=""):
    """Same light as preview.py, so the result can be compared with the other fish."""
    from mathutils import Matrix, Vector
    src = open(os.path.join(HERE, "preview.py"), encoding="utf8").read(); src = src[:src.index("VIEWS = {")]; argv, sys.argv = sys.argv, [sys.argv[0], "--", "--size", str(size), "--samples", str(samples)]; ns = {"__file__": os.path.join(HERE, "preview.py"), "__name__": "preview"}; exec(compile(src, "preview.py", "exec"), ns); sys.argv = argv
    sc = ns["setup"](); bpy.ops.import_scene.gltf(filepath=os.path.join(folder, cid + ".glb")); ns["drop_vertex_colours"](); ns["fins_material"](); obs = [o for o in sc.objects if o.type == "MESH"]; Z = np.array([(o.matrix_world @ v.co)[:] for o in obs for v in o.data.vertices]); H = np.array([(o.matrix_world @ v.co)[:] for o in obs if o.name.startswith("body") for v in o.data.vertices]); H = H[H[:, 0] > .3]
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 85
    for v in views:
        d, width, tx, asp = VIEWS[v]; d = Vector(d).normalized(); head = v in ("front", "head", "headtop", "headside"); zc = (H[:, 2].max() + H[:, 2].min()) / 2 if head else 0 if v == "top" else (Z[:, 2].max() + Z[:, 2].min()) / 2; need = max(width, np.ptp(H[:, 2]) * 1.2 * asp) if head else max(width, np.ptp(Z[:, 2]) * 1.08 * asp) if v in ("side", "tq", "rear") else width
        tgt = Vector((tx, 0, zc)); cam.location = tgt + d * need * 85 / 36; up = Vector((0, -1, 0)) if v == "top" else Vector((0, 0, 1)); r = (-d).cross(up).normalized(); u = r.cross(-d).normalized(); cam.rotation_euler = Matrix((r, u, d)).transposed().to_euler()
        sc.render.resolution_x, sc.render.resolution_y = size, int(size / asp); sc.render.filepath = os.path.join(WORK, cid, f"view_{v}{tag}.png"); bpy.ops.render.render(write_still=True)
    print("RENDERED", cid, flush=True)

def quick(cid, views, size):
    """The CPU renderer of the fish pipeline on our bake: no Blender, no queue. For iterating only."""
    sys.path.insert(0, HERE); import quick as qk; wd = os.path.join(WORK, cid); g = np.load(os.path.join(wd, "geo.npz")); flip = lambda u: u * [1, -1] + [0, 1]; rd = lambda n: np.asarray(Image.open(os.path.join(wd, n + ".webp")), float) / 255
    G = {f"{n}_{b}": g[f"{n}_{a}"] for n in ("body", "fins") for a, b in (("V", "v"), ("T", "f"), ("C", "c"))}; G["body_uv"], G["fins_uv"] = flip(g["body_U"]), flip(g["fins_U"]); tx = dict(albedo=rd("body_albedo"), normal=rd("body_normal"), orm=rd("body_orm"), fins=rd("fins"), sign=1)
    from concurrent.futures import ThreadPoolExecutor
    qk.VIEWS.update({k: v[:3] for k, v in VIEWS.items()}); ims = [qk.render(G, tx, v, size) for v in views]; W, y, pos = 2 * size, 0, []
    for i in range(0, len(ims), 2): pos += [(k * size, y) for k in range(len(ims[i:i + 2]))]; y += max(im.height for im in ims[i:i + 2])
    S = Image.new("RGB", (W if len(ims) > 1 else size, y))
    for im, q in zip(ims, pos): S.paste(im, q)
    S.save(os.path.join(wd, "quick.jpg"), quality=92); print("QUICK", cid)

def cutout(cid, folder):
    """Transparent side view facing left, 720 px wide, colour bled under the soft edge."""
    from mathutils import Matrix, Vector
    render(cid, folder, [], 100, 96); sc = bpy.context.scene
    for o in list(sc.objects):
        if o.type == "LIGHT": bpy.data.objects.remove(o)
    nt = sc.world.node_tree; bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
    for l in list(bg.inputs[0].links): nt.links.remove(l)
    bg.inputs[0].default_value = (.80, .86, .88, 1); bg.inputs[1].default_value = .46
    for loc, s, e, col in (((.1, 1.0, 2.2), 1.2, 46, (1, .98, .95)), ((.7, 2.4, .5), 1.6, 22, (.95, .98, 1)), ((-.6, 1.6, -1.2), 1.6, 7, (1, .96, .9))):
        l = bpy.data.lights.new("a", "AREA"); l.size, l.energy, l.color = s, e, col; o = bpy.data.objects.new("a", l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    V = np.array([(o.matrix_world @ v.co)[:] for o in sc.objects if o.type == "MESH" for v in o.data.vertices]); lo, hi = V.min(0), V.max(0); cam = sc.camera; cam.data.type = "ORTHO"; w, h = hi[0] - lo[0], hi[2] - lo[2]; cam.data.ortho_scale = w * 1.03; cam.location = ((lo[0] + hi[0]) / 2, 3, (lo[2] + hi[2]) / 2); cam.rotation_euler = (math.pi / 2, 0, math.pi)
    # the other cutouts are plates without a sky in their gloss: less reflection, colours as painted
    for m in bpy.data.materials:
        for n in (m.node_tree.nodes if m.node_tree else ()):
            if n.type == "BSDF_PRINCIPLED": n.inputs["Specular IOR Level"].default_value = .34
    sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"; sc.view_settings.exposure = float(os.environ.get("CUT_EV", .15)); sc.view_settings.gamma = 1.0
    sc.render.film_transparent = True; sc.render.resolution_x, sc.render.resolution_y = 1600, int(1600 * h / w * 1.06) + 8; f = os.path.join(WORK, cid, "cutout.png"); sc.render.filepath = f; sc.render.image_settings.color_mode = "RGBA"; bpy.ops.render.render(write_still=True)
    a = np.asarray(Image.open(f).convert("RGBA"), np.float32) / 255; m = a[..., 3] > .04; r, q = np.nonzero(m.any(1))[0], np.nonzero(m.any(0))[0]; a = a[r[0]:r[-1] + 1, q[0]:q[-1] + 1]; al = a[..., 3]; pm = np.dstack([a[..., :3] * al[..., None], al]); hh = round(720 * a.shape[0] / a.shape[1]); pm = np.dstack([np.asarray(Image.fromarray(pm[..., k]).resize((720, hh), Image.LANCZOS)) for k in range(4)]); al = clamp(pm[..., 3])
    rgb = clamp(pm[..., :3] / np.maximum(al, 1e-3)[..., None])
    # as crisp and as deep as the cutouts made from plates: detail lost in the reduction comes back, blacks get their depth
    w = ndimage.gaussian_filter(al, 1.1) + 1e-4; soft = np.dstack([ndimage.gaussian_filter(rgb[..., k] * al, 1.1) / w for k in range(3)]); rgb = clamp(rgb + .75 * (rgb - soft) * smooth(.6, 1, al)[..., None]); rgb = rgb + .30 * (rgb * rgb * (3 - 2 * rgb) - rgb); g = rgb.mean(-1, keepdims=True); rgb = clamp(g + 1.10 * (rgb - g))
    idx = ndimage.distance_transform_edt(al < .35, return_distances=False, return_indices=True); rgb = np.where((al < .35)[..., None], rgb[idx[0], idx[1]], rgb); Image.fromarray((np.dstack([rgb, al]) * 255 + .5).astype(np.uint8), "RGBA").save(os.path.join(folder, cid + ".webp"), quality=91, method=6, exact=True)
    p = os.path.join(WORK, cid, "row.json"); row = json.load(open(p)); row["aspect"] = round(720 / hh, 4); k = al > .5; row["avg"] = "#" + "".join(f"{int(v * 255 + .5):02x}" for v in lin2srgb(srgb2lin(rgb[k]).mean(0))); json.dump(row, open(p, "w")); print("CUTOUT", row, flush=True)

def index(ids):
    """Read, change our rows, write back in one step, under the lock file the fish pipeline uses."""
    from make import index as _  # noqa: checks that the pipeline is where we think it is
    lock, path = os.path.join(OUT, ".index.lock"), os.path.join(OUT, "index.json")
    for _ in range(300):
        try: os.close(os.open(lock, os.O_CREAT | os.O_EXCL)); break
        except (FileExistsError, PermissionError): time.sleep(.1)
    else: raise SystemExit("index.json is locked")
    try:
        rows = json.load(open(path)); new = {i: {k: v for k, v in json.load(open(os.path.join(WORK, i, "row.json"))).items() if k != "avg"} for i in ids}; n = len([r for r in rows if r["id"] not in new]); rows = sorted([r for r in rows if r["id"] not in new] + list(new.values()), key=lambda r: r["id"]); tmp = path + f".{os.getpid()}.tmp"
        with open(tmp, "w", newline="\n") as fh: fh.write("[\n" + ",\n".join("  " + json.dumps(r) for r in rows) + "\n]\n")
        os.replace(tmp, path); print(f"index.json: {n} other rows kept, {len(new)} written")
    finally: os.remove(lock)


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:] if IN_BLENDER else sys.argv[1:]; opt = {a[i][2:]: a[i + 1] for i in range(len(a) - 1) if a[i].startswith("--")}; rest = [q for i, q in enumerate(a) if not q.startswith("--") and not (i and a[i - 1].startswith("--"))]; job, ids = rest[0], rest[1:]
    for cid in ids:
        if job == "bake": ALL[cid]().bake()
        elif job == "fins": ALL[cid]().fins_only()
        elif job == "quick": quick(cid, opt.get("views", "side,tq,front,top,headside,mid").split(","), int(opt.get("size", 900)))
        elif job == "render": export(cid, os.path.join(WORK, "trial")); render(cid, os.path.join(WORK, "trial"), opt.get("views", "side,tq,front,top,head").split(","), int(opt.get("size", 1200)), int(opt.get("samples", 32)))
        elif job == "publish": export(cid, OUT); cutout(cid, OUT)
        elif job == "cutout": export(cid, os.path.join(WORK, "trial")); cutout(cid, os.path.join(WORK, "trial"))
    if job == "index": index(ids)
