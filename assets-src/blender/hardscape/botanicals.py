"""Leaf litter, cones and pods. Leaves are thin lens-shaped shells cut from the outline of a plate; the rest are sculpted fields."""
import sys
import numpy as np
from scipy.spatial import Delaunay
from core import *
from rocks import drop, euler, join


# ---------------------------------------------------------------- dried leaves
def outline_mask(name):
    a = np.asarray(Image.open(PLATES / "materials" / f"{name}.png").convert("RGB")).astype(np.float32); m = ndi.gaussian_filter(a.max(2), 1.2) > 26; lab, n = ndi.label(m); m = lab == np.bincount(lab.ravel())[1:].argmax() + 1
    hole, k = ndi.label(~m); c = np.bincount(hole.ravel()); m |= (c[hole] < 260) & ~m
    # Texture sources: leaf colour bled over the black background, and a relief map from the pale veins.
    i = ndi.distance_transform_edt(~ndi.binary_erosion(m, iterations=3), return_distances=False, return_indices=True); b = a[i[0], i[1]]; Image.fromarray(b.astype(np.uint8)).save(CACHE / f"{name}_fill.png")
    g = b @ np.array([.3, .59, .11], np.float32); q = ndi.gaussian_filter(g, 1.0) - ndi.gaussian_filter(g, 22); q /= np.percentile(np.abs(q), 99); Image.fromarray((np.clip(q * .5 + .5, 0, 1) * 65535).astype(np.uint16)).save(CACHE / f"{name}_fill_h.png"); return m


def triangulate(m, step, seed):
    """Outline and holes sampled every `step` pixels, plus a jittered interior grid; both sides share the outline."""
    from skimage.measure import find_contours
    rim = []
    for c in find_contours(np.pad(m, 2).astype(np.float32), .5):
        c = c[:, ::-1] - 2; l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]; s = step if l[-1] > 2500 else step * .55
        if l[-1] < s * 3: continue
        t = np.linspace(0, l[-1], max(5, int(l[-1] / s)))[:-1]; rim.append(np.c_[np.interp(t, l, c[:, 0]), np.interp(t, l, c[:, 1])])
    rim = np.concatenate(rim); rng = np.random.default_rng(seed); g = step * 1.25; dt = ndi.distance_transform_edt(m); y, x = np.mgrid[g / 2:m.shape[0]:g * .866, g / 2:m.shape[1]:g]; x = x + (np.arange(len(x)) % 2)[:, None] * g / 2; p = np.c_[x.ravel(), y.ravel()] + rng.normal(0, g * .10, (x.size, 2))
    q = np.clip(p.astype(int), 0, np.array(m.shape[::-1]) - 1); p = p[dt[q[:, 1], q[:, 0]] > g * .55]; w = m.sum(1); stem = [[np.flatnonzero(m[r]).mean(), r] for r in range(int(np.flatnonzero(w)[-1] - step * .6), int(np.flatnonzero(w)[-1] - 150), -int(step))]; p = p[p[:, 1] < stem[-1][1] - step * .5]; pts = np.r_[rim, p, stem]; tri = Delaunay(pts).simplices; ok = np.ones(len(tri), bool)
    for w in ((1, 1, 1), (4, 1, 1), (1, 4, 1), (1, 1, 4)): c = np.einsum("k,tkd->td", np.array(w) / sum(w), pts[tri]); c = np.clip(c.astype(int), 0, np.array(m.shape[::-1]) - 1); ok &= dt[c[:, 1], c[:, 0]] > 0
    tri = tri[ok]; a = pts[tri]; u, w = a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]; s = u[:, 0] * w[:, 1] - u[:, 1] * w[:, 0]; tri[s > 0] = tri[s > 0][:, ::-1]; return pts, tri, len(rim)      # pixel rows run down: flip to face +z


