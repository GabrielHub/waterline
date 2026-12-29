"""Growth rules for each plant. Every generator returns a geo.Buf for (variant, lod, atlas).

LOD1 keeps the same stems, fronds and leaves (same random streams) with fewer triangles, so the switch does not jump.
"""
import math
import zlib

import numpy as np

import geo
from geo import Buf, Path, disc, ribbon, rot, stem_path, tube, unit

UP = np.array([0, 0, 1.0])
GA = math.pi * (3 - 5**0.5)
D2R = math.pi / 180


def rng_of(*k):
    return np.random.default_rng([zlib.crc32(str(x).encode()) for x in k])


def mix(a, b, t):
    return a + (b - a) * t


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- stem plants

def stem_bunch(pid, v, lod, A, S):
    B = Buf()
    reg = A["reg"]
    H = S["h"] * S.get("hv", (1.0, 0.86, 1.1))[v]
    n = S["n"][v]
    paths = []
    r0 = rng_of(pid, v, "layout")
    order = r0.permutation(n)
    for i in range(n):
        r = rng_of(pid, v, "stem", i)
        q = math.sqrt((i + 0.35) / n)
        az = i * GA + r.uniform(-0.35, 0.35) + v * 1.3
        base = np.array([math.cos(az), math.sin(az), 0]) * q * S["r0"] * r.uniform(0.75, 1.15)
        # heights: tall in the middle and back, a few short young stems at the rim
        h = H * mix(1.0, S.get("short", 0.55), (order[i] / max(n - 1, 1)) ** 1.25 * 0.6 + 0.4 * q ** 2) * r.uniform(0.93, 1.05)
        p = stem_path(r, base - UP * 0.006, h, S["lean"] * (0.35 + q) * r.uniform(0.6, 1.4), S["wob"] * r.uniform(0.5, 1.3),
                      az + r.uniform(-0.7, 0.7), hook=S.get("hook", 0.5) * r.uniform(0.3, 1.0), sag=S.get("sag", 0.0) * r.uniform(0, 1))
        paths.append((p, r, i, 1.0, 0.0))
        for b in range(S.get("branches", 0)):
            if r.random() < S.get("pbranch", 0.4):
                d0 = p.len * r.uniform(0.25, 0.6)
                c = p.at(d0)
                aa = r.uniform(0, 6.28)
                hb = max((p.p[-1][2] - c[2]) * r.uniform(0.35, 0.85), 0.02)
                pb = stem_path(r, c, hb, 0.42, S["wob"], aa, hook=0.95)
                paths.append((pb, rng_of(pid, v, "branch", i, b), i, 0.86, 0.0))
    ztop = max(p.p[:, 2].max() for p, *_ in paths)
    sway = lambda z: 0.93 * np.clip(z / ztop, 0, 1) ** 1.25
    for (p, r, i, sc, _) in paths:
        phase = 0.06 + 0.88 * rng_of(pid, v, "phase", i).random()
        one_stem(B, reg, A["age"], S, p, r, phase, sway, sc, lod)
    return B


def one_stem(B, reg, age, S, p, r, phase, sway, sc, lod):
    L = p.len
    # node distances from the tip: tight in the crown, stretched below
    ds, d, k = [], S.get("tip0", 0.0015), 0
    inter = S["inter"] * r.uniform(0.9, 1.12)
    while d < L - S.get("bare", 0.012) and k < 90:
        ds.append(d)
        d += inter * (S.get("tight", 0.16) + (1 - S.get("tight", 0.16)) * (1 - math.exp(-((k + 0.4) / S["ktip"]) ** 1.5))) * r.uniform(0.86, 1.14)
        k += 1
    # stem
    m = S["rings"][lod]
    sr = np.linspace(0, L, max(3, int(round(L / m)) + 1))
    rad = S["stem_r"] * sc * mix(1.0, S.get("taper", 0.5), smooth(sr / L, 0.45, 1.0))
    P = p.at(sr)
    if lod == 0 and S.get("knots"):
        rad = rad * (1 + 0.06 * np.sin(np.arange(len(sr)) * 2.4))
    tube(B, reg["stem"], P, rad, S["sides"][lod], R=sway(P[:, 2]), G=phase, v_at=sr / L)
    per = S["per"]
    a0 = r.uniform(0, 6.28)
    ax0 = p.dir(L * 0.5)
    X = unit(np.cross(ax0, [0.31, 0.87, 0.12]))
    nn = len(ds)
    for k, d in enumerate(ds):
        s = L - d
        o, axis = p.at(s), p.dir(s)
        x = unit(X - axis * np.dot(X, axis))
        y = np.cross(axis, x)
        young = math.exp(-k / S["kyoung"])
        old = smooth(k / max(nn - 1, 1), 0.55, 1.0)
        cnt = per if np.isscalar(per) else int(per[0] + (r.random() < per[1]))
        stepa = math.pi / cnt if cnt > 1 else 2.4
        skip = r.random(cnt)
        for j in range(cnt):
            ra = r.random(12)                                     # fixed number of draws keeps both LODs in step
            if skip[j] < S.get("loss", 0.25) * old ** 2:
                continue
            keep = 1.0
            if lod == 1 and S.get("keep1", 1.0) < 1:                  # keep1 is lowered by build.py until the budget fits
                if ra[11] > S["keep1"] and k > 1:
                    continue
                keep = S["keep1"] ** -0.35
            az = a0 + k * stepa + j * 2 * math.pi / cnt + (ra[0] - 0.5) * S.get("azj", 0.3)
            rd = x * math.cos(az) + y * math.sin(az)
            ang = (mix(S["ang"][1], S["ang"][2], old) * (1 - young) + S["ang"][0] * young + (ra[1] - 0.5) * S.get("angj", 16)) * D2R
            T = math.cos(ang) * axis + math.sin(ang) * rd
            Nn = math.sin(ang) * axis - math.cos(ang) * rd
            grow = min(1.0, S["len0"] + (1 - S["len0"]) * (k / S["kfull"]) ** 0.9) * (1 - S.get("oldshrink", 0.15) * old)
            ln = S["leaf"] * sc * grow * (0.86 + 0.28 * ra[2]) * keep
            pick = "young" if k < S["kage"][0] + 2.5 * (ra[3] - 0.5) else ("mid" if k < S["kage"][1] + 5 * (ra[3] - 0.5) else "old")
            rg = reg[age[pick][int(ra[4] * len(age[pick])) % len(age[pick])]]
            bend = mix(S["bend"][1], S["bend"][0], young) + (ra[5] - 0.5) * S.get("bendj", 0.5)
            sr0 = float(sway(o[2]))
            rows, cols = S["mesh"][2] if lod else S["mesh"][0 if k < S["knear"] else 1]
            if lod == 0 and k < 3:
                rows = max(2, rows - 1)
            elif lod == 0 and S.get("outer"):                          # spend the triangles where they are seen
                f = float(np.dot(rd[:2], o[:2])) / S["r0"]
                rows = rows + S["outer"] if f > 0.10 else (max(3, rows - 1) if f < -0.35 else rows)
            off = o + rd * S["stem_r"] * sc * 0.6
            ribbon(B, rg, off, T, Nn, ln, rows=rows, cols=cols, wk=S.get("wk", 1.0) * (0.9 + 0.2 * ra[6]) * (keep if lod else 1),
                   bend=bend, bp=S.get("bp", 1.3), twist=(ra[7] - 0.5) * S.get("twist", 0.6), side=(ra[8] - 0.5) * S.get("side", 0.35),
                   roll=(ra[9] - 0.5) * S.get("roll", 0.35), cup=S.get("cup", 0.0), fold=S.get("fold", 0.25) * (0.6 + 0.8 * young),
                   wave=S.get("wave", 0.0) * (0.6 + 0.8 * ra[10]) if lod == 0 else 0.0, wfreq=S.get("wfreq", 3.0), wph=ra[10],
                   R=(sr0, sr0 + 0.07), G=(phase, phase + (ra[0] - 0.5) * 0.08), mirror=ra[2] > 0.5)
        # a few fine white water roots low on the stem
        if lod == 0 and "root" in reg and old > 0.3 and r.random() < S.get("roots", 0.0):
            az = r.uniform(0, 6.28)
            rd = x * math.cos(az) + y * math.sin(az)
            ribbon(B, reg["root"], o, rd * 0.8 - UP * 0.5, UP, r.uniform(0.008, 0.02), rows=3, cols=1, bend=-0.6, width=0.0018,
                   R=(float(sway(o[2])),) * 2, G=(phase, phase))


