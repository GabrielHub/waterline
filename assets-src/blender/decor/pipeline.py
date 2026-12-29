"""High poly -> low poly -> UV atlas -> bake -> GLB for the decor set."""
import json, math, os, time
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Vector
import openvdb as vdb
from geo import Mesh, merge, F32
from mats import ROOT

OUT = os.path.join(ROOT, "public/assets/decor")
WORK = os.path.join(ROOT, "assets-src/renders/decor")
_t0 = time.time()


def log(*a):
    print(f"[{time.time() - _t0:6.1f}s]", *a, flush=True)


def gpu():
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "OPTIX"; p.get_devices()
    for d in p.devices:
        d.use = d.type == "OPTIX"
    s = bpy.context.scene; s.render.engine = "CYCLES"; s.cycles.device = "GPU"
    return s


class Part:
    """One physical piece: a dense numpy mesh plus the material that shades it.
    share: weight when the triangle budget is split. tris: fixed low-poly budget instead.
    lod: light mesh for LOD1 (planks bring one along), used when the asset asks for `lod1_parts`; lod_tris: collapse to this instead, 0 drops the part."""

    def __init__(s, mesh, mat, share=1.0, tris=None, low=None, seed=0, name="part", offset=None, solid=True):
        s.m, s.mat, s.share, s.tris, s.low, s.name, s.solid = mesh, mat, share, tris, low, name, solid
        rng = np.random.default_rng(seed + 7)
        n = len(mesh.V)
        if "pc" not in mesh.at:
            mesh.at["pc"] = mesh.V.copy()
        mesh.at["pc"] = (mesh.at["pc"] + (rng.uniform(-0.5, 0.5, 3) if offset is None else np.asarray(offset))).astype(F32)
        if "pn" not in mesh.at:
            mesh.at["pn"] = mesh.normals()
        for k in ("edge", "cav", "edge2", "cav2", "brk", "sel"):
            mesh.at.setdefault(k, np.zeros(n, F32))
        mesh.at.setdefault("rnd", np.full(n, rng.random(), F32))

        s.lod, s.lod_tris = getattr(mesh, "lod", None), None

    def xf(s, R=None, t=(0, 0, 0), scale=1.0):
        for q in (s.m, s.low, s.lod):
            if q is not None:
                q.xf(R, t, scale)
        return s

    def deform(s, fn):
        for q in (s.m, s.low, s.lod):
            if q is not None:
                q.deform(fn)
        return s


def to_object(m, name, attrs=True, smooth=True):
    me = bpy.data.meshes.new(name)
    nq, nt = len(m.Q), len(m.T)
    me.vertices.add(len(m.V)); me.vertices.foreach_set("co", m.V.astype(F32).ravel())
    loops = np.concatenate([m.Q.ravel(), m.T.ravel()]).astype(np.int32)
    me.loops.add(len(loops)); me.loops.foreach_set("vertex_index", loops)
    me.polygons.add(nq + nt)
    me.polygons.foreach_set("loop_start", np.concatenate([np.arange(nq) * 4, nq * 4 + np.arange(nt) * 3]).astype(np.int32))
    me.polygons.foreach_set("use_smooth", np.full(nq + nt, smooth))
    if attrs:
        for k, v in m.at.items():
            if v.ndim == 1:
                me.attributes.new(k, "FLOAT", "POINT").data.foreach_set("value", v.astype(F32))
            else:
                me.attributes.new(k, "FLOAT_VECTOR", "POINT").data.foreach_set("vector", v.astype(F32).ravel())
    me.update(calc_edges=True); me.validate()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


def from_object(o):
    me = o.data; me.calc_loop_triangles()
    V = np.empty(len(me.vertices) * 3, F32); me.vertices.foreach_get("co", V)
    T = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get("vertices", T)
    return Mesh(V.reshape(-1, 3), None, T.reshape(-1, 3))


def only(o):
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o


def decimate(m, tris):
    """Quadric collapse to a triangle budget."""
    o = to_object(m, "dec", attrs=False); only(o)
    n = len(m.Q) * 2 + len(m.T)
    if n > tris:
        d = o.modifiers.new("d", "DECIMATE"); d.ratio = tris / n; d.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier="d")
    r = from_object(o)
    me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
    return r


def cull_hidden(lows, solids):
    """Drop low-poly faces that lie completely inside another closed part."""
    trees = []
    for m in lows:
        trees.append((BVHTree.FromPolygons([tuple(v) for v in m.V.tolist()], m.T.tolist()), m.V.min(0), m.V.max(0)))
    d = [Vector((0.267, 0.534, 0.802)), Vector((-0.71, 0.12, 0.69)), Vector((0.3, -0.9, 0.31))]

    def inside(tree, p):
        votes = 0
        for v in d:
            c, q = 0, Vector(p)
            while c < 40:
                hit = tree.ray_cast(q, v)
                if hit[0] is None:
                    break
                c += 1; q = hit[0] + v * 1e-6
            votes += c & 1
        return votes >= 2
    dropped = 0
    for i, m in enumerate(lows):
        C = m.V[m.T].mean(1); N = m.normals()
        hidden_v = np.zeros(len(m.V), bool); hidden_f = np.zeros(len(m.T), bool)
        for j, (tr, lo, hi) in enumerate(trees):
            if i == j or not solids[j]:
                continue
            for k in np.nonzero(((m.V > lo) & (m.V < hi)).all(1) & ~hidden_v)[0]:
                hidden_v[k] = inside(tr, m.V[k] + N[k] * 2e-4)
            for k in np.nonzero(((C > lo) & (C < hi)).all(1) & ~hidden_f)[0]:
                hidden_f[k] = hidden_v[m.T[k]].all() and inside(tr, C[k])
        keep = ~(hidden_f & hidden_v[m.T].all(1)); dropped += int((~keep).sum())
        m.T = m.T[keep]
        used = np.zeros(len(m.V), bool); used[m.T] = True
        idx = np.cumsum(used) - 1; m.V, m.T = m.V[used], idx[m.T]
    return dropped


