"""Geometry helpers for the equipment models.

Everything is built in Blender space (Z up, front / inside of the tank towards -Y) in metres.
The exporter turns that into glTF (Y up, front +Z). Every helper returns a mesh object with a
UV map in metres, so texel density is uniform once the parts are joined.
"""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector


class Q:
    """Global tessellation quality: 1 for lod0, about 0.35 for lod1."""
    f = 1.0

    @classmethod
    def hi(cls):
        return cls.f > 0.55

    @classmethod
    def s(cls, n, lo=6):
        """Radial or longitudinal segment count. The lower bound itself shrinks when lod1 has to be cut hard."""
        if cls.f < 0.33: lo = max(5, int(round(lo * cls.f / 0.33)))
        return max(lo, int(round(n * cls.f)))

    @classmethod
    def b(cls, n):
        """Bevel or fillet segment count."""
        return max(1, int(round(n * cls.f)))


# ------------------------------------------------------------------ mesh creation
def mk(verts, faces, uvs, mat, smooth=True):
    """uvs: one (u, v) per face corner, in face order. None gives a box projection."""
    me = bpy.data.meshes.new("part")
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    me.update()
    if smooth:
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    ob = bpy.data.objects.new("part", me)
    bpy.context.scene.collection.objects.link(ob)
    if mat is not None:
        me.materials.append(mat)
    if uvs is None:
        uv_box(ob)
    else:
        layer = me.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", np.asarray(uvs, np.float32).ravel())
    return ob


def keep_raw(ob):
    """Copy the metre-scaled UVs to a second layer. Looks read it as 'raw' (u around, v along)."""
    me = ob.data; src = me.uv_layers["UVMap"]; a = np.empty(len(src.data) * 2, np.float32); src.data.foreach_get("uv", a)
    r = me.uv_layers.new(name="raw", do_init=False); r.data.foreach_set("uv", a); me.uv_layers.active = me.uv_layers["UVMap"]; me.uv_layers["UVMap"].active_render = True
    return ob


def uv_box(ob):
    """Box projection by dominant normal. Islands are separated by a per-axis offset."""
    me = ob.data
    layer = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
    uv = np.empty((len(me.loops), 2), np.float32)
    for p in me.polygons:
        n = p.normal
        a = max(range(3), key=lambda i: abs(n[i]))
        s = 1 if n[a] >= 0 else -1
        for li in p.loop_indices:
            c = co[me.loops[li].vertex_index]
            if a == 0: u, v = s * c[1], c[2]
            elif a == 1: u, v = -s * c[0], c[2]
            else: u, v = c[0], s * c[1]
            uv[li] = (u + 5 * (a * 2 + (s > 0)), v)
    layer.data.foreach_set("uv", uv.ravel())
    return ob


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    ob.modifiers.clear()
    ob.data = me
    return ob


def move(ob, t=(0, 0, 0), rot=None, scale=None):
    m = Matrix.Translation(Vector(t))
    if rot is not None:
        m = m @ (rot if isinstance(rot, Matrix) else euler(rot))
    if scale is not None:
        m = m @ Matrix.Diagonal((*scale, 1))
    ob.data.transform(m)
    if m.determinant() < 0:
        ob.data.flip_normals()
    return ob


def euler(deg):
    x, y, z = (math.radians(a) for a in deg)
    return Matrix.Rotation(z, 4, "Z") @ Matrix.Rotation(y, 4, "Y") @ Matrix.Rotation(x, 4, "X")


def along(direction, up=(0, 0, 1)):
    """Rotation taking local +Z to direction."""
    d = Vector(direction).normalized()
    u = Vector(up)
    if abs(d.dot(u)) > 0.99: u = Vector((0, 1, 0))
    x = u.cross(d).normalized(); y = d.cross(x)
    return Matrix((x, y, d)).transposed().to_4x4()


