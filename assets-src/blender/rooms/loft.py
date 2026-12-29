"""The brick loft: an old warehouse floor in late light. Built with roomlib, see ROOMLIB.md.

    python rooms/loft_textures.py                                                         embedded textures, once
    blender --background --factory-startup --python rooms/loft_sofa.py                    cloth simulation of the sofa, once
    blender --background --factory-startup --python rooms/loft.py -- --stage preview --rig day --views main,left
stages: preview, bake, post, export, env, thumb, check, all (commas combine them in one process, as in room_study.py)."""
import json, math, sys
from pathlib import Path
sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[1])]
import roomlib as R
from roomlib import *

TEX = ROOT / "assets-src/renders/loft/tex"
X, ZB, ZF, F, TOP = 3.4, -.6, 4.7, FLOOR, FLOOR + 43 * .075     # half width, back, front, floor, ceiling (43 brick courses)
COURSE = .075
STEEL, PINE, CONCRETE, BRICK, WHITE = "mat:blackened-steel", "mat:reclaimed-pine", "mat:concrete", "own:brick", "own:whitebrick"
WIN = [(.95, 1.92), (3.22, 1.92)]                                # steel windows in the left wall: centre z, width
WIN_Y, WIN_H, REVEAL = 8 * COURSE, 29 * COURSE, .30
COL = (1.30, 1.74, -.16)                                         # concrete column: x0, x1, front
BEAM = .36                                                       # height of the ceiling beams
SUN = (-.86, .27, .40)                                           # towards the low sun
GAIN = {"day": 4.8, "evening": 8.8, "glow": 1.0}
WARM = (1.0, .76, .48)

t = lambda n, **k: {**{a: TEX / f"{n}-{a}.webp" for a in k.pop("maps", ("albedo", "normal"))}, **k}
OWN = {
    "own:brick": t("brick", tile=.9, rough=.90),
    "own:whitebrick": t("whitebrick", tile=.9, rough=.92, normal=TEX / "brick-normal.webp", maps=("albedo",)),
    "own:door": t("door", maps=("albedo", "orm")),
    "own:mortar": t("mortar", tile=.45, rough=.95),
    "own:cognac": t("cognac", maps=("albedo", "normal", "orm"), tile=.55, coat=.10, coat_rough=.32),
    "own:linen": t("linen", tile=.16, rough=.92, sheen=(.05, .05, .045), double=True),
    "own:wool": t("wool", tile=.20, rough=.95, sheen=(.05, .05, .05), double=True),
    "own:rug": t("rug", rough=.95, nscale=.8, sheen=(.05, .045, .04)),
    "own:rug-fringe": dict(color="#a08a6b", rough=.95),
    "own:records": t("records", maps=("albedo",), rough=.55),
    "own:covers": t("covers", maps=("albedo",), rough=.42),
    "own:books": t("books", maps=("albedo", "normal", "orm")),
    "own:print": t("print", maps=("albedo",), rough=.35, coat=.4, coat_rough=.03),
    "own:clock": t("clock", maps=("albedo",), rough=.25, coat=.6, coat_rough=.04),
    "own:leaf": t("leaf", rough=.52, double=True),
    "own:galvanised": t("galvanised", maps=("albedo", "orm"), tile=.5),
    "own:window-view": t("view", maps=("albedo",), rough=1, bake=False, shadow=False, unlit=True, glow={"day": 4.4, "evening": (.14, .27, .76), "glow": 0}),
    "own:window-glass": dict(color="#e6ece6", rough=.02, alpha=.09, glass=True, bake=False),
    "own:ebony": dict(color="#191614", rough=.42),
    "own:enamel-black": dict(color="#15181a", rough=.20, coat=.6, coat_rough=.05),
    "own:enamel-green": dict(color="#1f3a33", rough=.22, coat=.6, coat_rough=.05),
    "own:enamel-white": dict(color="#ece8dc", rough=.28, coat=.4, coat_rough=.06, double=True),
    "own:bulb": dict(color="#fff4e0", rough=.3, bake=False, shadow=False, glow={"evening": (8, 6.4, 4.2), "day": .8}),
    "own:rubber": dict(color="#141414", rough=.62),
    "own:vinyl": dict(color="#0b0b0c", rough=.22),
    "own:chrome": dict(color="#c9cbcc", rough=.16, metal=1),
    "own:kraft": dict(color="#9b7a55", rough=.86),
    "own:grille": dict(color="#22201d", rough=.95),
    "own:soil": dict(color="#2a1d14", rough=1),
    "own:stoneware": dict(color="#cfc6b4", rough=.38, coat=.2, coat_rough=.2),
    "own:void": dict(color="#101214", rough=.6),
}


# --- structure -----------------------------------------------------------------------------------------------------------
BRICKS = json.loads((TEX / "bricks.json").read_text())


def lay_bricks(w, h, openings, r):
    """Positions of the bricks of a wall: running bond with natural lengths, a header course now and then, cut bricks at the
    ends. Yields (course, x, length, source brick, keep end, flip x, flip y)."""
    joints, out = [], []
    sizes = np.array([b["size"][0] for b in BRICKS])
    recent = []
    for j in range(int(round(h / COURSE))):
        yc = (j + .5) * COURSE
        free = [(0.0, w)]
        for ox, oy, ow, oh in openings:
            if oy < yc < oy + oh:
                free = [q for a, b in free for q in ((a, min(b, ox)), (max(a, ox + ow), b)) if q[1] - q[0] > .03]
        header = j % 7 == 5
        now = []
        for a, b in free:
            x = a
            first = True
            while b - x > .012:
                left = b - x
                best = None
                for k in r.permutation(len(BRICKS))[:9]:
                    L = sizes[k] * (.47 if header else 1)
                    if first and not header:
                        L *= .5 if j % 2 else 1
                    if left - L < .055:
                        L = left if left < .262 else left - .11
                    cost = sum(math.exp(-((x + L - q) / .028) ** 2) for q in joints) + 1.5 * (int(k) in recent) + r.uniform(0, .1)
                    if best is None or cost < best[0]:
                        best = (cost, L, int(k))
                _, L, k = best
                recent = (recent + [k])[-16:]
                out.append((j, x, L, k, r.random() < .5, r.random() < .5, r.random() < .5))
                x += L
                now.append(x)
                first = False
        joints = now
    return out


def brick_wall(w, h, openings=(), density=1.0, seed_=1, relief=.0075, mat=BRICK, bed="own:mortar", inset=.0035, near=None, hidden=()):
    """Wall of single bricks on a mortar bed, seen from +Z, origin bottom left. Every brick takes its face and its outline from
    one brick of the old-brick scan. Bed and bricks share one lightmap chart; the bricks come last and win their texels.
    near = (x0, y0, x1, y1): bricks in there get a finer outline. hidden = same, list of places that stay bare mortar."""
    r = np.random.default_rng(seed_)
    base = wall(w, h, bed, openings, density)
    rows = lay_bricks(w, h, openings, r)
    inside = lambda q, b: b is not None and b[0] < q[1] + q[2] / 2 < b[2] and b[1] < (q[0] + .5) * COURSE < b[3]
    rows = [q for q in rows if not any(inside(q, b) for b in hidden)]
    fine = [q for q in rows if inside(q, near)]
    return merge(base, [_bricks(k, p, base.ch[0], r, density, relief, mat, inset) for k, p in ((fine, 12), ([q for q in rows if not inside(q, near)], 8)) if k])


def _bricks(rows, pts, chart, r, density, relief, mat, inset):
    pick = {20: list(range(20)), 12: [0, 2, 4, 6, 7, 9, 10, 12, 14, 16, 17, 19], 8: [0, 6, 7, 9, 10, 16, 17, 19]}[pts]
    nt = {20: 7, 12: 4, 8: 2}[pts]
    n = len(rows)
    P, U = np.zeros((n, pts, 2)), np.zeros((n, pts, 2))
    for i, (j, x, L, k, keep, fx, fy) in enumerate(rows):
        b = BRICKS[k]
        s0, sh = b["size"]
        p = np.array(b["poly"])[pick]
        s, y = p[:, 0] + s0 / 2, p[:, 1]
        if fy:                                                         # turn the outline over: swap top and bottom rows
            nr = (pts - 2 * nt) // 2
            order = list(range(nt + nr, 2 * nt + nr))[::-1] + list(range(nt, nt + nr))[::-1] + list(range(nt))[::-1] + list(range(2 * nt + nr, pts))[::-1]
            s, y = s[order], y[order]
        q = s.copy()
        if L < s0 - .004:                                              # cut brick: one weathered end stays, the other is straight
            if not keep:
                q = s0 - q
            lo, hi = q.min(), q.max()
            f = (q - lo) / (hi - lo)
            q = lo + f * (L - .0055 - lo)
            tex_s = q if keep else s0 - q
            pos = q if keep else L - q
        else:
            tex_s = q
            pos = q * (L / s0)
        if fx:
            pos = L - pos
        P[i] = np.stack([x + pos, (j + .5) * COURSE + (-y if fy else y) * COURSE / sh], 1)
        U[i] = np.stack([b["uv"][0] + tex_s - s0 / 2, b["uv"][1] + y], 1)
    flipped = np.array([q[5] for q in rows])
    if flipped.any():                                                  # keep every outline clockwise after mirroring
        nr = (pts - 2 * nt) // 2
        order = list(range(nt))[::-1] + list(range(2 * nt + nr, pts))[::-1] + list(range(nt + nr, 2 * nt + nr))[::-1] + list(range(nt, nt + nr))[::-1]
        P[flipped], U[flipped] = P[flipped][:, order], U[flipped][:, order]
    c, cu = P.mean(1, keepdims=True), U.mean(1, keepdims=True)
    half = np.abs(P - c).max(1, keepdims=True)
    k_in = 1 - inset / np.maximum(half, .01)
    Pf, Uf = c + (P - c) * k_in, cu + (U - cu) * k_in
    z = relief + r.normal(0, .0013, (n, 1)) + (Pf - c)[..., 0] * r.normal(0, .007, (n, 1)) + (Pf - c)[..., 1] * r.normal(0, .026, (n, 1))
    # worn arrises: corners sit a little lower than the face
    z = z - np.where((np.abs(P - c) / half).min(-1) > .72, .0014, 0)
    # the sides end on the mortar, never behind it, where the sky outside would light them
    V = np.concatenate([np.concatenate([Pf, z[..., None]], -1), np.concatenate([P, np.full((n, pts, 1), .0002)], -1)], 1)
    UV = np.concatenate([Uf, U], 1)
    nr = (pts - 2 * nt) // 2
    Tt, Rr = list(range(nt)), list(range(nt, nt + nr))
    Bb, Ll = list(range(nt + nr, 2 * nt + nr))[::-1], list(range(2 * nt + nr, pts))[::-1]       # bottom left to right, left top to bottom
    q = [[Bb[a], Bb[a + 1], Tt[a + 1], Tt[a]] for a in range(nt - 1)]
    q.append([Bb[-1], Rr[-1], Rr[0], Tt[-1]])
    q.append([Ll[-1], Bb[0], Tt[0], Ll[0]])
    if nr == 3:                                                        # middle points of the short ends
        q += [[Rr[2], Rr[1], Rr[0], -1], [Ll[0], Ll[1], Ll[2], -1]]
    q += [[a, (a + 1) % pts, pts + (a + 1) % pts, pts + a] for a in range(pts)]
    q = np.array(q)
    fi = np.where(q[None] >= 0, q[None] + (np.arange(n) * 2 * pts)[:, None, None], -1).reshape(-1, 4)
    v, uv = V.reshape(-1, 3), UV.reshape(-1, 2)
    m = np.maximum(fi, 0)
    m[fi[:, 3] < 0, 3] = m[fi[:, 3] < 0, 0]
    g = Geo(v, fi, uv[m], v[m][..., :2], chart, mat, 75, density, part=np.repeat(np.arange(n), len(q)) + R._new("part", n))
    return g


