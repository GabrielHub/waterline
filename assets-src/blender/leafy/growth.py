"""Growth forms: rosettes, creeping rhizomes with roots, ribbon leaves that reach the surface, floating-heart plants."""
import math
import numpy as np
from geo import Leaf, Clump, Curve, tube, integrate, start_frame

GOLD = math.radians(137.508)


def lerp(a, b, t):
    return a + (b - a) * t


class Plant:
    """Leaves plus other parts. `parts(lod)` returns geometry for LOD 0 or 1."""
    def __init__(self, atlas, rng, res0, res1, **kw):
        self.atlas, self.rng, self.res = atlas, rng, (res0, res1)
        self.clump = Clump(rng, **kw)
        self.extra = []  # callables lod -> [Part]

    @property
    def leaves(self):
        return self.clump.leaves

    def pick(self, *tags):
        for t in tags:
            c = self.atlas.tagged(t)
            if c:
                return c[self.rng.integers(len(c))]
        raise KeyError(tags)

    def parts(self, lod):
        nr, nc, pr, ps, under = self.res[lod]
        top = max(l.total for l in self.leaves)
        out = []
        for l in self.leaves:
            l.sway = l.sway0 * (l.total / top) ** 0.6 if hasattr(l, "sway0") else (l.total / top) ** 0.6
            k = l.detail if hasattr(l, "detail") else 1.0
            out.append(l.blade(max(3, int(round(nr * k))), nc, stem=pr == 0))
            if pr:
                p = l.petiole(pr, ps, under)
                if p:
                    out.append(p)
        for f in self.extra:
            out += f(lod)
        return out


def rosette(pl, n, L, pet, centre=(0, 0), el=(1.45, 0.65), crown=0.006, az0=None, sink=0.004, young=0.55, old=0.85, tries=14,
            width=(0.92, 1.08), ages=(0.18, 0.80), **shape):
    """n leaves around a crown, youngest in the middle and upright, oldest outside and arching.
    L, pet: length ranges for mature leaves. shape: Leaf keyword -> value, (lo, hi) range, or function(rng, age)."""
    az0 = pl.rng.uniform(0, 6.28) if az0 is None else az0
    order = list(range(n))[::-1]
    for i in order:
        a = i / max(n - 1, 1)
        size = lerp(young, 1, min(1, a / 0.3) ** 0.8) * lerp(1, old, max(0, (a - 0.7) / 0.3))
        tag = "young" if a < ages[0] else "old" if a > ages[1] else "mature"

        def make(r, i=i, a=a, size=size, tag=tag):
            kw = {k: (v(r, a) if callable(v) else r.uniform(*v) if isinstance(v, tuple) else v) for k, v in shape.items()}
            az = az0 + i * GOLD + r.normal(0, 0.22)
            e = lerp(el[0], el[1], a ** 0.8) + r.normal(0, 0.09)
            rr = crown * (0.25 + 0.75 * a)
            b = (centre[0] + math.cos(az) * rr, centre[1] + math.sin(az) * rr, -sink)
            s = size * r.uniform(0.9, 1.08)
            return Leaf(pl.atlas, pl.pick(tag, "mature"), r.uniform(*L) * s, b, az, e, r.uniform(*pet) * s * lerp(0.75, 1.0, a),
                        width=r.uniform(*width), phase=r.uniform(0, 1), seed=int(r.integers(1 << 30)), **kw)
        pl.clump.grow(make, tries)


def creeping(rng, length, heading=0.0, start=(0, 0, 0), wander=0.5, rise=0.0, z=0.003, n=24):
    """A rhizome path that wanders over the ground and lifts slightly at the growing tip."""
    T, N = start_frame(heading, 0.02)
    yaw = np.cumsum(rng.normal(0, 1, n))
    yaw = yaw - yaw.mean()
    yaw = yaw / max(abs(yaw).max(), 1e-6) * wander / n * 2.2
    c = integrate((start[0], start[1], start[2] + z), T, N, [(length / n, rise / n * (1 if i > n * 0.6 else 0), yaw[i], 0) for i in range(n)])
    return c


def rhizome_part(curve, r, cell, rng, nodes, sides=(9, 5), rows=(26, 7), knob=0.20, phase=0.3):
    ph = rng.uniform(0, 6, 4)

    def rad(t):
        end = min(1.0, (1.0 - t) / 0.10 + 0.35) if t > 0.9 else 1.0
        return r * end * (0.82 + 0.18 * min(1, t / 0.08)) * (1 + 0.10 * math.sin(t * 17 + ph[0]) + 0.07 * math.sin(t * 41 + ph[3]))

    def bump(t, a):
        saw = (t * nodes) % 1.0
        return 1 + knob * (saw - 0.5) + 0.09 * math.sin(3 * a + ph[1] + t * 9) + 0.08 * math.sin(2 * a + ph[2] - t * 21)
    return lambda lod: [tube(curve, rad, cell, sides=sides[lod], rows=rows[lod], bump=bump if lod == 0 else None, phase=phase, tag=3)]