# mesh: (rows, cols) near the crown, further down the stem, and for LOD1
STEMS = {
    "rotala-rotundifolia": dict(h=0.20, n=(14, 12, 14), r0=0.022, lean=0.11, wob=0.020, hook=0.6, short=0.55, inter=0.0070, ktip=5, tight=0.2,
        per=(2, 0.75), leaf=0.0168, len0=0.34, kfull=5, kyoung=2.6, kage=(8, 16), ang=(24, 70, 98), angj=34, bend=(0.35, -0.75), bendj=0.8, stem_r=0.00062,
        rings=(0.024, 0.06), sides=(3, 3), mesh=((2, 2), (2, 1), (1, 1)), knear=5, fold=0.22, roll=0.9, branches=1, pbranch=0.3, bare=0.02, loss=0.4, roots=0.25, wk=0.92),
    "ludwigia-super-red": dict(h=0.22, n=(11, 10, 12), r0=0.028, lean=0.13, wob=0.020, hook=0.6, short=0.5, inter=0.0120, ktip=4.5, tight=0.15,
        per=2, leaf=0.0305, len0=0.28, kfull=5, kyoung=2.2, kage=(5, 12), ang=(24, 66, 96), angj=28, bend=(0.45, -0.85), bendj=0.7, stem_r=0.0010,
        rings=(0.024, 0.06), sides=(4, 3), mesh=((4, 2), (3, 2), (2, 1)), outer=1, knear=6, fold=0.18, wave=0.12, wfreq=2.2, roll=0.6, branches=1, pbranch=0.35, bare=0.02, loss=0.35, roots=0.3),
    "bacopa-caroliniana": dict(h=0.22, n=(12, 11, 12), r0=0.030, lean=0.14, wob=0.018, hook=0.5, short=0.5, inter=0.0132, ktip=4, tight=0.17,
        per=2, leaf=0.0235, len0=0.30, kfull=4.5, kyoung=2.4, kage=(4, 11), ang=(24, 60, 86), angj=22, bend=(0.55, -0.40), bendj=0.6, stem_r=0.0015,
        rings=(0.024, 0.06), sides=(5, 3), mesh=((4, 2), (3, 2), (2, 1)), knear=6, cup=0.22, fold=0.06, roll=0.5, branches=1, pbranch=0.25, bare=0.02, loss=0.3, roots=0.25, taper=0.65),
    "hygrophila-polysperma": dict(h=0.26, n=(11, 10, 11), r0=0.030, lean=0.13, wob=0.020, hook=0.5, short=0.5, inter=0.0182, ktip=3.8, tight=0.14,
        per=2, leaf=0.046, len0=0.24, kfull=4.5, kyoung=2.0, kage=(3, 9), ang=(20, 60, 92), angj=26, bend=(0.4, -0.95), bendj=0.7, stem_r=0.0012,
        rings=(0.026, 0.07), sides=(4, 3), mesh=((5, 2), (4, 2), (2, 1)), outer=1, knear=6, fold=0.2, wave=0.15, wfreq=2.0, roll=0.6, branches=1, pbranch=0.35, bare=0.025, loss=0.35, roots=0.4),
    "alternanthera-reineckii": dict(h=0.17, n=(11, 10, 11), r0=0.029, lean=0.14, wob=0.015, hook=0.5, short=0.5, inter=0.0112, ktip=4, tight=0.16,
        per=2, leaf=0.044, len0=0.24, kfull=5, kyoung=2.2, kage=(5, 10), ang=(26, 58, 90), angj=26, bend=(0.35, -0.9), bendj=0.7, stem_r=0.0013,
        rings=(0.024, 0.06), sides=(4, 3), mesh=((6, 2), (4, 2), (2, 1)), outer=2, knear=5, fold=0.22, wave=0.17, wfreq=2.0, roll=0.6, branches=1, pbranch=0.3, bare=0.02, loss=0.35, roots=0.2),
    "water-wisteria": dict(h=0.25, n=(10, 9, 11), r0=0.030, lean=0.13, wob=0.016, hook=0.5, short=0.5, inter=0.0200, ktip=3.2, tight=0.13,
        per=2, leaf=0.070, len0=0.22, kfull=4.5, kyoung=2.0, kage=(2, 7), ang=(18, 56, 90), angj=26, bend=(0.4, -0.95), bendj=0.7, stem_r=0.0015,
        rings=(0.028, 0.07), sides=(4, 3), mesh=((5, 4), (4, 2), (2, 1)), outer=1, knear=4, fold=0.15, wave=0.16, wfreq=2.0, roll=0.6, branches=1, pbranch=0.3, bare=0.02, loss=0.3, roots=0.3),
    "cabomba": dict(h=0.29, n=(11, 10, 11), r0=0.028, lean=0.13, wob=0.026, hook=0.5, short=0.55, inter=0.0118, ktip=6, tight=0.18,
        per=2, leaf=0.0285, len0=0.28, kfull=7, kyoung=3.2, kage=(4, 14), ang=(18, 64, 88), angj=26, bend=(0.8, 0.25), bendj=0.8, stem_r=0.0010,
        rings=(0.028, 0.07), sides=(3, 3), mesh=((2, 4), (2, 2), (1, 1)), knear=9, cup=0.40, fold=0.1, roll=0.7, branches=1, pbranch=0.25, bare=0.015, loss=0.25, roots=0.15, side=0.2),
    "hornwort": dict(h=0.29, n=(8, 8, 8), r0=0.028, lean=0.16, wob=0.030, hook=0.5, short=0.55, inter=0.0100, ktip=9, tight=0.15,
        per=8, leaf=0.0200, len0=0.34, kfull=9, kyoung=5.0, kage=(6, 18), ang=(16, 56, 82), bend=(1.2, 0.75), stem_r=0.0008,
        rings=(0.028, 0.08), sides=(3, 3), mesh=((2, 1), (1, 1), (1, 1)), knear=9, wk=1.08, fold=0.0, branches=1, pbranch=0.4, bare=0.01, loss=0.15, azj=0.35, angj=26, roll=2.4, keep1=0.7, twist=1.2),
    "pogostemon-stellatus": dict(h=0.20, n=(9, 9, 9), r0=0.034, lean=0.12, wob=0.014, hook=0.5, short=0.5, inter=0.0138, ktip=5, tight=0.15,
        per=(6, 0.5), leaf=0.048, len0=0.20, kfull=6, kyoung=2.6, kage=(5, 10), ang=(20, 62, 90), angj=22, bend=(0.85, -1.05), bendj=0.8, stem_r=0.0015,
        rings=(0.026, 0.07), sides=(4, 3), mesh=((4, 1), (3, 1), (1, 1)), knear=5, fold=0.0, branches=1, pbranch=0.25, bare=0.018, loss=0.3, azj=0.35, roll=0.7, keep1=0.8, wk=1.0),
}


