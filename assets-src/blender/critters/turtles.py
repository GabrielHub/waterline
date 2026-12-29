"""Common musk turtle, red-eared slider and Chinese fire-belly newt.
blender --background --factory-startup --python turtles.py -- [ids] [--no-build] [--render side,front,top,face] [--res 1000x700] [--samples 80] [--trial | --publish]

Drafts go to assets-src/renders/turtles/glb. --trial checks them and renders cutouts there. --publish copies the GLB to public/assets/critters, checks it there, renders the cutout and
writes this file's rows of index.json in one step. CRITTER_SS=1 in the environment gives quick bakes.
Turtles: parametric carapace with a computed scute layout, a sculpted plastron with its bridge, and one half of a sculpted skin that is mirrored.
"""
import json, os, shutil, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import critlib
from critlib import *

HOME = os.path.join(ROOT, "assets-src", "renders", "turtles"); PUBLIC = critlib.OUT; DRAFT = os.path.join(HOME, "glb")
critlib.WORK, critlib.OUT = HOME, DRAFT                                                   # this process only: finish() bakes into the scratch folder

along = lambda P: clamp(0.5 - P[..., 0])
V3 = lambda *q: np.array(q, float)
sgnpow = lambda c, e: np.sign(c) * np.abs(c) ** e
def flat(deg, z=0.0): a = math.radians(deg); return V3(math.cos(a), math.sin(a), z)


# ================================================================ sculpting helpers
class Tab(Curve1):
    """Curve1 through a dense table: fast enough for millions of voxels."""
    def __init__(s, *keys): super().__init__(*keys); s.x = np.linspace(s.lo, s.hi, 4000); s.y = s.f(s.x)
    def __call__(s, x): return np.interp(x, s.x, s.y)

class Loft:
    """Solid along x drawn as outlines: half width w, upper edge top, lower edge bot, height of the widest point mid."""
    def __init__(s, x0, x1, w, top, bot, mid, n=2.1): s.x0, s.x1, s.w, s.top, s.bot, s.mid, s.n = x0, x1, Tab(*w), Tab(*top), Tab(*bot), Tab(*mid), n if np.isscalar(n) else Tab(*n)
    def __call__(s, P):
        x = P[..., 0]; f = P.dtype; w, t, b, m = (np.maximum(c(x), lo).astype(f) for c, lo in ((s.w, 1e-3), (s.top, -9), (s.bot, -9), (s.mid, -9)))
        dz = P[..., 2] - m; h = np.maximum(np.where(dz > 0, t - m, m - b), 1e-3); ay, az = np.abs(P[..., 1]) / w, np.abs(dz) / h
        n = s.n if np.isscalar(s.n) else s.n(x).astype(f); k = (ay ** n + az ** n) ** (1 / n); g = np.sqrt((ay / w) ** 2 + (az / h) ** 2); q = np.where(g > 1e-3, k / np.maximum(g, 1e-3), np.minimum(w, h))
        return np.maximum((k - 1) * q, np.maximum(x - s.x1, s.x0 - x)).astype(f)

class Limb:
    """Left limb: a chain from the shoulder or hip to the wrist, flattened pads, and digits. `start`: length that stays buried in the body."""
    def __init__(s, pts, radii, digits, dr, pads=(), k=0.012, web=0.010, start=0.0, phase=0.15):
        s.pts, s.r, s.digits, s.dr, s.pads, s.k, s.web, s.start, s.phase = [V3(*p) for p in pts], radii, digits, dr, pads, k, web, start, phase
        s.cv = [Spline(s.pts, 200, tight=True)] + [Spline(d, 80, tight=True) for d in digits]; s.rr = [radii] + [dr] * len(digits)
    def sdf(s, P):
        d = chain(P, s.pts, s.r, s.k)
        for c, r, R in s.pads: d = smin(d, ellipsoid(P, c, r, R), s.k)
        e = None
        for q in s.digits: f = chain(P, q, s.dr, 0.003); e = f if e is None else smin(e, f, s.web)
        return smin(d, e, s.k * 0.8)

def pad(c, along_, normal, r):
    """Ellipsoid with its first axis along a direction and its third axis near `normal`."""
    a = norm(np.array(along_, float)); n = np.array(normal, float); n = norm(n - a * (n @ a)); return V3(*c), r, np.stack([a, np.cross(n, a), n], 1)

def locate(limbs, P):
    """Nearest limb axis for points on the left side: distance to the limb skin, 0..1 from the shoulder to the toes, limb, digit (0 = none), angle around the axis (0 = top)."""
    Q = np.array(P, float); n = len(Q); best = np.full(n, 9.0); g = np.zeros(n); li = np.zeros(n, int); di = np.zeros(n, int); an = np.zeros(n)
    for i, L in enumerate(limbs):
        base = L.cv[0].length
        for j, (c, r) in enumerate(zip(L.cv, L.rr)):
            x = np.linspace(0, 1, 140); p = c(x); t = norm(np.gradient(p, axis=0)); d, k = cKDTree(p).query(Q, workers=-1); d = d - np.interp(x[k], np.linspace(0, 1, len(r)), r); m = d < best
            if not m.any(): continue
            k = k[m]; tot = base + (c.length if j else np.mean([q.length for q in L.cv[1:]])); s_ = x[k] * c.length + (base if j else 0); side = norm(np.cross([0, 0, 1.0], t[k])); up = np.cross(t[k], side); v = Q[m] - p[k]
            best[m] = d[m]; g[m] = clamp((s_ - L.start) / (tot - L.start)); li[m] = i; di[m] = j; an[m] = np.degrees(np.arctan2((v * side).sum(-1), (v * up).sum(-1)))
    return best, g, li, di, an

def orbit(d, P, c, r, gaze, long, high, k=0.003, lid=1.25):
    """Lids: a bulge over the eyeball with an almond opening cut along the line of sight."""
    f4 = lambda a: np.asarray(a, P.dtype); o = norm(np.array(gaze, float)); f = norm(np.cross([0, 0, 1.0], o)); u = np.cross(o, f); q = P - f4(c); d = smin(d, np.linalg.norm(q, axis=-1) - r * lid, 0.013)
    R = (long * long + high * high) / (2 * high); h = R - high; a, b, w = q @ f4(f), q @ f4(u), q @ f4(o); lens = np.maximum(np.maximum(np.hypot(a, b + h) - R, np.hypot(a, b - h) - R), -w); return smax(d, -lens, k)

