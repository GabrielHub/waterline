"""Chart segmentation for organic meshes: few, large, low-stretch UV islands (Lloyd clustering on smoothed normals)."""
import heapq, time
import bpy, bmesh
import numpy as np


def _adjacency(me):
    nf = len(me.polygons); le = np.empty(len(me.loops), np.int32); me.loops.foreach_get("edge_index", le)
    lf = np.repeat(np.arange(nf), 3); o = np.argsort(le, kind="stable"); e, f = le[o], lf[o]
    s = np.r_[True, e[1:] != e[:-1]]; st = np.flatnonzero(s); cnt = np.diff(np.r_[st, len(e)]); k = st[cnt == 2]
    return np.c_[f[k], f[k + 1]], e[k]


def segment(me, n, smooth=6, wn=1.0, wd=.35, iters=7, min_faces=24, max_dev=.15):
    nf = len(me.polygons); N = np.empty(nf * 3, np.float32); me.polygons.foreach_get("normal", N); N = N.reshape(-1, 3).astype(float)
    P = np.empty(nf * 3, np.float32); me.polygons.foreach_get("center", P); P = P.reshape(-1, 3).astype(float)
    A = np.empty(nf, np.float32); me.polygons.foreach_get("area", A); A = A.astype(float) + 1e-12
    pr, pe = _adjacency(me); M = N * A[:, None]
    for _ in range(smooth):                                  # ignore small relief when looking for flat-ish regions
        Q = M.copy()
        for a, b in ((0, 1), (1, 0)): np.add.at(Q, pr[:, a], M[pr[:, b]])
        M = Q * .4
    M /= np.linalg.norm(M, axis=1)[:, None] + 1e-20
    frozen = np.zeros(nf + 1, bool); nb = [[] for _ in range(nf)]
    for a, b in pr: nb[a].append(int(b)); nb[b].append(int(a))
    R = np.sqrt(A.sum() / n); rng = np.random.default_rng(0); seeds = [int(rng.integers(nf))]; d = np.full(nf, 9e9)
    for _ in range(n - 1):
        d = np.minimum(d, np.linalg.norm(P - P[seeds[-1]], axis=1) / R + (1 - M @ M[seeds[-1]]) * 2); seeds.append(int(np.argmax(d)))
    seeds = list(dict.fromkeys(seeds))
    for it in range(iters):
        lab = np.full(nf, -1, np.int64); cn = M[seeds].copy(); cp = P[seeds].copy(); h = [(0.0, s, i) for i, s in enumerate(seeds)]; heapq.heapify(h)
        while True:
            while h:
                c, f, l = heapq.heappop(h)
                if lab[f] >= 0: continue
                lab[f] = l
                for g in nb[f]:
                    if lab[g] < 0:
                        q = float(M[g] @ cn[l])
                        if q < max_dev: continue
                        heapq.heappush(h, (c * .0 + wn * (1 - q) + wd * float(np.linalg.norm(P[g] - cp[l])) / R + c * .15, g, l))
            miss = np.flatnonzero(lab < 0)
            if not len(miss): break
            s = int(miss[np.argmax(A[miss])]); seeds.append(s); cn = np.vstack([cn, M[s]]); cp = np.vstack([cp, P[s]]); h = [(0.0, s, len(seeds) - 1)]
        if it == iters - 1: break
        new = []
        for l in range(len(seeds)):
            k = np.flatnonzero(lab == l)
            if not len(k): continue
            m = (M[k] * A[k, None]).sum(0); m /= np.linalg.norm(m) + 1e-20; c = (P[k] * A[k, None]).sum(0) / A[k].sum()
            new.append(int(k[np.argmin((1 - M[k] @ m) + np.linalg.norm(P[k] - c, axis=1) / R)]))
        seeds = new
    A2 = np.bincount(lab, A, minlength=len(seeds)); amin = .12 * A.sum() / n
    while True:                                              # fold crumbs into the neighbour with the longest border
        cnt = np.bincount(lab, minlength=len(seeds)); A2 = np.bincount(lab, A, minlength=len(seeds))
        small = np.flatnonzero((cnt > 0) & ((cnt < min_faces) | (A2 < amin)) & ~frozen[:len(cnt)])
        if not len(small): break
        s = small[np.argmin(A2[small])]; ia, ib = lab[pr[:, 0]] == s, lab[pr[:, 1]] == s; k = pr[ia ^ ib]
        if not len(k): frozen[s] = True; continue
        o = np.where(lab[k[:, 0]] == s, lab[k[:, 1]], lab[k[:, 0]]); lab[lab == s] = np.bincount(o).argmax()
    T = np.full((nf, 3), -1); fill = np.zeros(nf, int)       # sand down the saw teeth along the borders
    for a, b in pr:
        if fill[a] < 3 and fill[b] < 3: T[a, fill[a]] = b; T[b, fill[b]] = a; fill[a] += 1; fill[b] += 1
    for i in range(8):
        L = np.where(T >= 0, lab[T], -1); pick = np.where((L[:, 0] == L[:, 1]) | (L[:, 0] == L[:, 2]), L[:, 0], np.where(L[:, 1] == L[:, 2], L[:, 1], -1))
        f = (pick >= 0) & (pick != lab); f &= (np.arange(nf) + i) % 2 == 0
        lab[f] = pick[f]
    return lab, pr, pe


