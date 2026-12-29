"""Oak house: a quiet Japanese-Scandinavian room. Built with roomlib, see ../ROOMLIB.md.

blender --background --factory-startup --python rooms/oak-house.py -- --stage preview --rig day --views main,left
stages: preview, faces, bake, post, export, env, thumb, check, all; several with commas run in one process
(run rooms/oak-house_textures.py once before)"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import roomlib as R
from roomlib import *

RID = "oak-house"
TEX = ROOT / f"assets-src/renders/{RID}/tex"
OAK, BOARDS, WALL = "own:oak", "own:oak-floor", "own:limewash"           # rift oak joinery, soaped oak boards, limewash
PAPER, LAMP, ANDON = "own:washi-shoji", "own:washi-lamp", "own:washi-lamp-floor"
STEEL = "own:black-steel"
X, ZB, ZF, F, TOP = 2.75, -.6, 4.0, FLOOR, 1.80                          # half width, back, front, floor, ceiling
SH = json.loads((TEX / "shoji.json").read_text())                        # paper window, see oak-house_textures.py
WZ, WY = 2.815, .45                                                      # window: z of its front jamb, sill above the floor
GAIN = {"day": 1.0, "evening": 1.0, "glow": 1.0}                         # all lights are set in final units
SUN = (-1, .50, .42)                                                     # low morning sun through the gap beside the last screen
# Sources light the room more than their paper shows (8 is the limit of the encoding). The daylight is also balanced against
# the warm bounce of all the oak, as a photographer would do it, so that the limewash stays white.
BOOST = {"paper": (2.15, 2.6, 3.15), "lamp": (5.6, 6.0, 6.8)}
WARM = (1.0, .74, .46)


def tx(name, normal=True, orm=False, **k):
    d = dict(albedo=TEX / f"{name}-albedo.webp", **k)
    if normal:
        d["normal"] = TEX / f"{normal if isinstance(normal, str) else name}-normal.webp"
    if orm:
        d["orm"] = TEX / f"{name}-orm.webp"
    return d


OWN = {
    OAK: tx("oak", orm=True, tile=.5),
    BOARDS: tx("floor", orm=True, tile=1.0),
    WALL: tx("limewash", tile=2.4, rough=.93, nscale=.4),
    "own:oak-end": dict(color="#b08d67", rough=.75),
    PAPER: tx("washi", tile=.6, rough=.95, nscale=.6, glow={"day": (4.7, 4.75, 4.8), "evening": (.13, .20, .40)}, light=True),
    LAMP: tx("lampshade", False, rough=.95, double=True, glow={"evening": (4.9, 3.85, 2.55)}, light=True),
    ANDON: tx("washi", tile=.6, rough=.95, nscale=.6, glow={"evening": (4.6, 3.55, 2.3)}, light=True),
    "own:linen-flax": tx("linen-flax", "linen", tile=.3, rough=.92, sheen=(.10, .09, .07)),
    "own:linen-chalk": tx("linen-chalk", "linen", tile=.3, rough=.92, sheen=(.12, .11, .10)),
    "own:linen-ink": tx("linen-ink", "linen", tile=.3, rough=.92, sheen=(.05, .06, .07)),
    "own:wool": tx("wool", tile=.5, rough=.96, sheen=(.12, .11, .09)),
    "own:kohiki": tx("kohiki", orm=True, tile=.25, nscale=.6),
    "own:tenmoku": tx("tenmoku", False, tile=.2, rough=.22, coat=.5, coat_rough=.08),
    "own:clay": dict(color="#8a6a50", rough=.85),
    "own:books": tx("books", orm=True),
    "own:leaf": tx("leaf", False, rough=.55, double=True),
    "own:twig": dict(color="#4a382b", rough=.8),
    "own:ink-painting": tx("ink", False, rough=.8),
    "own:garden": tx("garden", False, rough=1, bake=False, shadow=False, unlit=True, glow={"day": 4.9, "evening": (.12, .19, .38), "glow": 0}),
    "own:window-glass": dict(color="#dfe8e4", rough=.02, alpha=.10, glass=True, bake=False),
    STEEL: dict(color="#1d1c1b", rough=.45, metal=.6),
    "own:bronze": dict(color="#5a4632", rough=.42, metal=1),
}


# ---------------------------------------------------------------------------------------------------------------
# builders that only this room needs
# ---------------------------------------------------------------------------------------------------------------
def slab(outline, thick, mat=OAK, bevel=.002, grain="y", density=1.0, smooth=42):
    """Board cut to a free outline (counter-clockwise in XY), centred on z = 0, with eased edges."""
    p = np.asarray(outline, float)
    q = np.vstack([p[-1:], p, p[:1]])
    t = q[2:] - q[:-2]
    n = np.stack([t[:, 1], -t[:, 0]], 1)
    n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12
    ins, h = p - n * bevel, thick / 2
    ring = lambda a, z: np.column_stack([a, np.full(len(a), z)])
    P = np.stack([ring(ins, -h), ring(p, -h + bevel), ring(p, h - bevel), ring(ins, h)], 1)
    P = np.concatenate([P, P[:1]])
    ax = ((1, 0, 0), (0, 1, 0)) if grain == "y" else ((0, 1, 0), (1, 0, 0))
    side = grid(P, mat, swap_uv=True, smooth=smooth, density=density, uv_offset=R.rng.uniform(0, 1, 2))
    out = [side] + [polygon(ring(ins, s * h), mat, (0, 0, s), density, uv_axes=ax).jitter_uv() for s in (-1, 1)]
    return merge(out)


def ellipse(a, b, n=40, k=2.0):
    """Outline of a superellipse, counter-clockwise."""
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    c, s = np.cos(t), np.sin(t)
    return np.stack([a * np.sign(c) * np.abs(c) ** (2 / k), b * np.sign(s) * np.abs(s) ** (2 / k)], 1)


def thrown(profile, mat, segs=44, n=34, wobble=.010, rings=.0005, seed_=1, density=1.3, foot=None):
    """Vessel from the potter's wheel: a turned profile that is a little out of round, with soft throwing rings.
    foot = height up to which the clay stays unglazed."""
    p = np.asarray(profile, float)
    q = np.vstack([p[:2], spline(p[1:], n)[1:]])
    if q[-1, 0] > .002:                                                  # dark bottom inside the neck, nobody sees through a pot
        q = np.vstack([q, [q[-1, 0] * .97, q[-1, 1] - .002], [0, q[-1, 1] - .003]])
    g = lathe(q, mat, segs, density=density, smooth=60)
    r = np.random.default_rng(seed_)
    a, b, c = r.uniform(0, 6.28, 3)
    x, y, z = g.v.T
    th, h = np.arctan2(z, x), max(p[:, 1].max(), .02)
    k = 1 + wobble * np.cos(2 * th + a + 1.4 * y / h) + wobble * .5 * np.cos(3 * th + b) * y / h
    rad = np.hypot(x, z)
    k = k + rings * np.sin(y * 2 * np.pi / .0105 + th * .5 + c) / np.maximum(rad, .01) * smoothstep(.004, .02, y)
    g.v[:, 0], g.v[:, 2] = x * k, z * k
    g.v[:, 1] += wobble * .35 * rad * np.cos(th + c) * smoothstep(.3 * h, h, y)
    if foot:
        cy = g.v[np.maximum(g.f, 0)][..., 1].mean(1)
        cr = np.hypot(*g.v[np.maximum(g.f, 0)][..., [0, 2]].mean(1).T)
        low = cy < foot + .0015
        g.mat[low & (cr < rad.max())] = R.mat_id("own:clay")
    return g


def slat_wall(w, h, pitch=.042, sw=.030, depth=.022, groups=7, density=1.0):
    """Oak slats on an oak backing, origin at the bottom left, +Z into the room. All slats of a group share one chart:
    neighbours touch at their dark roots, so nothing bleeds and no gutters are lost."""
    n = int(round(w / pitch))
    pitch = w / n
    gap = pitch - sw
    out, b = [], .0016
    r = R.rng
    for part in np.array_split(np.arange(n), groups):
        ch, a0 = R._new("chart"), 0
        chb = R._new("chart")
        for i in part:
            c = (i + .5) * pitch
            d = depth + r.normal(0, .0003)
            tw = r.normal(0, .0003)                                       # hung by hand: a hair of twist
            q = np.array([(-sw / 2, 0), (-sw / 2, d - b + tw), (-sw / 2 + b, d + tw), (sw / 2 - b, d - tw), (sw / 2, d - b - tw), (sw / 2, 0)])
            P = np.stack([np.stack([c + q[:, 0], np.full(6, y), q[:, 1]], 1) for y in (0, h)], 1)
            arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
            lm = np.stack([np.stack([a0 + arc, np.full(6, y)], 1) for y in (0, h)], 1)
            g = grid(P, OAK, lm=lm, smooth=50, density=density, uv_offset=r.uniform(0, .5, 2))
            g.ch[:] = ch
            a0 += arc[-1]
            out.append(g)
            x0, x1 = c + sw / 2 - .0001, c + sw / 2 + gap + .0001         # backing, no wider than the gap: hidden texels would bleed
            Q = np.array([[(x0, 0, .0005), (x0, h, .0005)], [(x1, 0, .0005), (x1, h, .0005)]])
            k = i - part[0]
            lb = np.array([[(k * .016, 0), (k * .016, h)], [((k + 1) * .016, 0), ((k + 1) * .016, h)]])
            g = grid(Q, OAK, lm=lb, density=density * .8, uv_offset=r.uniform(0, .5, 2))
            g.ch[:] = chb
            out.append(g)
    return merge(out)


# joints between the boards in the shared oak texture, in metres of its 1 m tile
OAK_BOARDS = [(-.012, .1025), (.1025, .240), (.3145, .4315), (.4315, .570), (.570, .715), (.715, .8565), (.8565, .988)]


SEAM = 284 / 1024                                                        # the dark strip


def oak_floor(x0, x1, z0, z1, width=.148, length=1.45, gap=.0001, bevel=.0012, density=1.0):
    """Oiled oak boards along z. Each board shows one single board of the shared oak texture, never one of its joints,
    turned and mirrored at random. The joints are closed V grooves painted with the dark strip of the texture: an open,
    black gap of a millimetre breaks up into dots on screen. One planar lightmap chart."""
    r = R.rng
    V, FC, UV, LM, PT = [], [], [], [], []
    a = x0
    last = None
    while a < x1 - 1e-6:
        w = min(width, x1 - a)
        z = z0 - r.uniform(.1, length)
        while z < z1:
            L = length * r.uniform(.62, 1.12)
            s, e = max(z, z0), min(z + L, z1)
            if e - s > .03:
                k = int(r.integers(len(OAK_BOARDS)))
                while k == last:
                    k = int(r.integers(len(OAK_BOARDS)))
                last = k
                u0, u1 = OAK_BOARDS[k][0] + .004, OAK_BOARDS[k][1] - .004
                fu, fv, ov = r.random() < .5, r.choice([-1, 1]), r.uniform(0, 1)
                hx0, hx1, hz0, hz1 = a + gap / 2, a + w - gap / 2, s + gap / 2, e - gap / 2
                top = [(hx0 + bevel, hz1 - bevel), (hx1 - bevel, hz1 - bevel), (hx1 - bevel, hz0 + bevel), (hx0 + bevel, hz0 + bevel)]
                rim = [(hx0, hz1), (hx1, hz1), (hx1, hz0), (hx0, hz0)]
                yo, tx_, tz = r.uniform(-.00025, .00025), r.normal(0, .0009), r.normal(0, .00016)
                cx, cz = a + w / 2, (s + e) / 2
                pts = np.array([(x, F + yo + (x - cx) * tx_ + (zz - cz) * tz - (0 if i < 4 else bevel), zz) for i, (x, zz) in enumerate(top + rim)])
                t = (pts[:, 0] - a) / w
                uv = np.stack([u0 + (u1 - u0) * (1 - t if fu else t), pts[:, 2] * fv + ov], 1)
                vo = len(V) * 8
                for q in ([0, 1, 2, 3], [4, 5, 1, 0], [5, 6, 2, 1], [6, 7, 3, 2], [7, 4, 0, 3]):
                    FC.append([vo + i for i in q])
                    UV.append(uv[q] if q[0] == 0 else np.stack([np.full(4, SEAM), uv[q][:, 1] + uv[q][:, 0]], 1))
                    LM.append(np.stack([pts[q][:, 0] - x0, z1 - pts[q][:, 2]], 1))
                    PT.append(len(V))
                V.append(pts)
            z += L
        a += width
    g = Geo(np.vstack(V), FC, UV, LM, R._new("chart"), BOARDS, 50, density, part=np.array(PT) + R._new("part", len(V)))
    return merge(g, R._bed(x0, x1, F - .012, z0, z1, BOARDS))


def shoji_panel(w, h, x0, density=1.0):
    """One sliding screen, front face at z = 0, origin at the bottom left. x0 = its place in the window, so that the
    paper keeps window coordinates in UV0 (the drawing of the light is laid over it)."""
    st, tp, bt, bar = SH["stile"], SH["top"], SH["bottom"], SH["bar"]
    t, bv = .030, .0016
    out = [rbox((st, h, t), (x, h / 2, -t / 2), OAK, bv, "y", "-y +y", density) for x in (st / 2, w - st / 2)]
    out += [rbox((w - 2 * st, a, t), (w / 2, y, -t / 2), OAK, bv, "x", "-x +x", density) for a, y in ((bt, bt / 2), (tp, h - tp / 2))]
    iw, ih = w - 2 * st, h - tp - bt
    for i in range(1, SH["cols"]):
        out.append(rbox((bar, ih, .013), (st + iw * i / SH["cols"], bt + ih / 2, -.0105), OAK, .0008, "y", "-y +y -z", density))
    for j in range(1, SH["rows"]):                                       # half lapped, a hair behind the uprights
        out.append(rbox((iw, bar, .0124), (w / 2, bt + ih * j / SH["rows"], -.0108), OAK, .0008, "x", "-x +x -z", density))
    a, b, c, d = st - .004, w - st + .004, bt - .004, h - tp + .004
    p = quad((a, c, -.0172), (b, c, -.0172), (b, d, -.0172), (a, d, -.0172), PAPER, density=density)
    q = p.v[np.maximum(p.f, 0)]
    p.uv = q[..., :2] + [x0, 0]
    out.append(p)
    # sunk finger pull
    pull = slab(ellipse(.0075, .036, 28, 5), .002, "own:oak-end", .0006, density=.5).at(st / 2 if x0 > 0 else w - st / 2, h * .46, .0002)
    out.append(pull)
    return merge(out)


def shoji_window():
    """Four screens on two tracks in an oak lining. Local frame: x from the front jamb to the back corner, y = 0 on the
    sill, wall plane at z = 0. The last screen is pushed open and leaves a gap to the garden."""
    W, H, pw = SH["w"], SH["h"], SH["panel"]
    zi, zo, dp = -.030, -.067, .17                                       # fronts of the inner and outer track, wall depth
    out = []
    j, hd = .035, .045
    pr = .012
    for x in (-j / 2, W + j / 2):
        out.append(rbox((j, H + 2 * hd, dp + pr), (x, H / 2, (pr - dp) / 2), OAK, .003, "y", "-z", 1))
    out.append(rbox((W, hd, dp + pr), (W / 2, H + hd / 2, (pr - dp) / 2), OAK, .003, "x", "-z -x +x", 1))
    out.append(rbox((W + 2 * j + .06, hd, dp + .040), (W / 2, -hd / 2, (.040 - dp) / 2), OAK, .006, "x", "-z", 1))
    for z0, z1 in ((.006, zi + .001), (zi - .031, zo + .001), (zo - .031, -dp)):    # lands between the grooves
        for y, sk in ((.0025, "-y -x +x"), (H - .0025, "+y -x +x")):
            out.append(rbox((W, .005, z0 - z1), (W / 2, y, (z0 + z1) / 2), OAK, .001, "x", sk, .6))
    step = pw - SH["overlap"]
    for i, z in enumerate((zi, zo, zi, zo)):                             # neighbours always run in different grooves
        x = SH["x4"] if i == 3 else step * i
        out.append(shoji_panel(pw, H + .003, x, 1.15 if i > 1 else .9).at(x, 0, z))
    g = quad((0, 0, -.155), (W, 0, -.155), (W, H, -.155), (0, H, -.155), "own:window-glass", density=.1)
    out.append(g)
    for x in (.0, W / 3, 2 * W / 3, W):                                  # outer sashes, only seen through the gap
        out.append(rbox((.04, H, .02), (x, H / 2, -.165), OAK, .002, "y", "-y +y", .3))
    return merge(out)


def crumple(P, amp, f, s):
    return amp * noise3(P * f + s, 5)


def pillow(w, h, t, mat, seed_=1, n=26, density=1.0):
    """Feather cushion standing on its lower edge, facing +Z: knife edge seam, pinched corners, soft folds that run
    out of the corners and along the seam, more filling in the lower half."""
    r = np.random.default_rng(seed_)
    e = np.sin(np.linspace(-1, 1, n + 1) * np.pi / 2) * .55 + np.linspace(-1, 1, n + 1) * .45
    u, v = np.meshgrid(e, e, indexing="ij")
    x = w / 2 * u * (1 - .085 * (1 - v ** 2) ** .8)
    y = h / 2 * v * (1 - .085 * (1 - u ** 2) ** .8)
    base = ((1 - u ** 2).clip(0) * (1 - v ** 2).clip(0)) ** .40
    out = []
    part = R._new("part")
    ph = r.uniform(0, 6.28, 8)
    for s in (1, -1):
        z = base * t / 2 * (1 - .24 * v)
        # folds that fan out of each corner
        for k, (cu, cv) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
            d = np.hypot(u - cu, v - cv)
            an = np.arctan2(v - cv, u - cu)
            z = z + .0125 * np.sin(an * (8 + k % 3) + ph[k] + 2 * d + 1.5 * noise3(np.stack([u * 2, v * 2, 0 * u + k], -1), seed_)) * np.exp(-((d - .45) / .34) ** 2) * base ** .5
        # puckers of the seam
        q = np.arctan2(v, u) * 4 * .5 * (w + h)
        rim = np.maximum(np.abs(u), np.abs(v))
        z = z + .0030 * np.sin(q * 26 + 3 * noise3(np.stack([u * 3, v * 3, 0 * u + ph[5]], -1), seed_)) * smoothstep(.72, .93, rim) * smoothstep(1, .94, rim)
        P3 = np.stack([x, y, 0 * x + s * .3], -1)
        z = z + (.015 * noise3(P3 * 7 + ph[6], seed_) + .007 * noise3(P3 * 17 + ph[7], seed_ + 1)) * base ** .7
        q = u * .8 + v * .6 + .35 * noise3(P3 * 5 + 9, seed_ + 2)            # one or two long creases where somebody leaned
        z = z - .012 * np.exp(-((q - r.uniform(-.2, .2)) / .07) ** 2) * base
        z = np.maximum(z, base * t / 2 * .45)                             # the two sheets never cross
        g = grid(np.stack([x, y, s * z], -1), mat, smooth=80, density=density, flip=s < 0, uv_offset=r.uniform(0, .3, 2))
        g.part[:] = part
        out.append(g)
    g = merge(out)
    g.v[:, 1] += h / 2 * .97
    return g


def pad(w, d, t, mat, seed_=1, density=1.0, n=14, skip="-y"):
    """Thin seat pad with a sat-in, slightly wrinkled surface, resting on y = 0."""
    def shape(P):
        q = P.copy()
        up = smoothstep(-.2 * t, .3 * t, P[..., 1])
        q[..., 1] += up * (.004 * noise3(P * [6, 0, 9] + seed_, seed_) + .0016 * noise3(P * [19, 0, 26] + seed_, seed_ + 1))
        q[..., 2] += .004 * noise3(P * [5, 9, 0] + 7, seed_) * smoothstep(.3, 1, np.abs(P[..., 2]) / (d / 2))
        q[..., 0] += .004 * noise3(P * [0, 9, 6] + 9, seed_) * smoothstep(.5, 1, np.abs(P[..., 0]) / (w / 2))
        return q
    return softbox((w, t, d), t * .48, mat, n, (.002, t * .16, .003), density, skip, shape).at(0, t / 2, 0)


def throw(w, back, front, drop, H, mat="own:wool", th=.013, seed_=3, density=1.0):
    """Folded blanket over a seat at height H: lies from z = back to the front edge at z = front and hangs down."""
    e = .016
    path = [(back, H), (back + .05, H), ((back + front) / 2, H), (front - .03, H)] + [(front - .03 + .038 * math.sin(a), H - .038 + .038 * math.cos(a)) for a in np.linspace(.2, np.pi / 2, 6)]
    path += [(front + .010 + .002 * k, H - .038 - drop * k / 5) for k in range(1, 6)]
    c = spline(np.array(path), 40)
    t = np.gradient(c, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    nrm = np.stack([-t[:, 1], t[:, 0]], 1)                                # (z, y) normal, up on the seat, outwards when hanging
    sec = [(-w / 2 + th / 2 + (w - th) * k / 14, th) for k in range(15)] + [(w / 2 - th / 2 + th / 2 * math.cos(a), th / 2 + th / 2 * math.sin(a)) for a in (.8, 0, -.8)]
    sec += [(w / 2 - th / 2 - (w - th) * k / 6, 0) for k in range(7)] + [(-w / 2 + th / 2 - th / 2 * math.cos(a), th / 2 + th / 2 * math.sin(a)) for a in (-.8, 0, .8)]
    sec = np.array(sec + sec[:1])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
    hang = smoothstep(H - .02, H - .25, c[:, 1])
    P = np.zeros((len(sec), len(c), 3))
    for i, (a, b) in enumerate(sec):
        wave = .013 * np.sin(a * 21 + 1.2) + .008 * np.sin(a * 43 + 2.6)
        lift = b + .003 * noise3(np.stack([np.full(len(c), a * 9), s * 9, 0 * s], 1), seed_) * (b > th * .4) + hang * (wave + .012)
        P[i, :, 0] = a * (1 - .05 * hang) + .012 * np.sin(s * 4)
        P[i, :, 1] = c[:, 1] + nrm[:, 1] * lift
        P[i, :, 2] = c[:, 0] + nrm[:, 0] * lift
    g = grid(P, mat, smooth=75, density=density, flip=True)
    ends = [polygon(P[:-1, k], mat, (0, -t[k, 1] * s_, -t[k, 0] * s_), density) for k, s_ in ((0, 1), (-1, -1))]
    out = [g] + ends
    r = np.random.default_rng(seed_)
    for a in np.linspace(-w / 2 + .012, w / 2 - .012, 44):                # short knotted fringe
        i = int(np.argmin(np.abs(sec[:15, 0] - a)))
        p = P[i, -1] * [0, 1, 1] + [a * .95 + .012 * math.sin(s[-1] * 4), .001, -.005]
        L = r.uniform(.030, .040)
        q = np.array([p, p + [r.normal(0, .002), -L * .3, r.normal(0, .002)], p + [r.normal(0, .005), -L, r.normal(0, .004)]])
        out.append(tube(q, np.array([.0022, .0028, .0018]), mat, 4, density=.3, caps=False))
    return merge(out)


def bench(L=1.37, D=.385, H=.40, density=1.2):
    """Low bench with slab legs, through tenons and a wedged stretcher. Origin on the floor, length along X."""
    t = .036
    out = [rbox((L, t, D), (0, H - t / 2, 0), OAK, .004, "x", "", density)]
    lx, dl = L / 2 - .17, D - .045
    arch = [(-dl / 2, 0), (-dl / 2 + .075, 0)] + [(-(dl / 2 - .075) * math.cos(a), .060 * math.sin(a)) for a in np.linspace(.12, np.pi - .12, 13)] + [(dl / 2 - .075, 0), (dl / 2, 0)]
    outline = np.array(arch + [(dl / 2 - .010, H - t), (-dl / 2 + .010, H - t)])
    for sx in (-1, 1):
        out.append(slab(outline, .034, OAK, .0025, "y", density).tf(T(sx * lx, 0, 0), RY(90)))
        for z in (-.095, .095):                                          # tenons come through the seat, a hair proud
            out.append(rbox((.030, .004, .060), (sx * lx, H - .001, z), "own:oak-end", .0008, "x", "-y", density))
        out.append(rbox((.014, .096, .012), (sx * (lx + .0245), .219, 0), "own:oak-end", .0015, "y", "", density))
    out.append(rbox((2 * lx + .15, .062, .024), (0, .215, 0), OAK, .003, "x", "", density))
    return merge(out)


def cloth_book(b, pages, d=.112, mat="own:books", density=1.4):
    """Small cloth or paper bound book standing on y = 0, spine at z = 0 towards +Z. b = entry of books.json."""
    w, h = b["w"], b["h"]
    s0, t0, s1, t1 = b["spine"]
    c0, d0, c1, d1 = b["cover"]
    n = 6
    a = np.linspace(-1, 1, n + 1)
    bulge = .13 * w
    x, z = a * w / 2, -bulge * np.abs(a) ** 2.4
    P = np.stack([np.stack([x, np.full(n + 1, y), z], 1) for y in (0, h)], 1)
    U = np.stack([np.stack([s0 + (s1 - s0) * (a + 1) / 2, np.full(n + 1, v)], 1) for v in (t0, t1)], 1)
    L = np.stack([np.stack([(a + 1) / 2 * w, np.full(n + 1, y)], 1) for y in (0, h)], 1)
    out = [grid(P, mat, uv=U, lm=L, smooth=60, density=density)]
    ct, zb = .0021, z[0]
    sw = np.array([[(c0, d0), (c0, d1)], [(c1, d0), (c1, d1)]])
    mid = np.full((2, 2, 2), 0.) + [(c0 + c1) / 2, (d0 + d1) / 2]
    p0, q0, p1, q1 = pages
    pu = p0 + R.rng.uniform(0, (p1 - p0) * .8)
    pg = np.array([[(pu, q0), (pu + .10, q0)], [(pu, q1), (pu + .10, q1)]])        # page lines run along the depth
    for sx in (-1, 1):
        X0 = sx * w / 2
        out.append(grid(np.array([[(X0, 0, zb), (X0, h, zb)], [(X0, 0, -d), (X0, h, -d)]]), mat, uv=sw, density=density * .6, flip=sx < 0, smooth=30))
        a0, a1 = sorted((X0, X0 - sx * ct))
        for y, fl in ((h, False), (0, True)):
            out.append(grid(np.array([[(a0, y, zb), (a0, y, -d)], [(a1, y, zb), (a1, y, -d)]]), mat, uv=mid, density=density * .5, flip=fl, smooth=30))
        out.append(grid(np.array([[(a0, 0, -d), (a0, h, -d)], [(a1, 0, -d), (a1, h, -d)]]), mat, uv=mid, density=.3, flip=True, smooth=30))
        X1 = X0 - sx * ct
        out.append(grid(np.array([[(X1, 0, zb), (X1, h, zb)], [(X1, 0, -d), (X1, h, -d)]]), mat, uv=mid, density=.2, flip=sx > 0, smooth=30))
    a0, a1, i = -w / 2 + ct, w / 2 - ct, .0028
    for y, fl in ((h - i, False), (i, True)):
        out.append(grid(np.array([[(a0, y, zb), (a0, y, -d + i)], [(a1, y, zb), (a1, y, -d + i)]]), mat, uv=pg, density=density * .5, flip=fl, smooth=30))
    out.append(grid(np.array([[(a0, i, -d + i), (a0, h - i, -d + i)], [(a1, i, -d + i), (a1, h - i, -d + i)]]), mat, uv=pg, density=.4, flip=True, smooth=30))
    # hollow back: the spine cloth bridges the pages at head and tail
    for y, fl in ((h, False), (0, True)):
        Q = np.stack([np.stack([x, np.full(n + 1, y), z], 1), np.stack([x, np.full(n + 1, y), np.full(n + 1, zb - .0015)], 1)], 1)
        out.append(grid(Q, mat, uv=np.full((n + 1, 2, 2), 0.) + mid[0, 0], density=density * .4, flip=fl, smooth=30))
    return merge(out)


def paper_lantern(r=.23, squash=.90, ribs=22, segs=60, cord=.6, density=1.0):
    """Round paper lantern on a cord, origin at its centre. The paper sags between split bamboo ribs."""
    n = ribs * 2
    ph = np.linspace(math.radians(15), math.radians(165), n + 1)
    th = np.linspace(0, 2 * np.pi, segs + 1)
    rad = r * np.sin(ph) ** .94
    y = -r * squash * np.cos(ph)
    sag = np.where(np.arange(n + 1) % 2 == 1, .0022, 0)
    T_, K = np.meshgrid(th, np.arange(n + 1), indexing="ij")
    P = np.stack([np.cos(T_) * (rad - sag)[None], np.broadcast_to(y[None], T_.shape).copy(), -np.sin(T_) * (rad - sag)[None]], -1)
    q = 1 + .008 * noise3(P * 6, 4) + .005 * np.cos(2 * T_ + 1)
    P[..., 0] *= q
    P[..., 2] *= q
    P[..., 1] += .0025 * noise3(P * 9 + 3, 6)
    uv = np.stack([T_ / (2 * np.pi) * 4, K / 2 / 16], -1)                 # sixteen ribs per repeat of the paper texture
    lm = np.stack([T_ * r * .85, np.broadcast_to(np.r_[0, np.cumsum(np.hypot(np.diff(rad), np.diff(y)))][None], T_.shape)], -1)
    g = grid(P, LAMP, uv=uv, lm=lm, smooth=20, density=density)
    f = g.v[np.maximum(g.f, 0)][..., 1] / (r * squash)
    g.col[:] = (.60 + .40 * np.exp(-((f + .08) / .55) ** 2))[..., None]   # the bulb sits in the middle
    out = [g]
    ring = lambda rr, yy, w: tube(np.stack([rr * np.cos(th[::3]), np.full(len(th[::3]), yy), rr * np.sin(th[::3])], 1), w, STEEL, 6, closed=True, density=.4)
    out += [ring(rad[0], y[0], .0022), ring(rad[-1], y[-1], .0022)]
    yt = y[-1]
    out.append(tube([(-rad[-1], yt, 0), (0, yt + .010, 0), (rad[-1], yt, 0)], .0016, STEEL, 5, density=.3))
    out.append(lathe([(.0, yt - .075), (.019, yt - .073), (.020, yt - .02), (.010, yt - .006), (.004, yt + .014), (.0, yt + .015)], STEEL, 16, density=.5))
    out.append(tube(spline([(0, yt + .01, 0), (.0015, yt + cord * .5, .001), (0, yt + cord, 0)], 12), .0023, STEEL, 6, density=.4))
    out.append(slab(ellipse(.045, .045, 32), .020, OAK, .003, density=.6).tf(T(0, yt + cord - .010, 0), RX(-90)))
    return merge(out)


def andon(w=.25, h=.60, density=1.2):
    """Standing paper lamp: slim oak frame with papered sides, on the floor. Origin under its centre."""
    p, a = .015, w / 2 - .0075
    out = []
    for sx in (-1, 1):
        for sz in (-1, 1):
            out.append(rbox((p, h, p), (sx * a, h / 2, sz * a), OAK, .0015, "y", "-y", density))
    for y, t in ((.055, .015), (h - .012, .015), (h * .37, .007), (h * .68, .007)):
        for s in (-1, 1):
            out.append(rbox((w - 2 * p, t, t), (0, y, s * a), OAK, .001, "x", "-x +x", density))
            out.append(rbox((t, t, w - 2 * p), (s * a, y, 0), OAK, .001, "z", "-z +z", density))
    n = 12
    ys = np.linspace(.058, h - .015, n + 1)
    xs = np.linspace(-a, a, 5)
    P = np.stack(np.meshgrid(xs, ys, [0.], indexing="ij"), -1)[:, :, 0]
    for k in range(4):
        g = grid(P + [0, 0, a - .006], ANDON, density=density, uv_offset=R.rng.uniform(0, 1, 2))
        f = g.v[np.maximum(g.f, 0)]
        g.col[:] = (np.exp(-((f[..., 1] - h * .48) / (h * .36)) ** 2) * .62 + .38)[..., None] * (1 - .18 * (np.abs(f[..., 0]) / a) ** 2)[..., None]
        out.append(g.tf(RY(90 * k)))
    out.append(quad((-a, h - .010, a), (a, h - .010, a), (a, h - .010, -a), (-a, h - .010, -a), ANDON, density=density).set(col=(.55, .55, .55)))
    return merge(out)


def enkianthus(stems, seed_=4, step=.085, keep=None, density=.45):
    """Cut branches in the manner of a dodan-tsutsuji: long bare stems, tiers of thin twigs that spread almost level and
    end in small whorls of leaves. keep(p) tells whether a twig or leaf may be there."""
    r = np.random.default_rng(seed_)
    out = []
    keep = keep or (lambda p: True)

    def leaf(p, d, L):
        d = d / np.linalg.norm(d)
        s = np.cross(d, [0, 1., 0])
        s /= np.linalg.norm(s) + 1e-9
        up = np.cross(s, d)
        roll = r.normal(0, .45)
        s, up = s * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - s * math.sin(roll)
        u = np.array([0, .22, .50, .78, 1.0])
        wd = L * np.array([.03, .17, .27, .22, .015])
        droop = r.uniform(.05, .35)
        P = np.stack([p + d * (u * L)[:, None] + s * (wd * k)[:, None] + up * (abs(k) * .30 * wd - droop * L * u ** 2)[:, None] for k in (-1, 0, 1)])
        c = int(r.integers(8))
        uv = np.stack(np.meshgrid([(c % 4 + .06) / 4, (c % 4 + .5) / 4, (c % 4 + .94) / 4], (u * .9 + .05 + (c // 4)) / 2, indexing="ij"), -1)
        g = grid(P, "own:leaf", uv=uv, smooth=80, density=density)
        if keep(g.v):
            out.append(g)

    def whorl(p, d, n, L):
        d = d / np.linalg.norm(d)
        a = np.cross(d, [.3, .1, .9])
        a /= np.linalg.norm(a)
        b = np.cross(d, a)
        o = r.uniform(0, 6.28)
        for k in range(n):
            t = o + 2 * np.pi * k / n + r.normal(0, .25)
            leaf(p, d * r.uniform(.15, .55) + (a * math.cos(t) + b * math.sin(t)) + [0, .12, 0], L * r.uniform(.7, 1.15))

    def twig(p, d, L, rad, depth):
        m = 5
        q = [p]
        for i in range(m):
            d = d + r.normal(0, .10, 3) + np.array([0, .05, 0])
            d /= np.linalg.norm(d)
            q.append(q[-1] + d * L / m)
        q = np.array(q)
        if not keep(q):
            return
        out.append(tube(q, rad * np.linspace(1, .5, m + 1), "own:twig", 4, density=density, caps=False))
        if depth < 1:
            for i in (2, 3, 4):
                if r.random() < .8:
                    a = r.normal(0, 1, 3) * [1, .35, .8]
                    twig(q[i], d * .7 + a * .6, L * r.uniform(.35, .6), rad * .6, depth + 1)
        whorl(q[-1], d, int(r.integers(4, 7)), r.uniform(.026, .038))
    for pts, r0 in stems:
        n = max(8, int(np.linalg.norm(np.diff(pts, axis=0), axis=1).sum() / .035))
        c = spline(np.asarray(pts, float), n)
        c[1:-1] += r.normal(0, .0022, (n - 2, 3))
        rad = np.linspace(r0, r0 * .38, n)
        out.append(tube(c, rad, "own:twig", 7, density=density * 1.3))
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
        for a in np.arange(s[-1] * .36, s[-1], step):
            i = int(np.searchsorted(s, a + r.uniform(-.02, .02)).clip(1, n - 2))
            t = c[i + 1] - c[i - 1]
            t /= np.linalg.norm(t)
            o = r.uniform(0, 6.28)
            for k in range(int(r.integers(2, 5))):                       # a tier of twigs
                an = o + 2.2 * k + r.normal(0, .3)
                d = np.array([math.cos(an), .18, math.sin(an) * .8]) + t * .35
                twig(c[i], d / np.linalg.norm(d), r.uniform(.07, .17) * (1.15 - .45 * a / s[-1]), rad[i] * .5, 0)
        whorl(c[-1], c[-1] - c[-2], 6, .034)
    return merge(out)


def slim_frame(w, h, image, t=.013, depth=.026, density=1.3):
    """Thin oak frame around a sheet of paper, no glass. Facing +Z, back on z = 0, centre at the origin."""
    prof = R._clean([(t, 0), (t, depth - .001), (t - .001, depth), (.001, depth), (0, depth - .001), (0, .010)])
    g = quad((-w / 2, -h / 2, .012), (w / 2, -h / 2, .012), (w / 2, h / 2, .012), (-w / 2, h / 2, .012), image, density=density)
    g.uv = g.lm / np.array([w, h])
    return merge(frame_rect(w, h, prof, OAK, density=density), g)


def lounge_chair(density=1.0):
    """Easy chair of round, tapered oak with paddle arms and loose linen cushions. Front towards +Z."""
    out = []
    for sx in (-1, 1):
        rear = spline([(sx * .300, 0, -.350), (sx * .296, .18, -.305), (sx * .290, .36, -.268), (sx * .284, .56, -.300), (sx * .278, .745, -.372)], 20)
        out.append(tube(rear, np.interp(np.linspace(0, 1, 20), [0, .45, .7, .97, 1], [.0115, .0185, .0175, .0125, .009]), OAK, 12, density=density))
        front = np.array([(sx * .305, 0, .300), (sx * .302, .18, .292), (sx * .300, .36, .286), (sx * .300, .515, .282)])
        out.append(tube(spline(front, 12), np.interp(np.linspace(0, 1, 12), [0, .6, 1], [.0115, .0185, .015]), OAK, 12, density=density))
        # paddle arm, wide where the hand rests
        z = np.r_[np.linspace(-.315, .27, 16), .27 + .068 * np.sin(np.linspace(0, np.pi / 2, 9)[1:])]
        wd = .5 * np.interp(z, [-.315, -.20, .0, .20, .27], [.026, .030, .046, .068, .068]) * np.sqrt(np.clip(1 - ((z - .270) / .068).clip(0) ** 2, .02, 1))
        cx = .012 * np.sin((z + .3) * 4.2)
        ol = np.vstack([np.stack([cx + wd, -z], 1), np.stack([cx - wd, -z], 1)[::-1]])
        arm = slab(ol[::-1], .021, OAK, .006, "y", density).tf(RX(-90))
        arm.v[:, 1] += .518 + .030 * ((arm.v[:, 2] + .02) / .32) ** 2 * (arm.v[:, 2] > 0) * .35 - .012 * (arm.v[:, 2] < -.1) * ((-.1 - arm.v[:, 2]) / .2)
        arm.v[:, 0] = arm.v[:, 0] * sx + sx * .300
        if sx < 0:
            arm.flip()
        out.append(arm)
        out.append(rbox((.020, .046, .560), (sx * .290, .300, .005), OAK, .003, "z", "-z +z", density))
    out.append(rbox((.580, .050, .022), (0, .315, .288), OAK, .004, "x", "-x +x", density))
    out.append(rbox((.560, .046, .022), (0, .285, -.270), OAK, .004, "x", "-x +x", density))
    for y, dz in ((.40, -.272), (.545, -.292), (.700, -.352)):            # curved back rails
        x = np.linspace(-.282, .282, 15)
        c = np.stack([x, np.full(15, y), dz - .030 * (1 - (x / .282) ** 2)], 1)
        out.append(tube(c, np.full(15, .026 if y > .6 else .020), OAK, 12, density=density, flat=.34, caps=False))

    def seat(P):
        q = P.copy()
        u, v = P[..., 0] / .275, P[..., 2] / .285
        top = smoothstep(-.01, .03, P[..., 1])
        q[..., 1] += top * (.020 * (1 - u ** 2).clip(0) ** .5 * (1 - v ** 2).clip(0) ** .5 - .020 * np.exp(-(u ** 2 * 2.2 + (v + .15) ** 2 * 2)))
        q[..., 1] += top * (.0035 * noise3(P * 9 + 3, 3) + .0022 * noise3(P * [30, 0, 17] + 5, 4) + .0028 * np.sin(np.arctan2(u, v + .1) * 9 + 2 * noise3(P * 6, 2)) * smoothstep(.3, .8, np.hypot(u, v)))
        q[..., 2] += .006 * noise3(P * [8, 14, 0] + 2, 6) * smoothstep(.7, 1, v)
        return q
    out.append(softbox((.550, .100, .570), .038, "own:linen-flax", 12, (.004, .006, .008), density, "", seat).jitter_uv().at(0, .375, .008, rx=2.5))

    def back(P):
        q = P.copy()
        u, v = P[..., 0] / .27, P[..., 1] / .22
        f = smoothstep(-.02, .03, P[..., 2])
        q[..., 2] += f * (.018 * (1 - u ** 2).clip(0) ** .6 * (1 - .6 * v) + .004 * noise3(P * 8 + 1, 7) + .0025 * noise3(P * [16, 34, 0] + 2, 8))
        q[..., 1] += .005 * noise3(P * [9, 0, 6] + 4, 9) - .012 * (1 - u ** 2) * smoothstep(.5, 1, v)
        return q
    out.append(softbox((.540, .400, .110), .046, "own:linen-flax", 12, (.004, .006, .010), density, "", back).jitter_uv().tf(T(0, .605, -.232), RX(-15)))
    return merge(out)


def stool(r=.165, h=.43, density=1.2):
    """Round three-legged side table."""
    out = [slab(ellipse(r, r, 56), .024, OAK, .005, "y", density).tf(T(0, h - .012, 0), RX(-90))]
    for k in range(3):
        a = math.radians(90 + 120 * k)
        c, s = math.cos(a), math.sin(a)
        out.append(tube(spline([(c * r * .98, 0, s * r * .98), (c * r * .82, h * .5, s * r * .82), (c * r * .66, h - .022, s * r * .66)], 10), np.linspace(.0095, .0155, 10), OAK, 12, density=density))
    return merge(out)


def teapot(mat="own:tenmoku", density=1.4):
    """Side handled pot, 8 cm high. Origin under its centre, spout towards +X, handle towards +Z."""
    body = thrown([(.0, 0), (.036, 0), (.040, .003), (.058, .020), (.064, .040), (.055, .060), (.036, .070), (.031, .072), (.031, .070), (.030, .064)], mat, 40, 26, .006, .0004, 3, density)
    lid = thrown([(.0, .0725), (.033, .0725), (.035, .074), (.026, .080), (.010, .083), (.007, .085), (.006, .089), (.010, .094), (.009, .099), (.0, .101)][1:], mat, 32, 22, .004, 0, 5, density)
    sp = tube(spline([(.050, .034, 0), (.072, .044, 0), (.086, .060, 0), (.098, .070, 0)], 12), np.linspace(.013, .0062, 12), mat, 12, density=density)
    hn = tube(spline([(0, .046, .054), (0, .054, .085), (0, .064, .125), (0, .067, .142)], 14), np.interp(np.linspace(0, 1, 14), [0, .2, .85, 1], [.010, .0095, .0135, .012]), mat, 14, density=density)
    return merge(body, lid, sp, hn)


def bird(density=1.4):
    """Turned wooden bird, about 9 cm long, looking along +X with its head tilted up."""
    b = lathe(R._clean([(.0, -.050), (.006, -.047), (.014, -.036), (.022, -.018), (.027, .002), (.026, .018), (.019, .032), (.009, .040), (0, .042)]), "mat:walnut", 28, density=density)
    b.v = b.v * [1, 1, .92]
    h = sphere(.0185, OAK, 24, 14, density=density)
    k = lathe([(.0042, 0), (.0030, .006), (.0002, .013)], "own:oak-end", 10, density=.5)
    return merge(b.tf(T(0, .032, 0), RZ(-90 + 24)), h.at(.034, .064, 0), k.tf(T(.050, .067, 0), RZ(-84)),
                 lathe([(.012, 0), (.014, .002), (.012, .006), (.006, .012)], "mat:walnut", 18, density=.6))


POTS = {
    "bottle": [(0, .004), (.046, .004), (.050, 0), (.056, .004), (.078, .040), (.090, .085), (.084, .130), (.058, .172), (.034, .202), (.027, .228), (.028, .252), (.036, .270), (.0385, .273), (.036, .272), (.026, .250), (.022, .225)],
    "moon": [(0, .004), (.058, .004), (.062, 0), (.066, .004), (.108, .050), (.137, .115), (.140, .150), (.124, .205), (.086, .250), (.064, .262), (.062, .276), (.066, .282), (.062, .282), (.056, .270), (.056, .250)],
    "bowl": [(0, .006), (.024, .006), (.026, 0), (.030, .001), (.030, .008), (.046, .020), (.058, .042), (.062, .066), (.0635, .071), (.061, .071), (.058, .062), (.050, .036), (.030, .018), (0, .013)],
    "cup": [(0, .004), (.022, .004), (.024, 0), (.027, .002), (.032, .014), (.035, .045), (.036, .074), (.0365, .077), (.0345, .077), (.033, .070), (.031, .030), (.022, .010), (0, .008)],
    "bud": [(0, .002), (.022, 0), (.026, .003), (.035, .025), (.036, .045), (.024, .070), (.011, .090), (.0085, .115), (.011, .130), (.012, .131), (.010, .130), (.007, .112)],
    "jar": [(0, .003), (.040, .003), (.043, 0), (.047, .004), (.056, .040), (.057, .085), (.050, .118), (.040, .128), (.040, .136), (.043, .139), (.040, .139), (.036, .130), (.036, .118)],
    "floor": [(0, .006), (.080, .006), (.085, 0), (.092, .006), (.130, .080), (.155, .180), (.152, .270), (.112, .350), (.074, .382), (.066, .400), (.076, .418), (.080, .420), (.074, .419), (.060, .400), (.060, .380)],
}


# ---------------------------------------------------------------------------------------------------------------
# the room
# ---------------------------------------------------------------------------------------------------------------
def build():
    seed(41)
    room = Room(RID, OWN, gain=GAIN)
    books = json.loads((TEX / "books.json").read_text())
    H, L = TOP - F, ZF - ZB
    back, left = T(-X, F, ZB), T(-X, F, ZF) @ RY(90)
    right, front = T(X, F, ZB) @ RY(-90), T(X, F, ZF) @ RY(180)

    # floor, ceiling with oak beams ----------------------------------------------------------------------------
    room.add(oak_floor(-X, X, ZB, ZF, density=1.0))
    room.add(quad((-X, TOP, ZB), (X, TOP, ZB), (X, TOP, ZF), (-X, TOP, ZF), WALL, density=.75, uv_offset=(.3, .8)))
    for i in range(6):
        x = -X + (i + .5) * 2 * X / 6
        room.add(rbox((.062, .082, L), (x, TOP - .041, (ZB + ZF) / 2), OAK, .004, "z", "+y -z +z", .7))

    # back wall: oak slats from wall to wall --------------------------------------------------------------------
    room.add(slat_wall(2 * X, H, density=1.05).tf(back))
    room.add(quad((-X, F, ZB - .001), (X, F, ZB - .001), (X, TOP, ZB - .001), (-X, TOP, ZB - .001), OAK, density=.03))     # keeps daylight out of the hollow slats
    room.add(rbox((2 * X, .060, .027), (0, F + .030, ZB + .0135), OAK, .003, "x", "-z -y -x +x", .9))

    # left wall: limewash and the paper window ------------------------------------------------------------------
    jw, hd = .035, .045
    room.add(wall(L, H, WALL, [(ZF - WZ - jw, WY - hd, SH["w"] + 2 * jw, SH["h"] + 2 * hd)], density=.8).tf(left))
    room.add(shoji_window().tf(T(-X, F + WY, WZ), RY(90)))
    room.add(rbox((L, .060, .013), (L / 2, .030, .0065), OAK, .003, "x", "-z -y -x +x", .6).tf(left))
    vw, vh = 7.0, 10.5                                                   # garden behind the gap, only seen, never lighting
    for i in (2, 3):
        a = -14.5 + i * vw
        g = quad((a, -3.4, 0), (a + vw, -3.4, 0), (a + vw, -3.4 + vh, 0), (a, -3.4 + vh, 0), "own:garden", density=.03)
        g.uv = g.lm / np.array([vw, vh])
        if i % 2:
            g.uv[..., 0] = 1 - g.uv[..., 0]
        room.add(g.tf(T(-X - 5.0, 0, 1.0), RY(90)))

    # right wall: limewash with a niche, an ink painting and a sliding door --------------------------------------
    nz, ny, nw, nh, nd, nr = .20, .96, .54, .84, .17, .012                # niche: centre z, bottom above floor, size, lip
    dz, dw, dh = 2.72, .92, 2.06
    lx = lambda z: z - ZB
    room.add(wall(L, H, WALL, [(lx(nz) - nw / 2 - nr, ny - nr, nw + 2 * nr, nh + 2 * nr), (lx(dz) - dw / 2, 0, dw, dh)], density=.95, uv_offset=(.5, .2)).tf(right))
    lip = frame_rect(nw, nh, [(nr - nr * math.sin(a), -nr + nr * math.cos(a)) for a in np.linspace(0, np.pi / 2, 5)], WALL, density=1.2, smooth=80)
    a, b, c, d = -nw / 2, nw / 2, -nr, -nd
    y0, y1 = -nh / 2, nh / 2
    box = merge(quad((a, y0, d), (b, y0, d), (b, y1, d), (a, y1, d), WALL, density=1.1), quad((a, y0, c), (b, y0, c), (b, y0, d), (a, y0, d), WALL, density=1.2),
                quad((a, y1, d), (b, y1, d), (b, y1, c), (a, y1, c), WALL, density=1.1), quad((a, y0, c), (a, y0, d), (a, y1, d), (a, y1, c), WALL, density=1.1),
                quad((b, y0, d), (b, y0, c), (b, y1, c), (b, y1, d), WALL, density=1.1))
    room.add(merge(lip, box).tf(right, T(lx(nz), ny + nh / 2, 0)))
    room.add(thrown(POTS["moon"], "own:kohiki", 56, 40, .008, .0004, 11, 1.4, .010).at(X + .085, F + ny, nz + .035, ry=40))
    room.add(slim_frame(.40, .60, "own:ink-painting").tf(right, T(lx(1.20), 1.47, 0)))
    # door: six boards on a hidden track, sunk bronze pull
    leaf = [rbox((dw / 6 - .0008, dh, .030), (dw * (i + .5) / 6, dh / 2, -.050), OAK, .002, "y", "-z -y +y", .5) for i in range(6)]
    jambs = [rbox((.030, dh + .030, .10), (x, (dh + .030) / 2, -.038), OAK, .003, "y", "-z -y", .5) for x in (-.015, dw + .015)] + [rbox((dw, .030, .10), (dw / 2, dh + .015, -.038), OAK, .003, "x", "-z -x +x", .5)]
    pull = lathe([(.030, 0), (.0305, .0018), (.028, .0024), (.0255, .001), (.0245, -.004), (0, -.0045)], "own:bronze", 32, density=.6).tf(T(.075, .95, -.035), RX(90))
    sill = rbox((dw + .03, .02, .10), (dw / 2, -.006, -.050), OAK, .003, "x", "-y", .5)
    shut = quad((-.03, 0, -.068), (dw + .03, 0, -.068), (dw + .03, dh + .03, -.068), (-.03, dh + .03, -.068), OAK, density=.05)
    for g in leaf:
        g.uv = g.uv * [1, .45]                                           # long boards: stretch the grain rather than repeat it
    room.add(merge(leaf, jambs, pull, sill, shut).tf(right, T(lx(dz) - dw / 2, 0, 0)))
    for p, q in ((0, lx(dz) - dw / 2 - .03), (lx(dz) + dw / 2 + .03, L)):
        room.add(rbox((q - p, .060, .013), ((p + q) / 2, .030, .0065), OAK, .003, "x", "-z -y -x +x", .6).tf(right))

    # front wall, only seen in reflections: built-in oak cupboards beside plain limewash -------------------------
    room.add(wall(2 * X, H, WALL, density=.45).tf(front))
    n, cw, ch = 5, .60, 2.30
    for i in range(n):
        x = .30 + cw * (i + .5)
        g = rbox((cw - .004, ch - .08, .022), (x, .08 + (ch - .08) / 2, .06), OAK, .002, "y", "-z", .4)
        g.uv = g.uv * [.8, .42]
        room.add(g.tf(front))
        room.add(lathe([(.016, 0), (.0165, .0012), (.014, .0014), (.013, -.004), (0, -.0045)], "own:bronze", 20, density=.3).tf(front, T(x + (cw / 2 - .05) * (1 if i % 2 == 0 else -1), 1.02, .0712), RX(90)))
    room.add(rbox((n * cw + .036, .030, .085), (.30 + n * cw / 2, ch + .015, .0425), OAK, .002, "x", "-z", .4).tf(front))
    room.add(rbox((n * cw, .078, .04), (.30 + n * cw / 2, .039, .02), OAK, .002, "x", "-z -y", .3).tf(front))
    for x in (.291, .309 + n * cw):
        room.add(rbox((.018, ch, .085), (x, ch / 2, .0425), OAK, .002, "y", "-z -y +y", .4).tf(front))

    # bench with cushions, vase and branch, paper lantern --------------------------------------------------------
    bx, bz, bh = -1.935, -.372, .40
    room.add(bench(1.37, .385, bh).at(bx, F, bz))
    by = F + bh
    room.add(pad(.92, .355, .042, "own:linen-chalk", 2, 1.1).at(bx - .205, by, bz + .004, ry=.4))
    py = by + .040
    room.add(pillow(.48, .47, .21, "own:linen-flax", 3, 30, density=1.1).at(-2.36, py - .004, -.450, rx=-12.5, rz=2.5, ry=3))
    room.add(pillow(.42, .29, .15, "own:linen-ink", 8, 26, density=1.1).at(-2.055, py - .003, -.300, rx=-21, rz=-4, ry=-8))
    room.add(throw(.30, -.545, bz + .192, .19, by + .043).at(-1.80, 0, 0))
    vx, vz = -1.425, -.385
    room.add(thrown(POTS["bottle"], "own:kohiki", 56, 44, .012, .0004, 7, 1.5, .012).at(vx, by, vz, ry=70))
    neck = np.array([vx, by + .262, vz])
    free = lambda p: not np.any((p[:, 0] > -1.215) & (p[:, 2] > -.460) & (p[:, 1] < 1.11)) and p[:, 2].min() > ZB + .028
    room.add(enkianthus([
        ([neck - [.004, .16, 0], neck, (-1.405, .10, -.425), (-1.335, .34, -.490), (-1.180, .57, -.520), (-.960, .72, -.522), (-.745, .775, -.518)], .0056),
        ([neck - [-.006, .15, .004], neck + [-.006, 0, .004], (-1.470, .16, -.370), (-1.520, .42, -.345), (-1.500, .68, -.360), (-1.430, .88, -.400)], .0050),
        ([neck - [.0, .14, -.006], neck + [.006, 0, -.004], (-1.375, .12, -.440), (-1.250, .24, -.505), (-1.100, .31, -.520)], .0036),
    ], 9, .070, free))
    # on the window sill and below it
    room.add(thrown(POTS["bud"], "own:kohiki", 32, 26, .012, .0004, 41, 1.3, .004).tf(T(-X + .004, F + WY, 1.62), S(.80)))
    room.add(enkianthus([([(-X + .004, F + WY + .04, 1.62), (-X + .006, F + WY + .11, 1.622), (-X + .020, F + WY + .19, 1.60), (-X + .030, F + WY + .27, 1.55)], .0016)], 27, .07, lambda p: p[:, 0].min() > -X - .022))
    st = sphere(.021, "mat:river-stone", 22, 12, density=.8)
    st.v *= [1, .55, 1.35]
    room.add(st.at(-X + .006, F + WY + .0112, 1.50, ry=25))
    room.add(pad(.54, .54, .085, "own:linen-flax", 12, .8, skip="").at(-2.36, F, 1.72, ry=3), pad(.53, .53, .080, "own:linen-ink", 19, .8, skip="").at(-2.35, F + .088, 1.73, ry=-7))
    room.add(paper_lantern(.23, cord=TOP - .98 - .23 * .90 * math.cos(math.radians(15))).at(-1.93, .98, .10))

    # floating shelf --------------------------------------------------------------------------------------------
    sx0, sx1, sy = .86, 2.30, .555
    sz = -.455
    dp = sz - (ZB + .0008)                                               # runs through the slats to the backing
    room.add(rbox((sx1 - sx0, .028, dp), ((sx0 + sx1) / 2, sy - .014, sz - dp / 2), OAK, .003, "x", "-z", 1.3))
    cz = (sz + ZB + .0225) / 2                                           # middle of the shelf in front of the slats
    room.add(thrown(POTS["bowl"], "mat:celadon-glaze", 44, 30, .010, .0003, 5, 1.6, .006).tf(T(.965, sy, cz), S(.90)))
    x = 1.085                                                            # standing books, one leans
    for k, dd in ((3, .114), (1, .108), (0, .112), (6, .106), (9, .115), (7, .110), (4, .114)):
        b = books["books"][k]
        room.add(cloth_book(b, books["pages"], dd).at(x + b["w"] / 2, sy, sz - .004 - R.rng.uniform(0, .004), ry=R.rng.normal(0, .5)))
        x += b["w"] + R.rng.uniform(.0004, .0016)
    b = books["books"][8]
    an = math.radians(11)
    room.add(cloth_book(b, books["pages"], .110).tf(T(x + b["h"] * math.sin(an) + b["w"] / 2 * math.cos(an) + .001, sy + b["w"] / 2 * math.sin(an), sz - .006), RZ(math.degrees(an))))
    room.add(thrown(POTS["bud"], "own:tenmoku", 36, 30, .010, .0004, 9, 1.6, .004).at(1.445, sy, cz - .006))
    room.add(enkianthus([([(1.445, sy + .05, cz - .006), (1.447, sy + .13, cz - .006), (1.462, sy + .22, cz - .010), (1.500, sy + .315, cz - .016)], .0019)], 21, .075,
                        lambda p: p[:, 2].max() < -.456 and p[:, 2].min() > ZB + .026))
    y = sy                                                               # lying books with a bird on top
    for k, dx, rot in ((12, 0, 1.5), (10, .004, -2.5)):
        b = books["books"][k]
        room.add(cloth_book(b, books["pages"], .112).tf(T(1.735 + dx, y + b["w"] / 2, sz - .006), RY(rot), RZ(90), T(0, -b["h"] / 2, 0)))
        y += b["w"] + .0004
    room.add(bird().at(1.742, y, cz + .004, ry=148))
    room.add(thrown(POTS["jar"], "own:kohiki", 44, 30, .012, .0006, 15, 1.5, .008).at(1.945, sy, cz - .002))
    room.add(thrown(POTS["cup"], "own:tenmoku", 36, 26, .012, .0004, 17, 1.4, .004).at(2.090, sy, cz + .008))
    room.add(thrown(POTS["cup"], "own:kohiki", 36, 26, .014, .0004, 18, 1.4, .004).tf(T(2.180, sy, cz - .004), S(.94)))

    # right corner: standing paper lamp, big jar, chair and side table --------------------------------------------
    room.add(andon().at(2.36, F, -.30, ry=6))
    room.add(thrown(POTS["floor"], "own:tenmoku", 60, 44, .010, .0010, 23, 1.2, .010).at(1.86, F, -.34))
    room.add(lounge_chair().at(1.95, F, .80, ry=-58))
    room.add(stool().at(2.30, F, 1.52, ry=20))
    ty = F + .43
    room.add(teapot().at(2.29, ty, 1.49, ry=205))
    room.add(thrown(POTS["cup"], "own:kohiki", 36, 26, .014, .0004, 31, 1.4, .004).tf(T(2.215, ty, 1.60), S(.86)))
    room.add(wool_rug(2.36, 1.75, 0, 1.36))
    return room


def wool_rug(w, d, cx, cz):
    """Flat woven rug: soft waves, slightly uneven outline, turned hems on the long sides, fringe on the short ends."""
    nx, nz = 48, 36
    u, v = np.meshgrid(np.linspace(0, 1, nx + 1), np.linspace(0, 1, nz + 1), indexing="ij")
    x = (u - .5) * w + .006 * noise1(v * 5, 3) * (2 * u - 1)
    z = (.5 - v) * d + .006 * noise1(u * 6, 4) * (1 - 2 * v)
    e = np.minimum(np.minimum(u, 1 - u) * w, np.minimum(v, 1 - v) * d)
    y = .0085 * smoothstep(0, .010, e) + .0018 * (noise3(np.stack([x * 2.4, 0 * x, z * 2.4], -1), 8) + .4) * smoothstep(.03, .3, e) + .0006
    P = np.stack([x + cx, y + F, z + cz], -1)
    out = [grid(P, "own:wool", uv=np.stack([x, -z], -1), smooth=80, density=1.0)]
    rim = np.concatenate([P[:, 0], P[-1, 1:], P[::-1, -1][1:], P[0, ::-1][1:]])
    low = rim.copy()
    low[:, 1] = F
    out.append(grid(np.stack([low, rim], 1), "own:wool", smooth=60, density=.6))
    r = R.rng
    for sx, col in ((-1, 0), (1, nx)):
        for i in range(120):
            t = (i + .5 + r.uniform(-.2, .2)) / 120
            p = np.array([np.interp(t, v[col], P[col, :, k]) for k in range(3)])
            LL, a = r.uniform(.040, .055), r.normal(0, .25)
            q = np.array([p + [sx * LL * f * math.cos(a), 0, LL * f * math.sin(a)] for f in (0, .3, 1)])
            q[:, 1] = F + np.array([.0050, .0036, .0020])
            out.append(tube(q, np.array([.0022, .0030, .0017]), "own:wool", 4, density=.35, caps=False))
    return merge(out)


# ---------------------------------------------------------------------------------------------------------------
# light
# ---------------------------------------------------------------------------------------------------------------
def gap():
    """The opening beside the last screen: centre, direction into the room, width, height."""
    a = SH["x4"] + SH["panel"]
    return (-X - .15, F + WY + SH["h"] / 2, WZ - (a + SH["w"]) / 2), (1, 0, 0), SH["w"] - a, SH["h"]


def lights(rig):
    if rig == "day":
        rig_day([gap()], sky=1.25, tint=(.84, .96, 1.08), sun_dir=SUN, sun_strength=6.0, sun_color=(1.0, .90, .74), sun_angle=2.2)
        area((.5, 1.0, 3.6), (0, .35, -.6), (3.4, 1.7), .50, (.86, .97, 1.10))         # light from the unseen half of the house
    elif rig == "evening":
        rig_dusk([gap()], sky=.05)
        area((.2, 1.0, 3.6), (0, .3, -.6), (3.4, 1.7), .20, (1.0, .88, .74))
        area((0, 1.70, 1.5), (0, 0, 1.4), (3.0, 2.4), .17, (1.0, .87, .72))
    else:
        rig_glow()
    paper(rig)


def paper(rig):
    """The drawing of the sun on the shoji and the extra light of the paper lamps, added to the materials of roomlib."""
    for m in bpy.data.materials:
        em = next((n for n in m.node_tree.nodes if n.type == "EMISSION"), None) if m.use_nodes else None
        if em is None:
            continue
        N, L = m.node_tree.nodes.new, m.node_tree.links.new
        if m.name.startswith(PAPER) and rig == "day":
            uv, mp, t, mx = N("ShaderNodeUVMap"), N("ShaderNodeMapping"), N("ShaderNodeTexImage"), N("ShaderNodeMix")
            uv.uv_map = "UV0"
            mp.inputs["Scale"].default_value = (1 / SH["w"], 1 / SH["h"], 1)
            t.image, t.extension = R._img(TEX / "sunpaper.webp", True), "EXTEND"
            mx.data_type, mx.blend_type = "RGBA", "MULTIPLY"
            mx.inputs[0].default_value = 1
            src = em.inputs[0].links[0].from_socket
            L(uv.outputs[0], mp.inputs[0]); L(mp.outputs[0], t.inputs[0]); L(src, mx.inputs[6]); L(t.outputs[0], mx.inputs[7]); L(mx.outputs[2], em.inputs[0])
            boost(N, L, em, SH["scale"], BOOST["paper"])
        elif m.name.startswith((LAMP, ANDON)):
            boost(N, L, em, 1, BOOST["lamp"])



def boost(N, L, em, shown, k):
    """Emission as painted (times `shown`) for the camera and in mirrors, k times as much (rgb) as a source of light."""
    lp, a, mx, mu = N("ShaderNodeLightPath"), N("ShaderNodeMath"), N("ShaderNodeMix"), N("ShaderNodeMix")
    a.operation = "MAXIMUM"
    L(lp.outputs["Is Camera Ray"], a.inputs[0]); L(lp.outputs["Is Glossy Ray"], a.inputs[1])
    mx.data_type = mu.data_type = "RGBA"
    mx.clamp_factor = True
    mx.inputs[6].default_value, mx.inputs[7].default_value = (*np.multiply(k, shown), 1), (shown, shown, shown, 1)
    L(a.outputs[0], mx.inputs[0])
    mu.blend_type, mu.inputs[0].default_value = "MULTIPLY", 1
    src = em.inputs[0].links[0].from_socket
    L(src, mu.inputs[6]); L(mx.outputs[2], mu.inputs[7]); L(mu.outputs[2], em.inputs[0])


def calm(room, rig, sigma=4):
    """The limewash around the window lies so close to the bright paper that grain survives the denoiser, which takes it
    for texture. The light is soft there: average it over a centimetre before denoising."""
    q = room.g.v[np.maximum(room.g.f, 0)]
    on = (room.g.mat == R.mat_id(WALL)) & (np.abs(q[..., 0] + X).max(1) < .01)
    c, N = room.g.lm1[on] * room.size, room.size
    (x0, y0), (x1, y1) = np.floor(c.min((0, 1))).astype(int), np.ceil(c.max((0, 1))).astype(int)
    f = room.cache / f"lm-{rig}.npy"
    a = np.load(f)
    p = a[N - y1:N - y0, x0:x1].astype(np.float32)
    w = np.zeros(p.shape[:2], np.float32)                                # only these faces: other charts sit in the window hole
    for e in c:
        (a0, b0), (a1, b1) = np.floor(e.min(0)).astype(int), np.ceil(e.max(0)).astype(int)
        w[y1 - b1:y1 - b0, a0 - x0:a1 - x0] = 1
    w *= p[..., 3] > .5
    k = np.exp(-.5 * (np.arange(-3 * sigma, 3 * sigma + 1) / sigma) ** 2)

    def blur(x):
        for ax in (0, 1):
            x = np.apply_along_axis(lambda r: np.convolve(r, k, "full")[3 * sigma:-3 * sigma], ax, x)
        return x
    n = np.maximum(blur(w), 1e-6)
    lum = np.median(p[..., :3][w > 0].mean(-1))
    m = np.stack([blur(np.minimum(p[..., i], 12 * lum) * w) / n for i in range(3)], -1)
    p[..., :3] = np.where(w[..., None] > 0, m, p[..., :3])
    a[N - y1:N - y0, x0:x1] = p
    np.save(f, a)


def glow_map(room, rig):
    """roomlib's glow map, with the drawing of the sun laid over the paper at full lightmap resolution."""
    room.glow_map(rig)
    if rig != "day":
        return
    f = room.cache / f"glow-{rig}.npz"
    z = dict(np.load(f))
    val, N = z["value"].astype(np.float32), room.size
    a = np.load(TEX / "sunpaper.npy")
    for k in np.nonzero(room.g.mat == R.mat_id(PAPER))[0]:
        q, uv = room.g.lm1[k] * N - .5, room.g.uv[k]
        M, *_ = np.linalg.lstsq(np.column_stack([q, np.ones(4)]), uv, rcond=None)
        x0, y0 = np.floor(q.min(0)).astype(int).clip(0)
        x1, y1 = np.ceil(q.max(0)).astype(int).clip(0, N - 1)
        XX, YY = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        w = np.stack([XX, YY, np.ones_like(XX)], -1) @ M
        px = np.clip(w[..., 0] / SH["w"] * a.shape[1] - .5, 0, a.shape[1] - 1.001)
        py = np.clip((1 - w[..., 1] / SH["h"]) * a.shape[0] - .5, 0, a.shape[0] - 1.001)
        i, j = px.astype(int), py.astype(int)
        fx, fy = (px - i)[..., None], (py - j)[..., None]
        s = (a[j, i] * (1 - fx) + a[j, i + 1] * fx) * (1 - fy) + (a[j + 1, i] * (1 - fx) + a[j + 1, i + 1] * fx) * fy
        val[N - 1 - YY, XX] *= s
    z["value"] = val.astype(np.float16)
    np.savez_compressed(f, **z)