def roots(rng, curve, r_rhiz, n, L, rad, cell, sides=(3, 3), rows=(7, 3), down=(-0.5, 0.0), droop=-0.3, keep=(1.0, 0.35), min_z=-0.02):
    """Thin roots from the underside of a rhizome that grip the ground and run into it."""
    items = []
    for i in range(n):
        s = curve.len * (i + rng.uniform(0.1, 0.9)) / n
        P, T, N = (q[0] for q in curve.at(np.array([s])))
        az = math.atan2(T[1], T[0]) + rng.choice([-1, 1]) * rng.uniform(0.7, 2.2)
        e = rng.uniform(*down)
        l = rng.uniform(*L)
        t0, n0 = start_frame(az, e)
        m = 10
        yaw = rng.normal(0, 0.24, m)
        st = [(l / m, droop * rng.uniform(0.3, 1.2) / m + rng.normal(0, 0.10), yaw[k], 0) for k in range(m)]
        p0 = P + np.array([math.cos(az), math.sin(az), -0.5]) * r_rhiz * 0.6
        c = integrate(tuple(p0), t0, n0, st)
        # Creep over the surface first, then dig in.
        t = np.linspace(0, 1, m + 1)
        surf = rng.uniform(0.15, 0.85)
        lift = 0.0005 + 0.0006 * np.abs(np.sin(t * rng.uniform(4, 11) + rng.uniform(0, 6)))
        z = np.where(t < surf, p0[2] * np.clip(1 - t / (surf * 0.45), 0, 1) ** 1.6 + lift, lift - (t - surf) * l * 0.75)
        c.P[:, 2] = np.maximum(z, min_z)
        T = np.gradient(c.P, axis=0)
        T /= np.linalg.norm(T, axis=1, keepdims=True)
        N = np.array([0.0, 0.0, 1.0]) - T * T[:, 2:3]
        c.T, c.N = T, N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
        items.append((Curve(c.P, c.T, c.N), rad * rng.uniform(0.7, 1.2), rng.uniform(0, 0.4), rng.uniform(0, 1)))

    def f(lod):
        out = []
        for c, r, v, ph in items[: max(1, int(len(items) * keep[lod]))]:
            out.append(tube(c, lambda t: r * (1.25 - 0.95 * t), cell, sides=sides[lod], rows=rows[lod], v0=v, v1=v + 0.6, phase=ph, cap=False, tag=4))
        return out
    return f


def epiphyte(pl, curve, n, L, pet, r_rhiz, el=(0.75, 1.25), spread=(0.35, 1.25), tries=16, width=(0.92, 1.08), apex=0.15, back=0.12, **shape):
    """Leaves in two loose ranks along a rhizome. The youngest stand at its growing end."""
    side = 1
    order = pl.rng.permutation(n)
    for i in order:
        a = 1 - (i + 0.5) / n  # 0 at the growing tip
        side = 1 if i % 2 else -1
        tag = "young" if a < apex else "old" if a > 1 - back else "mature"
        size = lerp(0.55, 1.0, min(1, a / 0.25))

        def make(r, a=a, side=side, tag=tag, size=size):
            kw = {k: (v(r, a) if callable(v) else r.uniform(*v) if isinstance(v, tuple) else v) for k, v in shape.items()}
            s = curve.len * np.clip(1 - a + r.normal(0, 0.25 / n), 0.02, 0.985)
            P, T, N = (q[0] for q in curve.at(np.array([s])))
            head = math.atan2(T[1], T[0])
            az = head + side * r.uniform(*spread) * (0.55 + 0.75 * a)
            if a < apex:
                az = head + r.normal(0, 0.5)
            k = size * r.uniform(0.82, 1.1)
            b = P + np.array([math.cos(az) * 0.3, math.sin(az) * 0.3, 0.55]) * r_rhiz
            return Leaf(pl.atlas, pl.pick(tag, "mature"), r.uniform(*L) * k, tuple(b), az, r.uniform(*el), r.uniform(*pet) * k,
                        width=r.uniform(*width), phase=r.uniform(0, 1), seed=int(r.integers(1 << 30)), **kw)
        pl.clump.grow(make, tries)