def bend(xy, z, q):
    """Dried-leaf deformation: rolled across, arched along, twisted, cockled between the veins. xy in metres, midrib at x = 0."""
    x, y = xy[:, 0], xy[:, 1]; L = q["L"]; s = y / L; k = q["roll"] * (.55 + .9 * np.sin(np.pi * np.clip(s, 0, 1))) + 1e-3; side = np.where(x > 0, q["side"], 1.0); k = k * side; w = np.array([fb(a, b, q["seed"]) for a, b in zip(x / .035, y / .035)]); edge = np.clip(np.abs(x) / (.25 * L), 0, 1.3)
    z = z + w * q["cockle"] * (.35 + edge) + q["cockle"] * .55 * np.sin(y / L * 34 + np.sign(x) * .6 + np.abs(x) / L * 16) * edge ** 1.5; X = np.sin(k * x) / k; Z = (1 - np.cos(k * x)) / k * q["cup"] + z * np.cos(k * x); X = X - z * np.sin(k * x) * q["cup"]
    n = 200; t = np.linspace(-.2, 1.2, n); ph = q["arch"] * (t - .45) + q["arch2"] * (t - .45) ** 2 + q["tip"] * np.clip(t - .72, 0, 1) ** 1.5 * 6; cy = np.cumsum(np.cos(ph)) * L * (t[1] - t[0]); cz = np.cumsum(np.sin(ph)) * L * (t[1] - t[0]); Y, Zc, P = np.interp(s, t, cy), np.interp(s, t, cz), np.interp(s, t, ph)
    tw = q["twist"] * (s - .4); X, Z = X * np.cos(tw) - Z * np.sin(tw), X * np.sin(tw) + Z * np.cos(tw); return np.c_[X, Y - Z * np.sin(P), Zc + Z * np.cos(P)]


@njit(**J)
def fb(a, b, s): return fbm(a, b, .5, s, 3)


def leaf(m, L, q, step, seed):
    """Closed shell (v, f, pixel, side)."""
    pts, tri, nr = triangulate(m, step, seed); flat = (tri < nr).all(1); t = tri[flat]; mid = len(pts) + np.arange(len(t)); pts = np.r_[pts, pts[t].mean(1)]        # a face with only rim corners has no thickness: give it a centre
    tri = np.r_[tri[~flat], *[np.c_[t[:, i], t[:, (i + 1) % 3], mid] for i in range(3)]]; H, W = m.shape; ys = np.flatnonzero(m.any(1)); top, bot = ys[0], ys[-1]; mid = np.array([np.flatnonzero(r).mean() if r.any() else np.nan for r in m[bot - 90:bot - 20]]); mid = np.nanmean(mid)
    sc = L / (bot - top); xy = np.c_[(pts[:, 0] - mid) * sc, (bot - pts[:, 1]) * sc]; dt = ndi.distance_transform_edt(m) * sc; pi = np.clip(pts.astype(int), 0, [W - 1, H - 1]); d = dt[pi[:, 1], pi[:, 0]]; s = xy[:, 1] / L
    rib = np.exp(-(xy[:, 0] / (.0045 * (1.15 - s) * L / .1)) ** 2) * (1.15 - s) * L * .0075; th = np.minimum(.00016 + rib, d * .75); th[:nr] = 0; q = dict(q, L=L, seed=seed); n = len(pts); inner = np.arange(nr, n)
    back = np.arange(n); back[inner] = np.arange(n, n + len(inner)); v = np.r_[bend(xy, th * .55, q), bend(xy[inner], -th[inner], q)]; f = np.r_[tri, back[tri][:, ::-1]]
    px = np.r_[pts, pts[inner]]; return v, f, px, np.r_[np.zeros(len(tri), int), np.ones(len(tri), int)], sc


