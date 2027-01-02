"""Bronze lion mask, copper and brass diving helmet, admiralty anchor, key with coins, Victorian gate fragment."""
import math
import numpy as np
from geo import *
from geo import _h
from common import *
from a_marble import arc, travertine, rubble
from pipeline import settle


def forge(ms, mat, vox=0.0004, seed=0, k=0.0, pit=0.0003, wob=0.0003, share=1.0, tris=None, wear_=0.8, chips=0, broad=18, place=None, extra=None, low=None):
    """Metal piece from closed meshes: union, corrosion texture, worn arrises."""
    s = SDF.of(ms[0], vox, pad=0.003) if len(ms) == 1 else SDF.of(ms[:1] + [m for m in ms[1:]], vox, pad=0.003) if not k else None
    if s is None:
        lo = np.min([m.V.min(0) for m in ms], 0) - 0.003; hi = np.max([m.V.max(0) for m in ms], 0) + 0.003; s = SDF(lo, hi, vox)
        for m in ms: s.add(m, k)
    if extra: extra(s)
    s.wear(3, wear_, 80, seed + 1)
    if chips: s.chip(chips, (0.0008, 0.0028), seed + 2, maxcut=0.0008)
    s.displace(lambda P: wob * fbm(P, 45, 3, seed + 3) + pit * fbm(P, 330, 4, seed + 4) - pit * 1.6 * smoothstep(fbm(P, 210, 3, seed + 5), 0.18, 0.5))
    m = local(s.finish(broad=broad)); p = Part(m, mat, share, tris=tris, seed=seed, low=low)
    if place: place(p)
    return p


# ------------------------------------------------------------------ lion mask
def lion_mask():
    """Mask facing -Y, centred on the nose bridge. Returns the SDFs of the mask and of its spout pipe."""
    E = ellipsoid; s = SDF((-0.062, -0.052, -0.066), (0.062, 0.010, 0.062), 0.0004, band=15)
    s.add(lathe([(0, -0.003), (0.0530, -0.003)] + arc((0.0530, 0.0), 0.0030, -90, 90, 8) + [(0.0480, 0.0030), (0.0470, 0.0012), (0, 0.0012)], 260).xf(rot("x", 90), (0, 0.004, -0.003)))
    # Mane: three tiers of flame-shaped locks, each with its own ridges, curling the same way like cast antique work.
    rng = np.random.default_rng(5); th = np.linspace(0, 2 * np.pi, 30, endpoint=False)
    sec = np.stack([np.cos(th), np.sin(th)], 1) * (1 + 0.20 * np.cos(5 * th + 0.6))[:, None]
    for tier, (n, r0, r1, y0, w) in enumerate(((26, 0.030, 0.0545, 0.000, 0.0043), (21, 0.0265, 0.0465, -0.0050, 0.0042), (17, 0.0225, 0.0375, -0.0100, 0.0038))):
        for i in range(n):
            f = 2 * np.pi * (i + 0.5 * (tier % 2)) / n + rng.normal() * 0.04; low = math.cos(f - math.radians(270))      # 1 at the chin
            if tier == 2 and low > 0.60 or tier and low < -0.965: continue
            ln = (r1 - r0) * rng.uniform(0.9, 1.12) * (1 + 0.22 * max(low, 0)); t = np.linspace(0, 1, 34); sw = (1 if math.cos(f) >= 0 else -1) * rng.uniform(0.75, 1.15)
            r = r0 + ln * t; an = f - sw * (0.20 * np.sin(t * np.pi * 1.25) - 0.10 * t); y = y0 - 0.0042 * np.sin(np.pi * np.clip(t * 1.05, 0, 1)) + 0.0030 * t ** 2 - 0.0016 * t ** 6
            P = np.stack([np.cos(an) * r, y, np.sin(an) * r * 1.03 - 0.002], 1); k = np.clip(1.10 * (1 - t ** 2.6), 0.05, 1) * (0.72 + 0.6 * np.sin(np.pi * t ** 0.8)) 
            s.add(sweep(P, sec * [0.62, 1.0], k * w, up=(0, -1, 0), attr=False), 0.0007)
    for x, z1, dx, k in ((-0.0060, 0.050, -0.006, 1.0), (0.0062, 0.049, 0.007, 1.0), (0.0004, 0.0535, 0.003, 1.15)):                # forelock over the parting
        t = np.linspace(0, 1, 34); P = np.stack([x + dx * t + 0.0022 * np.sin(t * 5.0), -0.0120 - 0.0040 * np.sin(np.pi * t) * k + 0.0095 * t, 0.0290 + (z1 - 0.0290) * t], 1)
        s.add(sweep(P, sec * [0.80, 1.0], np.clip(1.10 * (1 - t ** 2.6), 0.05, 1) * 0.0046 * k, up=(0, -1, 0), attr=False), 0.0007)
    # Skull and brow: broad forehead with a parting, brow ridges that climb outwards and drop round the eye.
    s.add(E((0.0268, 0.0200, 0.0290)).xf(t=(0, -0.0010, 0.0045)), 0.0030)
    for x in (-1, 1):
        s.add(E((0.0155, 0.0125, 0.0130)).xf(t=(x * 0.0078, -0.0070, 0.0175)), 0.0060)
        P = spline([(x * 0.0050, -0.0225, 0.0112), (x * 0.0100, -0.0222, 0.0142), (x * 0.0160, -0.0180, 0.0150), (x * 0.0212, -0.0115, 0.0108)], 0.0007); t = np.linspace(0, 1, len(P))
        s.add(sweep(P, circle(1.0, 18), 0.0026 + 0.0016 * np.sin(np.pi * t ** 0.8), attr=False), 0.0040)
        s.add(E((0.0104, 0.0102, 0.0125)).xf(rot("y", x * -14), (x * 0.0188, -0.0104, -0.0050)), 0.0055)                       # cheekbone
    P = spline([(0, -0.0195, 0.0320), (0.0, -0.0222, 0.0230), (0, -0.0246, 0.0150)], 0.0008); s.sub(sweep(P, circle(0.0015, 14), attr=False), 0.0030)
    for x in (-1, 1): s.sub(sweep(spline([(x * 0.0074, -0.0195, 0.0275), (x * 0.0062, -0.0225, 0.0205), (x * 0.0036, -0.0250, 0.0140)], 0.0008), circle(0.0009, 12), attr=False), 0.0022)
    # Bridge: broad and flat like a cat's, widening into the nose.
    nose = [np.c_[superellipse(hw, y, -0.006, 3.0, 60), np.full(60, z)] for z, hw, y in ((0.0180, 0.0064, -0.0205), (0.0110, 0.0062, -0.0243), (0.0040, 0.0070, -0.0280), (-0.0010, 0.0080, -0.0305), (-0.0045, 0.0082, -0.0300))]
    s.add(loft(nose), 0.0036)
    for x in (-1, 1):
        s.add(E((0.0112, 0.0108, 0.0084)).xf(rot("y", x * 12), (x * 0.0080, -0.0222, -0.0118)), 0.0034)                       # muzzle pads, high up against the nose
        s.sub(E((0.0072, 0.0056, 0.0044)).xf(rot("y", x * -16), (x * 0.0126, -0.0226, 0.0066)), 0.0024)                       # socket
        s.add(E((0.0052, 0.0048, 0.0043)).xf(t=(x * 0.0122, -0.0166, 0.0068)), 0.0003)
        s.sub(E((0.0015, 0.0016, 0.0016)).xf(t=(x * 0.0114, -0.0214, 0.0072)), 0.0003)                                         # drilled pupil
        for up_, h in ((1, 0.0037), (-1, 0.0027)):
            t = np.linspace(-1, 1, 28); L = np.stack([x * 0.0123 + x * t * 0.0068, -0.0207 + 0.0046 * t * t + 0.0016 * t, 0.0068 + t * 0.0020 + up_ * h * (1 - np.abs(t) ** 2.2)], 1)
            s.add(sweep(L, circle(0.0011, 12), attr=False), 0.0007)
    # Nose leather: wide wings, narrow foot, comma nostrils, a crease where the fur of the bridge ends.
    s.add(E((0.0084, 0.0046, 0.0040)).xf(t=(0, -0.0302, -0.0040)), 0.0014); s.add(E((0.0036, 0.0040, 0.0052)).xf(t=(0, -0.0300, -0.0078)), 0.0020)
    for x in (-1, 1):
        s.add(E((0.0040, 0.0042, 0.0034)).xf(t=(x * 0.0066, -0.0290, -0.0046)), 0.0012)
        s.sub(sweep(spline([(x * 0.0034, -0.0354, -0.0068), (x * 0.0060, -0.0341, -0.0056), (x * 0.0094, -0.0312, -0.0034)], 0.0005), circle(0.0016, 16), attr=False), 0.0007)
        for r_ in range(3):                                                                                                      # whisker beds
            for q in range(4 - (r_ == 2)):
                an = 0.34 + q * 0.28; s.sub(E((0.0005, 0.0020, 0.0005)).xf(t=(x * (0.0080 + 0.0108 * math.sin(an)), -0.0222 - 0.0104 * math.cos(an) + 0.0004, -0.0098 - r_ * 0.0025)), 0.0004)
        e = SDF.of(E((0.0080, 0.0052, 0.0080)).xf(rot("y", x * 34), (x * 0.0272, -0.0085, 0.0252)), 0.0004); e.sub(E((0.0052, 0.0048, 0.0055)).xf(rot("y", x * 34), (x * 0.0268, -0.0128, 0.0244)), 0.0012); s.add(e.mesh(), 0.0014)
        for k in range(3):                                                                                                       # tufts that fill the ear
            t = np.linspace(0, 1, 18); P = np.stack([x * (0.0225 + 0.0062 * t + 0.0012 * k), -0.0098 - 0.0024 * np.sin(np.pi * t), 0.0205 + 0.0016 * k + (0.0060 - 0.0016 * k) * t], 1)
            s.add(sweep(P, sec * [0.7, 1.0], np.clip(1.05 * (1 - t ** 2.2), 0.05, 1) * 0.0014, up=(0, -1, 0), attr=False), 0.0005)
    s.sub(sweep(spline([(-0.0084, -0.0290, -0.0006), (0, -0.0338, 0.0006), (0.0084, -0.0290, -0.0006)], 0.0006), circle(0.0006, 10), attr=False), 0.0012)
    s.sub(sweep([(0, -0.0352, -0.0110), (0, -0.0325, -0.0190)], circle(0.0008, 10), attr=False), 0.0018)
    # Open jaws with fangs, lower lip, beard, and the spout.
    s.sub(E((0.0108, 0.0170, 0.0062)).xf(t=(0, -0.0265, -0.0218)), 0.0014)
    s.add(E((0.0112, 0.0112, 0.0048)).xf(rot("x", 10), (0, -0.0165, -0.0300)), 0.0022); s.sub(E((0.0082, 0.0100, 0.0036)).xf(t=(0, -0.0190, -0.0262)), 0.0010)
    for x in (-1, 1):
        s.add(sweep([(x * 0.0076, -0.0262, -0.0160), (x * 0.0074, -0.0268, -0.0195), (x * 0.0070, -0.0264, -0.0228)], circle(0.0015, 14), [1, 0.75, 0.15], attr=False), 0.0004)
        s.add(sweep([(x * 0.0062, -0.0225, -0.0282), (x * 0.0062, -0.0236, -0.0255), (x * 0.0060, -0.0236, -0.0238)], circle(0.0012, 14), [1, 0.7, 0.15], attr=False), 0.0004)
    for i in range(5):
        x = (i - 2) * 0.0046; t = np.linspace(0, 1, 26); P = np.stack([x * (1 + 0.5 * t) + 0.0016 * np.sin(t * 5 + i), -0.0190 + 0.0085 * t - 0.0024 * np.sin(t * 3), -0.0315 - 0.0160 * t * (1 - 0.10 * abs(i - 2))], 1)
        s.add(sweep(P, sec * [0.8, 1.0], np.clip(1.05 * (1 - t ** 2.4), 0.05, 1) * 0.0031, up=(0, -1, 0), attr=False), 0.0008)
    pipe = spline([(0, -0.004, -0.0215), (0, -0.026, -0.0218), (0, -0.0400, -0.0232)], 0.0008); s.sub(sweep(pipe, circle(0.0050, 40), attr=False))
    d = unit(pipe[-1] - pipe[-4]); p = SDF((-0.009, -0.046, -0.033), (0.009, 0.0, -0.012), 0.0003, band=15); p.add(sweep(pipe, circle(0.0052, 64), attr=False))
    for back, r in ((0.0022, 0.0063), (0.0062, 0.0057)): p.add(sweep([pipe[-1] - d * (back + 0.0012), pipe[-1] - d * (back - 0.0012)], circle(r, 64), attr=False), 0.0006)
    p.sub(sweep(np.concatenate([pipe[8:], [pipe[-1] + d * 0.006]]), circle(0.0038, 48), attr=False))
    return s, p