# ---------------------------------------------------------------- carpets and mosses

def blob(r, n=5, amp=0.16):
    a = r.uniform(0.3, 1, n) * amp / np.arange(1, n + 1) ** 0.6
    p = r.uniform(0, 6.28, n)
    return lambda t: 1 + sum(a[i] * math.sin((i + 1) * t + p[i]) for i in range(n))


class Mound:
    """Irregular low cushion: outline radius and height field."""

    def __init__(self, r, R, h, lumps=5):
        self.R, self.h, self.out = R, h, blob(r)
        self.l = [(r.uniform(-0.6, 0.6) * R, r.uniform(-0.6, 0.6) * R, r.uniform(0.25, 0.5) * R, r.uniform(-0.35, 0.45)) for _ in range(lumps)]

    def edge(self, x, y):
        return math.hypot(x, y) / (self.R * self.out(math.atan2(y, x)))

    def z(self, x, y):
        e = self.edge(x, y)
        if e >= 1:
            return 0.0
        m = 1 + sum(a * math.exp(-((x - cx)**2 + (y - cy)**2) / (2*w*w)) for cx, cy, w, a in self.l)
        return self.h * (1 - e**2.1) ** 1.0 * m

    def normal(self, x, y, e=0.002):
        return unit([(self.z(x-e, y) - self.z(x+e, y)) / (2*e), (self.z(x, y-e) - self.z(x, y+e)) / (2*e), 1.0])

    def pts(self, r, n, lim=0.97):
        """Even, blue-noise like points: sunflower with jitter."""
        out = []
        for i in range(n):
            q = math.sqrt((i + 0.5) / n) * lim
            t = i * GA + r.uniform(-0.5, 0.5)
            rr = q * self.R * self.out(t) * (1 + r.normal() * 0.6 / math.sqrt(n))
            out.append((rr * math.cos(t), rr * math.sin(t)))
        return out


def mound_sheet(B, reg, M, k, rings, segs, phase=0.5, top=1.0):
    """Lower mat that closes the gaps between leaves, textured with the plate seen from above."""
    u0, v0, u1, v1 = reg["uv"]
    V, UV = [(0, 0, M.z(0, 0) * k)], [((u0+u1)/2, (v0+v1)/2)]
    for a in range(1, rings+1):
        q = a / rings
        for s in range(segs):
            t = 2*math.pi*s/segs
            rr = q * M.R * M.out(t) * 1.02
            x, y = rr*math.cos(t), rr*math.sin(t)
            V.append((x, y, M.z(x, y)*k - (0.002 if a == rings else 0)))
            UV.append(((u0+u1)/2 + math.cos(t)*q*0.47*(u1-u0), (v0+v1)/2 + math.sin(t)*q*0.47*(v1-v0)))
    F = [(0, 1+s, 1+(s+1) % segs) for s in range(segs)]
    for a in range(rings-1):
        p, q = 1+a*segs, 1+(a+1)*segs
        for s in range(segs):
            s2 = (s+1) % segs
            F += [(p+s, q+s, q+s2), (p+s, q+s2, p+s2)]
    V = np.array(V)
    B.add(V, UV, F, np.clip(V[:, 2] / max(M.h*1.4, 1e-4), 0, 1) * 0.25, phase)


def gen_monte_carlo(v, lod, A):
    reg = A["reg"]
    r = rng_of("monte-carlo", v)
    B = Buf()
    M = Mound(r, 0.040, (0.011, 0.008, 0.014)[v])
    mound_sheet(B, reg["mat"], M, 0.55, (5, 3)[lod], (20, 12)[lod])
    n = (660, 330)[lod]
    pts = M.pts(rng_of("mcp", v), 660)
    names = A["age"]["mid"]
    for i, (x, y) in enumerate(pts):
        ra = rng_of("mc", v, i).random(16)
        if lod and ra[15] > n / 660:
            continue
        e = min(M.edge(x, y), 1)
        z = M.z(x, y)
        N0 = M.normal(x, y)
        deep = ra[0] ** 1.6
        lift = 0.0045 * ra[8] * (1 - e)
        o = np.array([x, y, z * (1 - 0.5*deep) + 0.0015 + lift])
        ax = unit(N0 + np.array([ra[1]-.5, ra[2]-.5, 0]) * 1.1)            # shoot axis
        sx = unit(np.cross(ax, [math.cos(ra[3]*6.28), math.sin(ra[3]*6.28), 0.1]))
        sw = 0.75*min(1.0, max(0.0, o[2])/0.018)
        G = 0.05 + 0.9*ra[4]
        for s in (1, -1):                                                  # opposite leaf pair
            k = 0 if s > 0 else 1
            L = 0.0061 * (0.72 + 0.5*ra[5+k]) * (1 - 0.25*e**3) * (1.22 if lod else 1)
            an = (0.95 + 0.5*(ra[7]-.5) - 0.35*(1-deep)*(ra[9] < .3))
            T = math.cos(an)*ax + math.sin(an)*sx*s
            Nn = math.sin(an)*ax - math.cos(an)*sx*s
            near = lod == 0 and deep < 0.10
            ribbon(B, reg[names[int(ra[10+k]*len(names)) % len(names)]], o, T, Nn, L, rows=2 if near or (lod == 0 and i % 2) else 1, cols=2 if near or (lod == 0 and i % 2 == 0) else 1,
                   bend=-0.5 + 0.7*(ra[12+k]-.3), fold=0.10, cup=0.10, roll=(ra[14]-.5)*0.5, R=(sw*0.8, min(1.0, sw + 0.10)), G=(G, G))
    return B