def settle(parts, frames=220, spread=None, ground=0.0, scale=20.0, friction=0.75, lift=None):
    """Drop parts from their `start` poses (rotation, position) with rigid-body physics and move the meshes to rest.
    spread: radius of a funnel that keeps the heap together, taken away at frame `lift`. A part with `hold` hangs in the air, is lowered to `low_z` and let go at that frame."""
    sc = bpy.context.scene; bpy.ops.rigidbody.world_add(); w = sc.rigidbody_world; w.collection = bpy.data.collections.new("rb"); sc.collection.children.link(w.collection)
    w.substeps_per_frame = 20; w.solver_iterations = 40; w.point_cache.frame_start = 1; w.point_cache.frame_end = frames; sc.frame_set(1)

    def body(o, kind, shape):
        w.collection.objects.link(o); r = o.rigid_body; r.type = kind; r.collision_shape = shape; r.friction = friction; r.restitution = 0.05; r.use_margin = True; r.collision_margin = 0.001
        r.linear_damping = 0.1; r.angular_damping = 0.3
        if kind == "ACTIVE": r.mass = 1.0
    floor = to_object(Mesh([[-9, -9, 0], [9, -9, 0], [9, 9, 0], [-9, 9, 0]], [[0, 1, 2, 3]]), "floor", False); body(floor, "PASSIVE", "MESH")
    if spread:      # invisible funnel keeps the heap together
        a = np.linspace(0, 2 * np.pi, 48, endpoint=False); R = spread * scale; V = np.concatenate([np.stack([np.cos(a) * R * k, np.sin(a) * R * k * 0.8, np.full(48, z)], 1) for k, z in ((1, 0), (1.02, 9))])
        i = np.arange(48); wall = to_object(Mesh(V, np.stack([i, i + 48, (i + 1) % 48 + 48, (i + 1) % 48], 1)), "wall", False); body(wall, "PASSIVE", "MESH")
        if lift:
            wall.rigid_body.kinematic = True
            wall.rigid_body.friction = 0.0
            for f, z in ((lift, 0.0), (lift + 2, 12.0)): wall.location.z = z; wall.keyframe_insert("location", index=2, frame=f)
    obs = []
    for p in parts:
        c = (p.m.V.min(0) + p.m.V.max(0)) / 2; h = decimate(Mesh(p.m.V - c, p.m.Q, p.m.T), 260); o = to_object(h.xf(scale=scale), "b", False)
        R, t = p.start; from mathutils import Matrix
        o.matrix_world = Matrix.Translation(Vector([float(x) * scale for x in t])) @ Matrix([[float(v) for v in r] for r in R]).to_4x4(); body(o, "ACTIVE", "CONVEX_HULL" if len(parts) > 0 else "MESH"); obs.append((p, o, c))
        if getattr(p, "hold", None):
            for f, k in ((1, True), (p.hold, False)): o.rigid_body.kinematic = k; o.keyframe_insert("rigid_body.kinematic", frame=f)
            for f, z in ((1, t[2]), (p.hold - 60, t[2]), (p.hold - 5, p.low_z)): o.location.z = z * scale; o.keyframe_insert("location", index=2, frame=f)
    for f in range(1, frames + 1): sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    for p, o, c in obs:
        M = np.array(o.evaluated_get(dg).matrix_world); p.xf(t=-c); p.xf(M[:3, :3], M[:3, 3] / scale)
    for o in list(w.collection.objects): bpy.data.objects.remove(o)
    bpy.ops.rigidbody.world_remove(); sc.frame_set(1); log("settled", len(parts), "bodies")


# ------------------------------------------------------------------ UV charts
def charts(m, lam=0.9, min_share=0.004, min_faces=10, smooth=4):
    """Split a triangle mesh into few, gently curved charts. Returns a chart id per face."""
    T, V = m.T, m.V; nf = len(T)
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    fn = np.cross(b - a, c - a); A = np.linalg.norm(fn, axis=1) / 2 + 1e-14; fn /= 2 * A[:, None]
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); F = np.tile(np.arange(nf), 3)
    key = np.minimum(E[:, 0], E[:, 1]).astype(np.int64) * len(V) + np.maximum(E[:, 0], E[:, 1])
    o = np.argsort(key, kind="stable"); k = key[o]
    s = np.nonzero(k[1:] == k[:-1])[0]
    f1, f2 = F[o[s]], F[o[s + 1]]
    el = np.linalg.norm(V[E[o[s], 0]] - V[E[o[s], 1]], axis=1)
    S = fn * A[:, None]
    for _ in range(smooth):
        S = S + 0.5 * np.stack([np.bincount(f1, S[f2, x], nf) + np.bincount(f2, S[f1, x], nf) for x in range(3)], 1)
        S = S / np.linalg.norm(S, axis=1, keepdims=True) * A[:, None]
    n = S / np.linalg.norm(S, axis=1, keepdims=True)
    ax = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], float)
    score = n @ ax.T
    per = np.bincount(f1, el, nf) + np.bincount(f2, el, nf) + 1e-12
    lab = score.argmax(1)
    for _ in range(25):
        nb = np.stack([np.bincount(f1, el * (lab[f2] == q), nf) + np.bincount(f2, el * (lab[f1] == q), nf) for q in range(6)], 1) / per[:, None]
        new = (score + lam * nb).argmax(1)
        if (new == lab).all():
            break
        lab = new

    def comps(same):
        p = np.arange(nf)
        while True:
            lo = np.minimum(p[f1], p[f2]); q = p.copy()
            np.minimum.at(q, p[f1[same]], lo[same]); np.minimum.at(q, p[f2[same]], lo[same]); q = q[q]
            if (q == p).all():
                return p
            p = q
    piece = comps(np.ones(len(f1), bool))
    ch = comps(lab[f1] == lab[f2])
    tot = A.sum()
    for _ in range(4000):
        ids, inv = np.unique(ch, return_inverse=True)
        ar = np.bincount(inv, A); cn = np.bincount(inv)
        small = np.nonzero((ar < tot * min_share) | (cn < min_faces))[0]
        done = True
        for q in small[np.argsort(ar[small])]:
            e = (inv[f1] == q) != (inv[f2] == q)
            if not e.any():
                continue
            other = np.where(inv[f1[e]] == q, inv[f2[e]], inv[f1[e]])
            w = np.bincount(other, el[e], len(ids))
            nm = (n * A[:, None])
            mine = nm[inv == q].sum(0); mine /= np.linalg.norm(mine) + 1e-12
            for t in np.argsort(-w):
                if w[t] <= 0:
                    break
                oth = nm[inv == t].sum(0); oth /= np.linalg.norm(oth) + 1e-12
                if mine @ oth < -0.35 and ar[q] > tot * min_share * 0.1:
                    continue
                pc_ = piece[np.nonzero(inv == q)[0][0]]
                if ((inv == q) | (inv == t)).sum() == (piece == pc_).sum():
                    continue  # would close the surface
                ch[inv == q] = ids[t]; done = False
                break
            if not done:
                break
        if done:
            break
    return np.unique(ch, return_inverse=True)[1], (f1, f2, E[o[s]])