def copy(ob, t=(0, 0, 0), rot=None, scale=None):
    o = ob.copy(); o.data = ob.data.copy()
    bpy.context.scene.collection.objects.link(o)
    return move(o, t, rot, scale)


def join(obs):
    obs = [o for o in obs if o is not None]
    if len(obs) == 1: return obs[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


# ------------------------------------------------------------------ paths and outlines
def fillet(points, r, n=8, closed=False):
    """Round the corners of a polyline (2D or 3D). r: one radius or one per point."""
    P = [np.asarray(p, float) for p in points]
    N = len(P)
    R = [r] * N if np.isscalar(r) else list(r)
    out = []
    for i in range(N):
        if not closed and i in (0, N - 1):
            out.append(P[i]); continue
        a, b, c = P[i - 1], P[i], P[(i + 1) % N]
        u, v = a - b, c - b
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        if R[i] <= 0 or lu < 1e-9 or lv < 1e-9:
            out.append(b); continue
        u, v = u / lu, v / lv
        cosang = float(np.clip(u @ v, -1, 1)); ang = math.acos(cosang)
        if ang > math.pi - 1e-3 or ang < 1e-3:
            out.append(b); continue
        t = min(R[i] / math.tan(ang / 2), lu * 0.499, lv * 0.499)
        rr = t * math.tan(ang / 2)
        bis = (u + v) / np.linalg.norm(u + v)
        cen = b + bis * (rr / math.sin(ang / 2))
        p0, p1 = b + u * t - cen, b + v * t - cen
        sweep = math.pi - ang
        k = max(1, int(round(n * sweep / (math.pi / 2))))
        for j in range(k + 1):
            s = j / k
            out.append(cen + (math.sin((1 - s) * sweep) * p0 + math.sin(s * sweep) * p1) / math.sin(sweep))
    return np.array(out)


def spline(points, n=48):
    """Centripetal Catmull-Rom through the points, resampled evenly to n points."""
    P = np.asarray(points, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1:i + 3]
        t = [0.0]
        for a, b in ((p0, p1), (p1, p2), (p2, p3)): t.append(t[-1] + max(1e-6, np.linalg.norm(b - a) ** 0.5))
        for s in np.linspace(t[1], t[2], 40, endpoint=False):
            A1 = (t[1] - s) / (t[1] - t[0]) * p0 + (s - t[0]) / (t[1] - t[0]) * p1
            A2 = (t[2] - s) / (t[2] - t[1]) * p1 + (s - t[1]) / (t[2] - t[1]) * p2
            A3 = (t[3] - s) / (t[3] - t[2]) * p2 + (s - t[2]) / (t[3] - t[2]) * p3
            B1 = (t[2] - s) / (t[2] - t[0]) * A1 + (s - t[0]) / (t[2] - t[0]) * A2
            B2 = (t[3] - s) / (t[3] - t[1]) * A2 + (s - t[1]) / (t[3] - t[1]) * A3
            out.append((t[2] - s) / (t[2] - t[1]) * B1 + (s - t[1]) / (t[2] - t[1]) * B2)
    out.append(P[-2])
    return resample(np.array(out), n)


def resample(P, n):
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    s = np.linspace(0, d[-1], n)
    return np.stack([np.interp(s, d, P[:, k]) for k in range(P.shape[1])], 1)


def arclen(P):
    return np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.asarray(P, float), axis=0), axis=1))]


def rr(w, d, r, n=5):
    """Rounded rectangle outline, counter-clockwise, centred. r: one radius or four (from +x+y ccw)."""
    R = [r] * 4 if np.isscalar(r) else list(r)
    n = Q.b(n)
    out = []
    for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        rad = min(R[k], w / 2 - 1e-6, d / 2 - 1e-6)
        cx, cy = sx * (w / 2 - rad), sy * (d / 2 - rad)
        a0 = k * math.pi / 2
        for j in range(n + 1):
            a = a0 + j / n * math.pi / 2
            out.append((cx + rad * math.cos(a), cy + rad * math.sin(a)))
    return np.array(out)