def litter(id, name, specs, seed, steps, down=()):
    """specs: (x, y, heading, length, roll, side, cup, arch, arch2, tip, twist, cockle). steps: outline sampling in pixels for lod0, lod1, dense.
    Soaked leaves sag: each one keeps its own curl but follows the leaves already lying below it."""
    m = outline_mask(name); keys = ("roll", "side", "cup", "arch", "arch2", "tip", "twist", "cockle"); H, W = m.shape; made = []; cell = .0015; n = 400; top = np.zeros((n, n))
    for i, (x, y, a, L, *r) in enumerate(specs):
        q = dict(zip(keys, r)); l = [leaf(m, L, q, st, seed + i * 5) for st in steps]; Q = euler(0, 0, a) @ (np.diag([-1., 1., -1.]) if i in down else np.eye(3)); c = np.array([0, L * .5, 0]); d = (l[2][0] - c) @ Q.T; base = np.percentile(d[:, 2], 1.5)
        S = ndi.gaussian_filter(ndi.maximum_filter(top, 9), 5.5); out = []
        for v, *rest in l:
            w = (v - c) @ Q.T + [x, y, 0]; k = w[:, :2] / cell + n / 2; w[:, 2] = np.maximum(w[:, 2] - base, -.0012) + ndi.map_coordinates(S, k.T, order=1) + (.0004 if i else -.0004); out.append((w, *rest))
        ij = (out[2][0][:, :2] / cell + n / 2).astype(int); np.maximum.at(top, (ij[:, 0], ij[:, 1]), out[2][0][:, 2]); made.append(out)
    V, Fc, UV, lod, ch, va, off = [], [], [], [], [], [], 0
    for k in (0, 1):
        for i, l in enumerate(made):
            v, f, px, side, sc = l[k]; V.append(v); Fc.append(f + off); off += len(v); u = np.c_[px[:, 0] * sc, (H - px[:, 1]) * sc]; c = u[f]; c[side == 1, :, 0] *= -1; UV.append(c * (1.0 if k == 0 else .38)); lod.append(np.full(len(f), k)); ch.append(side + i * 2 + k * 100000)
            va.append((f, px, side, i))
    f = np.concatenate(Fc); corner = {"px": np.concatenate([p[f_] for f_, p, _, _ in va]) / [W, H], "side": np.concatenate([np.repeat(s[:, None], 3, 1) for _, _, s, _ in va]), "idx": np.concatenate([np.full(f_.shape, i) for f_, _, _, i in va])}
    corner["px"][..., 1] = 1 - corner["px"][..., 1]; ch = np.concatenate(ch); V = np.concatenate(V); lod = np.concatenate(lod); mid = np.r_[(V[:, :2].min(0) + V[:, :2].max(0)) / 2, 0]
    np.savez(CACHE / f"{id}_low.npz", v=(V - mid).astype(np.float32), f=f, uv=np.concatenate(UV), lod=lod, chart=ch, hard=ch, **{"ca_" + k: v.astype(np.float32) for k, v in corner.items()})
    v, f, _ = join([(l[2][0] - mid, l[2][1], {"x": np.zeros(len(l[2][0]))}) for l in made])
    save(id, v, f, {}); print(f"  tris {[int((lod == k).sum()) for k in (0, 1)]}, height {V[:, 2].min():.4f}..{V[:, 2].max():.4f}")


def almond():
    #     x      y    turn    L    roll side cup arch arch2 tip twist cockle
    litter("almond-leaves", "almond-leaf-dry", [(-.030, .022, 72, .205, 4.5, .8, 1, -.25, .35, .10, .15, .0026), (.040, .046, 152, .185, 6.5, 1.2, 1, .30, -.35, -.10, -.25, .0030), (.022, -.050, -66, .170, 9.0, .6, 1, -.40, .3, .22, .40, .0032), (-.072, -.052, 24, .145, 7.0, 1.4, 1, .30, .7, .20, -.25, .0030)], 311, (30, 74, 11), down=(1,))


