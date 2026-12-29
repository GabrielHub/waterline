"""Vectorised leaf, stem, disc and card builders for the plants part 2 assets.

Everything works in Blender's Z-up frame and writes plain triangle soups with shared vertices per leaf.
A region (`reg`) is one entry of the atlas JSON made by textures.py:
  uv: [u0, v0, u1, v1]   v0 is the base of the leaf, v1 the tip
  aspect: width / height of the region
  left, right: half-width profile from base to tip as a fraction of the region width
  rad: radius profile by angle for round leaves seen from above, as a fraction of the region width
"""
import math
import numpy as np


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-12)


def rot(axis, a):
    x, y, z = unit(axis)
    c, s = math.cos(a), math.sin(a)
    C = 1 - c
    return np.array([[c + x*x*C, x*y*C - z*s, x*z*C + y*s],
                     [y*x*C + z*s, c + y*y*C, y*z*C - x*s],
                     [z*x*C - y*s, z*y*C + x*s, c + z*z*C]])


def frame_from(direction, up_hint):
    """Tangent T along `direction`, normal N closest to `up_hint`, side S = T x N."""
    T = unit(direction)
    N = np.asarray(up_hint, float) - T * np.dot(up_hint, T)
    if np.linalg.norm(N) < 1e-5:
        N = np.cross(T, [0.3, 0.9, 0.1])
    N = unit(N)
    return T, N, np.cross(T, N)


class Buf:
    """Growing triangle mesh with uv, sway weight and phase per vertex."""

    def __init__(self):
        self.V, self.UV, self.F, self.R, self.G, self.n = [], [], [], [], [], 0

    def add(self, V, UV, F, R, G):
        V = np.asarray(V, float).reshape(-1, 3)
        k = len(V)
        self.V.append(V)
        self.UV.append(np.asarray(UV, float).reshape(-1, 2))
        self.F.append(np.asarray(F, int).reshape(-1, 3) + self.n)
        self.R.append(np.broadcast_to(np.asarray(R, float), (k,)))
        self.G.append(np.broadcast_to(np.asarray(G, float), (k,)))
        self.n += k

    @property
    def tris(self):
        return sum(len(f) for f in self.F)

    def arrays(self):
        return (np.concatenate(self.V), np.concatenate(self.UV), np.concatenate(self.F),
                np.concatenate(self.R), np.concatenate(self.G))


def grid_faces(rows, cols):
    """Triangles of a (rows+1) x (cols+1) vertex grid, diagonals mirrored around the midrib."""
    out = []
    w = cols + 1
    for r in range(rows):
        for c in range(cols):
            a, b, d, e = r*w + c, r*w + c + 1, (r+1)*w + c, (r+1)*w + c + 1
            if c < cols / 2:
                out += [(a, b, e), (a, e, d)]
            else:
                out += [(a, b, d), (b, e, d)]
    return np.array(out)


_faces = {}


def hull(prof, ts):
    """Half-width per row so that the piecewise linear outline contains the leaf outline."""
    x = np.linspace(0, 1, len(prof))
    hw = np.interp(ts, x, prof)
    for i in range(len(ts) - 1):
        m = (x >= ts[i]) & (x <= ts[i+1])
        if not m.any():
            continue
        f = (x[m] - ts[i]) / (ts[i+1] - ts[i])
        d = np.max(prof[m] - (hw[i]*(1-f) + hw[i+1]*f))
        if d > 0:
            hw[i] += d
            hw[i+1] += d
    hw = np.minimum(hw + 0.012, 0.5)
    for i in range(len(ts) - 1):                            # the cap may cut corners, so lift the other end of those segments
        m = (x >= ts[i]) & (x <= ts[i+1])
        if m.any():
            f, p = (x[m] - ts[i]) / (ts[i+1] - ts[i]), prof[m]
            for a, b, g in ((i, i+1, f), (i+1, i, 1 - f)):
                k = g < 0.98
                if k.any():
                    hw[a] = min(0.5, max(hw[a], np.max((p[k] - hw[b]*g[k]) / (1 - g[k]))))
    return hw


FLOOR = None