def circle(r, n, phase=0.0):
    a = np.linspace(0, 2 * math.pi, n, endpoint=False) + phase
    return np.stack([r * np.cos(a), r * np.sin(a)], 1)


# ------------------------------------------------------------------ surfaces
def lathe(profile, mat, seg=32, c=(0, 0, 0), split=None, arc=None, lo=8):
    """Revolve (r, z) points around Z. Going up the outside gives outward normals."""
    seg = Q.s(seg, lo)
    P = np.asarray(profile, float)
    keep = [0] + [i for i in range(1, len(P)) if np.linalg.norm(P[i] - P[i - 1]) > 1e-7]
    P = P[keep]
    full = arc is None
    th = np.linspace(0, 2 * math.pi, seg + 1) if full else np.linspace(math.radians(arc[0]), math.radians(arc[1]), seg + 1)
    ncol = seg if full else seg + 1
    verts, idx = [], []
    for r, z in P:
        if r < 1e-7:
            idx.append([len(verts)] * (seg + 1)); verts.append((0, 0, z))
        else:
            b = len(verts)
            verts += [(r * math.cos(t), r * math.sin(t), z) for t in th[:ncol]]
            idx.append([b + (j % ncol) for j in range(seg + 1)])
    faces, uvs = [], []
    L = arclen(P); run = 0; prev = None; start = 0.0; rm = 0
    for i in range(len(P) - 1):
        dr, dz = P[i + 1] - P[i]
        radial = abs(dr) > abs(dz) * 1.2
        if radial != prev or (split and not radial and L[i + 1] - start > split):
            run += 1; prev = radial; start = L[i]
            k = i; rs = []
            while k < len(P) - 1 and (abs(P[k + 1][0] - P[k][0]) > abs(P[k + 1][1] - P[k][1]) * 1.2) == radial: rs += [P[k][0], P[k + 1][0]]; k += 1
            rm = max(rs)
        for j in range(seg):
            q = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
            f, u = [], []
            for a, b in q:
                v = idx[a][b]
                if v in f: continue
                f.append(v)
                if radial: u.append((P[a][0] * math.cos(th[b]) + 7 * run, P[a][0] * math.sin(th[b]) * (1 if dr < 0 else -1)))
                else:
                    tb = th[b] if P[a][0] > 1e-7 else (th[j] + th[j + 1]) / 2
                    u.append((tb * rm + 7 * run, L[a]))
            if len(f) > 2: faces.append(f); uvs += u
    ob = mk(verts, faces, uvs, mat)
    return move(ob, c) if any(c) else ob


def frames(P, up=None):
    """Parallel-transport frames along a path: tangents, normals, binormals."""
    P = np.asarray(P, float)
    T = np.gradient(P, axis=0) if len(P) > 2 else np.repeat((P[1] - P[0])[None], 2, 0)
    # bisector tangents keep mitred corners at constant width
    D = np.diff(P, axis=0); D /= np.linalg.norm(D, axis=1)[:, None]
    T[0], T[-1] = D[0], D[-1]
    for i in range(1, len(P) - 1): T[i] = D[i - 1] + D[i]
    T /= np.linalg.norm(T, axis=1)[:, None]
    if up is not None:
        U = np.asarray(up, float)
        N = np.cross(U, T); N /= np.linalg.norm(N, axis=1)[:, None]
        return T, N, np.cross(T, N)
    a = np.array([0, 0, 1.0]) if abs(T[0][2]) < 0.9 else np.array([1.0, 0, 0])
    n = np.cross(a, T[0]); n /= np.linalg.norm(n)
    N = [n]
    for i in range(1, len(P)):
        n = N[-1] - T[i] * (N[-1] @ T[i]); N.append(n / np.linalg.norm(n))
    N = np.array(N)
    return T, N, np.cross(T, N)