def gen_hairgrass(v, lod, A):
    reg = A["reg"]
    B = Buf()
    r = rng_of("hairgrass", v)
    M = Mound(r, 0.036, 0.002)
    H = (0.052, 0.044, 0.060)[v]
    N = 1220
    names = A["age"]["mid"]
    tufts = M.pts(rng_of("hgt", v), 74, 0.95)
    for i in range(N):
        ra = rng_of("hg", v, i).random(14)
        if lod and ra[13] > 0.34:
            continue
        tx, ty = tufts[i % len(tufts)]
        a = ra[0]*6.28
        rr = 0.0032*math.sqrt(ra[1])
        e = min(M.edge(tx, ty), 1)
        o = np.array([tx + math.cos(a)*rr, ty + math.sin(a)*rr, -0.003])
        out = a + (ra[2]-.5)*1.6
        lean = (0.10 + 0.42*ra[3]**1.4)*(1 + 0.35*e)
        T = np.array([math.cos(out)*math.sin(lean), math.sin(out)*math.sin(lean), math.cos(lean)])
        L = H*(0.45 + 0.6*ra[4]**0.7)*(1 - 0.22*e**2)*(1 + 0.18*math.sin(tx*90 + v)*math.cos(ty*80))
        Nn = np.array([-math.cos(out), -math.sin(out), 0.25])
        w = 0.00092*(0.75 + 0.5*ra[5])
        G = 0.05 + 0.9*((i % len(tufts))*0.37 % 1.0)*0.85 + 0.05*ra[6]
        rg = reg[names[int(ra[7]*len(names)) % len(names)]]
        if lod == 0:
            blade(B, rg, o, T, Nn, L, w, -(0.25 + 0.95*ra[8]**1.5), (0, .42, .76, 1), G, (ra[9]-.5)*1.4)
        else:
            blade(B, rg, o, T, Nn, L, w*2.2, -(0.25 + 0.95*ra[8]**1.5), (0, .55, 1), G, 0)
    return B


def blade(B, reg, o, T, N, L, w, bend, ts, G, twist):
    """Grass blade: narrow strip ending in one point. 2k - 1 triangles for k segments."""
    T = unit(T)
    N = unit(N - T*np.dot(N, T))
    S = np.cross(T, N)
    ts = np.array(ts)
    f = np.linspace(0, 1, 13)
    th = bend*f**1.4
    d = np.cos(th)[:, None]*T + np.sin(th)[:, None]*N
    c = np.zeros((13, 3))
    c[1:] = np.cumsum((d[1:]+d[:-1])*0.5, 0)*L/12
    C = np.stack([np.interp(ts, f, c[:, i]) for i in range(3)], 1) + o
    a = twist*ts
    Sr = np.cos(a)[:, None]*S + np.sin(a)[:, None]*N
    hw = w*0.5*np.array([0.95, 1.0, 0.78, 0.0] if len(ts) == 4 else [1.0, 0.9, 0.0])
    u0, v0, u1, v1 = reg["uv"]
    V, UV, R = [], [], []
    m = len(ts) - 1
    for i in range(m):
        vv = v0 + (v1-v0)*(0.01 + 0.98*ts[i])
        V += [C[i] - Sr[i]*hw[i], C[i] + Sr[i]*hw[i]]
        UV += [(u0 + (u1-u0)*0.06, vv), (u1 - (u1-u0)*0.06, vv)]
        R += [ts[i]**1.3]*2
    V.append(C[-1])
    UV.append(((u0+u1)/2, v1 - (v1-v0)*0.01))
    R.append(1.0)
    F = []
    for i in range(m-1):
        a_ = 2*i
        F += [(a_, a_+1, a_+3), (a_, a_+3, a_+2)]
    F.append((2*m-2, 2*m-1, 2*m))
    B.add(V, UV, F, R, G)


def gen_java_moss(v, lod, A):
    reg = A["reg"]
    B = Buf()
    r = rng_of("java", v)
    M = Mound(r, 0.037, (0.011, 0.009, 0.015)[v], 7)
    mound_sheet(B, reg["mat"], M, 0.62, (5, 3)[lod], (20, 12)[lod])
    names = A["age"]["mid"]
    N = 1010
    for i, (x, y) in enumerate(M.pts(rng_of("jmp", v), N, 0.98)):
        ra = rng_of("jm", v, i).random(16)
        if lod and ra[15] > 0.6:
            continue
        e = min(M.edge(x, y), 1)
        N0 = M.normal(x, y)
        a = math.atan2(y, x) + (ra[0]-.5)*4.2
        out = np.array([math.cos(a), math.sin(a), 0])
        up = 0.15 + 1.15*ra[1]*(1 - 0.5*e)
        T = unit(out + N0*up)
        L = 0.0185*(0.6 + 0.75*ra[2])*(1 - 0.25*e)*(1.35 if lod else 1)
        o = np.array([x, y, M.z(x, y)*(0.35 + 0.6*ra[3])])
        G = 0.05 + 0.9*ra[4]
        rg = reg[names[int(ra[5]*len(names)) % len(names)]]
        R1 = 0.35 + 0.6*ra[1]*(1-e)
        ribbon(B, rg, o, T, unit(N0 + (ra[6:9]-.5)*1.4), L, rows=3 if lod == 0 else 1, cols=1, bend=-(0.2 + 1.0*ra[9]) if ra[14] > .25 else 0.5*ra[9],
               twist=(ra[10]-.5)*1.6, side=(ra[11]-.5)*1.2, roll=(ra[12]-.5)*1.2, wk=1.0 + 0.3*ra[13], R=(0.15*R1, R1), G=(G, G))
    return B


def gen_christmas_moss(v, lod, A):
    reg = A["reg"]
    B = Buf()
    r = rng_of("xmas", v)
    M = Mound(r, 0.036, (0.016, 0.012, 0.020)[v], 7)
    mound_sheet(B, reg["mat"], M, 0.6, (5, 3)[lod], (20, 12)[lod])
    ages = A["age"]
    N = 700
    for i, (x, y) in enumerate(M.pts(rng_of("xmp", v), N, 0.94)):
        ra = rng_of("xm", v, i).random(16)
        if lod and ra[15] > 0.88:
            continue
        e = min(M.edge(x, y), 1)
        N0 = M.normal(x, y)
        a = math.atan2(y, x) + (ra[0]-.5)*(1.5 + 3.5*(1-e)**2)
        out = np.array([math.cos(a), math.sin(a), 0])
        T = unit(out + N0*(0.25 + 0.75*ra[1]))
        L = 0.0158*(0.55 + 0.75*ra[2]**1.3)*(1.25 if lod else 1)
        o = np.array([x, y, M.z(x, y)*(0.55 + 0.45*ra[3])])
        G = 0.05 + 0.9*ra[4]
        names = ages["old" if ra[3] < 0.33 else "mid"]
        rg = reg[names[int(ra[5]*len(names)) % len(names)]]
        R1 = 0.3 + 0.55*(1-e)*ra[1]
        ribbon(B, rg, o, T, unit(N0 + (ra[6:9]-.5)*0.55), L, rows=1 if lod else 3 if ra[3] > 0.68 else 2, cols=1 if lod else 2, bend=-(0.7 + 0.9*ra[9]), bp=1.1,
               twist=(ra[10]-.5)*0.6, side=(ra[11]-.5)*0.7, roll=(ra[12]-.5)*0.7, fold=-0.22, R=(0.15*R1, R1), G=(G, G), mirror=ra[13] > .5)
    return B