# ---------------------------------------------------------------------------------------------------------------
# thumbnail, views, stages
# ---------------------------------------------------------------------------------------------------------------
P_ = lambda n, x, z, t, k, v: (f"plants/{n}.glb", (x, None, z), t, k, v)
TANK = [
    ("hardscape/seiryu-a.glb", (-.17, None, -.02), 20, 1.0, "lod0"), ("hardscape/seiryu-b.glb", (-.02, None, .03), 200, .62, "lod0"),
    ("hardscape/seiryu-c.glb", (.24, None, -.01), 60, .85, "lod0"), ("hardscape/seiryu-b.glb", (-.33, None, .06), 80, .48, "lod0"), ("hardscape/seiryu-c.glb", (.10, None, .08), 160, .45, "lod0"),
] + [P_("dwarf-hairgrass", -.44 + .068 * i, -.13 + .02 * math.sin(i * 2.1), 50 * i, 1.0 + .12 * math.sin(i * 1.7), f"v{i % 3}") for i in range(14)
] + [P_("dwarf-hairgrass", -.42 + .07 * i, -.055 + .02 * math.cos(i * 1.9), 77 * i, .72, f"v{(i + 1) % 3}") for i in range(13)
] + [P_("dwarf-hairgrass", -.45 + .064 * i, .01 + .025 * math.sin(i * 2.7), 113 * i, .80 + .1 * math.sin(i), f"v{i % 3}") for i in range(15) if i not in (4, 5, 6, 7, 11)
] + [P_("monte-carlo", -.45 + .056 * i, .150 + .012 * math.sin(i * 2.3), 77 * i, 1.0, f"v{i % 3}") for i in range(17)
] + [P_("monte-carlo", -.44 + .060 * i, .095 + .016 * math.sin(i * 1.3), 31 * i, 1.0, f"v{(i + 2) % 3}") for i in range(15)
] + [P_("rotala-rotundifolia", x, -.15, t, k, v) for x, t, k, v in ((-.42, 0, 1.0, "v0"), (-.37, 80, .9, "v1"), (.37, 30, .95, "v2"), (.42, 140, 1.05, "v0"))
] + [("fish/rummynose-tetra.glb", (-.10 + .042 * i + .02 * math.sin(i * 3), .27 + .035 * math.sin(i * 2.1), .04 + .05 * math.cos(i * 1.7)), 180 + 10 * math.sin(i * 4), .046, None) for i in range(11)]


