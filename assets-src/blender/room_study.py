"""The study: an antique library. Built with roomlib, see ROOMLIB.md.

blender --background --factory-startup --python room_study.py -- --stage preview --rig day --views main,left
stages: preview, bake, post, export, env, thumb, check, all; several with commas run in this order in one process,
for example --stage bake,export,env,thumb,check     (run study_textures.py once before)"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import roomlib as R
from roomlib import *

TEX = ROOT / "assets-src/renders/study/tex"
WOOD, FLAME = "own:mahogany", "own:mahogany-flame"      # straight grain for frames and mouldings, flame for the panels
BRASS, DAMASK = "mat:aged-brass", "mat:damask-wallpaper"
X, ZB, ZF, F, TOP = 2.9, -.6, 4.1, FLOOR, 2.45          # half width, back, front, floor, ceiling
DADO = .95                                               # height of the panelled dado above the floor
WIN = [(1.05, 1.20), (3.02, 1.10)]                       # windows in the left wall: centre z, width
WIN_Y, WIN_H = .40, 2.36                                 # sill above the floor, opening height
GAIN = {"day": 13.0, "evening": 12.0, "glow": 1.0}         # glow stays 1: rig_glow has one brightness for all rooms
WARM = (1.0, .75, .46)

OWN = {
    "own:mahogany": dict(albedo=TEX / "mahogany-albedo.webp", normal=TEX / "mahogany-normal.webp", orm=TEX / "mahogany-orm.webp", tile=.6, coat=.6, coat_rough=.12),
    "own:mahogany-flame": dict(albedo=TEX / "flame-albedo.webp", normal=TEX / "mahogany-normal.webp", orm=TEX / "mahogany-orm.webp", tile=1.0, coat=.7, coat_rough=.10),
    "own:books": dict(albedo=TEX / "books-albedo.webp", normal=TEX / "books-normal.webp", orm=TEX / "books-orm.webp", vcol=True, nscale=1.0),
    "own:leather": dict(albedo=TEX / "leather-albedo.webp", normal=TEX / "leather-normal.webp", orm=TEX / "leather-orm.webp", tile=.5, coat=.12, coat_rough=.3),
    "own:rug": dict(albedo=TEX / "rug-albedo.webp", normal=TEX / "rug-normal.webp", rough=.95, nscale=.8, sheen=(.06, .05, .045)),
    "own:rug-fringe": dict(color="#94835f", rough=.95),
    "own:velvet": dict(albedo=TEX / "velvet-albedo.webp", normal=TEX / "velvet-normal.webp", tile=.4, rough=.88, sheen=(.30, .24, .13), double=True),
    "own:engraving": dict(albedo=TEX / "engraving-albedo.webp", rough=.38, coat=.35, coat_rough=.04),
    "own:globe": dict(albedo=TEX / "globe-albedo.webp", rough=.36, coat=.5, coat_rough=.16),
    "own:clock-dial": dict(albedo=TEX / "dial-albedo.webp", normal=TEX / "dial-normal.webp", rough=.36, metal=.35),
    "own:window-view": dict(albedo=TEX / "window-view-albedo.webp", rough=1, bake=False, shadow=False, unlit=True, glow={"day": 6.4, "evening": (.30, .46, .86), "glow": 0}),
    "own:window-glass": dict(color="#dfe8e4", rough=.02, alpha=.10, glass=True, bake=False),
    "own:ebony": dict(color="#17110d", rough=.28, coat=.4),
    "own:gilt": dict(color="#b98a3e", rough=.34, metal=1),
    "own:blued-steel": dict(color="#1b2338", rough=.25, metal=1),
    "own:green-glass": dict(color="#0d4a2c", rough=.06, coat=1, coat_rough=.03, glow={"evening": (4.6, 4.4, 2.0)}),
    "own:opal-glass": dict(color="#ece6d8", rough=.2, glow={"evening": (8, 6.3, 4.2)}),
    "own:silk-shade": dict(color="#d9c7a2", rough=.8, double=True, glow={"evening": (6.4, 4.1, 2.2)}, light=True),
    "own:candle": dict(color="#e5dac0", rough=.5, glow={"evening": (1.6, 1.0, .5)}),
    "own:bulb": dict(color="#fff4e0", rough=.3, bake=False, shadow=False, glow={"evening": (8, 6.6, 4.6)}),
}


def shade_gradient(g, y0, y1, hot=.42):
    """Shades glow most near the bulb and fade towards the rims."""
    s = g.mat == R.mat_id("own:silk-shade")
    t = (g.v[np.maximum(g.f, 0)][..., 1] - y0) / (y1 - y0)
    k = .42 + .58 * np.exp(-((t - hot) / .42) ** 2)
    g.col[s] = k[s][..., None]
    return g


def dado(x0, x1, cols, density=1.0, base=True):
    """Panelled dado with skirting and chair rail along local +X."""
    w = x1 - x0
    o = [panelling(w, DADO - .17, cols, 1, WOOD, .085, .085, depth=.017, margin=.05, density=density, panel=FLAME).at(x0, .17, .022)]
    o.append(sweep([(x0, 0, .022), (x1, 0, .022)], "skirt_tall", WOOD, density=density * .8))
    o.append(sweep([(x0, DADO - .012, .0), (x1, DADO - .012, .0)], _rail(), WOOD, density=density))
    return merge(o)


def _rail():
    p = PROFILES["chair_rail"]() + [.018, 0]
    return np.vstack([[0.02, 0], p, [0, .068]])


def build():
    seed(20)
    atlas = SpineAtlas(TEX / "books.json")
    room = Room("study", OWN, gain=GAIN)

    # floor, ceiling ------------------------------------------------------------------------------------------
    room.add(quad((-X, F, ZF), (X, F, ZF), (X, F, ZB), (-X, F, ZB), "mat:herringbone-parquet", density=1.1))
    room.add(quad((-X, TOP, ZB), (X, TOP, ZB), (X, TOP, ZF), (-X, TOP, ZF), "mat:limewash-plaster", density=.7))
    loop = [(-X, 0, ZF), (-X, 0, ZB), (X, 0, ZB), (X, 0, ZF)]
    room.add(sweep([(a, TOP - .17, c) for a, _, c in loop], "plaster_cove", "mat:limewash-plaster", closed=True, density=.7))
    room.add(sweep([(a, 1.98, c) for a, _, c in loop], "picture_rail", WOOD, closed=True, density=.6))

    # back wall: centre bay, two library cases, narrow returns -------------------------------------------------
    H = TOP - F
    back = T(-X, F, ZB)
    room.add(wall(2 * X, H - DADO, DAMASK, density=1.0, uv_offset=(-X + .2, 0)).at(0, DADO, 0).tf(back))
    bay = 1.226                                                # the counter nosing ends just outside the clear box
    room.add(dado(X - bay, X + bay, [1, 1.45, 1], 1.0).tf(back))
    # solid wall behind all panelling and cases, so that joints never look out into the sky
    room.add(wall(2 * X, DADO, WOOD, density=.06).tf(back))
    cw, ch = 1.40, 2.66
    for sx in (-1, 1):
        props = {0: [(.98, .20)], 2: [(.10, .17)], 3: [(.86, .22)]} if sx < 0 else {0: [(.20, .21)], 1: [(1.02, .20)], 3: [(.12, .20)]}
        case, books = bookcase(cw, ch, atlas, WOOD, FLAME, base_h=.80, depth=.32, base_depth=.36, shelves=(.33, .31, .29, .27, .25, .22), hero_rows=(0, 1, 2, 3), props=props)
        M = T(-bay - cw if sx < 0 else bay, F, ZB)
        room.add(merge(case, books).tf(M))
        rx = X - bay - cw
        strip = merge(panelling(rx, H - .17 - .15, 1, [.78, 1.75], WOOD, .06, .085, margin=.03, density=.8, panel=FLAME).at(0, .15, .05),
                      sweep([(0, 0, .05), (rx, 0, .05)], "skirt_tall", WOOD, density=.6))
        room.add(strip.tf(T(-X if sx < 0 else X - rx, F, ZB)))
    # things that live on the shelves
    ys = shelf_levels(ch, .80, (.33, .31, .29, .27, .25, .22))
    zs = ZB + .20
    room.add(vase("ginger", "mat:verdigris-bronze", .92).at(-bay - cw + .05 + 1.08, F + ys[0], zs))
    room.add(ornament_box(.15, .09, .11).at(-bay - cw + .05 + .185, F + ys[2], zs + .02, ry=8))
    room.add(vase("bowl", "mat:verde-marble", .80).at(-bay - cw + .05 + .97, F + ys[3], zs))
    room.add(vase("beaker", "mat:terracotta", .85).at(bay + .05 + .30, F + ys[0], zs, ry=20))
    room.add(vase("bottle", "mat:aged-brass", .78).at(bay + .05 + 1.12, F + ys[1], zs))
    room.add(sphere(.062, "mat:petrified-wood", 32, 16).at(bay + .05 + .22, F + ys[3] + .075, zs), lathe([(.03, 0), (.034, .004), (.026, .012), (.024, .018), (.030, .024)], WOOD, 24).at(bay + .05 + .22, F + ys[3], zs))

    # picture with its light, sconces ---------------------------------------------------------------------------
    pw, ph, py = .44, .666, 1.075
    room.add(picture(pw, ph, "own:engraving", width=.036).at(0, py, ZB + .004))
    room.add(picture_light(.30).at(0, py + ph / 2 + .045, ZB + .02))
    for sx in (-1, 1):
        room.add(shade_gradient(wall_sconce(BRASS, reach=.080), .068, .158).at(sx * .90, .88, ZB))

    # left wall: two tall sash windows with velvet curtains ------------------------------------------------------
    left = T(-X, F, ZF) @ RY(90)
    lz = lambda z: ZF - z                                                     # local x on the left wall
    ops = [(lz(z) - w / 2, WIN_Y, w, WIN_H) for z, w in WIN]
    L = ZF - ZB
    room.add(wall(L, H, DAMASK, ops, density=.9).tf(left))          # full height, also behind the dado
    ar = .095
    e = sorted([(o[0] - ar, o[0] + o[2] + ar) for o in ops])
    room.add(dado(0, e[0][0], 1, .5).tf(left), dado(e[0][1], e[1][0], 1, .7).tf(left), dado(e[1][1], L, 1, .9).tf(left))
    for i, (z, w) in enumerate(WIN):
        d = 1.0 if i == 0 else .5
        win = sash_window(w, WIN_H, (3, 2), WOOD, density=d, panel=FLAME)
        room.add(win.tf(T(-X, F + WIN_Y, z), RY(90)))
        ap = merge(panelling(w + 2 * ar, WIN_Y - .15, 2, 1, WOOD, .07, .05, margin=.03, density=d, panel=FLAME).at(-w / 2 - ar, .14, .018),
                   sweep([(-w / 2 - ar, 0, .022), (w / 2 + ar, 0, .022)], "skirt_tall", WOOD, density=d * .8))
        room.add(ap.tf(T(-X, F, z), RY(90)))
        py_, px = F + 2.86, -X + .15
        rings = []
        for sd in (-1, 1):
            cwid = .46
            cz = sd * (w / 2 + .13)
            c = curtain(cwid, 2.80, folds=5, seed_=31 + i * 7 + sd, depth=.066, density=d, spread=1.18, puddle=.012, lean=.02 * sd)
            room.add(c.tf(T(px, F + .012, z), RY(90), T(-cz, 0, 0)))
            rings += [-cz + (k - 2) * cwid / 5 for k in range(5)]
        pole = curtain_pole(w + 1.12, .017, WOOD, rings)
        br = [tube([(x, -.004, -.15), (x, -.004, -.02), (x, -.026, .0)], .006, BRASS, 8, density=.4) for x in (-(w / 2 + .46), w / 2 + .46)]
        room.add(merge(pole, br).tf(T(px, py_, z), RY(90)))
    # garden view: one wide backdrop well behind both windows, mirrored side by side so that it never runs out at a
    # grazing angle. Only seen, never lighting the room.
    vw, vh, nv = 7.0, 10.5, 5
    for i in range(nv):
        a = -14.5 + i * vw
        g = quad((a, -3.4, 0), (a + vw, -3.4, 0), (a + vw, -3.4 + vh, 0), (a, -3.4 + vh, 0), "own:window-view", density=.03)
        g.uv = g.lm / np.array([vw, vh])
        if i % 2:
            g.uv[..., 0] = 1 - g.uv[..., 0]
        room.add(g.tf(T(-X - 5.0, 0, 1.0), RY(90)))
    z0 = WIN[0][0]
    sill = F + WIN_Y + .016
    v = vase("bottle", "mat:verdigris-bronze", .86)
    room.add(v.at(-X - .035, sill, z0 - .30), branches(5, .74, .34, seed_=5, density=.5).at(-X - .035, sill + .20, z0 - .30, ry=40))

    # right wall: dado, damask, long-case clock, framed map -------------------------------------------------------
    right = T(X, F, ZB) @ RY(-90)
    room.add(wall(L, H - DADO, DAMASK, density=.8).at(0, DADO, 0).tf(right), wall(L, DADO, WOOD, density=.06).tf(right), dado(0, L, 6, .8).tf(right))
    room.add(longcase_clock(wood=WOOD, panel=FLAME, density=.9).tf(T(X - .055, F, 1.75), RY(-90)))
    room.add(picture(.86, .46, "own:globe", width=.034, density=.9).tf(T(X - .003, .98, .62), RY(-90)))

    # front wall: door, dado, a floor lamp in the corner (only seen in reflections) ---------------------------------
    front = T(X, F, ZF) @ RY(180)
    dx, dw = 3.7, .92
    room.add(wall(2 * X, H - DADO, DAMASK, [(dx - dw / 2, 0, dw, 2.1 - DADO)], density=.5).at(0, DADO, 0).tf(front))
    room.add(wall(2 * X + .4, H + .2, WOOD, density=.03).at(-.2, -.1, -.03).tf(front))
    case, books = bookcase(1.62, 2.66, atlas, WOOD, FLAME, density=.4, shelves=(.33, .31, .29, .27, .25, .22))
    room.add(merge(case, books).at(.62, 0, 0).tf(front))
    room.add(dado(0, .62, 1, .4).tf(front), dado(2.24, dx - dw / 2 - .12, 1, .4).tf(front), dado(dx + dw / 2 + .12, 2 * X, 2, .4).tf(front))
    room.add(panelled_door(dw, 2.1, WOOD, FLAME, density=.45).at(dx, 0, .0).tf(front))
    lamp = shade_gradient(table_lamp(1.58, BRASS, "own:silk-shade", floor_lamp=True, r_top=.15, r_bot=.24, shade_h=.27, density=.6), 1.31, 1.58)
    room.add(lamp.at(2.58, F, 3.40))

    # floor pieces ------------------------------------------------------------------------------------------------
    room.add(rug(3.0, 2.0, 0, 1.30))
    room.add(globe(wood=WOOD, density=1.0, turn=200).at(-1.74, F, .20, ry=28))
    room.add(side_table(mat=WOOD, density=1.2).at(1.52, F, .0, ry=-4))
    ty = F + .60
    room.add(bankers_lamp(density=1.3).at(1.50, ty, -.05, ry=-14))
    b1 = book(.036, .225, .155, atlas, 6, density=1, full=True, bands=True)
    b2 = book(.028, .195, .135, atlas, 26, density=1, full=True)
    room.add(b1.tf(T(1.60, ty + .018, .165), RY(12), RZ(90), T(0, -.112, -.02)), b2.tf(T(1.605, ty + .036 + .014, .155), RY(-6), RZ(90), T(0, -.097, -.02)))
    room.add(club_chair("own:leather", WOOD, density=.9).at(2.10, F, .80, ry=-48))
    return room


def shelf_levels(h, base_h, shelves):
    sh = np.array(shelves)
    sc = (h - base_h - .11 - .024 * (len(sh) - 1)) / sh.sum()
    y, out = base_h, []
    for s in sh * sc:
        out.append(y)
        y += s + .024
    return out


def rug(w, d, cx, cz):
    """Hand knotted rug: slightly uneven outline, soft ripples, rolled selvedge, knotted cotton fringe on the short ends."""
    nx, nz = 60, 40
    u, v = np.meshgrid(np.linspace(0, 1, nx + 1), np.linspace(0, 1, nz + 1), indexing="ij")
    x = (u - .5) * w + .008 * noise1(v * 5, 3) * (2 * u - 1)
    z = (.5 - v) * d + .007 * noise1(u * 6, 4) * (1 - 2 * v)
    e = np.minimum(np.minimum(u, 1 - u) * w, np.minimum(v, 1 - v) * d)
    y = .0065 * smoothstep(0, .012, e) + .0022 * (noise3(np.stack([x * 2.2, 0 * x, z * 2.2], -1), 8) + .4) * smoothstep(.03, .3, e) + .0008
    P = np.stack([x + cx, y + F, z + cz], -1)
    uv = np.stack([u, v], -1)
    g = grid(P, "own:rug", uv=uv, smooth=80, density=1.25)
    out = [g]
    rim = np.concatenate([P[:, 0], P[-1, 1:], P[::-1, -1][1:], P[0, ::-1][1:]])
    low = rim.copy()
    low[:, 1] = F
    s = np.linspace(0, 1, len(rim))
    out.append(grid(np.stack([low, rim], 1), "own:rug-fringe", smooth=60, density=.6))
    r = R.rng
    for sx, col in ((-1, 0), (1, nx)):
        n = 230
        for i in range(n):
            t = (i + .5 + r.uniform(-.2, .2)) / n
            p = np.array([np.interp(t, v[col], P[col, :, k]) for k in range(3)])
            L = r.uniform(.032, .062)
            a = r.normal(0, .36)
            q = [p + [sx * L * f * math.cos(a), 0, L * f * math.sin(a) + .004 * math.sin(f * 5 + i) * f] for f in (0, .35, .7, 1)]
            q = np.array(q)
            q[:, 1] = F + np.array([.0035, .0032, .0022, .0014])
            out.append(tube(q, np.array([.0016, .0013, .0017, .0005]), "own:rug-fringe", 3, density=.35, caps=False, flat=1.7))
    return merge(out)


def openings():
    return [((-X - .20, F + WIN_Y + WIN_H / 2, z), (1, 0, 0), w - .08, WIN_H - .08) for z, w in WIN]


def lights(rig):
    if rig == "day":
        rig_day(openings(), sky=1.0, sun_dir=(-1, .62, .42), sun_strength=.85, sun_angle=20)
        # what a photographer would add: light from the unseen half of the room, bounced off the ceiling
        area((.5, 1.05, 3.7), (0, .45, -.6), (3.4, 1.9), .062, (1.0, .97, .92))
    elif rig == "evening":
        rig_dusk(openings(), sky=.030)
        for sx in (-1, 1):
            point((sx * .90, .88 + .105, ZB + .080), 1.05, WARM, .012)
        py = 1.075 + .333 + .045
        area((0, py + .028, ZB + .185), (0, 1.05, ZB), (.25, .012), 30, WARM, spread=150)
        area((1.50, F + .60 + .298, -.05), (1.50, F, -.02), (.05, .20), 9, WARM, spread=170)
        point((2.58, F + 1.31 + .12, 3.40), 22, WARM, .07)
        # the rest of the lamplit room: soft light from behind the viewer and from a ceiling light that is never in shot
        area((.2, 1.05, 3.7), (0, .35, -.6), (3.4, 1.9), .13, (1.0, .80, .60))
        area((0, 2.32, 1.7), (0, 0, 1.6), (2.6, 2.2), .11, (1.0, .78, .56))
    else:
        rig_glow()


TANK = [  # thumbnail only: file, position (y None = on the sand), turn, scale, mesh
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
    "left": ((1.7, .55, 1.9), (-1.5, .25, .2), 50, (1280, 800)),
    "right": ((-1.8, .55, 1.9), (1.5, .15, .1), 50, (1280, 800)),
    "chair": ((.75, .30, 1.9), (2.05, -.35, .6), 42, (1000, 900)),
    "lamp": ((.95, .15, .95), (1.5, -.02, -.05), 40, (1000, 900)),
    "globe": ((-.75, .30, 1.25), (-1.74, -.05, .2), 46, (900, 1000)),
    "window": ((.3, .5, 2.0), (-2.9, .55, 1.05), 55, (900, 1100)),
    "books": ((1.05, .55, .75), (1.9, .65, -.4), 45, (1100, 900)),
    "picture": ((.35, .95, .75), (0, 1.02, -.6), 50, (1100, 900)),
    "clock": ((.6, .55, 2.2), (2.8, .55, 1.6), 50, (900, 1200)),
    "rug": ((-.4, .35, 2.6), (.2, -.75, 1.0), 45, (1100, 900)),
    "front": ((0, .6, -.2), (.3, .4, 4), 70, (1280, 800)),
}
EXPOSURE = {"day": 0.9, "evening": 0.0, "glow": 0.0}


INFO = {
    "id": "study", "name": "The study",
    "description": "An antique library with mahogany panelling, green damask, full bookcases and soft grey light from tall windows.",
    "sunDirection": [-0.8, 0.496, 0.336], "keyColour": "#e4e9ea", "standSuggestion": "mahogany-antique",
}


def main():
    a = argv()
    stages = set(a.get("stage", "preview").split(","))
    if "all" in stages:
        stages |= {"bake", "export", "env", "thumb", "check"}
    check = lambda: check_glb(ROOT / "public/assets/rooms/study/room.glb", ((-1.2, 1.2), (-.735, 1.1), (-.45, 2.6)))
    if stages == {"check"}:
        return check()
    room = build().finish(pack=bool(stages & {"bake", "post", "export"}), start=float(a["start"]) if "start" in a else None)
    rigs = a.get("rig", "day,evening,glow").split(",")
    if "preview" in stages:
        for rig in a.get("preview-rig", ",".join(rigs)).split(","):
            room.scene(rig)
            lights(rig)
            setup_cycles(int(a.get("samples", 160)))
            for v in a.get("views", "main").split(","):
                pos, tgt, fov, res = VIEWS[v]
                k = float(a.get("scale", 1))
                render(room.renders / f"{v}-{rig}.png", pos, tgt, fov, (int(res[0] * k), int(res[1] * k)), float(a.get("exposure", EXPOSURE[rig])) + math.log2(GAIN[rig]))
    if stages & {"bake", "post"}:
        for rig in rigs:
            if "bake" not in stages:                  # gains or glow values changed, geometry and lights did not
                room.glow_map(rig)
                probe(room, rig, DAMASK, (-9, .15, -.62), (9, 3, -.58))
                continue
            bake(room, rig, lambda: lights(rig), int(a.get("samples", 768)))
            room.glow_map(rig)
            probe(room, rig, DAMASK, (-9, .15, -.62), (9, 3, -.58))
            probe(room, rig, "own:rug", (-2, -1, 0), (2, 0, 3))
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
        placeholder_tank(OWN, WOOD, FLAME, GAIN["day"], lamp=24, layout=TANK)
        setup_cycles(int(a.get("samples", 512)))
        k = float(a.get("scale", 1))
        render(room.renders / "thumb.png", (.62, .58, 2.75), (.02, .20, -.1), 44, (int(1280 * k), int(800 * k)), math.log2(GAIN["day"]) + float(a.get("exposure", EXPOSURE["day"] + .4)))
        im = bpy.data.images.load(str(room.renders / "thumb.png"))
        im.scale(640, 400)
        im.file_format = "WEBP"
        im.save(filepath=str(room.out / "thumb.webp"), quality=90)
    if "check" in stages:
        check()


if __name__ == "__main__":
    main()