PLANKS = [(133, 269), (269, 406), (406, 541), (541, 673), (673, 809), (809, 954)]       # boards in the reclaimed-pine scan, px


def pine(size, center=(0, 0, 0), grain="z", bevel=.0025, skip="", density=1.0, r=None, k=1.0):
    """Pine board that shows exactly one plank of the reclaimed-pine scan. Boards wider than a plank are glued up."""
    r = r or R.rng
    ax = "xyz".index(grain)
    cross = [a for a in range(3) if a != ax]
    wide = max(cross, key=lambda a: size[a])
    n = max(1, int(math.ceil(size[wide] / (.137 * k) - 1e-6)))
    out = []
    for i in range(n):
        s, c = list(size), list(center)
        s[wide] = size[wide] / n - (.0006 if n > 1 else 0)
        c[wide] = center[wide] - size[wide] / 2 + size[wide] / n * (i + .5)
        g = rbox(s, c, PINE, min(bevel, .3 * min(s)), grain, skip, density, jitter=False)
        a, b = PLANKS[int(r.integers(len(PLANKS)))]
        half = np.abs(g.uv[..., 0]).max()
        g.uv[..., 0] *= min(1, (b - a) / 2048 * .985 / max(half, 1e-6))
        if r.random() < .5:
            g.uv[..., 0] *= -1
        g.uv += [(a + b) / 2048, r.uniform(0, 1)]
        out.append(g)
    return merge(out)


def pine_floor(x0, x1, z0, z1, density=1.0):
    """Reclaimed boards of the scan's own width, slightly cupped and uneven, on a closed bed. One planar chart."""
    r = np.random.default_rng(77)
    out, ch = [], R._new("chart")
    k = 1.10
    x = x0
    while x < x1 - .02:
        a, b = PLANKS[int(r.integers(len(PLANKS)))]
        w = min((b - a) / 1024 * k, x1 - x)
        z = z0 - r.uniform(0, 2.2)
        last = None
        while z < z1:
            L = r.uniform(1.3, 3.3)
            s, e = max(z, z0), min(z + L, z1)
            if e - s > .03:
                p, q = PLANKS[int(r.integers(len(PLANKS)))]
                gap = r.uniform(.0014, .0032)
                sz = (w - gap, .024, e - s - .0018)
                g = rbox(sz, (0, 0, 0), PINE, .0021, "z", "-y", density, jitter=False)
                g.uv = (g.uv * [(q - p) / 1024 * .985 / w * (-1 if r.random() < .5 else 1), 1 / k]) + [(p + q) / 2048, r.uniform(0, 1)]
                g.tf(T(x + w / 2, F - .012 + r.normal(0, .0005), (s + e) / 2), RZ(r.normal(0, .16)), RX(r.normal(0, .010)))
                g.ch[:] = ch
                v = g.v[np.maximum(g.f, 0)]
                g.lm = np.stack([v[..., 0] - x0, z1 - v[..., 2]], -1)
                out.append(g)
            z += L
        x += w
    # dark ground under the joints, and an upstand behind the foot of the walls, so that no sky shines in
    e, y = .012, F - .021
    c = [(x0 - e, z1 + e), (x1 + e, z1 + e), (x1 + e, z0 - e), (x0 - e, z0 - e)]
    rim = [quad((a[0], y, a[1]), (b[0], y, b[1]), (b[0], F + .03, b[1]), (a[0], F + .03, a[1]), "own:void", density=.05).flip() for a, b in zip(c, c[1:] + c[:1])]
    return merge(out, quad(*[(a, y, b) for a, b in c], "own:void", density=.08), rim)


def concrete(size, center, along="x", density=1.0, bevel=.014, skip=""):
    """Cast piece with chamfered arrises. The board marks of the scan run along the piece."""
    sx, sy, sz = size
    if along == "z":
        return concrete((sz, sy, sx), (0, 0, 0), "x", density, bevel, " ".join({"-x": "-z", "+x": "+z", "-z": "+x", "+z": "-x"}.get(s, s) for s in skip.split())).tf(T(*center), RY(-90))
    return rbox(size, center, CONCRETE, bevel, "x" if along == "y" else "y", skip, density)