def oak():
    litter("oak-leaves", "oak-leaf-dry", [(-.036, .020, 62, .108, 7, .8, 1, -.3, .4, .10, .2, .0016), (.040, .030, 112, .100, 10, 1.3, 1, .3, -.4, -.10, -.3, .0019), (-.010, -.026, -74, .104, 9, .6, 1, -.5, .3, .20, .4, .0020), (.062, -.012, 18, .092, 13, 1.1, 1, .4, .6, .20, -.25, .0019), (-.054, -.034, -152, .094, 8, 1.4, 1, -.3, -.5, .10, .4, .0020), (.008, .012, -22, .082, 17, .7, 1, .5, .5, .15, -.4, .0018), (.034, -.056, 102, .077, 12, 1.2, 1, -.5, .6, .20, .3, .0017)], 347, (44, 118, 15), down=(1, 4))


# ---------------------------------------------------------------- alder cones
@njit(**J)
def cone_f(x, y, z, A, s):
    """A = length, radius, scale count. Woody scales on a phyllotaxis spiral, parted because the seed has flown."""
    L, R = A[0], A[1]; b = .0010 * np.sin(z / L * 2.4 + s); x -= b; t = z / L; stem = np.sqrt((x + .0016 * (min(t, 0.) * 6) ** 2 * .3) ** 2 + y * y) - (.00085 + .0003 * np.exp(t * 14)) ; d = max(stem, max(z - .002, -z - .0085)); r = np.sqrt(x * x + y * y)
    if t < -.12 or t > 1.12: return d
    env = R * np.sqrt(max(1e-4, 1 - ((t - .46) / .60) ** 2)); core = max(r - env * .50, abs(z - L * .48) - L * .46); d = min(d, core); n = int(A[2])
    for i in range(n):
        f = (i + .5) / n; zi = L * (.03 + .93 * f); Ri = R * np.sqrt(max(.05, 1 - ((f - .44) / .60) ** 2)); a = i * 2.39996 + s; ca, sa = np.cos(a), np.sin(a); rho = x * ca + y * sa
        if rho < 0: continue
        ta = -x * sa + y * ca; e = h3(i, 3, 5, s); tilt = -.42 + 1.25 * f + (r01(e, 0) - .5) * .22; q = rho / Ri; ze = z - zi - np.tan(tilt) * rho * .55 - .0006 * q * q; w = Ri * (.13 + .30 * q); lob = .00022 * np.cos(ta / w * 7.5) * q; th = (.00020 + .00046 * q ** 3 + .00010 * r01(e, 10)) * (1 + .20 * q * np.cos(ta / w * 8.0 + 6 * r01(e, 15)))
        ze -= .9 * ta * ta / Ri * .30; k = max((((abs(ta) / w) ** 2.6 + (abs(ze) / th) ** 2.6) ** .385 - 1) * th, max(abs(ta) - w, rho - Ri * (.96 + .08 * r01(e, 20)) + lob + .42 * ta * ta / w)); d = smin(d, k, .00030)
    return d + .00007 * fbm(x / .0008, y / .0008, z / .0008, s, 3)


def ring(sections, uvs, cap):
    """Closed strip through six-point sections; returns triangles, corner uvs and chart (0 top, 1 underside)."""
    f, uv, c = [], [], []; n = 6
    for i in range(len(sections) - 1):
        for j in range(n):
            k = (j + 1) % n; side = 0 if j < 3 else 1; q = [i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j]; w = [uvs[i][j], uvs[i][j + 1], uvs[i + 1][j + 1], uvs[i + 1][j]]
            for t in ((0, 1, 2), (0, 2, 3)): f.append([q[x] for x in t]); uv.append([w[x] for x in t]); c.append(side)
    o = (len(sections) - 1) * n; e = uvs[-1]; y = lambda j: [e[j][0], e[j][1] + cap] if j in (1, 2) else e[j]
    lo = lambda j: [e[3 - (j - 3)][0] if j < 6 else e[0][0], e[1][1] + cap]                                       # the blunt tip unfolds beyond the upper face
    for t in ((0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 5)): f.append([o + x for x in t]); uv.append([e[x] if x < 4 else lo(x) for x in t]); c.append(0)
    return f, uv, c