def lion_spout():
    Br = metal("bronze", "aged-brass", tile=7.0, base="#a9733c", pat=0.66, polish=0.55, algae=0.30, silt=0.45, seed=3, value=0.62)
    T = travertine("travertine", 0.50, 0.60, 0.85, seed=9, tile=6.5)
    s, p = lion_mask()
    for q in (s, p): q.wear(2, 0.7, 80, 1); q.displace(lambda P: 0.00022 * fbm(P, 300, 4, 2) + 0.0004 * fbm(P, 40, 3, 3))
    zc = 0.094; parts = [Part(local(s.finish(broad=18)), Br, 6.6, seed=1).xf(t=(0, -0.0230, zc)), Part(local(p.finish(broad=8)), Br, 1.15, seed=1).xf(t=(0, -0.0230, zc))]
    # Fragment of the fountain wall that carries it: framed panel, moulded cornice, broken top corner.
    w, d, h = 0.158, 0.046, 0.176
    b = SDF.of([box(w, d, h - 0.004, (0, 0.002, (h - 0.036) / 2 + 0.004)), mould_rect([(0.0045, -0.016), (0.0045, 0.010), (0.0030, 0.0118), (0.0040, 0.0140), (0.0026, 0.0162), (0.0, 0.0178)], w / 2, d / 2).xf(t=(0, 0.002, 0)),
                mould_rect([(0, 0.1500), (0.0014, 0.1505), (0.0014, 0.1525), (0.0036, 0.1550), (0.0050, 0.1560), (0.0050, 0.1575), (0.0078, 0.1600), (0.0078, 0.1660), (0.0060, 0.1672)], w / 2, d / 2).xf(t=(0, 0.002, 0))], 0.00055)
    pan = mould_rect([(0, 0), (0.0, 0.0012), (0.0016, 0.0024), (0.0016, 0.0030), (0.0030, 0.0042), (0.0030, 0.008)], 0.0610, 0.0560).xf(rot("x", 90), (0, -d / 2 + 0.0050, zc - 0.008)); b.sub(pan)
    b.displace(lambda P: -0.0014 * (1 - smoothstep(np.minimum(np.abs(P[:, 2] - 0.0585), np.where(P[:, 2] < 0.0585, np.abs(P[:, 0] - 0.021), np.abs(P[:, 0] + 0.050))), 0.0003, 0.0014)) * (P[:, 1] > -d / 2 + 0.0080))
    b.cut((0.052, 0, 0.166), (0.66, -0.12, 0.72), 0.0070, 50, 21); b.cut((-0.076, -0.015, 0.128), (-0.92, -0.35, 0.1), 0.0040, 60, 23, bowl=-6); b.cut((-0.060, -0.026, 0.006), (-0.5, -0.85, 0.1), 0.003, 80, 25, bowl=-10)
    b.despike(); b.wear(6, 0.95, 55, 26); b.chip(90, (0.0018, 0.0095), 27, power=2.2); b.pits((95, 95, 210), 0.0012, 0.32, 28)
    b.displace(lambda P: 0.0003 * fbm(P * [1, 1, 2.2], 220, 4, 29) - 0.0010 * smoothstep(fbm(P, 50, 4, 30), 0.16, 0.48))
    parts.append(Part(b.finish(), T, 5.2, seed=2))
    # Shell basin fragment under the spout.
    a = np.linspace(-np.pi, 0, 121); rg = []
    for u, z, k in ((0.0, 0.0060, 0), (0.35, 0.0068, 1), (0.70, 0.0110, 1), (0.92, 0.0180, 1), (1.0, 0.0235, 1), (1.05, 0.0240, 1), (1.05, 0.0220, 1), (0.95, 0.0130, 1), (0.72, 0.0050, 1), (0.40, -0.0010, 1), (0.0, -0.0040, 0)):
        rg.append((u, z, k))
    m = []
    th = np.linspace(-np.pi - 0.05, 0.05, 160)
    for u, z, k in rg:
        r = 0.050 * u * (1 + 0.045 * np.cos(th * 18) * smoothstep(u, 0.2, 1.0)); m.append(np.stack([np.cos(th) * r, np.sin(th) * r * 0.80, z + 0.0012 * np.cos(th * 18) * u * k], 1))
    V = np.array(m).reshape(-1, 3); q = grid_faces(len(rg), 160); cap = [[i * 160 for i in range(len(rg))], [i * 160 + 159 for i in range(len(rg))][::-1]]
    T3 = [[c[0], c[i], c[i + 1]] for c in cap for i in range(1, len(rg) - 1)]
    sh = SDF.of(Mesh(V, q, T3).outward(), 0.0005, pad=0.004); sh.add(prism([(-0.016, -0.004), (0.016, -0.004), (0.009, -0.019), (-0.009, -0.019)], 0.0, 0.030).xf(rot("x", 90), (0, 0.002, 0)).outward(), 0.004)
    sh.cut((0.040, -0.020, 0.020), (0.80, -0.55, 0.25), 0.0030, 80, 41); sh.despike(); sh.wear(4, 0.9, 60, 42); sh.chip(26, (0.0014, 0.0060), 43); sh.pits((110, 110, 220), 0.0009, 0.3, 44); sh.displace(lambda P: 0.0003 * fbm(P, 230, 4, 45))
    parts.append(Part(sh.finish(), T, 2.6, seed=3).xf(t=(0, -d / 2 + 0.004, 0.0200)))
    parts += rubble([0.016, 0.012, 0.010], [(0.066, -0.044), (0.050, -0.058), (-0.064, -0.040)], T, 60, share=0.12)
    for p in parts: p.xf(t=(0, 0.014, 0))
    return parts