def gen_moss_ball(v, lod, A):
    reg = A["reg"]
    B = Buf()
    r = rng_of("marimo", v)
    R = (0.028, 0.022, 0.034)[v]
    m = (8, 6)[lod]
    ph = r.uniform(0, 6.28, (6, 3))
    fr = unit_rows(r.normal(size=(6, 3))) * r.uniform(1.5, 4.5, (6, 1))

    def radius(d):
        return R*(1 + 0.022*sum(math.sin(np.dot(fr[i], d)*1.6 + ph[i, 0]) for i in range(6)) / 1.6) * (0.97 if d[2] < -0.6 else 1)
    cen = np.array([0, 0, R*0.96])
    ax = np.eye(3)

    def ball(tile, k, lift):                                   # cube sphere; the seamless tile repeats 2 x 2 on every face
        u0, v0, u1, v1 = reg[tile]["uv"]
        ix, iy = (u1 - u0)*0.002, (v1 - v0)*0.002
        u0, u1, v0, v1 = u0 + ix, u1 - ix, v0 + iy, v1 - iy
        h = m // 2
        for f in range(24):
            nrm = ax[f % 3]*(1 if f % 6 < 3 else -1)
            a = ax[(f+1) % 3]
            b = np.cross(nrm, a)
            pi, pj = f // 6 % 2, f // 12
            V, UV = [], []
            for i in range(h+1):
                for j in range(h+1):
                    x, y = math.tan((2*(pi*h+i)/m-1)*math.pi/4), math.tan((2*(pj*h+j)/m-1)*math.pi/4)
                    d = unit(nrm + a*x + b*y)
                    V.append(cen + d*radius(d)*k)
                    UV.append((u0+(u1-u0)*i/h, v0+(v1-v0)*j/h))
            F = []
            for i in range(h):
                for j in range(h):
                    p = i*(h+1)+j
                    F += [(p, p+h+1, p+h+2), (p, p+h+2, p+1)]
            B.add(V, UV, F, lift, 0.5)
    ball("fur", 0.945, 0.0)
    ball("sh0", 0.963, 0.02)
    if lod == 0:
        ball("sh1", 0.980, 0.04)
    names = A["age"]["mid"]
    N = 2310
    dirs = fib(N)
    for i in range(N):
        ra = rng_of("mb", v, i).random(10)
        if lod and ra[9] > 0.11:
            continue
        d = unit(dirs[i] + (ra[:3]-.5)*0.07)
        tang = unit(np.cross(d, ra[4:7] - .5))
        T = unit(d*(0.45 + 0.75*ra[3]**2) + tang)
        L = R*0.080*(0.75 + 0.6*ra[8])*(1.35 if lod else 1)
        rg = reg[names[int(ra[7]*len(names)) % len(names)]]
        g = (ra[8]*1.7 % 1)*.9 + .05
        ribbon(B, rg, cen + d*radius(d)*(0.922 if lod else 0.950), T, d, L, rows=1, cols=1, wk=1.15 if lod else 1.0, R=(0.02, 0.10), G=(g, g))
    return B


def unit_rows(a):
    return a / np.linalg.norm(a, axis=1, keepdims=True)


def fib(n):
    i = np.arange(n) + 0.5
    z = 1 - 2*i/n
    s = np.sqrt(1 - z*z)
    return np.stack([s*np.cos(GA*i), s*np.sin(GA*i), z], 1)


# ---------------------------------------------------------------- floating plants

def hang_root(B, rg, o, L, w, ra, lod, G, rows=(6, 2), cross=False, drift=0.35):
    a = ra[0]*6.28
    side = np.array([math.cos(a), math.sin(a), 0])
    T = unit(-UP + side*drift*(0.3 + ra[1]))
    for c in range(2 if cross and lod == 0 else 1):
        ribbon(B, rg, o, T, np.cross(T, [math.cos(a*2+c*1.57), math.sin(a*2+c*1.57), 0.2]), L, rows=rows[lod], cols=1, bend=(ra[2]-.5)*0.9 + 0.15, bp=0.8,
               side=(ra[3]-.5)*0.8, twist=(ra[4]-.5)*4.4, width=w, R=(0.0, 1.0), G=(G, G))


def two_sided(B, top, under, C, X, Y, r, segs, rings, thick, shape, G, lod, R=0.0, a0=0.0):
    """Floating leaf: upper skin and a pale spongy lower skin that bulges down and closes at the rim."""
    disc(B, top, C, X, Y, r, segs, rings, shape, R=R, G=G, a0=a0)
    disc(B, under, C, X, Y, r*0.995, segs, max(1, rings - (lod == 0 and rings > 1)), (lambda q, t: shape(q, t) - thick*(1 - q**4) - 0.004), R=R, G=G, flip=True, a0=a0)


def gen_frogbit(v, lod, A):
    reg = A["reg"]
    B = Buf()
    tops, unders, roots = A["age"]["top"], A["age"]["under"], A["age"]["root"]
    cen = [[(0, 0, 1.0), (0.062, 0.022, 0.72), (-0.030, 0.056, 0.55), (-0.052, -0.036, 0.66)], [(0, 0, 1.08), (0.058, -0.034, 0.6), (-0.048, 0.034, 0.5)],
           [(-0.02, 0, 0.9), (0.048, 0.030, 0.85), (0.018, -0.056, 0.6), (-0.066, 0.040, 0.45), (-0.062, -0.040, 0.42)]][v]
    for c, (cx, cy, s) in enumerate(cen):
        r = rng_of("frog", v, c)
        o = np.array([cx, cy, 0.0])
        G = 0.05 + 0.9*r.random()
        n = max(4, int(round(8*s)))
        a0 = r.uniform(0, 6.28)
        for i in range(n):
            ra = rng_of("frl", v, c, i).random(12)
            y = i / n                                                          # 0 oldest and outermost, 1 youngest
            az = a0 + i*GA + (ra[0]-.5)*0.3
            d = np.array([math.cos(az), math.sin(az), 0])
            rad = 0.0150*s*mix(1.0, 0.45, y**1.6)*(0.9 + 0.22*ra[1])
            dist = rad*0.95 + 0.017*s*mix(1.0, 0.25, y)*(0.8 + 0.4*ra[2])
            z = 0.0010 + 0.0013*i*0.55 + 0.006*s*y**2
            tilt = -0.05 + 0.10*(ra[3]-.5) + 0.55*y**2.5
            X = unit(d*math.cos(tilt) + UP*math.sin(tilt))
            Y = unit(np.cross(UP, d) + UP*0.10*(ra[4]-.5))
            C = o + d*dist + UP*z
            k = int(ra[5]*len(tops)) % len(tops)
            w1, w2 = ra[6]*6.28, 0.018 + 0.02*ra[7]
            shp = lambda q, t, w1=w1, w2=w2: 0.075*q**2 - 0.05*(1-q)**2 + w2*q**2*math.sin(2*t + w1) + 0.012*q*math.sin(5*t + w1)
            two_sided(B, reg[tops[k]], reg[unders[k]], C, X, Y, rad, (14, 9)[lod], (2, 1)[lod], 0.16, shp, G, lod)
            stem_from = o + d*0.002 - UP*0.003
            Nl = unit(np.cross(X, Y))
            under = lambda q, gap: C - X*rad*0.96*q + Nl*(rad*shp(q, math.pi) - gap)       # a point below the real, cupped leaf
            join, edge = under(0.60, 0.00045*s), under(0.92, 0.0009*s)
            mid = (stem_from + edge)/2 - UP*0.0016
            if lod == 0:
                tube(B, reg["stem"], [stem_from, mid, edge, join], [0.0011*s, 0.0009*s, 0.0007*s, 0.0004*s], 4, R=(0, 0), G=G)
            else:
                tube(B, reg["stem"], [stem_from, join], 0.0009*s, 3, R=(0, 0), G=G)
        m = int(13*s) + 3
        for i in range(m):
            ra = rng_of("frr", v, c, i).random(8)
            if lod and i % 2:
                continue
            p = o + np.array([math.cos(ra[5]*6.28), math.sin(ra[5]*6.28), 0])*0.0035*s - UP*0.002
            hang_root(B, reg[roots[i % len(roots)]], p, (0.052 + 0.055*ra[6])*s**0.6, (0.0052 + 0.0025*ra[7])*(1.3 if lod else 1), ra, lod, G, rows=(7, 3), cross=True)
        if c:
            pa = np.array([cen[0][0], cen[0][1], -0.003])
            e = o - UP*0.003
            side = np.cross(e - pa, UP)
            t = np.linspace(0, 1, 7 if lod == 0 else 3)
            P = pa + (e - pa)*t[:, None] + side*0.13*np.sin(t*math.pi)[:, None] - UP*(0.003*np.sin(t*math.pi))[:, None]
            tube(B, reg["stem"], P, 0.0007, 4 if lod == 0 else 3, R=(0, 0), G=G)
    return B


