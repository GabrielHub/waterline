"""African dwarf frog and axolotl: blender ... --python herps.py -- african-dwarf-frog axolotl"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from critlib import *

along = lambda P: clamp(0.5 - P[..., 0])
V3 = lambda *q: np.array(q, float)
def flip(p, s): return np.array(p, float) * [1, s, 1]


class Limbs:
    """Chains of points and radii on the left side; everything is mirrored. Gives the SDF, the 0..1 position along a limb and a label."""
    def __init__(s, chains): s.ch = [([V3(*p) for p in pts], r, k) for pts, r, k in chains]; s.lin = []
    def sdf(s, P, blend):
        Q = P.copy(); Q[..., 1] = np.abs(Q[..., 1]); d = None
        for pts, r, k in s.ch: e = chain(Q, pts, r, k); d = e if d is None else smin(d, e, blend)
        return d
    def nearest(s, P, start):
        """start: length along the chain (metres) that is still buried in the body. Returns distance, 0..1 along the limb group."""
        Q = np.array(P, float); Q[:, 1] = np.abs(Q[:, 1]); best = np.full(len(Q), 9.0); par = np.zeros(len(Q)); idx = np.zeros(len(Q), int)
        for i, (pts, r, _) in enumerate(s.ch):
            c = Spline(pts, 80, tight=True); x = np.linspace(0, 1, 60); d, j = cKDTree(c(x)).query(Q); d = d - np.interp(x[j], np.linspace(0, 1, len(r)), r); m = d < best; best[m] = d[m]; par[m] = x[j][m] * c.length + s.lin[i][0]; idx[m] = i
        tot = np.array([l[1] for l in s.lin])[idx]; return best, clamp((par - start) / (tot - start)), idx

def sculpt_animal(name, body, limbs, lo, hi, voxel, tris, paint, blend, start, phases, tail=None, uvscale=1.0, relax=3):
    """One skin from body and limbs with limb animation colours."""
    f = lambda P: smin(body(P), limbs.sdf(P, 0.004), blend)
    def split(P): d, g, i = limbs.nearest(P, start); return (d < body(np.asarray(P, np.float32)) - 0.002), g, i
    def anim(V):
        on, g, i = split(V); w = smooth(0.0, 0.10, g); ph = np.array(phases)[i]; ph = np.where(V[:, 1] < 0, (ph + 0.5) % 1, ph); G = np.where(on, g, 0); part = np.where(on & (g > 0.02), LEG, BODY)
        if tail is not None: t = tail(V); G = np.where(on, G, t); part = np.where((t > 0.02) & ~on, TAIL, part)
        return along(V), G, part, np.where(part == LEG, ph, 1.0)
    def group(P, N): on, g, i = split(P); up = N[:, 2] > np.where(on, 0.0, -0.25); return np.where(on & (g > 0.03), 2 + limbs.root[i] * 4 + (P[:, 1] > 0) * 2 + up, up)
    return sculpt(name, f, lo, hi, voxel, tris, paint, anim, relax=relax, group=group, extr=0.02, uvscale=uvscale)

def ball_eye(parts, c0, r, paint, squash=(1, 1, 1)):
    fn = lambda u, v: c0 + r * np.stack([np.sin(np.pi * u) * np.cos(2 * np.pi * v), np.cos(np.pi * u), np.sin(np.pi * u) * np.sin(2 * np.pi * v)], -1) * np.array(squash)
    e = surface("eye", fn, np.linspace(0, 1, 9), np.linspace(0, 1, 13), paint, lambda u, v, P: (along(P), 0 * u, 0 * u + EYE, 0 * u + 1), closed=True, uvscale=1.5); mirrored(e); parts.append(e)

def web(name, a, b, colour, ph, reach=0.90, sag=0.34, start=0.05, alpha=0.8, z=-0.001):
    """Membrane between two toes (point lists)."""
    A_, B_ = Spline(a, 120, tight=True), Spline(b, 120, tight=True)
    def fn(u, v): k = lerp(start, reach - sag * np.sin(np.pi * v), u); p = lerp(A_(k), B_(k), np.asarray(v)[..., None]); p[..., 2] += z + 0.004 * np.sin(np.pi * v) * u; return p
    def paint(c): n = 0.5 + 0.5 * fbm(c["P"], 60, 3, 3); vein = smooth(0.72, 0.95, 1 - np.abs(fbm(c["P"], 75, 2, 9)) * 3) * smooth(0.0, 0.5, c["u"]); return dict(col=mix(hexc(colour[0]), hexc(colour[1]), clamp(n * 0.8 + 0.4 * vein)), alpha=alpha - 0.25 * smooth(0.5, 1, c["u"]) + 0.15 * vein, rough=0.5, disp=0.0004 * vein)
    p = surface(name, fn, np.linspace(0, 1, 5), np.linspace(0, 1, 5), paint, lambda u, v, P: (along(P), 0.8 + 0.2 * u, 0 * u + LEG, 0 * u + ph), mesh="fins"); mirrored(p, phase=(ph + 0.5) % 1); return p


# ================================================================ African dwarf frog
def frog():
    img = plate("critters/frog-skin.png"); soft_ = plate("critters/frog-skin.png", 7); wide = plate("critters/frog-skin.png", 22); parts = []
    ank, wri = V3(-.245, .285, .020), V3(.275, .250, .022)
    toes = [[ank, V3(-.290, .245, .012), V3(-.345, .200, .006)], [ank, V3(-.335, .260, .012), V3(-.435, .232, .006)], [ank, V3(-.355, .288, .012), V3(-.490, .290, .006)], [ank, V3(-.350, .315, .012), V3(-.470, .352, .006)], [ank, V3(-.320, .332, .012), V3(-.400, .398, .006)]]
    fing = [[wri, V3(.325, .222, .014), V3(.375, .200, .006)], [wri, V3(.338, .250, .015), V3(.402, .250, .006)], [wri, V3(.328, .276, .014), V3(.378, .302, .006)], [wri, V3(.302, .290, .013), V3(.322, .334, .006)]]
    hind = ([V3(-.100, .070, .070), V3(-.025, .165, .082), V3(.055, .255, .085), V3(-.050, .288, .070), V3(-.160, .302, .046), ank], [.052, .049, .029, .032, .017, .013], 0.02); fore = ([V3(.225, .100, .068), V3(.195, .205, .080), V3(.232, .232, .052), wri], [.026, .0170, .0160, .0105], 0.01)
    L = Limbs([hind, fore] + [(t, [.0115, .0078, .0036], 0.004) for t in toes] + [(t, [.0095, .0066, .0038], 0.004) for t in fing]); ln = lambda p: Spline(p, 80, tight=True).length
    h0, f0 = ln(hind[0]), ln(fore[0]); L.lin = [(0, h0 + .22), (0, f0 + .13)] + [(h0, h0 + ln(t)) for t in toes] + [(f0, f0 + ln(t)) for t in fing]; L.root = np.array([0, 1] + [0] * 5 + [1] * 4)
    def body(P):
        d = smin(ellipsoid(P, (.100, 0, .088), (.225, .150, .078)), ellipsoid(P, (-.070, 0, .078), (.135, .105, .060)), 0.05); d = smin(d, ellipsoid(P, (.250, 0, .086), (.125, .116, .062)), 0.05); d = smin(d, ellipsoid(P, (.350, 0, .084), (.112, .092, .048)), 0.03)
        Q = P * np.array([1, 0.80, 1.18], np.float32); d = smin(d, cone(Q, (.385, 0, .080 * 1.18), (.462, 0, .068 * 1.18), .050, .0285), 0.025)
        for s in (1, -1): d = smin(d, np.linalg.norm(P - np.array([.384, s * .056, .108], np.float32), axis=-1) - .0210, 0.020); d = smin(d, cone(P, (-.02, s * .035, .135), (-.12, s * .030, .115), .014, .012), 0.03)
        return smin(d, ellipsoid(P, (-.196, 0, .064), (.022, .020, .017)), 0.03)
    def paint(c):
        P, N = c["P"], c["N"]; t = triplanar(img, P, N, 0.42); g = lum(t) / np.maximum(lum(triplanar(soft_, P, N, 0.42)), 1e-3); base = triplanar(wide, P, N, 0.42); up = smooth(-0.55, 0.15, N[:, 2] + 0.25 * fbm(P, 12, 3, 2)); on, gl, li = L.nearest(P, 0.05); limb = smooth(0.0, 0.25, gl) * (on < 0.01)
        dark = smooth(0.52, 0.30, lum(base) / 0.115 + 0.45 * fbm(P, 10, 3, 6)); col = mix(hexc("#403b27"), hexc("#5b5238"), 0.5 + 0.5 * fbm(P, 5, 3, 1)); col = mix(col, hexc("#33291c"), 0.85 * clamp(dark + smooth(0.50, 0.85, vnoise(P, 24, 5) + 0.45 * vnoise(P, 60, 8)))); col = mix(col, clamp(t * 0.75), 0.35); W = P + 0.010 * np.stack([fbm(P, 40, 3, 31), fbm(P, 40, 3, 32), fbm(P, 40, 3, 33)], -1); ds, _, rs = spots(W, 0.042, 21); big = 0.0055 + 0.0085 * rs ** 1.5; blot = smooth(big * 1.15, big * 0.75, ds) * (rs > 0.12); col = mix(col, hexc("#17130d"), 0.88 * blot)
        belly = mix(hexc("#94886f"), hexc("#4d4332"), smooth(0.30, 0.75, fbm(P, 46, 3, 4) * 0.5 + 0.5)); col = mix(belly, col, up); d, _, r = spots(P, 0.0084, 3); w = np.sqrt(clamp(1 - (d / (0.0024 + 0.0020 * r)) ** 2)) * up; d2, _, r2 = spots(P, 0.030, 8); w2 = np.sqrt(clamp(1 - (d2 / 0.0048) ** 2)) * (r2 < 0.5) * up * (P[:, 0] < 0.36)
        col = col * (0.62 + 0.38 * clamp(g, 0.2, 2.0))[:, None]; col = mix(col, clamp(col * 1.7 + 0.01), 0.55 * w); toe = smooth(0.74, 0.92, gl) * (on < 0.004); col = mix(col, hexc("#6f634c"), 0.4 * toe); claw = smooth(0.945, 0.965, gl) * (on < 0.004) * (np.isin(li, (2, 3, 4))); col = mix(col, hexc("#0b0908"), claw)
        nos = sum(smooth(0.0052, 0.0030, np.linalg.norm(P - np.array([.4835, s * .0135, .0800]), axis=1)) for s in (1, -1)); m = bump(P[:, 2] - (.066 + .10 * np.maximum(.42 - P[:, 0], 0) ** 1.4), 0, 0.0016) * smooth(.325, .345, P[:, 0]); lat = 0
        ring = bump(np.linalg.norm((np.abs(P) * [1, 1, 1] - [.389, .0705, .1195]), axis=1), 0.0140, 0.0025); col = col * (1 - 0.75 * clamp(nos + 0.8 * m) - 0.25 * ring)[:, None]
        return dict(col=col, rough=clamp(0.44 - 0.06 * w + 0.06 * (1 - g)), disp=0.0008 * w + 0.0014 * w2 + 0.0006 * clamp(g - 1, -1, 1) * (0.3 + 0.7 * up) - 0.0024 * m - 0.0028 * nos + 0.0009 * fbm(P, 26, 3, 7) * (1 - toe), cav=clamp(0.70 + 0.30 * g) * (1 - 0.4 * m))
    parts.append(sculpt_animal("skin", body, L, (-.515, -.42, -.006), (.515, .42, .165), 0.0052, 4600, paint, 0.028, 0.06, [0.15, 0.40] + [0.15] * 5 + [0.40] * 4))
    def ep(c):
        n = norm(c["P"] - V3(.389, .0705, .1195)); a = n @ norm(V3(.30, .72, .62)); gold = mix(hexc("#8a7038"), hexc("#3f3218"), clamp(0.5 + 0.8 * vnoise(c["P"], 420, 2))); col = mix(hexc("#2b2418"), gold, smooth(0.40, 0.56, a)); return dict(col=mix(col, hexc("#050403"), smooth(0.72, 0.79, a)), rough=0.07)
    ball_eye(parts, V3(.389, .0705, .1195), .0128, ep)
    wc = ("#6a5c3e", "#2a2115")
    for i in range(4): parts.append(web(f"hindweb{i}", toes[i], toes[i + 1], wc, 0.15, reach=0.94, sag=0.13, start=0.03, alpha=0.97, z=0.0015))
    for i in range(3): parts.append(web(f"foreweb{i}", fing[i], fing[i + 1], wc, 0.40, reach=0.80, sag=0.28, start=0.05, alpha=0.90))
    return parts


# ================================================================ axolotl (leucistic)
def axolotl():
    img = plate("critters/axolotl-skin.png"); soft_ = plate("critters/axolotl-skin.png", 8); parts = []; blush, blood = hexc("#e58f8f"), hexc("#a3151f")
    wri, ank = V3(.292, .150, .015), V3(-.055, .146, .015)
    fing = [[wri, V3(.322, .143, .010), V3(.348, .134, .0045)], [wri, V3(.327, .157, .011), V3(.360, .163, .0045)], [wri, V3(.320, .170, .011), V3(.346, .191, .0045)], [wri, V3(.303, .176, .010), V3(.312, .202, .0045)]]
    toes = [[ank, V3(-.030, .168, .010), V3(-.012, .186, .0045)], [ank, V3(-.040, .180, .011), V3(-.032, .212, .0045)], [ank, V3(-.060, .183, .011), V3(-.063, .220, .0045)], [ank, V3(-.078, .176, .011), V3(-.096, .205, .0045)], [ank, V3(-.086, .160, .010), V3(-.112, .172, .0045)]]
    fore = ([V3(.282, .048, .050), V3(.258, .114, .054), wri], [.0205, .0145, .0090], 0.008); hind = ([V3(-.040, .036, .048), V3(.000, .108, .054), ank], [.0245, .0165, .0100], 0.008)
    L = Limbs([hind, fore] + [(t, [.0072, .0052, .0030], 0.003) for t in toes] + [(t, [.0068, .0049, .0028], 0.003) for t in fing]); ln = lambda p: Spline(p, 80, tight=True).length
    h0, f0 = ln(hind[0]), ln(fore[0]); L.lin = [(0, h0 + .07), (0, f0 + .07)] + [(h0, h0 + ln(t)) for t in toes] + [(f0, f0 + ln(t)) for t in fing]; L.root = np.array([0, 1] + [0] * 5 + [1] * 4)
    core = [V3(.335, 0, .056), V3(.24, 0, .059), V3(.10, 0, .060), V3(-.03, 0, .057)]; tailc = [V3(-.02, 0, .057), V3(-.12, 0, .055), V3(-.22, 0, .055), V3(-.33, 0, .054), V3(-.46, 0, .053)]
    zm = lambda P: .0430 + .010 * smooth(.44, .385, P[..., 0]) - .004 * smooth(.47, .50, P[..., 0])                     # height of the mouth line
    def body(P):
        d = chain(P, core, [.050, .056, .061, .050], 0.02); Q = P * np.array([1, 1.75, 0.92], np.float32); d = smin(d, chain(Q, [q * [1, 1, .92] for q in tailc], [.052, .043, .034, .023, .005], 0.015) * 0.75, 0.03)
        d = smin(d, ellipsoid(P, (.385, 0, .0575), (.092, .080, .0405)), 0.03); d = smin(d, ellipsoid(P, (.442, 0, .0515), (.058, .064, .0310)), 0.025)
        for s in (1, -1): d = smin(d, ellipsoid(P, (.338, s * .050, .056), (.046, .034, .034)), 0.02); d = smin(d, np.linalg.norm(P - np.array([.424, s * .054, .079], np.float32), axis=-1) - .0135, 0.014)
        lip = np.abs(P[..., 2] - zm(P).astype(np.float32)); return d - 0.0022 * np.exp(-((P[..., 2] - zm(P) - .0062) / .0045) ** 2) * smooth(.37, .40, P[..., 0]) + 0.0050 * np.exp(-(lip / .0024) ** 2) * smooth(.372, .392, P[..., 0])
    def paint(c):
        P, N = c["P"], c["N"]; x = P[:, 0]; t = triplanar(img, P, N, 0.55); g = lum(t) / np.maximum(lum(triplanar(soft_, P, N, 0.55)), 1e-3); dl, gl, li = L.nearest(P, 0.03); limb = (dl < 0.006) * gl; col = mix(t, hexc("#f3d3cb"), 0.38)
        col = mix(col, hexc("#f7e3da"), 0.50 * smooth(-0.1, -0.7, N[:, 2])); col = mix(col, blush, 0.55 * smooth(0.55, 1.0, limb)); near = np.exp(-(np.linalg.norm((np.abs(P) - [.318, .068, .066]) * [1, 1, 1], axis=1) / .034) ** 2); col = mix(col, blush, 0.65 * near)
        col = mix(col, blush, 0.22 * bump(x, .475, .035)); col = mix(col, blush, 0.30 * smooth(-.10, -.42, x)); costal = bump((x * 38) % 1, 0.5, 0.13) * smooth(-.055, -.02, x) * smooth(.255, .22, x) * smooth(.92, .55, np.abs(N[:, 2])) * (dl > 0.01); m = bump(P[:, 2] - zm(P), 0, .0019) * smooth(.376, .392, x)
        d, _, r = spots(P, 0.024, 5); frk = smooth(0.0030, 0.0012, d) * (r < 0.30) * smooth(-0.1, 0.4, N[:, 2]); d2, _, r2 = spots(P, 0.040, 11); gold = smooth(0.0036, 0.0010, d2) * (r2 < 0.35); col = mix(mix(col, hexc("#5a3b34"), 0.65 * frk), hexc("#d9a83c"), 0.4 * gold)
        nos = sum(smooth(0.0040, 0.0022, np.linalg.norm(P - np.array([.4925, s * .026, .0600]), axis=1)) for s in (1, -1)); pores = fbm(P, 210, 3, 4); col = mix(col, hexc("#8c3f43"), clamp(0.75 * m + 0.6 * nos)) * (1 - 0.12 * costal)[:, None]
        return dict(col=col * (0.90 + 0.10 * clamp(g, 0, 2))[:, None], rough=0.24 + 0.05 * pores, disp=-0.0022 * costal - 0.0026 * m - 0.0022 * nos + 0.00022 * pores + 0.0007 * fbm(P, 34, 3, 8), cav=1 - 0.45 * m - 0.12 * costal)
    parts.append(sculpt_animal("skin", body, L, (-.515, -.235, -.006), (.515, .235, .125), 0.0043, 4000, paint, 0.020, 0.035, [0.15, 0.62] + [0.15] * 5 + [0.62] * 4, tail=lambda V: clamp((-0.06 - V[:, 0]) / 0.44) ** 1.2))
    ball_eye(parts, V3(.4265, .0585, .0815), .0108, lambda c: (lambda a: dict(col=mix(mix(hexc("#e9b8a8"), hexc("#c9973f"), smooth(.44, .52, a)), hexc("#060405"), smooth(.60, .66, a)), rough=0.07))(norm(c["P"] - V3(.4265, .0585, .0815)) @ norm(V3(.25, .62, .74))))

    # ---- tail and back fin: one thin translucent sheet above, one below
    topz = Curve1((.29, .094), (.24, .112), (.10, .118), (-.03, .104), (-.12, .0985), (-.22, .089), (-.33, .078), (-.46, .057), (-.50, .054)); botz = Curve1((-.06, .014), (-.12, .012), (-.22, .021), (-.33, .031), (-.46, .049), (-.50, .054))
    htop = Curve1((.17, 0), (.12, .004), (.03, .012), (-.08, .026), (-.22, .052), (-.33, .060), (-.42, .047), (-.475, .025), (-.50, .0)); hbot = Curve1((-.075, 0), (-.14, .009), (-.25, .021), (-.35, .031), (-.43, .029), (-.478, .015), (-.50, 0))
    def fin(name, x0, base, h, s, n):
        def fn(u, v): x = lerp(x0, -.50, u); hh = h(x); z = base(x) - s * 0.012 * smooth(0, .06, u) * (1 - v) * smooth(1.0, .93, u) + s * hh * v; y = 0.007 * np.sin(x * 21 + v * 1.4) * v * smooth(0, 0.4, u); return np.stack([x - 0.010 * v * np.sin(np.pi * u), y, np.maximum(z, 0.002)], -1)
        def fp(c):
            u, v, P = c["u"], c["v"], c["P"]; ve = 1 - np.abs(vnoise(np.stack([P[:, 0] * 46 + s * P[:, 2] * 34, P[:, 2] * 17, 0 * u], -1), 1, 3)) * 5; vein = clamp(ve) * (1 - 0.6 * v); col = mix(mix(hexc("#f2a99e"), hexc("#f6c2b6"), v), blush, clamp(0.70 * vein + 0.30 * smooth(0.5, 0, v))); f, _, r = spots(P, .03, 4); frk = smooth(.003, .001, f) * (r < .3)
            return dict(col=mix(col, hexc("#6d443c"), 0.5 * frk), alpha=clamp(0.97 - 0.36 * smooth(0.05, 0.9, v) + 0.22 * vein + 0.3 * frk) * (1 - 0.45 * smooth(0.965, 1.0, v)) * (0.15 + 0.85 * smooth(0.0, 0.16 if s > 0 else 0.01, u)), rough=0.22, disp=0.0005 * vein)
        return surface(name, fn, np.linspace(0, 1, n), [0, 0.3, 0.65, 1], fp, lambda u, v, P: (along(P), clamp((-0.06 - P[..., 0]) / 0.44) ** 1.2 * (0.8 + 0.2 * v), 0 * u + TAIL, 0 * u + 1), mesh="fins")
    parts += [fin("dorsal-fin", .17, topz, htop, 1, 24), fin("ventral-fin", -.075, botz, hbot, -1, 15)]

    # ---- external gills: three rami a side, each a stalk with rows of fine filaments
    G = [((.322, .064, .049), (-.030, .062, -.004), (-.075, .120, .004), 0.10), ((.314, .066, .065), (-.034, .060, .030), (-.092, .108, .066), 0.42), ((.304, .056, .079), (-.030, .040, .046), (-.090, .070, .112), 0.75)]
    for i, (b, m1, e1, ph) in enumerate(G):
        b, m1, e1 = V3(*b), V3(*m1), V3(*e1); pts = [b - m1 * 0.35, b, b + m1, b + e1, b + e1 * 1.22 + V3(-.020, .004, .008)]; cv = Spline(pts); r = Curve1((0, .0130), (.25, .0115), (.6, .0072), (1, .0016)); sw = Sweep(cv, r, lambda u: r(u) * 1.25)
        def gp(c): n = vnoise(c["P"], 70, 2); return dict(col=mix(mix(hexc("#efb6ac"), blood, smooth(0.15, 0.75, c["u"] + 0.10 * n)), hexc("#5e0a12"), 0.25 * smooth(0.6, 1, c["u"])), rough=0.25, disp=0.0004 * n)
        t = tube(f"ramus{i}", sw, np.linspace(0, 1, 9), 7, gp, lambda u, v, P: (along(P), u, 0 * u + GILL, 0 * u + ph)); mirrored(t, phase=(ph + 0.5) % 1); parts.append(t)
        axis = norm(e1); back = norm(np.cross(np.cross(axis, V3(-1, -0.35, -0.55)), axis)); side = np.cross(axis, back); sub = lambda u: cv(lerp(0.26, 1.0, u))
        def fc(c): n = 0.5 + 0.5 * vnoise(c["P"], 90, 6); return mix(mix(blood * 0.75, hexc("#d4303a"), n), hexc("#f08a86"), 0.45 * smooth(0.55, 1.0, c["v"]))
        for j, (an_, w) in enumerate(((-78, .040), (-42, .050), (-8, .046), (26, .050), (62, .040), (100, .026))):
            q = math.radians(an_); parts.append(fringe(f"fimbriae{i}{j}", sub, w, back * math.cos(q) + side * math.sin(q), 46, fc, GILL, ph, nu=8, alpha=1.0, curl=0.35 * (1 if j % 2 else -1), taper=((0, .55), (.25, 1), (.7, .85), (1, .35)), uvscale=1.0, lean=0.45, seed=i * 7 + j))
    return parts


BUILD = {"african-dwarf-frog": (frog, dict(ao_dist=0.16)), "axolotl": (axolotl, dict(ao_dist=0.16))}
if __name__ == "__main__":
    ids = [a for a in sys.argv[sys.argv.index("--") + 1:]] or list(BUILD)
    for cid in ids: reset(); f, kw = BUILD[cid]; finish(cid, f(), body_double=False, ao_floor=0.3, **kw)