def unwrap(o, margin=0.0022, size=2048):
    """Seams from chart borders, minimum-stretch unwrap, even texel density, tight packing. Returns atlas statistics.
    Charts that fold or stretch are split into smaller ones and tried again; the projection unwrapper is only the last resort,
    because it shatters rough surfaces into thousands of islands that waste the atlas on margins."""
    m = from_object(o); me = o.data
    ch, (f1, f2, E) = charts(m); first = 0
    ev = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get("vertices", ev); ev = np.sort(ev.reshape(-1, 2), 1)
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name="UVMap")
    for lam, share, lim, ani in ((0.45, 0.03, 0.012, 0.14), (0.15, 0.03, 0.03, 0.24), (None, 0, 0.06, 0.40)):
        b = ch[f1] != ch[f2]; seam = {tuple(e) for e in np.sort(E[b], 1).tolist()}
        me.edges.foreach_set("use_seam", np.array([tuple(e) in seam for e in ev.tolist()])); me.update()
        only(o); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.unwrap(method="MINIMUM_STRETCH", margin=0.002, iterations=40)
        bpy.ops.object.mode_set(mode="OBJECT")
        # The minimum-stretch solver squashes some charts or fails on slivers; the angle-based one copes with most of those.
        poor = lambda: np.union1d(stretched(o, ch, lim, ani), collapsed(o, ch)).astype(int)
        bad = poor(); first = first or len(bad)
        if len(bad):
            me.polygons.foreach_set("select", np.isin(ch, bad)); me.update(); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.002); bpy.ops.object.mode_set(mode="OBJECT"); bad = poor()
        if not len(bad) or lam is None:
            break
        for q in bad:
            f = np.nonzero(ch == q)[0]; vi, t = np.unique(m.T[f], return_inverse=True)
            sub = charts(Mesh(m.V[vi], None, t.reshape(-1, 3)), lam=lam, min_share=share, min_faces=6, smooth=2 if lam > 0.3 else 1)[0]
            ch[f] = ch.max() + 1 + sub
        ch = np.unique(ch, return_inverse=True)[1]
    if len(bad):
        only(o); sel = peel(o, ch, bad, f1, f2); ch = np.where(sel, ch.max() + 1, ch); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_mode(type="FACE"); bpy.ops.mesh.select_all(action="DESELECT")
        bpy.ops.object.mode_set(mode="OBJECT"); me.polygons.foreach_set("select", sel); me.update()
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=0.002); bpy.ops.object.mode_set(mode="OBJECT")
    even_density(o, m)
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, rotate_method="ANY", scale=True, margin_method="FRACTION", margin=margin, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    cov, over = coverage(o)
    log(f"uv: {ch.max() + 1} charts, {first} split, {len(bad)} still poor ({sel.mean() if len(bad) else 0:.3f} of faces projected), coverage {cov:.2f}, overlap {over:.4f}")
    return cov, over


def peel(o, ch, bad, f1, f2):
    """Faces to take out of poor charts: the shrunk, folded or squashed regions, or the whole chart when it overlaps itself or is mostly poor."""
    m = from_object(o); uv = np.nan_to_num(_uv(o).astype(np.float64), posinf=0, neginf=0); v = m.V[m.T].astype(np.float64); A3 = np.linalg.norm(np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]), axis=1) / 2 + 1e-20; u1, u2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; Au = (u1[:, 0] * u2[:, 1] - u1[:, 1] * u2[:, 0]) / 2
    # Average the texel density over neighbours so that only regions count, not single slivers.
    a, b = A3.copy(), Au.copy(); same = ch[f1] == ch[f2]; g1, g2 = f1[same], f2[same]
    for _ in range(4): a, b = (x + np.bincount(g1, x[g2], len(x)) + np.bincount(g2, x[g1], len(x)) for x in (a, b))
    d = np.sqrt(np.maximum(b, 0) / a); sel = np.zeros(len(ch), bool); lost = set(collapsed(o, ch).tolist())
    for k in bad:
        q = ch == k; med = np.sqrt(np.abs(Au[q]).sum() / A3[q].sum()); p = q & (d < 0.5 * med)
        for _ in range(3): p[g1[p[g2]]] = True; p[g2[p[g1]]] = True
        sel |= q if k in lost or A3[p].sum() > 0.6 * A3[q].sum() or _raster(uv[q & ~p], 256, fit=True)[1] > 0.05 else p
    return sel


def collapsed(o, ch):
    """Charts whose unwrap failed: not finite, shrunk to nothing, or flung far out by a sliver."""
    m = from_object(o); uv = _uv(o).astype(np.float64); fin = np.isfinite(uv).all((1, 2)) & (np.abs(uv) < 1e6).all((1, 2)); uv = np.where(fin[:, None, None], uv, 0); n = ch.max() + 1; v = m.V[m.T].astype(np.float64)
    e1, e2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; A2 = np.bincount(ch, np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]), n); A3 = np.bincount(ch, np.linalg.norm(np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]), axis=1), n)

    def span(x):
        lo = np.full((n, x.shape[2]), 1e30); np.minimum.at(lo, ch, x.min(1)); hi = np.full((n, x.shape[2]), -1e30); np.maximum.at(hi, ch, x.max(1)); return hi - lo
    d = np.sqrt(A2 / np.maximum(A3, 1e-30)); out = np.bincount(ch, ~fin, n) > 0
    out |= d < 0.02 * np.median(d); out |= span(uv).max(1) > 3.0 * np.linalg.norm(span(v), axis=1) * d
    return np.nonzero(out)[0]