def tube(path, r, mat, seg=20, cap0="flat", cap1="flat", split=0.25, inward=False, lo=6, bev=None):
    """Round tube along a path. r: radius or one per path point. Caps: flat (with a small bevel), round, None."""
    seg = Q.s(seg, lo)
    P = np.asarray(path, float)
    R = np.full(len(P), r, float) if np.isscalar(r) else np.asarray(r, float)
    T, N, B = frames(P)
    C, RR, NN, BB = [], [], [], []

    def add(c, rad, i): C.append(c); RR.append(rad); NN.append(N[i]); BB.append(B[i])

    def cap(kind, i, sgn):
        rows = []
        if kind == "round":
            k = Q.b(5)
            for j in range(1, k + 1):
                a = j / k * math.pi / 2
                rows.append((P[i] + sgn * T[i] * R[i] * math.sin(a), R[i] * math.cos(a) if j < k else 0.0))
        elif kind == "flat":
            b = bev if bev is not None else min(R[i] * 0.25, 0.0008)
            if Q.hi(): rows += [(P[i] + sgn * T[i] * b * 0.7, R[i] - b * 0.3)]
            rows += [(P[i] + sgn * T[i] * b, R[i] - b), (P[i] + sgn * T[i] * b, 0.0)]
        return rows

    ncap0 = cap(cap0, 0, -1)[::-1]
    for c, rad in ncap0: add(c, rad, 0)
    for i in range(len(P)): add(P[i], R[i], i)
    ncap1 = cap(cap1, -1, 1)
    for c, rad in ncap1: add(c, rad, len(P) - 1)
    C = np.array(C); RR = np.array(RR); NN = np.array(NN); BB = np.array(BB)
    th = np.linspace(0, 2 * math.pi, seg + 1)
    verts, idx = [], []
    for c, rad, n, b in zip(C, RR, NN, BB):
        if rad < 1e-8: idx.append([len(verts)] * (seg + 1)); verts.append(c)
        else:
            k = len(verts)
            verts += [c + rad * (math.cos(t) * n + math.sin(t) * b) for t in th[:-1]]
            idx.append([k + j % seg for j in range(seg + 1)])
    prof = np.stack([RR, np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]], 1)
    L = arclen(prof)
    n0, n1 = len(ncap0), len(C) - len(ncap1)
    faces, uvs = [], []
    run, start = 0, 0.0
    for i in range(len(C) - 1):
        flat0 = cap0 == "flat" and i < 1; flat1 = cap1 == "flat" and i >= len(C) - 2
        if split and L[i + 1] - start > split and not (flat0 or flat1): run += 1; start = L[i]
        rm = max(RR.max() if not split else max(RR[i], RR[i + 1]), 1e-6)
        for j in range(seg):
            f, u = [], []
            for a, b in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)):
                v = idx[a][b]
                if v in f: continue
                f.append(v)
                if flat0 or flat1: u.append((RR[a] * math.cos(th[b]) + 9, RR[a] * math.sin(th[b]) + (0 if flat0 else 1)))
                else: u.append(((th[b] if RR[a] > 1e-8 else (th[j] + th[j + 1]) / 2) * (R.mean()) + 3 * run, L[a]))
            if len(f) > 2:
                if inward: f = f[::-1]; u = u[::-1]
                faces.append(f); uvs += u
    return mk(verts, faces, uvs, mat)


