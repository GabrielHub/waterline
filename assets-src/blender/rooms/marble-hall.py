"""The marble hall: a calm classical gallery in daylight. Built with roomlib, see ROOMLIB.md.

node slot.mjs --limit 480 -- blender --background --factory-startup --python rooms/marble-hall.py -- --stage preview --rig day --views main,left
stages: geo, facing, preview, bake, post, export, env, thumb, check; several with commas run in one process. Run marble-hall_textures.py once before.
Whole delivery, in two jobs because of the time limit of the queue: --stage bake,export,env,thumb,check   then   --stage post"""
import json, math, subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import roomlib as R
from roomlib import *

ID = "marble-hall"
TEX = ROOT / f"assets-src/renders/{ID}/tex"
CAR, NERO, TRAV, PLA = "mat:carrara-marble", "mat:nero-marquina-marble", "mat:travertine", "own:plaster"
SLAB_A, SLAB_B, TRIM, BRONZE, STEEL = "own:slab-a", "own:slab-b", "own:bronze-trim", "own:bronze-patina", "own:window-steel"
SW, SH = 1.5, 2.25                                       # size of one scanned slab in metres
X, ZB, ZF, F, TOP = 3.0, -.6, 4.8, FLOOR, 2.95           # half width, back, front, floor, ceiling
Y_SK, Y_MAIN, Y_FR = .180, 2.30, 2.86                    # heights above the floor: skirting, main slab course, frieze course
Y_ENT = 3.07                                             # top of the marble entablature
WIN = [.45, 2.25, 4.05]                                  # centres (z) of the arched windows in the left wall
WR, WY, WS = .58, .30, 1.80                              # window radius, sill above the floor, sill to springing
REV = .30                                                # depth of the window reveals
NX, NR, NY, NS = 1.52, .37, .205, 1.79                   # niche: centre x, radius, floor and springing above the floor
PIL, PW, PD = .92, .24, .055                             # pilasters: centre x, width, projection
VX, VZ = -1.60, -.31                                     # floor vase
BENCH = 1.35                                             # bench centre z, against the right wall
GAIN = {"day": 3.1, "evening": 1.1, "glow": 1.0}
WARM = (1.0, .80, .56)           # paler than in the study: white marble all round multiplies the tint
SUN = np.array([-1, .80, .34])

OWN = {
    SLAB_A: dict(albedo=TEX / "slab-a.webp", rough=.15),
    SLAB_B: dict(albedo=TEX / "slab-b.webp", rough=.15),
    TRIM: dict(albedo=TEX / "trim.webp", orm=TEX / "trim-orm.webp", tile=.4, metal=1),
    BRONZE: dict(albedo=TEX / "patina.webp", orm=TEX / "patina-orm.webp", normal=TEX / "patina-normal.webp", metal=1, nscale=.5),
    PLA: dict(albedo=TEX / "plaster.webp", normal=TEX / "plaster-normal.webp", tile=1.5, rough=.9, nscale=.22),
    STEEL: dict(color="#1b1a18", rough=.42),
    "own:boucle": dict(albedo=TEX / "boucle.webp", normal=TEX / "boucle-normal.webp", tile=.22, rough=.96, sheen=(.10, .09, .075)),
    "own:stoneware": dict(albedo=TEX / "stoneware.webp", orm=TEX / "stoneware-orm.webp", normal=TEX / "stoneware-normal.webp", nscale=.7),
    "own:alabaster": dict(albedo=TEX / "alabaster.webp", tile=.45, rough=.32, glow={"evening": (7.4, 5.6, 3.6)}, light=True),
    "own:grout": dict(color="#a08f79", rough=.95),
    "own:mortar": dict(color="#bdb9b1", rough=.9),
    "own:twig": dict(color="#4b392c", rough=.82),
    "own:bud": dict(color="#8b7f62", rough=.88),
    "own:door-paint": dict(color="#6f6c60", rough=.5),
    "own:cloth-rust": dict(color="#7d3f28", rough=.85),
    "own:cloth-ink": dict(color="#24292e", rough=.8),
    "own:paper": dict(color="#dcd3bf", rough=.9),
    "own:downlight": dict(color="#f3ead9", rough=.5, bake=False, shadow=False, glow={"evening": (8, 6.2, 4.2)}),
    "own:courtyard": dict(albedo=TEX / "view.webp", rough=1, bake=False, shadow=False, unlit=True, glow={"day": 6.6, "evening": (.24, .36, .66), "glow": 0}),
    "own:window-glass": dict(color="#dfe8e4", rough=.02, alpha=.10, glass=True, bake=False),
}


# ---------------------------------------------------------------------------------------------------------------
# stone cladding, all in the wall frame of roomlib: x to the right, y up, +Z into the room
# ---------------------------------------------------------------------------------------------------------------
def pointing(x0, y0, x1, y1, z=.0186):
    """Fine mortar 1.4 mm behind the face. Without it the joints of the cladding look like black slits. The strips are only
    as wide as the open joint: a wider one would bake its hidden, dark part into the few texels it has."""
    return quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), "own:mortar", density=.8)


def slab(w, h, tex, u0=0.0, v0=0.0, flip=False, density=1.0):
    """One sawn slab with eased edges, front at z = 0. u0, v0: where it was cut from the scan, in metres."""
    g = rbox((w, h, .02), (w / 2, h / 2, -.01), tex, .0010, "y", "-z", density)
    p = g.v[np.maximum(g.f, 0)]
    s = w - p[..., 0] if flip else p[..., 0]
    g.uv = np.stack([(s + u0) / SW, (p[..., 1] + v0) / SH], -1)
    return g


def stile(w, h, along="y", density=1.0):
    """Narrow frame piece of the cladding, cut lengthwise from a random place of a slab."""
    g = rbox((w, h, .02), (w / 2, h / 2, -.01), SLAB_B, .0014, "y", "-z", density)
    p = g.v[np.maximum(g.f, 0)]
    a, b = (p[..., 0], p[..., 1]) if along == "y" else (p[..., 1], p[..., 0])
    g.uv = np.stack([(a + R.rng.uniform(0, SW)) / SW, (b + R.rng.uniform(0, .1)) / SH], -1)
    return g


def trim_frame(w, h, density=.8):
    """Slender bronze angle that covers the joint between a frame and its field."""
    p = [(.0045, .018), (.0045, .0232), (.0036, .0242), (-.0052, .0242), (-.0062, .0232), (-.0062, .011)]
    return frame_rect(w, h, p, TRIM, density=density, smooth=30)


def bay(w, h, n=1, tex=SLAB_A, u0=.1, v0=.0, st=.095, rail=.095, flip=False, density=1.0):
    """Framed bay of marble cladding: Carrara stiles and rails, a bronze line, and n book-matched slabs set back 8 mm."""
    j = .0012                                            # half joint
    out = []
    for x0 in (0, w - st):
        out.append(stile(st - 2 * j, h - 2 * j, "y", density).at(x0 + j, j, .020))
    ow, oh = w - 2 * st, h - 2 * rail
    for y0 in (0, h - rail):
        out.append(stile(ow - 2 * j, rail - 2 * j, "x", density).at(st + j, y0 + j, .020))
    sw = ow / n
    for i in range(n):
        out.append(slab(sw - j, oh, tex, u0, v0, flip=bool((i + 1 + flip) % 2) if n > 1 else flip, density=density).at(st + i * sw + j / 2, rail, .012))
    out.append(trim_frame(ow, oh, density).at(w / 2, h / 2, 0))
    e = j + .0001
    out += [pointing(-e, 0, e, h), pointing(0, -e, w, e)] + [pointing(x - e, y, x + e, y + rail) for x in (st, w - st) for y in (0, h - rail)]
    out += [pointing(st + i * sw - j / 2, rail, st + i * sw + j / 2, h - rail, .0112) for i in range(1, n)]
    return merge(out)


def arch_wall(w, h, holes, mat, density=1.0, seg=20, uv_offset=(0, 0)):
    """Flat wall with round-headed openings [(centre x, bottom, springing height, radius)], one lightmap chart."""
    ch, part, out = R._new("chart"), R._new("part"), []

    def add(P):
        P = np.concatenate([np.asarray(P, float), np.zeros(np.shape(P)[:2] + (1,))], -1)
        g = grid(P, mat, uv=P[..., :2] + np.asarray(uv_offset), lm=P[..., :2], density=density)
        g.ch[:], g.part[:] = ch, part
        out.append(g)
    box = lambda x0, y0, x1, y1: add([[(x0, y0), (x0, y1)], [(x1, y0), (x1, y1)]]) if x1 - x0 > 1e-6 and y1 - y0 > 1e-6 else None
    x = 0
    for cx, y0, ys, r in sorted(holes):
        for a, b in ((0, y0), (y0, ys), (ys, h)):
            box(x, a, cx - r, b)
        box(cx - r, 0, cx + r, y0)
        a = np.linspace(np.pi, 0, seg + 1)
        add([[(cx + r * math.cos(t), ys + r * math.sin(t)), (cx + r * math.cos(t), h)] for t in a])
        x = cx + r
    box(x, 0, w, h)
    return merge(out)