def cone_low(A, s, lod):
    """Hand-built low-poly of one cone: a wedge per scale around a lathe core, with a stem."""
    L, R, n = A[0], A[1], int(A[2]); V, Fc, UV, C, tips = [], [], [], [], []; nv = nc = 0
    def put(v, f, uv, c, mid=None):
        nonlocal nv, nc
        v = np.array(v, float); f = np.array(f); uv = np.array(uv, float); g = v[f]; fn = np.cross(g[:, 1] - g[:, 0], g[:, 2] - g[:, 0]); m = v.mean(0) if mid is None else mid(g.mean(1)); bad = (fn * (g.mean(1) - m)).sum(1) < 0
        f[bad] = f[bad][:, ::-1]; uv[bad] = uv[bad][:, ::-1]; v[:, 0] += .0010 * np.sin(v[:, 2] / L * 2.4 + s); V.append(v); Fc.append(f + nv); UV.append(uv); C.append(np.array(c) + nc); nv += len(v); nc += max(c) + 1
    for i in range(n):
        q0 = (i + .5) / n; zi = L * (.03 + .93 * q0); Ri = R * np.sqrt(max(.05, 1 - ((q0 - .44) / .60) ** 2)); a = i * 2.39996 + s; ca, sa = np.cos(a), np.sin(a); e = h3(i, 3, 5, s); k = np.tan(-.42 + 1.25 * q0 + (r01(e, 0) - .5) * .22) * .55; sec, uvs = [], []
        if lod: tips.append((zi + k * Ri * .95, Ri)); continue
        for q, nar in ((.40, 1), (.72, 1), (.90, .90), (1.0, .52)):
            tip = .96 + .08 * r01(e, 20); rho = Ri * q * tip; w = Ri * (.13 + .30 * q) * nar; th = .00016 + .00042 * q ** 3 + .00010 * r01(e, 10); row = []; u = []
            for x, y in ((-1, 0), (-.58, .92), (.58, .92), (1, 0), (.58, -.92), (-.58, -.92)):
                ta = x * w; r_ = rho * (1 - .05 * abs(x)); z = zi + k * r_ + .0006 * q * q + .27 * ta * ta / Ri + y * th; row.append([r_ * ca - ta * sa, r_ * sa + ta * ca, z]); u.append([ta, r_])
            sec.append(row); uvs.append(u + [u[0]])
        f, uv, c = ring(sec, uvs, .0007); put(np.concatenate(sec), f, uv, c)
    def lathe(zs, rs, m, off=lambda z: 0.0):
        v, f, uv = [], [], []; ln = np.r_[0, np.cumsum(np.hypot(np.diff(zs), np.diff(rs)))]; rm = np.mean(rs)
        for z, r in zip(zs, rs): v += [[r * np.cos(t) + off(z), r * np.sin(t), z] for t in np.arange(m) * 2 * np.pi / m]
        for i in range(len(zs) - 1):
            for j in range(m):
                k = (j + 1) % m; q = [i * m + j, i * m + k, i * m + m + k, i * m + m + j]; w = [[t * 2 * np.pi / m * rm, ln[y]] for t, y in ((j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1))]
                for t in ((0, 1, 2), (0, 2, 3)): f.append([q[x] for x in t]); uv.append([w[x] for x in t])
        put(v, f, uv, [0] * len(f), lambda g: np.c_[[off(z) for z in g[:, 2]], np.zeros(len(g)), g[:, 2]])
    def cap(z, r, m, up, off=0.0):
        t = np.arange(m) * 2 * np.pi / m; e = r * np.c_[np.cos(t), np.sin(t)]; put(np.c_[e + [off, 0], np.full(m, z)], [[0, j, j + 1] for j in range(1, m - 1)], [[e[0], e[j], e[j + 1]] for j in range(1, m - 1)], [0] * (m - 2), lambda g: g - [0, 0, up])
    if lod == 0: m = 8; z = np.linspace(L * .02, L * .975, 6); r = R * np.sqrt(np.maximum(.02, 1 - ((z / L - .46) / .60) ** 2)) * .5
    else:                                                                                       # from afar: one shell through the scale tips, which the bake paints with the scales
        m = 15; t = np.array(tips); fit = np.polyfit(t[:, 0] / L, (t[:, 1] / R) ** 2, 3); z = np.linspace(t[:, 0].min(), t[:, 0].max(), 11); r = R * np.sqrt(np.clip(np.polyval(fit, z / L), .06, None)) * .95; r[[0, -1]] *= .72
    lathe(z, r, m); cap(z[0], r[0], m, -1.0); cap(z[-1], r[-1], m, 1.0)
    z = np.linspace(-.0085, .002, (5, 3)[lod]); m = (6, 3)[lod]; off = lambda z: -.0016 * (min(z / L, 0) * 6) ** 2 * .3; r = .00085 + .0003 * np.exp(z / L * 14); lathe(z, r, m, off); cap(z[0], r[0], m, -1.0, off(z[0]))
    return np.concatenate(V), np.concatenate(Fc), np.concatenate(UV), np.concatenate(C)