def stand():
    """Flush oak cabinet for the thumbnail, in place of the panelled one."""
    W, D, h = 1.06, .46, -F
    parts = [rbox((W, .030, D), (0, -.015, 0), OAK, .002, "x", ""), rbox((W - .06, .06, D - .05), (0, F + .03, 0), STEEL, .001, "x", "")]
    for sx in (-1, 1):
        parts.append(rbox((.022, h - .092, D), (sx * (W / 2 - .011), F + .06 + (h - .092) / 2, 0), OAK, .0015, "y", ""))
        parts.append(rbox((W / 2 - .0245, h - .098, .020), (sx * (W / 4 - .0105), F + .06 + (h - .092) / 2, D / 2 - .013), OAK, .0015, "y", ""))
    parts.append(rbox((W - .05, h - .1, D - .05), (0, F + .06 + (h - .1) / 2, -.005), STEEL, .001, "y", ""))
    return merge(parts)


VIEWS = {  # position, target, vertical fov, resolution
    "main": ((0, .45, 1.6), (0, .28, 0), 45, (1280, 800)),
    "app": ((0, .50, 2.6), (0, .22, 0), 30, (1280, 720)),
    "wide": ((0, .60, 3.0), (0, .30, -.3), 50, (1280, 800)),
    "left": ((1.7, .55, 1.9), (-1.6, .15, .15), 50, (1280, 800)),
    "right": ((-1.8, .55, 1.9), (1.6, .10, .1), 50, (1280, 800)),
    "bench": ((-1.05, .35, 1.25), (-1.75, .02, -.4), 45, (1100, 1100)),
    "vase": ((-.95, .25, .55), (-1.35, .10, -.45), 45, (1000, 1100)),
    "shelf": ((1.35, .70, .55), (1.55, .62, -.5), 40, (1280, 760)),
    "window": ((.9, .5, 1.5), (-2.75, .45, .9), 55, (1200, 1000)),
    "gap": ((-.4, .4, 1.0), (-2.75, .35, .05), 45, (900, 1000)),
    "lantern": ((-.8, .7, 1.3), (-1.93, .95, .1), 40, (900, 1000)),
    "chair": ((.75, .35, 1.9), (2.05, -.30, .75), 45, (1100, 1000)),
    "corner": ((.9, .3, 1.0), (2.2, -.25, -.35), 45, (1100, 1000)),
    "rwall": ((-.2, .55, 1.3), (2.75, .55, .75), 50, (1200, 900)),
    "tea": ((1.6, .15, 2.15), (2.28, -.30, 1.52), 38, (1000, 900)),
    "floor": ((-.3, .35, 2.8), (.2, -.75, .9), 45, (1100, 900)),
    "front": ((0, .6, -.2), (.3, .4, 4), 70, (1280, 800)),
}
EXPOSURE = {"day": .75, "evening": 1.1, "glow": 0.0}
INFO = {
    "id": RID, "name": "Oak house",
    "description": "White oak slats, paper screens with morning light, a low bench with linen cushions and a few handmade pots.",
    "sunDirection": [round(c / math.sqrt(sum(q * q for q in SUN)), 3) for c in SUN], "keyColour": "#f6ecdc", "standSuggestion": "oak",
}
CLEAR = ((-1.2, 1.2), (-.735, 1.1), (-.45, 2.6))