def arch_path(r, hs, seg=20, y0=0.0):
    """Outline of a round-headed opening, walked so that profiles stand outwards with up = +Z."""
    a = np.linspace(0, np.pi, seg + 1)
    return [(r, y0, 0)] + [(r * math.cos(t), hs + r * math.sin(t), 0) for t in a] + [(-r, y0, 0)]


def arch_sweep(r, hs, profile, mat, seg=20, y0=0.0, density=1.0, smooth=38):
    return sweep(arch_path(r, hs, seg, y0), profile, mat, up=(0, 0, 1), curved=True, density=density, smooth=smooth)


def rect_grid(P, mat, ch, part, density, smooth=45):
    P = np.asarray(P, float)
    g = grid(P, mat, uv=P[..., :2], lm=P[..., :2], density=density, smooth=smooth)
    g.ch[:], g.part[:] = ch, part
    return g


def fluted_shaft(w, y0, y1, depth, mat, n=7, margin=.013, density=1.3):
    """Shaft of a pilaster: stopped flutes with spherical ends and softly rounded arrises, flat fillets between them."""
    p = (w - 2 * margin) / n
    r, b = p * .355, .0011
    Rr = r + b
    ch, part, out = R._new("chart"), R._new("part"), []
    flat = lambda x0, x1, a, c: out.append(rect_grid([[(x0, a, depth), (x0, c, depth)], [(x1, a, depth), (x1, c, depth)]], mat, ch, part, density))
    ya, yb = y0 + .045 + Rr, y1 - .045 - Rr
    e = Rr + .010
    ac = math.atan2(e, p / 2)
    d = .16
    a = np.r_[np.pi, np.linspace(np.pi - d, d, 9), 0]
    a[[3, 7]] = np.pi - ac, ac                           # the corners of the cell
    ang = a[::-1]                                        # flute and plate share every rim vertex, or hairline cracks show
    flat(margin, w - margin, y0, ya - e)
    flat(margin, w - margin, yb + e, y1)
    for x0, x1 in ((.0018, margin), (w - margin, w - .0018)):
        flat(x0, x1, y0, y1)
    for i in range(n):
        c = margin + p * (i + .5)
        for y, s in ((ya, -1), (yb, 1)):
            t = np.minimum(p / 2 / np.maximum(np.abs(np.cos(ang)), 1e-9), e / np.maximum(np.sin(ang), 1e-9))
            inner = np.stack([c + Rr * np.cos(ang), y + s * Rr * np.sin(ang), np.full(len(ang), depth)], 1)
            outer = np.stack([c + t * np.cos(ang), y + s * t * np.sin(ang), np.full(len(ang), depth)], 1)
            P = np.stack([inner, outer] if s > 0 else [outer, inner], 1)[::-1]
            out.append(rect_grid(P, mat, ch, part, density))
        flat(c - p / 2, c - Rr, ya, yb)
        flat(c + Rr, c + p / 2, ya, yb)
        rho = np.r_[Rr, np.full(9, r), Rr]
        el = np.r_[np.pi / 2, np.linspace(np.pi / 2 - d, 0, 5)]
        rows = [(ya, -1, q, k == 0) for k, q in enumerate(el)] + [(yb, 1, q, k == 5) for k, q in enumerate(el[::-1])]
        P = np.zeros((11, len(rows), 3))
        for j, (y, s, q, rim) in enumerate(rows):
            rr = np.full(11, Rr) if rim else rho
            P[:, j, 0] = c + rr * np.cos(a)
            P[:, j, 1] = y + s * rr * np.sin(a) * math.sin(q)
            P[:, j, 2] = depth - np.where((np.arange(11) % 10 == 0) | rim, 0, rr * np.sin(a) * math.cos(q) * .92 + .0004)
        out.append(grid(P, mat, uv=P[..., :2], smooth=70, density=density))
    for x0, s in ((0, -1), (w, 1)):                      # eased corners and returns
        P = np.array([[(x0, y, 0) for y in (y0, y1)], [(x0, y, depth - .0018) for y in (y0, y1)], [(x0 - s * .0018, y, depth) for y in (y0, y1)]])
        out.append(grid(P, mat, uv=np.stack([P[..., 2] + P[..., 0], P[..., 1]], -1), smooth=60, density=density, flip=s > 0))
    return merge(out)


def order(w, h, depth, density=1.2):
    """Marble pilaster: black plinth, Attic base, fluted shaft, bronze astragal, Tuscan capital. Origin bottom left."""
    out = [rbox((w + .056, Y_SK + .004, depth + .036), (w / 2, (Y_SK + .004) / 2, (depth + .036) / 2), NERO, .002, "y", "-z -y", density)]
    U = lambda y: [(0, y, 0), (0, y, depth), (w, y, depth), (w, y, 0)]
    base = _clean([(.020, 0)] + arc_pts(.012, .0165, .0150, -78, 78, 7) + [(.012, .034), (.012, .038)] + quarter((.011, .039), (.005, .050), False, 4) + [(.007, .060), (.012, .063), (.012, .067)]
                  + arc_pts(.006, .0765, .0085, -75, 75, 6) + [(.006, .087), (.006, .091)] + quarter((.005, .092), (0, .104), False, 4)[::1])
    y = Y_SK + .004
    out.append(sweep(U(y), base, CAR, density=density))
    y0, y1 = y + .104, h - .215
    out.append(fluted_shaft(w, y0, y1, depth, CAR, density=density * 1.1))
    out.append(sweep(U(y1), _clean([(0, 0), (.0045, .0005)] + arc_pts(.0045, .0075, .0065, -80, 80, 6) + [(.0045, .0145), (0, .015)]), TRIM, density=density))
    cap = _clean([(0, .015), (0, .085), (.006, .086), (.006, .093), (.010, .094), (.010, .101)] + quarter((.011, .102), (.036, .134), True, 7) + [(.037, .137), (.034, .139), (.044, .141), (.044, .186)] + ogee((.045, .187), (.053, .200), 6) + [(.054, .202), (.054, .215)])
    out.append(sweep(U(y1), cap, CAR, density=density))
    return merge(out)


_clean = R._clean


def niche(r, hs, mat=PLA, seg=28, density=1.4):
    """Half round niche with a quarter sphere head. Origin at the centre of its floor in the wall plane."""
    th = np.linspace(np.pi, 0, seg + 1)
    ph = np.linspace(0, np.pi / 2, 12)
    rows = [(0, 0.0), (hs * .5, 0.0)] + [(hs, a) for a in ph]
    P = np.array([[(r * math.cos(t) * math.cos(a), y + r * math.sin(a), -r * math.sin(t) * math.cos(a)) for y, a in rows] for t in th])
    # chart: unroll the drum, let the head shrink a little less than it really does
    s = (np.pi - th) * r
    k = np.array([1, 1] + [max(math.cos(a), .18) for a in ph])
    v = np.r_[0, hs * .5, hs + ph * r]
    lm = np.stack([(s[:, None] - np.pi * r / 2) * k[None] + np.pi * r / 2, np.broadcast_to(v, (seg + 1, len(v)))], -1)
    uv = np.stack(np.broadcast_arrays(s[:, None], v[None]), -1)
    shell = grid(P, mat, uv=uv, lm=lm, smooth=80, density=density)
    floor = polygon([(r * 1.0 * math.cos(t), 0, -r * math.sin(t)) for t in np.linspace(0, np.pi, seg + 1)], CAR, (0, 1, 0), density)
    return merge(shell, floor)