def steel_window(w, h, cols=5, rows=5, vent=(1, 4, 1, 3), density=1.0, glass="own:window-glass", seed_=3, stay=True):
    """Rolled steel window: slim T bars, a heavier projecting vent with its stay and handle, single panes that are not quite flat.
    Local frame: centre of the opening at x = 0, sill at y = 0, inner face of the steel at z = 0."""
    r = np.random.default_rng(seed_)
    out = []
    fw, bw = .034, .020
    fr = lambda W_, H_, cx, cy, a, z0, z1, d=density: [rbox((a, H_, z1 - z0), (cx + s * (W_ / 2 - a / 2), cy, (z0 + z1) / 2), STEEL, .002, "y", "", d) for s in (-1, 1)] + \
        [rbox((W_ - 2 * a, a, z1 - z0), (cx, cy + s * (H_ / 2 - a / 2), (z0 + z1) / 2), STEEL, .002, "x", "-x +x", d) for s in (-1, 1)]
    out += fr(w, h, 0, h / 2, fw, -.050, 0)
    xs = np.linspace(-w / 2 + fw * .5, w / 2 - fw * .5, cols + 1)
    ys = np.linspace(fw * .5, h - fw * .5, rows + 1)
    c0, c1, r0, r1 = vent
    bar = lambda s, c, g, sk: [rbox((s[0], s[1], .006), (c[0], c[1], -.012), STEEL, .0015, g, sk, density),                     # flange towards the room
                               rbox((.007 if g == "y" else s[0], s[1] if g == "y" else .007, .034), (c[0], c[1], -.032), STEEL, .001, g, sk + " +z", density * .5)]
    for i in range(1, cols):
        segs = [(ys[0], ys[-1])]
        if c0 < i < c1:
            segs = [(ys[0], ys[r0]), (ys[r1], ys[-1])]
        for a, b in segs:
            out += bar((bw, b - a, 0), (xs[i], (a + b) / 2), "y", "-y +y")
    for j in range(1, rows):
        for i in range(cols):
            if c0 <= i < c1 and r0 < j < r1:
                continue
            out += bar((xs[i + 1] - xs[i] - bw, bw, 0), ((xs[i] + xs[i + 1]) / 2, ys[j]), "x", "-x +x")
    vx, vy, vw, vh = (xs[c0] + xs[c1]) / 2, (ys[r0] + ys[r1]) / 2, xs[c1] - xs[c0], ys[r1] - ys[r0]
    v = fr(vw + .012, vh + .012, 0, 0, .030, -.030, .010)
    for i in range(c0 + 1, c1):
        v += bar((bw, vh - .05, 0), (xs[i] - vx, 0), "y", "-y +y")
    for j in range(r0 + 1, r1):
        for i in range(c0, c1):
            v += bar((xs[i + 1] - xs[i] - bw, bw, 0), ((xs[i] + xs[i + 1]) / 2 - vx, ys[j] - vy), "x", "-x +x")
    if stay:
        v.append(tube([(0, -vh / 2 + .02, .012), (0, -vh / 2 + .02, .040), (.012, -vh / 2 + .018, .052), (.21, -vh / 2 + .012, .058)], .0045, "mat:aged-brass", 8, density=.6))
        v.append(rbox((.05, .018, .006), (0, -vh / 2 + .018, .012), "mat:aged-brass", .001, "x", "-z", .6))
        for k in range(5):
            v.append(lathe([(.0055, 0), (.0055, .002), (0, .003)], "mat:aged-brass", 8, density=.3).tf(T(.05 + k * .033, -vh / 2 + .0135, .0615), RX(90)))
    out.append(merge(v).at(vx, vy, 0))
    for i in range(cols):
        for j in range(rows):
            g = quad((xs[i], ys[j], 0), (xs[i + 1], ys[j], 0), (xs[i + 1], ys[j + 1], 0), (xs[i], ys[j + 1], 0), glass, density=.03)
            g.tf(T(0, 0, -.034), T((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2, 0), RY(r.normal(0, .35)), RX(r.normal(0, .35)), T(-(xs[i] + xs[i + 1]) / 2, -(ys[j] + ys[j + 1]) / 2, 0))
            out.append(g)
    return merge(out)


# --- plants --------------------------------------------------------------------------------------------------------------------
def disc(g):
    """Turned parts unroll into wedges, which shows as spokes in the lightmap. Give the faces that look up a flat chart."""
    v = g.v[np.maximum(g.f, 0)]
    n = np.cross(v[:, 2] - v[:, 0], np.where(g.f[:, 3:] < 0, v[:, 2], v[:, 3]) - v[:, 1])
    up = n[:, 1] > .82 * np.linalg.norm(n, axis=1)
    g.lm[up] = v[up][..., [0, 2]] * [1, -1]
    g.ch[up] = R._new("chart")
    return g


def blade(L, W, droop=.35, fold=.18, wave=.0, nu=4, nv=7, power=1.0, density=.6, seed_=0, heart=False):
    """Leaf blade from the origin along +Y, upper side +Z, bending towards -Z. UV0 0..1."""
    u, v = np.linspace(-1, 1, nu + 1), np.linspace(0, 1, nv + 1)
    hw = np.sin(np.pi * v ** .78) ** .75 * (1 - .15 * v) if not heart else np.clip(np.sin(np.pi * (v * .93 + .07) ** .55) ** .8, 0, 1)
    hw[-1] = 0
    a = droop * v
    y, z = L * np.cumsum(np.r_[0, np.cos((a[1:] + a[:-1]) / 2)]) / nv, -L * np.cumsum(np.r_[0, np.sin((a[1:] + a[:-1]) / 2)]) / nv
    P = np.zeros((nu + 1, nv + 1, 3))
    for i, q in enumerate(u):
        x = q * hw * W / 2
        lift = abs(q) * hw * W / 2 * fold + wave * L * np.sin(v * 9 + seed_ + (q > 0) * 1.7) * abs(q)
        P[i] = np.stack([x, y - (np.abs(x) * .55 * (v < .3) * (1 - v / .3) if heart else 0) + lift * np.sin(a), z + lift * np.cos(a)], 1)
    uv = np.stack(np.meshgrid((u + 1) / 2, v, indexing="ij"), -1)
    return grid(P, "own:leaf", uv=uv, lm=np.stack(np.meshgrid((u + 1) / 2 * W, v * L, indexing="ij"), -1), smooth=85, density=density)


def basis(p, d, up):
    """Matrix with +Y along d and +Z as close to up as possible."""
    y = np.asarray(d, float) / np.linalg.norm(d)
    z = np.asarray(up, float) - y * (np.asarray(up, float) @ y)
    z /= np.linalg.norm(z) + 1e-9
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = np.cross(y, z), y, z, p
    return M


def rubber_plant(h=1.35, seed_=6, density=.7, leaves=1.0):
    """Ficus elastica in a terracotta pot with a saucer, origin on the floor."""
    r = np.random.default_rng(seed_)
    pot = R._clean([(0, 0), (.118, 0), (.122, .004), (.150, .235), (.166, .238), (.170, .244), (.172, .292), (.168, .298), (.158, .298), (.152, .29), (.149, .25)])
    out = [lathe(pot[1:], "mat:terracotta", 36, density=density).at(0, .022, 0), lathe([(.0, .001), (.165, .001), (.178, .028), (.172, .030), (.160, .012)][1:], "mat:terracotta", 36, density=density),
           lathe([(.153, .268), (.07, .278), (0, .274)], "own:soil", 24, density=.5)]
    for k, (hh, lean, n) in enumerate(((h, .10, 27), (h * .80, .22, 22), (h * .56, .28, 16))):
        a0, n = k * 2.2 + .4, int(n * leaves)
        d = np.array([math.cos(a0), 0, math.sin(a0)])
        path = spline([d * .03 + [0, .26, 0], d * (.05 + lean * .35) + [0, .26 + hh * .4, 0], d * (.05 + lean * .8) + [0, .26 + hh * .75, 0], d * (.05 + lean) + [0, .26 + hh, 0]], 14)
        path[1:-1, [0, 2]] += r.normal(0, .004, (12, 2))
        out.append(tube(path, np.linspace(.0105, .0045, 14), "mat:driftwood", 8, density=.5))
        for i in range(n):
            f = .10 + .90 * (i + .5) / n
            p = np.array([np.interp(f, np.linspace(0, 1, 14), path[:, c]) for c in range(3)])
            a = a0 + i * 2.4 + r.normal(0, .25)
            el = np.interp(f, [.2, .8, 1], [.10, .55, 1.15]) + r.normal(0, .12)
            q = np.array([math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el)])
            L = r.uniform(.25, .34) * np.interp(f, [.2, .5, 1], [.95, 1.05, .70])
            pet = p + q * .045
            out.append(tube([p, (p + pet) / 2 + [0, .003, 0], pet], .0028, "own:leaf", 5, density=.3, caps=False))
            out.append(blade(L, L * r.uniform(.47, .56), r.uniform(.35, .95), r.uniform(.10, .28), .006, 4, 6, density=density, seed_=i).tf(basis(pet, q, (0, 1, 0)), RY(r.normal(0, 14))))
        tip = path[-1]
        out.append(tube([tip, tip + [0, .05, 0], tip + [.004, .10, .002]], np.array([.005, .0045, .0006]), "mat:terracotta", 6, density=.3, caps=False))
    return merge(out)