def gen_red_root(v, lod, A):
    reg = A["reg"]
    B = Buf()
    tops, unders, roots = A["age"]["top"], A["age"]["under"], A["age"]["root"]
    r0 = rng_of("rrf", v)
    nst = (6, 5, 7)[v]
    leaf_id = 0
    placed = []
    Rm = (0.040, 0.034, 0.046)[v]
    for s in range(nst):
        r = rng_of("rrs", v, s)
        G = 0.05 + 0.9*r.random()
        n = int(r.integers(6, 10))
        y = np.arange(n)/(n-1)
        rads = 0.0062*(0.75 + 0.5*r.random(n))*(1 - 0.45*y**3)
        best = None
        for _ in range(90):                                                    # keep the placement that overlaps least and stays in the raft
            t = r.uniform(0, 6.28)
            q = np.array([math.cos(t), math.sin(t), 0])*Rm*math.sqrt(r.random())
            hd = r.uniform(0, 6.28) + np.cumsum(r.uniform(-.26, .26) + r.uniform(-.16, .16, n))
            pts = q + np.cumsum(np.stack([np.cos(hd), np.sin(hd), 0*hd], 1)*rads[:, None]*1.02, 0)
            la = hd + np.where(np.arange(n) % 2, 1, -1)*(1.05 + r.uniform(-.2, .2, n))
            la[-1] = hd[-1]
            ds = np.stack([np.cos(la), np.sin(la), 0*la], 1)
            Cs = pts + ds*rads[:, None]*0.92
            cost = np.maximum(0, np.linalg.norm(Cs, axis=1) - Rm).sum()*0.8 + 0.06*np.linalg.norm(Cs, axis=1).sum()
            for (k, kr) in placed:
                cost += np.maximum(0, (rads + kr)*0.92 - np.linalg.norm(Cs - k, axis=1)).sum()
            if best is None or cost < best[0]:
                best = (cost, q, pts, ds, Cs)
        _, q0, pts, ds, Cs = best
        chain = [mix(pts[0], q0, 0.45) - UP*0.0013] + [k - UP*0.0010 for k in pts]
        for i in range(n):
            y, rad, p, d, C = i/(n-1), rads[i], pts[i], ds[i], Cs[i].copy()
            for (q, qr) in placed:                                              # push overlapping leaves apart
                dd = C - q
                dd[2] = 0
                g = np.linalg.norm(dd)
                if 1e-6 < g < (rad+qr)*0.86:
                    C = C + dd/g*((rad+qr)*0.86 - g)*0.6
            C[2] = 0.0012 + 0.0009*(leaf_id % 3) + 0.0010*y
            placed.append((np.array([C[0], C[1], 0]), rad))
            tilt = 0.06 + 0.28*y**2 + r.uniform(-.08, .08)
            X = unit(d*math.cos(tilt) + UP*math.sin(tilt))
            Y = unit(np.cross(UP, d) + UP*r.uniform(-.14, .14))
            k = int(r.integers(len(tops)))
            w1 = r.uniform(0, 6.28)
            fold = r.uniform(.10, .22)
            shp = lambda q, t, w1=w1, fold=fold: fold*abs(q*math.sin(t))**1.2 + 0.10*q**2 - 0.10*(1-q)**2 + 0.02*q*math.sin(3*t+w1)
            two_sided(B, reg[tops[k]], reg[unders[k]], C, X, Y, rad, (10, 6)[lod], (2, 1)[lod], 0.12, shp, G, lod)
            if lod == 0:                                                        # short stalk from the stem to the real underside of the leaf
                Nl = unit(np.cross(X, Y))
                to = [C - X*rad*0.96*q + Nl*(rad*shp(q, math.pi) - gap) for q, gap in ((0.90, 0.0006), (0.55, 0.0007))]
                tube(B, reg["stem"], [p - UP*0.0010, *to], [0.00042, 0.00036, 0.00015], 3, R=(0,)*3, G=G)
            nr = 1 + (r.random() < .7) + (r.random() < .4)
            rr = r.random((3, 8))
            for q in range(nr):
                if lod and q:
                    continue
                hang_root(B, reg[roots[(leaf_id+q) % len(roots)]], p - UP*0.0009, 0.018 + 0.030*rr[q][6], 0.0019*(0.8 + .5*rr[q][7])*(1.5 if lod else 1), rr[q], lod, G, rows=(5, 2), drift=0.7)
            leaf_id += 1
        tube(B, reg["stem"], chain, [0.0002, *np.linspace(0.00055, 0.0003, len(chain) - 1)], 5 if lod == 0 else 3, R=(0,)*len(chain), G=G)
    return B