# ---------------------------------------------------------------------------------------------------------------
# windows
# ---------------------------------------------------------------------------------------------------------------
def steel_window(density=1.0):
    """Arched steel window with a pair of casements, transom, fanlight and cremone bolt. Origin at the middle of the sill,
    wall face at z = 0, glass near the back of the reveal."""
    r, hs = WR, WS
    out = []
    zf = -REV + .055
    path = np.array(arch_path(r, hs, 24))[::-1]          # reveal, seen from inside
    P = np.stack([path + [0, 0, 0], path + [0, 0, -REV - .02]], 1)
    out.append(grid(P, PLA, smooth=50, density=density, swap_uv=True, flip=True))
    a = .085                                             # marble architrave
    prof = _clean([(a, -.005), (a, .017), (a - .002, .020), (a - .013, .020)] + arc_pts(a - .017, .0195, .0035, 0, -180, 4) + [(a - .022, .016), (.022, .013)] + arc_pts(.016, .0125, .005, 0, 180, 6) + [(.010, .010), (.002, .010), (0, .008), (0, -.03)])
    out.append(arch_sweep(r - .002, hs, prof, CAR, 24, density=density))
    out.append(rbox((2 * (r + a) + .05, .038, REV + .075), (0, -.019, -(REV - .075) / 2 + .0), CAR, .006, "x", "-z", density))
    out.append(rbox((2 * (r + a) - .02, .050, .016), (0, -.065, .008), CAR, .003, "x", "-z", density))      # apron under the sill
    # outer frame
    fw = .034
    out.append(arch_sweep(r - fw, hs, [(fw, .028), (.004, .028), (.0, .025), (0, -.012), (fw, -.012)], STEEL, 24, density=density, y0=0).at(0, 0, zf))
    out.append(rbox((2 * r, .042, .046), (0, .021, zf + .006), STEEL, .002, "x", "-y -x +x", density))
    out.append(rbox((2 * (r - fw), .046, .048), (0, hs, zf + .008), STEEL, .002, "x", "-x +x", density))      # transom
    # casements
    y0, y1 = .046, hs - .026
    lw = r - fw - .004
    st, gb = .030, .017
    for s in (-1, 1):
        c = s * (lw / 2 + .002)
        for e in (-1, 1):
            out.append(rbox((st, y1 - y0, .034), (c + e * (lw - st) / 2, (y0 + y1) / 2, zf + .014), STEEL, .0025, "y", "", density))
        for yy in (y0 + st / 2 + .006, y1 - st / 2):
            out.append(rbox((lw - 2 * st, st + (.012 if yy < 1 else 0), .034), (c, yy, zf + .014), STEEL, .0025, "x", "-x +x", density))
        gy0, gy1 = y0 + st + .012, y1 - st
        out.append(rbox((gb, gy1 - gy0, .028), (c, (gy0 + gy1) / 2, zf + .012), STEEL, .005, "y", "-y +y", density))
        for k in range(1, 4):
            y = gy0 + (gy1 - gy0) * k / 4
            for e in (-1, 1):
                ww = (lw - 2 * st - gb) / 2
                out.append(rbox((ww, gb, .028), (c + e * (ww + gb) / 2, y, zf + .012), STEEL, .005, "x", "-x +x", density))
        for y in (.24, hs / 2, hs - .24):                # butt hinges
            out.append(tube([(s * (r - fw + .001), y - .035, zf + .034), (s * (r - fw + .001), y + .035, zf + .034)], .0055, STEEL, 8, density=.6))
        out.append(quad((c - lw / 2 + .01, y0, zf + .008), (c + lw / 2 - .01, y0, zf + .008), (c + lw / 2 - .01, y1, zf + .008), (c - lw / 2 + .01, y1, zf + .008), "own:window-glass", density=.1))
    # fanlight: hub and three spokes
    rg, hub = r - fw, .20
    y = hs + .023
    for deg in (45, 90, 135):
        t = math.radians(deg)
        L = rg - hub + .01
        out.append(rbox((gb, L, .028), (0, hub + L / 2 - .004, 0), STEEL, .005, "y", "-y +y", density).tf(T(0, hs, zf + .012), RZ(deg - 90)))
    a = np.linspace(0, np.pi, 17)
    out.append(sweep([(hub * math.cos(t), hs + hub * math.sin(t), zf + .012) for t in a], [(gb / 2, -.014), (gb / 2, .009), (.0035, .014), (-.0035, .014), (-gb / 2, .009), (-gb / 2, -.014)], STEEL, up=(0, 0, 1), curved=True, density=density))
    out.append(polygon([(rg * math.cos(t), hs + rg * math.sin(t), zf + .008) for t in np.linspace(0, np.pi, 21)], "own:window-glass", (0, 0, 1), .1))
    # cremone bolt in bronze
    zb = zf + .031 + .010
    out.append(tube([(.0, .055, zb), (.0, hs - .03, zb)], .0052, TRIM, 8, density=.8))
    for yy in (.13, .52, 1.32, hs - .12):
        out.append(rbox((.030, .020, .020), (0, yy, zb - .001), TRIM, .003, "y", "-z", .7))
    hy = .92
    out.append(rbox((.034, .120, .026), (0, hy, zb), TRIM, .005, "y", "-z", .9))
    out.append(lathe(_clean([(.011, 0), (.011, .006), (.0075, .009), (.0075, .022), (0, .023)]), TRIM, 14, density=.8).tf(T(0, hy, zb + .012), RX(90)))
    out.append(tube(spline([(0, hy, zb + .030), (.012, hy - .004, zb + .036), (.050, hy - .010, zb + .037), (.090, hy - .006, zb + .034)], 9), np.array([.0062, .0066, .0062, .0058, .0056, .0058, .0062, .0068, .0055]), TRIM, 10, density=.9))
    return merge(out)