def loft(sections, mat, cap0=True, cap1=True, split=None):
    """Skin closed outlines with equal point counts. sections: (outline Nx2, z) or (outline, z, (ox, oy)). z ascending = outward."""
    S = []
    for s in sections:
        o = np.asarray(s[0], float); off = s[2] if len(s) > 2 else (0, 0)
        S.append(np.column_stack([o[:, 0] + off[0], o[:, 1] + off[1], np.full(len(o), s[1])]))
    n = len(S[0]); verts = np.vstack(S); faces, uvs = [], []
    per = [np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([s, s[:1]]), axis=0), axis=1))] for s in S]
    pm = max(p[-1] for p in per); L = [0.0]
    for a, b in zip(S, S[1:]): L.append(L[-1] + float(np.median(np.linalg.norm(b - a, axis=1))))
    ref = per[int(np.argmax([p[-1] for p in per]))]
    run, start = 0, 0
    for i in range(len(S) - 1):
        # nearly horizontal bands (lids, ledges) are projected from above
        dz = abs(S[i + 1][0][2] - S[i][0][2]); w = float(np.median(np.linalg.norm(S[i + 1] - S[i], axis=1)))
        horiz = w > 1e-9 and dz < w * 0.5
        for j in range(n):
            k = (j + 1) % n
            q = [(i, j), (i, k), (i + 1, k), (i + 1, j)]
            faces.append([a * n + b for a, b in q])
            if horiz:
                up = 1 if np.abs(S[i + 1]).sum() < np.abs(S[i]).sum() else -1
                uvs += [(S[a][b][0] * up + 11 + 2 * (up > 0), S[a][b][1]) for a, b in q]
            else: uvs += [(ref[b if not (b == 0 and j == n - 1) else n], L[a]) for a, b in q]
    if cap0:
        faces.append([j for j in range(n)][::-1]); uvs += [(-S[0][j][0] + 11, S[0][j][1]) for j in range(n)][::-1]
    if cap1:
        b = (len(S) - 1) * n
        faces.append([b + j for j in range(n)]); uvs += [(S[-1][j][0] + 13, S[-1][j][1]) for j in range(n)]
    return mk(verts, faces, uvs, mat)


def prism(outline, z0, z1, mat, bevel=0.0006, nb=2):
    """Extruded closed outline with rounded top and bottom edges."""
    o = np.asarray(outline, float)
    if bevel <= 0 : return loft([(o, z0), (o, z1)], mat)
    k = Q.b(nb); S = []
    for j in range(k + 1):
        a = j / k * math.pi / 2
        S.append((inset(o, bevel * (1 - math.sin(a))), z0 + bevel * (1 - math.cos(a))))
    for j in range(k, -1, -1):
        a = j / k * math.pi / 2
        S.append((inset(o, bevel * (1 - math.sin(a))), z1 - bevel * (1 - math.cos(a))))
    return loft(S, mat)


def inset(o, d):
    """Move a counter-clockwise outline inwards by d."""
    if d == 0: return o
    a = o - np.roll(o, 1, 0); b = np.roll(o, -1, 0) - o
    def unit(v): l = np.linalg.norm(v, axis=1)[:, None]; return v / np.maximum(l, 1e-12)
    na, nb = unit(a), unit(b)
    na = np.column_stack([-na[:, 1], na[:, 0]]); nb = np.column_stack([-nb[:, 1], nb[:, 0]])
    m = na + nb; m /= np.maximum((m * m).sum(1)[:, None] / 2, 0.35)
    return o + m * d