def even_density(o, m):
    """Give every island the same texel density. Sliver triangles can unwrap to NaN or huge values, which wrecks the packer, so those are tamed here."""
    uv = np.nan_to_num(_uv(o).astype(np.float64), nan=0.0, posinf=0.0, neginf=0.0).reshape(-1, 2)
    o.data.uv_layers[0].data.foreach_set("uv", uv.reshape(-1).astype(F32))
    isl = islands(o); n = isl.max() + 1; t = uv.reshape(-1, 3, 2); v = m.V[m.T].astype(np.float64)
    A3 = np.bincount(isl, np.linalg.norm(np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]), axis=1), n); e1, e2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]; A2 = np.bincount(isl, np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]), n)
    lo = np.full((n, 2), 1e30); np.minimum.at(lo, isl, t.min(1)); hi = np.full((n, 2), -1e30); np.maximum.at(hi, isl, t.max(1))
    g = np.sqrt(A3 / np.maximum(A2, 1e-300)); wide = (hi - lo).max(1); vlo = np.full((n, 3), 1e30); np.minimum.at(vlo, isl, v.min(1)); vhi = np.full((n, 3), -1e30); np.maximum.at(vhi, isl, v.max(1)); real = np.linalg.norm(vhi - vlo, axis=1)
    g = np.minimum(np.where(A2 > 1e-16, g, 0), 2.5 * real / np.maximum(wide, 1e-30))
    t = (t - lo[isl][:, None]) * g[isl][:, None, None]; o.data.uv_layers[0].data.foreach_set("uv", t.reshape(-1).astype(F32)); o.data.update()


def _uv(o):
    me = o.data
    uv = np.empty(len(me.loops) * 2, F32); me.uv_layers[0].data.foreach_get("uv", uv)
    return uv.reshape(-1, 3, 2)


def stretched(o, ch, over=0.012, share=0.14, lim=3.5):
    """Charts with flipped, folded or strongly anisotropic triangles. Some stretch down the walls of joints and cracks is fine."""
    m = from_object(o); uv = _uv(o)
    p = m.V[m.T]
    e1, e2 = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]; u1, u2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    A3 = np.linalg.norm(np.cross(e1, e2), axis=1) / 2; Au = (u1[:, 0] * u2[:, 1] - u1[:, 1] * u2[:, 0]) / 2
    det = np.where(np.abs(Au) < 1e-14, 1e-14, Au) * 2
    Ss = (e1 * u2[:, 1:2] - e2 * u1[:, 1:2]) / det[:, None]; St = (e2 * u1[:, :1] - e1 * u2[:, :1]) / det[:, None]
    a, b, c = (Ss ** 2).sum(1), (Ss * St).sum(1), (St ** 2).sum(1)
    r = np.sqrt(np.maximum((a - c) ** 2 + 4 * b * b, 0)); an = np.sqrt((a + c + r) / np.maximum(a + c - r, 1e-12 * (a + c) + 1e-30))
    out = []; dens = np.sqrt(np.abs(Au) / np.maximum(A3, 1e-20))
    for k in range(ch.max() + 1):
        q = ch == k; w = A3[q].sum() + 1e-15
        if A3[q & (dens < 0.42 * np.sqrt(np.abs(Au[q]).sum() / w))].sum() / w > 0.05:      # shrunk area
            out.append(k); continue
        neg = A3[q & (Au <= 0)].sum() / w
        if min(neg, 1 - neg) > max(over, 0.02) or A3[q & (an > lim)].sum() / w > share:
            out.append(k); continue
        # Global self-overlap test.
        c_, ov = _raster(uv[q], 256, fit=True)
        if ov > over:
            out.append(k)
    return np.array(out, int)


def _raster(tri, n, fit=False):
    if fit:
        lo = tri.reshape(-1, 2).min(0); tri = (tri - lo) / max(float((tri.reshape(-1, 2).max(0) - lo).max()), 1e-9)
    cnt = np.zeros((n, n), np.int16)
    for t in tri * n:
        lo = np.maximum(np.floor(t.min(0)).astype(int), 0); hi = np.minimum(np.ceil(t.max(0)).astype(int) + 1, n)
        if (hi <= lo).any():
            continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
        d = (t[1, 0] - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[1, 1] - t[0, 1]) * (t[2, 0] - t[0, 0])
        if abs(d) < 1e-12:
            continue
        w0 = ((t[1, 0] - X) * (t[2, 1] - Y) - (t[1, 1] - Y) * (t[2, 0] - X)) / d
        w1 = ((t[2, 0] - X) * (t[0, 1] - Y) - (t[2, 1] - Y) * (t[0, 0] - X)) / d
        cnt[lo[1]:hi[1], lo[0]:hi[0]] += ((w0 > 1e-6) & (w1 > 1e-6) & (1 - w0 - w1 > 1e-6))
    f = (cnt > 0).sum()
    return f / (n * n), (cnt > 1).sum() / max(f, 1)


def coverage(o):
    return _raster(_uv(o), 1024)


