"""Fish prep (system Python): plate + annotation -> textures, cutout and geometry arrays for the Blender builder.

  python prep.py <id> [...]
Writes renders/fish/<id>/{body_albedo,body_normal,body_orm,fins}.webp, geo.npz, overlay.jpg, cutout.webp
See README.md for every annotation key.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.interpolate import PchipInterpolator
from scipy.spatial import Delaunay, cKDTree
from skimage import measure

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
PLATES = ROOT / "assets-src/plates/fish"
OUT = ROOT / "assets-src/renders/fish"

PART = dict(body=0, eye=1, dorsal=2, anal=3, caudal=4, adipose=5, pelvic=6, pectoral=8, barbel=10)

# Half width along the body (u: 0 snout, 1 end of the peduncle) as a fraction of the maximum half width.
WIDTH_PROFILES = {
    "slender":    [[0, 0], [.006, .21], [.015, .31], [.03, .42], [.06, .55], [.10, .68], [.16, .79], [.24, .93], [.34, 1], [.46, .98], [.60, .84], [.75, .60], [.88, .40], [1, .27]],
    "compressed": [[0, 0], [.006, .22], [.015, .32], [.03, .43], [.06, .58], [.11, .75], [.18, .88], [.27, .98], [.35, 1], [.48, .93], [.62, .74], [.77, .48], [.89, .32], [1, .22]],
    "cyprinid":   [[0, 0], [.006, .22], [.015, .33], [.03, .44], [.06, .57], [.11, .73], [.18, .86], [.27, .97], [.36, 1], [.50, .95], [.64, .79], [.78, .55], [.90, .37], [1, .25]],
    "catfish":    [[0, 0], [.010, .30], [.03, .50], [.06, .68], [.11, .86], [.18, .98], [.25, 1], [.38, .92], [.52, .74], [.68, .52], [.82, .34], [.92, .24], [1, .17]],
    "eel":        [[0, 0], [.004, .30], [.012, .52], [.03, .75], [.06, .92], [.12, 1], [.45, 1], [.70, .85], [.86, .58], [.95, .36], [1, .22]],
    "globose":    [[0, 0], [.015, .26], [.04, .43], [.08, .60], [.14, .78], [.24, .94], [.36, 1], [.50, .97], [.64, .78], [.78, .48], [.90, .30], [1, .20]],
    "sucker":     [[0, 0], [.008, .42], [.025, .64], [.06, .82], [.12, .94], [.20, 1], [.30, .99], [.45, .82], [.62, .56], [.80, .34], [.92, .23], [1, .16]],
}

DEFAULTS = dict(
    profile="cyprinid", width=.54, widest=[[0, .5], [.12, .50], [.4, .50], [1, .5]],
    nTop=[[0, 2.2], [.15, 2.1], [.4, 1.95], [1, 1.9]], nBottom=[[0, 2.2], [.2, 2.1], [.4, 2.15], [1, 1.9]],
    stations=48, sides=28, snap=12, relax=.42, snoutRelax=.55, inset=8, bleed="smear",
    eyeBulge=.32, eyeRim=1.04, eyeLift=.006, gillStep=.0036, lip=.0022, scaleRelief=.00062, scaleSize=12, scaleFine=2.0, headRelief=.3, skinNoise=.0011, headSmooth=0, peduncleTaper=.07, endBlend=0, flare=.25, endRound=.30, sideBias=.5,
    metal=dict(irid=.5, silver=.25, hue=[165, 255], sat=.45, val=.35), rough=.32,
    ridge=dict(width=.13, inset=7, strength=.9), belly=dict(width=.10, inset=7, strength=.9),
    rightWarp=4.0, bodyHeight=1024, finSpacing=1.0, gain=1.0, sat=1.0,
    pectoral=dict(yaw=42, droop=24, roll=20, scale=1.0), pelvic=dict(splay=20, offset=.22), fins={}, inpaint=[], ignore=[], cuts=[], barbels=[], growth=[], noSnap={}, outlineSmooth=0, erase=[], draw=[],
)

lin = lambda c: np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
lum = lambda c: c @ np.array([.2126, .7152, .0722])


def blur(a, s):
    if np.isscalar(s):
        s = (s, s)
    return ndi.gaussian_filter(a, tuple(s) + (0,) * (a.ndim - 2), mode="nearest")


def erode(m, r):
    return ndi.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1] > r


def dilate(m, r):
    return ndi.distance_transform_edt(~m) <= r


def merge(a, b):
    r = dict(a)
    for k, v in b.items():
        r[k] = merge(r[k], v) if isinstance(v, dict) and isinstance(r.get(k), dict) else v
    return r


def curve(spec, u):
    if np.isscalar(spec):
        return np.full(np.shape(u), float(spec))
    p = np.array(spec, float)
    return PchipInterpolator(p[:, 0], p[:, 1], extrapolate=True)(np.clip(u, p[0, 0], p[-1, 0]))


def sample(img, x, y, order=1):
    """Sample an image at pixel coordinates."""
    if img.ndim == 2:
        return ndi.map_coordinates(img, [y, x], order=order, mode="nearest")
    return np.stack([ndi.map_coordinates(img[..., c], [y, x], order=order, mode="nearest") for c in range(img.shape[2])], -1)


def pushpull(img, valid):
    """Smooth fill of invalid pixels from the valid ones (image pyramid)."""
    if min(img.shape[:2]) <= 2 or valid.all():
        w = valid.astype(float)
        m = (img * w[..., None]).sum((0, 1)) / max(w.sum(), 1e-6)
        return np.where(valid[..., None], img, m)
    h, w = img.shape[:2]
    H, W = (h + 1) // 2 * 2, (w + 1) // 2 * 2
    P = np.pad(img, ((0, H - h), (0, W - w), (0, 0)), mode="edge")
    V = np.pad(valid, ((0, H - h), (0, W - w)), mode="edge").astype(float)
    ws = V.reshape(H // 2, 2, W // 2, 2).sum((1, 3))
    lo = (P * V[..., None]).reshape(H // 2, 2, W // 2, 2, -1).sum((1, 3)) / np.maximum(ws, 1e-6)[..., None]
    lo = pushpull(lo, ws > 0)
    up = np.stack([ndi.zoom(lo[..., c], 2, order=1, grid_mode=True, mode="nearest") for c in range(lo.shape[2])], -1)[:h, :w]
    return np.where(valid[..., None], img, up)


def poly_mask(shape, pts):
    im = Image.new("L", (shape[1], shape[0]))
    ImageDraw.Draw(im).polygon([tuple(p) for p in pts], fill=255)
    return np.array(im) > 0


class Fish:
    def __init__(self, id_):
        self.id = id_
        self.cfg = merge(DEFAULTS, json.loads((HERE / f"{id_}.json").read_text()))
        self.out = OUT / id_
        self.out.mkdir(parents=True, exist_ok=True)
        self.plate = np.asarray(Image.open(PLATES / f"{self.cfg.get('plate', id_)}.png").convert("RGB"), float) / 255
        self.matte()
        if self.cfg["erase"] or self.cfg["draw"] or self.cfg.get("iris"):
            self.retouch()
        self.outline()
        self.fix_body()
        self.sections()

    # ---- matte -------------------------------------------------------------
    def matte(self):
        C = self.plate
        h, w = C.shape[:2]
        med = np.median(np.concatenate([C[:12].reshape(-1, 3), C[-12:].reshape(-1, 3), C[:, :8].reshape(-1, 3)]), 0)
        yy, xx = np.mgrid[0:h, 0:w]
        X, Y = xx / w - .5, yy / h - .5
        A = np.stack([np.ones_like(X), X, Y, X * X, Y * Y, X * Y], -1)
        ok = np.abs(C - med).max(-1) < .035
        ok = erode(ok, 6)
        coef = np.linalg.lstsq(A[ok][::7], C[ok][::7], rcond=None)[0]
        self.bg = A @ coef
        self.noise = float(np.abs(C - self.bg)[ok].max(-1).mean())
        d = np.abs(C - self.bg).max(-1)
        thr = max(.028, self.noise * 4)
        fg = blur(d, .8) > thr
        self.solid = fg.copy()
        fg = ndi.binary_closing(fg, iterations=4)
        fg = ndi.binary_fill_holes(fg)
        lab, n = ndi.label(fg)
        size = np.bincount(lab.ravel())
        size[0] = 0
        keep = size > max(60, 0)
        # Keep the fish and detached membrane bits that sit close to it.
        main = lab == size.argmax()
        near = ndi.distance_transform_edt(~main) < 14
        ids = np.unique(lab[near & (lab > 0)])
        self.fg = np.isin(lab, [i for i in ids if keep[i]]) | main
        self.diff = d

    def retouch(self):
        """Correct the plate itself: erase wrong fins, draw small missing ones (adipose fin, gonopodium). Only the background is painted."""
        h, w = self.fg.shape
        for q in self.cfg["erase"]:
            m = blur(poly_mask((h, w), q).astype(float), 1.0)[..., None]
            self.plate = self.plate * (1 - m) + np.clip(self.bg, 0, 1) * m
        self.matte()
        free = ~self.fg
        yy, xx = np.mgrid[0:h, 0:w].astype(float)
        hexc = lambda s: np.array([int(s[i:i + 2], 16) / 255 for i in (1, 3, 5)])
        for i, d in enumerate(self.cfg["draw"]):
            m0 = blur(poly_mask((h, w), d["poly"]).astype(float), d.get("round", 3))
            m = smooth(.36, .64, m0) * free
            (ax, ay), (bx, by) = d["axis"]
            n = np.hypot(bx - ax, by - ay)
            t, s = ((xx - ax) * (bx - ax) + (yy - ay) * (by - ay)) / n, ((yy - ay) * (bx - ax) - (xx - ax) * (by - ay)) / n
            rng = np.random.default_rng(11 + i)
            v = blur(rng.standard_normal((256, 256)), (d.get("ray", 1.6), 2.0))  # streaks along the axis: fin rays
            v = ndi.map_coordinates(v / v.std(), [s + t * d.get("fan", 0) * s / n + 128, t * .06 + 40], order=1, mode="wrap")
            rim = np.exp(-((m0 - .5) / .16) ** 2) * d.get("rim", .25)
            al = np.clip(m * d.get("alpha", .6) * (1 + .30 * v + rim), 0, 1)[..., None]
            k = np.clip(t / n, 0, 1)[..., None]
            col = hexc(d["color"]) * (1 - k) + hexc(d.get("tip", d["color"])) * k
            self.plate = self.plate * (1 - al) + np.clip(col * (1 + .16 * v + rim)[..., None], 0, 1) * al
        if self.cfg.get("iris"):  # coloured sector of the iris (degrees, 90 = up); the eye keeps its own texture
            o, (ex, ey, r) = self.cfg["iris"], self.cfg["eye"]
            q, an = np.hypot(xx - ex, yy - ey) / r, np.degrees(np.arctan2(ey - yy, xx - ex)) % 360
            (a0, a1), (q0, q1) = o.get("sector", [15, 165]), o.get("ring", [.5, .9])
            m = smooth(q0 - .05, q0 + .05, q) * (1 - smooth(q1 - .12, q1 + .04, q)) * smooth(a0 - 12, a0 + 22, an) * (1 - smooth(a1 - 22, a1 + 12, an)) * o.get("strength", .8)
            Y = lum(self.plate)
            tone = np.clip(Y / max(float(np.average(Y, weights=m + 1e-9)), 1e-3), .35, 1.6)[..., None]
            self.plate = self.plate * (1 - m[..., None]) + np.clip(hexc(o["color"]) * tone, 0, 1) * m[..., None]
        self.matte()

    # ---- outline -----------------------------------------------------------
    def outline(self):
        c = self.cfg
        top, bot = np.array(c["top"], float), np.array(c["bottom"], float)
        x0, y0 = top[0]
        xe = min(top[-1, 0], bot[-1, 0])
        self.x0, self.xe, self.ytip = x0, xe, y0
        Q = np.linspace(0, 1, 3000)  # q = sqrt(u) keeps the blunt snout smooth
        xs = x0 + Q * Q * (xe - x0)
        self.Q = Q

        def fit(pts, side):
            pts = np.vstack([[x0, y0], pts[1:] if np.allclose(pts[0], [x0, y0]) else pts])
            q = np.sqrt(np.clip((pts[:, 0] - x0) / (xe - x0), 0, None))
            y = PchipInterpolator(q, pts[:, 1], extrapolate=True)(Q)
            tol = c["snap"]
            if not tol:
                return y
            solid = blur(self.diff, .7) > .055
            for _ in range(3):  # the free edge pulls its neighbourhood along, so rough points still land on it
                off, wt = np.zeros_like(y), np.zeros_like(y)
                for i in range(0, len(Q), 3):
                    xi, yi = int(round(xs[i])), y[i]
                    if xs[i] < x0 + 10 or any(a <= xs[i] <= b for a, b in c["noSnap"].get("top" if side > 0 else "bottom", [])):
                        continue
                    r = np.arange(-tol, tol + 1)
                    rows = np.clip(np.round(yi + r * (1 if side > 0 else -1)).astype(int), 0, self.fg.shape[0] - 1)
                    s = solid[rows, np.clip(xi, 0, self.fg.shape[1] - 1)]
                    # Free edge: background outside, solid inside, one transition.
                    if not s[:4].any() and s[-6:].all():
                        k = np.argmax(s)
                        off[i], wt[i] = (r[k] + .5) * (1 if side > 0 else -1), 1
                g = lambda a: ndi.gaussian_filter1d(a, 1.2 * len(Q) / 200)
                # Smooth in x, not in q: resample to columns.
                col = np.arange(np.floor(x0), np.ceil(xe) + 1)
                o = np.bincount(np.clip((xs - col[0]).astype(int), 0, len(col) - 1), off * wt, len(col))
                n = np.bincount(np.clip((xs - col[0]).astype(int), 0, len(col) - 1), wt, len(col))
                o = o / np.maximum(n, 1)
                if c["outlineSmooth"] and (n > 0).any():  # the free edge curls up where a fin begins: a running median ignores that
                    near = ndi.distance_transform_edt(n == 0, return_distances=False, return_indices=True)[0]
                    o = ndi.median_filter(o[near], 45, mode="nearest") * (n > 0)
                o, n = ndi.gaussian_filter1d(o, 5), ndi.gaussian_filter1d((n > 0).astype(float), 5)
                sm = np.where(n > .02, o / np.maximum(n, .02), 0) * smooth(.05, .5, n)
                fade = smooth(x0 + 4, x0 + 22, xs)
                y = y + np.interp(xs, col, sm) * fade
            if c["outlineSmooth"]:
                soft = ndi.gaussian_filter1d(np.interp(col, xs, y), c["outlineSmooth"], mode="reflect")
                y = y + (np.interp(xs, col, soft) - y) * smooth(x0 + 30, x0 + 90, xs) * (1 - smooth(xe - 40, xe - 10, xs))
            return y

        self.yt, self.yb = fit(top, 1), fit(bot, -1)
        self.yb = np.maximum(self.yb, self.yt)
        # The outline flares where the tail rays start; that flare belongs to the fin, not to the body.
        h = self.yb - self.yt
        i0 = int(np.searchsorted(Q * Q, .72))
        im = i0 + int(np.argmin(h[i0:]))
        if im < len(Q) - 5:
            over = np.maximum(h - h[im], 0) * (np.arange(len(Q)) > im) * (1 - c["flare"]) / 2
            self.yt, self.yb = self.yt + over, self.yb - over
        t = np.clip((Q * Q - .965) / .035, 0, 1) ** 2.2 * c["endRound"] / 2  # rounded hypural edge
        self.yt, self.yb = self.yt + (self.yb - self.yt) * t, self.yb - (self.yb - self.yt) * t
        body = np.zeros(self.fg.shape, bool)
        cols = np.arange(int(np.ceil(x0)), int(xe) + 1)
        q = np.sqrt((cols - x0) / (xe - x0))
        a, b = np.interp(q, Q, self.yt), np.interp(q, Q, self.yb)
        rows = np.arange(self.fg.shape[0])[:, None]
        body[:, cols] = (rows >= a) & (rows <= b)
        self.body = body
        # Greyish skin deep inside the body is not background; only notches that open to the outside are.
        self.interior = erode(body, 9) | (body & ndi.binary_fill_holes(self.solid))
        fx = np.where((self.fg | body).any(0))[0]
        self.xs = min(x0, fx[0]) if x0 - fx[0] < 6 else x0
        self.xt = c.get("tailX", fx[-1])
        self.L = self.xt - self.xs
        self.H = (self.yb - self.yt).max()
        q = np.sqrt(np.clip(c.get("originU", .5), 0, 1))
        self.yc = float(np.interp(q, Q, (self.yt + self.yb) / 2))

    def fix_body(self):
        """Paint over fins or feelers that lie on the flank, then bleed the skin past the outline."""
        P = self.plate.copy()
        self.patched = np.zeros(self.fg.shape, bool)
        solid = ndi.binary_opening(self.solid, iterations=1)
        core = erode(self.body, 3) & solid
        for it in self.cfg["inpaint"]:
            q = poly_mask(self.fg.shape, it["poly"]) & self.body
            q = ndi.binary_dilation(q, iterations=2)
            base = pushpull(P, core & ~ndi.binary_dilation(q, iterations=2))
            if it.get("from"):
                dx, dy = it["from"]
                src = pushpull(P, core)
                yy, xx = np.nonzero(q)
                det = np.log(src + .03) - np.log(blur(src, 9) + .03)
                m = np.zeros_like(P)
                m[yy, xx] = sample(det, xx + dx, yy + dy)
                fill = np.clip((blur(base, 5) + .03) * np.exp(m) - .03, 0, 1)
            else:
                fill = blur(base, 3)
            w = blur(q.astype(float), 2.5)[..., None]
            P = np.where(core[..., None] | q[..., None], P * (1 - w) + fill * w, P)
            self.patched |= q
        self.clean = P
        core = erode(self.body & (solid | self.interior), max(1, int(self.cfg["inset"]) - 3))
        idx = ndi.distance_transform_edt(~core, return_distances=False, return_indices=True)
        near = P[idx[0], idx[1]]
        out = ~core
        soft = blur(near, 2)
        if self.cfg["bleed"] == "mirror":  # continue the pattern past the outline by reflecting it, so stripes and scales do not smear
            core = blur(core.astype(float), 4) > .5
            out = ~core
            idx = ndi.distance_transform_edt(out, return_distances=False, return_indices=True).astype(float)
            idx = np.stack([blur(np.where(out, i, 0), 2) / np.maximum(blur(out.astype(float), 2), 1e-3) for i in idx])
            yy, xx = np.mgrid[0:core.shape[0], 0:core.shape[1]].astype(float)
            soft = sample(np.where(core[..., None], P, near), 2 * idx[1] - xx, 2 * idx[0] - yy)
        self.skin = np.where(out[..., None], soft, P)

    # ---- body loft -----------------------------------------------------------
    def sections(self):
        c = self.cfg
        prof = c.get("widthProfile") or WIDTH_PROFILES[c["profile"]]
        Q, u = self.Q, self.Q ** 2
        p = np.array(prof, float)
        w = PchipInterpolator(np.sqrt(p[:, 0]), p[:, 1])(Q) * self.H / 2 * c["width"]
        k = 1 - c["peduncleTaper"]  # taper the peduncle to a thin vertical wedge that the caudal fin grows out of
        t = np.clip((u - k) / (1 - k), 0, 1)
        w = w * (1 - t ** 1.35)
        self.w = np.maximum(w, np.minimum(1.0, (self.yb - self.yt) * .5))
        self.w[0] = 0
        x = self.x0 + u * (self.xe - self.x0)
        d = lambda a: np.gradient(a)
        ds = np.sqrt(d(x) ** 2 + d(self.w) ** 2 + .2 * (d(self.yt) ** 2 + d(self.yb) ** 2))
        ds = np.where(u > .97, np.minimum(ds, np.abs(d(x)) * 2.5), ds)
        rho = 1 + .85 * np.exp(-(u / .16) ** 2) + 1.0 * np.exp(-(u / .03) ** 2) + .6 * smooth(.95, 1, u)
        S = np.cumsum(ds * rho)
        self.S = (S - S[0]) / (S[-1] - S[0])
        # Sampling position in the plate: relaxed towards arc length in front of the eye, so the face is not smeared.
        ue = max(.02, (c["eye"][0] - c["eye"][2] * 1.05 - self.x0) / (self.xe - self.x0))
        sg = np.cumsum(np.sqrt(d(x) ** 2 + d(self.w) ** 2))
        sg -= sg[0]
        f = np.clip(sg / np.interp(ue, u, sg), 0, 1)
        k = c["snoutRelax"] * (1 - smooth(.5 * ue, ue, u))
        xr = x * (1 - k) + (self.x0 + f * ue * (self.xe - self.x0)) * k
        self.sx = np.maximum.accumulate(np.where(u < ue, xr, x))
        self.nT, self.nB, self.wf = curve(c["nTop"], u), curve(c["nBottom"], u), curve(c["widest"], u)

    def at(self, q, *names):
        return [np.interp(q, self.Q, getattr(self, n)) for n in names]

    def ring(self, S, K=129):
        """Half sections at texture coordinate S: arc length fraction, lateral offset, plate y, relaxed content y."""
        S = np.atleast_1d(S)
        q = np.interp(S, self.S, self.Q)
        yt, yb, w, nt, nb, wf, sx = self.at(q, "yt", "yb", "w", "nT", "nB", "wf", "sx")
        x = self.x0 + q * q * (self.xe - self.x0)
        th = np.linspace(0, np.pi, K)[None]
        up = th <= np.pi / 2
        cw = yb - wf * (yb - yt)
        n = np.where(up, nt[:, None], nb[:, None])
        s_, c_ = np.abs(np.sin(th)), np.abs(np.cos(th))
        z = w[:, None] * s_ ** (2 / n)
        y = np.where(up, cw[:, None] - (cw - yt)[:, None] * c_ ** (2 / n), cw[:, None] + (yb - cw)[:, None] * c_ ** (2 / n))
        z[:, 0] = z[:, -1] = 0
        arc = np.concatenate([np.zeros((len(S), 1)), np.cumsum(np.hypot(np.diff(z), np.diff(y)), 1)], 1)
        tot = np.maximum(arc[:, -1:], 1e-6)
        t = arc / tot
        h = (y - yt[:, None]) / np.maximum(yb - yt, 1e-6)[:, None]
        k = self.cfg["relax"]
        hc = (1 - k) * h + k * t
        cy = yt[:, None] + hc * (yb - yt)[:, None]
        return dict(q=q, x=x, sx=sx, yt=yt, yb=yb, w=w, t=t, z=z, y=y, cy=cy, arc=tot[:, 0])

    def surf(self, S, T):
        """Loft points for matching arrays S, T (T: 0 ridge, 1 belly). Returns x, y, z in plate pixels and content coordinates."""
        S, T = np.ravel(S), np.ravel(T)
        r = self.ring(S)
        f = lambda a: np.array([np.interp(T[i], r["t"][i], a[i]) for i in range(len(S))])
        return r["x"], f(r["y"]), f(r["z"]), r["sx"], f(r["cy"])

    def locate(self, px, py):
        """Texture coordinates (S, T) whose content is plate pixel (px, py)."""
        px, py = np.ravel(px).astype(float), np.ravel(py).astype(float)
        S = np.interp(np.interp(px, self.sx, self.Q), self.Q, self.S)
        r = self.ring(S)
        T = np.array([np.interp(py[i], r["cy"][i], r["t"][i]) for i in range(len(S))])
        return S, T

    def normal(self, S, T):
        e = 2e-3
        P = lambda s, t: np.stack(self.surf(np.clip(s, 0, 1), np.clip(t, 0, 1))[:3], -1)
        a, b = P(S + e, T) - P(S - e, T), P(S, T + e) - P(S, T - e)
        n = np.cross(a, b)
        n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
        return n * np.where(n[:, 2:3] < 0, -1, 1)

    # ---- relief in plate space -------------------------------------------------
    def relief(self):
        """Height fields in plate pixels. fine goes to the normal map, macro moves vertices, ao darkens creases."""
        c = self.cfg
        h, w = self.fg.shape
        yy, xx = np.mgrid[0:h, 0:w].astype(float)
        fine, macro, ao = np.zeros((h, w)), np.zeros((h, w)), np.ones((h, w))
        if c.get("gill"):
            g = np.array(sorted(c["gill"], key=lambda p: p[1]), float)
            y0, y1 = g[0, 1], g[-1, 1]
            gx = PchipInterpolator(g[:, 1], g[:, 0])(np.clip(yy[:, 0], y0, y1))
            slope = np.gradient(gx)
            d = (xx - gx[:, None]) / np.sqrt(1 + slope ** 2)[:, None]
            m = .15 * (y1 - y0)
            tp = (smooth(y0 - m * .3, y0 + m, yy) * (1 - smooth(y1 - m, y1 + m * .3, yy)))
            A = c["gillStep"] * self.L
            plate = np.where(d < 0, np.exp(d / 26), 0)
            fine += .55 * A * tp * blur(plate, 1.1) - .25 * A * tp * np.exp(-((d - 2) / 3.5) ** 2)
            macro += A * tp * np.where(d < 0, np.exp(-(d / 60) ** 2), np.exp(-(d / 9) ** 2))
            ao *= 1 - .45 * tp * np.exp(-((d - 2.5) / 4) ** 2)
        if c.get("mouth"):
            m = np.array(c["mouth"], float)
            seg = np.linspace(0, len(m) - 1, 200)
            px, py = np.interp(seg, range(len(m)), m[:, 0]), np.interp(seg, range(len(m)), m[:, 1])
            im = np.ones((h, w), bool)
            im[np.clip(py.round().astype(int), 0, h - 1), np.clip(px.round().astype(int), 0, w - 1)] = False
            d, idx = ndi.distance_transform_edt(im, return_indices=True)
            end = np.hypot(m[-1, 0] - m[0, 0], m[-1, 1] - m[0, 1])
            along = np.clip(1 - np.hypot(idx[1] - m[0, 0], idx[0] - m[0, 1]) / max(end, 1) * .75, 0, 1)
            A = c["lip"] * self.L
            sc = max(end / 40, .6)
            groove, lips = np.exp(-(d / (2.6 * sc)) ** 2), np.exp(-((d - 7.5 * sc) / (4.5 * sc)) ** 2)
            fine += along * A * (.45 * lips - .9 * groove)
            macro += along * A * (.35 * lips - 1.1 * np.exp(-(d / (4.2 * sc)) ** 2))
            ao *= 1 - .6 * along * np.exp(-(d / (2.4 * sc)) ** 2)
        for i, o in enumerate(c["growth"]):  # raspberry-like head growth, humps, swellings
            m = blur(poly_mask((h, w), o["poly"]).astype(float), o.get("soft", 12))
            sz = o.get("size", 16)
            v = np.random.default_rng(5 + i).standard_normal((h, w))
            v = blur(v, sz / 2.2)
            v = np.abs(v / v.std())
            v = 1 - np.clip(v, 0, 2) / 2  # rounded lobes with narrow valleys
            if o.get("cells"):  # the lumps come from solid noise in bake_body
                v = np.ones_like(v)
            macro += o.get("raise", .004) * self.L * m + o.get("amp", .005) * self.L * m * (v - .5)
            fine += o.get("amp", .005) * self.L * .5 * m * v
            ao *= 1 - .35 * m * (1 - v) ** 2
        ex, ey, er = c["eye"]
        d = np.hypot(xx - ex, yy - ey) / er
        out = smooth(.95, 1.3, d)
        fine *= out
        fine += .0016 * self.L * er / 57 * np.exp(-((d - 1.12) / .08) ** 2) * (d > .5)
        macro *= smooth(1.0, 1.35, d)
        macro -= er * .08 * (1 - smooth(.3, .6, d))
        ao *= 1 - .45 * np.exp(-((d - 1.03) / .06) ** 2)
        self.fine, self.macro, self.ao = fine, macro, ao
        self.eyed = d
        return self


def sucker(F, x, z):
    """Oral disc of plecos and otos on the underside, in plate pixels: height, colour (linear mix weight), crease shadow."""
    o = F.cfg["sucker"]
    cx, r = o["at"], o["r"]
    rx, rz = (r, r) if np.isscalar(r) else r
    a, b = (x - cx) / rx, np.abs(z) / rz
    d = np.hypot(a, b) + .035 * np.sin(9 * np.arctan2(b, a))
    disc = 1 - smooth(.90, 1.04, d)
    slit = np.exp(-((a + .10) / .085) ** 2 * 1.4) * (1 - smooth(.30, .44, b))  # transverse mouth opening
    lip = np.exp(-((np.abs(a + .10) - .20) / .10) ** 2) * (1 - smooth(.30, .52, b))
    h = o.get("height", .0065) * F.L * (disc * (.45 + .75 * smooth(.35, .9, d)) + .35 * lip - 1.0 * slit * disc)
    return h, disc, slit, lip, np.exp(-((d - 1.03) / .05) ** 2)


# ---------------------------------------------------------------------------- body textures
def bake_body(F):
    c = F.cfg
    W, HH = 1024, c["bodyHeight"] // 2
    S = (np.arange(W) + .5) / W
    T = (np.arange(HH) + .5) / HH
    r = F.ring(S)
    interp = lambda a: np.stack([np.interp(T, r["t"][j], a[j]) for j in range(W)], 1)  # rows T, cols S
    cy, z, y = interp(r["cy"]), interp(r["z"]), interp(r["y"])
    cx = np.broadcast_to(r["sx"][None], cy.shape).copy()
    ins = np.minimum(2 if c["bleed"] == "mirror" else c["inset"], (r["yb"] - r["yt"]) * .10)[None]
    cyi = np.clip(cy, r["yt"][None] + ins, r["yb"][None] - ins)
    rng = np.random.default_rng(abs(hash(F.id)) % 2 ** 32 if False else sum(map(ord, F.id)) * 7919)
    skinL = np.clip(F.skin, 0, 1)
    eyed = sample(F.eyed, cx, cyi)
    ax = cx + 0.0

    def side(warp):
        dx = dy = 0
        if warp:
            n1, n2 = [blur(rng.standard_normal(cy.shape), (26, 40)) for _ in range(2)]
            m = smooth(1.15, 1.9, eyed) * smooth(F.x0 + 20, F.x0 + 80, cx) * (smooth(0, .07, T) * smooth(0, .07, 1 - T))[:, None]
            dx, dy = [n / n.std() * warp * m for n in (n1, n2)]
        X, Y = ax + dx, np.clip(cyi + dy, r["yt"][None] + ins, r["yb"][None] - ins)
        col = sample(skinL, X, Y, 3).clip(0, 1)
        if warp:
            v = blur(rng.standard_normal(cy.shape), (20, 34))
            col = np.clip(col * (1 + .035 * (v / v.std())[..., None] * (smooth(1.1, 1.6, eyed) * (smooth(0, .07, T) * smooth(0, .07, 1 - T))[:, None])[..., None]), 0, 1)
        return col, X, Y

    left, Xl, Yl = side(0)
    right, Xr, Yr = side(c["rightWarp"])
    # Unwrapped tube: v 0 = belly, .5 = ridge, 1 = belly; first half is the left flank.
    wrap = lambda a, b: np.concatenate([a[::-1], b], 0)
    alb = wrap(left, right)
    H = 2 * HH
    circ = 2 * r["arc"]  # px around the full ring
    # Ridge and belly: replace the smeared, mirrored detail by detail taken from the flank next to it.
    src = np.clip(F.skin, 0, 1)
    ref = blur(lum(src), 9)
    if c.get("patches"):  # [a, b] saturation: measure the detail inside each colour patch, or a red patch next to white leaves grey flakes
        kp, ls = smooth(*c["patches"], np.ptp(src, axis=-1) / (src.max(-1) + .02)), lum(src)
        ref = sum(k * blur(ls * k + 1e-4 * ls, 9) / blur(k + 1e-4, 9) for k in (kp, 1 - kp))
    det = np.log(lum(src) + .04) - np.log(ref + .04)
    if c.get("patches"):
        det = det * (1 - smooth(.08, .45, 4 * blur(kp, 2.5) * (1 - blur(kp, 2.5))))
    mw = smooth(1.2, 1.55, F.eyed) * smooth(.82, .98, blur(F.ao, 3))
    grain = blur(rng.standard_normal(det.shape), 1.1) + 2.2 * blur(rng.standard_normal(det.shape), 2.6)
    det = det * mw + grain / grain.std() * det[F.body].std() * .6 * (1 - mw)
    v = (np.arange(H) + .5) / H

    def strip(alb, centre, k, top):
        o = c[k]
        if not o or o["strength"] <= 0:
            return alb
        dv = v - centre
        if not top:
            dv = np.where(v > .5, v - 1, v)
        wd = o["width"] / 2 * 1.6
        rows = np.abs(dv) < wd
        px = dv[rows][:, None] * circ[None]
        off = (wd * circ + o["inset"])[None]
        off = np.minimum(off, .34 * (r["yb"] - r["yt"])[None])
        yy = r["yt"][None] + off + px if top else r["yb"][None] - off - px
        xx = cx[:1] + (37 if top else -29)
        xx = np.where(cx[:1] > F.xe - 60, cx[:1], xx) * np.ones_like(yy)
        dd = sample(det, xx, np.clip(yy, r["yt"][None] + 4, r["yb"][None] - 4))
        dd = dd - blur(dd, (12, 12))
        if o.get("quiet"):  # [a, b] px behind the snout: scale detail fades in there, so the chin and throat stay smooth
            dd = dd * smooth(F.x0 + o["quiet"][0], F.x0 + o["quiet"][1], cx[:1])
        base = blur(alb[rows], (0, 3))
        base = blur(np.pad(base, ((8, 8), (0, 0), (0, 0)), mode="edge"), (3.5, 5))[8:-8]
        new = np.clip((base + .02) * np.exp(np.clip(dd, -.9, .6) * o.get("detail", 1))[..., None] - .02, 0, 1)
        m = (1 - smooth(.45 * wd, wd, np.abs(dv[rows])))[:, None] * o["strength"]
        m = m * smooth(F.x0 + o.get("front", (6, 50))[0], F.x0 + o.get("front", (6, 50))[1], cx[:1])
        m = m * smooth(*o.get("eyeMask", (1.05, 1.5)), np.interp(Yl[0 if top else -1], [0, 1], [0, 1]) * 0 + np.minimum(eyed[0 if top else -1], 9))[None]
        alb = alb.copy()
        alb[rows] = alb[rows] * (1 - m[..., None]) + new * m[..., None]
        return alb

    # Front of the snout: only a few plate columns cover it, so keep their colour and drop their stretched detail.
    P3 = np.stack([np.broadcast_to(r["x"][None], y.shape), y, z], -1)
    nn = np.cross(np.gradient(P3, axis=1), np.gradient(P3, axis=0))
    nx = np.abs(nn[..., 0]) / (np.linalg.norm(nn, axis=-1) + 1e-9)
    cap = wrap(nx, nx) * smooth(1.0, 1.3, wrap(eyed, eyed)) * (np.arange(W) < W * .3)
    cap = blur(smooth(.45, .85, cap), 4)[..., None]
    tri = np.concatenate([alb[-40:], alb, alb[:40]])
    low = blur(np.pad(tri, ((0, 0), (30, 0), (0, 0)), mode="reflect"), (9, 12))[40:-40, 30:]
    vol = rng.standard_normal((48, 48, 48))  # solid noise: isotropic on the skin, also around the snout pole
    pts = np.stack([np.broadcast_to(r["x"][None], alb.shape[:2]), wrap(y, y), wrap(z, -z)])
    sp = sum(ndi.map_coordinates(vol, pts / k + 7 * k, order=1, mode="grid-wrap") for k in (1.7, 4.5))
    alb = alb * (1 - cap) + np.clip(low * (1 + .045 * sp[..., None]), 0, 1) * cap
    alb = strip(alb, .5, "ridge", True)
    roll = H // 2
    alb = np.roll(strip(np.roll(alb, 0, 0), 0, "belly", False), 0, 0)
    for k, centre in (("backTint", .5), ("bellyTint", 0)):
        if c.get(k):
            o = c[k]
            dv = np.abs(v - .5) if centre else np.minimum(v, 1 - v)
            m = (1 - smooth(o.get("from", .06), o.get("to", .14), dv))[:, None, None] * o.get("strength", .7)
            if o.get("until"):  # [u0, u1]: fades out along the body, u = 1 at the tail root
                m = m * (1 - smooth(*o["until"], r["q"] ** 2))[None, :, None]
            col = np.array([int(o["color"][i:i + 2], 16) / 255 for i in (1, 3, 5)])
            alb = alb * (1 - m) + np.clip(col * ((alb + .05) / (blur(alb, 12) + .05)) ** o.get("detail", 1), 0, 1) * m
    lumps = np.zeros(alb.shape[:2])
    for i, o in enumerate(c["growth"]):  # solid cellular lumps: they also hold where the plate is seen edge-on (forehead, crown)
        if not o.get("cells"):
            continue
        M_ = blur(poly_mask(F.fg.shape, o["poly"]).astype(float), o.get("soft", 12))
        M_ = blur(wrap(sample(M_, Xl, Yl), sample(M_, Xr, Yr)), 1.5)
        edge_on = smooth(*o.get("edgeOn", (.30, .62)), wrap(1 - np.abs(nn[..., 2]) / (np.linalg.norm(nn, axis=-1) + 1e-9), 1 - np.abs(nn[..., 2]) / (np.linalg.norm(nn, axis=-1) + 1e-9)))
        w_ = blur(M_ * edge_on, 6)
        big = M_ > .02
        q3 = pts[:, big].T
        hs = np.zeros(big.sum())
        for sz, amt in ((o["cells"], 1.0), (o["cells"] * .36, .42)):
            g0 = np.floor(q3.min(0) / sz) - 1
            n0 = (np.ceil(q3.max(0) / sz) + 2 - g0).astype(int)
            gr = np.stack(np.meshgrid(*[np.arange(k_) for k_ in n0], indexing="ij"), -1).reshape(-1, 3)
            sd_ = (gr + g0 + .5 + (np.random.default_rng(31 + i).random(gr.shape) - .5) * .9) * sz
            qw = q3
            if o.get("warp"):  # bend the cell walls, straight ones look like dried mud
                qw = q3 + o["warp"] * sz * np.stack([ndi.map_coordinates(vol, q3.T / (.55 * sz) + 13 * a_, order=1, mode="grid-wrap") for a_ in (1, 2, 3)], -1)
            dd_, _ = cKDTree(sd_).query(qw, k=2)
            hs += amt * np.sqrt(np.clip(1 - (dd_[:, 0] / (.80 * sz)) ** 2, 0, 1)) * (1 - .8 * np.exp(-(dd_[:, 1] - dd_[:, 0]) / (o.get("groove", .10) * sz)))
        dome = np.zeros(big.shape)
        dome[big] = hs / 1.42
        dome = blur(dome, .7)
        wb = (M_ * (o.get("side", .35) + (1 - o.get("side", .35)) * edge_on))
        flat = blur(alb * M_[..., None], 16) / np.maximum(blur(M_, 16), .05)[..., None]
        alb = alb * (1 - w_[..., None]) + flat * w_[..., None]
        k_ = wb[..., None] * o.get("shade", .55)
        alb = np.clip(alb * (1 - k_ * (.62 - dome[..., None])), 0, 1)
        lumps += o.get("bump", .004) * F.L * wb * dome
    for i, o in enumerate(c.get("strokes", [])):  # bands painted on the skin in space, for places the plate cannot show (front of the snout)
        path = np.array(o["path"], float)  # [x, y, distance from the midline] in plate px, mirrored
        near = np.full(alb.shape[:2], 1e9)
        q_ = np.stack([pts[0], pts[1], np.abs(pts[2])], -1)
        path = np.array([q_[np.unravel_index(np.argmin(((q_ - p_) ** 2).sum(-1)), near.shape)] for p_ in path])  # nearest skin points
        for a_, b_ in zip(path[:-1], path[1:]):
            e_ = b_ - a_
            t_ = np.clip(((q_ - a_) @ e_) / max(e_ @ e_, 1e-6), 0, 1)
            near = np.minimum(near, np.linalg.norm(q_ - a_ - t_[..., None] * e_, axis=-1))
        wob = sum(ndi.map_coordinates(vol, pts / k + 11 * k + i, order=1, mode="grid-wrap") * w_ for k, w_ in ((9.0, 1.6), (2.4, .7)))
        sf = o.get("soft", 2.0)
        m = (1 - smooth(o["width"] / 2 - sf, o["width"] / 2 + sf, near + wob * o.get("wobble", 1)))[..., None] * o.get("strength", 1)
        col = np.array([int(o["color"][j:j + 2], 16) / 255 for j in (1, 3, 5)])
        alb = alb * (1 - m) + np.clip(col * (1 + .07 * sp[..., None]), 0, 1) * m
    g = lum(alb)[..., None]
    alb = np.clip((g + (alb - g) * c["sat"]) * c["gain"], 0, 1)
    disc_h = disc_ao = 0
    if c.get("sucker"):
        hx = lambda s: np.array([int(s[i:i + 2], 16) / 255 for i in (1, 3, 5)])
        o = c["sucker"]
        X_, Z_ = np.broadcast_to(r["x"][None], alb.shape[:2]), wrap(z, z)
        under = smooth(.25, .7, wrap(np.abs(nn[..., 1]), np.abs(nn[..., 1])) / (np.linalg.norm(wrap(nn, nn), axis=-1) + 1e-9)) * (wrap(np.tile(T[:, None], (1, W)), np.tile(T[:, None], (1, W))) > .5)
        dh, disc, slit, lp, rim = sucker(F, X_, Z_)
        pap = sum(ndi.map_coordinates(vol, np.stack([X_ / k, Z_ / k, 0 * Z_ + k * 5]), order=1, mode="grid-wrap") for k in (2.6, 4.2))  # papillae
        skin_, m = hx(o.get("color", "#cdb497")), (disc * under * o.get("strength", .92))[..., None]
        col = skin_ * (1 + .07 * np.clip(pap, -1.5, 1.5))[..., None] * (.86 + .22 * smooth(.3, 1, np.hypot((X_ - o["at"]) / np.max(o["r"]), Z_ / np.max(o["r"]))))[..., None]
        col = col * (1 - .5 * lp[..., None]) + hx(o.get("lips", "#b98a72")) * .5 * lp[..., None]
        col = col * (1 - .85 * slit[..., None]) + hx("#3a211c") * .85 * slit[..., None]
        alb = np.clip(alb * (1 - m) + col * m, 0, 1)
        disc_h, disc_ao = under * (dh * .5 + .0007 * F.L * pap * disc), under * (.45 * rim + .5 * slit * disc)

    # Height -> normal map. Detail comes from the final albedo, so relief always sits on the visible scales.
    F_ = lambda img: wrap(sample(img, Xl, Yl), sample(img, Xr, Yr))
    L = np.log(lum(alb) + .05)
    ss = c["scaleSize"]
    band = blur(L, c['scaleFine']) - np.concatenate([blur(np.tile(L, (3, 1)), ss)[H:2 * H]])
    sd = np.sqrt(blur(band ** 2, 34))
    h = np.tanh(band / (sd + .05) * .8) * c["scaleRelief"] * F.L
    head = np.ones_like(h)
    if c.get("gill"):
        gx = np.mean([p[0] for p in c["gill"]])
        head = c["headRelief"] + (1 - c["headRelief"]) * smooth(gx - 25, gx + 15, wrap(Xl, Xr))
    eyem = wrap(eyed, eyed)
    # Top and front of the head are seen edge-on in the plate: their stretched detail looks like crumpled foil in the lamp reflection.
    edge_ = wrap(*[1 - np.abs(nn[..., 2]) / (np.linalg.norm(nn, axis=-1) + 1e-9)] * 2)
    calm = c["headSmooth"] * blur(smooth(.35, .75, edge_) * (1 - smooth(.8, 1.25, wrap(Xl, Xr) / (max(p[0] for p in c["gill"]) if c.get("gill") else F.x0 + .24 * F.L))), 5) if c["headSmooth"] else 0
    h = h * (1 - .9 * calm)
    # Pores and mucus: solid noise breaks up the lamp reflection where the plate gives no relief (snout, forehead, chin).
    micro = sum(ndi.map_coordinates(vol, pts / k + 3 * k, order=1, mode="grid-wrap") * k for k in (2.2, 4.8, 9.5)) / 9
    micro = blur(micro, .8) * (.30 * (1 - head) + .55 * cap[..., 0]) * c["skinNoise"] * F.L * (1 - .7 * calm)
    h = h * head * smooth(1.0, 1.15, eyem) + micro * smooth(1.0, 1.15, eyem) + F_(F.fine) + disc_h + lumps * smooth(1.0, 1.15, eyem)
    if c["endBlend"]:  # flatten the skin where it runs out into the tail fin, so the body does not end in a visible rim
        h = h * (1 - .92 * smooth(1 - c["endBlend"], 1 - .15 * c["endBlend"], r["q"] ** 2))[None]
    # Pixel size on the surface, in plate pixels.
    q = r["q"]
    x3 = np.stack([r["x"], r["w"], (r["yt"] + r["yb"]) / 2], -1)
    du = np.maximum(np.linalg.norm(np.gradient(x3, axis=0), axis=-1), .25)[None]
    dv = np.maximum(circ / H, .12)[None]
    hp = np.pad(h, ((2, 2), (0, 0)), mode="wrap")
    gx_ = np.gradient(h, axis=1) / du
    gy_ = np.gradient(hp, axis=0)[2:-2] / dv
    lim = 1.1
    n = np.stack([-gx_, gy_, np.ones_like(h)], -1)
    s = np.hypot(gx_, gy_)
    n[..., :2] *= (np.minimum(s, lim) / np.maximum(s, 1e-6))[..., None]
    n /= np.linalg.norm(n, axis=-1, keepdims=True)

    # ORM
    mx, mn = alb.max(-1), alb.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-3)
    d = np.maximum(mx - mn, 1e-4)
    R, G, B = alb[..., 0], alb[..., 1], alb[..., 2]
    hue = np.where(mx == R, ((G - B) / d) % 6, np.where(mx == G, (B - R) / d + 2, (R - G) / d + 4)) * 60
    M = c["metal"]
    hw = smooth(M["hue"][0] - 15, M["hue"][0] + 10, hue) * (1 - smooth(M["hue"][1] - 10, M["hue"][1] + 15, hue))
    irid = hw * smooth(M["sat"], M["sat"] + .3, sat) * smooth(M["val"], M["val"] + .3, mx) * M["irid"]
    silver = (1 - smooth(.14, .34, sat)) * smooth(.42, .75, mx) * M["silver"]
    metal = np.clip(blur(np.maximum(irid, silver), 1.0), 0, .9) * smooth(1.0, 1.1, eyem)
    metal += (1 - smooth(1.0, 1.05, eyem)) * smooth(.35, .75, mx) * .25
    rough = c["rough"] + .10 * np.clip(-band / (sd + .05), -1, 1.5) * head - .05 * (metal > .2) + .15 * calm
    rough = np.where(eyem < 1.03, .05, rough)
    rough = np.clip(blur(rough, .7), .05, .9)
    ao = F_(F.ao) * (1 - .22 * np.clip(-np.tanh(band / (sd + .05)), 0, 1) * head * smooth(1, 1.1, eyem)) * (1 - disc_ao)
    orm = np.stack([np.clip(ao, 0, 1), rough, metal], -1)
    # Bake a little of the crease shadow into the colour too: the runtime AO only affects ambient light.
    alb = alb * (1 - .45 * (1 - F_(F.ao)) - .3 * disc_ao)[..., None]
    F.baked = dict(albedo=alb, normal=n * .5 + .5, orm=orm, x=wrap(Xl, Xr), y=wrap(Yl, Yr))
    save = lambda n_, a, qy: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(F.out / n_, quality=qy, method=4, exact=True)
    save("body_albedo.webp", alb, 91)
    save("body_normal.webp", n * .5 + .5, 90)
    save("body_orm.webp", orm, 88)


# ---------------------------------------------------------------------------- body mesh
def to3(F, px, py, lat):
    """Plate pixels -> Blender metres (x snout, y left side of the fish, z up); the exporter turns that into glTF Y up."""
    return np.stack([.5 - (px - F.xs) / F.L, lat / F.L, (F.yc - py) / F.L], -1)


def along(F, px):
    return np.clip((px - F.xs) / F.L, 0, 1)


def body_mesh(F):
    c = F.cfg
    N, M = c["stations"], c["sides"] // 2 * 2
    S = np.arange(1, N + 1) / N
    V = np.arange(M) / M  # 0 belly, left flank, .5 ridge, right flank; denser where the section curves most
    V = V - c["sideBias"] * np.sin(4 * np.pi * V) / (4 * np.pi)
    Vn = np.append(V, 1.0)
    T = np.where(V <= .5, 1 - 2 * V, 2 * V - 1)
    sgn = np.where(V <= .5, 1, -1)
    SS, TT = np.repeat(S, M), np.tile(T, N)
    x, y, z, sx, cy = F.surf(SS, TT)
    n = F.normal(SS, np.clip(TT, .004, .996))
    n[:, 2] = np.where((TT < 1e-6) | (TT > 1 - 1e-6), 0, n[:, 2])
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    ex, ey, er = c["eye"]
    dm = sample(F.macro, sx, cy) * (1 - smooth(.9, .97, SS))
    # Do not let displacement collapse the thin snout rings.
    lim = .45 * np.minimum(np.repeat(F.ring(S)["w"], M) + 2, 60)
    dm = np.clip(dm, -lim, lim)
    x, y, z = x + n[:, 0] * dm, y + n[:, 1] * dm, np.maximum(z + n[:, 2] * dm, 0)
    if c.get("sucker"):
        o = c["sucker"]  # the mesh only gets the smooth pad, everything finer is in the normal map
        d = np.hypot((x - o["at"]) / np.max(o["r"][:1] if np.ndim(o["r"]) else o["r"]), z / np.max(o["r"]))
        y = y + o.get("height", .0065) * F.L * .7 * (1 - smooth(.55, 1.05, d)) * smooth(.3, .8, n[:, 1]) * (TT > .5)
    lat = z * np.tile(sgn, N)
    if c["endBlend"]:  # knife edge: the two sides meet on the midline and keep their own normals, no end cap that shows as a rim
        lat[-M:] = 0
    pole = np.array([[F.x0 + min(2.0, c["lip"] * F.L * .5), F.ytip, 0]])
    end = np.array([[F.xe + (0 if c["endBlend"] else .5), (F.yt[-1] + F.yb[-1]) / 2, 0]])
    P = np.vstack([np.stack([x, y, lat], -1), pole, end])
    ip, ie = N * M, N * M + 1
    faces, uvs = [], []
    v0, v1 = (lambda j: Vn[j]), (lambda j: Vn[j + 1])
    for i in range(N - 1):
        for j in range(M):
            k = (j + 1) % M
            a, b, c_, d_ = i * M + j, i * M + k, (i + 1) * M + k, (i + 1) * M + j
            ua, ub = S[i], S[i + 1]
            q = [(a, (ua, v0(j))), (b, (ua, v1(j))), (c_, (ub, v1(j))), (d_, (ub, v0(j)))]
            # Alternate the diagonal so shading has no spiral bias, mirrored left to right.
            tr = [(0, 1, 2), (0, 2, 3)] if (j < M // 2) == bool((i + j) % 2) else [(0, 1, 3), (1, 2, 3)]
            for t in tr:
                faces.append([q[t_][0] for t_ in t])
                uvs.append([q[t_][1] for t_ in t])
    for j in range(M):
        k = (j + 1) % M
        faces.append([ip, k, j]); uvs.append([(0, (v0(j) + v1(j)) / 2), (S[0], v1(j)), (S[0], v0(j))])
        a = (N - 1) * M
        if c["endBlend"]:
            continue
        faces.append([ie, a + j, a + k]); uvs.append([(1, (v0(j) + v1(j)) / 2), (1, v0(j)), (1, v1(j))])
    part = np.zeros(len(P))
    # Eyes: domes that sit exactly on the skin, textured with the plate's own eye.
    rings, seg = c.get("eyeRings", 3), c.get("eyeSegments", 20)
    rr = er * c["eyeRim"]
    pts = [(0, 0)] + [(np.sin(np.pi / 2 * (k + 1) / rings * 1.0), 2 * np.pi * s / seg) for k in range(rings) for s in range(seg)]
    rho, ph = np.array(pts).T
    px, py = ex + rr * rho * np.cos(ph), ey + rr * rho * np.sin(ph)
    Se, Te = F.locate(px, py)
    ex3, ey3, ez3, _, _ = F.surf(Se, Te)
    ne = F.normal(Se[:1], Te[:1])[0]
    tilt = np.array(c.get("eyeTilt", [0, 0, 0]), float)
    ne = ne + tilt; ne /= np.linalg.norm(ne)
    b = c["eyeBulge"]
    R_ = (1 + b * b) / (2 * b)  # sphere through the rim with cap height b
    dome = (np.sqrt(np.maximum(R_ ** 2 - rho ** 2, 0)) - (R_ - b)) * rr + c['eyeLift'] * rr
    # Blend the skin curvature out towards a flat base so that the dome reads as part of a ball.
    base = np.stack([ex3, ey3, ez3], -1)
    rim = rho > .999
    A = np.stack([px, py, np.ones_like(px)], -1)
    flat = A @ np.linalg.lstsq(A[rim], base[rim], rcond=None)[0]
    kf = (1 - rho ** 2)[:, None] * .6
    E = base * (1 - kf) + flat * kf + ne * dome[:, None]
    F.eye3 = None
    for sg in (1, -1):
        o = len(P)
        P = np.vstack([P, np.stack([E[:, 0], E[:, 1], E[:, 2] * sg], -1)])
        part = np.concatenate([part, np.ones(len(E))])
        vv = (1 - Te) / 2 if sg > 0 else (1 + Te) / 2
        uv = list(zip(Se, vv))
        idx = lambda k, s: 1 + k * seg + s % seg
        fs = [[0, idx(0, s), idx(0, s + 1)] for s in range(seg)]
        for k in range(rings - 1):
            for s in range(seg):
                a, b_, c2, d2 = idx(k, s), idx(k + 1, s), idx(k + 1, s + 1), idx(k, s + 1)
                fs += [[a, b_, c2], [a, c2, d2]]
        for f in fs:
            f = f if sg > 0 else f[::-1]
            faces.append([o + i for i in f]); uvs.append([uv[i] for i in f])
    X = to3(F, P[:, 0], P[:, 1], P[:, 2])
    faces, uvs = np.array(faces), np.array(uvs, float)
    # Outward orientation, separately for skin and each eye.
    ns = len(faces) - 2 * (seg + (rings - 1) * seg * 2)
    ne_ = (len(faces) - ns) // 2
    for a, b_ in ((0, ns), (ns, ns + ne_), (ns + ne_, len(faces))):
        f = faces[a:b_]
        cen = X[np.unique(f)].mean(0)
        vol = np.einsum("ij,ij->i", X[f[:, 0]] - cen, np.cross(X[f[:, 1]] - cen, X[f[:, 2]] - cen)).sum()
        if a:  # open caps: compare with the outward side
            nn = np.cross(X[f[:, 1]] - X[f[:, 0]], X[f[:, 2]] - X[f[:, 0]]).sum(0)
            vol = nn[1] * (1 if a == ns else -1)
        if vol < 0:
            faces[a:b_] = f[:, ::-1]
            uvs[a:b_] = uvs[a:b_, ::-1]
    col = np.stack([along(F, P[:, 0]), np.zeros(len(P)), part / 10, np.ones(len(P))], -1)
    F.stats = dict(bodyHeight=float(F.H / F.L), bodyWidth=float(2 * np.abs(P[:N * M, 2]).max() / F.L),
                   eye=[round(float(v), 4) for v in (.5 - (ex - F.xs) / F.L, (F.yc - ey) / F.L, er / F.L)])
    return dict(v=X, f=faces, uv=uvs, c=col)


# ---------------------------------------------------------------------------- fins
def split_fins(F):
    """Foreground minus body -> dict part -> mask."""
    c = F.cfg
    h, w = F.fg.shape
    body = F.body
    rest = F.fg & ~ndi.binary_dilation(body, iterations=1)
    cut = Image.new("L", (w, h))
    for q in c["cuts"]:
        ImageDraw.Draw(cut).line([tuple(p) for p in np.reshape(q, (-1, 2))], fill=255, width=3)
    rest &= ~(np.array(cut) > 0)
    for q in c["ignore"]:
        if len(np.shape(q)) == 2:
            rest &= ~poly_mask(F.fg.shape, q)
    core = ndi.binary_opening(rest, iterations=2)
    lab, n = ndi.label(core, np.ones((3, 3)))
    size = np.bincount(lab.ravel(), minlength=n + 1)
    big = [i for i in range(1, n + 1) if size[i] > 90 * (F.L / 1450) ** 2]
    keep = np.where(np.isin(lab, big), lab, 0)
    d, idx = ndi.distance_transform_edt(keep == 0, return_indices=True)
    lab = np.where((d < 9) & rest, keep[idx[0], idx[1]], 0)
    # Re-attach the cut lines to the nearest side.
    seeds = {k: v["seed"] for k, v in c["fins"].items() if "seed" in v}
    ign = [q for q in c["ignore"] if len(np.shape(q)) == 1]
    at = lambda p: lab[int(p[1]), int(p[0])] or keep[idx[0][int(p[1]), int(p[0])], idx[1][int(p[1]), int(p[0])]]
    skip = {at(p) for p in ign}
    owner = {}
    for k, s in seeds.items():
        for p in (s if len(np.shape(s)) == 2 else [s]):
            owner[at(p)] = k
    info = []
    rng = lambda i: np.nonzero(lab == i)
    for i in big:
        if i in owner or i in skip:
            continue
        yy, xx = rng(i)
        if not len(yy):
            continue
        q = np.sqrt(np.clip((xx.clip(F.x0, F.xe) - F.x0) / (F.xe - F.x0), 0, 1))
        mid = (np.interp(q, F.Q, F.yt) + np.interp(q, F.Q, F.yb)) / 2
        info.append(dict(i=i, area=len(yy), x=xx.mean(), up=(yy < mid).mean() > .5, xmax=xx.max(), xmin=xx.min(),
                         tail=((xx > F.xe) & (xx < F.xe + 8) & (yy > F.yt[-1] - 6) & (yy < F.yb[-1] + 6)).sum() > .25 * (F.yb[-1] - F.yt[-1])))  # level with the peduncle end
    have = set(owner.values())
    auto = c.get("autoFins", True)
    if auto:
        for f in info:
            if f["tail"] and "caudal" not in have:
                owner[f["i"]] = "caudal"
        up = sorted([f for f in info if f["up"] and f["i"] not in owner], key=lambda f: -f["area"])
        for k, f in enumerate(up):
            owner[f["i"]] = "dorsal" if (k == 0 and "dorsal" not in have) else ("adipose" if f["area"] < .2 * (up[0]["area"]) and f["x"] > up[0]["x"] else "dorsal")
        dn = sorted([f for f in info if not f["up"] and f["i"] not in owner], key=lambda f: -f["x"])
        order = [k for k in ("anal", "pelvic", "pectoral") if k not in have]
        lim = .04 * sum(f["area"] for f in dn) if dn else 0
        for f in dn:
            if f["area"] < lim or not order:
                continue
            owner[f["i"]] = order.pop(0)
    masks = {}
    for i, k in owner.items():
        if i:
            masks[k] = masks.get(k, np.zeros_like(rest)) | (lab == i)
    for k, v in c["fins"].items():
        if v.get("skip"):
            masks.pop(k, None)
        elif "poly" in v:
            p = poly_mask(F.fg.shape, v["poly"])
            masks[k] = p & (F.fg if v.get("overBody") else rest)
            for k2 in masks:
                if k2 != k and v.get("exclusive", True):
                    masks[k2] = masks[k2] & ~p
    F.finmasks = {k: ndi.binary_dilation(m, iterations=2) & (F.fg if c["fins"].get(k, {}).get("overBody") else ~body) & F.fg for k, m in masks.items() if m.any()}
    # Never let two parts own the same pixel.
    seen = np.zeros_like(rest)
    for k in F.finmasks:
        F.finmasks[k] &= ~seen
        seen |= F.finmasks[k]
    return F.finmasks


def fin_layer(F):
    """Un-composite the membranes from the grey background: straight colour + alpha in plate space."""
    C, B = lin(F.plate), lin(np.clip(F.bg, 0, 1))
    if F.patched.any():
        B = np.where(F.patched[..., None], lin(np.clip(F.clean, 0, 1)), B)
    a = np.maximum((C - B) / np.maximum(1 - B, 1e-3), (B - C) / np.maximum(B, 1e-3)).max(-1)
    a = np.clip((a - 2 * F.noise) / (1 - 2 * F.noise), 0, 1)
    F.amin = a
    return C, B, a


def extend_fin(F, m, specs):
    """Continue a fin underneath another one that covers it in the plate: the hidden sector is filled with the visible one,
    turned around the fin root, so rays keep their direction."""
    C, B, a = [v.copy() for v in F.layer]
    M = m.copy()
    for o in specs:
        ys, xs = np.nonzero(poly_mask(m.shape, o["poly"]) & ~m & ~F.body)
        (cx, cy), t = o["centre"], np.radians(o["turn"])
        dx, dy = xs - cx, ys - cy
        sx, sy = cx + np.cos(t) * dx - np.sin(t) * dy, cy + np.sin(t) * dx + np.cos(t) * dy
        ok = sample(m.astype(float), sx, sy) > .5
        ys, xs, sx, sy = ys[ok], xs[ok], sx[ok], sy[ok]
        for dst, src in zip((C, B, a), F.layer):
            dst[ys, xs] = sample(src, sx, sy)
        M[ys, xs] = True
        # Melt the seam into the visible part: its outline is the toothed edge (and the contact shadow) of the covering fin.
        new = np.zeros(m.shape, bool)
        new[ys, xs] = True
        soft = o.get("soft", 0)
        if soft and new.any():
            dist = ndi.distance_transform_edt(~new)
            ys, xs = np.nonzero(m & (dist < soft))
            dx, dy = xs - cx, ys - cy
            sx, sy = cx + np.cos(t) * dx - np.sin(t) * dy, cy + np.sin(t) * dx + np.cos(t) * dy
            w = (1 - smooth(.25, 1, dist[ys, xs] / soft)) * smooth(.5, 1, sample(m.astype(float), sx, sy))
            for dst, src in zip((C, B, a), F.layer):
                w_ = w[:, None] if src.ndim == 3 else w
                dst[ys, xs] = src[ys, xs] * (1 - w_) + sample(src, sx, sy) * w_
    return M, (C, B, a)


def extract_fin(F, k, m, layer=None):
    c = F.cfg
    o = merge(dict(gamma=.72, floor=.16, gain=1.0, depth=26 if k == "caudal" else 15), merge(c.get("membrane", {}), c["fins"].get(k, {})))
    ys, xs = np.nonzero(m)
    pad = int(o["depth"]) + 24
    ox, oy = max(xs.min() - pad, 0), max(ys.min() - pad, 0)
    box = np.s_[oy:ys.max() + pad, ox:xs.max() + pad]
    whole = m.shape
    m, body, skin = m[box], F.body[box], F.skin[box]
    C, B, amin = [a[box] for a in layer or F.layer]
    xe = F.xe - ox
    # Root: fin pixels that touch the body, or an explicit root line.
    root = np.zeros_like(m)
    if o.get("root"):
        im = Image.new("L", (m.shape[1], m.shape[0]))
        ImageDraw.Draw(im).line([(p[0] - ox, p[1] - oy) for p in o["root"]], fill=255, width=3)
        root = np.array(im) > 0
    else:
        root = m & ndi.binary_dilation(body, iterations=4)
        if k == "caudal":
            root &= np.arange(m.shape[1])[None] < xe + 6
            root |= (np.abs(np.arange(m.shape[1])[None] - xe) < 1.5) & body
    if not root.any():
        d = ndi.distance_transform_edt(~body)
        root = m & (d <= d[m].min() + 3)
    droot, idx = ndi.distance_transform_edt(~root, return_indices=True)
    if o.get("root"):
        ext = (droot < o["depth"]) & ~m & body if not o.get("overBody") else (droot < 10) & ~m
    else:
        ext = (droot <= o["depth"]) & body
        if k == "caudal":
            ext &= np.arange(m.shape[1])[None] > xe - o["depth"]
    full = m | ext
    soft = blur(ndi.binary_erosion(m | ext | body, iterations=1).astype(float), 1.0)
    al = np.clip(amin ** o["gamma"] * o["gain"], 0, 1)
    al = np.maximum(al, o["floor"] * soft)
    if o.get("rootSolid"):  # [a, b] px: skin-covered base, opaque up to a and clear from b on (silvery tails that match the grey plate)
        al = np.maximum(al, soft * (1 - smooth(*o["rootSolid"], droot)))
    f0 = np.clip((C - B) / np.maximum(al, .02)[..., None] + B, 0, 1)
    wt = (amin * m)[..., None] + 1e-5 * m[..., None]
    fs = blur(f0 * wt, 5) / np.maximum(blur(wt, 5), 1e-7)
    t = smooth(.03, .14, amin)[..., None]
    col = f0 * t + fs * (1 - t)
    if k == "caudal":
        near = np.exp(-np.maximum(droot - 3, 0) / 12)
        al = np.maximum(al, near * smooth(.25, .55, amin))
        al = np.where(ext, o.get("extAlpha", 1), al)
        col = np.where(ext[..., None], lin(np.clip(skin, 0, 1)), col)
    else:
        good = m & (ndi.distance_transform_edt(~body) > 3) if not o.get("overBody") else m
        ii = ndi.distance_transform_edt(~good, return_distances=False, return_indices=True)
        fill = ~good & (full | body)
        al = np.where(fill, np.maximum(blur(al[ii[0], ii[1]], 1), o["floor"]), al)
        col = np.where(fill[..., None], col[ii[0], ii[1]], col)
    al = al * np.where(full, 1, 0)
    if o.get("tint"):
        t_ = lin(np.array([int(o["tint"][i:i + 2], 16) / 255 for i in (1, 3, 5)]))
        col = col * (1 - o.get("tintMix", .5)) + t_ * o.get("tintMix", .5)
    # Bleed colour outward so filtering never picks up black or grey.
    ii = ndi.distance_transform_edt(~full, return_distances=False, return_indices=True)
    bleed = col[ii[0], ii[1]]
    col = np.where(full[..., None], col, blur(bleed, 1.5))
    # Flexibility: distance from the root over the local ray length.
    ry, rx = idx[0], idx[1]
    span = np.ptp(np.nonzero(root)[1]) >= np.ptp(np.nonzero(root)[0])
    par = (rx if span else ry).astype(float)
    pr = par[root]
    lo, hi = pr.min(), max(pr.max(), pr.min() + 1)
    a_ = np.clip((par - lo) / (hi - lo), 0, 1)
    b_ = np.minimum((a_ * 24).astype(int), 23)
    mx = ndi.maximum(np.where(m, droot, 0), b_, range(24)) if m.any() else np.ones(24)
    gm = droot[m].max()
    mx = np.maximum(ndi.gaussian_filter1d(ndi.maximum_filter1d(mx, 5), 1.6), .3 * gm)
    Lr = np.interp(a_ * 23, range(24), mx)
    g = np.where(ext, 0, np.clip(np.maximum(droot - 2, 0) / Lr, 0, 1))
    rc = np.array([np.nonzero(root)[1].mean(), np.nonzero(root)[0].mean()])

    def back(a, fill=0):
        r = np.full(whole + a.shape[2:], fill, a.dtype)
        r[box] = a
        return r

    return dict(k=k, mask=back(m), full=back(full), al=back(al), col=back(col, .2), g=back(g), root=rc + [ox, oy], L=gm, o=o)


def make_fan(F, o):
    """Generated clear pectoral: branching rays in a rounded fan, for plates that show no usable paired fin."""
    if o.get("shape") == "paddle":
        return make_paddle(F, o)
    h, w = F.fg.shape
    Lp = min(o.get("length", .13) * F.L, h * .8, w * .8)
    rx, ry = 40.0, h / 2
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    ap = .16 * Lp  # rays meet a little behind the root
    X, Y = xx - rx + ap, yy - ry
    r, ph = np.hypot(X, Y) - ap, np.arctan2(Y, X)
    pm = np.radians(o.get("fan", 54)) / 2
    q = ph / pm
    nr = o.get("rays", 12)
    rng = np.random.default_rng(3)
    a = (q + 1) / 2 * nr
    edge = Lp * (1 - .34 * q ** 2 - .12 * q) * (1 + .012 * np.cos(a * 2 * np.pi))
    t = r / np.maximum(edge, 1)
    m = (np.abs(q) < 1) & (r > -3) & (t < 1)
    wob = .06 * np.sin(t * 5 + np.floor(a) * 1.7)
    d = np.abs((a + wob) % 1 - .5) * (r + ap) * 2 * pm / nr  # px from the nearest ray
    split = smooth(.45, .75, t) * .20
    d2 = np.abs(np.abs((a + wob) % 1 - .5) - split) * (r + ap) * 2 * pm / nr
    wd = 1.9 * (1 - .55 * t) * Lp / 190
    ray = np.exp(-(np.minimum(d2, np.where(t < .45, d, 9e9)) / np.maximum(wd, .5)) ** 2)
    ray *= .85 + .15 * np.sin(r / (Lp * .012))  # segments
    c = lambda k, dflt: lin(np.array([int(o.get(k, dflt)[i:i + 2], 16) / 255 for i in (1, 3, 5)]))
    ink, mem = c("rayColor", "#cfc8b8"), c("color", "#c9cfcc")
    soft = blur(m.astype(float), 1.0)
    al = soft * np.clip(o.get("floor", .08) + o.get("rayAlpha", .42) * ray * (1 - .45 * t), 0, 1)
    al = np.maximum(al, soft * .5 * np.exp(-np.maximum(r, 0) / (.05 * Lp)))
    col = mem + (ink - mem) * ray[..., None]
    if o.get("baseColor"):  # fleshy base in the colour of the flank instead of a dark knot where the rays meet
        base = np.exp(-(np.maximum(r, 0) / (o.get("baseLength", .13) * Lp)) ** 1.6)
        al = soft * np.clip(np.maximum(al * (1 - base), .85 * base), 0, 1)
        col = col * (1 - base[..., None]) + c("baseColor", "#c9cfcc") * base[..., None]
    g = np.clip(t, 0, 1) * m
    return dict(k="pectoral", mask=m, full=m, al=al, col=col, g=g, root=np.array([rx, ry]), L=Lp, o=o)


def make_paddle(F, o):
    """Generated pectoral with the outline of a cichlid or goldfish fin: long upper rays, rounded lower corner, rays that bend down.
    fan: opening angle, tip: where the longest ray sits (-1 upper edge, 1 lower edge), taper: how much shorter the lower rays are, bend, stem: width of the base."""
    h, w = F.fg.shape
    Lp = min(o.get("length", .16) * F.L, h * .8, w * .8)
    rx, ry = 40.0, h * .42
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    X, Y = xx - rx, yy - ry
    xn = np.clip(X / Lp, -.05, 1.2)
    half = o.get("stem", .15) * Lp / 2 + Lp * xn * np.tan(np.radians(o.get("fan", 54)) / 2) * (1 - .22 * xn)
    s = (Y - o.get("bend", .10) * Lp * xn ** 2) / np.maximum(half, 1)
    s0, tp = o.get("tip", -.45), o.get("taper", .5)
    nr = o.get("rays", 14)
    a = (s + 1) / 2 * nr
    E = np.where(s > s0, 1 - tp * (np.abs(s - s0) / (1 - s0)) ** 2.0, 1 - .20 * (np.abs(s0 - s) / (1 + s0)) ** 2)
    E = E * np.sqrt(1 - .8 * np.clip((np.abs(s) - .74) / .26, 0, 1) ** 2) * (1 + .010 * np.cos(a * 2 * np.pi))
    t = X / np.maximum(Lp * E, 1)
    m = (np.abs(s) < 1) & (X > -3) & (t < 1)
    gap = 2 * half / nr
    fr = np.abs(a % 1 - .5)
    t1 = np.clip(t, 0, 1)
    split = smooth(.42, .80, t1) * .21
    split2 = smooth(.70, 1.0, t1) * .07
    d = np.minimum(np.abs(np.abs(fr - split) - split2), np.where(t1 < .45, fr, 9e9)) * gap
    wd = np.maximum(o.get("rayWidth", 1.7) * (1 - .62 * t1) * Lp / 220, .55)
    ray = np.exp(-(d / wd) ** 2) * (.86 + .14 * np.sin(X / (Lp * .011) + np.floor(a) * 1.3) * smooth(.2, .4, t1))
    lead = np.exp(-((s + .965) * half / (1.5 * wd + .6)) ** 2) * (1 - .5 * t1)  # stiff first ray
    rng = np.random.default_rng(3)
    v = blur(rng.standard_normal((64, 256)), (1.2, 9))
    v = ndi.map_coordinates(v / v.std(), [np.clip(a, 0, nr) / nr * 60, t1 * 250], order=1, mode="nearest")
    c = lambda k, dflt: lin(np.array([int(o.get(k, dflt)[i:i + 2], 16) / 255 for i in (1, 3, 5)]))
    ink, mem, flesh = c("rayColor", "#cfc8b8"), c("color", "#c9cfcc"), c("baseColor", o.get("rayColor", "#cfc8b8"))
    soft = blur(m.astype(float), 1.0)
    root = np.exp(-(np.maximum(X, 0) / (.075 * Lp)) ** 1.6)
    al = o.get("floor", .08) * (1 + .22 * v) * (1 - .25 * t1) + o.get("rayAlpha", .42) * np.maximum(ray * (1 - .40 * t1), lead)
    al = soft * np.clip(np.maximum(al, .82 * root), 0, 1)
    rf = o.get("rootFade", 0) * Lp  # the fleshy base melts into the flank instead of ending in a straight cut
    al = al * smooth(0, 1, (X + 3) / (rf + 3) - .45 * s ** 2 * np.clip(1 - X / (2 * rf + 1), 0, 1)) if rf > 0 else al
    k = np.clip(ray + lead, 0, 1)[..., None]
    col = mem + (ink - mem) * k
    col = col * (1 - root[..., None]) + flesh * root[..., None]
    return dict(k="pectoral", mask=m, full=m, al=al, col=np.clip(col * (1 + .06 * v)[..., None], 0, 1), g=t1 * m, root=np.array([rx, ry]), L=Lp, o=o)


def pack(rects, W, H, pad=5):
    """Shelf packing, tallest first. Returns positions or None."""
    order = sorted(range(len(rects)), key=lambda i: -rects[i][1])
    pos, x, y, sh = [None] * len(rects), 0, 0, 0
    for i in order:
        w, h = rects[i][0] + pad, rects[i][1] + pad
        if x + w > W:
            x, y, sh = 0, y + sh, 0
        if w > W or y + h > H:
            return None
        pos[i] = (x, y)
        x, sh = x + w, max(sh, h)
    return pos


def fin_mesh(F, f, tris):
    """Triangulate one fin in plate pixels with interior points, so that it can bend."""
    m = ndi.binary_dilation(f["full"], iterations=int(F.cfg.get("finGrow", 2)))
    area = m.sum()
    s = np.sqrt(area / max(tris, 12) * 2 / .866)
    pm = np.pad(m, 1)
    pts, edge = [], []
    for cn in measure.find_contours(blur(pm.astype(float), .8), .5):
        cn = cn[:, ::-1] - 1
        if len(cn) < 25:
            continue
        ap = measure.approximate_polygon(cn, 1.3 if s > 25 else .9)
        for a, b in zip(ap[:-1], ap[1:]):
            n = max(1, int(round(np.hypot(*(b - a)) / (s * .95))))
            edge += [a + (b - a) * i / n for i in range(n)]
    edge = np.array(edge)
    # Thin out boundary points that are closer than a third of the spacing.
    keep = [0]
    for i in range(1, len(edge)):
        if np.hypot(*(edge[i] - edge[keep[-1]])) > .36 * s:
            keep.append(i)
    edge = edge[keep]
    d = ndi.distance_transform_edt(m)
    ys, xs = np.nonzero(m)
    gy = np.arange(ys.min(), ys.max() + 1, s * .866)
    pts = [(x + (s / 2 if j % 2 else 0), y) for j, y in enumerate(gy) for x in np.arange(xs.min(), xs.max() + 1, s)]
    pts = np.array([p for p in pts if 0 <= p[0] < m.shape[1] - 1 and 0 <= p[1] < m.shape[0] - 1 and d[int(p[1]), int(p[0])] > .5 * s])
    P = np.vstack([edge, pts]) if len(pts) else edge
    D = Delaunay(P)
    T = D.simplices
    cen = P[T].mean(1)
    big = ndi.binary_dilation(m, iterations=1)
    ok = big[np.clip(cen[:, 1].round().astype(int), 0, m.shape[0] - 1), np.clip(cen[:, 0].round().astype(int), 0, m.shape[1] - 1)]
    # Also require the edge midpoints to be near the fin, so concave tails are not bridged.
    dd = ndi.distance_transform_edt(~m)
    for i, j in ((0, 1), (1, 2), (2, 0)):
        mid = (P[T[:, i]] + P[T[:, j]]) / 2
        ok &= dd[np.clip(mid[:, 1].round().astype(int), 0, m.shape[0] - 1), np.clip(mid[:, 0].round().astype(int), 0, m.shape[1] - 1)] < max(3, .2 * s)
    e1, e2 = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
    solid = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) > 2
    yy, xx = np.nonzero(f["mask"])
    hit = np.bincount(D.find_simplex(np.stack([xx, yy], -1)[::2]) + 1, minlength=len(T) + 1)[1:]
    ok = (ok | (hit > 5)) & solid  # thin spines and filaments: any triangle with fin in it stays, the texture trims the outline
    T = T[ok]
    cov = np.isin(D.find_simplex(np.stack([xx, yy], -1)[::5]), np.nonzero(ok)[0]).mean()
    used, inv = np.unique(T, return_inverse=True)
    return P[used], inv.reshape(-1, 3), float(cov)


def rot(axis, ang):
    a = np.array(axis, float) / np.linalg.norm(axis)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K


def tentacle_paths(F, tc):
    """Snout bristles (Ancistrus): roots [x, y, z, length] in plate px, snapped to the skin. Returns (path, radius at the root, radius near the tip)."""
    S, T = [a.ravel() for a in np.meshgrid(np.linspace(0, 1, 220), np.linspace(0, .72, 110), indexing="ij")]
    skin = np.stack(F.surf(S, T)[:3], -1)
    rng = np.random.default_rng(tc.get("seed", 3))
    unit = lambda v: v / (np.linalg.norm(v) + 1e-9)
    n, lift, fwd = tc.get("segments", 4), tc.get("lift", .35), tc.get("forward", .5)
    r0, r1 = tc.get("radius", [6.5, 3.0])
    lmax = max(q[3] for q in tc["roots"])
    forked = set(np.argsort([-q[3] for q in tc["roots"]])[:tc.get("forks", 0)].tolist())
    t = np.append(np.linspace(0, .9, n), 1)  # the last short segment closes a blunt, fleshy tip
    out = []

    def bent(root, d, e, ln, turn, sink):
        """Arc that leaves along d and turns towards e by `turn` radians."""
        a = turn * np.linspace(0, 1, 40)
        step = np.cos(a)[:, None] * d + np.sin(a)[:, None] * e
        pts = root + ln * np.concatenate([np.zeros((1, 3)), np.cumsum(step[1:] + step[:-1], 0) / 78])
        cen = np.stack([np.interp(t, np.linspace(0, 1, 40), pts[:, i]) for i in range(3)], -1)
        cen[0] -= d * sink
        return cen

    for k, (x, y, z, ln) in enumerate(tc["roots"]):
        i = np.argmin(((skin - [x, y, z]) ** 2).sum(1))
        nrm = F.normal(S[i:i + 1], T[i:i + 1])[0]
        for sg in (1, -1):
            j = rng.normal(0, 1, 6)
            d = unit(nrm * [1, 1, sg] + [-fwd, -lift, sg * tc.get("side", .15)] + j[:3] * .10)
            e = np.array([-.75 + .5 * j[3], -.25 + .5 * j[4], .5 * sg + .5 * j[5]])
            e = unit(e - d * (e @ d))
            L_, r, turn = ln * (1 + .08 * j[0]), r0 * (.62 + .38 * ln / lmax), tc.get("curl", 1.0) * (1 + .25 * j[1])
            root = skin[i] * [1, 1, sg]
            cen = bent(root, d, e, L_, turn, 1.6 * r)
            out.append((cen, r, r1))
            if k in forked:
                side = unit(d * .8 - e * .6)
                b_ = root + (cen[2] - root) * .85
                f = bent(b_, side, unit(d - side * (d @ side)), L_ * .42, turn * .7, r * .6)
                out.append((f[[0, 2, n - 1, n]], r * .68, r1 * .85))
    return out


def tentacle_tube(cen, r0, r1, turn):
    """Three-sided tapered tube along cen with a closed tip. Returns points, triangles, position along the tube."""
    n = len(cen) - 1
    tan = np.gradient(cen, axis=0); tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    u = np.cross(tan, [.3, 0, 1.0]); u /= np.linalg.norm(u, axis=1, keepdims=True) + 1e-9
    v = np.cross(tan, u)
    an = np.arange(3) / 3 * 2 * np.pi + turn
    rad = np.append(r0 + (r1 - r0) * np.linspace(0, 1, n), .25)
    q3 = (cen[:, None] + rad[:, None, None] * (np.cos(an)[None, :, None] * u[:, None] + np.sin(an)[None, :, None] * v[:, None])).reshape(-1, 3)
    t = [[a * 3 + e for e in f] for a in range(n) for b in range(3) for f in ((b, (b + 1) % 3, 3 + (b + 1) % 3), (b, 3 + (b + 1) % 3, 3 + b))]
    return q3, np.array(t), np.repeat(np.linspace(0, 1, n + 1), 3)


def fins(F):
    c = F.cfg
    F.layer = fin_layer(F)
    masks = split_fins(F)
    parts = {}
    for k, m in sorted(masks.items(), key=lambda q: "extend" not in c["fins"].get(q[0], {})):  # covered fins first: drawn behind
        if m.sum() > 30:
            ext = c["fins"].get(k, {}).get("extend")
            parts[k] = extract_fin(F, k, *extend_fin(F, m, ext)) if ext else extract_fin(F, k, m)
            parts[k]["shown"] = m
    F.parts = parts
    if "pectoral" not in parts and not c["pectoral"].get("none"):
        srcp = c["pectoral"].get("from", "pelvic" if "pelvic" in parts else "fan")
        if srcp == "fan":
            parts["pectoral"] = make_fan(F, c["pectoral"])
        if srcp in parts:
            parts["pectoral"] = dict(parts[srcp], k="pectoral", alias=srcp)
    # Atlas
    owners = [k for k, f in parts.items() if "alias" not in f]
    boxes = {}
    for k in owners:
        yy, xx = np.nonzero(parts[k]["full"])
        boxes[k] = (max(xx.min() - 5, 0), max(yy.min() - 5, 0), min(xx.max() + 6, F.fg.shape[1]), min(yy.max() + 6, F.fg.shape[0]))
    bars, tent = c["barbels"], c.get("tentacles")
    tpaths = tentacle_paths(F, tent) if tent else []
    W, best = 1024, None
    for H in (512, 1024):
        for s in np.arange(1.0, .25, -.02):
            rects = [((boxes[k][2] - boxes[k][0]) * s, (boxes[k][3] - boxes[k][1]) * s) for k in owners] + [(16 + 2 * br.get("feather", 0), 130) for br in bars] + [(16, 130)] * bool(tent)
            pos = pack(rects, W, H)
            if pos:
                break
        best = (H, s, pos)
        if s >= .85:
            break
    H, s, pos = best
    rgba = np.zeros((H, W, 4))
    rgba[..., :3] = .5
    for i, k in enumerate(owners):
        f, (x0, y0, x1, y1), (X, Y) = parts[k], boxes[k], pos[i]
        X, Y = int(np.ceil(X)), int(np.ceil(Y))
        w, h = int((x1 - x0) * s), int((y1 - y0) * s)
        f["map"] = (x0, y0, X, Y, s)
        yy, xx = np.mgrid[0:h, 0:w]
        sx, sy = x0 + (xx + .5) / s - .5, y0 + (yy + .5) / s - .5
        sg = max(0, (1 / s - 1) * .5)
        colb, alb = (blur(f["col"][y0:y1, x0:x1], sg), blur(f["al"][y0:y1, x0:x1], sg)) if sg > .05 else (f["col"][y0:y1, x0:x1], f["al"][y0:y1, x0:x1])
        rgba[Y:Y + h, X:X + w, :3] = srgb(np.clip(sample(colb, sx - x0, sy - y0, 1), 0, 1))
        rgba[Y:Y + h, X:X + w, 3] = np.clip(sample(alb, sx - x0, sy - y0, 1), 0, 1)
    # Fill unused atlas space with neighbouring colour (alpha stays 0) for clean mip levels.
    used = np.zeros((H, W), bool)
    for i, k in enumerate(owners):
        x0, y0, X, Y, _ = parts[k]["map"]
        used[Y:Y + int((boxes[k][3] - y0) * s), X:X + int((boxes[k][2] - x0) * s)] = True
    P, T, UV, COL = [], [], [], []
    nv = 0
    vis = {k: f["full"].sum() for k, f in parts.items()}
    # Barbel tubes come out of the 1,500 triangles of the contract; fin meshes land about 12% above their target.
    tubes = sum(2 * br.get("segments", 9) * (br.get("sides", 4) + 2 * bool(br.get("feather"))) * (2 if br.get("pair", True) else 1) for br in bars) + sum(6 * (len(p) - 1) for p, _, _ in tpaths)
    budget = min(c.get("finTris", 1100), max((1500 - tubes) / 1.14, 560))
    pair = {"pelvic": 2, "pectoral": 2}
    dbl = {k: 2 if c["fins"].get(k, {}).get("double") else pair.get(k, 1) for k in parts}
    tot = sum(vis[k] ** .7 * dbl[k] for k in parts)
    F.cover = {}
    for k, f in parts.items():
        p, t, cov = fin_mesh(F, f, budget * vis[k] ** .7 / tot)
        F.cover[k] = round(cov, 4)
        q = lambda im: sample(im, p[:, 0], p[:, 1])
        g = np.clip(q(f["g"]), 0, 1)
        x0, y0, X, Y, sc = f["map"] if "map" in f else parts[f["alias"]]["map"]
        uv = np.stack([(X + (p[:, 0] - x0 + .5) * sc) / W, (Y + (p[:, 1] - y0 + .5) * sc) / H], -1)
        o = merge(c.get(k, {}) if isinstance(c.get(k), dict) else {}, c["fins"].get(k, {}))
        copies = []
        if k in ("dorsal", "anal", "caudal", "adipose"):
            amp = o.get("ripple", .010 if k != "adipose" else 0) * F.L
            fr = o.get("freq", 1.4)
            ph = dict(dorsal=.6, anal=2.4, caudal=.2, adipose=0)[k]
            if k == "caudal":
                yn = (p[:, 1] - f["root"][1]) / max(np.ptp(p[:, 1]), 1)
                lat = amp * g ** 1.5 * (np.sin(2 * np.pi * yn * fr + ph) * .8 + .5 * np.cos(2 * np.pi * (p[:, 0] - F.xe) / F.L * 3 + ph) * g)
            else:
                xn = (p[:, 0] - p[:, 0].min()) / max(np.ptp(p[:, 0]), 1)
                lat = amp * g ** 1.4 * np.sin(2 * np.pi * xn * fr + ph)
            if o.get("double"):  # split tails (fancy goldfish): two copies opened by an angle in degrees
                # The plate shows the opened fin in projection, so x and y stay and only the depth is added: length 1 is kept.
                an = np.radians(o["double"]) / 2
                for sg in (1, -1):
                    d = np.maximum(p[:, 0] - F.xe, 0) if k == "caudal" else np.maximum(p[:, 1] - f["root"][1], 0)
                    copies.append((PART[k], np.stack([p[:, 0], p[:, 1], lat + sg * d * np.tan(an)], -1)))
            else:
                copies.append((PART[k], np.stack([p[:, 0], p[:, 1], lat], -1)))
        elif k == "pelvic":
            rx, ry = f["root"]
            sp = np.radians(o["splay"])
            xi = np.clip(rx, F.x0, F.xe)
            S0 = np.interp(np.sqrt((xi - F.x0) / (F.xe - F.x0)), F.Q, F.S)
            r = F.ring([S0])
            wz = r["w"][0] * o["offset"]
            half = np.argmax(r["y"][0])
            low = r["t"][0] > .5
            yz = np.interp(wz, r["z"][0][low][::-1], r["y"][0][low][::-1])
            down = p[:, 1] - ry
            cup = o.get("cup", .10) * f["L"] * np.clip(down / f["L"], 0, 1) ** 2 * 1.0
            bow = .06 * f["L"] * g * np.cos(np.pi * (p[:, 0] - rx) / f["L"])
            yy = yz + down * np.cos(sp) - 1.5
            zz = wz + down * np.sin(sp) + cup * .8 - bow
            sweep = o.get("sweep", 0) * down
            copies = [(6, np.stack([p[:, 0] + sweep, yy, zz], -1)), (7, np.stack([p[:, 0] + sweep, yy, -zz], -1))]
        elif k == "pectoral":
            ppx, ppy = o.get("at") or default_pectoral(F)
            S0, T0 = F.locate([ppx], [ppy])
            X0 = np.array([v[0] for v in F.surf(S0, T0)[:3]])
            nn = F.normal(S0, T0)[0]
            sm = f["g"] > .55
            yy_, xx_ = np.nonzero(sm & f["mask"])
            ax = np.array([xx_.mean(), yy_.mean()]) - f["root"]
            if o.get("axis"):
                ax = np.array(o["axis"], float)
            ax /= np.linalg.norm(ax)
            pr = np.array([ax[1], -ax[0]])  # perpendicular in the plate, pointing forward/up
            rel = (p - f["root"]) * o["scale"]
            a, b = rel @ ax, rel @ pr
            Lp = f["L"] * o["scale"]
            near = a < .12 * Lp
            half = np.abs(b[near]).max() if near.any() else 1
            sq = min(1, o.get("base", .11) * Lp / max(half, 1))  # the base of a pectoral is a narrow stalk
            b = b * (sq + (1 - sq) * smooth(0, .5, a / Lp))
            a = np.where(a < 0, a * .35, a)
            yaw, dr, ro = [np.radians(o[n_]) for n_ in ("yaw", "droop", "roll")]
            A = np.array([np.cos(yaw) * np.cos(dr), np.sin(dr), np.sin(yaw) * np.cos(dr)])  # x to the tail, y down, z outward
            up = np.array([0, -1., 0])
            Bv = up - A * (up @ A)
            Bv = rot(A, -ro) @ (Bv / np.linalg.norm(Bv))
            Nn = np.cross(A, Bv)
            Nn = Nn if Nn[2] > 0 else -Nn
            cup = -o.get("cup", .16) * Lp * (np.clip(a / Lp, 0, 1.2) ** 2 * .7 + (b / Lp) ** 2 * .9)
            base = X0 - nn * o.get("sink", 2.0)
            q3 = base + a[:, None] * A + b[:, None] * Bv + cup[:, None] * Nn
            copies = [(8, q3), (9, q3 * [1, 1, -1])]
        for part, q3 in copies:
            P.append(to3(F, q3[:, 0], q3[:, 1], q3[:, 2]))
            T.append(t + nv)
            nv += len(p)
            UV.append(uv)
            COL.append(np.stack([along(F, q3[:, 0]), g, np.full(len(p), part / 10), np.ones(len(p))], -1))
    # Barbels and feelers: tapered tubes following an annotated path.
    for i, br in enumerate(bars):
        X, Y = [int(np.ceil(v)) for v in pos[len(owners) + i]]
        path = np.array(br["path"], float)
        sd = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(path, axis=0).T))])
        n, m = br.get("segments", 9), br.get("sides", 4)
        tt = np.linspace(0, 1, n + 1) ** br.get("dense", 1)  # > 1: shorter segments near the root
        cx, cy = [PchipInterpolator(sd / sd[-1], path[:, a])(tt) for a in (0, 1)]
        ts = np.linspace(0, 1, 128)
        sx, sy = [PchipInterpolator(sd / sd[-1], path[:, a])(ts) for a in (0, 1)]
        if br.get("color"):
            cs = [br["color"]] if isinstance(br["color"], str) else br["color"]  # one colour, or a list from root to tip
            cs = np.array([[int(q[j:j + 2], 16) / 255 for j in (1, 3, 5)] for q in cs])
            cc = np.stack([np.interp(ts, np.linspace(0, 1, len(cs)), cs[:, j]) for j in range(3)], -1)
        else:
            cc = sample(F.plate, sx, sy)
            if br.get("snapColour", True):  # strongest non-background colour within a few pixels of the path
                nb = [sample(F.plate, sx + dx, sy + dy) for dx in range(-4, 5, 2) for dy in range(-4, 5, 2)]
                ds = np.array([np.abs(q - F.bg.mean((0, 1))).max(-1) for q in nb])
                cc = np.array(nb)[ds.argmax(0), np.arange(128)]
            cc = ndi.gaussian_filter1d(cc, 2, axis=0)
        rgba[Y:Y + 128, X:X + 12, :3] = cc[:, None]
        rgba[Y:Y + 128, X:X + 12, 3] = br.get("alpha", 1)
        used[Y:Y + 128, X:X + 12] = True
        fw = br.get("feather", 0)  # half width in px of a band around the path whose fine branches come from the plate
        if fw:
            tx, ty = np.gradient(sx), np.gradient(sy)
            nl = np.hypot(tx, ty)
            off = np.arange(2 * fw) + .5 - fw
            gx_, gy_ = sx[:, None] - (ty / nl)[:, None] * off, sy[:, None] + (tx / nl)[:, None] * off
            C_, B_, a_ = F.layer
            a_ = np.clip(blur(a_, .6) * ~F.body, 0, 1) ** .6
            fa = smooth(.16, .62, sample(a_, gx_, gy_)) * (1 - smooth(.85, 1, np.abs(off)[None] / (fw * smooth(.02, .5, np.linspace(0, 1, 128)) + .5)[:, None])) * smooth(.10, .24, np.linspace(0, 1, 128))[:, None]
            fc = sample(np.clip((C_ - B_) / np.maximum(a_, .15)[..., None] + B_, 0, 1), gx_, gy_)
            rgba[Y:Y + 128, X + 14:X + 14 + 2 * fw, :3] = srgb(np.clip(fc, 0, 1))
            rgba[Y:Y + 128, X + 14:X + 14 + 2 * fw, 3] = np.clip(fa * 1.25, 0, 1)
            used[Y:Y + 128, X + 14:X + 14 + 2 * fw] = True
        r0, r1 = br.get("radius", [3.0, .8])
        rad = r0 + (r1 - r0) * tt ** .8
        S0, T0 = F.locate([path[0, 0]], [path[0, 1]])
        root = np.array([v[0] for v in F.surf(S0, T0)[:3]])
        sides = (1, -1) if br.get("pair", True) else (0,)
        spread, bow = np.radians(br.get("spread", 25)), br.get("bow", .1)
        Lb = sd[-1]
        lat = np.sin(spread) * tt * Lb + bow * Lb * np.sin(np.pi * tt)
        z0 = br["z"] * F.L if "z" in br else max(root[2] - 2, 0)
        for sg in sides:
            zc = (z0 + lat) * sg if sg else np.zeros(n + 1)
            cen = np.stack([cx + root[0] - path[0, 0], cy + root[1] - path[0, 1], zc], -1)
            tan = np.gradient(cen, axis=0)
            tan /= np.linalg.norm(tan, axis=1, keepdims=True)
            if br.get("sink"):  # px the root is pushed into the body, towards the axis of the head
                mx_ = max(root[0], F.x0) + .10 * F.L
                mq_ = np.sqrt(np.clip((mx_ - F.x0) / (F.xe - F.x0), 0, 1))
                in_ = np.array([mx_, (np.interp(mq_, F.Q, F.yt) + np.interp(mq_, F.Q, F.yb)) / 2, cen[0, 2] * .5]) - cen[0]
                cen[0] += in_ / np.linalg.norm(in_) * br["sink"]
            u = np.cross(tan, [0, 0, 1.0]); u /= np.linalg.norm(u, axis=1, keepdims=True) + 1e-9
            v = np.cross(tan, u)
            an = np.arange(m) / m * 2 * np.pi
            ring = cen[:, None] + rad[:, None, None] * (np.cos(an)[None, :, None] * u[:, None] + np.sin(an)[None, :, None] * v[:, None])
            q3 = ring.reshape(-1, 3)
            t = []
            for a in range(n):
                for b in range(m):
                    i0, i1, i2, i3 = a * m + b, a * m + (b + 1) % m, (a + 1) * m + (b + 1) % m, (a + 1) * m + b
                    t += [[i0, i1, i2], [i0, i2, i3]]
            P.append(to3(F, *q3.T)); T.append(np.array(t) + nv); nv += len(q3)
            tv = np.repeat(tt, m)
            UV.append(np.stack([np.full(len(q3), (X + 6) / W), (Y + 1 + tv * 126) / H], -1))
            COL.append(np.stack([along(F, q3[:, 0]), tv, np.full(len(q3), 1.0), np.ones(len(q3))], -1))
            if fw:
                nrm = np.stack([-tan[:, 1], tan[:, 0]], -1)
                nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
                band = np.stack([np.concatenate([cen[:, :2] + nrm * e, cen[:, 2:] + (.25 * abs(e) * (sg or 1))], -1) for e in (-fw + 1.0, 0, fw - 1.0)], 1)
                q3 = band.reshape(-1, 3)
                t = [[3 * a + b + i for i in tri] for a in range(n) for b in range(2) for tri in ((0, 1, 4), (0, 4, 3))]
                P.append(to3(F, *q3.T)); T.append(np.array(t) + nv); nv += len(q3)
                tv = np.repeat(tt, 3)
                UV.append(np.stack([(X + 14 + np.tile([1.0, fw, 2 * fw - 1.0], n + 1)) / W, (Y + 1 + tv * 126) / H], -1))
                COL.append(np.stack([along(F, q3[:, 0]), tv, np.full(len(q3), 1.0), np.ones(len(q3))], -1))
    if tent:
        X, Y = [int(np.ceil(v)) for v in pos[-1]]
        ramp = [np.array([int(q[j:j + 2], 16) / 255 for j in (1, 3, 5)]) for q in tent.get("colors", ["#4f3e2d", "#836848", "#bfa67c"])]
        ts = np.linspace(0, 1, 128)
        cc = np.stack([np.interp(ts, np.linspace(0, 1, len(ramp)), [q[j] for q in ramp]) for j in range(3)], -1)
        mott = blur(np.random.default_rng(5).normal(0, 1, (128, 12)), (2.5, 1.5)); mott /= mott.std()
        rgba[Y:Y + 128, X:X + 12] = np.concatenate([np.clip(cc[:, None] * (1 + .13 * mott[..., None]), 0, 1), np.ones((128, 12, 1))], -1)
        used[Y:Y + 128, X:X + 12] = True
        for i, (cen, r0, r1) in enumerate(tpaths):
            q3, t, tv = tentacle_tube(cen, r0, r1, i)
            P.append(to3(F, *q3.T)); T.append(t + nv); nv += len(q3)
            UV.append(np.stack([(X + 1.5 + np.tile([0, 4.5, 9], len(cen))) / W, (Y + 1 + tv * 126) / H], -1))
            COL.append(np.stack([along(F, q3[:, 0]), tv, np.full(len(q3), 1.0), np.ones(len(q3))], -1))
    ii = ndi.distance_transform_edt(~used, return_distances=False, return_indices=True)
    rgba[..., :3] = np.where(used[..., None], rgba[..., :3], rgba[ii[0], ii[1], :3])
    Image.fromarray((np.clip(rgba, 0, 1) * 255 + .5).astype(np.uint8), "RGBA").save(F.out / "fins.webp", quality=91, method=4, exact=True)
    P, T, UV, COL = map(np.concatenate, (P, T, UV, COL))
    F.finscale = float(s)
    return dict(v=P, f=T, uv=UV[T], c=COL)


def default_pectoral(F):
    """Just behind the gill cover, low on the flank."""
    g = F.cfg.get("gill")
    gx = (max(p[0] for p in g) + 6) if g else F.x0 + .24 * (F.xe - F.x0)
    q = np.sqrt((gx - F.x0) / (F.xe - F.x0))
    yt, yb = np.interp(q, F.Q, F.yt), np.interp(q, F.Q, F.yb)
    return [gx, yt + .74 * (yb - yt)]


# ---------------------------------------------------------------------------- 2D
def cutout(F):
    amin = F.amin
    a = np.zeros(F.fg.shape)
    col = lin(F.plate)
    for f in F.parts.values():
        if "alias" in f or f["mask"].shape != a.shape or (f["k"] == "pectoral" and "pectoral" not in F.finmasks):
            continue
        # Stronger alpha than in 3D keeps some of the plate's own grey, so clear rays stay visible on light pages.
        a2 = np.maximum(f["al"], np.clip(amin ** .48, 0, 1) * (amin > .01))
        c2 = np.clip((F.layer[0] - F.layer[1]) / np.maximum(a2, .05)[..., None] + F.layer[1], 0, 1)
        shown = f.get("shown", f["mask"])
        a = np.maximum(a, np.where(shown, a2, 0))
        col = np.where(shown[..., None], np.where((amin > .04)[..., None], c2, f["col"]), col)
    rest = F.fg & ~F.body & (a == 0) & (amin > .12)  # barbels, slivers
    C, B, _ = F.layer
    al = np.clip(amin ** .5, 0, 1)
    col = np.where(rest[..., None], np.clip((C - B) / np.maximum(al, .05)[..., None] + B, 0, 1), col)
    a = np.where(rest, al, a)
    b = blur(F.body.astype(float), .7)
    a = np.maximum(a, np.where(F.body | (b > .02), b, 0))
    col = np.where(F.body[..., None], lin(F.plate), col)
    if hasattr(F, "glass2d"):  # clear body: its own colour and alpha instead of the grey behind it
        gc, ga = F.glass2d
        a = np.where(F.body, ga, a)
        col = np.where(F.body[..., None], gc, col)
    for br in F.cfg["barbels"]:  # hair-thin whiskers break up in the matte: draw them from the annotated path
        if br.get("draw2d"):
            pth = np.array(br["path"], float)
            sd = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pth, axis=0).T))])
            ts = np.linspace(0, 1, 900)
            ln = np.stack([PchipInterpolator(sd / sd[-1], pth[:, k])(ts) for k in (0, 1)], -1)
            yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
            box = (xx > ln[:, 0].min() - 8) & (xx < ln[:, 0].max() + 8) & (yy > ln[:, 1].min() - 8) & (yy < ln[:, 1].max() + 8)
            dist, near = cKDTree(ln).query(np.stack([xx[box], yy[box]], -1), distance_upper_bound=8)
            near = np.minimum(near, len(ln) - 1)
            r0, r1 = br.get("radius", [3, .8])
            cov = np.clip((r0 + (r1 - r0) * ts[near] ** .8) * .75 + .5 - dist, 0, 1) * ~F.body[box]
            ink = lin(np.array([int(br["draw2d"][k:k + 2], 16) / 255 for k in (1, 3, 5)]))
            col[box] = np.where((cov > a[box])[:, None], ink, col[box])
            a[box] = np.maximum(a[box], cov)
    vis = a > .02
    ii = ndi.distance_transform_edt(~vis, return_distances=False, return_indices=True)
    col = np.where(vis[..., None], col, col[ii[0], ii[1]])
    ys, xs = np.nonzero(a > .03)
    x0, x1, y0, y1 = xs.min() - 1, xs.max() + 2, ys.min() - 1, ys.max() + 2
    x0, y0 = max(x0, 0), max(y0, 0)
    pm = np.concatenate([col * a[..., None], a[..., None]], -1)[y0:y1, x0:x1].astype(np.float32)
    W, H = 720, max(1, round(720 * (y1 - y0) / (x1 - x0)))
    im = np.stack([np.asarray(Image.fromarray(pm[..., i], "F").resize((W, H), Image.LANCZOS)) for i in range(4)], -1)
    al = np.clip(im[..., 3], 0, 1)
    rgb = im[..., :3] / np.maximum(al, 1e-3)[..., None]
    good = al > .03
    ii = ndi.distance_transform_edt(~good, return_distances=False, return_indices=True)
    rgb = srgb(np.clip(rgb[ii[0], ii[1]], 0, 1))
    out = np.concatenate([rgb, al[..., None]], -1)
    Image.fromarray((out * 255 + .5).astype(np.uint8), "RGBA").save(F.out / "cutout.webp", quality=90, method=4, exact=True)
    return W / H


def overlay(id_or_fish):
    F = id_or_fish if isinstance(id_or_fish, Fish) else Fish(id_or_fish)
    if not hasattr(F, "finmasks"):
        split_fins(F)
    im = F.plate.copy()
    cols = dict(dorsal=(1, .3, .3), anal=(.3, 1, .3), caudal=(.3, .5, 1), adipose=(1, 1, .2), pelvic=(1, .3, 1), pectoral=(.2, 1, 1))
    for k, m in F.finmasks.items():
        im[m] = im[m] * .6 + np.array(cols.get(k, (1, 1, 1))) * .4
    im = Image.fromarray((im * 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    x = F.x0 + F.Q ** 2 * (F.xe - F.x0)
    for y in (F.yt, F.yb):
        d.line(list(zip(x, y)), fill=(255, 255, 0), width=2)
    d.line([(F.xe, F.yt[-1]), (F.xe, F.yb[-1])], fill=(255, 255, 0), width=2)
    for k in ("top", "bottom"):
        for p in F.cfg[k]:
            d.ellipse([p[0] - 3, p[1] - 3, p[0] + 3, p[1] + 3], outline=(255, 80, 0))
    ex, ey, r = F.cfg["eye"]
    d.ellipse([ex - r, ey - r, ex + r, ey + r], outline=(0, 255, 0), width=2)
    for k, cl in (("gill", (255, 0, 255)), ("mouth", (0, 255, 255))):
        if F.cfg.get(k):
            d.line([tuple(p) for p in F.cfg[k]], fill=cl, width=2)
    p = F.cfg["fins"].get("pectoral", {}).get("at") or F.cfg["pectoral"].get("at") or default_pectoral(F)
    d.ellipse([p[0] - 6, p[1] - 6, p[0] + 6, p[1] + 6], fill=(0, 255, 255))
    for q in F.cfg["inpaint"]:
        d.polygon([tuple(p) for p in q["poly"]], outline=(255, 255, 255))
    for b in F.cfg["barbels"]:
        d.line([tuple(p) for p in b["path"]], fill=(255, 160, 0), width=2)
    im.save(F.out / "overlay.jpg", quality=90)
    return F.out / "overlay.jpg"


def run(id_):
    F = Fish(id_).relief()
    bake_body(F)
    b = body_mesh(F)
    f = fins(F)
    if F.cfg.get("glass"):
        import glass
        b = glass.apply(F, b)
    asp = cutout(F)
    overlay(F)
    np.savez(F.out / "geo.npz", **({"glass": 1} if F.cfg.get("glass") else {}), **{f"body_{k}": v for k, v in b.items()}, **{f"fins_{k}": v for k, v in f.items()})
    meta = dict(id=id_, aspect=round(asp, 4), bodyHeight=round(F.stats["bodyHeight"], 4), bodyWidth=round(F.stats["bodyWidth"], 4), eye=F.stats["eye"])
    (F.out / "meta.json").write_text(json.dumps(meta))
    print(f"{id_}: body {len(b['f'])} tris, fins {len(f['f'])} tris, parts {sorted(F.parts)}, fin texture scale {F.finscale:.2f}, coverage {F.cover}, {meta}")


if __name__ == "__main__":
    for i in sys.argv[1:]:
        run(i)