# ---------------------------------------------------------------------------------------------------------------
# floor
# ---------------------------------------------------------------------------------------------------------------
def octagon_floor(x0, x1, z0, z1, pitch, cut, y=FLOOR, main=TRAV, inset=NERO, grout="own:grout", gap=.0024, bevel=.0013, density=1.0):
    """Honed slabs with clipped corners and small black insets on the diagonal, each cut from another part of the block."""
    r, ch = R.rng, R._new("chart")
    out = []

    def tile(poly, mat, c):
        poly = np.asarray(poly, float)                   # counter-clockwise seen from above in (x, -z)
        q = poly - poly.mean(0)
        L = np.linalg.norm(q, axis=1).mean()
        top = poly.mean(0) + q * (1 - (gap / 2 + bevel) / L * 1.05)
        rim = poly.mean(0) + q * (1 - (gap / 2) / L * 1.05)
        h = r.uniform(-.00025, .00025)
        n = len(poly)
        a = r.choice([0, 0, 0, 180]) + r.normal(0, .8)
        off, M = r.uniform(0, 4, 2), RY(a)
        V = np.vstack([np.c_[top[:, 0], np.full(n, y + h), top[:, 1]], np.c_[rim[:, 0], np.full(n, y + h - bevel), rim[:, 1]]])
        V[:, 1] += (V[:, 0] - poly[:, 0].mean()) * r.normal(0, .0004) + (V[:, 2] - poly[:, 1].mean()) * r.normal(0, .0004)
        f = [[0, k, k + 1, k + 2 if k + 2 < n else -1] for k in range(1, n - 1, 2)] + [[k, n + k, n + (k + 1) % n, (k + 1) % n] for k in range(n)]
        f = np.array(f)
        P = V[np.maximum(f, 0)]
        uv = (P - [c[0], 0, c[1]]) @ M[:3, :3].T
        uv = np.stack([uv[..., 2], uv[..., 0]], -1)[..., ::-1] if mat != TRAV else np.stack([uv[..., 0], -uv[..., 2]], -1)
        out.append(Geo(V, f, uv + off, np.stack([P[..., 0] - X0, Z1 - P[..., 2]], -1), ch, mat, 50, density))
    X0, Z1 = -X, ZF
    nx, nz = round((x1 - x0) / pitch), round((z1 - z0) / pitch)
    ccw = lambda p: p if sum(p[i - 1][0] * -p[i][1] + p[i][0] * p[i - 1][1] for i in range(len(p))) > 0 else p[::-1]
    for i in range(nx):
        for j in range(nz):
            a, b, c, d = x0 + i * pitch, x0 + (i + 1) * pitch, z0 + j * pitch, z0 + (j + 1) * pitch
            p = [(a + cut, c), (b - cut, c), (b, c + cut), (b, d - cut), (b - cut, d), (a + cut, d), (a, d - cut), (a, c + cut)]
            tile(ccw(p), main, ((a + b) / 2, (c + d) / 2))
    for i in range(nx + 1):
        for j in range(nz + 1):
            cx, cz = x0 + i * pitch, z0 + j * pitch
            p = [(cx + cut * a, cz + cut * b) for a, b in ((1, 0), (0, 1), (-1, 0), (0, -1))]
            p = [(min(max(a, x0), x1), min(max(b, z0), z1)) for a, b in p]
            q = [p[k] for k in range(4) if math.dist(p[k], p[k - 1]) > 1e-6]
            if i in (0, nx) and j in (0, nz):
                q = [(cx, cz), (cx + (cut if i == 0 else -cut), cz), (cx, cz + (cut if j == 0 else -cut))]
            tile(ccw(q), inset, (cx, cz))
    # border: a black band, then travertine slabs up to the wall
    b = .055
    for a0, a1, c0, c1 in ((x0 - b, x1 + b, z0 - b, z0), (x0 - b, x1 + b, z1, z1 + b), (x0 - b, x0, z0, z1), (x1, x1 + b, z0, z1)):
        L, n = max(a1 - a0, c1 - c0), 0
        n = max(1, round(L / 1.2))
        for k in range(n):
            if a1 - a0 > c1 - c0:
                p = [(a0 + L * k / n, c0), (a0 + L * (k + 1) / n, c0), (a0 + L * (k + 1) / n, c1), (a0 + L * k / n, c1)]
            else:
                p = [(a0, c0 + L * k / n), (a1, c0 + L * k / n), (a1, c0 + L * (k + 1) / n), (a0, c0 + L * (k + 1) / n)]
            strip(p, inset, out, ch, gap, bevel, y, density, X0, Z1)
    xb0, xb1, zb0, zb1 = x0 - b, x1 + b, z0 - b, z1 + b
    joints = []
    for a0, a1, c0, c1 in ((-X, X, ZB, zb0), (-X, X, zb1, ZF), (-X, xb0, zb0, zb1), (xb1, X, zb0, zb1)):
        L = max(a1 - a0, c1 - c0)
        n = round(L / .9)
        for k in range(n):
            if a1 - a0 > c1 - c0:
                p = [(a0 + L * k / n, c0), (a0 + L * (k + 1) / n, c0), (a0 + L * (k + 1) / n, c1), (a0 + L * k / n, c1)]
            else:
                p = [(a0, c0 + L * k / n), (a1, c0 + L * k / n), (a1, c0 + L * (k + 1) / n), (a0, c0 + L * (k + 1) / n)]
            strip(p, main, out, ch, gap, bevel, y, density, X0, Z1)
            joints.append((p[0], p[3] if a1 - a0 > c1 - c0 else p[1]))
    # grout: strips as wide as the open joints, so that they bake light, over a plain bed
    def joint(a, c):
        a, c = np.array([a[0], y - .0011, a[1]]), np.array([c[0], y - .0011, c[1]])
        d = (c - a) / np.linalg.norm(c - a)
        o = np.array([-d[2], 0, d[0]]) * (gap / 2 + .0002)
        out.append(quad(a + o, c + o, c - o, a - o, grout, density=density * .7))
    for i in range(nx + 1):
        for j in range(nz + 1):
            cx, cz = x0 + i * pitch, z0 + j * pitch
            if i < nx:
                joint((cx + cut, cz), (cx + pitch - cut, cz))
            if j < nz:
                joint((cx, cz + cut), (cx, cz + pitch - cut))
            for a, c in (((1, 0), (0, 1)), ((0, 1), (-1, 0)), ((-1, 0), (0, -1)), ((0, -1), (1, 0))):
                p, q = (cx + cut * a[0], cz + cut * a[1]), (cx + cut * c[0], cz + cut * c[1])
                if all(x0 - 1e-6 < k[0] < x1 + 1e-6 and z0 - 1e-6 < k[1] < z1 + 1e-6 for k in (p, q)):
                    joint(p, q)
    joints += [((xb0, zb0), (xb1, zb0)), ((xb0, zb1), (xb1, zb1)), ((xb0, zb0), (xb0, zb1)), ((xb1, zb0), (xb1, zb1))]
    for a, c in joints:
        joint(a, c)
    bed = quad((-X, y - .0024, ZF), (X, y - .0024, ZF), (X, y - .0024, ZB), (-X, y - .0024, ZB), grout, density=.2)
    return merge(out, bed)


def strip(p, mat, out, ch, gap, bevel, y, density, X0, Z1):
    """Rectangular slab of the border, laid on the shared floor chart."""
    p = np.asarray(p, float)
    lo, hi = p.min(0), p.max(0)
    along = "z" if hi[1] - lo[1] > hi[0] - lo[0] else "x"
    g = rbox((hi[0] - lo[0] - gap, .01, hi[1] - lo[1] - gap), ((lo[0] + hi[0]) / 2, y - .005 + R.rng.uniform(-.0002, .0002), (lo[1] + hi[1]) / 2), mat, bevel, "z", "-y", density)
    if along == "z":
        g.uv = g.uv[..., ::-1].copy()                    # veins run along the band
    q = g.v[np.maximum(g.f, 0)]
    g.lm = np.stack([q[..., 0] - X0, Z1 - q[..., 2]], -1)
    g.ch[:] = ch
    out.append(g)


# ---------------------------------------------------------------------------------------------------------------
# things
# ---------------------------------------------------------------------------------------------------------------
def endless_band(density=1.6):
    """Abstract bronze: one closed band with a lens section that makes three half turns on its way round a tall loop."""
    nt, ns = 190, 15
    t = np.linspace(0, 2 * np.pi, nt + 1)
    c = np.stack([.152 * np.sin(t) * (1 - .10 * np.cos(t)), .296 - .270 * np.cos(t), .038 * np.sin(t + .5) * np.sin(t)], 1)
    d = np.gradient(c, t, axis=0)
    d[0] = d[-1] = (c[1] - c[-2]) / (2 * (t[1] - t[0]))
    d /= np.linalg.norm(d, axis=1)[:, None]
    nrm = np.cross(np.array([0, 0, 1.]), d)
    nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    bi = np.cross(d, nrm)
    phi = np.pi / 2 + 1.5 * t + .22 * np.sin(t)
    a = .062 + .016 * np.cos(t) + .008 * np.cos(2 * t - .6)
    b = .0195 + .006 * np.cos(t)
    q = np.linspace(-1, 1, ns)
    q = np.sign(q) * np.abs(q) ** .86
    y = (1 - q ** 2) ** .92
    sec = np.r_[np.stack([q, y], 1)[:-1], [[.9995, .020]], [[.9995, -.020]], np.stack([q[::-1], -y], 1)[1:-1], [[-.9995, -.020]], [[-.9995, .020]]]
    # start at the edge so that the texture seam lies there
    sec = np.r_[sec[1:], sec[1:2]]
    e1 = np.cos(phi)[:, None] * nrm + np.sin(phi)[:, None] * bi
    e2 = -np.sin(phi)[:, None] * nrm + np.cos(phi)[:, None] * bi
    P = c[:, None] + e1[:, None] * (sec[None, :, :1] * a[:, None, None]) + e2[:, None] * (sec[None, :, 1:] * b[:, None, None])
    m = P.shape[1]
    uv = np.stack(np.broadcast_arrays((t / (2 * np.pi))[:, None], (np.arange(m) / (m - 1))[None]), -1)
    g = grid(P, BRONZE, uv=uv, smooth=62, density=density)
    low = g.v[g.v[:, 1].argmin()] + [0, 0, 0]            # sink the lowest point a little into the foot
    g.at(-low[0], .0075 - low[1], -low[2])
    foot = lathe(_clean([(.062, 0), (.062, .011), (.0605, .0125), (.012, .0135), (0, .0135)]), BRONZE, 32, density=density)
    foot.uv = np.stack([foot.uv[..., 0] * .4 + .13, foot.uv[..., 1] * .9 + .21], -1)
    return merge(g, foot)


def floor_vase(density=1.4):
    p = spline([(.088, .002), (.092, .008), (.118, .060), (.160, .170), (.187, .300), (.182, .400), (.146, .495), (.096, .550), (.070, .576), (.065, .598), (.074, .616), (.084, .624)], 34)
    p = np.vstack([[(.080, 0)], p, [(.086, .627), (.083, .6285), (.078, .624), (.066, .604), (.058, .588), (.060, .560), (.080, .52)]])
    g = lathe(p, "own:stoneware", 64, density=density, smooth=60)
    L = g.lm[..., 1].max()
    g.uv = np.stack([g.lm[..., 0] / (2 * np.pi * p[:, 0].max() * .8), g.lm[..., 1] / L], -1)
    a = np.arctan2(g.v[:, 2], g.v[:, 0])                 # thrown by hand: a little out of round, a little out of true
    k = 1 + .006 * np.sin(2 * a + 1) + .003 * np.sin(3 * a + g.v[:, 1] * 9) + .0012 * np.sin(g.v[:, 1] * 95)
    g.v[:, 0] = g.v[:, 0] * k + .006 * (g.v[:, 1] / .62) ** 2
    g.v[:, 2] *= k
    return g