# ------------------------------------------------------------------ baking
def push_pull(a, w):
    """Fill pixels with zero weight from their surroundings (pyramid inpainting). a: (n, n, c), w: (n, n)."""
    if a.shape[0] <= 2:
        t = w.sum(); return np.where(w[..., None] > 0, a, (a * w[..., None]).sum((0, 1)) / t if t > 0 else 0.5)
    n = a.shape[0]
    W = w.reshape(n // 2, 2, n // 2, 2).sum((1, 3)); A = (a * w[..., None]).reshape(n // 2, 2, n // 2, 2, -1).sum((1, 3)) / np.maximum(W, 1e-6)[..., None]
    C = push_pull(A.astype(F32), (W > 0).astype(F32))
    # Smooth upsampling of the coarse level.
    P = np.pad(C, ((1, 1), (1, 1), (0, 0)), "edge"); up = np.repeat(np.repeat(P, 2, 0), 2, 1)
    up = (up[:-1] + up[1:]) / 2; up = (up[:, :-1] + up[:, 1:]) / 2
    o = (up.shape[0] - n) // 2; up = up[o:o + n, o:o + n]
    return np.where(w[..., None] > 0, a, up).astype(F32)


def bake(low, highs, mats, res, ident, extrude, samples=12, reaches=(0.35, 0.08, 0.75, 1.4)):
    """Selected-to-active bake. The usual reach is a short cage that stays out of crevices. Where parts overlap, a ray can start inside a neighbour and
    hit its back (tangent z < 0), or find nothing. The normal pass runs first and picks, per texel, the first reach that lands on a front face; colour and ORM follow that choice."""
    s = gpu()
    s.cycles.use_denoising = False; s.cycles.use_adaptive_sampling = False
    s.cycles.max_bounces = 0; s.render.use_persistent_data = False
    bk = s.render.bake
    bk.use_selected_to_active = True; bk.use_cage = False; bk.margin = 0; bk.use_clear = True
    d = f"{WORK}/{ident}"; os.makedirs(d, exist_ok=True)
    mat = bpy.data.materials.new("bake"); mat.use_nodes = True
    low.data.materials.clear(); low.data.materials.append(mat)
    bpy.ops.object.select_all(action="DESELECT")
    for h in highs:
        h.select_set(True)
    low.select_set(True); bpy.context.view_layer.objects.active = low

    def shoot(ch, reach):
        im = bpy.data.images.new(f"{ch}{reach}", res, res, alpha=True, float_buffer=False)
        im.colorspace_settings.name = "sRGB" if ch == "COLOR" else "Non-Color"; im.generated_color = (0, 0, 0, 0)
        n = mat.node_tree.nodes.new("ShaderNodeTexImage"); n.image = im; mat.node_tree.nodes.active = n
        bk.cage_extrusion = extrude * reach; bk.max_ray_distance = extrude * (reach + 1.2)
        bpy.ops.object.bake(type="NORMAL" if ch == "NORMAL" else "EMIT")
        px = np.empty(res * res * 4, F32); im.pixels.foreach_get(px); bpy.data.images.remove(im); mat.node_tree.nodes.remove(n)
        return px.reshape(res, res, 4)

    mask = _mask(low, res); area = max(mask.sum(), 1); pick = np.full((res, res), -1, np.int8); back = pick.copy(); paths = {}
    for ch in ("NORMAL", "COLOR", "ORM"):
        for x in mats:
            x.use(ch)
        s.cycles.samples = samples if ch != "NORMAL" else max(samples // 2, 4); out = np.zeros((res, res, 3), F32); ok = np.zeros((res, res), bool)
        for i, reach in enumerate(reaches):
            if ch != "NORMAL":
                if not (pick == i).any():
                    continue
                px = shoot(ch, reach); q = (pick == i) & (px[..., 3] > 0.5) & (px[..., :3].sum(-1) > 1e-4)
            else:
                px = shoot(ch, reach); v = px[..., :3] * 2 - 1; ln = np.linalg.norm(v, axis=-1); hit = (px[..., 3] > 0.5) & (ln > 0.5) & (ln < 1.4)
                q = hit & (v[..., 2] > 0.02) & (pick < 0); pick[q] = i; back[hit & (back < 0)] = i
            out[q] = px[..., :3][q]; ok |= q
            if ch == "NORMAL":
                left = ((pick < 0) & mask).sum() / area; log(f"reach {reach}: {left:.4f} of the atlas without a front face")
                if left < 0.0015:
                    break
        if ch != "NORMAL" and (~ok & mask).sum() / area > 0.0015:      # the normal pass cannot tell a miss from a flat hit: reach further for those
            px = shoot(ch, reaches[-1]); q = ~ok & (px[..., 3] > 0.5) & (px[..., :3].sum(-1) > 1e-4); out[q] = px[..., :3][q]; ok |= q
        if ch == "NORMAL":      # nothing but back faces there: keep the colour that was hit, but shade it flat
            q = (pick < 0) & (back >= 0); pick[q] = back[q]; out[q] = (0.5, 0.5, 1.0); ok |= q
        out = push_pull(out, ok.astype(F32))
        if ch == "NORMAL":
            v = out * 2 - 1; out = v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6) * 0.5 + 0.5
        im = bpy.data.images.new(ch, res, res, alpha=False); im.colorspace_settings.name = "Non-Color" if ch != "COLOR" else "sRGB"
        im.pixels.foreach_set(np.concatenate([out, np.ones((res, res, 1), F32)], -1).astype(F32).ravel()); im.update()
        p = f"{d}/{ch.lower()}.png"; im.filepath_raw = p; im.file_format = "PNG"; im.save(); bpy.data.images.remove(im)
        paths[ch] = p; log("baked", ch, f"unfilled {1 - (ok & mask).sum() / area:.4f}")
    return paths


def _mask(o, n):
    """Pixels covered by the atlas."""
    m = np.zeros((n, n), bool)
    for t in _uv(o) * n:
        lo = np.maximum(np.floor(t.min(0)).astype(int), 0); hi = np.minimum(np.ceil(t.max(0)).astype(int) + 1, n)
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
        d = (t[1, 0] - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[1, 1] - t[0, 1]) * (t[2, 0] - t[0, 0])
        if abs(d) < 1e-12 or not X.size:
            continue
        w0 = ((t[1, 0] - X) * (t[2, 1] - Y) - (t[1, 1] - Y) * (t[2, 0] - X)) / d; w1 = ((t[2, 0] - X) * (t[0, 1] - Y) - (t[2, 1] - Y) * (t[0, 0] - X)) / d
        m[lo[1]:hi[1], lo[0]:hi[0]] |= (w0 >= 0) & (w1 >= 0) & (w0 + w1 <= 1)
    return m


def final_material(paths, ident, alpha=False):
    mat = bpy.data.materials.new(ident); mat.use_nodes = True; t = mat.node_tree; t.nodes.clear(); L = t.links.new
    p = t.nodes.new("ShaderNodeBsdfPrincipled"); o = t.nodes.new("ShaderNodeOutputMaterial"); L(p.outputs[0], o.inputs[0])

    def tex(k, name, cs):
        n = t.nodes.new("ShaderNodeTexImage"); i = bpy.data.images.load(paths[k], check_existing=False); i.name = name; i.colorspace_settings.name = cs; n.image = i
        return n
    c = tex("COLOR", f"{ident}_albedo", "sRGB"); L(c.outputs[0], p.inputs["Base Color"])
    if alpha:
        L(c.outputs[1], p.inputs["Alpha"])
    r = tex("ORM", f"{ident}_orm", "Non-Color"); s = t.nodes.new("ShaderNodeSeparateColor"); L(r.outputs[0], s.inputs[0])
    L(s.outputs[1], p.inputs["Roughness"]); L(s.outputs[2], p.inputs["Metallic"])
    n = tex("NORMAL", f"{ident}_normal", "Non-Color"); nm = t.nodes.new("ShaderNodeNormalMap"); L(n.outputs[0], nm.inputs[1]); L(nm.outputs[0], p.inputs["Normal"])
    g = bpy.data.node_groups.get("glTF Material Output")
    if g is None:
        g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gn = t.nodes.new("ShaderNodeGroup"); gn.node_tree = g; L(s.outputs[0], gn.inputs["Occlusion"])
    mat.use_backface_culling = True
    return mat


# ------------------------------------------------------------------ colliders
def colliders(m, kmin=4, kmax=14, clear=()):
    """Cluster the solid volume into spheres. `clear` lists (x, y, z, r) openings that must stay free (Blender frame)."""
    size = float((m.V.max(0) - m.V.min(0)).max()); vox = size / 70
    g = vdb.FloatGrid.createLevelSetFromPolygons(m.V.astype(F32), triangles=m.T.astype(np.uint32), transform=vdb.createLinearTransform(vox), halfWidth=2.0)
    lo = np.floor(m.V.min(0) / vox).astype(int) - 3; hi = np.ceil(m.V.max(0) / vox).astype(int) + 4
    a = np.empty(tuple(hi - lo), F32); g.copyToArray(a, ijk=tuple(int(x) for x in lo))
    I = np.argwhere(a < vox * 0.3); P = (I + lo) * vox
    P = P[P[:, 2] > -vox]
    rng = np.random.default_rng(3); best = None
    X, Y, Z = np.meshgrid(*[np.arange(n) for n in a.shape], indexing="ij")
    allp = (np.stack([X, Y, Z], -1).reshape(-1, 3) + lo) * vox; allp = allp[allp[:, 2] > -vox]
    for k in range(kmin, kmax + 1):
        C = P[rng.choice(len(P), 1)]
        for _ in range(k - 1):
            d = ((P[:, None] - C[None]) ** 2).sum(-1).min(1); C = np.concatenate([C, P[[int((d * rng.uniform(0.7, 1, len(P))).argmax())]]])
        for _ in range(25):
            l = ((P[:, None] - C[None]) ** 2).sum(-1).argmin(1)
            C = np.stack([P[l == q].mean(0) if (l == q).any() else C[q] for q in range(k)])
        d = np.sqrt(((P[:, None] - C[None]) ** 2).sum(-1)); l = d.argmin(1)
        R = np.array([np.percentile(d[l == q, q], 84) if (l == q).any() else vox for q in range(k)]) + vox * 0.5
        for q in range(k):
            for (x, y, z, r) in clear:
                R[q] = min(R[q], max(np.linalg.norm(C[q] - [x, y, z]) - r, vox * 1.5))
        cov = (d < R[None]).any(1).mean()
        da = np.sqrt(((allp[:, None] - C[None]) ** 2).sum(-1)); vol = (da < R[None]).any(1).sum()
        waste = 1 - cov * len(P) / max(vol, 1)
        sc = cov - 0.6 * waste - 0.006 * k
        if best is None or sc > best[0]:
            best = (sc, C, R, cov, waste)
    log(f"colliders: {len(best[1])} spheres, cover {best[3]:.2f}, waste {best[4]:.2f}")
    return [[round(float(c[0]), 4), round(float(c[2]), 4), round(float(-c[1]), 4), round(float(r), 4)] for c, r in zip(best[1], best[2])]


# ------------------------------------------------------------------ LOD1 and normals
def fix_normals(o):
    """Corner normals that point away from their face (thin parts pick them up from the far side) fall back to the smooth normal of the mesh itself."""
    me = o.data; m = from_object(o); C = np.empty(len(me.loops) * 3, F32); me.corner_normals.foreach_get("vector", C); C = C.reshape(-1, 3, 3).astype(np.float64); v = m.V[m.T].astype(np.float64)
    f = np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]); a = f.copy(); f /= np.linalg.norm(f, axis=1, keepdims=True) + 1e-30; S = np.zeros((len(m.V), 3))
    for c in range(3): np.add.at(S, m.T[:, c], a)
    S = S / (np.linalg.norm(S, axis=1, keepdims=True) + 1e-30); own = S[m.T]; F = np.repeat(f[:, None], 3, 1); own = np.where(((own * F).sum(-1) < 0.25)[..., None], own + F, own); own /= np.linalg.norm(own, axis=-1, keepdims=True) + 1e-30
    own = np.where(((own * F).sum(-1) < 0.1)[..., None], F, own); bad = (C * F).sum(-1) < 0.12; C = np.where(bad[..., None], own, C); C /= np.linalg.norm(C, axis=-1, keepdims=True) + 1e-30
    me.normals_split_custom_set(C.reshape(-1, 3).tolist()); return float(bad.mean())