def faces():
    """Debug look: everything grey, faces seen from behind glow red. The app culls back faces."""
    m = bpy.data.materials.new("faces")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    g, d, e, x, o = N("ShaderNodeNewGeometry"), N("ShaderNodeBsdfDiffuse"), N("ShaderNodeEmission"), N("ShaderNodeMixShader"), N("ShaderNodeOutputMaterial")
    e.inputs[0].default_value = (4, 0, 0, 1)
    L(g.outputs["Backfacing"], x.inputs[0]); L(d.outputs[0], x.inputs[1]); L(e.outputs[0], x.inputs[2]); L(x.outputs[0], o.inputs[0])
    for ob in bpy.data.objects:
        if ob.type == "MESH" and not ob.name.startswith(("own:washi", "own:garden", "own:window", "own:leaf")):
            ob.data.materials.clear()
            ob.data.materials.append(m)


def main():
    a = argv()
    stages = set(a.get("stage", "preview").split(","))
    if "all" in stages:
        stages |= {"bake", "export", "env", "thumb", "check"}
    check = lambda: check_glb(ROOT / f"public/assets/rooms/{RID}/room.glb", CLEAR)
    if stages == {"check"}:
        return check()
    room = build().finish(pack=bool(stages & {"bake", "post", "export"}), start=float(a["start"]) if "start" in a else None)
    v = room.g.v[np.unique(room.g.f[room.g.f >= 0])]
    bad = np.all([(v[:, k] > CLEAR[k][0]) & (v[:, k] < CLEAR[k][1]) for k in range(3)], axis=0)
    print("[clear box] vertices inside:", int(bad.sum()), v[bad][:3].round(3).tolist())
    rigs = a.get("rig", "day,evening,glow").split(",")
    if stages & {"preview", "faces"}:
        for rig in rigs:
            room.scene(rig)
            lights(rig)
            if "faces" in stages:
                faces()
            setup_cycles(int(a.get("samples", 160)))
            for n in a.get("views", "main").split(","):
                pos, tgt, fov, res = VIEWS[n]
                k = float(a.get("scale", 1))
                render(room.renders / f"{n}-{'faces' if 'faces' in stages else rig}.png", pos, tgt, fov, (int(res[0] * k), int(res[1] * k)), float(a.get("exposure", EXPOSURE[rig])) + math.log2(GAIN[rig]))
    if stages & {"bake", "post"}:
        for rig in rigs:
            if "bake" in stages:
                bake(room, rig, lambda: lights(rig), int(a.get("samples", 768)))
                calm(room, rig)
            glow_map(room, rig)
            probe(room, rig, OAK, (-9, .15, -.60), (9, 1.2, -.57))
            probe(room, rig, "own:wool", (-2, -1, .4), (2, -.7, 3))
            probe(room, rig, WALL, (2.7, -.5, -.5), (2.9, 1.6, 2))
        post(room, "lightmaps", json.dumps({r: GAIN[r] for r in rigs}))
    if "export" in stages:
        export_glb(room)
        (room.out / "room.json").write_text(json.dumps(INFO, indent=2) + "\n")
    if "env" in stages:
        for rig in [r for r in rigs if r != "glow"]:
            room.scene(rig)
            lights(rig)
            setup_cycles(int(a.get("samples", 768)))
            panorama(room.cache / f"env-{rig}.npy")
        post(room, "panoramas", json.dumps({r: GAIN[r] for r in rigs if r != "glow"}))
    if "thumb" in stages:
        room.scene("day")
        lights("day")
        placeholder_tank(OWN, OAK, OAK, GAIN["day"], lamp=24, layout=TANK)
        bpy.data.objects.remove(bpy.data.objects["tank " + OAK])
        g = stand()
        corner_normals(g)
        for i in np.unique(g.mat):
            m = Material(R.MATS[i], **OWN.get(R.MATS[i], {}))
            ob, _ = to_object(g, "stand " + m.name, g.mat == i)
            ob.data.materials.append(cycles_material(m, ""))
        setup_cycles(int(a.get("samples", 512)))
        k = float(a.get("scale", 1))
        render(room.renders / "thumb.png", (.30, .55, 2.85), (-.10, .14, -.1), 44, (int(1280 * k), int(800 * k)), float(a.get("exposure", EXPOSURE["day"] + .35)))
        im = bpy.data.images.load(str(room.renders / "thumb.png"))
        im.scale(640, 400)
        im.file_format = "WEBP"
        im.save(filepath=str(room.out / "thumb.webp"), quality=90)
    if "check" in stages:
        check()


if __name__ == "__main__":
    main()