def gen_duckweed(v, lod, A):
    reg = A["reg"]
    B = Buf()
    tops, unders, roots = A["age"]["top"], A["age"]["under"], A["age"]["root"]
    r = rng_of("duck", v)
    M = Mound(r, (0.036, 0.030, 0.040)[v], 0.001)
    target = (46, 36, 50)[v]
    colonies = []
    tries = 0
    while len(colonies) < target and tries < 6000:
        tries += 1
        t, q = r.uniform(0, 6.28), math.sqrt(r.random())
        c = np.array([math.cos(t), math.sin(t)])*q*M.R*M.out(t)
        # clumpy distribution: likes the company of other colonies but does not stack on them
        if colonies:
            g = min(np.linalg.norm(c - k) for k in colonies)
            if g < 0.0046 or (g > 0.0070 and r.random() < 0.93):
                continue
        colonies.append(c)
    for i, c in enumerate(colonies):
        rr = rng_of("dk", v, i)
        G = 0.05 + 0.9*rr.random()
        n = rr.choice([1, 2, 3, 3, 4])
        a0 = rr.uniform(0, 6.28)
        for j in range(n):
            ra = rr.random(12)
            a = a0 + (0, 2.4, -2.2, 0.35)[j] + (ra[0]-.5)*.5
            d = np.array([math.cos(a), math.sin(a), 0])
            rad = 0.00205*(1.0, .92, .8, .62)[j]*(0.85 + .35*ra[1])
            C = np.array([c[0], c[1], 0.0004 + 0.00035*j]) + d*rad*0.92*(n > 1)
            tilt = (ra[2]-.5)*.22
            X = unit(d + UP*tilt)
            Y = unit(np.cross(UP, d) + UP*(ra[3]-.5)*.22)
            k = int(ra[4]*len(tops)) % len(tops)
            shp = lambda q, t: 0.13*(1 - q**2) + 0.05*(1-q)
            two_sided(B, reg[tops[k]], reg[unders[k]], C, X, Y, rad, (8, 5)[lod], (2, 1)[lod], 0.42 if lod == 0 else 0.3, shp, G, lod)
            if not lod or ra[11] < .10:
                w = np.array([math.cos(ra[5]*6.28), math.sin(ra[5]*6.28), 0])
                blade(B, reg[roots[0]], C - UP*0.0006, -UP + w*0.35*ra[6], w, 0.006 + 0.014*ra[7]**1.5, 0.00034 if lod == 0 else 0.0006,
                      (ra[8]-.4)*1.1, (0, .35, .72, 1) if lod == 0 else (0, .5, 1), G, (ra[9]-.5)*2)
    return B


def gen_salvinia(v, lod, A):
    reg = A["reg"]
    B = Buf()
    tops, unders, roots = A["age"]["top"], A["age"]["under"], A["age"]["root"]
    layout = [[(-0.010, -0.040, 1.45, 8), (0.030, -0.020, 1.8, 6), (-0.045, -0.005, 1.1, 6)], [(-0.040, -0.016, 0.35, 8), (0.012, 0.018, 1.2, 5)],
              [(-0.050, -0.030, 0.6, 8), (0.038, -0.040, 1.9, 7), (-0.036, 0.020, 0.9, 5), (0.045, 0.018, 1.3, 4)]][v]
    for s, (x, y, head, n) in enumerate(layout):
        r = rng_of("salv", v, s)
        G = 0.05 + 0.9*r.random()
        p = np.array([x, y, 0.0])
        turn = r.uniform(.05, .17)*(1 if r.random() > .5 else -1)
        chain = [p - UP*0.001]
        for i in range(n):
            q = i/(n-1)
            L = 0.0135*mix(0.95, 0.42, q**2.2)*r.uniform(.9, 1.1)
            head += turn + r.uniform(-.09, .09)
            dirv = np.array([math.cos(head), math.sin(head), 0])
            sidev = np.cross(UP, dirv)
            for sd in (1, -1):
                k = int(r.integers(len(tops)))
                el = 0.12 + 0.75*q**2.5 + r.uniform(-.06, .08)
                T = unit(sidev*sd*math.cos(el) + UP*math.sin(el) + dirv*r.uniform(.05, .3))
                N = unit(UP*math.cos(el) - sidev*sd*math.sin(el))
                o = p - UP*0.0005 - sidev*sd*0.0012                  # the drawn leaf starts a little above the base of its tile
                kw = dict(rows=(6, 2)[lod], bend=0.12 + r.uniform(-.2, .1), side=0.0, R=(0, 0.02), G=(G, G))
                vf = 0.45 + 0.65*q
                ribbon(B, reg[tops[k]], o, T, N, L, cols=(4, 2)[lod], vfold=vf, cup=-0.14, wave=0.04 if lod == 0 else 0, wfreq=2, **kw)
                ribbon(B, reg[unders[k]], o - N*0.0006, T, N, L*0.985, cols=2, vfold=vf, **kw)
                if lod == 0:
                    tube(B, reg["stem"], [p - UP*0.0010, o + T*L*0.12 - N*0.0007, o + T*L*0.34 - N*0.0007], [0.00055, 0.00050, 0.0002], 3, R=(0,)*3, G=G)
            m = 4 if i < n-2 else 2
            rr = r.random((4, 8))
            for j in range(m):
                if lod and j > 1:
                    continue
                hang_root(B, reg[roots[(i+j) % len(roots)]], p - UP*0.0008, (0.018 + 0.026*rr[j][6])*(1 - .5*q), 0.0046*(0.8 + .5*rr[j][7]), rr[j], lod, G, rows=(4, 2), drift=0.8)
            p = p + dirv*L*0.74
            chain.append(p - UP*0.001)
        ends = [chain[0] - unit(chain[1] - chain[0])*0.0035, *chain[:-1], mix(chain[-2], chain[-1], 0.4)]
        tube(B, reg["stem"], ends, [0.00015, *np.linspace(0.0007, 0.0005, len(chain) - 1), 0.00015], 4 if lod == 0 else 3, R=(0,)*len(ends), G=G)
    return B


def gen_water_lettuce(v, lod, A):
    reg = A["reg"]
    B = Buf()
    tops, roots = A["age"]["top"], A["age"]["root"]
    cen = [[(0, 0, 1.0), (0.066, 0.026, 0.42)], [(0, 0, 0.86), (-0.055, 0.030, 0.5), (0.045, -0.046, 0.36)], [(0, 0, 1.12)]][v]
    for c, (cx, cy, s) in enumerate(cen):
        r = rng_of("pistia", v, c)
        o = np.array([cx, cy, -0.002])
        G = 0.05 + 0.9*r.random()
        n = int(round(15*s**0.5))
        a0 = r.uniform(0, 6.28)
        for i in range(n):
            ra = r.random(12)
            y = i/(n-1)
            az = a0 + i*GA + (ra[0]-.5)*.25
            d = np.array([math.cos(az), math.sin(az), 0])
            el = mix(8, 68, y**1.15)*D2R + (ra[1]-.5)*.18
            T = d*math.cos(el) + UP*math.sin(el)
            N = UP*math.cos(el) - d*math.sin(el)
            L = 0.056*s*mix(1.0, 0.36, y**1.7)*(0.9 + .2*ra[2])
            rg = reg[tops[int(ra[3]*len(tops)) % len(tops)]]
            ribbon(B, rg, o + d*0.004*s*(1-y) + UP*0.004*s*y, T, N, L, rows=(8, 4)[lod], cols=(8, 4)[lod], bend=mix(-0.30, 0.42, y) + (ra[4]-.5)*.3, bp=1.2,
                   cup=0.20, wave=0.10 if lod == 0 else 0, wfreq=1.2, wph=ra[5], side=(ra[6]-.5)*.2, roll=(ra[7]-.5)*.25, R=(0, 0.12), G=(G, G), wk=0.95 + .15*ra[8],
                   ts=(0, .16, .34, .52, .68, .81, .90, .96, 1) if lod == 0 else (0, .3, .6, .88, 1), mirror=ra[9] > .5)
        u0, v0, u1, v1 = reg[tops[0]]["uv"]
        pale = dict(uv=[mix(u0, u1, 0.44), mix(v0, v1, 0.10), mix(u0, u1, 0.56), mix(v0, v1, 0.24)])
        tube(B, pale, [o - UP*0.0065*s, o - UP*0.0035*s, o + UP*0.0010*s, o + UP*0.0060*s], np.array([0.0020, 0.0052, 0.0062, 0.0030])*s, 8 if lod == 0 else 5, R=(0,)*4, G=G)
        m = int(30*s) + 6
        for i in range(m):
            ra = rng_of("pir", v, c, i).random(8)
            if lod and i % 2:
                continue
            p = o + np.array([math.cos(ra[5]*6.28), math.sin(ra[5]*6.28), 0])*0.0055*s*ra[6]**0.6 - UP*0.0012*s
            hang_root(B, reg[roots[i % len(roots)]], p, (0.060 + 0.075*ra[7])*s**.6, 0.0062*(1.3 if lod else 1), ra, lod, G, rows=(8, 3), cross=True, drift=0.45)
    return B