def free(p):
    """Keep twigs out of the tank's clear box, the wall and the pilaster."""
    push = np.zeros(3)
    if p[1] < 1.22 and p[0] > -1.34:
        push[0] -= (p[0] + 1.34) * 9
    if p[2] < -.44:
        push[2] += (-.44 - p[2]) * 13
    return push


def boughs(x, y, z, n=7, seed_=2):
    """Bare budding branches in a tall vase: stems cross in the neck, zigzag from node to node and carry short spurs."""
    r = np.random.default_rng(seed_)
    out = []

    def bud(p, d, L):
        d = d / np.linalg.norm(d)
        out.append(tube([p, p + d * L * .22, p + d * L * .55, p + d * L * .85, p + d * L], np.array([.0016, .0030, .0032, .0017, .0003]) * L / .013, "own:bud", 4, density=.6, caps=False))

    def shoot(p, d, L, rad, level, root=None):
        step = {0: .075, 1: .042, 2: .026}[level]
        m = max(3, int(L / step))
        side = r.normal(0, 1, 3)
        side -= d * (side @ d)
        side /= np.linalg.norm(side)
        pts, dirs = [p], [d]
        for i in range(m):
            t = i / m
            s = 1 if i % 2 else -1
            d = d + side * s * r.uniform(.05, .17) * (1.6 if level else 1) + r.normal(0, .045, 3) + np.array([0, .06 + .05 * level, 0]) + free(p) * .35
            d /= np.linalg.norm(d)
            p = p + d * L / m
            pts.append(p); dirs.append(d)
        if root is not None:                             # the straight end that stands in the vase
            pts, dirs = [root, (root + pts[0]) / 2] + pts, [dirs[0]] * 2 + dirs
        pts = np.array(pts)
        rr = rad * (1 - np.linspace(0, 1, len(pts)) ** 1.2 * .74)
        k = 3 if level == 0 else 2
        q = spline(pts, (len(pts) - 1) * k + 1)
        rq = np.interp(np.linspace(0, 1, len(q)), np.linspace(0, 1, len(pts)), rr)
        rq[k::k] *= 1.13                                 # swollen nodes
        out.append(tube(q, rq, "own:twig", {0: 7, 1: 5, 2: 4}[level], density=.45, caps=False))
        bud(pts[-1] - dirs[-1] * .002, dirs[-1], r.uniform(.012, .019) * (1 if level else 1.25))
        for i in range(1, len(pts) - 1):
            if level == 0 and pts[i][1] < y + .74:
                continue
            s = 1 if i % 2 else -1
            o = side * -s + r.normal(0, .55, 3)
            o -= dirs[i] * (o @ dirs[i])
            o /= np.linalg.norm(o)
            a = math.radians(r.uniform(32, 58))
            nd = dirs[i] * math.cos(a) + o * math.sin(a)
            if level < 2 and r.random() < (.72 if level == 0 else .42):
                shoot(pts[i], nd, L * r.uniform(.20, .38) * (1.05 - .55 * i / len(pts)), rr[i] * .62, level + 1)
            elif r.random() < .5:
                bud(pts[i] + o * rr[i] * .6, nd, r.uniform(.008, .014))
    for i in range(n):
        a = 2 * np.pi * (i + r.uniform(-.35, .35)) / n
        o = np.array([math.cos(a), 0, math.sin(a) * .62])
        rim = np.array([x + .006, y + .60, z]) + o * r.uniform(.018, .040)
        p0 = np.array([x, y + .12, z]) - o * .05
        d = rim - p0
        d /= np.linalg.norm(d)
        lean = o * r.uniform(.10, .62) + [-.10, 0, 0]
        shoot(rim, d + lean, r.uniform(.85, 1.45), r.uniform(.0048, .0082), 0, p0)
    return merge(out)


def rounded_rect(w, d, r, y, n=6):
    pts = []
    for cx, cz, a0 in ((w / 2 - r, d / 2 - r, 90), (w / 2 - r, -d / 2 + r, 0), (-w / 2 + r, -d / 2 + r, -90), (-w / 2 + r, d / 2 - r, -180)):
        for a in np.linspace(a0, a0 - 90, n + 1):
            pts.append((cx + r * math.cos(math.radians(a)), y, cz + r * math.sin(math.radians(a))))
    return pts


def bench(L=1.56, d=.50, h=.43, density=1.3):
    """Low gallery bench along X: three piped boucle cushions on an upholstered deck, bronze flat-bar sled frame."""
    r = R.rng
    out = []
    th, dk = .118, .052
    y = h - th - dk
    n = 3
    cw = L / n
    for i in range(n):
        q = r.uniform(-1, 1, 6)

        def sag(P, q=q):
            u, v = P[..., 0] / cw * 2, P[..., 2] / d * 2
            top = smoothstep(-.02, .05, P[..., 1])
            P = P.copy()
            P[..., 1] -= top * (.0075 * np.exp(-((u - q[0] * .35) ** 2 + (v - q[1] * .3) ** 2) * 2.2) + .0016 * noise3(np.stack([u * 3 + i * 7, v * 3, 0 * u], -1), 5))
            P[..., 0] += .0022 * q[2] * v * top
            return P
        c = softbox((cw - .003, th, d), .026, "own:boucle", n=9, puff=(.0035, .013, .005), density=density, shape=sag)
        cx = -L / 2 + cw * (i + .5)
        out.append(c.jitter_uv(.2).at(cx, y + dk + th / 2, 0))
        for yy, k in ((y + dk + th - .017, 1), (y + dk + .015, -1)):
            ring = np.array(rounded_rect(cw - .003 + .004, d + .006, .026, yy, 5))
            ring[:, 1] -= .003 * np.exp(-((ring[:, 0] / cw * 2 - q[0] * .3) ** 2)) * (k > 0)
            out.append(tube(np.vstack([ring, ring[:1]]), .0042, "own:boucle", 7, closed=True, density=.8).at(cx, 0, 0))
    out.append(softbox((L - .030, dk, d - .030), .008, "own:boucle", n=4, density=density * .8, skip="").at(0, y + dk / 2, 0))
    bw, bt = .040, .010                                  # flat bar
    for s in (-1, 1):
        x = s * (L / 2 - .19)
        zz = d / 2 - .055
        out.append(rbox((bw, bt, 2 * zz), (x, y - bt / 2, 0), TRIM, .0015, "z", "", density * .8))
        out.append(rbox((bw, bt, 2 * zz + bt), (x, bt / 2, 0), TRIM, .0015, "z", "-y", density * .8))
        for e in (-1, 1):
            out.append(rbox((bw, y - bt, bt), (x, (y - bt) / 2 + bt / 2, e * zz), TRIM, .0015, "y", "-y +y", density * .8))
    out.append(rbox((L - .38 - bw, bt, .030), (0, y - bt / 2 - .001, 0), TRIM, .0015, "x", "-x +x", density * .6))
    return merge(out)


def art_book(w, h, t, cloth, density=1.3):
    """Large cloth-bound catalogue lying flat, spine towards -X, with a slightly shrunken block and rounded spine."""
    b = .0032
    out = [rbox((w, b, h), (0, t - b / 2, 0), cloth, .0011, "z", "", density), rbox((w, b, h), (0, b / 2, 0), cloth, .0011, "z", "", density)]
    P = np.array([[(-w / 2 - .003 * math.sin(a), t / 2 - (t / 2 - .0008) * math.cos(a), zz) for zz in (h / 2 - .001, -h / 2 + .001)] for a in np.linspace(0, np.pi, 7)])
    out.append(grid(P, cloth, smooth=70, density=density, flip=False))
    out += [polygon([tuple(q) for q in P[:, i]], cloth, (0, 0, s), density) for i, s in ((0, 1), (1, -1))]     # head and tail of the spine
    out.append(rbox((w - .0025, t - 2 * b, h - .007), (-.00225, t / 2, 0), "own:paper", .0006, "x", "-y +y", density))
    return merge(out)