def box(c, s, mat, r=0.001, n=3):
    """Rounded box centred at c with size s."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*s, 1)), verts=bm.verts)
    r = min(r, min(s) * 0.499)
    if r > 0: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=Q.b(n), profile=0.5, affect="EDGES", clamp_overlap=True)
    return bm_obj(bm, mat, c)


def bm_obj(bm, mat, c=(0, 0, 0)):
    me = bpy.data.meshes.new("part"); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    ob = bpy.data.objects.new("part", me); bpy.context.scene.collection.objects.link(ob)
    if mat is not None: me.materials.append(mat)
    ob.data.transform(Matrix.Translation(Vector(c)))
    return uv_box(ob)


def sweep(path, outline, mat, up=(1, 0, 0), scale=None, caps=True):
    """Sweep a closed 2D outline (or a list with one per path point) along a path. Outline x follows `up`, y follows up x travel."""
    P = np.asarray(path, float); O = [np.asarray(q, float) for q in outline] if isinstance(outline, list) else [np.asarray(outline, float)] * len(P)
    o = O[0]; T, N, B = frames(P, up)
    if scale is None: scale = [(1, 1)] * len(P)
    S = np.array([[P[i] + B[i] * q[0] * scale[i][0] + N[i] * q[1] * scale[i][1] for q in O[i]] for i in range(len(P))])
    n = len(o); verts = S.reshape(-1, 3); faces, uvs = [], []
    pc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([o, o[:1]]), axis=0), axis=1))]; L = arclen(P)
    area = 0.5 * float(np.sum(o[:, 0] * np.roll(o[:, 1], -1) - np.roll(o[:, 0], -1) * o[:, 1]))
    # B x N = -T, so a counter-clockwise outline in (B, N) needs reversed winding
    rev = area > 0
    for i in range(len(P) - 1):
        for j in range(n):
            k = (j + 1) % n
            q = [(i, j), (i, k), (i + 1, k), (i + 1, j)]
            u = [(pc[j], L[i]), (pc[j + 1], L[i]), (pc[j + 1], L[i + 1]), (pc[j], L[i + 1])]
            if rev: q = q[::-1]; u = u[::-1]
            faces.append([a * n + b for a, b in q]); uvs += u
    if caps:
        c0 = list(range(n)); c1 = [(len(P) - 1) * n + j for j in range(n)]
        u0 = [(q[0] + 9, q[1]) for q in o]; u1 = [(q[0] + 10, q[1]) for q in o]
        if not rev: c0, u0, c1, u1 = c0[::-1], u0[::-1], c1, u1
        else: c1, u1 = c1[::-1], u1[::-1]
        faces += [c0, c1] if True else []
        uvs += u0 + u1
    ob = mk(verts, faces, uvs, mat)
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()
    return ob


def boolean(ob, cutters, op="DIFFERENCE", solver="EXACT"):
    cut = join(cutters) if isinstance(cutters, list) else cutters
    m = ob.modifiers.new("b", "BOOLEAN"); m.object = cut; m.operation = op; m.solver = solver
    if solver == "EXACT": m.use_self = False
    mat = ob.data.materials[0] if ob.data.materials else None
    apply_mods(ob)
    bpy.data.objects.remove(cut)
    ob.data.materials.clear()
    if mat: ob.data.materials.append(mat)
    ob.data.polygons.foreach_set("material_index", np.zeros(len(ob.data.polygons), np.int32))
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
    bm.to_mesh(ob.data); bm.free()
    ob.data.polygons.foreach_set("use_smooth", np.ones(len(ob.data.polygons), bool))
    return uv_box(ob)


def ring(c, d, R, r, mat, seg=40, sides=8):
    """Torus of radius R around the axis d."""
    a = np.linspace(0, 2 * math.pi, Q.b(sides - 1) + 2)
    return move(lathe([(R + r * math.cos(t), r * math.sin(t)) for t in a], mat, seg, lo=10), c, along(d))


def helix(r, z0, z1, turns, per=14, phase=0.0):
    n = max(8, int(turns * per * (1 if Q.hi() else 0.5)))
    a = np.linspace(0, turns * 2 * math.pi, n + 1) + phase
    return np.stack([r * np.cos(a), r * np.sin(a), np.linspace(z0, z1, n + 1)], 1)


# ------------------------------------------------------------------ common product parts
def suction_cup(mat, d=0.032, h=0.011, knob=0.006, at=(0, 0, 0)):
    """Cup whose rim touches the glass plane y = at.y and whose nipple points to -Y (into the tank)."""
    R = d / 2
    if Q.hi():
        prof = [(0, h * 0.34), (R - 0.0012, 0.0002), (R, 0.0005), (R - 0.0006, 0.0014), (R * 0.76, 0.0028), (R * 0.50, 0.0052), (knob * 1.10, h * 0.62), (knob * 0.62, h * 0.80), (knob * 0.62, h * 0.95), (knob * 0.98, h * 1.04), (knob * 0.98, h * 1.20), (knob * 0.7, h * 1.32), (0, h * 1.35)]
    else: prof = [(0, 0.0004), (R, 0.0004), (R * 0.8, 0.0026), (knob, h * 0.6), (knob, h * 1.3), (0, h * 1.35)]
    return move(lathe(prof, mat, 38, lo=10), at, (90, 0, 0))


def rib(c, s, mat, r=0.0005):
    """Cheap moulded rib: a box with one bevel segment, the baked bevel does the rest."""
    return box(c, s, mat, r if Q.hi() else 0, 1)


def gland(mat, p, d, r=0.0045, L=0.016):
    """Ribbed strain relief for a cable leaving at p along d."""
    prof = [(0, -0.002), (r * 1.25, -0.002), (r * 1.25, 0.0015)]
    n = 4 if Q.hi() else 1
    for i in range(n):
        z = 0.002 + i * (L - 0.003) / n; w = (L - 0.003) / n; k = r * (1.12 - 0.34 * i / n)
        prof += [(k, z), (k, z + w * 0.55), (k * 0.74, z + w * 0.62), (k * 0.74, z + w * 0.98)]
    prof += [(r * 0.62, L), (0, L)]
    return move(lathe(prof, mat, 16), p, along(d))


def hexhead(mat, p, d, r=0.0028, h=0.0018):
    """Button-head screw with a hex socket."""
    prof = fillet([(0, 0), (r, 0), (r, h * 0.35), (r * 0.72, h), (r * 0.5, h), (r * 0.5, h * 0.35), (0, h * 0.35)], [0, 0, h * .4, h * .4, 0, 0, 0], 2)
    return move(lathe(prof, mat, 18, lo=8), p, along(d))


def strainer(bar, core, x, y, z0, z1, r, n=16, rings=3, r_in=None):
    """Slotted intake basket below z0, closed at z1. Bars and rings around a dark core."""
    r_in = r_in or r * 0.6; hi = Q.hi(); out = []
    if not hi: n = max(6, n // 2)
    top = fillet([(r_in * 0.9, z0 + 0.012), (r_in * 1.02, z0 + 0.012), (r_in * 1.02, z0 + 0.006), (r, z0 - 0.001), (r, z0 - 0.006), (r * 0.8, z0 - 0.006)], [0, .0006, .002, .002, .0005, 0], 3)
    out.append(lathe(np.vstack([top[::-1]]), bar, 32, lo=12))
    bot = fillet([(0, z1), (r * 0.72, z1), (r, z1 + 0.005), (r, z1 + 0.011), (r * 0.8, z1 + 0.011), (0, z1 + 0.011)], [0, .003, .003, .0005, 0, 0], 3)
    out.append(lathe(bot, bar, 32, lo=12))
    out.append(lathe([(r * 0.80, z1 + 0.008), (r * 0.80, z0 - 0.003)], core, 20, lo=8))
    zm, L = (z0 + z1) / 2, z0 - z1 - 0.013
    for i in range(n):
        a = 2 * math.pi * i / n; w = 2 * math.pi * r / n * 0.46
        b = box((0, 0, zm), (r * 0.16, w, L), bar, 0, 1)
        out.append(move(b, ((r * 0.92) * math.cos(a), (r * 0.92) * math.sin(a), 0), (0, 0, math.degrees(a))))
    for k in range(rings if hi else 1):
        z = z1 + 0.011 + (z0 - z1 - 0.017) * (k + 1) / ((rings if hi else 1) + 1)
        out.append(lathe(fillet([(r * 0.84, z - 0.0011), (r * 1.005, z - 0.0011), (r * 1.005, z + 0.0011), (r * 0.84, z + 0.0011)], [0, .0004, .0004, 0], 1), bar, 32, lo=12))
    return [move(o, (x, y, 0)) for o in out]