def ribbon(B, reg, P0, T, N, L, rows=4, cols=2, wk=1.0, bend=0.0, bp=1.0, twist=0.0, side=0.0, roll=0.0,
           cup=0.0, fold=0.0, wave=0.0, wfreq=3.0, wph=0.0, R=(0, 1), G=(0, 0), ts=None, t0=0.0, t1=1.0,
           width=None, mirror=False, vfold=0.0):
    """One leaf blade. bend > 0 curls towards N (adaxial side), bend < 0 droops. Angles in radians."""
    T, N, S = frame_from(T, N)
    if roll:
        M = rot(T, roll)
        N, S = M @ N, M @ S
    ts = np.linspace(0, 1, rows + 1) if ts is None else np.asarray(ts, float)
    rows = len(ts) - 1
    fine = np.linspace(0, 1, 25)
    th = bend * fine**bp
    ph = side * fine
    d = (np.cos(th) * np.cos(ph))[:, None]*T + (np.sin(th))[:, None]*N + (np.cos(th) * np.sin(ph))[:, None]*S
    c = np.zeros((25, 3))
    c[1:] = np.cumsum((d[1:] + d[:-1]) * 0.5, 0) * (L / 24)
    C = np.stack([np.interp(ts, fine, c[:, i]) for i in range(3)], 1) + P0
    D = np.stack([np.interp(ts, fine, d[:, i]) for i in range(3)], 1)
    D /= np.linalg.norm(D, axis=1, keepdims=True)
    Sr = np.cross(D, np.broadcast_to(N, D.shape))
    ln = np.linalg.norm(Sr, axis=1, keepdims=True)
    Sr = np.where(ln > 0.15, Sr / np.maximum(ln, 1e-6), S)
    Nr = np.cross(Sr, D)
    a = twist * ts
    ca, sa = np.cos(a)[:, None], np.sin(a)[:, None]
    Sr, Nr = Sr*ca + Nr*sa, Nr*ca - Sr*sa

    tt = t0 + (t1 - t0) * ts
    W = L / max(t1 - t0, 1e-6) * reg["aspect"] * wk if width is None else width
    lft, rgt = np.asarray(reg["left"]), np.asarray(reg["right"])
    if mirror:
        lft, rgt = rgt, lft
    x = np.linspace(0, 1, len(lft))
    sel = np.linspace(t0, t1, 65)
    hl = hull(np.interp(sel, x, lft), ts)
    hr = hull(np.interp(sel, x, rgt), ts)
    k = np.linspace(-1, 1, cols + 1)
    X = np.where(k[None] < 0, k[None]*hl[:, None], k[None]*hr[:, None])     # fraction of region width
    hm = max(hl.max(), hr.max())
    q = X / hm
    env = np.sin(np.pi * np.clip(ts, 0, 1))**0.6
    z = cup*hm*W*q**2 + fold*hm*W*np.abs(q)
    if wave:
        z = z + wave * W * hm * env[:, None] * np.abs(q)**1.3 * np.sin(2*np.pi*(wfreq*ts[:, None] + wph + (k[None] > 0)*0.37))
    Xw = X*W
    if vfold:                                              # both halves folded up along the midrib by this angle
        z = z + np.abs(Xw)*math.sin(vfold)
        Xw = Xw*math.cos(vfold)
    V = C[:, None] + Xw[..., None]*Sr[:, None] + z[..., None]*Nr[:, None]
    if FLOOR is not None:                                  # leaves that reach the substrate lie on it instead of passing through
        V[..., 2] = np.where(V[..., 2] < FLOOR, FLOOR + (V[..., 2] - FLOOR)*0.12, V[..., 2])
    u0, v0, u1, v1 = reg["uv"]
    uc, uw = (u0+u1)/2, (u1-u0)
    U = uc + (-X if mirror else X) * uw
    Vv = np.broadcast_to((v0 + (v1-v0)*tt)[:, None], U.shape)
    key = (rows, cols)
    if key not in _faces:
        _faces[key] = grid_faces(rows, cols)
    Rr = np.repeat(R[0] + (R[1]-R[0])*ts**1.3, cols+1)
    Gr = np.repeat(G[0] + (G[1]-G[0])*ts**1.3, cols+1)
    B.add(V.reshape(-1, 3), np.stack([U, Vv], -1).reshape(-1, 2), _faces[key], np.clip(Rr, 0, 1), Gr % 1.0 if G[0] >= 1 else np.clip(Gr, 0, 1))
    return C[-1], D[-1]


def tube(B, reg, P, rad, sides=4, R=(0, 1), G=0.0, vrep=1.0, v_at=None, cap=True, a0=0.0):
    """Tube along the polyline P with radii `rad`. The stem region maps once around, `v_at` gives the v fraction per ring."""
    P = np.asarray(P, float)
    n = len(P)
    rad = np.broadcast_to(np.asarray(rad, float), (n,))
    D = np.gradient(P, axis=0)
    D /= np.linalg.norm(D, axis=1, keepdims=True) + 1e-12
    ref = np.array([1.0, 0.0, 0.0]) if abs(D[0][0]) < 0.8 else np.array([0, 1.0, 0])
    a = a0 + np.linspace(0, 2*np.pi, sides + 1)
    X = np.cross(D, ref)
    X /= np.linalg.norm(X, axis=1, keepdims=True) + 1e-12
    Y = np.cross(D, X)
    V = P[:, None] + rad[:, None, None] * (np.cos(a)[None, :, None]*X[:, None] + np.sin(a)[None, :, None]*Y[:, None])
    s = np.linspace(0, 1, n)
    f = (s*vrep) if v_at is None else np.asarray(v_at, float)
    tri = np.abs((f + 1) % 2 - 1) if v_at is None else f                     # ping-pong inside the region
    u0, v0, u1, v1 = reg["uv"]
    U = np.broadcast_to(u0 + (u1-u0)*np.linspace(0.02, 0.98, sides+1), (n, sides+1))
    W = np.broadcast_to((v0 + (v1-v0)*(0.01 + 0.98*tri))[:, None], (n, sides+1))
    F = []
    w = sides + 1
    for r in range(n-1):
        for c in range(sides):
            i = r*w + c
            F += [(i, i+1, i+w+1), (i, i+w+1, i+w)]
    Rr = np.repeat(R[0] + (R[1]-R[0])*s, w) if len(np.shape(R)) and len(R) == 2 else np.repeat(np.asarray(R), w)
    B.add(V.reshape(-1, 3), np.stack([U, W], -1).reshape(-1, 2), F, np.clip(Rr, 0, 1), G)