def alabaster_light(h=.30, r=.042, density=1.4):
    """Wall light: honed alabaster tube between two bronze cups on a slim back plate. Origin on the wall, centre height."""
    out = [rbox((.052, h * .62, .010), (0, 0, .005), TRIM, .002, "y", "-z", density)]
    zc = r + .030
    n = 9
    prof = np.stack([np.full(n, r), np.linspace(-h / 2, h / 2, n)], 1)
    g = lathe(prof, "own:alabaster", 36, density=density)
    t = np.abs(g.v[np.maximum(g.f, 0)][..., 1] / (h / 2))
    g.col[:] = (1.02 - .46 * t ** 2.4)[..., None]
    out.append(g.at(0, 0, zc))
    cup = _clean([(0, 0), (r * .55, 0), (r + .001, .004), (r + .0035, .007), (r + .0035, .024), (r + .0015, .026), (r - .006, .026)])
    out.append(lathe(cup, TRIM, 36, density=density).at(0, -h / 2 - .008, zc))
    out.append(lathe(cup, TRIM, 36, density=density).tf(T(0, h / 2 + .008, zc), RX(180)))
    for s in (-1, 1):
        out.append(tube([(0, s * h * .24, .008), (0, s * h * .24, zc - r + .004)], .006, TRIM, 10, density=.8))
        out.append(lathe(_clean([(0, 0), (.0042, 0), (.0042, .0012), (.003, .002), (0, .002)]), TRIM, 10, density=.6).tf(T(0, s * h * .285, .010), RX(90)))
    return merge(out)


def downlight(density=.5):
    """Recessed ceiling spot: bronze ring, deep baffle, lamp. Origin on the ceiling, facing down."""
    ring = lathe(_clean([(.052, .0), (.052, -.003), (.050, -.0045), (.040, -.0045), (.038, -.002), (.034, .040)]), TRIM, 28, density=density).flip()      # the profile runs downwards
    disc = polygon([(.034 * math.cos(a), .038, .034 * math.sin(a)) for a in np.linspace(0, 2 * np.pi, 21)[:-1]], "own:downlight", (0, -1, 0), density)
    return merge(ring, disc)


# recessed ceiling spots (x, z, strength): they graze the marble behind the tank, the vase, the niche and the bench wall
SPOTS = [(-1.60, -.28, 1.0), (-.42, -.30, .75), (.42, -.30, .75), (1.52, -.16, .9), (2.66, .80, .9), (2.66, 1.90, .9), (-1.5, 2.1, .8), (1.1, 3.2, .8), (-1.5, 3.8, .7)]


def nero(g, k=.62):
    """Cut the black marble with a larger figure than the shared texture has."""
    g.uv[g.mat == R.mat_id(NERO)] *= k
    return g


# ---------------------------------------------------------------------------------------------------------------
def build():
    seed(41)
    room = Room(ID, OWN, gain=GAIN)
    H = TOP - F
    L = ZF - ZB
    back = T(-X, F, ZB)
    left = T(-X, F, ZF) @ RY(90)
    right = T(X, F, ZB) @ RY(-90)
    front = T(X, F, ZF) @ RY(180)

    # floor and ceiling -------------------------------------------------------------------------------------------
    room.add(octagon_floor(-2.7, 2.7, -.3, 4.5, .60, .068, density=1.15))
    room.add(quad((-X, TOP, ZB), (X, TOP, ZB), (X, TOP, ZF), (-X, TOP, ZF), PLA, density=.6))
    tray = _clean([(.055, 0), (.055, .010), (.050, .016), (.040, .018)] + ogee((.036, .018), (.014, .006), 6) + [(.008, .006), (.006, .003), (.006, 0)])
    room.add(frame_rect(4.5, 3.9, tray, PLA, density=.5).tf(T(0, TOP, 2.1), RX(90)))
    for x, z, _ in SPOTS:
        room.add(downlight().at(x, TOP - .001, z))

    loop = [(-X, 0, ZF), (-X, 0, ZB), (X, 0, ZB), (X, 0, ZF)]
    lift = lambda y, pts=loop: [(a, F + y, c) for a, _, c in pts]
    # entablature: two fasciae with a bronze line, cyma, ledge
    room.add(sweep(lift(Y_FR), _clean([(0, 0), (.066, 0), (.066, .064), (.0635, .066), (.0635, .071), (.071, .073), (.071, .146), (.073, .150)] + ogee((.074, .151), (.106, .184), 10) + [(.110, .186), (.110, .206), (.107, .209), (0, .210)]), CAR, closed=True, density=.9))
    room.add(sweep(lift(Y_FR + .0655), _clean([(.060, 0), (.0685, .0005), (.0695, .0015), (.0695, .0045), (.0685, .0055), (.060, .006)]), TRIM, closed=True, density=.5))
    # plaster frieze and cornice
    for M, w in ((back, 2 * X), (left, L), (right, L), (front, 2 * X)):
        room.add(wall(w, H - Y_ENT, PLA, density=.6).at(0, Y_ENT, 0).tf(M))
    room.add(sweep(lift(H - .245), _clean([(0, 0), (.014, 0), (.014, .012)] + ogee((.016, .014), (.034, .040), 6) + [(.036, .042), (.036, .094), (.040, .096)] + quarter((.044, .098), (.125, .168), False, 8) + [(.130, .170), (.130, .196)] + ogee((.134, .198), (.176, .238), 8) + [(.180, .240), (.180, .25)]), PLA, closed=True, density=.7))
    for M, w in ((back, 2 * X), (left, L), (right, L), (front, 2 * X)):
        room.add(dentils(w - .10, .044, .032, .040, PLA, density=.5).at(.05, H - .245 + .094, .036).tf(M))

    # skirting: black marble with a bronze bead, broken by the door in the front wall
    dw = .64
    run = [(-dw, 0, ZF), (-X, 0, ZF), (-X, 0, ZB), (X, 0, ZB), (X, 0, ZF), (dw, 0, ZF)]
    room.add(nero(sweep(lift(0, run), _clean([(.036, 0), (.036, .158), (.0355, .160), (.034, .161), (.020, .161)]), NERO, density=.9)))
    room.add(sweep(lift(.161, run), _clean([(.018, 0), (.0285, .0003)] + arc_pts(.0285, .0045, .0040, -80, 80, 5) + [(.0285, .009), (.015, .0095)]), TRIM, density=.7))

    # back wall ---------------------------------------------------------------------------------------------------
    hm, hf = Y_MAIN - Y_SK + .008, Y_FR - Y_MAIN
    y0 = Y_SK - .008
    solid = lambda M, w: room.add(wall(w, Y_ENT, CAR, density=.05).at(0, 0, -.004).tf(M))
    room.add(arch_wall(2 * X, Y_ENT, [(X + NX, NY, NS, NR + .004)], CAR, density=.05).at(0, 0, -.004).tf(back))
    e = PIL + PW / 2 + .001                               # outer edge of a pilaster
    c = PIL - PW / 2 - .001
    n1 = NX + (NX - e)                                    # the niche bay is symmetric about the niche
    course = lambda x0, x1, M, nn, tex, u, v=.02, fl=False, den=1.0, tf=SLAB_B, uf=.2: (
        room.add(bay(x1 - x0, hm, nn, tex, u, v, flip=fl, density=den).at(x0, y0, 0).tf(M)),
        room.add(bay(x1 - x0, hf, nn, tf, uf, 1.2, st=.095, rail=.080, flip=fl, density=den * .8).at(x0, Y_MAIN, 0).tf(M)))
    course(X - c, X + c, back, 2, SLAB_A, .30, .06, den=1.1)
    course(X - n1, X - e, back, 1, SLAB_B, .10, .05, uf=.7, tf=SLAB_A)
    course(0, X - n1, back, 1, SLAB_A, .62, .02, fl=True, uf=.1)
    course(X + n1, 2 * X, back, 1, SLAB_B, .55, .10, fl=True, uf=.35, tf=SLAB_A)
    for s in (-1, 1):
        room.add(nero(order(PW, Y_FR, PD)).tf(back, T(X + s * PIL - PW / 2, 0, 0)))
    # niche bay: one slab with a round-headed opening, archivolt, bronze lip, impost blocks
    bw, j = n1 - e, .0012
    room.add(arch_wall(bw - 2 * j, hm - j, [(bw / 2 - j, NY - y0 - .004, NS - y0, NR + .004)], CAR, density=1.1, seg=28, uv_offset=(3.1, .4)).tf(back, T(X + e + j, y0, .020)))
    room.add(bay(bw, hf, 1, SLAB_A, .12, 1.2, rail=.080, density=.8).tf(back, T(X + e, Y_MAIN, 0)))
    N = back @ T(X + NX, NY, 0)
    room.add(niche(NR + .001, NS - NY).tf(N))
    P = np.stack([np.array(arch_path(NR + .0012, NS - NY, 28))[::-1] + [0, 0, .021], np.array(arch_path(NR + .0012, NS - NY, 28))[::-1]], 1)
    room.add(grid(P, CAR, smooth=50, density=1.0, swap_uv=True).tf(N))
    arch = _clean([(.074, .018), (.074, .034), (.072, .036), (.060, .036)] + ogee((.058, .036), (.046, .029), 6) + [(.044, .028), (.014, .027), (.012, .026), (.012, .018)])
    room.add(arch_sweep(NR, NS - NY, arch, CAR, 28, density=1.3).tf(N))
    lip = _clean([(.0125, .018), (.0125, .0285), (.0115, .0295), (.0010, .0295), (0, .0285), (0, -.004)])
    room.add(arch_sweep(NR, NS - NY, lip, TRIM, 28, density=1.0).tf(N))
    room.add(rbox((2 * NR + .16, .032, .090), (0, -.016, .006), CAR, .004, "x", "-z", 1.2).tf(N))      # sill of the niche
    # plinth and bronze
    PH = .80
    room.add(rbox((.250, .018, .250), (0, .009, 0), TRIM, .001, "x", "-y -x +x", .8).at(NX, F + NY, ZB - .165))
    room.add(nero(rbox((.292, PH - .018, .292), (0, PH / 2 + .009, 0), NERO, .0022, "y", "", 1.5), .55).at(NX, F + NY, ZB - .165))
    room.add(endless_band().at(NX, F + NY + PH, ZB - .165, ry=-24))
    # floor vase with branches
    room.add(floor_vase().at(VX, F, VZ, ry=140), boughs(VX, F, VZ))
    for s in (-1, 1):
        room.add(alabaster_light().tf(T(s * (n1 + X) / 2, 1.0, ZB + .012)))

    # left wall: plaster with three arched steel windows ------------------------------------------------------------
    holes = [(ZF - z, WY, WY + WS, WR) for z in WIN]
    room.add(arch_wall(L, Y_ENT, holes, PLA, density=.9).tf(left))
    for i, z in enumerate(WIN):
        room.add(steel_window((1.0, .85, .5)[i]).tf(T(-X, F + WY, z), RY(90)))
    for z in (WIN[0] + WIN[1], WIN[1] + WIN[2]):
        room.add(alabaster_light(density=1.0).tf(T(-X, 1.0, z / 2), RY(90)))
    vw, vh = 13.2, 8.8                                    # courtyard backdrop, mirrored to both sides, horizon at eye height
    for i in range(3):
        a = 1.4 - vw * 1.5 + i * vw
        g = quad((a, .55 - vh / 2, 0), (a + vw, .55 - vh / 2, 0), (a + vw, .55 + vh / 2, 0), (a, .55 + vh / 2, 0), "own:courtyard", density=.02)
        g.uv = g.lm / np.array([vw, vh])
        if i % 2 == 0:
            g.uv[..., 0] = 1 - g.uv[..., 0]
        room.add(g.tf(T(-X - 5.5, 0, 1.0), RY(90)))

    # right wall: cladding in a narrow - wide - narrow rhythm, bench in front of the book-matched bay ----------------
    solid(right, L)
    zs = [0, BENCH - 1.05 - ZB, BENCH + 1.05 - ZB, BENCH + 2.0 - ZB, L]
    course(zs[0], zs[1], right, 1, SLAB_A, .52, .10)
    course(zs[1], zs[2], right, 2, SLAB_B, .18, .06, tf=SLAB_A)
    course(zs[2], zs[3], right, 1, SLAB_B, .62, .10, den=.7)
    course(zs[3], zs[4], right, 1, SLAB_A, .02, .02, den=.5)
    room.add(alabaster_light(density=1.0).tf(right, T((zs[2] + zs[3]) / 2, 1.0 - F, .012)))
    B = T(X - .345, F, BENCH) @ RY(-90 + 1.2)
    room.add(bench().tf(B))
    room.add(art_book(.245, .305, .034, "own:cloth-ink").tf(B, T(.50, .4335, -.02), RY(9)), art_book(.215, .270, .022, "own:cloth-rust").tf(B, T(.485, .4675, -.012), RY(-6)))

    # front wall (reflections only): plaster, marble door case with a pair of painted leaves, two lights -----------------
    room.add(wall(2 * X, Y_ENT, PLA, [(X - .55, 0, 1.10, 2.32)], density=.5).tf(front))
    room.add(wall(2 * X + .4, H + .2, PLA, density=.03).at(-.2, -.1, -.10).tf(front))
    for s in (-1, 1):
        leaf = merge(panelling(.55, 2.32, 1, [.75, 1.6], "own:door-paint", .085, .10, bottom=.20, depth=.012, margin=.035, density=.4))
        room.add(leaf.at(X - .55 + (.55 if s > 0 else 0), 0, -.03).tf(front))
        room.add(rbox((.10, 2.42, .030), (X + s * .60, 1.21, .015), CAR, .004, "y", "-z -y", .4).tf(front))
        room.add(alabaster_light(density=.5).tf(front, T(X + s * 1.55, 1.75, 0)))
        prof = _clean([(.03, 0), (.03, .012), (.026, .016)] + ogee((.022, .016), (.006, .005), 5) + [(.0, .004), (0, 0)])
        room.add(frame_rect(1.5, 2.2, prof, PLA, density=.3).tf(front, T(X + s * 1.85, 1.52, 0)))
        room.add(tube([(X + s * .045, 1.0, .0), (X + s * .045, 1.0, .035), (X + s * .13, 1.0, .040)], .008, TRIM, 8, density=.3).tf(front))
    room.add(rbox((1.30, .10, .036), (X, 2.42 + .0, .018), CAR, .004, "x", "-z", .4).tf(front))
    return room


