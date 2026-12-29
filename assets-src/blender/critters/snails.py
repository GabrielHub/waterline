"""Freshwater snails: blender ... --python snails.py -- mystery-snail [more ids]
Shell = logarithmic spiral sweep of a shaped generating curve (growth lines, bands and ribs follow shell growth). Soft body = signed distance sculpt.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from critlib import *

SPECIES = {
    # ap: where the aperture centre sits over the foot (x, y); sink: how far the lowest whorl presses into the foot
    # W: expansion per whorl, D: distance of the tube centre from the axis, a, b: radial and axial tube radius, H: axial travel (all relative to the last whorl)
    "mystery-snail": dict(W=2.05, D=0.50, a=0.54, b=0.66, H=0.98, turns=4.6, apex=(-0.64, -0.68, 0.24), open=(-0.42, 0.08, -1), size=0.415, ap=(0.105, -0.010), sink=0.004, shoulder=0.16, skin="gold",
                          foot=dict(len=(0.50, -0.50), w=0.165, h=0.052, head=(0.40, 0, 0.095), hr=(0.090, 0.066, 0.052))),
    "nerite-snail": dict(W=3.3, D=0.40, a=0.60, b=0.60, H=0.62, turns=2.7, apex=(-0.80, -0.50, 0.10), open=(-0.12, 0.00, -1), size=0.50, ap=(0.050, -0.020), sink=-0.012, shoulder=0.02, skin="nerite", 
                         deck=dict(z=(0.284, 0.210), top=((-.10, .262), (-.08, .258), (-.05, .236), (-.02, .219), (.01, .211), (.04, .207), (.065, .200), (.09, .185)),
                                   lip=((-.10, .222), (-.08, .228), (-.05, .240), (-.02, .250), (.01, .250), (.04, .244), (.06, .222), (.075, .205), (.09, .185))),
                         foot=dict(len=(0.44, -0.42), w=0.225, h=0.035, head=(0.42, 0, 0.062), hr=(0.070, 0.082, 0.036))),
    "ramshorn-snail": dict(W=1.95, D=0.67, a=0.335, b=0.36, H=0.05, turns=4.4, apex=(-0.16, -0.95, 0.24), open=(-0.75, 0.0, -1), size=0.375, ap=(0.135, 0.0), sink=0.004, shoulder=0.0, skin="ramshorn",
                           foot=dict(len=(0.48, -0.46), w=0.100, h=0.036, head=(0.41, 0, 0.066), hr=(0.075, 0.056, 0.040))),
    "assassin-snail": dict(W=1.50, D=0.36, a=0.40, b=0.62, H=2.15, turns=7.2, apex=(-0.93, -0.17, 0.30), open=(-0.40, 0.0, -1), size=0.255, ap=(0.125, -0.012), sink=0.004, shoulder=0.05, skin="assassin",
                           foot=dict(len=(0.50, -0.44), w=0.085, h=0.032, head=(0.44, 0, 0.060), hr=(0.062, 0.042, 0.032))),
}


def shell(cid, s):
    """Returns the shell Part list and the world position and frame of the aperture."""
    k = math.log(s["W"]) / (2 * math.pi); th0 = -2 * math.pi * s["turns"]; a_ = norm(np.array(s["apex"], float)); d = np.array(s["open"], float); t_ = norm(d - a_ * (d @ a_)); r_ = np.cross(a_, t_); S = s["size"]
    M = np.stack([r_, t_, a_], 1)                                          # local x: axis to aperture centre, y: growth direction at the aperture, z: towards the apex
    mid = np.array([0.0, 0.0, -(s["H"] * 0.5 + s["b"] * 0.5)]) if s["H"] > 0.3 else np.zeros(3); at = np.zeros(3)
    kind = s["skin"]; ribs = 15
    def prof(ph):
        """Tube cross-section in units of a and b. ph = 0 is the outermost point, pi/2 the side towards the apex."""
        c, z = np.cos(ph), np.sin(ph); r = np.ones_like(ph)
        if kind == "gold": r = 1 + s["shoulder"] * bump(np.mod(ph + np.pi, 2 * np.pi) - np.pi, 0.95, 0.40) - 0.06 * bump(np.mod(ph + np.pi, 2 * np.pi) - np.pi, 1.55, 0.25)
        if kind == "assassin": r = 1 + 0.06 * bump(np.mod(ph + np.pi, 2 * np.pi) - np.pi, 0.9, 0.4); z = np.where(z < 0, -np.abs(z) ** 0.92, z)
        return r * c, r * z
    def fn(u, v):
        u = np.asarray(u, float); inside = np.maximum(u - 1.004, 0); fold = np.pi * clamp((u - 1) / 0.004); q = np.minimum(u, 1) - inside + 0.035 * s["a"] / ((s["D"] + s["a"]) * -th0) * np.sin(fold); th = lerp(th0, 0.0, q); e = np.exp(k * th); ph = 2 * np.pi * v; c, z = prof(ph)
        sh = (1 - 0.035 * (1 - np.cos(fold)) - 0.05 * clamp(inside / 0.02)) * np.sqrt(np.maximum(1 - (1 - clamp(q * s["turns"] / 0.30)) ** 2, 0)); lipf = 1 + (0.030 if kind != "ramshorn" else 0.012) * smooth(0.988, 1.0, q)                 # rolled inner wall and slightly flared lip
        R = (s["D"] + s["a"] * c * sh * lipf) * e; Z_ = (-s["H"] + s["b"] * z * sh * lipf) * e
        # local axes: theta = 0 on +x, growing towards +y
        P = np.stack([R * np.cos(th), R * np.sin(th), Z_], -1) - mid; return (P * S) @ M.T + at
    def paint(c):
        u, v, P, N = c["u"], np.mod(c["v"], 1), c["P"], c["N"]; q = np.where(u > 1, 2 - u, u); th = lerp(th0, 0.0, q); e = np.exp(k * th); s_ = (e / k) * s["D"] * 1.6; ph = np.mod(2 * np.pi * v + np.pi, 2 * np.pi) - np.pi; inner = u > 1
        g3 = lambda f, fv, sd: vnoise(np.stack([s_ * f, np.cos(ph) * fv, np.sin(ph) * fv], -1), 1, sd)                                      # noise stretched along growth lines
        lines = 0.5 * g3(26, 1.2, 1) + 0.3 * g3(60, 1.6, 2) + 0.2 * g3(140, 2.2, 3); coarse = g3(5.0, 0.8, 4); pits = fbm(P, 90, 3, 6); rib = 0; cav = np.ones(len(u)); rough = 0.22 + 0.08 * pits
        suture = smooth(0.55, 1.0, np.abs(ph) / np.pi)
        if kind == "gold":
            col = mix(hexc("#bd7c18"), hexc("#e6b850"), clamp(0.5 + 0.45 * lines + 0.22 * coarse + 0.10 * pits)); band = 0.10 * bump(np.sin(ph * 5.5 + 0.4), 1, 0.35) ; col = mix(col, hexc("#a9681a"), clamp(band * (0.6 + g3(3, 0.5, 8)))); rest = smooth(0.72, 0.9, g3(3.1, 0.25, 21)); col = mix(col, hexc("#8a5416"), 0.22 * rest); col = mix(col, hexc("#9c5a14"), 0.30 * suture)
            col = mix(col, hexc("#f4dfa3"), 0.35 * smooth(0.6, 1.3, ph)); apex = 1 - smooth(-4.3 * 2 * np.pi, -2.6 * 2 * np.pi, th); col = mix(col, hexc("#b9a07a"), apex * clamp(0.6 + 0.8 * pits)); h = 0.0016 * lines + 0.0014 * coarse * smooth(-6, -1, th) + 0.0008 * rest; rough = rough + 0.2 * apex
        elif kind == "nerite":
            img = plate("critters/nerite-shell.png", 1.6); x = th / (2 * np.pi) * 2.6 * 1024; y = (ph / np.pi) * 1.05 * 1024 + 40 * g3(1.2, 0.6, 9); col = sample(img, x + 300, y + 512, True) * (1.0 + 0.12 * lines[:, None] + 0.10 * coarse[:, None])
            col = col * np.array([0.92, 0.86, 0.80]); apex = 1 - smooth(-2.55 * 2 * np.pi, -1.75 * 2 * np.pi, th); col = mix(col, hexc("#d8c9a6"), clamp(apex * (0.8 + pits))); h = 0.0012 * lines + 0.0016 * coarse; rough = 0.16 + 0.05 * pits + 0.3 * apex
        elif kind == "ramshorn":
            base = mix(hexc("#5c1a10"), hexc("#b4492c"), clamp(0.52 + 0.8 * lines + 0.35 * coarse)); d, _, r = spots(P, 0.030, 12); fleck = smooth(0.0085, 0.0030, d + 0.006 * fbm(P, 110, 3, 13)) * (r < 0.55); col = mix(base, hexc("#d98a5c"), 0.30 * fleck); col = mix(col, hexc("#7c2a1c"), 0.35 * suture); old = 1 - smooth(-4.2 * 2 * np.pi, -2.4 * 2 * np.pi, th); col = mix(col, hexc("#4a1710"), 0.6 * old)
            h = 0.0016 * lines + 0.0022 * coarse; rough = 0.2 + 0.06 * pits
        else:
            f = ph + 0.10 * g3(4, 0.8, 5); dark = np.maximum.reduce([bump(f, 1.02, 0.28), bump(f, 0.02, 0.24), bump(f, -0.88, 0.30), smooth(-1.5, -1.9, f)]); dark = smooth(0.30, 0.62, dark + 0.10 * lines); col = mix(mix(hexc("#c08a2a"), hexc("#e8c873"), clamp(0.5 + 0.7 * lines)), mix(hexc("#1d0c06"), hexc("#4a2412"), clamp(0.5 + 0.7 * lines)), dark)
            rr = 0.5 + 0.5 * np.cos(th * ribs + 0.35 * np.sin(ph)); env = smooth(-1.4, -0.2, ph) * (1 - 0.35 * smooth(1.0, 1.5, ph)); rib = (rr ** 1.6) * env; h = 0.0008 * lines * e + 0.0006 * coarse; col = col * (0.80 + 0.28 * rib)[:, None]; cav = 0.72 + 0.28 * np.maximum(rr, 1 - env); rough = 0.24 + 0.08 * pits
        if np.any(inner):
            nac = {"gold": "#e9cf94", "nerite": "#e8e4d6", "ramshorn": "#a04a34", "assassin": "#e6d5b0"}[kind]; depth = clamp((u - 1) / 0.05); col = mix(col, hexc(nac) * (1 - 0.75 * depth[:, None]), smooth(1.0015, 1.006, u)); h = h * smooth(1.004, 1.0, u)
        cav = cav * (1 - 0.45 * bump(np.abs(ph), np.pi * 0.5, 0.10) * (th < -0.3)); return dict(col=col, rough=rough, disp=h * S * 1.9, cav=cav)
    if kind == "assassin":  # real rib relief in the mesh as well
        f0 = fn
        def fn(u, v):
            P = f0(u, v); q = np.minimum(u, 1); th = lerp(th0, 0.0, q); ph = np.mod(2 * np.pi * np.asarray(v) + np.pi, 2 * np.pi) - np.pi; e = np.exp(k * th); rr = 0.5 + 0.5 * np.cos(th * ribs + 0.35 * np.sin(ph)); env = smooth(-1.4, -0.2, ph) * (1 - 0.35 * smooth(1.0, 1.5, ph))
            ax = np.stack([np.cos(th) * np.cos(ph), np.sin(th) * np.cos(ph), np.sin(ph)], -1) @ M.T; return P + ax * (0.055 * S * e * rr ** 1.6 * env * clamp(1 - (np.asarray(u) - 1) / 0.004))[..., None]
    # rings are counted back from the lip: dense on the last whorl, coarser towards the apex; ribs get whole numbers of rings
    near = [0.0]; tw = s["turns"]
    while near[-1] < s["turns"]: n_ = near[-1]; near.append(n_ + 1 / ((60 if n_ < 1.1 else 30) if kind == "assassin" else 44 if n_ < 1.2 else 28 if n_ < 2.3 else 16))
    u = np.maximum(1 - np.array(near[::-1]) / s["turns"], 0); u = np.r_[0, 0.012 / tw, 0.05 / tw, 0.12 / tw, u[u > 0.16 / tw], 1.001, 1.002, 1.003, 1.004, 1.02, 1.05]
    uu, vv = np.meshgrid(u, np.linspace(0, 1, 33)); rim = fn(np.ones(24), np.linspace(0, 1, 25)[:-1]).mean(0); at[:2] = np.array(s["ap"]) - rim[:2]; at[2] = s["foot"]["h"] * 1.02 - s["sink"] - fn(uu, vv)[..., 2].min()   # rest the lowest whorl on the foot
    def uvfn(U, V, L):  # conformal wedge: the strip widens at the same rate as the shell grows
        th = lerp(th0, 0.0, np.minimum(U, 1)) ; e = np.exp(k * th); r = (s["a"] + s["b"]) / 2 * S; ln = S * (s["D"] + s["a"] * 0.6) / k * e + np.maximum(U - 1, 0) * 2 * np.pi * tw * S * s["D"]; an = (V - 0.5) * 2 * np.pi * r * e
        g = r * 2 * np.pi * k / (2 * np.pi * (s["D"] + s["a"] * 0.6) * S); return np.stack([ln * np.cos((V - 0.5) * 2 * np.pi * g * 0), an], -1)
    p = surface("shell", fn, u, np.linspace(-0.5, 0.5, 21 if kind == "assassin" else 29), paint, lambda U, V, L: (clamp(0.5 - L[..., 0]), 0 * U, 0 * U + BODY, 0 * U + 1), closed=True, uvfn=uvfn, uvscale=1.0); p.open = True
    p.uv[..., 1] += 50 * np.floor(np.maximum((1 - p.param[..., 0].mean(1)) * tw, 0) / 0.5)[:, None]          # half whorls become separate islands: the long tapering strip packs badly
    if kind == "ramshorn":  # sunken first whorl: closes the umbilicus of the flat spiral
        r_in, hz = 0.46 * s["D"] * math.exp(k * (th0 + 2 * np.pi)), 0.62 * s["b"] * math.exp(k * (th0 + 2 * np.pi))
        def afn(u, v): t, a = np.pi * u, 2 * np.pi * v; return (np.stack([1.9 * r_in * np.sin(t) * np.cos(a), 1.9 * r_in * np.sin(t) * np.sin(a), hz * np.cos(t)], -1) * S) @ M.T + at
        p.cap = surface("apex", afn, np.linspace(0, 1, 7), np.linspace(0, 1, 13), lambda c: dict(col=mix(hexc("#5c1a10"), hexc("#a8553a"), clamp(0.5 + 0.9 * vnoise(c["P"], 260, 3))), rough=0.3, disp=0.0003 * vnoise(c["P"], 400, 2)), lambda U, V, L: (clamp(0.5 - L[..., 0]), 0 * U, 0 * U + BODY, 0 * U + 1), closed=True)
    if "deck" in s:  # callus sheet that joins the inner lip to the previous whorl: y over x along its top and bottom edges, in world space
        dk = s["deck"]; (z1, z0), tp, lp_ = dk["z"], np.array(dk["top"]).T, np.array(dk["lip"]).T
        def dfn(u, v): x = lerp(-0.10, 0.09, u); ya, yb = np.interp(x, *tp), np.interp(x, *lp_); return np.stack([x, ya + (yb - ya) * np.asarray(v, float) ** 1.25, lerp(z1, z0, v)], -1)
        def dp(c):
            P, v = c["P"], c["v"]; n = vnoise(P, 60, 3); ln = vnoise(P * [150, 30, 12], 1, 4); col = sample(plate("critters/nerite-shell.png", 1.6), P[:, 0] * 1400 + 900, P[:, 2] * 1400 + 300, True) * np.array([0.92, 0.86, 0.80]) * (1 + 0.12 * ln)[:, None]
            return dict(col=mix(col, hexc("#e6b487"), clamp(0.12 + 0.55 * smooth(0.35, 0.95, v + 0.15 * n))), rough=0.20 + 0.04 * n, disp=0.0005 * ln + 0.0004 * n)
        p.cap = surface("deck", dfn, np.linspace(0, 1, 15), np.linspace(0, 1, 6), dp, lambda U, V, L: (clamp(0.5 - L[..., 0]), 0 * U, 0 * U + BODY, 0 * U + 1)); p.cap.open = True
    return p, fn, M, at


def soft(cid, s, ap, M, rim):
    """Foot, head, neck and the column that enters the aperture. ap: aperture centre in world space."""
    f = s["foot"]; x0, x1 = f["len"]; w, h = f["w"], f["h"]; hd = np.array(f["head"]); hr = f["hr"]; kind = s["skin"]; img = plate("critters/snail-skin.png")
    wid = Curve1((x1, 0.0), (x1 + 0.05, w * 0.32), (x1 + 0.22, w * 0.80), (0.02, w), (x0 - 0.16, w * 0.98), (x0 - 0.05, w * 0.86), (x0, w * 0.55)); hei = Curve1((x1, 0.010), (x1 + 0.12, h * 0.62), (0, h * 1.25), (x0 - 0.14, h), (x0, h * 0.42))
    t_, a_ = M[:, 1], M[:, 2]; ra, rb = s["a"] * s["size"], s["b"] * s["size"]; inn = 0.30 * ra; cols = []     # mantle: a fan of short columns that fills the lip
    for k_ in (-0.52, 0.0, 0.52):
        c_ = ap + a_ * k_ * rb; rr = min(ra, rb) * (0.86 if k_ == 0 else 0.62); g_ = np.array([c_[0] * 0.75 + 0.02, np.clip(c_[1], -w * 0.45, w * 0.45), h * 0.55]); cols.append((c_ - t_ * inn, c_ + t_ * 0.10 * ra, g_, rr))
    snout = np.array([hd[0] + hr[0] * 0.75, 0, hd[2] - hr[2] * 0.35])
    def sdf(P):
        x = clamp(P[..., 0], x1, x0).astype(np.float32); W_, H_ = wid(x).astype(np.float32), hei(x).astype(np.float32); y = P[..., 1]
        ruffle = 0.010 * np.sin(P[..., 0] * 38 + np.sign(y) * 0.7) * smooth(0.5, 1.0, np.abs(y) / np.maximum(W_, 1e-3)) * smooth(x1, x1 + 0.2, x)
        dx = np.maximum(np.maximum(P[..., 0] - x0, x1 - P[..., 0]), 0); q = np.stack([np.abs(y) / np.maximum(W_ + ruffle, 0.006), (P[..., 2]) / np.maximum(H_, 0.006)], -1); r = np.linalg.norm(q, axis=-1)
        top = (r - 1) * np.minimum(np.maximum(W_, 0.006), np.maximum(H_, 0.006)) ; foot = np.sqrt(np.maximum(top, 0) ** 2 + dx ** 2) + np.minimum(top, 0); foot = np.maximum(foot, -P[..., 2])
        neck = None
        for a0, a1, a2, rr in cols: e = chain(P, [a0, a1, a2], [rr * 0.90, rr * 0.92, min(rr, w * 0.7)]); neck = e if neck is None else smin(neck, e, 0.05)
        w_ = P - ap.astype(np.float32); s_ = w_ @ t_.astype(np.float32); e_ = np.sqrt((w_ @ M[:, 0].astype(np.float32) / ra) ** 2 + (w_ @ a_.astype(np.float32) / rb) ** 2); neck = smax(neck, (e_ - 0.86 - 1.1 * np.maximum(s_ - 0.004, 0) / ra + 1.0 * np.maximum(-s_, 0) / ra) * min(ra, rb), 0.02)
        nb = np.array([ap[0] + 0.02, ap[1] * 0.5, max(h, rim[:, 2].min() * 0.85)]); neckf = chain(P, [nb, np.array([hd[0] - 0.11, 0, hd[2] + 0.008]), hd], [min(ra * 0.75, hr[1] * 1.15), hr[1] * 0.95, hr[1] * 0.80])
        head = ellipsoid(P, hd, hr); sn = cone(P, hd, snout, hr[2] * 0.9, hr[2] * 0.62); d = smin(smin(foot, neck, 0.06), smin(neckf, smin(head, sn, 0.03), 0.05), 0.045)
        for sy in (1, -1):
            if kind == "gold": d = smin(d, chain(P, [snout + [-0.01, sy * 0.022, 0.0], snout + [0.045, sy * 0.050, -0.006], snout + [0.115, sy * 0.082, -0.026]], [0.017, 0.012, 0.004]), 0.014)       # labial palps
            eb = hd + np.array([-0.012, sy * hr[1] * 0.86, hr[2] * 0.62]); d = smin(d, cone(P, eb, eb + np.array([0.004, sy * 0.020, 0.018]), 0.016, 0.0125), 0.012) if kind != "ramshorn" else d                                       # eye stalks
        d = np.maximum(d, -(np.linalg.norm((P - (snout + np.array([hr[2] * 0.55, 0, -0.028]))) * np.array([1, 0.45, 1.3]), axis=-1) - 0.011)); return d
    tint = dict(gold=("#d9b27e", "#7d5a3a", "#f0a040"), nerite=("#6f6858", "#22201c", "#b9a978"), ramshorn=("#b4442f", "#6d1a14", "#e68a6a"), assassin=("#d8cba9", "#5b4c38", "#f1e9cf"))[kind]
    def paint(c):
        P, N = c["P"], c["N"]; sk = triplanar(img, P, N, 0.34); g = lum(sk); g = g / 0.30; fine = lum(triplanar(img, P + 3.3, N, 0.16)) / 0.30; m = clamp(0.5 + 0.7 * (g - 1) + 0.35 * fbm(P, 9, 3, 4)); col = mix(hexc(tint[1]), hexc(tint[0]), clamp(m * 1.05)) * (0.75 + 0.3 * fine)[:, None]
        d, _, rn = spots(P, 0.0115, 7); sz = 0.0014 + 0.0030 * rn ** 2; sp = smooth(sz * 1.25, sz * 0.55, d + 0.0009 * vnoise(P, 320, 6)) * (rn > 0.30); col = mix(col, hexc(tint[2]), (0.62 if kind == "nerite" else 0.5) * sp) if kind != "ramshorn" else mix(col, hexc(tint[2]), 0.3 * sp)
        d2, _, r2 = spots(P, 0.009, 9); col = mix(col, hexc(tint[1]) * 0.6, 0.45 * smooth(0.0030, 0.0010, d2) * (r2 > 0.5)); edge = smooth(h * 0.55, 0.004, P[:, 2]); col = mix(col, clamp(hexc(tint[0]) * 1.25), 0.45 * edge); sole = smooth(-0.7, -0.95, N[:, 2]) * (P[:, 2] < 0.02); col = mix(col, clamp(hexc(tint[0]) * 1.1), 0.6 * sole)
        wr = np.sin(P[:, 0] * 260 + 5 * fbm(P, 14, 2, 3)) * smooth(0.0, 0.05, P[:, 2] - h * 0.6); return dict(col=col, rough=clamp(0.24 + 0.12 * (1 - g)), disp=smooth(0.002, 0.020, P[:, 2]) * (0.0030 * (g - 1) * (1 - sole) + 0.0011 * (fine - 1) + 0.0006 * wr), cav=clamp(0.62 + 0.42 * g))
    def anim(V): return clamp(0.5 - V[:, 0]), clamp((0.16 - V[:, 2]) / 0.16) * 0.55 + 0.45 * smooth(x0 - 0.2, x0 + 0.05, V[:, 0]), 0 * V[:, 0] + FOOT, 0 * V[:, 0] + 0.5
    grp = lambda P, N: np.where(N[:, 2] < -0.72, 2, np.where(P[:, 1] > 0, 0, 1)); foot = sculpt("foot", sdf, (x1 - 0.04, -w - 0.06, -0.012), (x0 + 0.22, w + 0.06, max(ap[2] + ra * 0.6, hd[2] + hr[2] + 0.05)), 0.0056, 2600, paint, anim, levels=2, relax=5, group=grp, uvscale=0.9); parts = [foot]
    # tentacles: translucent, tapering, curling
    base = hd + np.array([0.012, hr[1] * 0.62, hr[2] * 0.70]); ln = dict(gold=0.42, nerite=0.30, ramshorn=0.30, assassin=0.17)[kind]; r0 = dict(gold=0.0125, nerite=0.0070, ramshorn=0.0070, assassin=0.0080)[kind]
    cv = Spline([base + [-0.030, -0.014, -0.022], base + [0.004, 0.004, 0.001], base + [ln * 0.28, ln * 0.20, ln * 0.13], base + [ln * 0.62, ln * 0.46, ln * 0.13], base + [ln * 0.94, ln * 0.74, ln * 0.03]]); rc = lambda u: r0 * (1 - 0.80 * np.asarray(u) ** 0.75); sw = Sweep(cv, rc)
    def tp(c): rn = 0.5 + 0.5 * np.sin(c["u"] * ln * 900 + 2 * vnoise(c["P"], 90, 2)); fl = smooth(0.2, 0.5, vnoise(c["P"], 150, 5)); return dict(col=mix(mix(hexc(tint[0]), hexc(tint[1]), 0.35 + 0.4 * fl), clamp(hexc(tint[2]) * 0.9), 0.25 * c["u"]), alpha=0.97 - 0.42 * c["u"], rough=0.25, disp=0.00035 * rn, cav=0.85 + 0.15 * rn)
    t = tube("tentacle", sw, np.linspace(0, 1, 19), 7, tp, lambda u, v, P: (clamp(0.5 - P[..., 0]), u, 0 * u + ANTENNA, 0 * u + 0.2), mesh="fins"); mirrored(t, phase=0.7); parts.append(t)
    # eyes
    er = dict(gold=0.0125, nerite=0.0095, ramshorn=0.0080, assassin=0.0085)[kind]; eb = hd + (np.array([0.0, hr[1] * 0.86 + 0.024, hr[2] * 0.62 + 0.024]) if kind != "ramshorn" else np.zeros(3))
    if kind == "ramshorn":  # no stalks: the eyes sit in the skin at the inner base of the tentacles
        ray = norm(np.array([0.20, 0.52, 0.80])); t = np.linspace(0, 0.12, 400); eb = hd + ray * (t[np.argmax(sdf((hd + ray * t[:, None]).astype(np.float32)) > 0)] - 0.0022)
    def efn(u, v): q = np.pi * u; a = 2 * np.pi * v; return eb + er * np.stack([np.sin(q) * np.cos(a), np.cos(q), np.sin(q) * np.sin(a)], -1)
    ec = hexc("#0a0806"); e = surface("eye", efn, np.linspace(0, 1, 9), np.linspace(0, 1, 15), lambda c: dict(col=mix(ec, hexc("#c08a30"), 0.8 * bump(c["u"], 0.36, 0.05) * (kind == "gold")), rough=0.08), lambda u, v, P: (clamp(0.5 - P[..., 0]), 0 * u, 0 * u + EYE, 0 * u + 1), closed=True); mirrored(e); parts.append(e)
    if kind == "assassin":  # inhalant siphon held up like a periscope
        tip = rim[np.argmax(rim[:, 0])]; cs = Spline([tip * [1, 0.6, 1] + [-0.07, 0, 0.006], tip * [1, 0.6, 1] + [0.012, 0, 0.004], [tip[0] + 0.105, 0.012, tip[2] + 0.030], [tip[0] + 0.175, 0.022, tip[2] + 0.092]]); sr = Curve1((0, 0.0185), (0.4, 0.0160), (0.85, 0.0125), (1, 0.0150)); sg = tube("siphon", Sweep(cs, sr), np.linspace(0, 1, 13), 10, lambda c: dict(tp(c), alpha=1.0, col=mix(hexc("#d6c8a4"), hexc("#3d3124"), smooth(-0.05, 0.35, fbm(c["P"], 60, 3, 8)))), lambda u, v, P: (clamp(0.5 - P[..., 0]), u, 0 * u + FOOT, 0 * u + 0.4)); parts.append(sg)
    if kind == "gold":  # horny operculum riding on the back of the foot
        c0 = np.array([-0.385, 0.0, float(hei(-0.385)) + 0.004]); R = rot("Y", -5)
        def ofn(u, v): a = 2 * np.pi * v; r = u; return (np.stack([0.088 * r * np.cos(a), 0.062 * r * np.sin(a), 0.010 * np.sqrt(np.maximum(1 - r ** 4, 0)) - 0.004 * bump(r, 0.35, 0.3)], -1)) @ R.T + c0
        def op(c): rings = np.sin(np.linalg.norm((c["P"] - c0) * [1, 1.35, 1] - [0.012, 0.02, 0], axis=1) * 620 + 2 * vnoise(c["P"], 30, 1)); return dict(col=mix(hexc("#3a1c0c"), hexc("#8a5426"), 0.5 + 0.35 * rings), rough=0.35, disp=0.0006 * rings)
        parts.append(surface("operculum", ofn, [0, 0.35, 0.7, 0.93, 1.0], np.linspace(0, 1, 17), op, lambda u, v, P: (clamp(0.5 - P[..., 0]), 0.2 * u, 0 * u + FOOT, 0 * u + 0.5), closed=False, flip=False)); parts[-1].open = True
    return parts


def build(cid):
    s = SPECIES[cid]; sh, fn, M, at = shell(cid, s); rim = fn(np.ones(24), np.linspace(0, 1, 25)[:-1]); ap = rim.mean(0); print(f"  aperture {ap.round(3)} rim z {rim[:, 2].min():.3f}..{rim[:, 2].max():.3f}; shell {sh.V.min(0).round(2)} {sh.V.max(0).round(2)}"); return [sh] + ([sh.cap] if hasattr(sh, "cap") else []) + soft(cid, s, ap, M, rim)


if __name__ == "__main__":
    ids = [a for a in sys.argv[sys.argv.index("--") + 1:]] or list(SPECIES)
    for cid in ids: reset(); finish(cid, build(cid), body_double=True, ao_dist=0.25, ao_floor=0.25)