def islands(F, uv):
    """Label of the UV island of every triangle."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    key = np.concatenate([F.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 1e6)], 1); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1, 3); n = inv.max() + 1
    a = np.r_[inv[:, 0], inv[:, 1]]; b = np.r_[inv[:, 1], inv[:, 2]]; return connected_components(coo_matrix((np.ones(len(a)), (a, b)), (n, n)), directed=False)[1][inv[:, 0]]

def skin(name, sdf, lo, hi, voxel, tris, paint, anim, group, relax=3, levels=1, half=False, coarse=None, dens=None, extr=0.02):
    """critlib.sculpt with three extras: half (keep y >= 0 for a mirrored copy), coarse (0..1 per vertex: spend fewer triangles), dens (texel density per island)."""
    p = Part(name); p.extr = extr; lo = np.array(lo, float)
    if half: lo[1] = -8 * voxel
    f = lambda P: sdf(np.concatenate([P[..., :1], np.abs(P[..., 1:2]), P[..., 2:]], -1)); V, Q, T = isosurface(f, lo, hi, voxel); ob = make_mesh(name + "_base", V, Q, T); bpy.context.view_layer.objects.active = ob
    s = ob.modifiers.new("s", "SMOOTH"); s.factor, s.iterations = 0.5, relax; dg = bpy.context.evaluated_depsgraph_get(); base = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); ob.modifiers.clear(); ob.data = base
    me = base.copy(); bm = bmesh.new(); bm.from_mesh(me)
    if half: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=(0, 0, 0), plane_no=(0, 1, 0), clear_inner=True)
    bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); nt = len(bm.faces); bm.free(); lo_ob = bpy.data.objects.new(name + "_low", me); bpy.context.scene.collection.objects.link(lo_ob)
    m = lo_ob.modifiers.new("d", "DECIMATE"); m.ratio = min(1, tris / nt)
    if coarse is not None:
        X, _, _ = read_mesh(me); w = 0.12 + 0.88 * clamp(coarse(X)); vg = lo_ob.vertex_groups.new(name="w")
        for b in range(11):
            ix = np.nonzero(np.round(w * 10) == b)[0].tolist()
            if ix: vg.add(ix, b / 10, "REPLACE")
        m.vertex_group = "w"; m.vertex_group_factor = 0.0006
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(lo_ob.evaluated_get(dg)); lo_ob.modifiers.clear(); lo_ob.vertex_groups.clear(); lo_ob.data = me; bm = bmesh.new(); bm.from_mesh(me)
    if half:
        for e in bm.edges:
            if len(e.link_faces) == 1:
                for v in e.verts: v.co.y = 0
    bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); p.V, p.F, p.uv = unwrap(lo_ob, group)
    if dens is not None:
        lab = islands(p.F, p.uv); c = p.V[p.F].mean(1)
        for i in np.unique(lab): p.uv[lab == i] *= dens(c[lab == i].mean(0), c[lab == i])
    if levels: s = ob.modifiers.new("u", "SUBSURF"); s.levels = s.render_levels = levels
    dg = bpy.context.evaluated_depsgraph_get(); hv, hQ, hT = read_mesh(bpy.data.meshes.new_from_object(ob.evaluated_get(dg)))
    for o in (ob, lo_ob): bpy.data.objects.remove(o)
    p.sV, p.sN, p.paint = hv, vnormals(hv, hQ, hT), paint; d, i = cKDTree(p.sV).query(p.V); p.N = p.sN[i].copy(); fn = vnormals(p.V, np.zeros((0, 4), int), p.F); p.N = norm(p.N + 0.35 * fn); p.N = np.where(((p.N * fn).sum(-1) < 0.2)[:, None], fn, p.N)
    if half: m = np.abs(p.V[:, 1]) < 1e-7; p.N[m, 1] = 0; p.N = norm(p.N)
    p.C = np.stack([np.broadcast_to(np.asarray(c, float), (len(p.V),)) for c in anim(p.V)], -1)
    if half: mirrored(p); m = p.copies[0]; m.C[:, 3] = np.where(np.abs(m.C[:, 2] - LEG) < 0.01, (m.C[:, 3] + 0.5) % 1, m.C[:, 3])
    print(f"  {name}: base {len(V)} high {len(hv)} low {len(p.F)} tris; low deviates {np.percentile(d, 99):.4f}"); return p

def scales(P, size, seed, gap=0.30, stretch=(1, 1, 1)):
    """Mosaic of small scales. Returns 1 inside and 0 in the furrows, the dome of each scale and a random value per scale."""
    d1, d2, r = spots(P * np.array(stretch, float), size, seed); return smooth(0.0, gap * size, d2 - d1), np.sqrt(clamp(1 - (d1 / (0.75 * size)) ** 2)), r

def eyeball(c, r, gaze, paint, uvscale=3.2):
    """Cap of a sphere whose pole looks along the line of sight, so that the iris gets the finest texels."""
    o = norm(np.array(gaze, float)); f = norm(np.cross([0, 0, 1.0], o)); u_ = np.cross(o, f)
    def fn(u, v): a, b = np.asarray(u) * np.pi * 0.62, 2 * np.pi * np.asarray(v); return c + r * (np.cos(a)[..., None] * o + (np.sin(a) * np.cos(b))[..., None] * f + (np.sin(a) * np.sin(b))[..., None] * u_)
    pp = lambda ctx: paint(ctx, ((ctx["P"] - c) @ f) / r, ((ctx["P"] - c) @ u_) / r)
    uvf = lambda U, V, L: np.stack([U * np.cos(2 * np.pi * V), U * np.sin(2 * np.pi * V)], -1) * r * np.pi * 0.62
    e = surface("eye", fn, np.linspace(0, 1, 7), np.linspace(0, 1, 14), pp, lambda u, v, P: (along(P), 0 * u, 0 * u + EYE, 0 * u + 1), closed=True, uvscale=uvscale, uvfn=uvf)
    n = e.V - c; e.N = norm(n); mirrored(e); return e

def claw(i, tip, d, length, r, phase, base, dark, drop=0.4, tone=0.0):
    """Curved, laterally compressed claw that starts inside the toe."""
    d = norm(np.array(d, float)); z1 = max(0.0013, tip[2] - length * drop); cv = Spline([tip - d * r * 1.2, tip + d * length * 0.40 + [0, 0, 0.16 * length], V3(*(tip + d * length)[:2], z1)]); rc = Curve1((0, r), (0.35, r * 0.86), (0.75, r * 0.46), (1, r * 0.10)); sw = Sweep(cv, lambda u: rc(u) * 0.80, rc)
    def cp(c): n = vnoise(c["P"] * [40, 40, 200], 6, 3); u = c["u"]; return dict(col=mix(mix(hexc(base), hexc(dark), smooth(0.15, 0.8, 0.55 * u + 0.35 * tone + 0.18 * n)), hexc("#d8cba6"), 0.35 * smooth(0.75, 1.0, u)), rough=0.24, disp=0.00012 * n)
    t = tube(f"claw{i}", sw, [0, 0.4, 0.75, 1], 5, cp, lambda u, v, P: (along(P), 0 * u + 1, 0 * u + LEG, 0 * u + phase), uvscale=1.1); mirrored(t, phase=(phase + 0.5) % 1); return t

def web(name, a, b, limbs, i, colour, reach=0.88, sag=0.26, start=0.10, alpha=0.93):
    """Membrane between two toes, moved by the same limb coordinate as the skin."""
    A_, B_ = Spline(a, 120, tight=True), Spline(b, 120, tight=True)
    def fn(u, v): v = np.asarray(v, float); k = lerp(start, reach - sag * np.sin(np.pi * v), u); p = lerp(A_(k), B_(k), v[..., None]); p[..., 2] += 0.0022 * np.sin(np.pi * v) * np.sin(np.pi * clamp(u)); return p
    def paint(c):
        P, u, v = c["P"], c["u"], c["v"]; n = 0.5 + 0.5 * fbm(P, 70, 3, 3); fold = 0.5 + 0.5 * np.sin(v * 24 + 2.5 * vnoise(P, 60, 4)); vein = smooth(0.70, 0.95, 1 - np.abs(fbm(P, 85, 2, 9)) * 3); edge = smooth(0.80, 1.0, u)
        return dict(col=mix(hexc(colour[0]), hexc(colour[1]), clamp(0.25 + 0.55 * n + 0.25 * vein - 0.15 * fold)) * (1 + 0.25 * edge)[:, None], alpha=alpha - 0.18 * edge, rough=0.58, disp=0.0003 * fold + 0.0002 * vein)
    def anim(u, v, P): g = locate(limbs[i:i + 1], P.reshape(-1, 3))[1].reshape(P.shape[:-1]); return along(P), g, 0 * u + LEG, 0 * u + limbs[i].phase
    p = surface(name, fn, np.linspace(0, 1, 5), np.linspace(0, 1, 6), paint, anim, mesh="fins"); mirrored(p, phase=(limbs[i].phase + 0.5) % 1); return p

def fan(W, main, spread, lengths, z=(0.6, 0.010), r=0.007):
    """Digits from the wrist W: directions main + spread (degrees), z: relative height half way and height of the tip."""
    out = []
    for a, l in zip(spread, lengths): d = flat(main + a); out.append([W, V3(*(W + d * l * 0.52)[:2], lerp(z[1], W[2], z[0] * 0.55)), V3(*(W + d * l)[:2], z[1])])
    return out


# ================================================================ carapace
class Carapace:
    """Domed shield. (rho, theta): 0..1 from the crown to the rim, theta = 0 at the head, +pi/2 on the left side."""
    def __init__(s, x0, x1, B, top, rim, dome=(2.3, 0.55), n=2.3, brim=0.985, flare=0.02, egg=0.05, shift=-0.05, thick=0.012, notch=0.0, keel=0.0, nm=12, nu=0.06, keelw=0.020):
        s.cx, s.A, s.B, s.top, s.rim, s.dome, s.n, s.brim, s.flare, s.egg, s.shift, s.thick, s.notch, s.keel, s.nm, s.nu, s.keelw = (x0 + x1) / 2, (x0 - x1) / 2, B, top, Curve1(*rim), dome, n, brim, flare, egg, shift, thick, notch, keel, nm, nu, keelw
    def edge(s, th): c, d = np.cos(th), np.sin(th); return s.A * sgnpow(c, 2 / s.n), s.B * sgnpow(d, 2 / s.n) * (1 - s.egg * c)
    def slot(s, th): return (np.abs(th) - s.nu) / ((np.pi - s.nu) / s.nm)
    def __call__(s, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); th = (np.mod(v + 0.5, 1) - 0.5) * 2 * np.pi; t = np.abs(th) / np.pi; r = np.minimum(u, 1); un = clamp((u - 1) / 0.2); X, Y = s.edge(th)
        lipa = np.pi * clamp(un / 0.30); back = clamp((un - 0.30) / 0.70); q = r - 0.26 * back + 0.45 * s.thick / s.B * np.sin(lipa); nt = 1 - s.notch * smooth(0.55, 0.85, t) * bump(np.abs(np.mod(s.slot(th) + 0.5, 1) - 0.5), 0, 0.13) * smooth(0.75, 1, r)
        x = s.cx + q * X * nt + (1 - r * r) * s.shift; y = q * Y * nt; z0 = s.rim(t); a = r / s.brim; w = 1 - a ** s.dome[0]; H = s.top - z0; e_ = s.dome[2] if len(s.dome) > 2 else 0.0; z = z0 + smax(H * np.sign(w) * ((np.abs(w) + e_) ** s.dome[1] - e_ ** s.dome[1]) / ((1 + e_) ** s.dome[1] - e_ ** s.dome[1]), s.flare * (1 - r) / 0.2 - 0.0 * r, 0.010 * smooth(0.3, 0.8, r) + 1e-5)
        z = z + s.keel * np.exp(-(y / s.keelw) ** 2) * smooth(0.02, -0.12, x) * smooth(1.0, 0.85, r) - s.thick * (1 - np.cos(lipa)) / 2 + 0.045 * back; return np.stack([x, y, z], -1)

class Scutes:
    """Scute layout in disc coordinates (a forward, b left). ring: inner border of the marginals, edge: half width of the vertebrals, vs: seams across the vertebrals, cs, co: inner and outer ends of the seams between the costals."""
    def __init__(s, shell, ring, edge, vs, cs, co, seed=1):
        s.shell, s.ring, s.vs, s.cs, s.co, s.seed = shell, Curve1(*ring), np.array(vs, float), np.array(cs, float), np.array(co, float), seed; k = np.array(sorted(edge), float); x = np.linspace(-1, 1, 801); s.ex, s.ey = x, ndimage.gaussian_filter1d(np.interp(x, k[:, 0], k[:, 1]), 7)
        pts = []; add = lambda a, b, w=1.0: pts.append(np.stack([a, b, np.broadcast_to(np.asarray(w, float), np.shape(a))], -1)); n = 900; rg = lambda th: s.ring(np.abs(th) / np.pi)
        th = np.linspace(-np.pi, np.pi, 6000); add(rg(th) * np.cos(th), rg(th) * np.sin(th))
        for sy in (1, -1):
            a = np.linspace(-1, 1, 3000); b = s.edge(a); ok = np.hypot(a, b) < rg(np.arctan2(b, a)); add(a[ok], sy * b[ok])
            for c, o in zip(s.cs, s.co):
                q = np.linspace(0.05, np.pi - 0.05, 4000); t1 = q[np.argmin(np.abs(rg(q) * np.cos(q) - o))]; p1 = rg(t1) * np.array([np.cos(t1), np.sin(t1)]); p0 = np.array([c, s.edge(c)]); w = np.linspace(0, 1, n)[:, None]; l = lerp(p0, p1, w) + np.array([0.018, 0]) * np.sin(np.pi * w); add(l[:, 0], sy * l[:, 1])
            for k_ in range(shell.nm + 1): t1 = shell.nu + k_ * (np.pi - shell.nu) / shell.nm; r = np.linspace(rg(t1), 1, 400); add(r * np.cos(t1), sy * r * np.sin(t1))
        for v_ in s.vs: b = np.linspace(-s.edge(v_), s.edge(v_), n); add(v_ + 0.012 * np.cos(b / s.edge(v_) * np.pi), b)
        q = np.concatenate(pts); q[:, :2] += s.warp(q[:, :2]); r = np.minimum(np.hypot(q[:, 0], q[:, 1]), 1); P = shell(r, np.arctan2(q[:, 1], q[:, 0]) / (2 * np.pi)); under = [shell(np.linspace(1, 1.2, 80), 0 * np.linspace(1, 1.2, 80) + sy * (shell.nu + k_ * (np.pi - shell.nu) / shell.nm) / (2 * np.pi)) for k_ in range(shell.nm + 1) for sy in (1, -1)]
        s.tree = cKDTree(np.concatenate([P] + under))
    def edge(s, a): return np.interp(a, s.ex, s.ey)
    def warp(s, q): p = np.concatenate([q * 5.0, np.zeros((len(q), 1))], 1); f = smooth(1.0, 0.8, np.hypot(q[:, 0], q[:, 1]))[:, None]; return 0.011 * f * np.stack([fbm(p, 1, 3, s.seed), fbm(p + 9.1, 1, 3, s.seed + 5)], -1)
    def __call__(s, u, v, P):
        """Distance to the nearest seam, kind (0 vertebral, 1 costal, 2 marginal), running number, and position inside the scute: along (0 front..1 rear), across (0 inner..1 outer)."""
        th = (np.mod(v + 0.5, 1) - 0.5) * 2 * np.pi; r = np.minimum(u, 1); q = np.stack([r * np.cos(th), r * np.sin(th)], -1); q = q - s.warp(q); r, th = np.hypot(q[:, 0], q[:, 1]), np.arctan2(q[:, 1], q[:, 0]); a, b = q[:, 0], np.abs(q[:, 1]); side = (q[:, 1] > 0).astype(int)
        d = s.tree.query(P, workers=-1)[0]; rg = s.ring(np.abs(th) / np.pi); e = s.edge(a); kind = np.where(r > rg, 2, np.where(b < e, 0, 1)); sl = s.shell.slot(th); mi = np.clip(np.floor(sl), -1, s.shell.nm - 1); wall = np.sqrt(np.maximum(rg * rg - np.minimum(a * a, rg * rg), 0)); across = clamp((b - e) / np.maximum(wall - e, 0.02))
        bv = np.r_[0.97, s.vs, -0.97]; vi = np.clip(np.searchsorted(-bv, -a) - 1, 0, 4); al = (bv[vi] - a) / (bv[vi] - bv[vi + 1]); ci = np.r_[0.66, s.cs, -0.68]; co = np.r_[0.86, s.co, -0.86]; bd = ci[None] + (co - ci)[None] * across[:, None]; k = np.clip((a[:, None] < bd).sum(1) - 1, 0, 3); i = np.arange(len(a)); cl = (bd[i, k] - a) / (bd[i, k] - bd[i, k + 1])
        num = np.select([kind == 0, kind == 1], [vi, 10 + k + 5 * side], 30 + mi + 20 * side * (mi >= 0)); al = np.select([kind == 0, kind == 1], [al, cl], np.where(mi < 0, 0.5 + 0.5 * th / s.shell.nu, sl - mi)); ac = np.select([kind == 0, kind == 1], [b / np.maximum(e, 1e-3), across], (r - rg) / np.maximum(1 - rg, 1e-3)); return d, kind, num.astype(int), clamp(al), clamp(ac), q

def carapace_part(shell, us, nv, paint, uvscale=1.0):
    th = np.sort(np.unique(np.round(np.r_[[(sy * (shell.nu + k * (np.pi - shell.nu) / shell.nm / 2)) / (2 * np.pi) for k in range(2 * shell.nm + 1) for sy in (1, -1)]], 7))); th = th if nv is None else np.linspace(-0.5, 0.5, nv + 1); th = np.r_[-0.5, th[(th > -0.4999) & (th < 0.4999)], 0.5]
    def uvfn(U, V, L):  # one disc: arc length from the crown in the true direction on the plan
        s = np.concatenate([np.zeros((1, L.shape[1])), np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=-1) * np.where(us[1:] > 1.04, 0.55, 1.0)[:, None], 0)]); k = int(np.argmin(np.abs(us - 0.8))); a = np.arctan2(L[k, :, 1], L[k, :, 0] - L[0, 0, 0]); a[0], a[-1] = -np.pi, np.pi; return np.stack([s * np.cos(a), s * np.sin(a)], -1)
    return surface("carapace", shell, us, th, paint, lambda U, V, L: (along(L), 0 * U, 0 * U + BODY, 0 * U + 1), closed=True, uvfn=uvfn, uvscale=uvscale)


# ================================================================ turtles
TURTLES = {
    "musk-turtle": dict(
        shell=dict(x0=.268, x1=-.432, B=.222, top=.318, rim=((0, .150), (.16, .128), (.32, .104), (.5, .094), (.66, .100), (.80, .118), (.92, .122), (1, .112)), dome=(3.0, .70, .035), n=2.35, brim=.994, flare=.007, egg=.045, shift=-.030, thick=.011, notch=.006, keel=.002, nm=11, nu=.075),
        scutes=dict(ring=((0, .875), (.12, .902), (.3, .932), (.5, .938), (.7, .924), (.84, .888), (.93, .866), (1, .872)), edge=((1, .10), (.86, .12), (.50, .155), (.32, .245), (.13, .165), (-.05, .255), (-.24, .170), (-.42, .245), (-.60, .165), (-.86, .300), (-1, .32)), vs=(.50, .13, -.24, -.60), cs=(.32, -.05, -.42), co=(.42, -.02, -.47)),
        plate=dict(hw=((-.290, .004), (-.284, .030), (-.262, .062), (-.20, .092), (-.14, .098), (-.09, .098), (.05, .100), (.09, .099), (.14, .092), (.185, .066), (.204, .036), (.212, .004)), bridge=(-.100, .070), z=.0405, thick=.0065, rise=.088, by=(.075, .204), seams=(.150, .075, -.010, -.100, -.205)),
        torso=((-.082, 0, .097), (.325, .200, .050)), neck=dict(w=((.08, .056), (.22, .058), (.28, .054), (.33, .047), (.37, .046)), top=((.08, .130), (.22, .134), (.28, .140), (.33, .150), (.37, .154)), bot=((.08, .054), (.22, .054), (.28, .058), (.33, .068), (.37, .076)), mid=((.08, .092), (.28, .099), (.37, .115))),
        head=dict(w=((.318, .036), (.335, .052), (.36, .0615), (.385, .0630), (.41, .0580), (.435, .0475), (.455, .0375), (.472, .0285), (.486, .0205), (.4945, .0135), (.4985, .0070), (.5, .002)), top=((.318, .150), (.35, .167), (.385, .1715), (.42, .1665), (.445, .1590), (.465, .1505), (.482, .1420), (.493, .1345), (.4985, .1275), (.5, .1215)),
                  bot=((.318, .082), (.35, .072), (.385, .069), (.42, .0735), (.445, .0805), (.465, .0885), (.480, .0965), (.490, .1035), (.497, .1115), (.5, .119)), mid=((.318, .116), (.40, .113), (.45, .114), (.485, .119), (.5, .1205)), n=2.15),
        mouth=((.40, .1000), (.415, .0965), (.435, .0955), (.455, .0985), (.475, .1035), (.491, .1090), (.5, .112)), corner=.408, eye=((.4490, .0268, .1383), .0113, (.30, .90, .26), .0104, .0072), nose=(.4975, .0052, .1240), ear=(.372, .0585, .118),
        fore=dict(pts=((.155, .070, .088), (.225, .148, .078), (.268, .206, .063), (.330, .251, .034)), r=(.034, .031, .0255, .0160), W=(.336, .256, .027), main=38, spread=(-46, -23, 0, 23, 48), lens=(.064, .080, .086, .079, .062), dr=(.0092, .0070, .0050), start=.085, claws=(.020, .023, .024, .022, .018), cr=.0040),
        hind=dict(pts=((-.185, .070, .086), (-.255, .165, .075), (-.300, .226, .058), (-.344, .250, .034)), r=(.038, .035, .0265, .0165), W=(-.352, .254, .027), main=150, spread=(-42, -20, 1, 22, 45), lens=(.068, .096, .108, .102, .076), dr=(.0098, .0074, .0052), start=.085, claws=(.018, .021, .021, .018, 0), cr=.0040),
        tail=(((-.36, 0, .088), (-.43, 0, .072), (-.476, 0, .054), (-.497, 0, .043)), (.034, .024, .0125, .0040))),
    "red-eared-slider": dict(
        shell=dict(x0=.285, x1=-.442, B=.284, top=.296, rim=((0, .142), (.14, .128), (.32, .108), (.5, .100), (.68, .102), (.84, .104), (1, .098)), dome=(2.15, .72), n=2.30, brim=.975, flare=.026, egg=.055, shift=-.028, thick=.011, notch=.026, keel=.0045, nm=12, nu=.055, keelw=.055),
        scutes=dict(ring=((0, .850), (.12, .845), (.3, .845), (.5, .850), (.7, .835), (.85, .815), (1, .825)), edge=((1, .36), (.80, .33), (.52, .235), (.35, .315), (.17, .235), (-.02, .320), (-.20, .230), (-.385, .310), (-.56, .195), (-.80, .335), (-1, .42)), vs=(.52, .17, -.20, -.56), cs=(.35, -.02, -.385), co=(.44, .00, -.44)),
        plate=dict(hw=((-.402, .050), (-.398, .075), (-.38, .100), (-.33, .134), (-.26, .150), (-.19, .143), (-.17, .146), (.11, .146), (.13, .143), (.18, .145), (.225, .128), (.250, .100), (.258, .070), (.260, .02)), bridge=(-.165, .105), z=.0420, thick=.0075, rise=.092, by=(.135, .262), seams=(.196, .120, .040, -.110, -.235), notch=.020),
        torso=((-.080, 0, .099), (.340, .255, .050)), neck=dict(w=((.08, .056), (.22, .056), (.28, .050), (.33, .0425), (.37, .042)), top=((.08, .130), (.22, .128), (.28, .1335), (.33, .1450), (.37, .150)), bot=((.08, .054), (.22, .052), (.28, .057), (.33, .069), (.37, .080)), mid=((.08, .092), (.28, .096), (.37, .115))),
        head=dict(w=((.330, .034), (.345, .046), (.365, .0525), (.390, .0535), (.415, .0510), (.440, .0450), (.460, .0385), (.476, .0322), (.488, .0250), (.4955, .0165), (.499, .0085), (.5, .002)), top=((.330, .146), (.355, .158), (.385, .1635), (.415, .1620), (.440, .1570), (.460, .1505), (.478, .1420), (.490, .1345), (.4975, .1265), (.5, .1200)),
                  bot=((.330, .083), (.355, .077), (.385, .0745), (.415, .0765), (.440, .0805), (.460, .0850), (.477, .0905), (.489, .0980), (.4965, .1070), (.5, .1150)), mid=((.330, .114), (.40, .112), (.45, .113), (.485, .117), (.5, .1180)), n=2.2),
        mouth=((.40, .1020), (.412, .0975), (.430, .0960), (.450, .0980), (.470, .1005), (.488, .1045), (.5, .108)), corner=.404, eye=((.4500, .0306, .1360), .0130, (.26, .93, .22), .0122, .0088), nose=(.4965, .0050, .1255), ear=(.372, .0520, .114),
        fore=dict(pts=((.155, .080, .090), (.240, .180, .077), (.292, .245, .061), (.348, .290, .032)), r=(.034, .032, .0265, .0165), W=(.356, .295, .026), main=38, spread=(-46, -23, 0, 23, 48), lens=(.066, .083, .090, .083, .064), dr=(.0094, .0072, .0052), start=.100, claws=(.030, .040, .043, .038, .026), cr=.0040),
        hind=dict(pts=((-.190, .080, .087), (-.270, .195, .073), (-.318, .258, .056), (-.358, .284, .032)), r=(.040, .036, .0275, .0175), W=(-.366, .288, .026), main=150, spread=(-42, -20, 1, 22, 45), lens=(.070, .100, .113, .106, .078), dr=(.0102, .0078, .0054), start=.100, claws=(.019, .022, .022, .019, 0), cr=.0042),
        tail=(((-.37, 0, .084), (-.43, 0, .068), (-.475, 0, .050), (-.4975, 0, .040)), (.030, .0190, .0100, .0034))),
}

def turtle(cid):
    S = TURTLES[cid]; musk = cid == "musk-turtle"; shell = Carapace(**S["shell"]); sc = Scutes(shell, **S["scutes"]); parts = []
    algae = plate("materials/algae-film.png"); frog = plate("critters/frog-skin.png"); frog_soft = plate("critters/frog-skin.png", 7)
    grain = lambda P, N, size: lum(triplanar(frog, P, N, size)) / np.maximum(lum(triplanar(frog_soft, P, N, size)), 1e-3)

    # ---------------- carapace
    def cpaint(c):
        u, v, P, N = c["u"], c["v"], c["P"], c["N"]; d, kind, num, al, ac, q = sc(u, v, P); rnd = np.random.default_rng(5).random((3, 80)); R1, R2, R3 = rnd[:, np.clip(num, 0, 79)]; r = np.hypot(q[:, 0], q[:, 1]); under = smooth(1.05, 1.09, u) if musk else smooth(1.03, 1.06, u); top_ = 1 - under
        n1, n2, n3 = fbm(P, 7, 4, 1), fbm(P, 30, 4, 2), fbm(P, 130, 3, 3); groove = np.exp(-(d / (0.0017 if musk else 0.0019)) ** 2) * (1 - 0.7 * under); soft = np.exp(-(d / 0.006) ** 2); ann = np.sin(2 * np.pi * (d + 0.0012 * n2) / 0.0066) * np.exp(-d / (0.018 if musk else 0.026)) * smooth(0.001, 0.004, d) * smooth(-0.3, 0.4, n2 + 0.5 * n1)
        rad = np.arctan2(P[:, 1], P[:, 0] - shell.cx); acs = np.where(kind == 0, ac * np.sign(q[:, 1]), ac); fib = vnoise(np.stack([P[:, 0] * 260, P[:, 1] * 260, P[:, 2] * 60], -1), 1, 8) * 0.5 + 0.5 * vnoise(P, 420, 9)
        if musk:
            col = mix(hexc("#2e2617"), hexc("#4a3f26"), clamp(0.45 + 0.55 * n1 + 0.30 * n2 + 0.35 * (R1 - 0.5))); streak = smooth(0.15, 0.75, fbm(np.stack([al * 2.2 + num * 3.7, ac * 9 + num, 0 * al], -1), 1.6, 3, 4) + 0.2 * n3); col = mix(col, hexc("#211a10"), 0.60 * streak * (kind < 2)); col = mix(col, hexc("#6d5b36"), 0.35 * smooth(0.25, 0.75, n2) * smooth(0.006, 0.02, d))
            fleck = smooth(0.42, 0.70, fbm(P, 95, 3, 12)); col = mix(col, hexc("#1b150c"), 0.45 * fleck); mott = smooth(0.25, 0.70, fbm(P, 34, 4, 14)); col = mix(col, hexc("#7a6a40"), 0.22 * mott * (kind == 2)); film = triplanar(algae, P, N, 0.62); green = film * [0.62, 0.72, 0.55]; hold = smooth(0.02, 0.50, fbm(P + 3.7, 5.5, 4, 21) + 0.45 * smooth(0.18, 0.30, P[:, 2]) * smooth(0.20, -0.25, P[:, 0]) + 0.10 * soft - 0.16 + 0.9 * (smooth(0.36, 0.08, lum(film)) - 0.5)) * top_
            col = mix(col, mix(green, hexc("#3a3e20"), 0.72), 0.55 * hold); rough = 0.31 + 0.08 * n2 + 0.26 * hold; fuzz = hold * (lum(film) - 0.2); h = 0.0011 * fuzz
            pale = mix(hexc("#8a7647"), hexc("#5d4e2e"), clamp(0.5 + 0.8 * n2)); col = mix(col, pale, 0.80 * under)
        else:
            w1 = fbm(np.stack([acs * 2.1 + R1 * 9, al * 1.4, num * 1.7], -1), 1.7, 3, 11); w2 = fbm(np.stack([acs * 6 + R2 * 9, al * 6, num * 2.3], -1), 1.0, 3, 12); base = mix(hexc("#302f17"), hexc("#565028"), clamp(0.50 + 0.55 * n1 + 0.35 * n2 + 0.30 * (R1 - 0.5))); col = base
            def bar(x, c0, w, warp=0.10): e = np.abs(x + warp * w1 + 0.011 * w2 - c0); return smooth(w * 1.18, w * 0.78, e), smooth(w + 0.050, w + 0.012, e)
            y_ = np.zeros(len(u)); k_ = np.zeros(len(u)); C = kind == 1; M = kind == 2; T_ = kind == 0; worn = clamp(0.80 + 0.55 * fbm(P, 11, 3, 31))
            for c0, w, s_ in ((0.46, 0.066, 1.0), (0.13, 0.018, 0.55), (0.26, 0.016, 0.6), (0.68, 0.018, 0.65), (0.81, 0.022, 0.5), (0.92, 0.012, 0.35)): m, o = bar(al, c0 + 0.08 * (R3 - 0.5), w, 0.11); f = s_ * smooth(0.02, 0.16, ac + 0.10 * w2) * smooth(1.02, 0.90, ac) * (1 if s_ == 1 else smooth(-0.30, 0.10, w2 + R2 - 0.6)); y_ = np.where(C, np.maximum(y_, m * f), y_); k_ = np.where(C, np.maximum(k_, o * f), k_)
            for c0, w, s_ in ((0.10, 0.045, 0.55), (0.42, 0.055, 0.8), (0.66, 0.030, 0.5), (0.84, 0.030, 0.45)): m, o = bar(ac + 0.22 * np.sin(al * np.pi) * (c0 - 0.4), c0, w, 0.15); f = s_ * smooth(0.04, 0.2, al) * smooth(0.98, 0.84, al) * smooth(-0.35, 0.05, w2 + 0.35 * R2); y_ = np.where(T_, np.maximum(y_, m * f), y_); k_ = np.where(T_, np.maximum(k_, o * f), k_)
            for c0, w, s_ in ((0.50, 0.080, 0.95), (0.22, 0.022, 0.35), (0.80, 0.022, 0.35)): m, o = bar(al + 0.10 * (ac - 0.5) * (c0 - 0.5), c0, w * (1 + 0.5 * ac), 0.10); f = s_ * smooth(0.0, 0.14, ac); y_ = np.where(M, np.maximum(y_, m * f), y_); k_ = np.where(M, np.maximum(k_, o * f), k_)
            yel = mix(hexc("#9c8836"), hexc("#c9b04c"), clamp(0.5 + 0.6 * n2 + 0.3 * n3)); col = mix(col, hexc("#191c0f"), 0.70 * clamp(k_ - y_) * worn); dirt = smooth(0.10, 0.60, fbm(P, 16, 4, 33)); col = mix(col, yel, 0.86 * y_ * worn); col = mix(col, hexc("#26270f"), 0.30 * dirt); col = mix(col, hexc("#7b7136"), 0.22 * smooth(0.2, 0.7, n2) * (1 - y_))
            rough = 0.27 + 0.07 * n2 + 0.05 * dirt; h = 0.0; rimy = smooth(0.955, 0.985, r); col = mix(col, yel, 0.30 * rimy)
            blot = smooth(0.30, 0.20, np.hypot((al - 0.5) * 1.15, (clamp((u - 1.03) / 0.10) - 0.42) * 0.62) + 0.05 * n2); ub = mix(hexc("#c9a944"), hexc("#dcc268"), clamp(0.5 + 0.7 * n2)); ub = mix(ub, hexc("#22200f"), 0.88 * blot); col = mix(col, ub, under)
        dk = hexc("#120e08" if musk else "#14150a"); col = mix(col, dk, clamp(0.72 * groove + 0.20 * soft * top_)); col = col * (1 + 0.06 * ann + 0.10 * fib * top_ + 0.06 * n3)[:, None]; scr = smooth(0.80, 0.95, vnoise(np.stack([P[:, 0] * 30 + P[:, 1] * 22, P[:, 1] * 240 - P[:, 0] * 160, P[:, 2] * 90], -1), 1, 41)) * top_; col = mix(col, clamp(col * 1.9 + 0.01), 0.22 * scr)
        return dict(col=col, rough=clamp(rough + 0.05 * n3 + 0.10 * groove), disp=h + (0.0009 if musk else 0.0013) * smooth(0.0, 0.016, d) - (0.0013 if musk else 0.0015) * groove + (0.00009 if musk else 0.00016) * ann + 0.00022 * fib + 0.0007 * n2 * (0.5 if musk else 0.8), cav=1 - 0.45 * groove - 0.10 * soft)
    us = np.r_[0, 0.22, 0.355, 0.468, 0.57, 0.664, 0.75, 0.825, 0.89, 0.945, 0.980, 1.0, 1.03, 1.06, 1.12, 1.2] if musk else np.r_[0, 0.14, 0.27, 0.395, 0.515, 0.625, 0.725, 0.81, 0.88, 0.935, 0.976, 1.0, 1.03, 1.06, 1.12, 1.2]   # equal chord error along the profile
    parts.append(carapace_part(shell, us, None, cpaint, 1.0))

    # ---------------- plastron with bridge: one curved plate that rises to the rim between the legs
    pl = S["plate"]; hw = Tab(*pl["hw"]); xa, xb = pl["bridge"]; y0, y1 = pl["by"]; xs = np.array(sorted(pl["seams"], reverse=True)); xmin, xmax = pl["hw"][0][0], pl["hw"][-1][0]
    bridge = lambda x: smooth(xa - 0.070, xa + 0.050, x) ** 1.5 * smooth(xb + 0.070, xb - 0.050, x) ** 1.5
    def pz(x, y): e = np.abs(y); t = clamp((e - y0) / (y1 - y0)); return pl["z"] + (pl["rise"] - pl["z"]) * (t ** 1.7) + 0.010 * smooth(xmax - 0.09, xmax + 0.01, x) + 0.006 * smooth(xmin + 0.10, xmin, x)
    def psdf(P):
        x, y = P[..., 0], P[..., 1]; w = smax(hw(x), y1 * bridge(x), 0.060); f = np.abs(P[..., 2] - pz(x, y)) - pl["thick"]; o = (np.abs(y) - w) * 0.75
        if "notch" in pl: o = smax(o, (xmin + pl["notch"] * np.exp(-(y / 0.030) ** 2) - x) * 0.8, 0.012)
        o = np.maximum(o, np.maximum(x - xmax, xmin - x)); return smax(f, o, 0.010).astype(P.dtype)
    midx = np.linspace(xmin, xmax, 900); seam = [np.stack([midx, 0.0014 * np.sin(midx * 60)], -1)]
    for i, xk in enumerate(xs):
        yy = np.linspace(0, 0.30, 600); bend = (0.10, 0.22, 0.10, -0.06, -0.24)[i] * yy + 0.03 * np.sin(yy * 14 + i) * smooth(0, .1, yy); w_ = smax(hw(xk), y1 * bridge(xk), 0.060) + 0.01
        for sy in (1, -1): seam.append(np.stack([xk + bend, sy * yy], -1)[yy < w_])
    if not musk:
        for sy in (1, -1): seam.append(np.stack([np.linspace(xa, xb, 500), sy * (0.196 + 0.008 * np.sin(np.linspace(0, 9, 500)))], -1))
    stree = cKDTree(np.concatenate(seam))
    def ppaint(c):
        P, N = c["P"], c["N"]; x, y = P[:, 0], P[:, 1]; w = 0.0022 * fbm(P, 40, 3, 5); d = stree.query(np.stack([x + w, y + w], -1), workers=-1)[0]; n1, n2, n3 = fbm(P, 12, 4, 6), fbm(P, 45, 4, 7), fbm(P, 160, 3, 8); down = smooth(0.25, -0.25, N[:, 2]); e = np.abs(y); bend = np.interp(e, [0, .3], [0, 0]); k = (x[:, None] < xs[None] + 0.05 * e[:, None]).sum(1); ends = np.r_[xmax, xs, xmin]; cen = (ends[k] + ends[k + 1]) / 2; half_ = (ends[k] - ends[k + 1]) / 2
        gw = 0.0048 if musk else 0.0021; groove = np.exp(-(d / gw) ** 2); ann = np.sin(2 * np.pi * d / 0.0075 + n2) * np.exp(-d / 0.035)
        if musk:
            col = mix(hexc("#54452a"), hexc("#8b7649"), clamp(0.5 + 0.7 * n1 + 0.4 * n2)); col = mix(col, hexc("#2f2616"), 0.60 * smooth(0.05, 0.55, n2 + 0.5 * n1 + 0.45 * smooth(0.03, 0.0, d) - 0.2)); col = mix(col, hexc("#867c6c"), 0.80 * smooth(0.35, 0.8, groove)); h = -0.0014 * groove; rough = 0.42 + 0.08 * n2
        else:
            col = mix(hexc("#c79f3c"), hexc("#e0c266"), clamp(0.5 + 0.6 * n1 + 0.4 * n2)); cy = 0.066 + 0.004 * k; q = np.hypot((x - cen) / np.maximum(half_, .03) * 0.62, (e - cy) / 0.060) + 0.30 * fbm(P, 17, 3, 9) + 0.13 * fbm(P, 62, 3, 10); blot = smooth(0.545, 0.490, q) * (e < 0.17); ring = smooth(0.70, 0.56, q) * (1 - blot) * (e < 0.17); col = mix(col, hexc("#9a7428"), 0.45 * ring); col = mix(col, hexc("#231c10"), 0.90 * blot * clamp(0.85 + 0.5 * n2))
            br = smooth(0.150, 0.175, e); bars = smooth(0.15, 0.45, np.sin(x * 74 + 2.4 * fbm(P, 16, 2, 12)) + 0.3 * n2 - 0.15); col = mix(col, hexc("#2a2512"), 0.82 * br * bars); col = mix(col, hexc("#3a2c14"), 0.60 * groove); col = mix(col, hexc("#8d6a28"), 0.30 * smooth(0.2, 0.7, n2)); h = -0.0010 * groove; rough = 0.32 + 0.08 * n2
        return dict(col=col * (1 + 0.05 * ann + 0.05 * n3)[:, None], rough=clamp(rough), disp=h + 0.0002 * ann + 0.0004 * n2 + 0.0001 * n3, cav=1 - 0.35 * groove)
    parts.append(skin("plastron", psdf, (xmin - .012, -y1 - .02, .020), (xmax + .012, y1 + .02, .125), 0.0030, 690 if musk else 780, ppaint, lambda V: (along(V), 0, BODY, 1), lambda P, N: (N[:, 2] > 0.1).astype(int), relax=4, dens=lambda c, X: (0.70 if musk else 0.85) if np.percentile(X[:, 2], 5) < pl["z"] else 0.18, extr=0.012))

    # ---------------- limbs, head, neck, tail
    def limb(d, phase, webk): W = V3(*d["W"]); dig = fan(W, d["main"], d["spread"], d["lens"], (0.75, d["dr"][-1] + 0.0008)); f = flat(d["main"]); a = V3(*d["pts"][2]); b = W; m = (a + b) / 2; hand = pad(W + f * 0.016 + [0, 0, -0.007], f - [0, 0, 0.25], (0, 0, 1), (0.034, 0.030, 0.0100)); arm = pad(m + [0, 0, 0.002], b - a, (0.0, -0.45, 1), (0.058, 0.0330 if webk else 0.0345, 0.0175)); return Limb(list(d["pts"]) + [tuple(W)], list(d["r"]) + [0.012], dig, d["dr"], (arm, hand), 0.014, 0.006, d["start"], phase)
    F, H = limb(S["fore"], 0.65, 0), limb(S["hind"], 0.15, 1); limbs = [F, H]; tp, tr = S["tail"]; tp = [V3(*p) for p in tp]; tc = Spline(tp, 200, tight=True)
    nk = S["neck"]; neck = Loft(0.06, 0.385, nk["w"], nk["top"], nk["bot"], nk["mid"], 2.1); hd = S["head"]; skull = Loft(0.31, 0.5, hd["w"], hd["top"], hd["bot"], hd["mid"], hd["n"]); (ec, er, gaze, el, eh) = S["eye"]; ec = V3(*ec); zm = Tab(*S["mouth"]); tcen, trad = S["torso"]; zh = Tab((.10, .095), (.28, .098), (.36, .113), (.42, .114), (.47, .117), (.5, .1195))
    folds = lambda x, z, y: np.sin(x * 235 + 2.4 * np.sin(np.arctan2(y, z - 0.10) * 1.5 + x * 30)) * smooth(0.215, 0.25, x) * smooth(0.345, 0.300, x)
    def core(P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]; d = smin(ellipsoid(P, tcen, trad), neck(P) - (0.0020 * folds(x, z, y)).astype(P.dtype), 0.03); h = skull(P); f4 = np.float32
        lip = z - zm(x).astype(f4); on = smooth(S["corner"], S["corner"] + 0.014, x).astype(f4); h = h - (0.0017 * np.exp(-((lip - 0.0052) / 0.0040) ** 2) + 0.0008 * np.exp(-((lip + 0.0058) / 0.0040) ** 2)) * on; d = smin(d, h, 0.020)
        d = orbit(d, P, ec, er, gaze, el, eh); d = d + 0.0034 * np.exp(-(lip / 0.0019) ** 2) * on * smooth(-0.004, 0.004, y + 0.01).astype(f4); d = smin(d, chain(P, tp, tr, 0.01), 0.022); return d
    full = lambda P: smin(core(P), np.minimum(F.sdf(P), H.sdf(P)), 0.016)
    def split(P): d, g, li, di, an = locate(limbs, P); on = d < core(np.asarray(P, np.float32)) - 0.002; return on, g, li, di, an, d
    def anim(V):
        on, g, li, *_ = split(V); s_ = clamp((-0.40 - V[:, 0]) / 0.10); tail = (np.abs(V[:, 1]) < 0.045) & (V[:, 0] < -0.40) & ~on; ph = np.array([F.phase, H.phase])[li]
        part = np.where(on & (g > 0.02), LEG, np.where(tail & (s_ > 0.02), TAIL, BODY)); return along(V), np.where(part == LEG, g, np.where(part == TAIL, s_, 0)), part, np.where(part == LEG, ph, 1.0)
    def group(P, N): on, g, li, *_ = split(P); return np.where(on & (g > 0.02), 4 + li * 2 + (N[:, 2] > 0.0), np.where(P[:, 0] > 0.215, 1, np.where((P[:, 0] < -0.375) & (np.abs(P[:, 1]) < 0.05), 2, 0)))

    def lines(phi, r, x, keys, w, jit): c = Tab(*keys); on = smooth(keys[0][0] + 0.002, keys[0][0] - 0.006, x) * (smooth(keys[-1][0] - 0.004, keys[-1][0] + 0.004, x) if keys[-1][0] > 0.25 else 1); e = np.abs(phi - c(x)) * np.pi / 180 * r + jit; return smooth(w * 1.25, w * 0.70, e) * on, smooth(w + 0.0036, w + 0.0010, e) * on
    def spaint(c):
        P, N = c["P"], c["N"]; x, y, z = P.T; on, g, li, di, an, dl = split(P); L = on * smooth(0.0, 0.06, g); foot = L * smooth(0.55, 0.70, g); ny = np.maximum(y, 0); r = np.hypot(ny, z - zh(x)); phi = np.degrees(np.arctan2(ny, z - zh(x))); hx = smooth(0.330, 0.355, x) * (1 - L); nx = smooth(0.20, 0.24, x) * (1 - L) * (1 - hx); tl = smooth(-0.40, -0.43, x) * (1 - L)
        n1, n2, n3 = fbm(P, 12, 4, 1), fbm(P, 48, 4, 2), fbm(P, 170, 3, 3); jit = 0.0009 * fbm(P, 90, 3, 7); edge = smooth(0.0, 0.012, ny + 1e-4); up = smooth(-0.35, 0.35, N[:, 2])
        s1, b1, r1 = scales(P, 0.0062, 3, 0.34); s2, b2, r2 = scales(P, 0.0125, 4, 0.22, (1, 1, 1.25)); big = L * smooth(0.18, 0.40, g) * smooth(0.80, 0.55, g) * smooth(0.25, 0.65, fbm(P, 18, 2, 9) + 0.55 * (np.abs(an) < 75) + 0.1); s3 = lerp(s1, s2, big); b3 = lerp(b1, b2, big); rr = lerp(r1, r2, big)
        ph_ = np.arctan2(ny, z - 0.10); wr = np.abs(vnoise(np.stack([x * 78 + 1.5 * n1, ph_ * 1.6, 0 * x], -1), 1, 15)); wr2 = np.abs(vnoise(np.stack([x * 150 + 2 * n2, ph_ * 3.0, 0 * x + 4], -1), 1, 16)); wrinkle = (0.65 * smooth(0.0, 0.28, wr) + 0.35 * smooth(0.0, 0.3, wr2)); joint = L * (bump(g, 0.30, 0.10) + 0.6 * bump(g, 0.62, 0.05)); jw = smooth(0.0, 0.30, np.abs(vnoise(np.stack([g * 46 + n2, an / 60, li * 7.0], -1), 1, 17)))
        lip = z - zm(x); mouthy = smooth(S["corner"] - 0.001, S["corner"] + 0.007, x) * (1 - L); mline = np.exp(-(lip / 0.0011) ** 2) * mouthy; beak = mouthy * smooth(0.0125, 0.0075, np.abs(lip - 0.0005)) * smooth(0.415, 0.440, x); de = np.linalg.norm(np.stack([x, ny, z], -1) - ec, axis=1); lidm = smooth(er * 1.55, er * 1.12, de) * hx; crease = np.exp(-((de - er * 1.42) / 0.0011) ** 2) * hx
        nose = smooth(0.0030, 0.0016, np.linalg.norm((P - V3(*S["nose"])) * [1, 1.0, 1.15], axis=1)); ear = np.linalg.norm((np.stack([x, ny, z], -1) - V3(*S["ear"])) * [1, 0.6, 1], axis=1); earr = np.exp(-((ear - 0.0125) / 0.0016) ** 2) * (1 - L); topskin = hx * smooth(60, 35, phi) * smooth(.47, .44, x)
        if musk:
            col = mix(hexc("#2f2a20"), hexc("#4c4332"), clamp(0.5 + 0.6 * n1 + 0.35 * n2)); belly = mix(hexc("#7d7059"), hexc("#5b5140"), clamp(0.5 + 0.7 * n2)); under = smooth(0.15, -0.55, N[:, 2]) * (1 - 0.55 * L); col = mix(col, belly, 0.75 * under * (1 - hx)); col = mix(col, hexc("#6b5f49"), 0.55 * smooth(118, 160, phi + 14 * n2) * (hx + nx)); col = mix(col, hexc("#191510"), 0.62 * smooth(0.18, 0.55, fbm(P, 62, 3, 22)) * (0.35 + 0.65 * hx + 0.3 * L)); col = mix(col, hexc("#807255"), 0.30 * smooth(0.35, 0.7, fbm(P, 85, 3, 23)) * (hx + 0.5 * nx + 0.6 * L))
            y_ = np.zeros(len(x)); k_ = np.zeros(len(x))
            for keys, w, s_ in ((((.4960, 40), (.480, 44), (.462, 42), (.445, 38), (.425, 46), (.395, 56), (.350, 60), (.300, 58), (.235, 55)), .0026, 1.0), (((.4930, 98), (.480, 92), (.462, 96), (.440, 97), (.415, 94), (.380, 92), (.340, 93), (.300, 92), (.240, 90)), .0027, 1.0), (((.440, 132), (.400, 128), (.340, 126), (.260, 122)), .0013, 0.45)):
                m, o = lines(phi, r, x, keys, w * (1 + 0.35 * n2) * lerp(0.72, 1.0, smooth(.49, .46, x)) * lerp(0.8, 1.0, smooth(.24, .34, x)), jit); f = s_ * smooth(0.225, 0.310, x) * (1 - L) * clamp(1.05 - 0.9 * smooth(0.25, 0.60, fbm(P, 70, 3, 25)) * smooth(.45, .37, x)) * (1 - 0.55 * smooth(0.30, 0.55, fbm(P, 150, 2, 27))); y_ = np.maximum(y_, m * f); k_ = np.maximum(k_, o * f)
            col = mix(col, hexc("#14110c"), 0.62 * clamp(k_ - y_)); col = mix(col, mix(hexc("#a39258"), hexc("#d2c18a"), clamp(0.5 + 0.7 * n2 + 0.4 * n3)), 0.84 * y_); horn = mix(hexc("#7d6d49"), hexc("#574930"), smooth(0.0, 0.8, vnoise(np.stack([x * 330, ny * 330, z * 60], -1), 1, 31) + 0.4 * n2)); col = mix(col, horn, 0.72 * beak * (1 - 0.8 * y_)); lidc = hexc("#5a4f38"); rough = 0.36 + 0.06 * L
        else:
            col = mix(hexc("#2a2e18"), hexc("#50562b"), clamp(0.5 + 0.55 * n1 + 0.35 * n2)); under = smooth(0.1, -0.6, N[:, 2]); col = mix(col, hexc("#6d7040"), 0.45 * under * (1 - hx)); y_ = np.zeros(len(x)); k_ = np.zeros(len(x)); T_ = (1 - L) * smooth(0.18, 0.23, x)
            for keys, w in ((((.4640, 9), (.42, 11), (.36, 12), (.24, 13)), .0011), (((.4400, 27), (.42, 29), (.36, 30), (.24, 32)), .0012), (((.4965, 44), (.482, 44), (.464, 42)), .0011), (((.4340, 41), (.40, 43), (.36, 42), (.24, 46)), .0010), (((.4300, 72), (.40, 73), (.36, 71), (.24, 68)), .0014), (((.4760, 101), (.455, 104), (.43, 99), (.40, 92), (.36, 89), (.24, 86)), .0030),
                            (((.4900, 121), (.46, 119), (.43, 117), (.40, 112), (.36, 107), (.24, 104)), .0013), (((.4880, 143), (.45, 136), (.41, 130), (.36, 126), (.24, 122)), .0030), (((.4600, 157), (.42, 150), (.36, 144), (.24, 140)), .0013), (((.4840, 179), (.45, 177), (.42, 168), (.36, 162), (.24, 159)), .0032)):
                m, o = lines(phi, r, x, keys, w * (1 + 0.22 * n2), jit); y_ = np.maximum(y_, m * T_); k_ = np.maximum(k_, o * T_)
            rk = Tab((.4335, 60), (.415, 58), (.38, 56), (.34, 55), (.24, 57)); rw = Tab((.236, .0016), (.300, .0022), (.330, .0045), (.352, .0078), (.385, .0092), (.410, .0083), (.426, .0060), (.4330, .0030)); re_ = np.abs(phi - rk(x)) * np.pi / 180 * r + 1.3 * jit; rmask = smooth(rw(x) * 1.10, rw(x) * 0.88, re_) * T_ * smooth(.4350, .4315, x); rout = smooth(rw(x) + .0042, rw(x) + .0014, re_) * T_ * smooth(.439, .434, x); y_ = y_ * (1 - rout); k_ = np.maximum(k_ * (1 - 0.6 * rmask), rout * (1 - rmask))
            gw = np.array([(l_.cv[0].length - l_.start) / (l_.cv[0].length + np.mean([c_.length for c_ in l_.cv[1:]]) - l_.start) for l_ in limbs])[li]
            for m0, w in ((-62, .0018), (-22, .0032), (14, .0016), (50, .0030), (92, .0020)) : lr = np.interp(g, [0, .3, .6, .8, 1], [.034, .030, .018, .010, .006]); e = np.abs(np.mod(an - m0 - 26 * (li == 1) + 12 * n1 + 180, 360) - 180) * np.pi / 180 * lr + jit; f = L * (di == 0) * smooth(gw + 0.02, gw - 0.07, g) * (g > 0.04); y_ = np.maximum(y_, smooth(w * 1.25, w * 0.7, e) * f); k_ = np.maximum(k_, smooth(w + .004, w + .001, e) * f)
            e = np.abs(an) * np.pi / 180 * .0070 + jit; f = L * (di > 0) * smooth(1.0, 0.93, g) * smooth(gw + 0.010, gw + 0.085, g); y_ = np.maximum(y_, smooth(.0024, .0012, e) * f); k_ = np.maximum(k_, smooth(.0056, .0032, e) * f); te = np.abs(np.mod(np.degrees(np.arctan2(ny, z - np.interp(x, tc.p[::-1, 0], tc.p[::-1, 2]))), 60) - 30) * np.pi / 180 * .016; y_ = np.maximum(y_, smooth(.0024, .0012, te) * tl)
            col = mix(col, hexc("#141b0d"), 0.66 * clamp(k_ - y_)); yel = mix(hexc("#b9ae3e"), hexc("#dcd070"), clamp(0.5 + 0.6 * n2 + 0.3 * n3)); col = mix(col, yel, 0.90 * y_); red = mix(hexc("#7e150d"), hexc("#c8361a"), clamp(0.55 + 0.7 * n2 + 0.45 * n3)) * (0.86 + 0.14 * s1)[:, None]; core_ = smooth(.45, .30, re_ / np.maximum(rw(x), 1e-4)); is_red = smooth(.300, .335, x); col = mix(col, mix(yel, mix(red, hexc("#e2562a"), 0.35 * core_), is_red), 0.95 * rmask)
            horn = mix(hexc("#8d9048"), hexc("#4d5a2a"), smooth(0.0, 0.5, vnoise(np.stack([x * 300, ny * 300, z * 70], -1), 1, 31) + 0.4 * n2)); col = mix(col, horn, 0.55 * beak * (1 - y_)); lidc = hexc("#7d8440"); rough = 0.33 + 0.06 * L
        torso = (1 - L) * smooth(0.24, 0.20, x) * (1 - tl); col = col * (1 - 0.45 * torso)[:, None]; sc_ = clamp(L + tl + 0.55 * nx + 0.18 * hx + 0.8 * torso); furrow = (1 - s3) * sc_; col = col * (1 - 0.42 * furrow)[:, None] * (1 + 0.16 * (rr - 0.5) * sc_ + 0.05 * n3)[:, None]; col = col * (1 - 0.40 * (1 - wrinkle) * nx - 0.30 * (1 - jw) * joint)[:, None]; col = mix(col, lidc, 0.45 * lidm); col = mix(col, hexc("#0d0a07"), clamp(0.88 * mline + 0.95 * nose + 0.40 * crease)); col = col * (1 - 0.22 * earr)[:, None]
        gr = grain(P, N, 0.20); disp = edge * (0.0006 * (b3 - 0.6) * sc_ + 0.0007 * (s3 - 1) * sc_) + 0.0016 * (wrinkle - 1) * nx + 0.0014 * (jw - 1) * joint - 0.0012 * mline - 0.0024 * nose - 0.0008 * crease - 0.0007 * earr + 0.0004 * n2 * edge + 0.00012 * clamp(gr - 1, -1, 1) * edge * (1 - beak) + 0.0004 * topskin * (vnoise(P, 95, 30)) * edge
        return dict(col=col, rough=clamp(rough + 0.22 * torso + 0.10 * furrow + 0.05 * n2 - 0.08 * beak), disp=disp, cav=clamp(1 - 0.35 * furrow - 0.35 * (1 - wrinkle) * nx - 0.5 * mline - 0.6 * nose))
    coarse = lambda V: (lambda on, g, *_: np.where(on, 0.35 + 0.1 * (g < 0.35), np.where(V[:, 0] > 0.36, 0.0, np.where(V[:, 0] > 0.22, 0.45, np.where(V[:, 0] < -0.40, 0.4, 1.0)))))(*split(V))
    sk = skin("skin", full, (-.515, 0, -.006), (.512, .40, .19), 0.0024, 1860, spaint, anim, group, relax=2, levels=1, half=True, coarse=coarse, dens=lambda c, X: 1.75 if c[0] > 0.25 and X[:, 0].max() > 0.42 and np.abs(c[1]) < 0.09 else 0.30 if c[0] < 0.2 and c[0] > -0.3 and np.ptp(X[:, 0]) > 0.35 else 1.1); parts.append(sk)

    # ---------------- eyes
    def ep(c, a, b):
        rr = np.hypot(a, b); n = vnoise(c["P"], 520, 2); t = np.arctan2(b, a); fibre = vnoise(np.stack([np.cos(t) * 9, np.sin(t) * 9, rr * 4], -1), 1, 5)
        if musk: iris = mix(hexc("#4d3c1b"), hexc("#94793a"), clamp(0.45 + 0.6 * fibre + 0.4 * n)); bar_ = smooth(0.26, 0.12, np.abs(b) + 0.10 * n) * smooth(0.30, 0.42, rr); iris = mix(iris, hexc("#2a2010"), clamp(0.85 * bar_ + 0.6 * smooth(0.2, 0.6, n))); pr, ir = 0.30, 0.66
        else: iris = mix(hexc("#646a2a"), hexc("#a8a548"), clamp(0.5 + 0.6 * fibre + 0.3 * n)); bar_ = smooth(0.25, 0.16, np.abs(b) + 0.05 * n) * smooth(0.24, 0.32, rr); iris = mix(iris, hexc("#11140a"), 0.94 * bar_); pr, ir = 0.29, 0.68
        col = mix(iris, hexc("#2b2a14"), 0.6 * smooth(ir - 0.12, ir, rr)); col = mix(col, hexc("#3a3a22"), smooth(ir, ir + 0.05, rr)); return dict(col=mix(col, hexc("#030302"), smooth(pr + 0.03, pr - 0.03, rr)), rough=0.05)
    parts.append(eyeball(ec, er, gaze, ep))

    # ---------------- claws, webs, barbels
    for L, d, nm in ((F, S["fore"], "f"), (H, S["hind"], "h")):
        for i, (q, l) in enumerate(zip(L.digits, d["claws"])):
            if l: parts.append(claw(f"{nm}{i}", q[-1], q[-1] - q[-2], l, d["cr"], L.phase, "#6a5b3c" if musk else "#5c5838", "#1d170e", tone=0.6))
        for i in range(4): parts.append(web(f"{nm}web{i}", L.digits[i], L.digits[i + 1], limbs, 0 if nm == "f" else 1, ("#3a3325", "#1a160f") if musk else ("#3d4224", "#191d0c"), reach=1.0, sag=0.10 if nm == "h" else 0.15))
    if musk:
        for i, (b, l) in enumerate((((.460, .0090, .0885), .0068), ((.418, .0155, .0755), .0062))):
            b = V3(*b); t = np.linspace(-0.02, 0.02, 200); f_ = core((b + np.stack([0 * t, 0 * t, t], -1)).astype(np.float32)); b = b + [0, 0, t[np.argmax(f_ < 0)] + 0.002]; rc = Curve1((0, .0030), (.5, .0024), (.85, .0016), (1, .0008))
            t = tube(f"barbel{i}", Sweep(Spline([b, b + V3(-.0005, .0015, -l * 0.55), b + V3(-.005, .003, -l * 0.92)]), rc), [0, .35, .7, 1], 6, lambda c: dict(col=mix(hexc("#4a4030"), hexc("#84745a"), c["u"]), rough=0.35), lambda u, v, P: (along(P), 0 * u, 0 * u + BODY, 0 * u + 1), uvscale=1.4); mirrored(t); parts.append(t)
    return parts


# ================================================================ Chinese fire-belly newt
def newt():
    img = plate("critters/frog-skin.png"); soft_ = plate("critters/frog-skin.png", 7); parts = []
    trunk = Loft(-.5, .5,
        ((-.5, .002), (-.496, .0035), (-.47, .0050), (-.40, .0075), (-.30, .0110), (-.18, .0165), (-.09, .0225), (-.035, .0280), (0, .0310), (.05, .0385), (.14, .0445), (.23, .0435), (.31, .0370), (.355, .0325), (.375, .0325), (.395, .0365), (.418, .0415), (.440, .0405), (.460, .0365), (.476, .0312), (.488, .0245), (.4955, .0165), (.499, .0082), (.5, .002)),
        ((-.5, .0575), (-.496, .0620), (-.47, .0725), (-.40, .0845), (-.30, .0920), (-.18, .0930), (-.09, .0905), (0, .0900), (.08, .0940), (.18, .0950), (.28, .0900), (.35, .0828), (.40, .0825), (.43, .0810), (.455, .0770), (.476, .0725), (.490, .0668), (.4975, .0595), (.5, .053)),
        ((-.5, .0555), (-.496, .0510), (-.47, .0410), (-.40, .0275), (-.30, .0200), (-.18, .0190), (-.09, .0205), (0, .0180), (.08, .0125), (.18, .0105), (.28, .0165), (.35, .0270), (.40, .0280), (.43, .0290), (.455, .0305), (.476, .0325), (.490, .0365), (.4975, .0430), (.5, .050)),
        ((-.5, .0565), (-.40, .056), (-.18, .056), (0, .050), (.14, .046), (.28, .047), (.36, .051), (.44, .0500), (.5, .052)), ((-.5, 1.10), (-.14, 1.18), (-.03, 1.80), (.08, 2.15), (.5, 2.15)))
    W, A_ = V3(.362, .128, .0125), V3(-.028, .132, .0125)
    fing = [[W, W + flat(a) * l * 0.5 + [0, 0, -.0035], V3(*(W + flat(a) * l)[:2], .0032)] for a, l in ((-26, .034), (6, .046), (36, .047), (70, .033))]
    toes = [[A_, A_ + flat(a) * l * 0.5 + [0, 0, -.0035], V3(*(A_ + flat(a) * l)[:2], .0032)] for a, l in ((20, .031), (52, .045), (82, .052), (112, .049), (146, .032))]
    F = Limb(((.338, .020, .046), (.322, .060, .056), (.318, .092, .050), (.348, .118, .021), W), (.0135, .0118, .0096, .0072, .0066), fing, (.0050, .0036, .0021), k=0.006, web=0.0025, start=.030, phase=0.65); H = Limb(((-.010, .018, .044), (.008, .060, .056), (.012, .096, .050), (-.016, .122, .021), A_), (.0165, .0135, .0104, .0076, .0070), toes, (.0054, .0038, .0022), k=0.006, web=0.0025, start=.030, phase=0.15)
    limbs = [F, H]; ec = V3(.4440, .0300, .0650); er = .0104; gaze = (.30, .82, .48); zm = Tab((.40, .0475), (.42, .0440), (.45, .0425), (.48, .0435), (.5, .046))
    def core(P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]; f4 = np.float32; d = trunk(P); d = smin(d, chain(P, [(.418, .030, .058), (.385, .033, .060), (.352, .030, .060)], [.0100, .0115, .0070], 0.004), 0.014)       # parotoid swelling behind the eye
        d = d - (0.0016 * np.exp(-(y / 0.006) ** 2) * smooth(.36, .30, x) * smooth(-.05, .0, x) * (z > .06)).astype(f4); d = orbit(d, P, ec, er, gaze, .0092, .0078, 0.003, 1.20); lip = z - zm(x).astype(f4); on = smooth(.412, .428, x).astype(f4); return d - 0.0007 * np.exp(-((lip - .0036) / .0028) ** 2) * on + 0.0026 * np.exp(-(lip / .0015) ** 2) * on
    full = lambda P: smin(core(P), np.minimum(F.sdf(P), H.sdf(P)), 0.013)
    mir = lambda P: np.stack([P[:, 0], np.abs(P[:, 1]), P[:, 2]], -1)
    def split(P): Q = mir(P); d, g, li, di, an = locate(limbs, Q); return d < core(np.asarray(Q, np.float32)) - 0.0015, g, li, di, an, d
    def anim(V):
        on, g, li, *_ = split(V); t = clamp((-0.04 - V[:, 0]) / 0.46) ** 1.15; ph = np.array([F.phase, H.phase])[li]; ph = np.where(V[:, 1] < 0, (ph + 0.5) % 1, ph); part = np.where(on & (g > 0.02), LEG, np.where(~on & (t > 0.02), TAIL, BODY)); return along(V), np.where(part == LEG, g, np.where(part == TAIL, t, 0)), part, np.where(part == LEG, ph, 1.0)
    def group(P, N): on, g, li, *_ = split(P); up = N[:, 2] > np.where(on, 0.0, -0.30); tail = P[:, 0] < -0.10; return np.where(on & (g > 0.03), 10 + li * 4 + (P[:, 1] > 0) * 2 + up, np.where(tail, 4 + (N[:, 1] > 0), up))
    orange = lambda P, n: mix(mix(hexc("#b8260a"), hexc("#e2501a"), clamp(0.5 + 0.55 * n)), hexc("#f0772a"), 0.30 * smooth(0.1, 0.6, fbm(P, 20, 3, 44)))
    def nskin(P, N, x, L, g, di):
        """Colour, belly mask and noise fields shared by the skin and the tail fins."""
        n1, n2, n3 = fbm(P, 10, 4, 1), fbm(P, 46, 4, 2), fbm(P, 190, 3, 3); zc = np.interp(x, [-.5, -.40, -.18, 0, .14, .28, .36, .44, .5], [.0435, .0365, .0355, .0345, .0320, .0330, .0360, .0385, .0400]); wavy = 0.0055 * fbm(P, 26, 3, 5) + 0.0050 * fbm(P, 60, 3, 6)
        low = smooth(0.0022, -0.0022, P[:, 2] - zc + wavy) * (1 - L); black = mix(hexc("#1b130e"), hexc("#3a2b20"), clamp(0.45 + 0.5 * n1 + 0.35 * n2)); black = mix(black, hexc("#463528"), 0.30 * smooth(0.25, 0.7, n2)); fire = orange(P, n1 + 0.5 * n2)
        Q = P * [1, 1, 0.55]; bl = fbm(Q + 5, 24, 3, 8) + 0.30 * fbm(Q, 70, 2, 9) + 0.05 * smooth(.012, .035, np.abs(P[:, 1])); blot = smooth(0.120, 0.165, bl); return n1, n2, n3, low, black, fire, blot
    def paint(c):
        P, N = c["P"], c["N"]; x = P[:, 0]; on, g, li, di, an, dl = split(P); L = on * smooth(0.0, 0.05, g); n1, n2, n3, low, black, fire, blot = nskin(P, N, x, L, g, di); d1, d2, r1 = spots(P, 0.0058, 3); sz = 0.0016 + 0.0016 * r1; wart = np.sqrt(clamp(1 - (d1 / sz) ** 2)); f1, _, rf = spots(P, 0.0030, 7); fine = np.sqrt(clamp(1 - (f1 / 0.0014) ** 2)); belly = low * smooth(0.55, -0.1, N[:, 2]); up = 1 - belly; g_ = lum(triplanar(img, P, N, 0.16)) / np.maximum(lum(triplanar(soft_, P, N, 0.16)), 1e-3)
        col = mix(black, mix(fire, hexc("#120c0a"), 0.96 * blot * (1 - 0.35 * smooth(-.1, -.4, x))), low); fleck = smooth(0.0022, 0.0010, d1) * (r1 > 0.93) * smooth(0.022, 0.010, np.abs(P[:, 2] - .038)) * smooth(.36, .33, x) * (1 - L); col = mix(col, fire, 0.55 * fleck)
        lu = L * smooth(0.15, -0.55, N[:, 2]); lb = smooth(0.02, 0.10, fbm(P + 2, 44, 3, 12) + 0.04); col = mix(col, mix(fire, hexc("#1a110d"), 1 - lb), 0.85 * lu * smooth(1.0, 0.75, g)); pads_ = L * (di > 0) * smooth(0.80, 1.0, g); col = mix(col, hexc("#6b4a34"), 0.45 * pads_); arm = smooth(0.011, 0.005, np.linalg.norm(mir(P) - V3(.333, .036, .036), axis=1) + 0.003 * n2); col = mix(col, fire, 0.8 * arm)
        lip = P[:, 2] - zm(x); ml = np.exp(-(lip / .0009) ** 2) * smooth(.412, .422, x) * (1 - L); de = np.linalg.norm(mir(P) - ec, axis=1); crease = np.exp(-((de - er * 1.38) / .0009) ** 2) * (x > .40); nos = smooth(0.0022, 0.0012, np.linalg.norm(mir(P) - V3(.4920, .0125, .0600), axis=1)); cost = bump((x * 44) % 1, 0.5, 0.14) * smooth(.02, .05, x) * smooth(.30, .27, x) * smooth(.85, .45, np.abs(N[:, 2])) * (1 - L); gular = bump(x + 0.10 * np.abs(P[:, 1]), .372, .0018) * smooth(-0.1, -0.5, N[:, 2])
        col = col * (1 + 0.30 * wart * up - 0.10 * (1 - fine) + 0.06 * n3 - 0.10 * cost)[:, None]; col = mix(col, clamp(col * 1.8 + 0.012), 0.35 * wart * up * (r1 > 0.45)); col = col * (0.80 + 0.20 * clamp(g_, 0.3, 1.8))[:, None]; col = mix(col, hexc("#050403"), clamp(0.85 * ml + 0.95 * nos + 0.4 * crease + 0.35 * gular))
        return dict(col=col, rough=clamp(0.47 - 0.04 * wart + 0.05 * n2 - 0.06 * belly + 0.05 * L), disp=0.00036 * wart * (0.25 + 0.75 * up) + 0.00016 * fine + 0.0003 * clamp(g_ - 1, -1, 1) - 0.0007 * cost - 0.0010 * ml - 0.0018 * nos - 0.0006 * crease - 0.0012 * gular + 0.0002 * n2, cav=clamp(1 - 0.25 * (1 - wart) * up * 0.6 - 0.4 * ml - 0.15 * cost))
    coarse = lambda V: np.where(V[:, 0] > .40, 0.0, np.where(V[:, 0] < -.05, 0.40, 0.60)); parts.append(skin("skin", full, (-.506, -.200, -.004), (.506, .200, .112), 0.0018, 5800, paint, anim, group, relax=2, levels=1, coarse=lambda V: (lambda on, g, *_: np.where(on, np.where(g > 0.72, 0.0, 0.25), coarse(V)))(*split(V)), dens=lambda c, X: 1.0, extr=0.012))
    def ep(c, a, b): rr = np.hypot(a, b * 1.12); n = vnoise(c["P"], 800, 2); iris = mix(hexc("#2a1a0c"), hexc("#8a5f22"), smooth(0.1, 0.7, n + 0.2)); iris = mix(iris, hexc("#c08a34"), 0.75 * bump(rr, 0.50, 0.045)); col = mix(iris, hexc("#0c0806"), smooth(0.70, 0.82, rr)); return dict(col=mix(col, hexc("#020202"), smooth(0.49, 0.44, rr)), rough=0.05)
    parts.append(eyeball(ec, er, gaze, ep, 4.0))
    # low skin fins that turn the tail into a blade
    for nm, s_, x0, hh, zb in (("tail-fin-top", 1, .02, ((.02, 0), (-.06, .0012), (-.16, .0026), (-.28, .0034), (-.38, .0034), (-.45, .0026), (-.485, .0010), (-.5, 0)), trunk.top), ("tail-fin-low", -1, -.05, ((-.05, 0), (-.10, .0012), (-.20, .0026), (-.30, .0032), (-.40, .0032), (-.46, .0024), (-.485, .0010), (-.5, 0)), trunk.bot)):
        hc = Tab(*hh)
        def fn(u, v, s_=s_, x0=x0, hc=hc, zb=zb): x = lerp(x0, -.4940, u); deep = np.minimum(0.0070 * smooth(.01, -.06, x), 0.30 * (trunk.top(x) - trunk.bot(x))); return np.stack([x, 0 * x, zb(x) - s_ * deep * (1 - v) - s_ * .0008 + s_ * hc(x) * v], -1)
        def fp(c, s_=s_):
            P, v = c["P"], c["v"]; x = P[:, 0]; n1, n2, n3, low, black, fire, blot = nskin(P, c["N"], x, 0 * x, 0 * x, 0 * x); ray = 0.5 + 0.5 * vnoise(np.stack([x * 180 + s_ * P[:, 2] * 90, P[:, 2] * 30, 0 * x], -1), 1, 5); body = mix(fire, hexc("#1a100c"), 0.9 * blot * smooth(1.0, 0.4, v)) if s_ < 0 else mix(black, hexc("#4a3526"), 0.15 * v)
            return dict(col=body * (0.85 + 0.3 * ray)[:, None], alpha=clamp(1.0 - 0.22 * smooth(0.55, 1.0, v) + 0.05 * ray), rough=0.30, disp=0.0003 * ray)
        parts.append(surface(nm, fn, np.linspace(0, 1, 26), [0, 0.34, 0.68, 1], fp, lambda u, v, P: (along(P), clamp((-0.04 - P[..., 0]) / 0.46) ** 1.15, 0 * u + np.where(P[..., 0] < -0.045, TAIL, BODY), 0 * u + 1), mesh="fins"))
    return parts


BUILD = {"musk-turtle": lambda: turtle("musk-turtle"), "red-eared-slider": lambda: turtle("red-eared-slider"), "chinese-fire-belly-newt": newt}

VIEWS = {"side": ((.12, -1, .16), (0, 0, .13), 2.35, 62), "front": ((1, -.62, .30), (.06, 0, .12), 2.2, 62), "top": ((.02, -.20, 1), (0, 0, .05), 2.5, 62), "rear": ((-1, -.8, .45), (-.05, 0, .1), 2.1, 62), "face": ((.75, -1, .22), (.41, 0, .115), .72, 70), "nose": ((1, -.12, .15), (.38, 0, .115), .80, 70),
         "below": ((.25, -.55, -1), (0, 0, .05), 2.4, 62), "low": ((.55, -1, -.28), (.0, 0, .1), 2.2, 62), "hand": ((.6, -1, .75), (.36, -.27, .02), .75, 70), "shell": ((-.25, -.9, .9), (-.08, 0, .2), 1.2, 62), "foot": ((-.5, -1, .8), (-.38, -.25, .03), .85, 70), "tail": ((-.5, -1, .35), (-.30, 0, .06), 1.0, 62)}

def render(cid, views, res, samples, tag=""):
    import preview
    from mathutils import Vector
    preview.OUT = critlib.OUT; ims = []
    for sand in (True, False):
        vs = [v for v in views if (v in ("below", "low")) != sand]
        if not vs: continue
        sc, cam = preview.scene(sand)
        if not sand:
            l = bpy.data.lights.new("up", "AREA"); l.size, l.energy = 2.5, 60; o = bpy.data.objects.new("up", l); sc.collection.objects.link(o); preview.look(o, (.3, -.8, -2.6), (0, 0, 0))
        preview.load(cid); sc.render.resolution_x, sc.render.resolution_y = res; sc.cycles.samples = samples
        for v in vs: d, at, dist, f = VIEWS[v]; e = Vector(at) + Vector(d).normalized() * dist; cam.data.lens = f; preview.look(cam, e, at); sc.render.filepath = os.path.join(HOME, f"{cid}-{v}{tag}.png"); bpy.ops.render.render(write_still=True); ims.append((v, sc.render.filepath))
    ims = [Image.open(dict(ims)[v]).convert("RGB") for v in views]; w, h = ims[0].size; cols = 2 if len(ims) > 1 else 1; sheet = Image.new("RGB", (w * cols, h * -(-len(ims) // cols)))
    for i, im in enumerate(ims): sheet.paste(im, ((i % cols) * w, (i // cols) * h))
    sheet.save(os.path.join(HOME, f"{cid}-sheet{tag}.jpg"), quality=92)

def publish_all(ids, trial=False):
    """Copies the drafts to public, checks them there, renders the cutouts and writes only these rows of index.json. trial: same checks and cutouts, nothing leaves the scratch folder."""
    import publish
    critlib.OUT = publish.OUT = dest = DRAFT if trial else PUBLIC; publish.WORK = HOME; publish.VIEW.update({"musk-turtle": (20, 9), "red-eared-slider": (22, 13), "chinese-fire-belly-newt": (14, 10)}); rows = {}; os.makedirs(dest, exist_ok=True)
    for cid in ids:
        t = os.path.join(dest, cid + ".glb.part"); shutil.copyfile(os.path.join(DRAFT, cid + ".glb"), t); os.replace(t, t[:-5]); obs, geo, err = publish.load(cid); m, parts, C = publish.measure(cid, geo)
        if C.min() < -1e-3 or C.max() > 1.001: err.append("COLOR_0 range")
        if abs(m["bbox"]["min"][1]) > 0.03: err.append("ground contact")
        print(f"  {cid}: tris body {geo['body'][2]} fins {geo['fins'][2]}; {json.dumps(m)}; verts per part {parts}; G {C[:, 1].min():.2f}..{C[:, 1].max():.2f}; {'; '.join(err) or 'ok'}", flush=True)
        if err: raise SystemExit(f"{cid}: {err}")
        rows[cid] = {"id": cid, "aspect": publish.cutout(cid, obs, geo), **m}
    if trial: return
    p = os.path.join(PUBLIC, "index.json"); old = json.load(open(p, encoding="utf-8")); new = [rows.pop(e["id"], e) for e in old] + list(rows.values()); t = p + ".turtles"; open(t, "w", encoding="utf-8", newline="\n").write("[\n" + ",\n".join("  " + json.dumps(e) for e in new) + "\n]\n"); os.replace(t, p); print(f"  index.json: {len(old)} -> {len(new)} rows")


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; flags = {"--no-build", "--publish", "--trial"}; opt = {}; ids = []; i = 0
    while i < len(a):
        if a[i] in flags: opt[a[i][2:]] = True; i += 1
        elif a[i].startswith("--"): opt[a[i][2:]] = a[i + 1]; i += 2
        else: ids.append(a[i]); i += 1
    ids = ids or list(BUILD); os.makedirs(HOME, exist_ok=True)
    for cid in ids:
        if "no-build" not in opt: reset(); finish(cid, BUILD[cid](), body_double=False, ao_dist=0.14, ao_floor=0.28)
        if "render" in opt: render(cid, opt["render"].split(","), tuple(int(x) for x in opt.get("res", "1000x700").split("x")), int(opt.get("samples", 64)), opt.get("tag", ""))
    if "publish" in opt or "trial" in opt: publish_all(ids, "publish" not in opt)