def openings():
    out = []
    for z in WIN:
        out.append(((-X - REV, F + WY + WS / 2, z), (1, 0, 0), 2 * WR - .02, WS))
        out.append(((-X - REV, F + WY + WS + WR * .46, z), (1, 0, 0), 2 * WR * .9, WR * .92))
    return out


def niche_light(radiance):
    """Hidden strip inside the head of the niche."""
    area((NX, F + NS + NR - .03, ZB - .13), (NX, F + NY, ZB - .15), (.20, .02), radiance, (1.0, .87, .69), spread=120)


def lights(rig):
    if rig == "day":
        rig_day(openings(), sky=1.0, tint=(.90, .96, 1.0), sun_dir=tuple(SUN), sun_strength=1.15, sun_color=(1.0, .94, .85), sun_angle=2)
        # what a photographer would add: a large soft bounce from the unseen half of the room
        area((.6, 1.3, 4.5), (0, .3, -.6), (4.0, 2.2), .035, (1.0, .97, .93))
        niche_light(9)                                    # the gallery leaves the light in the niche on
    elif rig == "evening":
        rig_dusk(openings(), sky=.035)
        lamps = [(s * 2.52, 1.0, ZB + .085) for s in (-1, 1)] + [(-X + .072, 1.0, z) for z in (1.35, 3.15)] + [(X - .085, 1.0, 2.88)]
        for p in lamps:
            point(p, 2.2, WARM, .03)
        for x, z, k in SPOTS:
            area((x, TOP - .012, z), (x, F, z), (.07, .07), 130 * k, (1.0, .87, .69), spread=46)
        niche_light(130)
        # light strip on the ledge of the entablature
        yl = F + Y_ENT + .012
        for p, s in (((0, yl, ZB + .055), (2 * X - .1, .02)), ((0, yl, ZF - .055), (2 * X - .1, .02))):
            area(p, (p[0], TOP, p[2] + (.12 if p[2] < 0 else -.12)), s, 2.2, WARM)
        for x in (-X + .055, X - .055):
            area((x, yl, (ZF + ZB) / 2), (x - math.copysign(.12, x), TOP, (ZF + ZB) / 2), (.02, ZF - ZB - .1), 2.2, WARM)
        area((.2, 1.2, 4.4), (0, .3, -.6), (4.0, 2.2), .035, (1.0, .88, .72))
    else:
        rig_glow()