def islands(o):
    """UV island id per face. Vertices are matched by position, so meshes split along seams by glTF work too."""
    m = from_object(o); uv = _uv(o).astype(np.float64).reshape(-1, 2); w = np.unique(np.round(m.V.astype(np.float64) * 1e7).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1); k = np.unique(np.c_[w[m.T.reshape(-1)], np.round(uv * 1e6).astype(np.int64)], axis=0, return_inverse=True)[1].reshape(-1, 3); p = np.arange(k.max() + 1)
    while True:
        q = p.copy(); lo = p[k].min(1)
        for c in range(3): np.minimum.at(q, k[:, c], lo)
        q = q[q]
        if (q == p).all(): break
        p = q
    return np.unique(p[k[:, 0]], return_inverse=True)[1]


def project_lod(src, dst):
    """Atlas coordinates and shading normals of `src` for every corner of `dst`. Each face takes all its corners from the one UV island
    that covers most of it, so no triangle spans two islands; surfaces only match when they look the same way."""
    a, b = from_object(src), from_object(dst); C = np.empty(len(src.data.loops) * 3, F32); src.data.corner_normals.foreach_get("vector", C); C = C.reshape(-1, 3, 3).astype(np.float64); U = _uv(src).astype(np.float64); isl = islands(src)
    p, v = a.V[a.T].astype(np.float64), b.V[b.T].astype(np.float64); unit_ = lambda x: x / (np.linalg.norm(x, axis=-1, keepdims=True) + 1e-30); fa, fb = unit_(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])), unit_(np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]))
    diag = float(np.linalg.norm(a.V.max(0) - a.V.min(0))); tree = BVHTree.FromPolygons(a.V.tolist(), a.T.tolist()); trees = {}; uv, nn = np.zeros((len(v), 3, 2)), np.repeat(fb[:, None], 3, 1); lost = 0; W = np.array([[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [3, 3, 1], [3, 1, 3], [1, 3, 3], [10, 1, 1], [1, 10, 1], [1, 1, 10]], float); W /= W.sum(1, keepdims=True)

    def nearest(t, x, n, faces=None):
        for reach in (0.012 * diag, 0.05 * diag):
            best = None
            for co, _, j, d in t.find_nearest_range(Vector(x), reach):
                j = j if faces is None else faces[j]; k = fa[j] @ n
                if k > 0.2 and (best is None or d + 0.004 * diag * (1 - k) < best[0]): best = (d + 0.004 * diag * (1 - k), j, co)
            if best: return best
        co, _, j, d = t.find_nearest(Vector(x)); return d, (j if faces is None else faces[j]), co
    for i in range(len(v)):
        vote = {}
        for w in W:
            d, j, _ = nearest(tree, w @ v[i], fb[i]); q = isl[j]; vote[q] = vote.get(q, 0) + 1.0 / (1 + (d / (0.004 * diag)) ** 2)
        q = max(vote, key=vote.get)
        if q not in trees:
            f = np.nonzero(isl == q)[0]; vi, t = np.unique(a.T[f], return_inverse=True); trees[q] = (BVHTree.FromPolygons(a.V[vi].tolist(), t.reshape(-1, 3).tolist()), f)
        for c in range(3):
            _, j, co = nearest(trees[q][0], v[i, c], fb[i], trees[q][1]); e0, e1, e2 = p[j, 1] - p[j, 0], p[j, 2] - p[j, 0], np.array(co) - p[j, 0]; d00, d01, d11, d20, d21 = e0 @ e0, e0 @ e1, e1 @ e1, e2 @ e0, e2 @ e1; den = d00 * d11 - d01 * d01 + 1e-30
            s, t = np.clip((d11 * d20 - d01 * d21) / den, 0, 1), np.clip((d00 * d21 - d01 * d20) / den, 0, 1); k = np.array([max(1 - s - t, 0), s, t]); uv[i, c], nn[i, c] = k @ U[j], k @ C[j]
        e1, e2 = uv[i, 1] - uv[i, 0], uv[i, 2] - uv[i, 0]; lost += abs(e1[0] * e2[1] - e1[1] * e2[0]) < 1e-9
    dst.data.uv_layers[0].data.foreach_set("uv", uv.reshape(-1).astype(F32)); dst.data.normals_split_custom_set(unit_(nn).reshape(-1, 3).tolist()); dst.data.update(); return lost


def skin(m, vox):
    """One clean closed surface round everything: a voxel remesh that swallows cracks, overlaps and hidden walls."""
    g = vdb.FloatGrid.createLevelSetFromPolygons(m.V.astype(F32), triangles=m.T.astype(np.uint32), transform=vdb.createLinearTransform(vox), halfWidth=3.0)
    P, T, Q = g.convertToPolygons(isovalue=vox * 0.15, adaptivity=0.0); r = Mesh(P, Q.astype(np.int32), T.astype(np.int32)); r.V = r.smooth(iters=2, lam=0.45); T = r.tris()
    if Mesh(r.V, None, T).volume() < 0: T = T[:, ::-1]
    # Pieces: drop sealed cavities (inside out) and crumbs.
    p = np.arange(len(r.V))
    while True:
        q = p.copy(); lo = p[T].min(1)
        for c in range(3): np.minimum.at(q, T[:, c], lo)
        q = q[q]
        if (q == p).all(): break
        p = q
    c = p[T[:, 0]]; a, b, d = (r.V[T[:, k]].astype(np.float64) for k in range(3)); vol = np.bincount(c, (np.cross(a, b) * d).sum(1) / 6, len(p)); keep = vol[c] > vox ** 3 * 60; T = T[keep]
    used, t = np.unique(T, return_inverse=True); return Mesh(r.V[used], None, t.reshape(-1, 3))


def make_lod1(low, tris, diag, limit=2480, geo=None, solid=None):
    """Light version that looks up LOD0's atlas: `geo` (stand-ins for thin boards) or a clean skin of the closed parts (`solid`, else LOD0), collapsed to the budget."""
    if geo is None:
        src = solid or from_object(low); geo = skin(src, diag / 380); used = src.V[np.unique(src.T)]
        off = max(np.abs(geo.V.min(0) - used.min(0)).max(), np.abs(geo.V.max(0) - used.max(0)).max()) if len(geo.T) else 1; vol = Mesh(src.V, None, src.T).volume(); skinned = geo.volume() if len(geo.T) else 0
        if off > diag * 0.02 or skinned < 0.6 * abs(vol): log(f"PROBLEM: the skin leaks (off by {off * 1000:.1f} mm, volume {skinned / max(abs(vol), 1e-12):.2f}), collapsing LOD0 instead"); geo = src
    n = len(geo.T)
    for k in range(6):
        if len(geo.T) <= limit: break
        geo = decimate(geo, tris)
    l1 = to_object(geo, "lod1", attrs=False); only(l1); l1.data.uv_layers.new(name="UVMap"); l1.data.materials.append(low.data.materials[0])
    lost = project_lod(low, l1); q = fix_normals(l1); log(f"lod1 {n} -> {len(l1.data.polygons)} tris, {lost} without texture area, {q:.3f} of its normals repaired")
    return l1


def export(ident, low, l1):
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT"); low.select_set(True); l1.select_set(True); bpy.context.view_layer.objects.active = low
    path = f"{OUT}/{ident}.glb"
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_image_format="WEBP", export_image_quality=90, export_yup=True,
                              export_apply=False, export_normals=True, export_tangents=False, export_texcoords=True, export_attributes=False,
                              export_vertex_color="NONE", export_animations=False, export_skins=False, export_morph=False, export_cameras=False, export_lights=False)
    log("exported", path, os.path.getsize(path) // 1024, "KB; lod0", len(low.data.polygons), "lod1", len(l1.data.polygons))


# ------------------------------------------------------------------ whole run
def ship(ident, parts, info, res=2048, tris=13500, lod1=2400, extrude=None, clear=(), high_only=False, samples=12, alpha=None, margin=0.0022, lod1_parts=False, spheres=4):
    """parts -> public/assets/decor/<ident>.glb and index entry."""
    V = np.concatenate([np.stack([p.m.V.min(0), p.m.V.max(0)]) for p in parts]); c = (V.min(0) + V.max(0)) / 2
    for p in parts:
        p.xf(t=(-c[0], -c[1], 0))
    clear = [(x - c[0], y - c[1], z, r) for x, y, z, r in clear]
    log(ident, "parts", len(parts), "high tris", sum(len(p.m.Q) * 2 + len(p.m.T) for p in parts))
    mats = {p.mat.mat.name: p.mat for p in parts}
    groups = {}
    for p in parts:
        groups.setdefault(p.mat.mat.name, []).append(p)
    highs = []
    for k, ps in groups.items():
        for p in ps:
            p.m.at = {a: p.m.at[a] for a in ("pc", "pn", "edge", "cav", "edge2", "cav2", "brk", "sel", "rnd")}
        o = to_object(merge([p.m for p in ps]), "high_" + k); o.data.materials.append(mats[k].mat); highs.append(o)
    if high_only:
        return highs
    # Low poly: fixed budgets first, the rest by share.
    fixed = sum(p.tris or 0 for p in parts); tot = sum(p.share for p in parts if not p.tris) or 1
    gain = 1.0
    for attempt in range(2):
        budget = (tris - fixed) * gain
        lows = [decimate(p.low if p.low is not None else p.m, p.tris or max(int(budget * p.share / tot), 24)) for p in parts]
        n0 = sum(len(l.T) for l in lows); solid = merge([Mesh(l.V.copy(), None, l.T.copy()) for l in lows]); gone = cull_hidden(lows, [p.solid for p in parts]) if len(lows) > 1 else 0
        log("decimated", n0, "hidden faces dropped", gone)
        if gone < n0 * 0.06:
            break
        gain = 1 + gone / max(n0 - fixed - gone, 1)      # spend what the hidden faces wasted
    lm = merge([Mesh(l.V, None, l.T) for l in lows if len(l.T)]); geo = None
    if lod1_parts:      # many thin boards: a clean light stand-in for each instead of collapsing splinters
        geo = []; keep = [(p, l) for p, l in zip(parts, lows) if len(l.T) and p.lod_tris != 0]; fixed1 = sum(len(p.lod.tris()) if p.lod is not None else p.lod_tris or 0 for p, _ in keep); rest = sum(len(l.T) for p, l in keep if p.lod is None and not p.lod_tris) or 1
        for p, l in keep:
            geo.append(Mesh(p.lod.V, None, p.lod.tris()).outward() if p.lod is not None else decimate(Mesh(l.V, None, l.T), p.lod_tris or max(int((lod1 - fixed1) * len(l.T) / rest), 12)))
        log("lod1 by part", sum(len(g.T) for g in geo), "stand-ins", sum(p.lod is not None for p, _ in keep)); geo = merge(geo)
    if len(lm.T) > 13950:
        lm = decimate(lm, 13900)
    low = to_object(lm, "lod0", attrs=False)
    size = lm.V.max(0) - lm.V.min(0); diag = float(np.linalg.norm(size))
    only(low); w = low.modifiers.new("w", "WEIGHTED_NORMAL"); w.weight = 60; bpy.ops.object.modifier_apply(modifier="w"); fix_normals(low)
    cov, over = unwrap(low, margin=margin, size=res)
    paths = bake(low, highs, list(mats.values()), res, ident, extrude or max(diag * 0.0075, 0.0018), samples)
    if alpha:
        alpha(paths)
    fm = final_material(paths, ident, bool(alpha))
    low.data.materials.clear(); low.data.materials.append(fm)
    l1 = make_lod1(low, lod1, diag, geo=geo, solid=solid)
    low.data.name = "lod0"
    for h in highs:
        me = h.data; bpy.data.objects.remove(h); bpy.data.meshes.remove(me)
    export(ident, low, l1)
    entry = {"id": ident, "name": info["name"], "category": info["category"], "size": [round(float(size[0]), 4), round(float(size[2]), 4), round(float(size[1]), 4)],
             "materialNote": info["materialNote"], "affectsWater": info["affectsWater"], "colliders": colliders(lm, kmin=spheres, clear=clear)}
    write_index(entry)
    return entry


def write_index(entry):
    p = f"{OUT}/index.json"
    for _ in range(20):
        try:
            data = json.load(open(p, encoding="utf8")) if os.path.exists(p) else []
            break
        except Exception:
            time.sleep(0.2)
    data = sorted([e for e in data if e["id"] != entry["id"]] + [entry], key=lambda e: e["id"])
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf8", newline="\n") as f:
        f.write("[\n" + ",\n".join("  " + json.dumps(e, ensure_ascii=False) for e in data) + "\n]\n")
    os.replace(tmp, p)