def cones(id="alder-cones"):
    """Three cones are baked; six placed copies share their texture space."""
    rng = np.random.default_rng(401); h = .00015; proto, hi, low = [], [], []; step = .034
    for i, (L, R, n) in enumerate([(.0185, .0070, 48), (.0160, .0074, 42), (.0205, .0068, 50)]):
        A = np.array([L, R, float(n)]); s = 7 + i * 13; lo, g = grid((-.0095, -.0095, -.0092), (.0095, .0095, L + .003), h); d = clean(evaluate(cone_f, lo, g, h, A, s), h); v, f = mesh(d, lo, h); o = np.array([i * step, 0, 0])
        hi.append((v + o, f, {"cav": cavity(d, lo, h, v, (.00035, .0009, .0024)), "rr": np.hypot(v[:, 0], v[:, 1]) / R, "idx": np.full(len(v), i)})); l = [cone_low(A, s, k) for k in (0, 1)]; low.append([(v_ + o, *r) for v_, *r in l]); proto.append((l[0][0], L))
    pick = [0, 1, 2, 0, 1, 2]; sz = rng.uniform(1.0, 1.25, 6); turn = [euler(90, 0, 0) @ euler(0, 0, a) for a in rng.uniform(0, 360, 6)]; c = [np.array([0, 0, proto[k][1] * .45]) for k in pick]
    pose = drop([(proto[k][0] - c[i]) @ turn[i].T * sz[i] for i, k in enumerate(pick)], rng, cell=.0006, R=.040, tries=300, sink=.08, flat=12, spread=1.0); inst = []
    for i, k in enumerate(pick): M = pose[i][0] @ turn[i] * sz[i]; inst.append(np.r_[k, M.ravel(), pose[i][1] - M @ (c[i] + [k * step, 0, 0])])
    parts = [(l[k], k) for k in (0, 1) for l in low]; nv = np.cumsum([0] + [len(p[0][0]) for p in parts]); nc = np.cumsum([0] + [p[0][3].max() + 1 for p in parts]); V = np.concatenate([p[0][0] for p in parts])
    np.savez(CACHE / f"{id}_low.npz", v=V.astype(np.float32), f=np.concatenate([p[0][1] + o for p, o in zip(parts, nv)]), uv=np.concatenate([p[0][2] * (1 if p[1] == 0 else .5) for p in parts]), lod=np.concatenate([np.full(len(p[0][1]), p[1]) for p in parts]), chart=np.concatenate([p[0][3] + o for p, o in zip(parts, nc)]), inst=np.array(inst), pitch=step)
    v, f, at = join(hi); save(id, v, f, at); print("  tris per cone", [[len(l[k][1]) for l in low] for k in (0, 1)], "total", [sum(len(low[p][k][1]) for p in pick) for k in (0, 1)])