# ------------------------------------------------------------------ diving helmet
def helmet():
    Cu = metal("copper", "aged-brass", tile=6.0, base="#c07a4c", pat=0.50, polish=0.55, algae=0.34, silt=0.55, seed=11, value=0.72); Bs = metal("brass", "aged-brass", tile=7.0, base="#cfa65a", pat=0.36, polish=0.70, algae=0.28, silt=0.5, seed=12, value=1.05)
    g = N("glass"); c = g.mix(srgb("#0b1512"), srgb("#24382f"), g.noise(30, 4, 0.6)); c, r, h, _ = overlays(g, c, 0.08, 0.0, 0.45, 0.5, 0.5, seed=4); Gl = g.finish(c, r, 0.0, h)
    zc, R = 0.1020, 0.0465; parts = []

    def on(az, el, d=0.0):      # matrix taking +Z to the outward direction on the bonnet, and its surface point
        a, e = math.radians(az), math.radians(el); v = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
        x = unit(np.cross([0, 0, 1], v)); M = np.stack([x, np.cross(v, x), v], 1); return M, v * (R + d) + [0, 0, zc]
    b = SDF.of(lathe([(0, 0.0560), (0.0412, 0.0560), (0.0410, 0.0700), (0.0412, 0.0745)] + [(R * math.cos(t) * (1 + 0.012 * math.cos(2 * t)), zc + R * 1.03 * math.sin(t)) for t in np.linspace(-0.44, np.pi / 2, 90)], 320), 0.0005, pad=0.004)
    inner = lathe([(0, 0.0660), (0.0375, 0.0660), (0.0378, 0.0745)] + [((R - 0.0030) * math.cos(t), zc + (R - 0.0030) * 1.03 * math.sin(t)) for t in np.linspace(-0.44, np.pi / 2, 60)], 200); b.sub(inner)
    M, p = on(0, 0); b.sub(lathe([(0, -0.02), (0.0168, -0.02), (0.0168, 0.02), (0, 0.02)], 100).xf(M, p))
    rng = np.random.default_rng(3); dents = [(unit(rng.normal(size=3)) * R + [0, 0, zc], rng.uniform(0.006, 0.014), rng.uniform(0.0006, 0.0020)) for _ in range(16)]
    b.displace(lambda P: 0.0007 * fbm(P, 26, 3, 4) - smoothstep(np.linalg.norm(P - [0, 0, zc], axis=1), R - 0.0024, R - 0.0012) * sum(d * np.exp(-(((P - q) ** 2).sum(1)) / (r * r)) for q, r, d in dents) + 0.00016 * fbm(P, 380, 3, 5))
    b.displace(lambda P: 0.0007 * (1 - smoothstep(np.abs(P[:, 0]), 0.0010, 0.0016)) * (P[:, 1] > 0.0))       # brazed seam at the back
    parts.append(Part(local(b.finish()), Cu, 3.0, seed=1))
    # Neck ring: interrupted-thread collar with locking lug.
    n = SDF.of(lathe([(0.030, 0.0440)] + [(0.0440, 0.0440), (0.0452, 0.0450), (0.0452, 0.0490), (0.0432, 0.0500), (0.0432, 0.0520), (0.0470, 0.0530), (0.0478, 0.0545), (0.0478, 0.0590), (0.0466, 0.0605), (0.0436, 0.0612), (0.0430, 0.0650), (0.030, 0.0650)], 320, True), 0.00045)
    for k in range(4): n.sub(box(0.0170, 0.0060, 0.0030, (0, -0.0465, 0.0510)).xf(rot("z", 45 + 90 * k)), 0.0004)
    n.wear(3, 0.8, 80, 6); n.chip(12, (0.001, 0.003), 7, maxcut=0.0010); n.displace(lambda P: 0.00018 * fbm(P, 330, 4, 8)); parts.append(Part(local(n.finish()), Bs, 1.6, seed=2))
    # Corselet: loft from round neck to a wide saddle that drops front and back.
    th = np.linspace(0, 2 * np.pi, 220, endpoint=False); rings = []
    for u in np.linspace(0, 1, 26):
        v = u ** 1.15; hx = 0.0425 + (0.0690 - 0.0425) * np.sin(v * np.pi / 2) ** 0.9; hy = 0.0425 + (0.0500 - 0.0425) * np.sin(v * np.pi / 2); e = 2 / (2 + 0.7 * v)
        x, y = np.sign(np.cos(th)) * np.abs(np.cos(th)) ** e * hx, np.sign(np.sin(th)) * np.abs(np.sin(th)) ** e * hy
        z = 0.0465 - 0.0205 * v ** 1.7 - 0.0160 * v ** 1.6 * (np.abs(y) / hy) ** 2.0; rings.append(np.stack([x, y, z], 1))
    skirt = [r.copy() for r in (rings[-1], rings[-1])]; skirt[1][:, 2] = -0.012; skirt[1][:, :2] *= 0.985
    co = SDF.of(loft((rings + [skirt[1]])[::-1]), 0.0005, pad=0.004); co.displace(lambda P: 0.0007 * fbm(P, 28, 3, 14) + 0.00016 * fbm(P, 380, 3, 15)); co.wear(3, 0.8, 60, 16); parts.append(Part(local(co.finish()), Cu, 2.2, seed=3))
    edge = rings[-1]; el = np.concatenate([edge, edge[:1]]); up = np.array([0, 0, 1.0])
    # Brails: four clamped straps with gaps at their joints, studs and wing nuts along the edge.
    seg = 220 // 4
    for k in range(4):
        i = (np.arange(seg - 3) + 1 + k * seg + seg // 2) % 220; P = edge[i] * [1.012, 1.012, 1] + [0, 0, 0.0014]; P = resample(P, 0.0010)
        parts.append(forge([sweep(P, round_rect(0.0032, 0.0098, 0.0009, 5), up=(0, 0, 1), attr=False)], Bs, 0.00045, 20 + k, share=0.55, pit=0.00014, wob=0.0003, chips=3))
    sd = resample(el, 0.0005); L = len(sd) - 1; st = []; nu = []
    for k in range(12):
        q = sd[int((k + 0.5) / 12 * L)] * [1.012, 1.012, 1]; z = q[2]; st.append(lathe([(0, z), (0.0017, z), (0.0017, z + 0.0085), (0.0012, z + 0.0092), (0, z + 0.0092)], 28).xf(t=(q[0], q[1], 0)))
        if k == 7: continue     # one nut lost
        h = lathe([(0, 0.0028), (0.0040, 0.0028), (0.0040, 0.0036), (0.0031, 0.0044), (0.0028, 0.0066), (0, 0.0070)], 32); wg = [h]
        for sx in (-1, 1): wg.append(ellipsoid((0.0024, 0.0010, 0.0031), 24, 14).xf(rot("y", sx * 28), (sx * 0.0044, 0, 0.0070)))
        nu += [w.xf(rot("z", (k * 67) % 180), (q[0], q[1], z)) for w in wg]
    parts.append(forge(st + nu, Bs, 0.0004, 30, share=2.6, pit=0.00012, wob=0.0001, broad=8))

    # Ports: heavy bolted rims; grilles on the side and top lights, front one unscrewed and open.
    def port(az, elv, r, grille, seed, share):
        M, p = on(az, elv); prof = [(r - 0.0010, -0.0045), (r + 0.0070, -0.0045), (r + 0.0070, 0.0006), (r + 0.0058, 0.0016), (r + 0.0034, 0.0020), (r + 0.0034, 0.0058), (r + 0.0026, 0.0068), (r + 0.0004, 0.0070), (r - 0.0010, 0.0052)]
        ms = [lathe(prof, 180, True)]
        for q in range(8):
            a = 2 * np.pi * (q + 0.5) / 8; ms.append(mould_poly([(0.0013, 0.0010), (0.0013, 0.0024), (0.0010, 0.0028)], 6, q * 17).xf(t=(math.cos(a) * (r + 0.0052), math.sin(a) * (r + 0.0052), 0)))
        if grille:
            for x in (-0.36, 0.0, 0.36) if r > 0.012 else (-0.22, 0.22):
                t = np.linspace(-1, 1, 30); hw = math.sqrt(1 - x * x) * (r + 0.0016); ms.append(sweep(np.stack([t * hw, np.full(30, x * r * 1.25), 0.0052 + 0.0042 * (1 - np.abs(t) ** 2.6)], 1), circle(0.0010, 14), attr=False))
            t = np.linspace(-1, 1, 30); ms.append(sweep(np.stack([np.zeros(30), t * (r + 0.0016), 0.0060 + 0.0042 * (1 - np.abs(t) ** 2.6)], 1), circle(0.0010, 14), attr=False))
        else:
            for a in np.arange(12) * 30: ms.append(box(0.0012, 0.0030, 0.0012, (0, r + 0.0032, 0.0064)).xf(rot("z", a)))
        parts.append(forge(ms, Bs, 0.0004, seed, share=share, pit=0.00014, wob=0.0002, chips=6, broad=12, place=lambda q: q.xf(M, p)))
        if grille:
            gm = lathe([(0, -0.0010), (r + 0.0005, -0.0010), (r + 0.0005, 0.0020), (0, 0.0024)], 60); gm = SDF.of(gm, 0.0005).finish(broad=0); parts.append(Part(local(gm), Gl, tris=60, seed=seed).xf(M, p))
    port(0, 0, 0.0168, False, 40, 1.7); port(84, 2, 0.0150, True, 41, 1.9); port(-84, 2, 0.0150, True, 42, 1.9); port(0, 60, 0.0110, True, 43, 1.5)
    # Air elbow, exhaust valve, spitcock, lifting hooks.
    M, p = on(158, 16); parts.append(forge([lathe([(0, -0.003), (0.0085, -0.003), (0.0085, 0.0014), (0.0062, 0.0026), (0, 0.0026)], 60).xf(M, p), sweep(np.array([(0, 0, 0), (0, 0, 0.006), (0, -0.0020, 0.0105), (0, -0.0075, 0.0128), (0, -0.0150, 0.0130)]) @ M.T + p, circle(0.0042, 32), attr=False),
                                            sweep(np.array([(0, -0.0120, 0.0130), (0, -0.0170, 0.0130)]) @ M.T + p, circle(0.0054, 6), attr=False)], Bs, 0.00045, 50, share=0.7, pit=0.00014))
    M, p = on(132, -14); parts.append(forge([lathe([(0, -0.003), (0.0095, -0.003), (0.0095, 0.0020), (0.0075, 0.0030), (0.0075, 0.0070), (0.0088, 0.0080), (0.0088, 0.0110), (0.0060, 0.0124), (0, 0.0126)], 90).xf(M, p)], Bs, 0.00045, 51, share=0.5, pit=0.00014))
    M, p = on(-38, -22); parts.append(forge([lathe([(0, -0.002), (0.0052, -0.002), (0.0052, 0.0014), (0.0026, 0.0024), (0.0026, 0.0095), (0.0036, 0.0100), (0.0036, 0.0135), (0, 0.0140)], 48).xf(M, p), box(0.0090, 0.0018, 0.0032, (0, 0, 0.0155)).xf(M, p)], Bs, 0.0004, 52, share=0.45, pit=0.00014))
    # Maker's plate on the chest.
    pl = SDF.of(lathe([(0, 0), (0.0100, 0), (0.0100, 0.0010), (0.0092, 0.0016), (0, 0.0014)], 90).xf(scale=(1.25, 0.72, 1)), 0.0003); X = lambda P: np.maximum(np.abs(P[:, 0] / 0.0125), 0) ** 2 + np.abs(P[:, 1] / 0.0072) ** 2
    pl.displace(lambda P: 0.0004 * (X(P) < 0.62) * (np.abs((P[:, 1] / 0.0022) % 1 - 0.5) < 0.26) * (fbm(P * [1, 0.02, 0.02], 1500, 1, 3) > -0.12) * (P[:, 2] > 0.0008))
    f = edge[int(220 * 0.75)]; parts.append(Part(local(pl.finish(broad=0)), Bs, 0.35, seed=60).xf(rot("x", 52), (0.0, -0.0496, 0.0230)))
    Rr = rot("z", 14) @ rot("x", -5) @ rot("y", 5)
    for q in parts: q.xf(Rr)
    return parts


# ------------------------------------------------------------------ anchor
def anchor():
    Ir = metal("iron", "rusted-iron", tile=6.0, base="#5d544b", patina="rusted-iron", pat=0.80, polish=0.12, algae=0.42, silt=0.5, seed=21, rust=True, value=0.85); Wd = wood("wood", "driftwood", 5.0, "#a08a70", 0.7, algae=0.5, seed=5); parts = []
    H = 0.190; ms = []
    z = np.linspace(0.0, H, 40); hw = 0.0066 - 0.0024 * (z / H) + 0.0022 * np.exp(-z / 0.012); ch = np.array([(1, 0.62), (0.62, 1), (-0.62, 1), (-1, 0.62), (-1, -0.62), (-0.62, -1), (0.62, -1), (1, -0.62)])
    ms.append(sweep(np.stack([0 * z, 0 * z, z], 1), ch, np.stack([hw * 0.92, hw], 1), up=(0, 1, 0), attr=False))
    A = 0.064      # arm sweep, thickening to the crown
    for sx in (-1, 1):
        t = np.linspace(0, 1, 40); an = np.radians(-90 + 62 * t); P = np.stack([sx * (np.cos(an) * A * 1.18), 0 * t, 0.072 + np.sin(an) * 0.076], 1); k = 0.0076 * (1 - 0.50 * t)
        ms.append(sweep(P, ch, np.stack([k, k * 0.95], 1), up=(0, 1, 0), attr=False))
        e, d = P[-1], unit(P[-1] - P[-6]); nrm = unit(np.cross(d, [0, 1, 0])) * (1 if sx < 0 else -1)
        # Palm: spade-shaped plate across the arm, with a bill beyond it.
        o = np.array([(-0.0175, -0.0075), (-0.0165, 0.0010), (-0.0125, 0.0100), (-0.0060, 0.0190), (0, 0.0245), (0.0060, 0.0190), (0.0125, 0.0100), (0.0165, 0.0010), (0.0175, -0.0075), (0.0060, -0.0105), (-0.0060, -0.0105)]); o = np.concatenate([resample(np.concatenate([o, o[:1]]), 0.0015)[:-1]])
        pl = prism(o, -0.0013, 0.0013); B = np.stack([np.array([0, 1.0, 0]), d, nrm], 1); ms.append(pl.xf(B, e - d * 0.012 + nrm * 0.0044).outward()); ms.append(sweep([e - d * 0.002, e + d * 0.0095], circle(0.0036, 16), [1, 0.35], attr=False))
    ms.append(ellipsoid((0.0100, 0.0080, 0.0085)).xf(t=(0, 0, -0.002)))
    ms.append(lathe([(0, -0.0062), (0.0068, -0.0062), (0.0068, 0.0062), (0, 0.0062)], 48).xf(rot("x", 90), (0, 0, H - 0.0010)))

    def rust(s):
        s.sub(lathe([(0, -0.02), (0.0030, -0.02), (0.0030, 0.02), (0, 0.02)], 40).xf(rot("x", 90), (0, 0, H - 0.0010)))
        s.displace(lambda P: 0.0011 * smoothstep(fbm(P, 60, 4, 31), 0.05, 0.4) - 0.0012 * smoothstep(fbm(P, 85, 4, 32), 0.14, 0.42) + 0.0005 * (worley(P, 300, 33)[2] - 0.5))
    parts.append(forge(ms, Ir, 0.0005, 30, 0.0040, 0.00045, 0.0006, 6.5, chips=30, extra=rust))
    a = np.linspace(0, 2 * np.pi, 80); C = np.array([0, 0.0, H + 0.0100])
    parts.append(forge([sweep(np.stack([np.sin(a) * 0.0135, 0.0030 * np.cos(a), np.cos(a) * 0.0135], 1), circle(0.0021, 20), closed=True, attr=False).xf(rot("z", 62)).xf(rot("x", 14), C)], Ir, 0.00045, 40, pit=0.0004, share=1.0))
    # Stock: two oak halves bound with iron hoops, one end rotted away.
    for sx in (-1, 1):
        def shape(P):
            u = np.abs(P[:, 2]) / 0.078; return np.stack([P[:, 0] * (1 - 0.42 * u ** 1.4), P[:, 1] * (1 - 0.42 * u ** 1.4), P[:, 2]], 1)
        w = plank(0.156, 0.0076, 0.0150, 50 + sx, 0.00045, rot_ends=0.008, checks=4, chips=8, grain=0.0005); q = Part(w, Wd, 1.5, seed=6 + sx); q.deform(shape); q.xf(rot("x", 90)).xf(t=(sx * 0.0040, 0, H - 0.0220)); parts.append(q)
    for y, k in ((-0.055, 0.78), (-0.024, 0.95), (0.024, 0.95), (0.055, 0.78)):
        hoop = round_rect(0.0158 * k + 0.0016, 0.0150 * k + 0.0020, 0.0022, 6); hp = sweep(np.c_[hoop[:, 0], np.full(len(hoop), y), hoop[:, 1] + H - 0.0220][list(range(len(hoop))) + [0]], round_rect(0.0014, 0.0052, 0.0004, 3), up=(0, 1, 0), closed=True, attr=False) if False else None
        o = np.c_[hoop[:, 0], np.full(len(hoop), 0.0), hoop[:, 1]]; V = np.concatenate([o * s_ + [0, dy, 0] for s_, dy in ((1.0, -0.0027), (1.0, 0.0027), (0.86, 0.0027), (0.86, -0.0027))]); nh = len(hoop); f = grid_faces(4, nh, True, True)
        parts.append(forge([Mesh(V, f).outward().xf(t=(0, y, H - 0.0220))], Ir, 0.0004, 60 + int(y * 1000), pit=0.0003, share=0.32))
    R_ = rot("z", 24) @ rot("x", -17) @ rot("y", 27)
    for p in parts: p.xf(R_, (0.030, 0.006, 0.010))
    # Length of stud-link chain running off the ring and across the bed.
    tip = np.array([0, 0, H + 0.0225]) @ R_.T + [0.030, 0.006, 0.010]
    path = spline([tip + [0.002, -0.002, -0.0060], tip + [0.012, -0.012, -0.050], (tip[0] + 0.016, tip[1] - 0.028, 0.050), (tip[0] + 0.004, tip[1] - 0.046, 0.010), (tip[0] - 0.030, tip[1] - 0.060, 0.0032), (tip[0] - 0.066, tip[1] - 0.052, 0.0030), (tip[0] - 0.098, tip[1] - 0.066, 0.0030)], 0.0128)
    T, Nn, B = frames(path, (0, 1, 0))
    lk = np.array([(0.0052 * np.cos(q), 0, 0.0052 * np.sin(q) + (0.0036 if np.sin(q) > 0 else -0.0036)) for q in np.linspace(0, 2 * np.pi, 48, endpoint=False)])
    for i in range(len(path)):
        g = math.radians(45 + 90 * (i % 2) + 9 * math.sin(i * 2.3)); X = Nn[i] * math.cos(g) + B[i] * math.sin(g); M = np.stack([X, np.cross(T[i], X), T[i]], 1)
        link = [sweep(np.concatenate([lk, lk[:1]]), circle(0.0017, 14), closed=True, attr=False), sweep([(-0.0046, 0, 0), (0.0046, 0, 0)], circle(0.0012, 10), attr=False)]
        parts.append(forge(link, Ir, 0.0004, 70 + i, 0.0006, 0.0003, 0.0002, tris=190, broad=6, place=lambda p: p.xf(M, path[i] + [0, 0, 0.0008])))
    return parts


# ------------------------------------------------------------------ key and coins
def coin(kind, seed):
    """Hammered coin lying in XY, relief on +Z. kinds: cross, ship, sun, shield."""
    rng = np.random.default_rng(seed); r = {"cross": 0.0118, "ship": 0.0125, "sun": 0.0105, "shield": 0.0112}[kind]; th = 0.0017; a = np.linspace(0, 2 * np.pi, 160, endpoint=False)
    irr = 0.055 if kind == "cross" else 0.018; ph = rng.uniform(0, 6, 4); R = r * (1 + irr * (np.sin(a * 2 + ph[0]) * 0.6 + np.sin(a * 3 + ph[1]) * 0.6 + np.sin(a * 5 + ph[2]) * 0.35)); s = SDF.of(prism(np.stack([np.cos(a) * R, np.sin(a) * R], 1), -th / 2, th / 2), 0.00022, band=6)

    def relief(P):
        top = P[:, 2] > 0; x, y = P[:, 0] / r, P[:, 1] / r * np.where(top, 1, -1); q = np.hypot(x, y); f = np.arctan2(y, x); d = np.zeros(len(P), F32); m = lambda e, w=0.03: 1 - smoothstep(e, 0, w)
        d += m(np.abs(q - 0.90) - 0.022) * (np.abs((f * 26 / np.pi) % 1 - 0.5) < 0.34) + 0.8 * m(np.abs(q - 0.66) - 0.012)
        L = np.floor(f * 11 / np.pi); u = (f * 11 / np.pi) % 1 - 0.5; hh = _h(L, seed); d += 0.8 * (np.abs(q - 0.78) < 0.070) * (((np.abs(np.abs(u) - 0.24) < 0.075) & (hh > 0.25)) | ((np.abs((q - 0.78) - (hh - 0.5) * 0.08) < 0.018) & (np.abs(u) < 0.30)) | ((np.abs(u) < 0.06) & (hh < 0.4)))
        inn = q < 0.62
        if kind == "cross":
            c = np.minimum(np.abs(x), np.abs(y)); g = np.maximum(np.abs(x), np.abs(y)); d += inn * (m(c - 0.050) * (g < 0.50) + m(np.abs(g - 0.50) - 0.045) * (c < 0.17))
            for sx, sy in ((1, 1), (-1, -1)): X, Y = np.abs(x * sx - 0.27), y * sy - 0.27; d += inn * ((X < 0.115) & (np.abs(Y) < 0.10) & ~((X < 0.03) & (Y < 0.0))) + inn * ((np.abs(X % 0.09 - 0.045) < 0.025) & (X < 0.12) & (Y > 0.10) & (Y < 0.155))
            for sx, sy in ((-1, 1), (1, -1)): X, Y = x * sx - 0.27, y * sy - 0.27; d += inn * (m(np.hypot(X / 1.5, Y) - 0.055) + m(np.hypot(X - 0.09, Y - 0.07) - 0.045) + m(np.abs(np.hypot(X + 0.11, Y - 0.04) - 0.07) - 0.016) + (np.abs(np.abs(X) - 0.06) < 0.016) * (Y < 0) * (Y > -0.14))
        elif kind == "ship":
            d += inn * ((y < -0.10 + 0.30 * x * x) & (y > -0.34 + 0.55 * x * x) & (np.abs(x) < 0.50)) * (0.75 + 0.25 * np.cos((y - 0.3 * x * x) * 60))
            for mx, hm in ((-0.24, 0.34), (0.04, 0.50), (0.29, 0.32)): d += inn * m(np.abs(x - mx) - 0.010) * (y > -0.1) * (y < hm); yy = (y - 0.02) / (hm - 0.06); d += 0.9 * inn * (yy > 0.05) * (yy < 0.92) * (np.abs(x - mx - 0.05 * np.sin(yy * 3.1)) < 0.125 * (1 - 0.35 * yy)) * (np.abs(yy * 2 % 1 - 0.02) > 0.05)
            d += 0.6 * inn * (np.abs((y + 0.42 + 0.03 * np.sin(x * 26))) < 0.028) + 0.5 * inn * (np.abs((y + 0.51 + 0.03 * np.sin(x * 26 + 2))) < 0.020)
        elif kind == "sun":
            ray = 0.40 + 0.20 * np.abs(np.cos(f * 8)) ** 0.7; d += inn * m(q - ray, 0.05) * 0.5 + m(q - 0.32, 0.05) * 0.8
            d -= 0.7 * (m(np.hypot((np.abs(x) - 0.115) / 1.5, y - 0.06) - 0.030) + m(np.abs(np.hypot(x, y + 0.02) - 0.17) - 0.012) * (y < -0.10) + m(np.abs(np.abs(x) - 0.035 - 0.05 * (0.1 - y)) - 0.008) * (np.abs(y) < 0.10))
        else:
            sh = (np.abs(x) < 0.36 * np.sqrt(np.clip(1 - np.clip(-(y + 0.02) / 0.50, 0, 1) ** 2.2, 0, 1))) & (y < 0.24) & (y > -0.52); d += inn * sh * 0.55; d += inn * sh * 0.6 * (((x * np.sign(y + 0.1) > 0) & (np.abs((x * 9) % 1 - 0.5) < 0.24)) | (np.abs(x) < 0.018) | (np.abs(y + 0.10) < 0.018)); d += inn * ((np.abs(y - 0.33) < 0.035) & (np.abs(x) < 0.27)) + inn * (y > 0.36) * (y < 0.42 + 0.12 * np.abs(np.cos(x * 11))) * (np.abs(x) < 0.27) * 0.9
        return 0.00036 * np.clip(d, -1, 1.1) * (np.abs(P[:, 2]) > th * 0.18) * (1 - 0.55 * smoothstep(fbm(P + seed, 90, 3, seed), 0.0, 0.5))
    s.displace(relief); s.a = s.blurred(1); s.wear(3, 0.9, 120, seed + 2); s.displace(lambda P: 0.00012 * fbm(P, 700, 3, seed + 3) + 0.0003 * fbm(P + seed, 60, 2, seed + 4)); bend = rng.uniform(-6, 6)
    m = local(s.finish(broad=0)); m.V[:, 2] += bend * m.V[:, 0] ** 2; return m


def key_and_coins():
    Bs = metal("key", "aged-brass", tile=9.0, base="#b9904a", pat=0.44, polish=0.62, algae=0.30, silt=0.4, seed=31, value=0.85); Au = metal("gold", "aged-brass", tile=9.0, base="#e0b04c", pat=0.10, polish=0.95, algae=0.16, silt=0.42, dirt=0.95, seed=32, value=1.55); Ag = metal("silver", "blackened-steel", tile=9.0, base="#c9c4b6", patina="blackened-steel", pat=0.42, polish=0.85, algae=0.18, silt=0.42, dirt=0.95, seed=33, value=1.5)
    # Key: pierced trefoil bow, turned collars, long pipe stem, double bit cut with wards. Lies along X.
    ms = []; a = np.linspace(0, 2 * np.pi, 90)
    for cx, cz, r in ((-0.0355, 0.0075, 0.0066), (-0.0355, -0.0075, 0.0066), (-0.0475, 0.0, 0.0066)): ms.append(sweep(np.stack([cx + np.cos(a) * r, 0 * a, cz + np.sin(a) * r], 1), circle(0.0015, 18, 0.0017), closed=True, up=(0, 1, 0), attr=False)); ms.append(ellipsoid((0.0021, 0.0019, 0.0021), 20, 12).xf(t=(cx + (cx + 0.0390) * 1.02, 0, cz * 1.98)))
    ms.append(ellipsoid((0.0036, 0.0026, 0.0036), 28, 16).xf(t=(-0.0392, 0, 0)))
    pr = [(0, -0.0290), (0.0022, -0.0290), (0.0030, -0.0280), (0.0022, -0.0268)] + arc((0.0022, -0.0245), 0.0020, -70, 70, 8) + [(0.0022, -0.0222), (0.0031, -0.0214), (0.0031, -0.0204), (0.0022, -0.0194), (0.0019, -0.0100), (0.0019, 0.0240), (0.0026, 0.0248), (0.0026, 0.0262), (0.0019, 0.0270), (0.0019, 0.0440), (0.0015, 0.0448), (0, 0.0448)]
    ms.append(lathe(pr, 60).xf(rot("y", 90)))
    k = SDF.of(ms + [box(0.0125, 0.0019, 0.0120, (0.0350, 0, -0.0072))], 0.0003, pad=0.002); k.sub(sweep([(0.030, 0, 0), (0.050, 0, 0)], circle(0.0010, 20), attr=False))
    for x, z, w, h in ((0.0318, -0.0122, 0.0012, 0.0050), (0.0350, -0.0075, 0.0013, 0.0036), (0.0350, -0.0130, 0.0013, 0.0034), (0.0384, -0.0112, 0.0012, 0.0052), (0.0290, -0.0072, 0.0030, 0.0011), (0.0410, -0.0062, 0.0030, 0.0011)): k.sub(box(w, 0.01, h, (x, 0, z)))
    k.wear(3, 0.85, 90, 3); k.chip(8, (0.0008, 0.0024), 4); k.displace(lambda P: 0.00016 * fbm(P, 420, 4, 5) + 0.0002 * fbm(P, 60, 3, 6) - 0.0003 * smoothstep(fbm(P, 260, 3, 7), 0.2, 0.5))
    key = Part(local(k.finish(broad=12)), Bs, tris=3600, seed=1); kinds = ["cross", "ship", "sun", "shield"]; lib = {}; rng = np.random.default_rng(12); coins = []
    for i in range(27):
        kd = kinds[(i * 7 + i // 4) % 4]; v = i % 2; m = lib.setdefault((kd, v), coin(kd, 40 + kinds.index(kd) * 3 + v)).copy(); mt = Ag if kd in ("cross", "shield") and i % 5 else Au; p = Part(m, mt, tris=370, seed=100 + i); r = 0.016 * rng.random() ** 0.6; f = rng.uniform(0, 6.28)
        p.start = (euler(rng.uniform(-35, 35) + (180 if i % 3 == 0 else 0), rng.uniform(-35, 35), rng.uniform(0, 360)), (r * math.cos(f) * 1.35, r * math.sin(f), 0.012 + 0.0052 * i)); coins.append(p)
    key.start = (euler(86, 3, 24), (0.004, -0.006, 0.200)); key.hold, key.low_z = 200, 0.030; parts = coins + [key]; settle(parts, frames=340, spread=0.036, lift=110)
    V = np.concatenate([p.m.V for p in parts]); c = (V.min(0) + V.max(0)) / 2
    for p in parts: p.xf(t=(-c[0], -c[1], -0.0021))
    return parts


# ------------------------------------------------------------------ gate
def cscroll(p0, p1, side, r=0.017, w=0.0030, d=0.0062, turns=1.45):
    """C-scroll in the XZ plane: two inward spirals joined by a bowed bar, thinning towards the eyes."""
    p0, p1 = np.array(p0, float), np.array(p1, float); ax = p1 - p0; L = np.linalg.norm(ax); u = ax / L; v = np.array([-u[1], u[0]]) * side; t = np.linspace(0, turns * 2 * np.pi, 90); q = r * np.exp(-0.21 * t)
    A = np.stack([-np.sin(t) * q + r * 0.0, r - np.cos(t) * q], 1); A = A[::-1]; B = np.stack([L + np.sin(t) * q, r - np.cos(t) * q], 1); mid = np.stack([np.linspace(0, L, 30)[1:-1], -0.10 * r * np.sin(np.linspace(0, np.pi, 30)[1:-1])], 1)
    C = np.concatenate([A, mid, B]); k = np.concatenate([np.linspace(0.55, 1, 90), np.ones(28), np.linspace(1, 0.55, 90)]); P = p0 + C[:, :1] * u + C[:, 1:] * v; P3 = np.c_[P[:, 0], np.zeros(len(P)), P[:, 1]]
    ends = [ellipsoid((w * 1.05, d * 0.62, w * 1.05), 20, 12).xf(t=P3[0]), ellipsoid((w * 1.05, d * 0.62, w * 1.05), 20, 12).xf(t=P3[-1])]
    return [sweep(P3, round_rect(d, w, w * 0.25, 4), np.stack([np.ones_like(k), k], 1), up=(0, 1, 0), attr=False)] + ends


def gate():
    Ir = metal("iron", "blackened-steel", tile=6.0, base="#6b635a", patina="rusted-iron", pat=0.62, polish=0.22, algae=0.42, silt=0.5, seed=41, rust=True, value=0.62); G = granite("granite", tile=8.0, lichen=0.55, algae=0.5, seed=42); parts = []; vx = 0.00045
    xs = [-0.062 + 0.0265 * i for i in range(7)]; zl, zm, zt = 0.020, 0.118, 0.182; fr = lambda x: zt + 0.016 * math.sin((x + 0.075) / 0.19 * np.pi)
    rail = lambda z, x0, x1, h=0.0062: sweep([(x0, 0, z), (x1, 0, z)], round_rect(0.0062, h, 0.0008, 4), up=(0, 1, 0), attr=False)
    ends = [0.262, None, None, None, 0.150, None, 0.085]
    # Frame: heel stile, three rails; the top rail is snapped beyond the fifth bar.
    top = np.array([(x, 0, fr(x)) for x in np.linspace(-0.086, 0.076, 60)]); bent = top.copy(); g = np.clip((top[:, 0] - 0.030) / 0.046, 0, 1); bent[:, 2] -= 0.020 * g ** 2; bent[:, 1] -= 0.016 * g ** 2
    fm = [sweep([(-0.086, 0, -0.016), (-0.086, 0, fr(-0.086) + 0.012)], round_rect(0.0092, 0.0092, 0.0010, 4), up=(0, 1, 0), attr=False), rail(zl, -0.086, 0.106), rail(zm, -0.086, 0.106), rail(zm + 0.024, -0.086, 0.052, 0.0050), sweep(bent, round_rect(0.0062, 0.0066, 0.0008, 4), up=(0, 1, 0), attr=False)]
    fm += [ellipsoid((0.0075, 0.0075, 0.0075)).xf(t=(-0.086, 0, fr(-0.086) + 0.0205)), lathe([(0, 0), (0.0068, 0), (0.0068, 0.0025), (0.0040, 0.0040), (0, 0.0040)], 40).xf(t=(-0.086, 0, fr(-0.086) + 0.0105)), ellipsoid((0.0020, 0.0020, 0.0040), 20, 12).xf(t=(-0.086, 0, fr(-0.086) + 0.0290))]
    parts.append(forge(fm, Ir, vx, 10, 0.0008, 0.00030, 0.0004, 3.4, chips=26))
    ms_b = []
    for i, x in enumerate(xs):
        e = ends[i]; tw = i % 2 == 1; ztop = (fr(x) + 0.020) if e is None else e; z = np.arange(-0.016, ztop, 0.0007); by = np.zeros_like(z); bx = np.full_like(z, x)
        if e is not None and i > 0: q = np.clip((z - zm * 0.55) / (ztop - zm * 0.55 + 1e-6), 0, 1); by -= (0.016 if i == 4 else 0.026) * q ** 2; bx += (0.012 if i == 4 else 0.020) * q ** 2
        P = np.stack([bx, by, z], 1); bar = round_rect(0.0046, 0.0046, 0.0006, 4); twist = None
        if tw: twist = np.clip((z - 0.034) / 0.070, 0, 1) * 4 * np.pi + np.clip((z - zm - 0.032) / 0.034, 0, 1) * 2 * np.pi
        ms = [sweep(P, bar, up=(0, 1, 0), twist=twist, attr=False)]
        if e is None:       # spearhead with collar and side leaves
            zb = ztop - 0.002; hd = [(0.0010, 0.0002), (0.0052, 0.0016), (0.0078, 0.0024), (0.0066, 0.0023), (0.0036, 0.0018), (0.0002, 0.0002)]; hz = [0.0, 0.006, 0.0120, 0.0190, 0.0270, 0.0350]
            Lr = [np.c_[np.stack([np.cos(t_ := np.linspace(0, 2 * np.pi, 40, endpoint=False)) * a_, np.sign(np.sin(t_)) * np.abs(np.sin(t_)) ** 1.5 * b_], 1), np.full(40, h_)] for (a_, b_), h_ in zip(spline(np.array(hd), n=8), np.interp(np.linspace(0, 5, 41), range(6), hz))]
            ms += [loft(Lr).xf(t=(x, 0, zb + 0.004)), lathe([(0, 0), (0.0042, 0)] + arc((0.0036, 0.0020), 0.0020, -80, 80, 8) + [(0, 0.0040)], 32).xf(t=(x, 0, zb))]
            for sx in (-1, 1): t = np.linspace(0, 1, 30); ms.append(sweep(np.stack([x + sx * (0.0010 + 0.0082 * np.sin(t * 2.2)), 0 * t, zb + 0.005 + 0.0120 * t - 0.0100 * t ** 3], 1), round_rect(0.0034, 0.0022, 0.0006, 4), 1 - 0.65 * t, up=(0, 1, 0), attr=False))
        for zc in ([0.066] if tw else []): ms.append(lathe(arc((0.0030, 0), 0.0024, -90, 90, 10) + [(0, 0.0024)][:0], 32, True).xf(t=(x, 0, zc)) if False else ellipsoid((0.0048, 0.0048, 0.0030), 28, 14).xf(t=(x, 0, zc)))
        ex = None
        if e is not None and i > 0: ex = lambda s, P=P: s.cut(P[-1] - [0, 0, 0.004], unit((0.3, -0.35, 0.9)), 0.0016, 260, 77, facet=0.2)
        parts.append(forge(ms, Ir, vx, 20 + i, 0.0006, 0.00028, 0.0003, 1.25 if e is None else 0.6, chips=5, extra=ex, broad=10))
    # Scrollwork between the lower bars and in the frieze, tied with collars.
    for i in range(6):
        xm = (xs[i] + xs[i + 1]) / 2; r = 0.0056; seed = 40 + i
        if i < 5:
            sc = cscroll((xm - 0.0098, zl + 0.018), (xm - 0.0098, zm - 0.020), -1, r, 0.0021, 0.0042) if i % 2 == 0 else cscroll((xm + 0.0098, zl + 0.018), (xm + 0.0098, zm - 0.020), 1, r, 0.0021, 0.0042)
            parts.append(forge(sc, Ir, 0.0004, seed, 0.0004, 0.00022, 0.0002, 0.95, broad=8))
        if i < 4:
            a = np.linspace(0, 2 * np.pi, 80); rr = 0.0088; ring = [sweep(np.stack([xm + np.cos(a) * rr, 0 * a, zm + 0.0118 + np.sin(a) * rr], 1), round_rect(0.0042, 0.0022, 0.0005, 3), up=(0, 1, 0), closed=True, attr=False)]
            for q in range(6): b = math.radians(60 * q + 30); ring.append(ellipsoid((0.0036, 0.0013, 0.0018), 20, 12).xf(rot("y", -60 * q - 30), (xm + math.cos(b) * 0.0042, -0.0005, zm + 0.0118 + math.sin(b) * 0.0042)))
            ring.append(ellipsoid((0.0021, 0.0026, 0.0021), 20, 12).xf(t=(xm, -0.0006, zm + 0.0118))); parts.append(forge(ring, Ir, 0.0004, 60 + i, 0.0004, 0.0002, 0.0001, 0.75, broad=8))
    # Granite gate pier, broken above the upper hinge pin.
    px = -0.121; b = SDF.of([box(0.050, 0.050, 0.236, (px, 0, 0.098)), mould_rect([(0.0060, -0.016), (0.0060, 0.016), (0.0045, 0.018), (0.0052, 0.0200), (0.0040, 0.0224), (0.0014, 0.0250), (0, 0.0275)], 0.025, 0.025).xf(t=(px, 0, 0))], 0.0006)
    b.sub(mould_rect([(0, 0), (0.0016, 0.0020), (0.0016, 0.005)], 0.0145, 0.056).xf(rot("x", 90), (px, -0.0232, 0.098))); b.displace(ashlar(0.066, 0.2, 5, 0.0275, jitter=0.0005, y_joint=False))
    b.cut((px, 0, 0.186), (-0.42, -0.24, 0.87), 0.0070, 50, 81); b.cut((px - 0.026, -0.026, 0.070), (-0.7, -0.7, 0.1), 0.0030, 70, 83, bowl=-12); b.despike(); b.wear(6, 0.95, 55, 84); b.chip(60, (0.002, 0.009), 85); b.displace(lambda P: 0.00045 * fbm(P, 220, 4, 86))
    from a_stone import moss_fn
    b.grow(moss_fn(0.48, 0.0018, 88, side=0.2)); parts.append(Part(b.finish(), G, 4.2, seed=80))
    for z in (0.036, 0.150):    # strap hinges on pintles
        parts.append(forge([lathe([(0, -0.0068), (0.0040, -0.0068), (0.0040, 0.0068), (0, 0.0068)], 32).xf(t=(-0.0925, 0, z)), sweep([(-0.099, 0, z), (-0.0925, 0, z)], round_rect(0.0050, 0.0050, 0.0008, 4), up=(0, 1, 0), attr=False), sweep([(-0.0925, -0.0052, z), (-0.074, -0.0058, z), (-0.046, -0.0052, z)], round_rect(0.0022, 0.0082, 0.0006, 4), [1, 1, 0.45], up=(0, 1, 0), attr=False)], Ir, vx, 90 + int(z * 100), 0.0010, 0.0003, 0.0002, 0.7, broad=8))
    parts += rubble([0.020, 0.014, 0.017], [(px + 0.010, -0.052), (px + 0.034, -0.044), (px - 0.030, 0.040)], G, 90, vox=0.0006, share=0.20)
    for p in parts: p.xf(rot("x", -2.5)); p.xf(t=(0.0165, 0, 0))
    return parts


ASSETS = {
    "bronze-lion-head-spout": (lion_spout, {"name": "Lion head spout", "category": "display", "affectsWater": "neutral",
                                            "materialNote": "Drawn as cast resin with a stone and bronze finish. Real bronze leaches copper and must not go in. Aquarium shops do not sell one, so this is for the look."}),
    "brass-diving-helmet": (helmet, {"name": "Diving helmet", "category": "nautical", "affectsWater": "neutral", "opts": {"clear": [(0.012, -0.05, 0.10, 0.016)]}, "materialNote": "Cast resin with a brass finish. Does not change the water. The front port is open and leads inside."}),
    "old-anchor": (anchor, {"name": "Old anchor", "category": "nautical", "affectsWater": "neutral", "materialNote": "Cast resin with a rust finish. Does not change the water. Real iron would rust and stain it."}),
    "antique-key-and-coins": (key_and_coins, {"name": "Antique key and coins", "category": "display", "affectsWater": "neutral", "opts": {"tris": 13800}, "materialNote": "Drawn as cast resin with a metal finish. Never use real brass or copper: copper kills shrimp and snails. Aquarium shops do not sell one, so this is for the look."}),
    "victorian-iron-gate-piece": (gate, {"name": "Iron gate fragment", "category": "display", "affectsWater": "neutral", "materialNote": "Drawn as cast resin with a stone and iron finish. Real iron would rust and stain the water. Aquarium shops do not sell one, so this is for the look."}),
}
