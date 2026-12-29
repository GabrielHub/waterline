"""Leaf, petiole, rhizome and root geometry, natural placement, clump occlusion. Blender frame: Z up, metres."""
import json
import math
from pathlib import Path
import numpy as np
from mathutils.kdtree import KDTree

ROOT = Path(__file__).resolve().parents[3]
ATLAS = ROOT / "assets-src/renders/plants-leafy/atlas"


# --- small vector helpers (plain tuples: many short integrations) ---------------------------------------------
def rot(v, k, a):
    c, s = math.cos(a), math.sin(a)
    d = (v[0] * k[0] + v[1] * k[1] + v[2] * k[2]) * (1 - c)
    return (v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d,
            v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d,
            v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def start_frame(az, el, roll=0.0):
    """Tangent leaves at azimuth az and elevation el; N is the upper (adaxial) side of the leaf."""
    T = (math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el))
    N = (-math.sin(el) * math.cos(az), -math.sin(el) * math.sin(az), math.cos(el))
    return T, rot(N, T, roll) if roll else N


class Curve:
    """Polyline with a transported frame."""
    def __init__(self, P, T, N):
        self.P, self.T, self.N = np.array(P), np.array(T), np.array(N)
        d = np.linalg.norm(np.diff(self.P, axis=0), axis=1)
        self.s = np.concatenate([[0], np.cumsum(d)])
        self.len = float(self.s[-1])

    def at(self, s):
        s = np.asarray(s, float)
        out = []
        for A in (self.P, self.T, self.N):
            out.append(np.stack([np.interp(s, self.s, A[:, i]) for i in range(3)], -1))
        P, T, N = out
        T = T / np.linalg.norm(T, axis=-1, keepdims=True)
        N = N - T * (N * T).sum(-1, keepdims=True)
        N = N / np.linalg.norm(N, axis=-1, keepdims=True)
        return P, T, N


def integrate(p, T, N, steps):
    """steps: iterable of (ds, pitch, yaw, roll). Positive pitch lifts the tip towards N, negative droops it."""
    Ps, Ts, Ns = [p], [T], [N]
    for ds, pitch, yaw, roll in steps:
        if pitch:
            B = cross(T, N)
            T, N = rot(T, B, pitch), rot(N, B, pitch)
        if yaw:
            T = rot(T, N, yaw)
        if roll:
            N = rot(N, T, roll)
        p = (p[0] + T[0] * ds, p[1] + T[1] * ds, p[2] + T[2] * ds)
        Ps.append(p); Ts.append(T); Ns.append(N)
    return Curve(Ps, Ts, Ns)


# --- atlas ------------------------------------------------------------------------------------------------------
class Atlas:
    def __init__(self, sid):
        self.dir = ATLAS / sid
        self.cells = json.loads((self.dir / "cells.json").read_text())
        for c in self.cells.values():
            if c["kind"] == "leaf":
                c["L"], c["R"] = np.array(c["L"]), np.array(c["R"])
                c["halfw"] = float(max(c["L"].max(), c["R"].max()))

    def tagged(self, tag):
        return [k for k, c in self.cells.items() if tag in c["tags"]]


# --- mesh parts ---------------------------------------------------------------------------------------------------
class Part:
    """Geometry with shared smooth normals. sway in 0..1, phase per leaf."""
    def __init__(self, pos, uv, tri, sway, phase, tag=0):
        self.pos, self.uv, self.tri = np.asarray(pos, float), np.asarray(uv, float), np.asarray(tri, int)
        self.sway = np.broadcast_to(np.asarray(sway, float), (len(self.pos),)).copy()
        self.phase, self.tag = phase, tag
        self.nrm = self.normals()

    def normals(self, weld=True):
        p = self.pos
        f = np.cross(p[self.tri[:, 1]] - p[self.tri[:, 0]], p[self.tri[:, 2]] - p[self.tri[:, 0]])
        n = np.zeros_like(p)
        for k in range(3):
            np.add.at(n, self.tri[:, k], f)
        if weld:  # seams of tubes share a position but not a UV
            key = np.round(p / 1e-6).astype(np.int64)
            _, inv = np.unique(key, axis=0, return_inverse=True)
            inv = inv.reshape(-1)
            acc = np.zeros((inv.max() + 1, 3))
            np.add.at(acc, inv, n)
            n = acc[inv]
        l = np.linalg.norm(n, axis=1, keepdims=True)
        return n / np.maximum(l, 1e-12)