# ---------------------------------------------------------------- pods
@njit(**J)
def lotus_f(x, y, z, H, s):
    """Dried lotus receptacle: a funnel with sockets. H rows = socket x, y, radius."""
    t = z / .060; a = np.arctan2(y, x); r = np.sqrt(x * x + y * y); fl = sstep(-.05, .95, t); R = .0040 + .0375 * fl ** 1.25; wr = pn(np.cos(a) * 4.2, np.sin(a) * 4.2, t * .9, s); fine = pn(np.cos(a) * 13, np.sin(a) * 13, t * 2.0, s + 1)
    R = R * (1 + .085 * wr * fl + .035 * fine * fl) - .0010 * abs(fine) * fl; top = .0605 + .0030 * (1 - (r / .042) ** 2) + .0016 * pn(x / .016, y / .016, 1.5, s + 2) + .0016 * sstep(.80, 1.0, r / max(R, 1e-4)); stem = max(r - .0040 - .0005 * wr, max(z - .02, -z - .030)); d = smin(smax(r - R, max(z - top, -z), .0022), stem, .006)
    for i in range(len(H)):
        u, v = x - H[i, 0], y - H[i, 1]; q = np.sqrt(u * u + v * v); 
        if q < .010: d = smin(d, max(np.sqrt((q - H[i, 2]) ** 2 + (z - top - .0001) ** 2) - .0009, -.0004), .0014); d = smax(d, -max(q - H[i, 2], top - .0085 - z), .0010); d = min(d, np.sqrt((u / .0040) ** 2 + (v / .0040) ** 2 + ((z - top + .0078) / .0062) ** 2) * .0040 - .0040)
    return d + .00025 * fbm(x / .0025, y / .0025, z / .006, s + 3, 3)


@njit(**J)
def pot_f(x, y, z, A, s):
    """Monkey pot: thick woody bell with a rolled, toothed mouth."""
    L, R = A[0], A[1]; t = z / L; a = np.arctan2(y, x); r = np.sqrt(x * x + y * y); p = R * (.42 + .62 * np.sqrt(max(0., 1 - (max(0., .62 - t) / .62) ** 2.2)) - .10 * sstep(.62, .88, t) + .06 * sstep(.88, 1.0, t)); p *= 1 + .05 * pn(np.cos(a) * 1.6, np.sin(a) * 1.6, t * 2, s)
    mouth = L * (1 - .035 * abs(np.sin(a * 3 + .4 * s))) + .0012 * pn(np.cos(a) * 5, np.sin(a) * 5, .5, s + 1); d = smax(r - p, max(z - mouth, -z), .004); inner = max(r - p + .0042 - .0014 * t, .008 - z); d = smax(d, -inner, .0016); stem = max(np.sqrt((x - .1 * z) ** 2 + y * y) - .0032, max(z - .004, -z - .010)); d = smin(d, stem, .004)
    return d + .0009 * ridged(np.cos(a) * 7, np.sin(a) * 7, t * 2.4, s + 2, 3) + .0003 * fbm(x / .003, y / .003, z / .004, s + 3, 3)


@njit(**J)
def boat_f(x, y, z, A, s):
    """Flame-tree follicle: a split, boat-shaped husk with a beak."""
    L, R = A[0], A[1]; t = x / L; k = max(0.0, 1 - abs(2 * t) ** 2.1); w = R * np.sqrt(k) + 1e-5; zc = .16 * L * (4 * t * t); u, v = y, z - zc; r = np.sqrt((u / (.72 + .20 * k)) ** 2 + v * v); d = r - w; beak = np.sqrt(u * u + (v * .9) ** 2) - .0018 * max(0., 1 - (abs(t) - .5) / .13); beak = max(beak, max(abs(t) - .62, .42 - abs(t)) * L); d = smax(d, -(r - w + .0017), .0006); lip = v - w * (.42 + .10 * np.sin(t * 9 + s)); d = smax(d, lip, .0010); d = smin(d, beak, .004)
    return d + .0004 * ridged(t * 9, u / .006, v / .006, s, 3) * .8 + .00016 * fbm(x / .0018, y / .0018, z / .0018, s + 1, 3)