def tidy(o):
    """Remove the slivers and pinched fans that decimation leaves, so charts unwrap cleanly."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.dissolve_degenerate(bm, dist=2e-5, edges=bm.edges[:])
    bad = [e for e in bm.edges if len(e.link_faces) > 2]
    if bad: bmesh.ops.split_edges(bm, edges=bad)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(o.data); bm.free(); o.data.validate(); o.data.shade_smooth()


def rescue(me, uv, lab, pr):
    """Charts the solver tore apart are cut by facing direction and projected flat instead."""
    nv = len(me.vertices); co = np.empty(nv * 3, np.float32); me.vertices.foreach_get("co", co); vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get("vertex_index", vi); p = co.reshape(-1, 3)[vi].reshape(-1, 3, 3).astype(float)
    st = np.max([np.linalg.norm(uv[:, i] - uv[:, i - 1], axis=1) / (np.linalg.norm(p[:, i] - p[:, i - 1], axis=1) + 1e-6) for i in range(3)], 0); m = lab.max() + 1; worst = np.zeros(m); np.maximum.at(worst, lab, st)
    bad = np.flatnonzero(worst > 8)
    if not len(bad): return lab
    q = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); ax = np.abs(q).argmax(1); face = ax * 2 + (np.take_along_axis(q, ax[:, None], 1)[:, 0] > 0); lab = lab.copy(); isbad = np.isin(lab, bad); idx = np.flatnonzero(isbad); up = {int(i): int(i) for i in idx}
    def root(i):
        while up[i] != i: up[i] = up[up[i]]; i = up[i]
        return i
    e = pr[isbad[pr[:, 0]] & isbad[pr[:, 1]]]
    for a, b in e[(lab[e[:, 0]] == lab[e[:, 1]]) & (face[e[:, 0]] == face[e[:, 1]])]: up[root(int(a))] = root(int(b))
    r = np.array([root(int(i)) for i in idx]); _, inv = np.unique(r, return_inverse=True); lab[idx] = m + inv; o = {0: (1, 2), 1: (2, 0), 2: (0, 1)}
    for i in idx:
        u, w = o[ax[i]]; uv[i] = p[i][:, [u, w]] * (1 if face[i] % 2 else np.array([-1, 1]))
    print(f"  {len(bad)} torn charts projected as {inv.max() + 1} pieces"); return np.unique(lab, return_inverse=True)[1].reshape(-1)


def unwrap(o, n, hidden=None):
    """hidden(centres, normals) -> per-face 0..1; charts nobody sees get fewer texels."""
    t = time.time(); tidy(o); me = o.data; t1 = time.time(); lab, pr, pe = segment(me, n); t2 = time.time(); seam = np.zeros(len(me.edges), bool); seam[pe[lab[pr[:, 0]] != lab[pr[:, 1]]]] = True
    if "uv_seam" not in me.attributes: me.attributes.new("uv_seam", "BOOLEAN", "EDGE")
    me.edges.foreach_set("use_seam", seam)
    if not me.uv_layers: me.uv_layers.new(name="UVMap")
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="ANGLE_BASED", fill_holes=True, margin=.001)
    bpy.ops.uv.unwrap(method="MINIMUM_STRETCH", fill_holes=True, margin=.001, iterations=30, no_flip=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    # Same texel density in every chart, less where it is hidden.
    nl = len(me.loops); uv = np.empty(nl * 2, np.float32); lay = me.uv_layers[0].uv; lay.foreach_get("vector", uv); uv = uv.reshape(-1, 3, 2).astype(float)
    a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; s = np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2
    ar = np.empty(len(me.polygons), np.float32); me.polygons.foreach_get("area", ar); ar = ar + 1e-14; m = lab.max() + 1
    k = np.sqrt(np.bincount(lab, ar, m) / np.maximum(np.bincount(lab, s, m), 1e-12))
    if hidden is not None:
        c = np.empty(len(ar) * 3, np.float32); me.polygons.foreach_get("center", c); q = np.empty(len(ar) * 3, np.float32); me.polygons.foreach_get("normal", q)
        k *= 1 - .6 * np.bincount(lab, ar * hidden(c.reshape(-1, 3), q.reshape(-1, 3)), m) / np.maximum(np.bincount(lab, ar, m), 1e-14)
    uv *= k[lab][:, None, None]; lab = rescue(me, uv, lab, pr); lay.foreach_set("vector", uv.astype(np.float32).ravel())
    me.attributes.new("chart", "INT", "FACE").data.foreach_set("value", lab.astype(np.int32))
    print(f"  {o.name}: {len(np.unique(lab))} charts, {len(me.polygons)} tris, tidy {t1-t:.0f}s segment {t2-t1:.0f}s unwrap {time.time()-t2:.0f}s")


def report(o, path=None):
    """Flipped faces and stretch spread: share of area whose texel density is off by more than 1.6x."""
    me = o.data; n = len(me.loops); uv = np.empty(n * 2, np.float32); me.uv_layers[0].uv.foreach_get("vector", uv); uv = uv.reshape(-1, 3, 2)
    a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; s = (a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2
    ar = np.empty(len(me.polygons), np.float32); me.polygons.foreach_get("area", ar); k = np.abs(s) / np.maximum(ar, 1e-14); m = np.median(k)
    print(f"  uv: flipped {np.mean(s < 0)*100:.2f}%, density off {ar[(k > m*2.5) | (k < m/2.5)].sum()/ar.sum()*100:.1f}% of area")
    if path: np.savez(path, uv=uv, k=np.log2(np.maximum(k, 1e-12) / m) / 2)