def _stem(pid):
    return lambda v, lod, A: stem_bunch(pid, v, lod, A, STEMS[pid])


PLANTS = {
    "rotala-rotundifolia": dict(kind="stem", ao=0.05, covers=["Rotala rotundifolia", "Rotala", "Rotala indica", "Dwarf Rotala", "Rotala macrandra", "Rotala wallichii", "Rotala H'ra"]),
    "ludwigia-super-red": dict(kind="stem", ao=0.05, covers=["Ludwigia palustris", "Ludwigia Super Red", "Ludwigia", "Ludwigia repens", "Ludwigia arcuata", "Ludwigia glandulosa"]),
    "bacopa-caroliniana": dict(kind="stem", ao=0.05, covers=["Bacopa caroliniana", "Bacopa", "Bacopa monnieri", "Moneywort", "Lemon bacopa", "Lysimachia nummularia"]),
    "hygrophila-polysperma": dict(kind="stem", ao=0.06, covers=["Hygrophila polysperma", "Hygrophila", "Dwarf hygrophila", "Hygrophila corymbosa", "Staurogyne repens", "Ammannia"]),
    "alternanthera-reineckii": dict(kind="stem", ao=0.05, covers=["Alternanthera reineckii", "Alternanthera", "AR Mini", "Scarlet temple"]),
    "water-wisteria": dict(kind="stem", ao=0.06, covers=["Hygrophila difformis", "Water wisteria"]),
    "cabomba": dict(kind="stem", ao=0.045, porous=0.4, covers=["Cabomba caroliniana", "Cabomba", "Cabomba furcata", "Fanwort", "Limnophila sessiliflora", "Ambulia", "Myriophyllum"]),
    "hornwort": dict(kind="stem", ao=0.04, porous=0.35, covers=["Ceratophyllum demersum", "Ceratophyllum", "Hornwort", "Elodea", "Egeria densa", "Anacharis", "Najas guadalupensis", "Guppy grass"]),
    "pogostemon-stellatus": dict(kind="stem", ao=0.05, covers=["Pogostemon stellatus", "Pogostemon", "Pogostemon erectus", "Eusteralis stellata"]),
    "monte-carlo": dict(kind="carpet", ao=0.014, gen=gen_monte_carlo, covers=["Micranthemum tweediei", "Monte Carlo", "Micranthemum", "Hemianthus callitrichoides", "Dwarf baby tears", "Glossostigma", "Pearl weed"]),
    "dwarf-hairgrass": dict(kind="carpet", ao=0.025, ao_k=0.75, porous=0.5, gen=gen_hairgrass, covers=["Eleocharis parvula", "Eleocharis acicularis", "Eleocharis", "Dwarf hairgrass", "Lilaeopsis", "Micro sword"]),
    "java-moss": dict(kind="moss", ao=0.012, porous=0.4, gen=gen_java_moss, covers=["Taxiphyllum barbieri", "Java moss", "Taxiphyllum", "Flame moss", "Weeping moss", "Subwassertang"]),
    "christmas-moss": dict(kind="moss", ao=0.015, porous=0.45, gen=gen_christmas_moss, covers=["Vesicularia montagnei", "Christmas moss", "Vesicularia", "Phoenix moss", "Fissidens fontanus", "Riccia fluitans"]),
    "moss-ball": dict(kind="moss", round=True, ao=0.006, ao_k=0.55, porous=0.3, gen=gen_moss_ball, covers=["Aegagropila linnaei", "Marimo", "Marimo moss ball", "Aegagropila"]),
    "frogbit": dict(kind="floating", ao=0.03, ao_k=0.6, gen=gen_frogbit, covers=["Limnobium laevigatum", "Amazon frogbit", "Limnobium", "Frogbit", "Hydrocharis"]),
    "red-root-floater": dict(kind="floating", ao=0.012, ao_k=0.6, gen=gen_red_root, covers=["Phyllanthus fluitans", "Red root floater", "Phyllanthus"]),
    "duckweed": dict(kind="floating", ao=0.006, ao_k=0.5, gen=gen_duckweed, covers=["Lemna minor", "Duckweed", "Lemna", "Spirodela", "Giant duckweed", "Azolla", "Wolffia"]),
    "salvinia": dict(kind="floating", ao=0.02, ao_k=0.6, gen=gen_salvinia, covers=["Salvinia auriculata", "Salvinia", "Salvinia minima", "Salvinia natans", "Water spangles"]),
    "water-lettuce": dict(kind="floating", ao=0.04, ao_k=0.65, gen=gen_water_lettuce, covers=["Pistia stratiotes", "Water lettuce", "Pistia", "Dwarf water lettuce"]),
}
for _p in STEMS:
    PLANTS[_p]["gen"] = _stem(_p)


def _on_floor(gen, z):
    def g(v, lod, A):
        geo.FLOOR = z
        try:
            return gen(v, lod, A)
        finally:
            geo.FLOOR = None
    return g


# Knowledge-base plants without a model of their own: the closest looking model stands in for them.
STAND_INS = {
    "water-wisteria": ["Mexican Oak Leaf", "Mermaid Weed", "Water Violet"],
    "hygrophila-polysperma": ["Sao Paulo Smartweed", "Senegal Tea Plant", "Gay's Pondweed", "Asian Dayflower"],
    "bacopa-caroliniana": ["Cardinal Plant", "Brazilian Pennywort", "Japanese Cress"],
    "rotala-rotundifolia": ["Water Hedge"],
    "pogostemon-stellatus": ["Stargrass", "Rice Paddy Herb", "Purple Limnophila", "Tonina", "Variable Leaf Water Hyacinth"],
    "hornwort": ["Madagascar Waterweed", "Curly Waterweed", "Stream Bogmoss"],
    "monte-carlo": ["Hydrocotyle Japan", "Marsilea Hirsuta", "Marsilea Minuta", "Waterwort"],
    "dwarf-hairgrass": ["Eriocaulon Cinereum", "Utricularia Graminifolia"],
    "christmas-moss": ["Fissidens Nobilis", "Mini Pellia", "Pellia"],
    "java-moss": ["Stringy Moss", "Willow Moss"],
    "frogbit": ["Water Hyacinth"],
}
for _p, _n in STAND_INS.items():
    PLANTS[_p]["covers"] = PLANTS[_p]["covers"] + _n

for _p, _s in PLANTS.items():
    if _s["kind"] != "floating" and _p != "moss-ball":
        _s["gen"] = _on_floor(_s["gen"], 0.001)