def trailing_plant(density=.8, seed_=9, reach=.52):
    """Pothos in a stoneware pot whose vines fall over the front of a shelf. Origin on the shelf, front +Z, edge at z = .12."""
    r = np.random.default_rng(seed_)
    pot = R._clean([(.050, 0), (.054, .004), (.066, .05), (.070, .10), (.069, .118), (.066, .120), (.063, .115), (.062, .09)])
    out = [lathe(pot, "own:stoneware", 32, density=density), lathe([(.063, .102), (0, .106)], "own:soil", 16, density=.3)]
    for k in range(8):
        a = r.uniform(-.2, 1.2) * math.pi if k > 3 else (.18 + .22 * k) * math.pi
        front = math.sin(a) > .25
        d = np.array([math.cos(a), 0, math.sin(a)])
        fall = r.uniform(.45, 1) * reach if front else r.uniform(.02, .06)
        z1 = .135 + r.uniform(0, .025)
        if front:
            x1 = d[0] * .17
            pts = [d * .03 + [0, .105, 0], d * .06 + [0, .150, 0], (x1 * .8, .085, .105), (x1, -.02, z1), (x1 + r.normal(0, .03), -fall * .5, z1 + .008), (x1 + r.normal(0, .05), -fall, z1)]
        else:
            pts = [d * .03 + [0, .105, 0], d * .07 + [0, .165, 0], d * .14 + [0, .13, 0], d * .19 + [0, fall, 0]]
        path = spline(pts, 26)
        out.append(tube(path[::2], .0019, "own:leaf", 5, density=.2, caps=False))
        i = 3 + int(r.integers(2))
        while i < 26:
            q = path[i] - path[i - 1]
            q /= np.linalg.norm(q)
            sd = np.cross(q, [0, 0, 1.0]) * (1 if (i // 2) % 2 else -1)
            dirn = q * .35 + sd * .75 + np.array([0, -.25, .55 if front else .1]) + r.normal(0, .18, 3)
            L = r.uniform(.050, .080) * np.interp(i, [0, 25], [1.12, .72])
            pet = path[i] + dirn / np.linalg.norm(dirn) * .022
            out.append(tube([path[i], pet], .0011, "own:leaf", 4, density=.15, caps=False))
            face = np.array([0, .45, 1.0]) if front else np.array([0, 1.0, .3])
            out.append(blade(L, L * .80, r.uniform(.3, .9), .16, .008, 4, 5, density=density, seed_=i, heart=True).tf(basis(pet, dirn + [0, -.35, 0], face + r.normal(0, .25, 3))))
            i += int(r.integers(2, 4))
    return merge(out)


# --- records, books, hi-fi -----------------------------------------------------------------------------------------------------
REC = json.loads((TEX / "records.json").read_text())
LP = .315


def record_run(length, r, density=1.0, lean=.0):
    """Records packed on a shelf along +X, spines towards +Z at z = 0. One sleeve maps one spine of the scan."""
    J = np.array(REC["joints"])
    scale = LP * (1505 / 983)                                             # width of the whole strip in metres
    cf, ct = R._new("chart"), R._new("chart")
    V, Fq, UV, LM, CH, PT = [], [], [], [], [], []
    x, i, m = 0.0, int(r.integers(len(J) - 1)), 0
    while True:
        i = (i + 1) % (len(J) - 1)
        w = (J[i + 1] - J[i]) * scale
        if x + w > length:
            break
        a = math.radians(lean + 1.1 * noise1(x * 7 + 3, 5))               # the row settles this way and that
        z = float(-abs(r.normal(0, .0022)) - (.007 * r.random() if r.random() < .10 else 0))
        h = LP - abs(r.normal(0, .0009))
        dx = math.tan(a) * h
        d = .03
        P = [(x, 0, z), (x + w, 0, z), (x + w + dx, h, z), (x + dx, h, z), (x + dx, h, z - LP), (x + w + dx, h, z - LP), (x, 0, z - d), (x + w, 0, z - d), (x + w + dx, h, z - d), (x + dx, h, z - d)]
        o = len(V)
        V += P
        u0, u1 = J[i] + .0004, J[i + 1] - .0004
        um = (u0 + u1) / 2
        flat = lambda k: [(P[c][0], P[c][1]) for c in k]
        for q, uv, lm, c in (((0, 1, 2, 3), [(u0, .004), (u1, .004), (u1, .996), (u0, .996)], flat((0, 1, 2, 3)), cf),
                             ((3, 2, 5, 4), [(u0, .985), (u1, .985), (u1, .995), (u0, .995)], [(P[c][0], -P[c][2]) for c in (3, 2, 5, 4)], ct),
                             ((1, 7, 8, 2), [(um, .01), (um, .01), (um, .99), (um, .99)], flat((1, 1, 2, 2)), cf),
                             ((6, 0, 3, 9), [(um, .01), (um, .01), (um, .99), (um, .99)], flat((0, 0, 3, 3)), cf)):
            Fq.append([o + k for k in q]); UV.append(uv); LM.append(lm); CH.append(c); PT.append(m)
        x += w + .0002
        m += 1
    return Geo(V, Fq, UV, LM, CH, "own:records", 20, density, part=np.array(PT) + R._new("part", m))


def sleeve(k, density=1.0):
    """One record sleeve, standing on y = 0, cover towards +Z, centre x = 0. k picks one of four covers."""
    g = rbox((LP, LP, .004), (0, LP / 2, 0), "own:covers", .0004, "y", "", density, jitter=False)
    p = g.v[np.maximum(g.f, 0)]
    g.uv = np.stack([(k % 2) * .5 + .003 + (p[..., 0] / LP + .5) * .494, .5 - (k // 2) * .5 + .003 + p[..., 1] / LP * .494], -1)
    return g


class Spines:
    """Lets roomlib.book use the modern atlas, with cover cloth in the colour of each spine."""
    d = json.loads((TEX / "books.json").read_text())

    def __init__(s, i):
        s.spines, s.pages, s.boards, s.base = [{**q, "board": [1, 1, 1]} for q in s.d["spines"]], s.d["pages"], s.d["spines"][i]["board"], 1.0


def modern(i, h, d=None, w=None, density=1.0, full=False):
    i %= len(Spines.d["spines"])
    w = w or float(np.clip(h * Spines.d["spines"][i]["aspect"] * 1.25, .011, .045))
    g = book(w, h, d or h * .74, Spines(i), i, density=density, full=full)
    v = g.v[np.maximum(g.f, 0)]
    n = np.cross(v[:, 2] - v[:, 0], v[:, 3] - v[:, 1])
    head = (n[:, 1] < -.9 * np.linalg.norm(n, axis=1)) & (v[..., 1].mean(1) > h / 2)       # roomlib.book turns these faces inwards
    for a in (g.f, g.uv, g.lm):
        a[head] = a[head][:, ::-1]
    if full:                                                            # the foot of the book, mirrored from its head
        foot = g.copy().drop(head)
        foot.v[:, 1] = h - foot.v[:, 1]
        foot.ch[:] = R._new("chart")
        g = merge(g, foot.flip())
    return g, w


def book_row(length, height, r, density=1.0):
    out, x = [], 0.0
    order = list(r.permutation(18))
    while x < length - .02:
        i = order.pop(0) if order else int(r.integers(18))
        h = min(height - .02, r.choice([.19, .21, .235, .26, .29]) * r.uniform(.97, 1.03))
        g, w = modern(int(i), h, density=density)
        if x + w > length:
            break
        out.append(g.at(x + w / 2, 0, -.004 - r.uniform(0, .022), ry=r.normal(0, .5)))
        x += w + r.uniform(.0004, .0016)
    a = 9.0
    g, w = modern(int(r.integers(18)), .225, density=density)              # the last one leans
    out.append(g.tf(T(x + .225 * math.sin(math.radians(a)) + w / 2 + .001, w / 2 * math.sin(math.radians(a)), -.012), RZ(a)))
    return merge(out)


def book_stack(ids, r, density=1.0, L=.27):
    y, out = 0.0, []
    for k, i in enumerate(ids):
        h = L * (1 - .07 * k) * r.uniform(.97, 1.03)
        g, w = modern(i, h, h * .76, density=density, full=True, w=r.uniform(.018, .034))
        out.append(g.tf(T(r.uniform(-.008, .008), y + w / 2, .10 - .01 * k + r.uniform(-.006, .006)), RY(r.uniform(-6, 6)), RZ(90), T(0, -h / 2, 0)))
        y += w + .0008
    return merge(out), y


def turntable(density=1.2):
    """Belt drive turntable on an oak plinth, a record on the platter, tonearm on its rest. Origin at the base centre."""
    W, D, H = .44, .35, .085
    out = [rbox((W, H - .02, D), (0, .02 + (H - .02) / 2, 0), "mat:walnut", .004, "x", "", density)]
    for x in (-1, 1):
        for z in (-1, 1):
            out.append(lathe([(.018, 0), (.021, .004), (.021, .016), (.016, .021)], "own:rubber", 18, density=.4).at(x * (W / 2 - .045), 0, z * (D / 2 - .045)))
    px = -.045
    out.append(lathe([(.150, 0), (.152, .003), (.152, .017), (.149, .020), (.142, .0205)], "own:chrome", 56, density=density).at(px, H, 0))
    grooves = [(.1505, .0208), (.1500, .0226), (.146, .0229)] + [(q, .0227 + .00012 * (k % 2)) for k, q in enumerate(np.linspace(.142, .062, 14))] + [(.052, .0226)]
    out.append(disc(lathe(grooves, "own:vinyl", 56, density=density, smooth=25)).at(px, H, 0))
    lab = lathe([(.052, .0226), (.050, .0231), (.0, .0231)], "own:covers", 32, density=density)
    lab.uv = np.array([.02, .10]) + (lab.lm - lab.lm.reshape(-1, 2).min(0)) * .05
    lab = disc(lab).at(px, H, 0)
    out.append(lab)
    out.append(lathe([(.0036, 0), (.0036, .032), (.002, .036), (0, .0365)], "own:chrome", 12, density=.4).at(px, H, 0))
    ax, az = W / 2 - .062, -D / 2 + .075
    out.append(lathe(R._clean([(.030, 0), (.030, .008), (.016, .012), (.013, .030), (.013, .046), (.009, .050), (0, .051)]), "own:chrome", 28, density=density).at(ax, H, az))
    arm = spline([(ax + .012, H + .042, az - .062), (ax, H + .042, az), (ax - .004, H + .041, az + .10), (ax - .012, H + .040, az + .165), (ax - .034, H + .037, az + .205)], 22)
    out.append(tube(arm, .0042, "own:chrome", 10, density=.8))
    d = arm[-1] - arm[-3]
    out.append(rbox((.015, .008, .034), (0, 0, .012), "own:rubber", .002, "z", "", .8).tf(T(*arm[-1]), RY(math.degrees(math.atan2(d[0], d[2])))))
    out.append(lathe([(.0, 0), (.013, 0), (.0145, .002), (.0145, .024), (.013, .026), (0, .026)], "own:chrome", 20, density=.7).tf(T(ax + .012, H + .042, az - .056), RX(-90)))
    for k, x in enumerate((-.17, -.135)):
        out.append(lathe([(.009, 0), (.009, .006), (.0075, .008), (0, .008)], "own:chrome", 16, density=.5).at(x, H, D / 2 - .030))
    return merge(out)


def speaker(w=.205, h=.34, d=.23, density=1.2):
    """Walnut bookshelf loudspeaker with bare drivers. Origin at the base centre, front +Z."""
    out = [rbox((w, h, d), (0, h / 2, 0), "mat:walnut", .003, "y", "-y", density)]
    out.append(quad((-w / 2 + .012, .012, d / 2 + .0008), (w / 2 - .012, .012, d / 2 + .0008), (w / 2 - .012, h - .012, d / 2 + .0008), (-w / 2 + .012, h - .012, d / 2 + .0008), "own:grille", density=density))
    for y, q in ((.125, .076), (.262, .036)):
        ring = R._clean([(q + .010, 0), (q + .010, .004), (q + .006, .006), (q, .0055), (q - .006, .009), (q * .80, .006), (q * .36, -.004 if q > .05 else .001), (q * .34, .002), (q * .2, .007), (0, .009)])
        out.append(lathe(ring, "own:rubber", 40, density=density, smooth=35).tf(T(0, y, d / 2 + .0008), RX(90)))
        for k in range(4):
            a = math.pi / 4 + k * math.pi / 2
            out.append(lathe([(.0032, 0), (.0028, .0014), (0, .0018)], "own:chrome", 8, density=.2).tf(T((q + .0065) * math.cos(a) * .97, y + (q + .0065) * math.sin(a) * .97, d / 2 + .0062), RX(90)))
    return merge(out)


def shelf(w=1.40, d=.36, density=1.0):
    """Open shelf of blackened steel angle and pine boards. Origin bottom left at the wall, x to the right, front +Z.
    Returns the frame and the heights of the boards."""
    top, a = 2.00, .032
    lv = [.17, .60, 1.03, 1.43, 1.80]
    out = []
    th = .004
    for x in (0, w):
        s = 1 if x == 0 else -1
        for z in (0, d):
            q = 1 if z == 0 else -1
            out.append(rbox((a, top, th), (x + s * a / 2, top / 2, z + (q * th / 2 if z == 0 else -th / 2)), STEEL, .0008, "y", "-y", density))
            out.append(rbox((th, top, a), (x + s * th / 2, top / 2, z + q * a / 2), STEEL, .0008, "y", "-y", density))
            out.append(rbox((.05, .006, .05), (x + s * .022, .003, z + q * .022), STEEL, .001, "x", "-y", .4))
    for y in lv:
        for z in (th, d - th):                                              # bearers of angle iron under each board
            q = 1 if z < d / 2 else -1
            out.append(rbox((w - 2 * th, a, th), (w / 2, y - .034 - a / 2, z + q * th / 2), STEEL, .0008, "x", "-x +x", density * .8))
        for x in (th * 1.5, w - th * 1.5):
            out.append(rbox((th, a, d - 2 * a), (x, y - .034 - a / 2, d / 2), STEEL, .0008, "z", "-z +z", density * .5))
        for x in (.014, w - .014):
            for yy in (y - .050,):
                out.append(lathe([(.0075, 0), (.0075, .003), (.004, .0055), (0, .006)], STEEL, 6, density=.4, smooth=20).tf(T(x, yy, d), RX(90)))
        out.append(pine((w - 2 * th - .004, .034, d - 2 * th - .004), (w / 2, y - .017, d / 2), "x", .0030, "", density))
    for s in (0, 1):                                                        # flat bar cross at the back
        p, q = np.array([.02, .20 if s == 0 else 1.75, -.002]), np.array([w - .02, 1.75 if s == 0 else .20, -.002])
        L = np.linalg.norm(q - p)
        out.append(rbox((L, .022, .003), (0, 0, 0), STEEL, .0006, "x", "-z", density * .5).tf(T(*((p + q) / 2 + [0, 0, .003 * s])), RZ(math.degrees(math.atan2(q[1] - p[1], q[0] - p[0])))))
    return merge(out), lv


def crate_box(w, h, d, density=1.0):
    """Archive box in brown board with a lid and a small label frame."""
    lab = rbox((.075, .042, .0012), (0, h * .46, d / 2 + .0012), "own:stoneware", .0004, "x", "-z", density)
    rim = frame_rect(.070, .037, [(.004, 0), (.004, .002), (0, .002), (0, 0)], "mat:aged-brass", cy=h * .46, z=d / 2 + .0014, density=.5)
    return merge(rbox((w, h - .012, d), (0, (h - .012) / 2, 0), "own:kraft", .0015, "x", "-y", density),
                 rbox((w + .005, .045, d + .005), (0, h - .0225, 0), "own:kraft", .0020, "x", "", density), lab, rim)


# --- lamps, iron, furniture -------------------------------------------------------------------------------------------------------
def dome(rad=.16, h=.125, outer="own:enamel-black", density=1.2, segs=40):
    """Enamelled steel shade, open below. Origin at the neck on top; the bulb hangs at y = -h * .62."""
    prof = [(.022, 0), (.028, -.004), (.040, -.014)] + [(.040 + (rad - .046) * math.sin(q) ** .92, -.014 - (h - .030) * (1 - math.cos(q)) ** .95) for q in np.linspace(.12, math.pi / 2, 9)] + [(rad - .002, -h + .008), (rad + .004, -h + .001)]
    prof = R._clean(prof)[::-1]
    o = lathe(prof, outer, segs, density=density, smooth=60)
    i = lathe((prof * [1, 1] - [.0022, .0008])[::-1], "own:enamel-white", segs, density=density, smooth=60)
    th = np.linspace(0, 2 * np.pi, segs + 1)
    lip = tube(np.stack([(rad + .003) * np.cos(th), np.full(segs + 1, -h + .001), (rad + .003) * np.sin(th)], 1), .0022, outer, 6, closed=True, density=.4)
    neck = lathe(R._clean([(0, .058), (.010, .058), (.012, .054), (.012, .046), (.021, .040), (.024, .034), (.024, .006), (.030, .002), (.030, -.006)])[::-1], outer, 28, density=density)
    hold = lathe([(.0, -.022), (.017, -.022), (.018, -.044), (.0, -.046)][::-1], "own:rubber", 18, density=.5)
    bulb = lathe([(.0, -.105), (.012, -.103), (.024, -.092), (.029, -.077), (.026, -.063), (.016, -.050), (.013, -.044)], "own:bulb", 18, density=.4)
    return merge(o, i, lip, neck, hold, bulb)


def floor_lamp(density=1.1):
    """Machinist's floor lamp: cast base, steel column, counterweighted arm and an enamel dome over the sofa.
    Origin at the base; the arm reaches along -X. Returns the lamp and the position of the bulb."""
    out = [lathe(R._clean([(.128, 0), (.130, .003), (.130, .016), (.124, .021), (.060, .028), (.030, .036), (.022, .050), (.020, .078), (.016, .082)]), "own:enamel-black", 48, density=density)]
    disc(out[0])
    out.append(tube([(0, .06, 0), (0, 1.44, 0)], .0105, STEEL, 16, density=density))
    out.append(lathe(R._clean([(.016, 0), (.018, .002), (.018, .034), (.016, .036)]), "mat:aged-brass", 20, density=.6).at(0, .74, 0))
    pv = np.array([0, 1.46, 0])
    out.append(lathe(R._clean([(.0, -.020), (.019, -.020), (.021, -.017), (.021, .017), (.019, .020), (0, .020)]), "own:enamel-black", 24, density=.8).tf(T(*pv), RX(90)))
    out.append(tube([pv + [0, 0, .018], pv + [0, 0, .040]], .005, "mat:aged-brass", 10, density=.4))
    out.append(rbox((.050, .013, .006), pv + [0, 0, .043], "mat:aged-brass", .002, "x", "", .6))
    d = np.array([-.968, .25, 0]); d /= np.linalg.norm(d)
    a, b = pv - d * .115, pv + d * .66
    out.append(tube([a, pv, b], .0075, STEEL, 14, density=density))
    M = basis(a, -d, (0, 0, 1))
    out.append(lathe(R._clean([(0, -.02), (.032, -.02), (.036, -.016), (.036, .046), (.032, .050), (0, .050)]), "own:enamel-black", 32, density=.9).tf(M))
    out.append(sphere(.015, "mat:aged-brass", 18, 10, density=.5).at(*b))
    tilt = T(*b) @ RZ(-9) @ RX(4) @ T(0, -.074, 0)
    out.append(dome(.158, .128, "own:enamel-green", density).tf(tilt))
    # cloth covered flex, clipped to the column
    fx = spline([(b[0] + .01, b[1] + .012, .006), (b[0] * .62, b[1] - .105, .016), (-.10, 1.475, .020), (-.012, 1.38, .017), (-.002, .9, .0145), (.001, .4, .0145), (.004, .10, .018)], 40)
    out.append(tube(fx, .0030, "own:rubber", 6, density=.3))
    fl = spline([(.010, .070, -.012), (.045, .034, -.05), (.10, .010, -.105), (.10, .0035, -.16), (.05, .0035, -.235), (-.02, .0035, -.32)], 22)
    out.append(tube(fl, .0032, "own:rubber", 6, density=.3))
    bulb = (tilt @ np.array([0, -.080, 0, 1]))[:3]
    return merge(out), bulb


def gooseneck(density=1.1, reach=.33):
    """Black enamel barn light on a bent steel pipe. Origin at the wall plate, reaching to +Z. Returns lamp and bulb position."""
    out = [lathe(R._clean([(0, 0), (.052, 0), (.054, .003), (.050, .009), (.022, .014), (.018, .026), (.0, .026)])[1:], "own:enamel-black", 30, density=density).tf(RX(90))]
    arm = spline([(0, 0, .012), (0, .03, .06), (0, .115, .115), (0, .165, .20), (0, .150, .285), (0, .092, reach)], 30)
    out.append(tube(arm, .0095, "own:enamel-black", 12, density=density))
    M = T(0, .092 - .050, reach + .014) @ RX(16)
    out.append(dome(.150, .118, "own:enamel-black", density).tf(M))
    return merge(out), (M @ np.array([0, -.080, 0, 1]))[:3]


def radiator(n=14, h=.50, pitch=.060, density=.6):
    """Old cast iron column radiator, two columns deep, along X. Origin on the floor under the centre."""
    out = []
    y0, y1, a, q = .085, h, .048, .030
    loop = np.array(arc_pts(a - q, y1 - q, q, 0, 90, 3) + arc_pts(-a + q, y1 - q, q, 90, 180, 3) + arc_pts(-a + q, y0 + q, q, 180, 270, 3) + arc_pts(a - q, y0 + q, q, 270, 360, 3))
    loop = np.vstack([loop, loop[:1]])
    for i in range(n):
        x = (i - (n - 1) / 2) * pitch
        out.append(tube(np.stack([np.full(len(loop), x), loop[:, 1], loop[:, 0]], 1), .0165, "own:enamel-black", 8, closed=True, density=density))
        out.append(tube([(x, y0 + .02, 0), (x, y1 - .02, 0)], .010, "own:enamel-black", 6, density=density * .6, caps=False))
    L = (n - 1) * pitch / 2
    for y in (y0 + .004, y1 - .004):
        out.append(tube([(-L - .02, y, 0), (L + .02, y, 0)], .021, "own:enamel-black", 10, density=density))
    for x in (-L, L):
        out.append(tube([(x, 0, .046), (x, .05, .046), (x, .09, .040)], np.array([.018, .012, .015]), "own:enamel-black", 8, density=.4))
    out.append(lathe(R._clean([(.012, 0), (.012, .03), (.020, .035), (.020, .055), (.012, .06), (.010, .085), (.024, .09), (.026, .115), (.0, .12)]), "mat:aged-brass", 18, density=.6).at(-L - .055, .052, 0))
    out.append(tube([(-L - .055, 0, 0), (-L - .055, .06, 0)], .0105, STEEL, 10, density=.4, caps=False))
    return merge(out)


def stool(h=.62, density=1.1):
    """Workshop stool: turned pine seat on four splayed steel legs with a foot ring."""
    s = lathe(R._clean([(0, h - .030), (.150, h - .030), (.160, h - .026), (.164, h - .018), (.163, h - .008), (.156, h - .002), (.140, h), (.08, h - .003), (0, h - .004)])[1:], PINE, 44, density=density)
    disc(s)
    v = s.v[np.maximum(s.f, 0)]
    s.uv = np.stack([.198 + v[..., 0] * .39, v[..., 2] + .3], -1)              # one wide plank across the seat
    out = [s]
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        c, n = math.cos(a), math.sin(a)
        out.append(tube([(.115 * c, h - .03, .115 * n), (.150 * c, h * .45, .150 * n), (.182 * c, .006, .182 * n)], .0095, STEEL, 10, density=density))
        out.append(lathe([(.012, 0), (.013, .004), (.012, .016)], "own:rubber", 12, density=.3).at(.183 * c, 0, .183 * n))
    th = np.linspace(0, 2 * np.pi, 41)
    out.append(tube(np.stack([.166 * np.cos(th), np.full(41, .20), .166 * np.sin(th)], 1), .0065, STEEL, 8, closed=True, density=.8))
    out.append(tube(np.stack([.120 * np.cos(th), np.full(41, h - .040), .120 * np.sin(th)], 1), .008, STEEL, 8, closed=True, density=.5))
    return merge(out)


def mug(density=1.2):
    p = R._clean([(.0, .001), (.032, .001), (.036, .004), (.040, .02), (.0405, .070), (.0395, .086), (.0385, .087), (.0370, .086), (.0372, .03), (.030, .012), (0, .010)])
    ear = spline([(.039, .070, 0), (.058, .068, 0), (.066, .048, 0), (.056, .026, 0), (.039, .022, 0)], 14)
    cof = disc(lathe([(.037, .066), (0, .066)], "own:soil", 20, density=.6))
    return merge(lathe(p[1:], "own:stoneware", 32, density=density), tube(ear, .0045, "own:stoneware", 8, density=.7, caps=False), cof)


def wall_clock(rad=.150, density=1.2):
    """Factory clock facing +Z, back on z = 0."""
    out = [lathe(R._clean([(rad + .012, 0), (rad + .016, .010), (rad + .016, .040), (rad + .010, .048), (rad + .001, .050), (rad - .002, .044), (rad - .002, .034)]), "own:enamel-black", 56, density=density).tf(RX(90))]
    f = disc(lathe([(rad, .034), (0, .034)], "own:clock", 56, density=density)).tf(RX(90))
    p = f.v[np.maximum(f.f, 0)]
    f.uv = p[..., :2] / (2 * rad * 1.03) + .5
    out.append(f)
    for ang, L, wd, z in ((-(16 + 47 / 60) % 12 * 30, .085, .0065, .038), (-47 * 6, .122, .0045, .040)):
        out.append(polygon([(x, y, 0) for x, y in ((-wd, -.026), (wd, -.026), (wd * .6, L), (-wd * .6, L))], "own:ebony", (0, 0, 1), .8).tf(T(0, 0, z), RZ(ang)))
    out.append(lathe([(.008, .036), (.007, .043), (0, .044)], "own:ebony", 14, density=.4).tf(RX(90)))
    return merge(out)


def anchor_plate(rad=.105, density=1.0):
    """Cast iron pattress plate of a tie rod."""
    prof = R._clean([(rad, 0), (rad, .010), (rad - .006, .014), (rad - .020, .012), (rad * .45, .016), (rad * .40, .024), (.026, .026), (0, .026)])
    out = [disc(lathe(prof, STEEL, 40, density=density)).tf(RX(90))]
    for k in range(6):
        out.append(rbox((rad * .62, .011, .012), (rad * .56, 0, .016), STEEL, .003, "x", "-z -x", density * .6).tf(RZ(k * 60)))
    out.append(lathe([(.021, .026), (.021, .044), (.018, .047), (0, .047)], STEEL, 6, density=.7, smooth=20).tf(RX(90)))
    out.append(lathe([(.010, .047), (.010, .060), (.008, .062), (0, .062)], STEEL, 12, density=.4).tf(RX(90)))
    return merge(out)


def fire_door(w=1.42, h=2.25, density=.7):
    """Sliding warehouse door: riveted steel sheets on a steel frame, hung from an inclined track. Origin at the bottom centre
    on the wall plane, facing +Z."""
    leaf = rbox((w, h, .045), (0, h / 2 + .012, .060), "own:door", .003, "y", "-z", density, jitter=False)
    s, out = .062, [leaf]
    for x in (-1, 1):
        out.append(rbox((s, h, .008), (x * (w - s) / 2, h / 2 + .012, .086), "own:door", .0015, "y", "-z", density))
    ys = [s / 2 + .012, h * .36, h * .68, h + .012 - s / 2]
    for y in ys:
        out.append(rbox((w - 2 * s, s, .008), (0, y, .086), "own:door", .0015, "x", "-z -x +x", density))
    riv = [(x * (w - s) / 2, y) for x in (-1, 1) for y in np.arange(.06, h, .115)] + [(x, y) for y in ys for x in np.linspace(-w / 2 + .15, w / 2 - .15, 10)]
    out += [lathe([(.0080, 0), (.0066, .0034), (0, .005)], STEEL, 7, density=.2).tf(T(x, y, .090), RX(90)) for x, y in riv]
    for g in out:                                                       # one skin over the whole leaf, UV0 0..1
        g.set(mat="own:door")
        p = g.v[np.maximum(g.f, 0)]
        g.uv = np.stack([p[..., 0] / w * .99 + .5, (p[..., 1] - .012) / h * .99 + .005], -1)
    out.append(rbox((w * 1.72, .058, .010), (-w * .34, h + .15, .050), STEEL, .002, "x", "", density))
    for x in np.linspace(-w * 1.15, w * .48, 6):
        out.append(tube([(x, h + .15, 0), (x, h + .15, .060)], .011, STEEL, 6, density=.3))
    for x in (-w * .32, w * .32):
        out.append(rbox((.056, .30, .008), (x, h - .005, .094), STEEL, .0015, "y", "", density))
        out.append(lathe(R._clean([(0, 0), (.052, 0), (.055, .003), (.050, .008), (.050, .018), (.055, .023), (.052, .026), (0, .026)])[1:-1], STEEL, 26, density=.6).tf(T(x, h + .215, .066), RX(90)))
        out.append(lathe([(.014, .0), (.014, .010), (0, .011)], STEEL, 6, density=.3, smooth=20).tf(T(x, h + .215, .096), RX(90)))
    out.append(tube([(-w / 2 + .125, .92, .086), (-w / 2 + .125, .93, .135), (-w / 2 + .125, 1.19, .135), (-w / 2 + .125, 1.20, .086)], .0095, STEEL, 10, density=.6))
    return merge(out)


def duct(L, rad=.14, density=.4):
    """Spiral duct along X with its folded seam, hung from two straps."""
    x, rr = [], []
    for k in range(int(L / .125)):
        x += [k * .125, k * .125 + .006, k * .125 + .012]
        rr += [rad, rad + .004, rad]
    p = np.stack([np.array(x) - L / 2, 0 * np.array(x), 0 * np.array(x)], 1)
    out = [tube(p, np.array(rr), "own:galvanised", 16, density=density, smooth=50)]
    for q in (-.36, .30):
        th = np.radians(np.linspace(-90, 270, 25))
        out.append(tube(np.stack([np.full(25, q * L), (rad + .006) * np.sin(th), (rad + .006) * np.cos(th)], 1), .004, STEEL, 5, closed=True, density=.2))
        out.append(tube([(q * L, rad, 0), (q * L, rad + .25, 0)], .004, STEEL, 6, density=.2))
    return merge(out)


def rug(w, d, cx, cz, turn):
    """Thin, worn flat rug: uneven outline, soft ripples, short cotton fringe."""
    nx, nz = 56, 38
    u, v = np.meshgrid(np.linspace(0, 1, nx + 1), np.linspace(0, 1, nz + 1), indexing="ij")
    x = (u - .5) * w + .010 * noise1(v * 5, 3) * (2 * u - 1)
    z = (.5 - v) * d + .009 * noise1(u * 6, 4) * (1 - 2 * v)
    e = np.minimum(np.minimum(u, 1 - u) * w, np.minimum(v, 1 - v) * d)
    y = .0050 * smoothstep(0, .010, e) + .0030 * (noise3(np.stack([x * 2.4, 0 * x, z * 2.4], -1), 8) + .35) * smoothstep(.02, .25, e) + .0008
    y += .011 * np.exp(-(((x * .8 + z * .6) - .74) / .030) ** 2) * smoothstep(.0, .30, .5 - np.abs(v - .30)) * smoothstep(0, .1, e)      # one lazy fold
    P = np.stack([x, y, z], -1)
    out = [grid(P, "own:rug", uv=np.stack([u, v], -1), smooth=80, density=1.25)]
    rim = np.concatenate([P[:, 0], P[-1, 1:], P[::-1, -1][1:], P[0, ::-1][1:]])
    out.append(grid(np.stack([rim * [1, 0, 1], rim], 1), "own:rug-fringe", smooth=60, density=.5))
    r = np.random.default_rng(21)
    for sx, col in ((-1, 0), (1, nx)):
        n = 190
        for i in range(n):
            if r.random() < .07:
                continue
            q = (i + .5 + r.uniform(-.25, .25)) / n
            p = np.array([np.interp(q, v[col], P[col, :, k]) for k in range(3)])
            L, a = r.uniform(.018, .042), r.normal(0, .45)
            k = np.array([p + [sx * L * f * math.cos(a), 0, L * f * math.sin(a) + .003 * math.sin(f * 5 + i) * f] for f in (0, .5, 1)])
            k[:, 1] = [.0030, .0024, .0012]
            out.append(tube(k, np.array([.0014, .0014, .0005]), "own:rug-fringe", 3, density=.35, caps=False, flat=1.7))
    return merge(out).at(cx, F, cz, ry=turn)


def ladder(h=2.25, w=.40, density=.8):
    """Old pine ladder, standing on y = 0 in the XY plane."""
    out = [pine((.030, h, .068), (s * (w / 2 + .015), h / 2, 0), "y", .004, "", density) for s in (-1, 1)]
    for k in range(7):
        y = .26 + k * .29
        out.append(tube([(-w / 2, y, 0), (w / 2, y, 0)], .0155, "mat:oak", 10, density=density * .7, caps=False))
        out += [lathe([(.0165, 0), (.0150, .0012), (0, .0014)], "mat:oak", 10, density=.2).tf(T(s * (w / 2 + .030), y, 0), RZ(-90 * s)) for s in (-1, 1)]
    return merge(out)


def record_crate(r, density=.8):
    """Slatted pine crate full of records, spines up front. Origin at the bottom centre."""
    w, d, h, t_ = .40, .34, .27, .012
    out = [pine((w, .080, t_), (0, .042 + k * .092, s * (d / 2 - t_ / 2)), "x", .0015, "", density) for k in range(3) for s in (-1, 1)]
    out += [pine((t_, .080, d - 2 * t_), (s * (w / 2 - t_ / 2), .042 + k * .092, 0), "z", .0015, "", density) for k in range(3) for s in (-1, 1)]
    out += [pine((.024, h, .024), (sx * (w / 2 - .024), h / 2, sz * (d / 2 - .024)), "y", .0015, "", density * .6) for sx in (-1, 1) for sz in (-1, 1)]
    out.append(pine((w - .03, .010, d - .03), (0, .012, 0), "x", .001, "", .3))
    out.append(record_run(.318, r, density, 2.0).at(-.166, .018, d / 2 - .040))
    return merge(out)


def pine_table(w=2.0, d=.80, h=.75, density=.5):
    out = [pine((w, .045, d), (0, h - .0225, 0), "x", .003, "", density)]
    for s in (-1, 1):
        out += [rbox((.05, h - .045, .05), (s * (w / 2 - .12), (h - .045) / 2, q * (d / 2 - .08)), STEEL, .002, "y", "-y +y", density) for q in (-1, 1)]
        out.append(rbox((.05, .05, d - .21), (s * (w / 2 - .12), h - .07, 0), STEEL, .002, "z", "", density))
    out.append(rbox((w - .29, .04, .04), (0, .16, 0), STEEL, .002, "x", "", density))
    return merge(out)


# --- the room -----------------------------------------------------------------------------------------------------------------------
LAMPS = {}


def build():
    from loft_sofa import sofa
    seed(31)
    r = np.random.default_rng(5)
    room = Room("loft", OWN, gain=GAIN)
    H, L = TOP - F, ZF - ZB
    back, left = T(-X, F, ZB), T(-X, F, ZF) @ RY(90)
    right, front = T(X, F, ZB) @ RY(-90), T(X, F, ZF) @ RY(180)
    lz = lambda z: ZF - z

    # shell
    room.add(pine_floor(-X, X, ZB, ZF, density=1.15))
    room.add(quad((-X - .05, TOP, ZB - .05), (X + .05, TOP, ZB - .05), (X + .05, TOP, ZF + .05), (-X - .05, TOP, ZF + .05), CONCRETE, grain=0, density=.5))
    bh = H - BEAM - .003                                                # bricks stop under the back beam
    n_c = int(bh / COURSE) * COURSE
    room.add(brick_wall(2 * X, n_c, density=1.0, seed_=11, near=(1.35, 0, 6.8, 2.45), hidden=[(X + COL[0] + .13, 0, X + COL[1] - .13, H)]).tf(back), wall(2 * X, H - n_c + .0, "own:mortar", density=.1).at(0, n_c, 0).tf(back))
    ops = [(lz(z) - w / 2, WIN_Y, w, WIN_H) for z, w in WIN]
    room.add(brick_wall(L, H, ops, density=1.35, seed_=12).tf(left))
    room.add(brick_wall(L, H, density=.75, seed_=13, mat=WHITE, bed="mat:limewash-plaster", relief=.0070, hidden=[(1.87, 0, 3.03, 2.20)]).tf(right))
    room.add(wall(2 * X, H, BRICK, density=.45).tf(front))

    # windows with brick reveals, concrete lintel and sill
    for i, (z, w) in enumerate(WIN):
        M = T(-X, F + WIN_Y, z) @ RY(90)
        for s in (-1, 1):
            rev = brick_wall(REVEAL, WIN_H, density=1.1 if i == 0 else .7, seed_=20 + i * 2 + s)
            room.add(rev.tf(M, T(s * w / 2, 0, 0 if s < 0 else -REVEAL), RY(90 if s < 0 else -90)))
        room.add(rbox((w - .006, .05, REVEAL + .035), (0, -.022, -REVEAL / 2 + .0175), CONCRETE, .006, "y", "-x +x", 1.0).tf(M))
        room.add(concrete((w + .44, 2 * COURSE - .004, REVEAL + .012), (0, WIN_H + COURSE, -REVEAL / 2 + .006), "x", .8, .006, "-z").tf(M))
        room.add(steel_window(w - .012, WIN_H - .012, density=1.0 if i == 0 else .7, seed_=3 + i).tf(M, T(0, .008, -REVEAL + .075)))
        room.add(quad((-w / 2 - .2, -.03, -REVEAL - .002), (w / 2 + .2, -.03, -REVEAL - .002), (w / 2 + .2, .012, -REVEAL - .002), (-w / 2 - .2, .012, -REVEAL - .002), CONCRETE, density=.05).tf(M))
    vw, vh = 12.0, 8.0
    for i in range(3):
        a = -17.0 + i * vw
        g = quad((a, -3.3, 0), (a + vw, -3.3, 0), (a + vw, -3.3 + vh, 0), (a, -3.3 + vh, 0), "own:window-view", density=.02)
        g.uv = g.lm / np.array([vw, vh])
        if i % 2 == 0:
            g.uv[..., 0] = 1 - g.uv[..., 0]
        room.add(g.tf(T(-X - 5.4, 0, 1.0), RY(90)))

    # concrete frame: column, beams along the back wall and across the room
    x0, x1, zc = COL
    yb = TOP - BEAM
    room.add(concrete((x1 - x0, yb - F, zc - ZB + .02), ((x0 + x1) / 2, (yb + F) / 2, (zc + ZB) / 2 - .01), "y", 1.2, .014, "-y +y -z"))
    room.add(concrete((2 * X, BEAM, .36), (0, yb + BEAM / 2, ZB + .18), "x", 1.0, .014, "-x +x -z +y"))
    room.add(concrete((2 * X, BEAM, .34), (0, yb + BEAM / 2, 2.09), "x", .6, .014, "-x +x +y"))
    room.add(concrete((2 * X, BEAM, .34), (0, yb + BEAM / 2, ZF - .17), "x", .4, .014, "-x +x +y +z"))
    for z0, z1 in ((ZB + .36, 1.92), (2.26, ZF - .34)):
        room.add(concrete((.30, BEAM * .8, z1 - z0), ((x0 + x1) / 2, TOP - BEAM * .4, (z0 + z1) / 2), "z", .6, .012, "-z +z +y"))
        room.add(concrete((.30, BEAM * .8, z1 - z0), (-1.45, TOP - BEAM * .4, (z0 + z1) / 2), "z", .5, .012, "-z +z +y"))
    room.add(concrete((.30, yb - F, .20), (-X + .10, (yb + F) / 2, 2.09), "y", .7, .012, "-y +y").tf(T(0, 0, 0)))
    room.add(duct(2 * X - .1).at(0, TOP - .56, 1.10))
    for z in (.42, 3.3):                                               # sprinkler pipe with its hangers
        room.add(tube([(-X, TOP - .30, z), (X, TOP - .30, z)], .017, "own:enamel-black", 10, density=.25))

    # on the brick: conduit, two barn lights, tie rod plates, the framed print
    yl, zc_ = 1.56, ZB + .020
    room.add(tube([(-.62, yl + .10, zc_), (.62, yl + .10, zc_), (x0 - .04, yl + .10, zc_), (x0 - .012, yl + .10, zc_ + .004)], .0105, "own:galvanised", 10, density=.8))
    for sx in (-1, 1):
        lamp, b = gooseneck()
        M = T(sx * .62, yl, ZB + .006)
        room.add(lamp.tf(M))
        LAMPS[f"goose{sx}"] = (M @ np.r_[b, 1])[:3]
        room.add(rbox((.075, .075, .046), (sx * .62, yl + .10, ZB + .027), "own:galvanised", .004, "y", "-z", .8))
        room.add(anchor_plate().at(sx * 1.02, .93, ZB + .006, rz=11 * sx))
    for x in (-.31, 0, .31, .92):
        room.add(rbox((.020, .034, .004), (x, yl + .10, zc_ + .0115), "own:galvanised", .001, "y", "", .4))
    sw = (x0 + .075, .40)                                              # switch box on the column, fed from above
    room.add(tube([(sw[0], yb, zc + .013), (sw[0], sw[1] + .05, zc + .013)], .0095, "own:galvanised", 10, density=.8))
    room.add(rbox((.076, .118, .044), (sw[0], sw[1], zc + .022), "own:galvanised", .005, "y", "-z", 1.2),
             rbox((.024, .040, .012), (sw[0], sw[1], zc + .048), "own:rubber", .003, "y", "-z", 1.0))
    for y in (.75, 1.25, 1.75):
        room.add(rbox((.034, .018, .004), (sw[0], y, zc + .024), "own:galvanised", .001, "x", "", .4))
    for y in (.02, .62, 1.72):                                          # tie holes of the formwork
        for x in (x0 + .16, x1 - .11):
            hole = merge(lathe([(.0165, 0), (.0150, .0014), (.0125, .0004)], CONCRETE, 18, density=.5), lathe([(.0125, .0004), (0, .0004)], "own:void", 14, density=.4))
            room.add(hole.tf(T(x, y, zc), RX(90)))
    room.add(wall_clock().at((x0 + x1) / 2 + .02, 1.26, zc))
    pw, ph = .62, .841
    room.add(picture(pw, ph, "own:print", slip="own:ebony", width=.024, density=1.2).at(-2.30, .94, ZB + .009, rz=.35))

    # sofa group
    room.add(sofa(.9).at(-2.415, F, -.075, ry=1.2))
    lamp, b = floor_lamp()
    M = T(-1.375, F, -.27) @ RY(33)
    room.add(lamp.tf(M))
    LAMPS["floor"] = (M @ np.r_[b, 1])[:3]
    room.add(rug(2.55, 1.70, -.20, 1.42, 3.2))
    room.add(rubber_plant().at(-2.86, F, .98, ry=20))
    room.add(radiator().tf(T(-X + .12, F, 3.22), RY(90)))
    for (z, kind, k, m) in ((1.62, "bottle", .62, "mat:celadon-glaze"), (1.45, "beaker", .55, "mat:terracotta"), (2.55, "ginger", .7, "mat:terracotta")):
        room.add(vase(kind, m, k, 22).at(-X - .13, F + WIN_Y + .003, z))

    # shelf wall on the right
    fr, lv = shelf()
    sx, dz = 1.86, ZB + .012
    M = T(sx, F, dz)
    room.add(fr.tf(M))
    zf = .36 - .018
    put = lambda g, x, k, z=0.0, **a: room.add(g.at(x, lv[k] + .0004, z, **a).tf(M))
    put(record_run(.545, r, 1.1, .6), .040, 0, zf)
    put(record_run(.50, r, 1.1, -1.0), .835, 0, zf - .004)
    put(sleeve(0), .715, 0, .215, rx=-11, ry=-3)
    put(sleeve(1), .725, 0, .170, rx=-9, ry=2)
    put(record_run(.66, r, 1.1, -.8), .650, 1, zf - .002)
    put(speaker(), .165, 1, .19, ry=2)
    st, y = book_stack([8, 13, 1], r, 1.0, .30)
    room.add(st.at(.44, lv[1], .19, ry=4).tf(M))
    room.add(vase("bowl", "mat:celadon-glaze", .62).at(.43, lv[1] + y, .19).tf(M))
    put(turntable(), .345, 2, .19)
    put(speaker(), 1.20, 2, .19, ry=-3)
    put(sleeve(2, 1.2), .82, 2, .115, rx=-13, ry=-4)
    put(sleeve(3, 1.2), .90, 2, .070, rx=-10, ry=3)
    put(vase("bottle", "mat:verdigris-bronze", .55), .985, 2, .25)
    put(book_row(.46, .33, r), .040, 3, zf - .02)
    st, y = book_stack([4, 9, 16, 6], r, 1.0, .28)
    room.add(st.at(.80, lv[3], .19, ry=-3).tf(M))
    room.add(sphere(.045, "mat:petrified-wood", 28, 14).at(.80, lv[3] + y + .044, .21).tf(M))
    put(vase("ginger", "mat:terracotta", .72), 1.03, 3, .18)
    put(book_row(.13, .33, np.random.default_rng(8)), 1.17, 3, zf - .02)
    put(crate_box(.33, .17, .27), .21, 4, .18, ry=1.5)
    put(crate_box(.31, .13, .26), .58, 4, .175, ry=-2)
    put(trailing_plant(), 1.10, 4, .215)

    # stool in front of the column, with what is being read
    sp = T(1.475, F, .145)
    room.add(stool().tf(sp, RY(17)))
    st, y = book_stack([5, 7], np.random.default_rng(3), 1.2, .235)
    room.add(st.at(-.012, .618, -.02, ry=24).tf(sp))
    room.add(mug().at(.02, .618 + y, .004, ry=-40).tf(sp))

    # right wall: the old sliding door
    room.add(fire_door().tf(T(X, F, 1.85), RY(-90)))
    room.add(ladder().tf(T(X - .47, F, .27), RY(-90), RX(-11.2)))
    room.add(record_crate(r).tf(T(X - .24, F, .80), RY(-84)), sleeve(3, .6).tf(T(X - .47, F, .80), RY(-84), RX(-16)))

    # behind the viewer, only seen in reflections: glazed partition, long table, pendants
    room.add(steel_window(2.3, 2.25, 6, 5, (2, 4, 0, 4), .4, seed_=9, stay=False).at(4.6, 0, .06).tf(front), wall(2.36, 2.30, "own:void", density=.05).at(3.42, 0, .008).tf(front))
    room.add(pine_table().at(.7, F, 3.95), stool(.46, .4).at(.2, F, 3.38), stool(.46, .4).at(1.15, F, 3.36, ry=30))
    for x in (.25, 1.15):
        room.add(dome(.19, .15, "own:enamel-black", .6, 24).at(x, 1.12, 3.95), tube([(x, 1.17, 3.95), (x, TOP, 3.95)], .003, "own:rubber", 5, density=.2))
        LAMPS[f"pendant{x}"] = np.array([x, 1.04, 3.95])
    room.add(rubber_plant(1.1, 12, .4, .45).at(-2.7, F, 4.25))
    return room


def openings():
    return [((-X - .22, F + WIN_Y + WIN_H / 2, z), (1, 0, 0), w - .06, WIN_H - .06) for z, w in WIN]


def lights(rig):
    if rig == "day":
        rig_day(openings(), sky=1.0, tint=(.95, .94, 1.0), sun_dir=SUN, sun_strength=1.30, sun_color=(1.0, .80, .56), sun_angle=.42)
        area((.5, 1.05, 4.2), (0, .45, -.6), (3.4, 1.9), .20, (1.0, .95, .88))                    # bounce from the unseen half of the floor
        area((2.75, .75, 2.9), (2.55, .30, -.4), (1.2, 1.3), .30, (1.0, .93, .84))               # white wall and door side, into the shelf
    elif rig == "evening":
        rig_dusk(openings(), sky=.030)
        point(LAMPS["floor"], 13.0, WARM, .022)
        for s in (-1, 1):
            point(LAMPS[f"goose{s}"], 1.9, WARM, .022)
        for x in (.25, 1.15):
            point(LAMPS[f"pendant{x}"], 7.0, WARM, .03)
        area((.2, 1.05, 4.2), (0, .35, -.6), (3.4, 1.9), .085, (1.0, .84, .68))
        area((0, 1.75, 1.7), (0, 0, 1.6), (2.6, 2.2), .07, (1.0, .82, .64))
    else:
        rig_glow()


VIEWS = {  # position, target, vertical fov, resolution
    "main": ((0, .45, 1.6), (0, .28, 0), 45, (1280, 720)),
    "wide": ((0, .60, 3.0), (0, .35, -.3), 50, (1280, 720)),
    "left": ((1.7, .55, 1.9), (-1.5, .25, .2), 50, (1280, 800)),
    "right": ((-1.8, .55, 1.9), (1.5, .15, .1), 50, (1280, 800)),
    "sofa": ((-1.0, .42, 1.75), (-2.2, -.18, -.1), 42, (1100, 900)),
    "shelf": ((1.75, .42, 1.55), (2.5, .22, -.4), 48, (1000, 1000)),
    "hifi": ((2.05, .55, .85), (2.42, .33, -.4), 40, (1100, 900)),
    "lamp": ((-.6, .85, 1.0), (-1.7, .62, -.1), 42, (900, 1000)),
    "wall": ((.35, .75, .35), (-.75, .55, -.6), 48, (1100, 900)),
    "column": ((.75, .35, 1.25), (1.55, .10, -.1), 48, (900, 1100)),
    "window": ((.3, .5, 2.0), (-3.4, .55, 1.05), 55, (900, 1000)),
    "rug": ((-.9, .35, 2.7), (0, -.75, .9), 45, (1100, 900)),
    "front": ((0, .6, -.2), (.3, .4, 4), 70, (1280, 800)),
    "ceiling": ((0, .35, 3.0), (0, 1.5, -.6), 60, (1100, 900)),
}
EXPOSURE = {"day": 1.1, "evening": .35, "glow": .0}
INFO = {
    "id": "loft", "name": "Brick loft",
    "description": "An old warehouse floor in late light: reclaimed brick, board-marked concrete, steel windows, a cognac leather sofa and a wall of records.",
    "sunDirection": [round(float(v), 3) for v in np.array(SUN) / np.linalg.norm(SUN)], "keyColour": "#ffd9ab", "standSuggestion": "reclaimed-pine",
}


THUMB = ((.50, .52, 2.75), (.03, .13, -.1), 46)


def tank():
    """Planting of the thumbnail tank, the same assets as in the study in another order."""
    import room_study
    return room_study.TANK


def stand():
    """Pine cupboard in a blackened steel frame, for the thumbnail only."""
    w, d, h, a = 1.08, .48, -F - .002, .034
    p = [rbox((a, h - .04, a), (sx * (w - a) / 2, F + (h - .04) / 2, sz * (d - a) / 2), STEEL, .002, "y") for sx in (-1, 1) for sz in (-1, 1)]
    for y in (F + .10, -.04 - a / 2):
        p += [rbox((w - 2 * a, a, a), (0, y, sz * (d - a) / 2), STEEL, .002, "x") for sz in (-1, 1)] + [rbox((a, a, d - 2 * a), (sx * (w - a) / 2, y, 0), STEEL, .002, "z") for sx in (-1, 1)]
    p.append(pine((w + .03, .036, d + .03), (0, -.020, 0), "x", .004, "", 1))
    y0, y1 = F + .10 + a / 2 + .003, -.04 - a - .003
    for sx in (-1, 1):
        p.append(pine((w / 2 - a - .003, y1 - y0, .022), (sx * (w / 2 - a) / 2, (y0 + y1) / 2, d / 2 - .017), "y", .002, "", 1))
        p.append(tube([(sx * .045, -.30, d / 2 - .006), (sx * .045, -.30, d / 2 + .022), (sx * .045, -.42, d / 2 + .022), (sx * .045, -.42, d / 2 - .006)], .005, STEEL, 10))
        p.append(pine((.018, y1 - y0, d - 2 * a), (sx * (w / 2 - .02), (y0 + y1) / 2, 0), "y", .002, "", 1))
    g = merge(p)
    corner_normals(g)
    for i in np.unique(g.mat):
        ob, _ = to_object(g, "stand " + R.MATS[i], g.mat == i)
        ob.data.materials.append(cycles_material(Material(R.MATS[i]), ""))


def main():
    a = argv()
    stages = set(a.get("stage", "preview").split(","))
    if "all" in stages:
        stages |= {"bake", "export", "env", "thumb", "check"}
    check = lambda: check_glb(ROOT / "public/assets/rooms/loft/room.glb", ((-1.2, 1.2), (-.735, 1.1), (-.45, 2.6)))
    if stages == {"check"}:
        return check()
    room = build().finish(pack=bool(stages & {"bake", "post", "export"}), start=float(a["start"]) if "start" in a else None)
    rigs = a.get("rig", "day,evening,glow").split(",")
    if "preview" in stages:
        for rig in rigs:
            room.scene(rig)
            lights(rig)
            setup_cycles(int(a.get("samples", 160)))
            for v in a.get("views", "main").split(","):
                pos, tgt, fov, res = VIEWS[v]
                k = float(a.get("scale", 1))
                render(room.renders / f"{v}-{rig}.png", pos, tgt, fov, (int(res[0] * k), int(res[1] * k)), float(a.get("exposure", EXPOSURE[rig])) + math.log2(GAIN[rig]))
    if stages & {"bake", "post"}:
        for rig in rigs:
            if "bake" in stages:
                bake(room, rig, lambda: lights(rig), int(a.get("samples", 512)))
            room.glow_map(rig)                                          # with post alone only gains or glow values changed
            probe(room, rig, BRICK, (-1.2, .1, -.62), (1.2, 1.2, -.55))
            probe(room, rig, "own:rug", (-2, -1, 0), (2, 0, 3))
        post(room, "lightmaps", json.dumps({q: GAIN[q] for q in rigs}))
    if "export" in stages:
        export_glb(room)
        (room.out / "room.json").write_text(json.dumps(INFO, indent=2) + "\n")
    if "env" in stages:
        for rig in [q for q in rigs if q != "glow"]:
            room.scene(rig)
            lights(rig)
            setup_cycles(int(a.get("samples", 512)))
            panorama(room.cache / f"env-{rig}.npy")
        post(room, "panoramas", json.dumps({q: GAIN[q] for q in rigs if q != "glow"}))
    if "thumb" in stages:
        room.scene("day")
        lights("day")
        placeholder_tank(OWN, "own:tmp", "own:tmp", GAIN["day"], lamp=24, layout=tank())
        bpy.data.objects.remove(bpy.data.objects["tank own:tmp"])      # the panelled stand of the study does not belong here
        stand()
        setup_cycles(int(a.get("samples", 512)))
        k = float(a.get("scale", 1))
        render(room.renders / "thumb.png", *THUMB, (int(1280 * k), int(800 * k)), math.log2(GAIN["day"]) + float(a.get("exposure", EXPOSURE["day"])))
        im = bpy.data.images.load(str(room.renders / "thumb.png"))
        im.scale(640, 400)
        im.file_format = "WEBP"
        im.save(filepath=str(room.out / "thumb.webp"), quality=90)
    if "check" in stages:
        check()


if __name__ == "__main__":
    main()