TANK = [
    ("hardscape/spider-wood-a.glb", (-.08, None, -.03), 25, .92, "lod0"), ("hardscape/seiryu-a.glb", (.21, None, -.02), 35, .80, "lod0"),
    ("hardscape/seiryu-b.glb", (-.24, None, .05), 160, .58, "lod0"), ("hardscape/seiryu-c.glb", (.09, None, .07), 110, .70, "lod0"),
] + [(f"plants/{n}.glb", (x, None, z), t, k, v) for n, x, z, t, k, v in (
    ("cabomba", -.42, -.13, 0, .90, "v0"), ("cabomba", -.35, -.15, 120, .82, "v1"), ("hygrophila-polysperma", -.27, -.14, 40, .95, "v0"),
    ("rotala-rotundifolia", -.18, -.15, 0, 1.15, "v0"), ("rotala-rotundifolia", -.12, -.14, 90, 1.05, "v1"), ("rotala-rotundifolia", -.06, -.15, 200, .95, "v2"),
    ("ludwigia-super-red", .13, -.15, 10, .85, "v0"), ("ludwigia-super-red", .20, -.15, 140, .95, "v1"), ("hygrophila-polysperma", .29, -.14, 210, .90, "v2"),
    ("water-wisteria", .38, -.12, 30, .92, "v0"), ("amazon-sword", -.33, -.04, 20, .62, "v1"), ("crypt-wendtii-brown", .33, -.01, 0, .80, "v0"),
    ("crypt-wendtii-green", .40, .05, 60, .68, "v1"), ("crypt-wendtii-brown", -.41, .05, 160, .66, "v2"), ("alternanthera-reineckii", .06, -.12, 20, .72, "v0"),
    ("bucephalandra", .15, .08, 0, .85, "v0"), ("anubias-nana-petite", -.15, .09, 30, 1.0, "v0"), ("bucephalandra", -.31, .10, 100, .8, "v1"), ("dwarf-sagittaria", .28, .08, 10, .55, "v0"))
] + [("plants/monte-carlo.glb", (-.44 + .068 * i, None, .135 + .022 * math.sin(i * 2.3)), 77 * i, .90, f"v{i % 3}") for i in range(14)
] + [("fish/cardinal-tetra.glb", (-.32 + .050 * i + .02 * math.sin(i * 3), .29 + .045 * math.sin(i * 2.1), .05 + .06 * math.cos(i * 1.7)), 12 * math.sin(i * 4), .044, None) for i in range(13)
] + [("fish/sterbai-cory.glb", (x, .066, .145), t, .052, None) for x, t in ((.02, 10), (.30, 172))]

VIEWS = {  # position, target, vertical fov, resolution
    "main": ((0, .45, 1.6), (0, .28, 0), 45, (1280, 800)),
    "wide": ((0, .60, 3.0), (0, .35, -.3), 50, (1280, 800)),
    "hall": ((.5, .55, 4.3), (-.05, .55, -.6), 52, (1280, 900)),
    "left": ((1.7, .55, 1.9), (-1.5, .25, .2), 50, (1280, 800)),
    "right": ((-1.8, .55, 1.9), (1.5, .15, .1), 50, (1280, 800)),
    "bench": ((.9, .30, 2.5), (2.65, -.40, 1.25), 42, (1100, 900)),
    "niche": ((.75, .55, 1.0), (1.52, .55, -.75), 44, (900, 1100)),
    "vase": ((-.75, .55, 1.25), (-1.62, .20, -.35), 50, (900, 1100)),
    "window": ((.3, .6, 2.6), (-3.0, .62, 1.0), 55, (1000, 1000)),
    "pilaster": ((.35, .20, .35), (.98, .05, -.6), 46, (1000, 1000)),
    "capital": ((.2, 1.1, .9), (.95, 1.95, -.6), 46, (1000, 1000)),
    "floor": ((-.4, .35, 2.7), (.2, -.75, 1.0), 45, (1100, 900)),
    "front": ((0, .6, -.2), (.3, .5, 4), 70, (1280, 800)),
}
EXPOSURE = {"day": 1.4, "evening": 1.4, "glow": .4}

INFO = {
    "id": ID, "name": "Marble hall",
    "description": "A calm classical gallery with book-matched Carrara, bronze trim, a sculpture niche and soft daylight from tall arched windows.",
    "sunDirection": np.round(SUN / np.linalg.norm(SUN), 3).tolist(), "keyColour": "#eceae6", "standSuggestion": "walnut",
}
BOX = ((-1.2, 1.2), (-.745, 1.1), (-.45, 2.6))


def main():
    a = argv()
    stages = set(a.get("stage", "preview").split(","))
    check = lambda: check_glb(ROOT / f"public/assets/rooms/{ID}/room.glb", BOX)
    if stages == {"check"}:
        return check()
    room = build().finish(pack=bool(stages & {"bake", "post", "export"}), start=float(a["start"]) if "start" in a else None)
    if stages <= {"stats", "geo"}:                       # also work in the system Python
        if "geo" in stages:                              # geometry only, for marble-hall_view.mjs
            room.g.lm1 = np.zeros_like(room.g.lm)
            export_glb(room, room.cache / "geo.glb")
        return
    rigs = a.get("rig", "day,evening,glow").split(",")
    k = float(a.get("scale", 1))
    if "preview" in stages:
        for rig in a.get("preview-rig", ",".join(rigs)).split(","):
            room.scene(rig)
            lights(rig)
            setup_cycles(int(a.get("preview-samples", 96)))
            for v in a.get("views", "main").split(","):
                pos, tgt, fov, res = VIEWS[v]
                render(room.renders / f"{v}-{rig}.png", pos, tgt, fov, (int(res[0] * k), int(res[1] * k)), float(a.get("exposure", EXPOSURE[rig])) + math.log2(GAIN[rig]))
    if "facing" in stages:                                # back faces in red, to find wrong windings
        room.scene("glow")
        world_sky((.3, .3, .3), (.3, .3, .3), (.3, .3, .3))
        fm = bpy.data.materials.new("facing")
        fm.use_nodes = True
        nt = fm.node_tree
        nt.nodes.clear()
        N, K = nt.nodes.new, nt.links.new
        ge, sx, em, ou, sep, ad = N("ShaderNodeNewGeometry"), N("ShaderNodeMix"), N("ShaderNodeEmission"), N("ShaderNodeOutputMaterial"), N("ShaderNodeVectorMath"), N("ShaderNodeVectorMath")
        sep.operation, ad.operation = "MULTIPLY_ADD", "ABSOLUTE"
        sep.inputs[1].default_value, sep.inputs[2].default_value = (.3, .3, .3), (.45, .45, .45)
        sx.data_type = "RGBA"
        sx.inputs[7].default_value = (1, 0, 0, 1)
        K(ge.outputs["Normal"], sep.inputs[0]); K(sep.outputs[0], sx.inputs[6]); K(ge.outputs["Backfacing"], sx.inputs[0]); K(sx.outputs[2], em.inputs[0]); K(em.outputs[0], ou.inputs[0])
        for n, ob in room.objs.items():
            if n in ("own:window-glass", "own:courtyard"):
                ob.hide_render = True
                continue
            ob.data.materials.clear()
            ob.data.materials.append(fm)
        setup_cycles(16)
        for v in a.get("views", "main").split(","):
            pos, tgt, fov, res = VIEWS[v]
            render(room.renders / f"{v}-facing.png", pos, tgt, fov, (int(res[0] * k), int(res[1] * k)))
    if stages & {"bake", "post"}:
        for rig in rigs:
            if "bake" in stages:
                bake(room, rig, lambda: lights(rig), int(a.get("samples", 768)))
            room.glow_map(rig)
            probe(room, rig, SLAB_A, (-.9, 0, -.62), (.9, 1.3, -.55))
            probe(room, rig, TRAV, (-2, -1, 0), (2, 0, 3))
    if "post" in stages:                                  # own denoiser, chart by chart; allow 3 to 6 minutes per rig on the CPU
        subprocess.run([R.SYSTEM_PYTHON, str(Path(__file__).with_name("marble-hall_post.py")), json.dumps({r: GAIN[r] for r in rigs})], check=True)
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
        placeholder_tank(OWN, "mat:walnut", "mat:walnut", GAIN["day"], lamp=24, layout=TANK)
        setup_cycles(int(a.get("samples", 512)))
        render(room.renders / "thumb.png", (.62, .58, 2.75), (.02, .20, -.1), 44, (int(1280 * k), int(800 * k)), math.log2(GAIN["day"]) + float(a.get("exposure", EXPOSURE["day"] + .2)))
        im = bpy.data.images.load(str(room.renders / "thumb.png"))
        im.scale(640, 400)
        im.file_format = "WEBP"
        im.save(filepath=str(room.out / "thumb.webp"), quality=90)
    if "check" in stages:
        check()


if __name__ == "__main__":
    main()