@njit(**J)
def pod_a(x, y, z, o, T, s):
    a = np.arctan2(y, x); o[0] = z; o[1] = np.sqrt(x * x + y * y); o[2] = np.cos(a); o[3] = np.sin(a)
    o[4] = 0
    for i in range(len(T)): q = np.sqrt((x - T[i, 0]) ** 2 + (y - T[i, 1]) ** 2); o[4] = max(o[4], (1 - sstep(T[i, 2] - .0012, T[i, 2] + .0006, q)) * sstep(.045, .052, z))


def pods():
    rng = np.random.default_rng(431); H = []; n = 19
    for i in range(n): r = .0305 * np.sqrt((i + .35) / n); a = i * 2.39996; H.append([r * np.cos(a) + rng.normal(0, .0007), r * np.sin(a) + rng.normal(0, .0007), rng.uniform(.0040, .0052)])
    H = np.array(H); parts = []; none = np.zeros((1, 3)) - 9
    def make(fn, lo, hi, h, arg, seed, kind, T=none, step=2):
        lo, g = grid(lo, hi, h); d = clean(evaluate(fn, lo, g, h, arg, seed), h); v, f = mesh(d, lo, h); a = at_points(pod_a, v, 5, T, seed); at = {"cav": cavity(d, lo, h, v, (.0009, .0025, .007)), "ax": a[:, 0], "rad": a[:, 1], "cs": a[:, 2:4], "seed": a[:, 4], "kind": np.full(len(v), kind), "loc": v.copy()}; at["cs"] = np.c_[at["cs"], np.zeros(len(v))]; low = mesh(ndi.gaussian_filter(d, .8, truncate=2), lo, h, step); parts.append([v, f, at, *low, kind])
    make(lotus_f, (-.050, -.050, -.033), (.050, .050, .070), .0005, H, 3, 0., H); make(pot_f, (-.030, -.030, -.012), (.030, .030, .068), .00042, np.array([.062, .0205]), 11, 1.); make(pot_f, (-.026, -.026, -.012), (.026, .026, .056), .00042, np.array([.050, .0175]), 23, 1.)
    make(boat_f, (-.050, -.022, -.022), (.050, .022, .034), .00035, np.array([.074, .0145]), 31, 2.); make(boat_f, (-.045, -.02, -.02), (.045, .02, .03), .00035, np.array([.062, .0125]), 47, 2.)
    lie = [euler(62, 0, 24), euler(97, 0, -52), euler(101, 0, 38), euler(-14, 6, 18), euler(28, -5, -64)]; at_ = [(-.026, .014), (.066, -.004), (.046, .066), (.002, -.078), (-.062, -.058)]; hi, low = [], []
    for (v, f, at, lv, lf, k), Q, c in zip(parts, lie, at_):
        w = lv @ Q.T; o = np.array([*c, -w[:, 2].min() - (.0008 if k == 2 else .0022)]); hi.append(((v @ Q.T + o), f, at)); low.append((w + o, lf, {"x": np.zeros(len(lv))}))
    v, f, at = join(hi); lv, lf, _ = join(low); save("seed-pods", v, f, at, (lv, lf))


BOTANICALS = {"almond-leaves": almond, "oak-leaves": oak, "alder-cones": cones, "seed-pods": pods}

if __name__ == "__main__":
    for i in sys.argv[1:] or BOTANICALS: print(i, flush=True); BOTANICALS[i]()