class Ribbon(Leaf):
    """A strap leaf that rises, meets the surface and streams along it with the current."""
    def __init__(self, atlas, cell, length, base, az, el, halfw, surface, flow, r_turn, rng, sway=1.0, lazy=0.0):
        self.c = atlas.cells[cell]
        self.atlas, self.pet, self.pet_r, self.pc = atlas, 0, 0, None
        self.length = length
        self.width = halfw / (self.c["halfw"] * length)
        self.fold, self.fold_tip, self.cup, self.wave, self.freq, self.bumps = 0.20, 0.05, 0.14, 0.0, 1, 0
        self.phase, self.sway0 = float(rng.uniform(0, 1)), sway
        self.rw, self.rf, self.ra = rng.uniform(0, 6.28, 8), rng.uniform(0.75, 1.3, 8), rng.uniform(0.5, 1, 8)
        self.back, self.fwd = None, length
        m = 90
        ds = length / m
        T, N = start_frame(az, el)
        p = tuple(base)
        P, Ts, Ns = [p], [T], [N]
        k1, k2 = rng.uniform(0.35, 0.9, 2)
        p1, p2 = rng.uniform(0, 6.28, 2)
        lean = rng.uniform(0.03, 0.16)
        turn = 0
        twist = (1 if p1 > math.pi else -1) * (2.0 + 0.4 * p2)  # rad per metre
        for i in range(m):
            s = (i + 1) * ds
            room = surface - p[2]
            fx, fy = math.cos(flow), math.sin(flow)
            sx, sy = -fy, fx
            lift = max(0.0, p[2] / surface) ** 2 * lazy
            wob = lift + 0.16 * math.sin(s * 14 * k1 + p1)
            wob2 = 0.13 * math.sin(s * 11 * k2 + p2)
            up = (fx * (lean + wob) + sx * wob2, fy * (lean + wob) + sy * wob2, 1.0)
            # Steer from upright to level inside the turning radius.
            t = max(0.0, min(1.0, 1 - (room - 0.0015) / r_turn))
            t = t * t * (3 - 2 * t)
            yawf = 0.42 * math.sin(s * 9 * k2 + p1)
            lev = (fx * math.cos(yawf) + sx * math.sin(yawf), fy * math.cos(yawf) + sy * math.sin(yawf), room * 6 - 0.02 + 0.05 * math.sin(s * 34 + p2))
            d = tuple(up[j] * (1 - t) + lev[j] * t for j in range(3))
            l = math.sqrt(sum(x * x for x in d))
            d = tuple(x / l for x in d)
            mixk = min(1.0, ds / 0.018)
            T2 = tuple(T[j] * (1 - mixk) + d[j] * mixk for j in range(3))
            l = math.sqrt(sum(x * x for x in T2))
            T = tuple(x / l for x in T2)
            # The blade turns flat side up as it reaches the surface.
            tgt = (-fx * (1 - t), -fy * (1 - t), t + 0.02) if t > 0 else N
            if t > 0 and turn == 0:  # whichever side already faces up stays up, so the blade never folds over itself
                turn = 1 if sum(N[j] * tgt[j] for j in range(3)) >= 0 else -1
            tgt = tuple(x * (turn or 1) for x in tgt)
            mk = 0.05 + 0.25 * t
            N = tuple(N[j] * (1 - mk) + tgt[j] * mk for j in range(3))
            q = sum(N[j] * T[j] for j in range(3))
            N = tuple(N[j] - T[j] * q for j in range(3))
            l = math.sqrt(sum(x * x for x in N)) or 1
            N = tuple(x / l for x in N)
            # A slow twist on the way up, so that no blade is ever seen edge-on along its whole length.
            w = twist * (1 - t) * ds
            B = (T[1] * N[2] - T[2] * N[1], T[2] * N[0] - T[0] * N[2], T[0] * N[1] - T[1] * N[0])
            N = tuple(N[j] * math.cos(w) + B[j] * math.sin(w) for j in range(3))
            p = tuple(p[j] + T[j] * ds for j in range(3))
            p = (p[0], p[1], min(p[2], surface))
            P.append(p); Ts.append(T); Ns.append(N)
        self.bc = Curve(P, Ts, Ns)
        z = self.bc.at(0.0)
        self.pc = Curve([base, base], [T, T], [N, N])
        self.pc.len = 0.0
        self.total = self.reach = self.bc.len

    def swayf(self, arc):
        return self.sway * np.clip(arc / self.total, 0, 1) ** 1.3

    def petiole(self, *a):
        return None


def tuber(rng, base, az, el, length, r, cell, bend, phase=0.5):
    """Banana-shaped storage root: thick in the middle, blunt tip."""
    T, N = start_frame(az, el)
    c = integrate(base, T, N, [(length / 12, bend / 12, rng.normal(0, 0.03), 0) for _ in range(12)])

    def rad(t):
        return r * max(0.10, (math.sin(math.pi * min(1, 0.16 + 0.80 * t)) ** 0.55)) * (1.0 - 0.25 * max(0, t - 0.6))
    v = rng.uniform(0, 0.3)
    return lambda lod: [tube(c, rad, cell, sides=(8, 4)[lod], rows=(11, 4)[lod], v0=v, v1=v + 0.7, phase=phase, tag=5)]


def bulb(centre, r, h, cell, rng, phase=0.2):
    """Corm or bulb half buried in the substrate."""
    T, N = (0.05, 0.02, 1.0), (1.0, 0, -0.05)
    c = Curve([(centre[0], centre[1], centre[2] + h * k / 8) for k in range(9)], [T] * 9, [N] * 9)
    ph = rng.uniform(0, 6, 2)
    bump = lambda t, a: 1 + 0.07 * math.sin(3 * a + ph[0] + 4 * t) + 0.05 * math.sin(5 * a + ph[1])
    rad = lambda t: r * max(0.08, math.sin(math.pi * (0.06 + 0.88 * t)) ** 0.6)
    return lambda lod: [tube(c, rad, cell, sides=(10, 5)[lod], rows=(9, 4)[lod], bump=bump if lod == 0 else None, phase=phase, tag=5)]