def grid_tris(nr, nc, flip=False, mirror=True):
    out = []
    mid = (nc - 1) // 2
    for r in range(nr - 1):
        for c in range(nc - 1):
            a, b, d, e = r * nc + c, r * nc + c + 1, (r + 1) * nc + c, (r + 1) * nc + c + 1
            if mirror and c < mid:
                q = [(a, b, e), (a, e, d)]
            else:
                q = [(a, b, d), (b, e, d)]
            out += [(i, k, j) for i, j, k in q] if flip else q
    return np.array(out, int)


def drop_degenerate(pos, tri, eps=1e-11):
    f = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    return tri[np.linalg.norm(f, axis=1) > eps]


def tube(curve, radii, cell, sides=5, rows=8, s0=0.0, s1=None, v0=0.0, v1=1.0, sway=0.0, phase=0.0, flat=1.0,
         cap=True, bump=None, tag=0):
    """Tube along a curve. The strip wraps mirrored so there is no seam. `radii`: callable on 0..1. `bump(t, ang)` scales the radius."""
    s1 = curve.len if s1 is None else s1
    t = np.linspace(0, 1, rows)
    P, T, N = curve.at(s0 + (s1 - s0) * t)
    B = np.cross(T, N)
    rr = np.array([radii(x) for x in t])
    ang = np.arange(sides + 1) / sides * 2 * math.pi
    pos, uv = [], []
    for i in range(rows):
        for j, a in enumerate(ang):
            aa = 0.0 if j == sides else a
            r = rr[i] * (bump(t[i], aa) if bump else 1.0)
            pos.append(P[i] + (B[i] * math.cos(aa) + N[i] * math.sin(aa) * flat) * r)
            u = abs(1 - 2 * (j / sides))
            uv.append((cell["x0"] + (cell["x1"] - cell["x0"]) * (0.06 + 0.88 * u),
                       cell["y1"] + (cell["y0"] - cell["y1"]) * (0.01 + 0.98 * (v0 + (v1 - v0) * t[i]))))
    tri = grid_tris(rows, sides + 1, flip=False, mirror=False)
    pos, uv = np.array(pos), np.array(uv)
    if cap:
        k = len(pos)
        pos = np.vstack([pos, P[-1] + T[-1] * rr[-1] * 0.8])
        uv = np.vstack([uv, uv[-1 - sides // 2]])
        b = (rows - 1) * (sides + 1)
        tri = np.vstack([tri, [(b + j, b + j + 1, k) for j in range(sides)]])
    sw = sway(t) if callable(sway) else np.full(rows, sway)
    sw = np.repeat(sw, sides + 1)
    if cap:
        sw = np.append(sw, sw[-1])
    p = Part(pos, uv, drop_degenerate(pos, tri), sw, phase, tag)
    # Outward orientation.
    c = P[rows // 2]
    k = (rows // 2) * (sides + 1)
    if np.dot(p.nrm[k], p.pos[k] - c) < 0:
        p.tri = p.tri[:, ::-1]
        p.nrm = -p.nrm
    return p


class Leaf:
    """One leaf: a petiole curve and a blade curve that starts at the petiole's end.

    length: blade length (m, base to tip). pet: petiole length. el/az: starting direction. pet_bend, bend: total pitch in
    radians along petiole and blade (negative droops). hinge: pitch between petiole and blade. fold: V angle of the halves,
    cup: extra curl towards the rim, wave/freq: rim ruffle as a fraction of the half width, and cycles along the blade.
    """
    def __init__(self, atlas, cell, length, base=(0, 0, 0), az=0.0, el=1.0, pet=0.0, pet_r=0.001, pet_bend=0.0, hinge=0.0,
                 bend=0.0, bend_pow=1.0, side=0.0, twist=0.0, roll=0.0, fold=0.15, fold_tip=None, cup=0.0, wave=0.0, freq=3.0, tip=0.0,
                 width=1.0, bumps=0.0, back_bend=0.0, phase=0.0, sway=1.0, flat=0.85, seed=0, pet_cell="petiole", pet_side=0.0, inset=0.0):
        self.__dict__.update({k: v for k, v in locals().items() if k != "self"})
        self.c = atlas.cells[cell]
        rng = np.random.default_rng(seed)
        self.rw = rng.uniform(0, 2 * math.pi, 8)
        self.rf = rng.uniform(0.75, 1.3, 8)
        self.ra = rng.uniform(0.5, 1.0, 8)
        T, N = start_frame(az, el, roll)
        n = 10
        pj = rng.normal(0, 0.03, n)
        st = [(pet / n, pet_bend / n, pet_side / n + pj[i], 0) for i in range(n)] if pet > 0 else [(1e-6, 0, 0, 0)]
        self.pc = integrate(tuple(base), T, N, st)
        p, T, N = tuple(self.pc.P[-1]), tuple(self.pc.T[-1]), tuple(self.pc.N[-1])
        att = self.c["attach"]
        self.fwd = length * (1 - att)
        m = 30
        w = (np.arange(m) + 0.5) / m
        w = w ** bend_pow
        w = w / w.sum()
        h = np.exp(-((np.arange(m) + 0.5) / m) / 0.06)
        h = h / h.sum()
        tw = np.maximum((np.arange(m) + 0.5) / m - 0.72, 0)
        tw = tw / tw.sum()
        bj = rng.normal(0, 0.012, m)
        sj = rng.normal(0, 0.010, m)
        if att > 0:  # peltate or cordate: the blade tilts as one piece at the attachment
            B = cross(T, N)
            T, N = rot(T, B, hinge), rot(N, B, hinge)
            h = h * 0
        self.bc = integrate(p, T, N, [(self.fwd / m, bend * w[i] + hinge * h[i] + tip * tw[i] + bj[i], side / m + sj[i], twist / m)
                                      for i in range(m)])
        self.back = None
        if att > 0:
            bk = length * att
            self.back = integrate(p, tuple(-x for x in T), N, [(bk / 8, back_bend / 8, 0, 0) for _ in range(8)])
        self.total = self.pc.len + self.bc.len
        self.reach = self.total

    def frames(self, s):
        """s in metres from the attachment; negative values run into the basal lobes."""
        P, T, N = self.bc.at(np.maximum(s, 0))
        if self.back is not None and (s < 0).any():
            q = s < 0
            P2, T2, N2 = self.back.at(-s[q])
            P[q], T[q], N[q] = P2, -T2, N2
        return P, T, N

    def rows(self, nr):
        """Row stations 0..1, denser where the outline changes quickly, and half widths that enclose the outline."""
        L, R = self.c["L"], self.c["R"]
        ns = len(L)
        fs = np.linspace(0, 1, ns)
        d = np.abs(np.gradient((L + R) / 2)) * ns
        cost = 1.0 + 1.6 * d / max(self.c["halfw"], 1e-6) * 0.25 + (0.8 * np.exp(-((fs - 1) / 0.08) ** 2))
        cum = np.concatenate([[0], np.cumsum((cost[1:] + cost[:-1]) / 2)])
        st = np.interp(np.linspace(0, cum[-1], nr), cum, fs)
        out = []
        for W in (L, R):
            W = W * 1.0 + 0.004
            w = np.interp(st, fs, W)
            for _ in range(3):  # push rows out until the polyline contains the outline
                gap = W - np.interp(fs, st, w)
                for i in range(nr):
                    a, b = st[max(i - 1, 0)], st[min(i + 1, nr - 1)]
                    k = (fs >= a) & (fs <= b)
                    w[i] += max(0.0, gap[k].max()) * 0.6
            out.append(w)
        return st, out[0], out[1]

    def rim(self, s, side):
        """Ruffle of the blade edge at station s (0..1)."""
        o = 0 if side < 0 else 4
        env = np.sin(np.clip(s, 0, 1) * math.pi) ** 0.5
        q = 0
        for k, (f, a) in enumerate(((1.0, 1.0), (1.73, 0.55), (0.46, 0.7))):
            q = q + a * self.ra[o + k] * np.sin(2 * math.pi * self.freq * f * self.rf[o + k] * s + self.rw[o + k])
        return env * q / 1.5

    def blade(self, nr=14, nc=9, stem=False):
        """stem: adds one narrow row at the foot of the petiole, a cheap petiole for the far LOD."""
        st, L, R = self.rows(nr)
        c = self.c
        att = c["attach"]
        P, T, N = self.frames((st - att) * self.length)
        B = np.cross(T, N)
        tt = np.linspace(-1, 1, nc)
        pos, uv = np.zeros((nr, nc, 3)), np.zeros((nr, nc, 2))
        cx = (c["x0"] + c["x1"]) / 2
        px = (c["x1"] - c["x0"]) / c["w"]
        rows = c["h"] * c["blade"]
        ft = self.fold if self.fold_tip is None else self.fold_tip
        fold = self.fold + (ft - self.fold) * st
        hw = c["halfw"] * self.length * self.width
        for j, t in enumerate(tt):
            W = L if t < 0 else R
            d = np.abs(t) * W * self.length * self.width
            a = fold + 0.5 * self.cup * abs(t)
            lift = d * np.sin(a)
            if self.wave and t:
                lift = lift + self.wave * hw * abs(t) ** 1.7 * self.rim(st, np.sign(t))
            if self.bumps and t:
                lift = lift + self.bumps * hw * math.sin(abs(t) * math.pi) * np.sin(st * 21 + self.rw[3] + t * 2)
            # Left in the image is -B when the tip points up and we look at the upper side.
            pos[:, j] = P + B * (np.sign(t) * d * np.cos(a))[:, None] + N * lift[:, None]
            uv[:, j, 0] = cx + np.sign(t) * np.abs(t) * W * rows * px
            uv[:, j, 1] = c["y0"] + (1 - st) * (c["y1"] - c["y0"]) * c["blade"]
        arc = self.pc.len + np.abs(np.repeat(st - att, nc)) * self.length
        if stem and self.pet > 0:
            P0, T0, N0 = (q[0] for q in self.pc.at(np.array([0.0])))
            foot = P0 + np.cross(T0, N0) * (tt * self.pet_r * 1.3)[:, None]
            pos = np.concatenate([foot[None], pos])
            uv = np.concatenate([np.stack([cx + (uv[0, :, 0] - cx) * 0.5, uv[0, :, 1]], -1)[None], uv])
            arc = np.concatenate([np.zeros(nc), arc])
            nr += 1
        pos, uv = pos.reshape(-1, 3), uv.reshape(-1, 2)
        tri = grid_tris(nr, nc)
        p = Part(pos, uv, drop_degenerate(pos, tri), self.swayf(arc), self.phase, 1)
        k = (nr // 2) * nc + nc // 2
        if np.dot(p.nrm[k], N[min(nr // 2, len(N) - 1)]) < 0:
            p.tri, p.nrm = p.tri[:, ::-1], -p.nrm
        return p

    def swayf(self, arc):
        return self.sway * np.clip(arc / self.total, 0, 1) ** 1.5

    def petiole(self, rows=6, sides=5, under=0.35):
        """Petiole tube that continues as the raised midrib under the blade for `under` of its length."""
        if self.pet <= 0:
            return None
        c = self.atlas.cells[self.pet_cell]
        und = under * self.fwd
        P1, T1, N1 = self.pc.at(np.linspace(0, self.pc.len, 11))
        sb = np.linspace(0, und, 8)[1:]
        P2, T2, N2 = self.bc.at(sb)
        # The rib thins out and sinks into the blade, so it has no visible end.
        drop = (1 - np.linspace(1 / 7, 1, 7))[:, None] ** 1.3 * self.pet_r * 0.62 - np.linspace(0, 1, 7)[:, None] ** 3 * self.pet_r * 0.12
        cv = Curve(np.vstack([P1, P2 - N2 * drop]), np.vstack([T1, T2]), np.vstack([N1, N2]))
        f = self.pc.len / cv.len
        r0 = self.pet_r
        def rad(t):
            if t < f:
                q = t / f
                return r0 * (1.55 - 0.55 * min(1, q * 3.5)) if self.inset == 0 else r0
            return r0 * max(0.06, (1 - (t - f) / max(1 - f, 1e-6)) ** 1.3)
        rr = rows + (3 if under > 0 else 0)
        return tube(cv, rad, c, sides=sides, rows=rr, sway=lambda t: self.swayf(t * cv.len), phase=self.phase, flat=self.flat, cap=False, tag=2)

    def samples(self):
        """Points on blade and petiole used to keep leaves apart: (points, radius)."""
        st = np.linspace(0.12, 0.95, 6)
        att = self.c["attach"]
        P, T, N = self.frames((st - att) * self.length)
        B = np.cross(T, N)
        W = np.interp(st, np.linspace(0, 1, len(self.c["L"])), (self.c["L"] + self.c["R"]) / 2) * self.length * self.width
        pts = [P, P + B * (W * 0.62)[:, None], P - B * (W * 0.62)[:, None]]
        if self.pc.len > 1e-4:
            pts.append(self.pc.at(np.linspace(0.45, 0.95, 3) * self.pc.len)[0])
        return np.vstack(pts)


class Clump:
    """Places leaves one after another. For each leaf several natural candidates are tried, and the one that crosses
    its neighbours, the ground or the shade of upper leaves the least is kept, like a plant that grows towards the light."""
    def __init__(self, rng, ground=0.0, roof=None):
        self.rng, self.leaves, self.pts, self.ground, self.roof = rng, [], np.zeros((0, 3)), ground, roof

    def cost(self, leaf):
        q = leaf.samples()
        w = leaf.c["halfw"] * leaf.length * leaf.width
        c = 8.0 * np.clip((self.ground + 0.004 - q[:, 2]) / 0.01, 0, 3).sum()
        if self.roof is not None:
            c += 8.0 * np.clip((q[:, 2] - self.roof) / 0.01, 0, 3).sum()
        if len(self.pts):
            d = q[:, None] - self.pts[None]
            h2 = d[..., 0] ** 2 + d[..., 1] ** 2
            r = max(0.55 * w, 0.0025)
            c += np.exp(-(h2 + d[..., 2] ** 2) / r ** 2).sum()
            c += 0.12 * np.exp(-(h2 / (1.2 * r) ** 2)).sum()
        return c

    def grow(self, make, tries=14):
        best = None
        for _ in range(tries):
            l = make(self.rng)
            c = self.cost(l)
            if best is None or c < best[0]:
                best = (c, l)
        self.leaves.append(best[1])
        self.pts = np.vstack([self.pts, best[1].samples()])
        return best[1]


# --- merging and occlusion ----------------------------------------------------------------------------------------
class Merged:
    def __init__(self, parts):
        off = np.cumsum([0] + [len(p.pos) for p in parts])
        self.pos = np.vstack([p.pos for p in parts])
        self.nrm = np.vstack([p.nrm for p in parts])
        self.uv = np.vstack([p.uv for p in parts])
        self.tri = np.vstack([p.tri + o for p, o in zip(parts, off)])
        self.sway = np.concatenate([p.sway for p in parts])
        self.phase = np.concatenate([np.full(len(p.pos), p.phase) for p in parts])
        self.ao = np.ones(len(self.pos))


def fib_dirs(n):
    i = np.arange(n) + 0.5
    z = 1 - 2 * i / n
    r = np.sqrt(1 - z * z)
    a = math.pi * (1 + 5 ** 0.5) * i
    return np.stack([r * np.cos(a), r * np.sin(a), z], -1)


def occlude(m, reach, rays=40, cells=44, floor=0.24):
    """Light that reaches each vertex through the clump. Leaf area is binned into a density grid and every direction is
    marched with canopy extinction (Beer-Lambert, half the leaf area faces the ray), weighted towards light from above."""
    p, t = m.pos, m.tri
    e = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    ar = np.linalg.norm(e, axis=1) / 2
    rng = np.random.default_rng(5)
    n = 90000
    k = rng.choice(len(t), n, p=ar / ar.sum())
    u, v = rng.random(n), rng.random(n)
    f = u + v > 1
    u[f], v[f] = 1 - u[f], 1 - v[f]
    q = p[t[k, 0]] + (p[t[k, 1]] - p[t[k, 0]]) * u[:, None] + (p[t[k, 2]] - p[t[k, 0]]) * v[:, None]
    lo = p.min(0)
    size = float(np.ptp(p, axis=0).max())
    h = size / cells
    g = np.zeros((cells + 5,) * 3)
    i = ((q - lo) / h).astype(int) + 2
    np.add.at(g, (i[:, 0], i[:, 1], i[:, 2]), ar.sum() / n / h ** 3)
    for ax in range(3):  # small blur hides the grid
        g = (np.roll(g, 1, ax) + 2 * g + np.roll(g, -1, ax)) / 4
    D = fib_dirs(rays)
    W = 0.25 + 0.75 * np.clip(D[:, 2] + 0.1, 0, 1)
    W[D[:, 2] < -0.3] *= 0.35
    out = np.zeros(len(p))
    steps = np.arange(1.3, max(2.0, reach / h), 1.0) * h
    for d, w in zip(D, W):
        side = np.where(m.nrm @ d > 0, 1.0, -1.0)[:, None]
        o = p + m.nrm * side * h * 0.5
        tau = np.zeros(len(p))
        for s in steps:
            x = o + d * s
            j = np.clip(((x - lo) / h).astype(int) + 2, 0, cells + 4)
            inside = ((x - lo) > -2 * h).all(1) & ((x - lo) < size + 2 * h).all(1)
            tau += g[j[:, 0], j[:, 1], j[:, 2]] * inside * h
        tr = np.exp(-0.55 * tau)
        if d[2] < 0:
            tr *= np.where(p[:, 2] + d[2] * reach < 0, 0.45, 1.0)
        out += w * tr
    out /= W.sum()
    a, b = np.percentile(out, 1.5), np.percentile(out, 92)
    a = min(a, 0.35)
    m.ao = floor + (1 - floor) * np.clip((out - a) / max(b - a, 1e-3), 0, 1) ** 0.9


def transfer_ao(src, dst):
    kd = KDTree(len(src.pos))
    for i, p in enumerate(src.pos):
        kd.insert(p, i)
    kd.balance()
    for i, p in enumerate(dst.pos):
        near = kd.find_n(p, 4)
        w = np.array([1 / (d + 1e-5) for _, _, d in near])
        dst.ao[i] = float((src.ao[[j for _, j, _ in near]] * w).sum() / w.sum())