def disc(B, reg, C, X, Y, r, segs=10, rings=2, shape=None, R=0.0, G=0.0, flip=False, a0=0.0, ring_r=None):
    """Round leaf seen from above. X, Y span the leaf plane; `shape(rho, ang)` returns the offset along the normal / r."""
    X, Y = unit(X), unit(Y)
    Nn = np.cross(X, Y)
    prof = np.asarray(reg["rad"])
    ang = a0 + np.arange(segs) * 2*np.pi/segs
    # containing polygon of the outline
    pa = np.linspace(0, 2*np.pi, len(prof), endpoint=False)
    half = np.pi / segs
    pr = []
    for t in ang:
        dlt = (pa - t + np.pi) % (2*np.pi) - np.pi
        m = np.abs(dlt) <= half*1.02
        pr.append(np.max(prof[m] / np.cos(dlt[m] * 0.55)))
    pr = np.minimum(np.array(pr) + 0.006, 0.499)
    rho = np.linspace(0, 1, rings+1)[1:] if ring_r is None else np.asarray(ring_r, float)
    u0, v0, u1, v1 = reg["uv"]
    uc, vc, uw, vh = (u0+u1)/2, (v0+v1)/2, u1-u0, v1-v0
    cx, cy = reg.get("cen", (0.0, 0.0))
    V, UV, Rr = [np.asarray(C, float) + Nn*r*(shape(0.0, 0.0) if shape else 0)], [(uc + cx*uw, vc + cy*vh)], [0.0]
    for q in rho:
        for j, t in enumerate(ang):
            e = q*pr[j]
            h = shape(q, t) if shape else 0.0
            V.append(C + (X*math.cos(t) + Y*math.sin(t))*e*2*r + Nn*r*h)
            UV.append((uc + (cx + e*math.cos(t))*uw, vc + (cy + e*math.sin(t))*vh))
            Rr.append(q)
    F = [(0, 1+j, 1+(j+1) % segs) for j in range(segs)]
    for k in range(len(rho)-1):
        a, b = 1+k*segs, 1+(k+1)*segs
        for j in range(segs):
            j2 = (j+1) % segs
            F += [(a+j, b+j, b+j2), (a+j, b+j2, a+j2)]
    F = np.array(F)
    if flip:
        F = F[:, ::-1]
    B.add(V, UV, F, R, G)


class Path:
    """Arc-length parametrised curve for a stem."""

    def __init__(self, pts):
        self.p = np.asarray(pts, float)
        seg = np.linalg.norm(np.diff(self.p, axis=0), axis=1)
        self.s = np.concatenate([[0], np.cumsum(seg)])
        self.len = self.s[-1]

    def at(self, d):
        d = np.clip(d, 0, self.len)
        return np.array([np.interp(d, self.s, self.p[:, i]) for i in range(3)]).T

    def dir(self, d):
        e = self.len * 0.01
        return unit(self.at(min(d+e, self.len)) - self.at(max(d-e, 0)))


def stem_path(rng, base, h, lean, wob, az=None, hook=0.0, sag=0.0):
    """Rises from `base` to height about h. `lean` is the sideways travel / h, `hook` bends the base outwards first."""
    az = rng.uniform(0, 2*np.pi) if az is None else az
    s = np.linspace(0, 1, 41)
    o = np.array([math.cos(az), math.sin(az), 0])
    q = np.array([-o[1], o[0], 0])
    f1, f2, p1, p2 = rng.uniform(0.7, 1.4), rng.uniform(0.5, 1.2), rng.uniform(0, 6.28), rng.uniform(0, 6.28)
    out = lean*h*(s**(1.0 + hook*0.0) * (1-hook) + hook*np.sin(np.minimum(s*1.6, 1)*np.pi/2)) + wob*h*(np.sin(2*np.pi*f1*s + p1) - math.sin(p1))*s**0.6
    sde = wob*h*(np.sin(2*np.pi*f2*s + p2) - math.sin(p2))*s**0.6
    z = h*(s - sag*s**3)
    return Path(np.asarray(base, float) + out[:, None]*o + sde[:, None]*q + z[:, None]*np.array([0, 0, 1.0]))
