"""Night lounge: dark limewash, book-matched walnut with brass inlays, terrazzo, a corner window over the city.
Built with roomlib, see ../ROOMLIB.md.

blender --background --factory-startup --python rooms/night-lounge.py -- --stage preview --rig day --views main,wide
stages: preview, bake, post, export, env, thumb, check; several with commas run in this order in one process,
for example --stage bake,export,env,thumb,check     (run night-lounge_textures.py once before)"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import roomlib as R
from roomlib import *
from roomlib import _clean, _frames

ID = "night-lounge"
TEX = ROOT / f"assets-src/renders/{ID}/tex"
LIME, WALNUT, BRASS, STEEL = "own:limewash", "own:walnut", "mat:aged-brass", "own:dark-bronze"
INLAY = "own:brass-inlay"
VERDE, NERO = "mat:verde-marble", "mat:nero-marquina-marble"
X0, X1, ZB, ZF, F, TOP = -2.8, 3.0, -.6, 4.1, FLOOR, 1.80     # left and right wall, back, front, floor, ceiling
H = TOP - F
GX, GZ = -2.92, -.72                                          # glass planes of the corner window
WX, WZ = -1.98, 1.55                                          # where the window ends on the back and on the left wall
PW, PF, COLS, CW = 2.60, ZB + .045, 5, .52                    # walnut wall: width, front face, columns, column width
CHAIR, TABLE, LAMP = (-1.97, .08, 32), (-1.408, -.295), (-2.47, -.31, -37.2)
ART = (2.12, .80, .80, 1.20)                                  # canvas: centre x, y, width, height
CON = (1.46, 2.90, .40, .47)                                  # console: x from, x to, depth, height
GAIN = {"day": 7.0, "evening": 17.0, "glow": 1.0}            # glow stays 1: rig_glow has one brightness for all rooms
WARM, AMBER = (1.0, .74, .45), (1.0, .66, .36)
CITY = {"day": ("day", 1.0), "evening": ("night", 1.0), "glow": ("night", .45)}      # view plate and its brightness per rig

OWN = {
    LIME: dict(albedo=TEX / "limewash-albedo.webp", normal=TEX / "limewash-normal.webp", tile=3.0, rough=.93, nscale=.16),
    WALNUT: dict(albedo=TEX / "walnut-albedo.webp", normal=MATERIALS / "walnut/normal.webp", orm=MATERIALS / "walnut/orm.webp", tile=.95, nscale=.5, coat=.15, coat_rough=.3),
    "own:terrazzo": dict(albedo=TEX / "terrazzo-albedo.webp", normal=TEX / "terrazzo-normal.webp", orm=TEX / "terrazzo-orm.webp", tile=1.5, nscale=.5),
    "own:velvet": dict(albedo=TEX / "velvet-albedo.webp", normal=TEX / "velvet-normal.webp", tile=.5, rough=.90, nscale=.7, sheen=(.115, .040, .020)),
    "own:linen": dict(albedo=TEX / "linen-albedo.webp", normal=TEX / "linen-normal.webp", tile=.3, rough=.95, nscale=.8, double=True),
    "own:boucle": dict(albedo=TEX / "boucle-albedo.webp", normal=TEX / "boucle-normal.webp", tile=.26, rough=.97, nscale=1.4),
    "own:canvas": dict(albedo=TEX / "canvas-albedo.webp", normal=TEX / "canvas-normal.webp", rough=.66, nscale=.8),
    "own:ebony": dict(color="#1a1512", rough=.42),
    "own:dark-paint": dict(color="#383430", rough=.70),
    INLAY: dict(color="#c8994c", rough=.33, metal=.62),           # partly diffuse, so that the thin lines also show in a dark room
    STEEL: dict(color="#2c2824", rough=.40, metal=.45),
    "own:twig": dict(color="#4d3d2e", rough=.85),
    "own:black": dict(color="#0b0b0c", rough=.55),
    "own:enamel": dict(color="#efe6d6", rough=.32, coat=.4, glow={"evening": (4.6, 3.3, 1.9)}),
    "own:bulb": dict(color="#fff4e0", rough=.3, bake=False, shadow=False, glow={"evening": (8, 6.5, 4.4)}),
    "own:flame": dict(color="#ffe2b0", rough=.5, bake=False, shadow=False, glow={"evening": (8, 5.6, 2.6)}),
    "own:candle": dict(color="#e8dcc2", rough=.5, glow={"evening": (2.4, 1.5, .7)}),
    "own:spot-lens": dict(color="#f4ead8", rough=.3, glow={"evening": (7, 5.4, 3.4)}),
    "own:ceramic": dict(color="#857762", rough=.74),
    "own:paper": dict(color="#d8ccb4", rough=.9),
    "own:cloth-ink": dict(color="#1d2a33", rough=.85),
    "own:cloth-bone": dict(color="#b9ac94", rough=.85),
    "own:cloth-moss": dict(color="#39402c", rough=.85),
    "own:coffee": dict(color="#170b05", rough=.10),
    "own:window-glass": dict(color="#dfe8e4", rough=.02, alpha=.10, glass=True, bake=False),
    "own:crystal": dict(color="#eef3f0", rough=.02, alpha=.12, glass=True, bake=False, glow={"day": 1.0, "evening": (1.0, .75, .5), "glow": .25}),
    "own:bottle": dict(color="#10150f", rough=.05, coat=1, coat_rough=.03),
    "own:bar-light": dict(color="#e6d6ba", rough=.6, glow={"evening": (4.4, 3.0, 1.7)}, light=True),
    "own:window-city": dict(color="#ffffff", rough=1, bake=False, shadow=False, unlit=True, glow={"day": 0, "evening": 0, "glow": 0}),
}


# ---------------------------------------------------------------------------------------------------------------
# parts of this room
# ---------------------------------------------------------------------------------------------------------------
def bent_wall(plan, h, mat, r=.006, density=1.0, uv_offset=(0, 0), y0=F):
    """Plastered wall that follows a plan line [(x, z), ...] in one sheet, with softly rounded corners."""
    p = [np.array(plan[0], float)]
    for a, b, c in zip(plan, plan[1:], plan[2:]):
        a, b, c = map(lambda q: np.array(q, float), (a, b, c))
        u, v = (a - b) / np.linalg.norm(a - b), (c - b) / np.linalg.norm(c - b)
        for t in np.linspace(0, 1, 6):
            p.append((b + u * r) * (1 - t) ** 2 + b * 2 * t * (1 - t) + (b + v * r) * t ** 2)
    p.append(np.array(plan[-1], float))
    p = np.array(p)
    P = np.stack([np.stack([p[:, 0], np.full(len(p), y), p[:, 1]], 1) for y in (y0, y0 + h)], 1)
    return grid(P, mat, smooth=50, density=density, uv_offset=uv_offset)


def terrazzo_floor(x0, x1, z0, z1, xs, zs, w=.0045, density=1.0):
    """Ground terrazzo poured in bays between brass divider strips. Strips and bays are flush and share one chart."""
    ch, part, out = R._new("chart"), R._new("part"), []

    def piece(a, b, c, d, mat, off):
        g = quad((a, F, d), (b, F, d), (b, F, c), (a, F, c), mat, density=density)
        p = g.v[np.maximum(g.f, 0)]
        g.lm = np.stack([p[..., 0] - x0, z1 - p[..., 2]], -1)
        g.uv = g.uv + off
        g.ch[:], g.part[:] = ch, part
        out.append(g)
    X, Z = [x0, *[v + s * w / 2 for v in xs for s in (-1, 1)], x1], [z0, *[v + s * w / 2 for v in zs for s in (-1, 1)], z1]
    for i in range(len(X) - 1):
        for j in range(len(Z) - 1):
            strip = i % 2 or j % 2
            piece(X[i], X[i + 1], Z[j], Z[j + 1], INLAY if strip else "own:terrazzo", R.rng.uniform(0, 1.5, 2))
    return merge(out)


def walnut_wall():
    """Book- and butt-matched veneer leaves between thin brass inlays, on a dark carcass that floats off the plaster."""
    out = []
    top = H + .06                                                             # runs up into the light slot
    out.append(rbox((PW - .008, top - .01, .012), (0, F + top / 2, PF - .017), "own:ebony", .001, "y", "-y +y", .12))
    out.append(rbox((PW - .03, .062, .012), (0, F + .031, PF - .024), STEEL, .001, "x", "-y -z", .5))
    rows = [(.066, .95, 0), (.9508, 1.8961, 1), (1.9039, top, 2)]
    g = .0078                                                                 # joint that holds the brass strip
    for i in range(COLS):
        cx = -PW / 2 + CW * (i + .5)
        sx = 1 if i % 2 else -1
        for a, b, k in rows:
            q = rbox((CW - g, b - a, .010), (0, 0, 0), WALNUT, .0009, "y", "-z", 1.0, jitter=False)
            h = q.uv[..., 1] + (a + b) / 2
            u = .315 + sx * q.uv[..., 0]
            v = (.62 - (.95 - h)) if k == 0 else (.62 - (h - .95)) if k == 1 else (.47 + (h - 1.90))
            q.uv = np.stack([u + (.02 if k == 2 else 0), v], -1)
            out.append(q.at(cx, F + (a + b) / 2, PF - .005))
    def bead(p, q, side):
        """Slim half-round brass strip, a hair proud of the wood: its curve always finds some light to catch."""
        w = np.linspace(-1, 1, 7)
        P = np.stack([np.asarray(e, float) + w[:, None] * np.asarray(side, float) * (g / 2 + .0002) + np.stack([0 * w, 0 * w, .0030 * np.sqrt(1 - .92 * w ** 2) - .0016], 1) for e in (p, q)], 1)
        return grid(P, INLAY, smooth=80, density=1.6)
    for i in range(1, COLS):
        x = -PW / 2 + CW * i
        out.append(bead((x, F + .066, PF), (x, F + top, PF), (1, 0, 0)))
    for i in range(COLS):
        x = -PW / 2 + CW * i + g / 2
        out.append(bead((x, F + 1.90, PF), (x + CW - g, F + 1.90, PF), (0, -1, 0)))
    for sx in (-1, 1):                                                        # brass edge, lit from behind in the evening
        out.append(rbox((.0035, top - .066, .024), (sx * (PW / 2 - .0002), F + .066 + (top - .066) / 2, PF - .0112), INLAY, .0007, "y", "", 1.0))
    return merge(out)


def ceiling():
    """Limewashed ceiling with a light slot over the walnut wall and three small black downlights."""
    sx0, sx1, sz, up = -PW / 2 - .05, PW / 2 + .05, -.435, .13
    c = wall(X1 - GX, ZF - GZ, LIME, [(sx0 - GX, ZB - GZ, sx1 - sx0, sz - ZB)], density=.55, uv_offset=(.4, .9)).tf(T(GX, TOP, GZ), RX(90))
    y = TOP + up
    s = [quad((sx1, TOP, sz), (sx0, TOP, sz), (sx0, y, sz), (sx1, y, sz), LIME, density=.4),
         quad((sx0, y, ZB), (sx1, y, ZB), (sx1, y, sz), (sx0, y, sz), LIME, density=.3),
         quad((sx0, TOP, ZB), (sx1, TOP, ZB), (sx1, y, ZB), (sx0, y, ZB), LIME, density=.4),
         quad((sx0, TOP, sz), (sx0, TOP, ZB), (sx0, y, ZB), (sx0, y, sz), LIME, density=.3),
         quad((sx1, TOP, ZB), (sx1, TOP, sz), (sx1, y, sz), (sx1, y, ZB), LIME, density=.3),
         rbox((sx1 - sx0, .012, .012), (0, TOP + .001, sz + .004), "own:dark-paint", .002, "x", "-x +x", .5)]
    cans = []
    for x, z, lit in ((ART[0], .42, 1), (.0, 2.2, 0), (2.12, 2.4, 0)):
        ring = lathe([(.046, .004), (.046, -.003), (.043, -.0045), (.036, -.004), (.033, .0), (.024, .004)], "own:black", 28, density=.6)
        lens = lathe([(.024, .004), (0, .0041)], "own:spot-lens" if lit else "own:black", 20, density=.5).flip()
        cans.append(merge(ring.flip(), lens).at(x, TOP - .002, z))
    return merge(c, s, cans)


def corner_window():
    """Floor to ceiling glazing that turns the corner, slim blackened steel sections, one lever."""
    out = []
    bar = lambda a, b, w, d, grain, sk="": rbox((abs(b[0] - a[0]) + (w if grain != "x" else 0), abs(b[1] - a[1]) + (w if grain != "y" else 0), abs(b[2] - a[2]) + (d if grain != "z" else 0)),
                                                np.add(a, b) / 2, STEEL, .002, grain, sk, .8)
    y0, y1 = F, TOP
    out.append(rbox((.075, H, .075), (GX, F + H / 2, GZ), STEEL, .003, "y", "-y +y", .8))
    # back pane: x from the corner to the pier
    a, b = GX + .0375, WX
    out += [rbox((b - a, .085, .06), ((a + b) / 2, y0 + .0425, GZ), STEEL, .002, "x", "-x +x -y", .8),
            rbox((b - a, .06, .06), ((a + b) / 2, y1 - .03, GZ), STEEL, .002, "x", "-x +x +y", .6),
            rbox((.055, H - .145, .06), (b - .0275, F + .085 + (H - .145) / 2, GZ), STEEL, .002, "y", "-y +y", .8),
            quad((a, y0 + .085, GZ), (b - .055, y0 + .085, GZ), (b - .055, y1 - .06, GZ), (a, y1 - .06, GZ), "own:window-glass", density=.1)]
    # left panes, seen from the room: z from the corner to the front wall piece
    a, b, m = GZ + .0375, WZ, .47
    out += [rbox((.06, .085, b - a), (GX, y0 + .0425, (a + b) / 2), STEEL, .002, "z", "-z +z -y", .8),
            rbox((.06, .06, b - a), (GX, y1 - .03, (a + b) / 2), STEEL, .002, "z", "-z +z +y", .6)]
    for z, w in ((m, .075), (b - .0275, .055)):
        out.append(rbox((.06, H - .145, w), (GX, F + .085 + (H - .145) / 2, z), STEEL, .002, "y", "-y +y", .8))
    for c, d in ((a, m - .0375), (m + .0375, b - .055)):
        out.append(quad((GX, y0 + .085, d), (GX, y0 + .085, c), (GX, y1 - .06, c), (GX, y1 - .06, d), "own:window-glass", density=.1))
    # lever on a long plate
    hx, hz, hy = GX + .032, m + .005, F + 1.02
    out += [rbox((.006, .17, .026), (hx, hy, hz), STEEL, .001, "y", "-x", .8),
            tube([(hx, hy + .03, hz), (hx + .045, hy + .03, hz), (hx + .052, hy + .03, hz + .008), (hx + .052, hy + .03, hz + .125)], .0075, STEEL, 10, density=.6)]
    # sill strip outside, so that the floor does not end in the air
    out.append(quad((GX - .45, F - .03, WZ + .3), (GX - .03, F - .03, WZ + .3), (GX - .03, F - .03, GZ - .45), (GX - .45, F - .03, GZ - .45), "own:dark-paint", density=.12))
    out.append(quad((GX - .03, F - .03, GZ - .03), (WX + .3, F - .03, GZ - .03), (WX + .3, F - .03, GZ - .45), (GX - .03, F - .03, GZ - .45), "own:dark-paint", density=.12))
    return merge(out)


AZ, EL = np.radians((-8.0, 140.0)), np.radians((-48.0, 60.0))        # as in night-lounge_textures.py


def city_backdrop(radius=18.0):
    """Cylinder round the window corner. Its picture lives in the lightmaps: a day view by day, city lights at night."""
    az, el = np.linspace(*AZ, 49), np.linspace(*EL, 17)
    A, E = np.meshgrid(az, el, indexing="ij")
    P = np.stack([-2.4 - radius * np.sin(A), .4 + radius * np.tan(E), .0 - radius * np.cos(A)], -1)
    uv = np.stack([(A - AZ[0]) / (AZ[1] - AZ[0]), (E - EL[0]) / (EL[1] - EL[0])], -1)
    # seen from inside: azimuth grows to the left, so the sheet is wound the other way round
    g = grid(P, "own:window-city", uv=uv, lm=uv * np.array([2.96, 2.16]), smooth=180, density=4.7, flip=True)
    return g


def city_picture(room, rig=None):
    """Puts the view of one rig on the backdrop for Cycles, or takes it off again for bakes and the export."""
    m = room.mats["own:window-city"]
    if rig is None:
        m.albedo, m.glow = None, OWN["own:window-city"]["glow"]
        return
    name, k = CITY[rig]
    m.albedo, m.glow = TEX / f"city-{name}.png", {rig: 8.0 * k}


def city_glow(room, rig):
    """Writes the view into the lightmap: the backdrop is plain white, the light data carry the picture."""
    name, k = CITY[rig]
    im = bpy.data.images.load(str(TEX / f"city-{name}.png"), check_existing=False)
    im.colorspace_settings.name = "Non-Color"
    w, h = im.size
    a = np.empty(w * h * im.channels, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(h, w, im.channels)[..., :3]                           # row 0 is the bottom, like v
    a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4) * 8 * k
    f = room.g.mat == mat_id("own:window-city")
    q, uv = room.g.lm1[f].reshape(-1, 2) * room.size - .5, room.g.uv[f].reshape(-1, 2)
    M = np.linalg.lstsq(np.c_[q, np.ones(len(q))], uv, rcond=None)[0]
    lo, hi = np.floor(q.min(0)).astype(int) - 1, np.ceil(q.max(0)).astype(int) + 1
    X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
    st = np.stack([X, Y, np.ones_like(X)], -1) @ M
    sx, sy = np.clip(st[..., 0], 0, 1) * (w - 1), np.clip(st[..., 1], 0, 1) * (h - 1)
    ix, iy = np.minimum(sx.astype(int), w - 2), np.minimum(sy.astype(int), h - 2)
    fx, fy = (sx - ix)[..., None], (sy - iy)[..., None]
    val = (a[iy, ix] * (1 - fx) + a[iy, ix + 1] * fx) * (1 - fy) + (a[iy + 1, ix] * (1 - fx) + a[iy + 1, ix + 1] * fx) * fy
    file = room.cache / f"glow-{rig}.npz"
    z = dict(np.load(file))
    yy = room.size - 1 - Y
    z["value"][yy, X], z["mask"][yy, X], z["replace"][yy, X] = val, True, True
    np.savez_compressed(file, **z)
    print(f"[city] {rig}: {hi - lo} texels, E mean {val.mean():.2f}, max {val.max():.2f}")


def tub_chair(mat="own:velvet", density=1.0, seed_=5):
    """Low channel-tufted tub chair that hovers on a brass disc. Front towards +Z, origin on the floor."""
    r = np.random.default_rng(seed_)
    a, zf, zc = .352, .31, -.03                                               # half width of the middle line, arm front, centre of the back
    # middle line in plan: right arm, back, left arm. A slightly squared arc looks upholstered, not drawn with a compass.
    th = np.linspace(0, np.pi, 240)
    n = 2.35
    arc = np.stack([a * np.sign(np.cos(th)) * np.abs(np.cos(th)) ** (2 / n), zc - a * np.abs(np.sin(th)) ** (2 / n)], 1)
    line = np.vstack([np.stack([np.linspace(a + .012, a, 40, endpoint=False), np.linspace(zf, zc, 40, endpoint=False)], 1), arc, np.stack([-np.linspace(a, a + .012, 41)[1:], np.linspace(zc, zf, 41)[1:]], 1)])
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    nch, cap = 27, .058
    pitch = (L[-1] - 2 * cap) / nch
    s = np.linspace(cap, L[-1] - cap, nch * 8 + 1)
    p = np.stack([np.interp(s, L, ndi_line(line[:, k])) for k in (0, 1)], 1)
    t = np.gradient(p, s, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    nor = np.stack([-t[:, 1], t[:, 0]], 1)                                    # points out of the chair
    u = np.abs(s - L[-1] / 2) / (L[-1] / 2)
    top = .735 - .165 * smoothstep(.22, .86, u)
    ht = .064 - .010 * smoothstep(.3, .9, u)
    lean = .060 - .036 * smoothstep(.2, .85, u)
    e = np.minimum(s, L[-1] - s) - cap                                       # distance to the seams at the arm fronts
    wob = s - cap + pitch * .055 * noise1(s / pitch * .8, seed_) * smoothstep(0, pitch, e)
    lobe = np.abs(np.sin(np.pi * wob / pitch)) ** .60
    amp = .0125
    yb = yi = .066
    P = np.zeros((len(s), 34, 3))
    for i in range(len(s)):
        h = ht[i]
        yc = top[i] - ht[i]
        ys = np.r_[yb, yb + .008, np.linspace(yb + .03, yc, 9)[:-1]]
        out = np.array([(1, y) for y in ys])
        inn = np.array([(-1, y) for y in ys[::-1]])
        an = np.linspace(0, np.pi, 14)
        o = np.r_[out[:, 0] * h, np.cos(an) * h, inn[:, 0] * h]
        y = np.r_[out[:, 1], yc + np.sin(an) * h, inn[:, 1]]
        # surface normal in the section, for the channels and the belly
        no, ny = np.r_[out[:, 0], np.cos(an), inn[:, 0]], np.r_[out[:, 0] * 0, np.sin(an), inn[:, 0] * 0]
        f = np.clip((y - yb) / (yc - yb), 0, 1.3)
        d = amp * (lobe[i] - .70) * smoothstep(yb - .004, yb + .05, y)
        d = d + .010 * np.sin(np.pi * np.clip(f, 0, 1)) * (no > 0) + .006 * np.sin(np.pi * np.clip((y - yi) / (yc - yi), 0, 1)) * (no < 0)
        o = o + no * d + lean[i] * np.clip((y - .22) / .45, 0, 2) ** 1.4 - .012 * (1 - smoothstep(yb, yb + .10, y)) * (no > 0)
        y = y + ny * d
        P[i] = np.stack([p[i, 0] + nor[i, 0] * o, y, p[i, 1] + nor[i, 1] * o], 1)
    puck = noise3(P * [22, 7, 22], seed_ + 2) * .0009 + noise3(P * 5, seed_ + 3) * .0030
    dq = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))
    dq /= np.linalg.norm(dq, axis=-1, keepdims=True) + 1e-9
    P = P + dq * puck[..., None]
    out = [grid(P, mat, smooth=100, density=density)]
    out.append(polygon(np.stack([P[::4, 0, 0], np.full(len(P[::4]), yb + .001), P[::4, 0, 2]], 1), "own:black", (0, -1, 0), .15))
    out.append(tube(P[:, 0] + [0, .004, 0], .0042, mat, 6, density=density * .4))
    # rounded pads close the arm fronts, with piping over the seam
    ph = np.linspace(0, np.pi, 33)[:, None, None]
    for q, fwd, right in ((P[0], -t[0], True), (P[-1], t[-1], False)):
        O, I = q[:17], q[33:16:-1]
        C, half = (O + I) / 2, (O - I) / 2
        w = np.linalg.norm(half, axis=1)[:, None]
        sup = lambda v, ex=.80: np.sign(v) * np.abs(v) ** ex
        side = half / np.maximum(w, 1e-9)
        depth = np.array([fwd[0], 0, fwd[1]]) * cap * np.minimum(w / w[8], 1)
        pad = C + half * sup(np.cos(ph)) + depth * np.abs(np.sin(ph)) ** .80 + side * .006 * sup(np.sin(2 * ph), .7) * np.minimum(w / w[8], 1)
        out.append(grid(pad, mat, smooth=100, density=density * 1.3, flip=right))
        out.append(polygon(pad[:, 0] + [0, .001, 0], "own:black", (0, -1, 0), .15))
        out.append(tube(q + np.array([fwd[0], 0, fwd[1]]) * .001, .0034, mat, 8, density=density * .5))
    # front apron between the arms
    w = 2 * (a - .050)
    out.append(softbox((w + .02, .205, .52), .030, mat, 8, (0, 0, .008), density, "-y -z").jitter_uv().at(0, yb + .1025, .015))
    # loose seat cushion, D-shaped in plan, with a boxed edge, piping and the hollow that sitting leaves
    m = 112
    th = np.linspace(0, 2 * np.pi, m + 1)
    c, q = np.cos(th), np.sin(th)
    zc0, ax = .005, a - .053
    az = np.where(q >= 0, .335, .330)
    ex = np.where(q >= 0, 5.0, 2.5)
    rho = ((np.abs(c) / ax) ** ex + (np.abs(q) / az) ** ex) ** (-1 / ex)
    yt, yl, R_ = .432, .286, .042
    prof = [(f, None) for f in (0.0, .12, .25, .38, .51, .64, .76, .87)] + [(R_ * (1 - math.sin(b)), yt - R_ * (1 - math.cos(b))) for b in np.linspace(0, np.pi / 2, 7)] + [
        (.003, (yt + yl) / 2 + .004), (.003, (yt + yl) / 2 - .012)] + [(R_ * (1 - math.cos(b)), yl + R_ * (1 - math.sin(b))) for b in np.linspace(0, np.pi / 2, 5)]
    C = np.zeros((m + 1, len(prof), 3))
    for j, (f, y) in enumerate(prof):
        rr = (rho - R_) * f if y is None else rho - f
        C[:, j] = np.stack([c * rr, np.full(m + 1, yt if y is None else y), zc0 + q * rr], 1)
    rad = np.clip(np.hypot(C[..., 0] / ax, (C[..., 2] - zc0) / .33), 0, 1)
    up = smoothstep(yt - .05, yt - .002, C[..., 1])
    C[..., 1] += up * (.030 * (1 - rad ** 2.6) - .030 * np.exp(-((C[..., 0] / .15) ** 2 + ((C[..., 2] + .05) / .16) ** 2)))
    ang = np.arctan2(C[..., 0], C[..., 2] - zc0)
    C[..., 1] += up * (.0034 * np.sin(ang * 9 + 4 * noise3(C * 5, 3)) * smoothstep(.35, .75, rad) * (1 - smoothstep(.9, 1, rad)) + .0042 * noise3(C * 7, 8))
    front = smoothstep(.10, .30, C[..., 2])
    C[..., 2] += front * (.014 * (1 - (C[..., 0] / ax) ** 2) + .0025 * noise3(C * 9, 4) * (1 - up))
    ln = np.concatenate([np.zeros((m + 1, 1)), np.cumsum(np.linalg.norm(np.diff(C, axis=1), axis=2), axis=1)], 1).mean(0)
    disc = np.stack([c[:, None] * ln, -q[:, None] * ln], -1)
    out.append(grid(C, mat, uv=disc + r.uniform(0, .5, 2), lm=disc, smooth=100, density=density))
    for j in (len([1 for f, y in prof if y is None]) + 5, len(prof) - 4):
        ring = C[:, j] + np.stack([c, 0 * c, q], 1) * .0015
        out.append(tube(ring, .0040, mat, 6, closed=True, density=density * .4))
    # lumbar cushion
    out.append(pillow(.44, .27, .125, "own:boucle", 7, density).at(.012, .555, -.185, rx=-20, rz=3))
    # foot: brass disc and post
    out.append(lathe(_clean([(.0, .0), (.232, 0), (.235, .002), (.235, .008), (.231, .0115), (.05, .013), (.045, .02), (.045, yb)])[1:], BRASS, 64, density=.7))
    return merge(out)


def ndi_line(v, k=9):
    """Moving average that keeps the end points, takes the last corners out of a plan line."""
    q = np.r_[np.full(k, v[0]) - (v[k:0:-1] - v[0]), v, np.full(k, v[-1]) - (v[-2:-k - 2:-1] - v[-1])]
    return np.convolve(q, np.ones(2 * k + 1) / (2 * k + 1), "valid")


def pillow(w, h, t, mat, seed_=1, density=1.0):
    """Feather cushion standing upright, facing +Z: pulled corners, creases that run into them, a sewn edge."""
    n = 22
    a = np.linspace(-1, 1, n + 1)
    a = np.sign(a) * (1 - (1 - np.abs(a)) ** 1.35)
    U, V = np.meshgrid(a, a, indexing="ij")
    out = []
    ox = w / 2 * U * (1 - .075 * (1 - V ** 2) * np.abs(U) ** 3)
    oy = h / 2 * V * (1 - .085 * (1 - U ** 2) * np.abs(V) ** 3)
    for s in (1, -1):
        body = np.clip((1 - np.abs(U) ** 2.6) * (1 - np.abs(V) ** 2.6), 0, 1) ** .55
        z = t / 2 * body
        q = np.stack([ox * 9, oy * 9, 0 * ox + s * 3], -1)
        z = z * (1 + .13 * noise3(q, seed_)) + .004 * noise3(q * 3.1, seed_ + 1) * body
        cr = np.abs(U * V) ** 1.5
        z = z + .006 * np.sin((U * np.sign(V) - V * np.sign(U)) * 16) * cr * body
        P = np.stack([ox, oy + .004 * noise1(U * 3 + 5, seed_), z * s], -1)
        out.append(grid(P, mat, flip=s < 0, smooth=100, density=density, uv_offset=R.rng.uniform(0, 1, 2)))
        out[-1].part[:] = out[0].part[0]
    return merge(out)


def marble_table(d=.39, h=.47):
    """Verde Alpi side table: round top with an eased edge on a reeded column."""
    r = d / 2
    out = []
    t, b = .030, .004
    th = np.linspace(0, 2 * np.pi, 73)[:-1]
    ring = lambda rad, y: np.stack([rad * np.cos(th), np.full(72, y), rad * np.sin(th)], 1)
    out.append(polygon(ring(r - b, h), VERDE, (0, 1, 0), 1.5, uv_axes=((1, 0, 0), (0, 0, -1))))
    out.append(polygon(ring(r - b, h - t), VERDE, (0, -1, 0), .6))
    out.append(lathe([(r - b, h - t)] + arc_pts(r - b, h - t + b, b, -90, 0, 4)[1:] + arc_pts(r - b, h - b, b, 0, 90, 4), VERDE, 72, density=1.5))
    n, rc, m = 20, .100, 8
    a = np.linspace(0, 2 * np.pi, n * m + 1)
    f = np.abs(np.sin(a * n / 2)) ** .75
    y = [0, .003, .006, h - t - .006, h - t - .0005]
    k = [-.004, -.0012, 0, 0, -.003]
    P = np.stack([np.stack([(rc + .0095 * f + q) * np.cos(a), np.full(len(a), v), -(rc + .0095 * f + q) * np.sin(a)], 1) for v, q in zip(y, k)], 1)
    out.append(grid(P, VERDE, smooth=48, density=1.4))
    return merge(out)


def arc_lamp(density=1.2):
    """Brass arc lamp: marble block, tapered mast that swings over along local +X, spun dome with an enamelled inside."""
    out = [rbox((.21, .24, .29), (0, .12, 0), NERO, .006, "y", "-y", 1.0)]
    out.append(lathe(_clean([(.030, .24), (.030, .246), (.028, .248), (.0165, .249), (.0165, .262), (.0150, .264)]), BRASS, 28, density=.8))
    pts = spline([(0, .245, 0), (0, .62, 0), (.002, 1.00, 0), (.030, 1.38, 0), (.135, 1.74, 0), (.36, 1.99, 0), (.66, 2.08, 0), (.93, 2.00, 0), (1.115, 1.83, 0), (1.172, 1.735, 0)], 72)
    s = np.linspace(0, 1, 72)
    out.append(tube(pts, .0128 - .0050 * s, BRASS, 14, density=density * .7))
    for q, l, rr in ((.36, .030, .0165), (.955, .024, .0125)):                       # collars where the sections join
        i = int(q * 71)
        p, t = pts[i], pts[i + 1] - pts[i]
        t = t / np.linalg.norm(t)
        out.append(tube([p - t * l / 2, p - t * (l / 2 - .002), p + t * (l / 2 - .002), p + t * l / 2], [rr - .002, rr, rr, rr - .002], BRASS, 18, density=.6))
    e = pts[-1]
    cx, cy = e[0] + .010, 1.52                                                       # rim height of the dome
    R_, hh = .172, .150
    a = np.radians(np.linspace(4, 84, 17))
    dome = [(R_ * math.cos(b) ** .92, cy + hh * math.sin(b)) for b in a]
    outer = _clean([(R_ + .0015, cy - .001), (R_ + .003, cy + .0015), (R_ + .002, cy + .004)] + dome)
    inner = [(x - .0022, y - .0016) for x, y in dome]
    out.append(lathe(outer, BRASS, 64, density=density).at(cx, 0, 0))
    out.append(lathe(_clean([(R_ + .0015, cy - .001)] + inner + [(.012, cy + hh - .003)]), "own:enamel", 64, density=density * .8).flip().at(cx, 0, 0))
    ct = cy + hh - .004
    out.append(lathe(_clean([(.034, ct - .006), (.036, ct + .001), (.034, ct + .006), (.020, ct + .010), (.017, ct + .030), (.013, ct + .034), (.0, ct + .035)]), BRASS, 32, density=.9).at(cx, 0, 0))
    out.append(sphere(.0145, BRASS, 20, 12, density=.7).at(cx - .002, ct + .046, 0))
    out.append(tube([e, (cx - .002, ct + .046, 0)], .0062, BRASS, 10, density=.5))
    out.append(lathe([(.016, cy + .150), (.017, cy + .105), (.014, cy + .100)], "own:black", 20, density=.4).at(cx, -.006, 0))
    out.append(sphere(.042, "own:bulb", 24, 14, density=.5).at(cx, cy + .064, 0))
    return merge(out)


def console(w, d, h):
    """Low sideboard: tambour doors in walnut between marble top and recessed plinth, a brass line under the top.
    Local frame: x centred, back at z = 0."""
    out = []
    ft, tp = .055, .022
    out.append(rbox((w - .10, ft, d - .07), (0, ft / 2, (d - .07) / 2), "own:black", .002, "x", "-y -z", .5))
    b0, b1 = ft, h - tp - .007
    for sx in (-1, 1):
        out.append(rbox((.022, b1 - b0, d), (sx * (w / 2 - .011), (b0 + b1) / 2, d / 2), WALNUT, .0016, "y", "-z +y", 1.0))
    out.append(rbox((w - .044, .022, d - .004), (0, b0 + .011, d / 2 - .002), WALNUT, .0014, "x", "-z -x +x", 1.0))
    out.append(rbox((w - .014, .008, d - .008), (0, b1 + .0035, d / 2 - .002), BRASS, .001, "x", "-z -y +y", .8))
    out.append(rbox((w + .012, tp, d + .012), (0, h - tp / 2, d / 2 + .006), NERO, .0028, "x", "-z", 1.3))
    # tambour: half round reeds glued to a cloth, two doors that meet in the middle
    zz = d - .010
    out.append(quad((-w / 2 + .02, b0 + .02, zz - .010), (w / 2 - .02, b0 + .02, zz - .010), (w / 2 - .02, b1, zz - .010), (-w / 2 + .02, b1, zz - .010), "own:black", density=.2))
    for sx in (-1, 1):
        dw = (w - .044) / 2 - .003
        n = int(round(dw / .0182))
        pit = dw / n
        x, z = [], []
        for i in range(n):
            q = np.linspace(np.pi, 0, 7)
            x += list(pit * i + pit / 2 + (pit / 2 - .0008) * np.cos(q))
            z += list(.0065 * np.sin(q) ** .8)
        x, z = np.array(x), np.array(z)
        c = (x - dw / 2) + sx * (dw / 2 + .002)
        P = np.stack([np.stack([c, np.full(len(x), y), zz - .007 + z], 1) for y in (b0 + .024, b1 - .002)], 1)
        out.append(grid(P, WALNUT, smooth=50, density=1.0, uv_offset=(.1 if sx < 0 else .55, .2)))
        out.append(rbox((.007, .13, .007), (sx * .0135, (b0 + b1) / 2, zz + .0035), BRASS, .002, "y", "-z", .8))
    return merge(out)


def art_book(w, d, t, cloth, seed_=1, plate=None):
    """Cloth-bound art book lying flat, spine along local +X at the front (+Z). plate = (u, v, size) puts a piece of
    the painting on the cover, as a tipped-in picture."""
    b, e = .0026, .0035
    r = np.random.default_rng(seed_)
    leaves = rbox((w - 2 * e, t - 2 * b, d - e - .004), (0, t / 2, -e / 2 + .001), "own:paper", .0005, "x", "-y +y +z", 1.0)
    out = [leaves, rbox((w, b, d), (0, b / 2, 0), cloth, .0009, "x", "-y", 1.2), rbox((w, b, d), (0, t - b / 2, 0), cloth, .0009, "x", "", 1.4)]
    a = np.linspace(-np.pi / 2, np.pi / 2, 9)
    P = np.stack([np.stack([np.full(9, x), t / 2 + (t / 2) * np.sin(a), d / 2 - .003 + .0055 * np.cos(a)], 1) for x in (-w / 2, w / 2)])
    out.append(grid(P, cloth, flip=True, smooth=70, density=1.2))
    if plate:
        a, b = w * .23, d * .30
        g = quad((-a, t + .0004, b * .85), (a, t + .0004, b * .85), (a, t + .0004, -b), (-a, t + .0004, -b), "own:canvas", density=1.6)
        g.uv = np.array(plate[:2]) + g.lm * plate[2] / np.array([.8, 1.2]) / w
        out.append(g)
    else:
        for k, q in enumerate((.30, .22)):                                           # two stamped lines of a title
            out.append(rbox((w * r.uniform(.20, .38), .0005, .0045), (-w * .12, t + .0001, d * (q - .02 * k)), BRASS, .0001, "x", "-y", .8))
    return merge(out)


def coffee_cup():
    """Small stoneware cup without a handle, nearly full."""
    r, y = .0288, .046
    g = lathe(_clean([(.0, 0), (.0215, 0), (.0240, .0016), (.0255, .006), (.0305, .028), (.0322, .0575), (.0316, .0595), (.0305, .0588), (.0298, .054), (r, y - .002)]), "own:ceramic", 48, density=1.2)
    t = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    return merge(g, polygon(np.stack([(r + .0006) * np.cos(t), 0 * t + y, (r + .0006) * np.sin(t)], 1), "own:coffee", (0, 1, 0), 1.2))


def framed_canvas(w, h):
    """Unglazed canvas in a dark floater frame. Centre at the origin, wall at z = 0."""
    out = []
    zc, gap, fw, fd = .034, .009, .007, .042
    g = quad((-w / 2, -h / 2, zc), (w / 2, -h / 2, zc), (w / 2, h / 2, zc), (-w / 2, h / 2, zc), "own:canvas", density=1.6)
    g.uv = g.lm / np.array([w, h])
    out.append(g)
    e = .0025                                                                       # painted edge of the stretcher
    for a, b, k in (((-1, -1), (1, -1), 0), ((1, -1), (1, 1), 1), ((1, 1), (-1, 1), 0), ((-1, 1), (-1, -1), 1)):
        p, q = np.array([a[0] * w / 2, a[1] * h / 2]), np.array([b[0] * w / 2, b[1] * h / 2])
        s = quad((*p, .002), (*q, .002), (*q, zc), (*p, zc), "own:canvas", density=.6)
        t = s.v[np.maximum(s.f, 0)][..., :2] / np.array([w, h]) + .5
        s.uv = np.clip(t, .004, .996)
        out.append(s)
    prof = _clean([(gap + fw, 0), (gap + fw, fd - .0008), (gap + fw - .0008, fd), (gap + .0008, fd), (gap, fd - .0008), (gap, .004), (-.01, .004)])
    out.append(frame_rect(w, h, prof, WALNUT, density=1.2))
    return merge(out)


def flush_door(w, h):
    """Walnut leaf flush with the plaster inside a brass line, lever handle. Local wall frame, centred on x."""
    out = [rbox((w - .020, h - .012, .02), (0, (h - .012) / 2 + .004, -.012), WALNUT, .0015, "y", "-z", .8)]
    for sx in (-1, 1):
        out.append(rbox((.006, h, .024), (sx * (w / 2 - .003), h / 2, -.011), INLAY, .0008, "y", "-z -y", .7))
    out.append(rbox((w - .012, .006, .024), (0, h - .003, -.011), INLAY, .0008, "x", "-z -x +x", .7))
    out.append(quad((-w / 2 - .02, 0, -.03), (w / 2 + .02, 0, -.03), (w / 2 + .02, h + .02, -.03), (-w / 2 - .02, h + .02, -.03), "own:black", density=.06))
    hx, hy = -w / 2 + .075, 1.02
    out.append(lathe(_clean([(.0255, 0), (.0255, .005), (.0235, .007), (.010, .008), (.0095, .040)]), BRASS, 28, density=.8).tf(T(hx, hy, -.002), RX(90)))
    out.append(tube([(hx, hy, .034), (hx, hy, .046), (hx + .010, hy, .051), (hx + .128, hy, .051)], .0092, BRASS, 14, density=.8))
    return merge(out)


def bar_niche(w, h, d=.24):
    """Back-lit niche with a few bottles in the wall behind the viewer: a soft warm glow that brass and terrazzo mirror.
    Local wall frame, origin at the bottom left of the opening."""
    out = [quad((0, 0, -d), (w, 0, -d), (w, h, -d), (0, h, -d), "own:bar-light", density=.35)]
    for p in (((0, 0, 0), (0, 0, -d), (0, h, -d), (0, h, 0)), ((w, 0, -d), (w, 0, 0), (w, h, 0), (w, h, -d)), ((0, 0, 0), (w, 0, 0), (w, 0, -d), (0, 0, -d)), ((0, h, -d), (w, h, -d), (w, h, 0), (0, h, 0))):
        out.append(quad(*p, WALNUT, density=.35))
    q = out[0].v[np.maximum(out[0].f, 0)]
    out.append(rbox((w, .012, d - .03), (w / 2, h * .52, -d / 2), "own:ebony", .002, "x", "-x +x", .3))
    r = np.random.default_rng(8)
    kinds = [[(.0, 0), (.036, 0), (.038, .004), (.038, .17), (.030, .20), (.014, .225), (.013, .275), (.015, .277), (.015, .29), (0, .291)],
             [(.0, 0), (.044, 0), (.046, .004), (.046, .11), (.040, .135), (.016, .155), (.014, .195), (.019, .197), (.019, .222), (0, .223)],
             [(.0, 0), (.032, 0), (.034, .004), (.036, .075), (.0355, .082), (.034, .08), (.0, .012)]]
    for y in (0, h * .52 + .006):
        x = .16
        while x < w - .12:
            k = int(r.integers(0, 3))
            out.append(lathe(np.array(kinds[k]) * r.uniform(.9, 1.02), "own:bottle" if k < 2 else "own:ceramic", 20, density=.25).at(x, y, -d * r.uniform(.4, .6)))
            x += r.choice([.10, .12, .13, .34], p=[.35, .3, .2, .15])
    return merge(out)


def sofa(w=2.3):
    """Long low sofa opposite the tank. Only ever seen in reflections, so it is kept simple."""
    d = .95
    out = [softbox((w, .17, d), .05, "own:boucle", 5, (0, 0, .004), .5).at(0, .17, 0), softbox((w, .40, .22), .09, "own:boucle", 6, (0, .008, .010), .5).at(0, .47, -d / 2 + .12)]
    for sx in (-1, 1):
        out.append(softbox((.22, .30, d - .05), .09, "own:boucle", 5, (.006, .008, .006), .5).at(sx * (w / 2 - .11), .39, .02))
    k = (w - .46) / 2
    for sx in (-.5, .5):
        out.append(softbox((k - .008, .17, d - .26), .06, "own:boucle", 7, (0, .018, .008), .5).at(sx * k, .335, .12))
    out.append(rbox((w - .2, .09, d - .2), (0, .045, 0), "own:black", .003, "x", "-y", .2))
    return merge(out)


# ---------------------------------------------------------------------------------------------------------------
def build():
    seed(41)
    room = Room(ID, OWN, gain=GAIN)
    # shell -------------------------------------------------------------------------------------------------------
    room.add(terrazzo_floor(GX, X1 + .06, GZ, ZF, (-1.8, -.6, .6, 1.8), (.75, 1.95, 3.15), density=1.0))
    room.add(ceiling())
    hid = PW / 2 - .06                                                             # hidden behind the walnut
    room.add(bent_wall([(WX, GZ), (WX, ZB), (-hid, ZB)], H, LIME, density=1.0, uv_offset=(.55, .25)), wall(2 * hid, H, "own:black", density=.05).at(-hid, F, ZB),
             wall(X1 - hid, H, LIME, density=1.0, uv_offset=(1.35, .05)).at(hid, F, ZB))
    room.add(bent_wall([(X0, ZF), (X0, WZ), (GX, WZ)], H, LIME, density=.7, uv_offset=(1.9, .1)))
    dz, dw, dh = 1.50, .94, 2.28                                                  # door in the right wall
    L = ZF - ZB
    right = T(X1, F, ZB) @ RY(-90)
    room.add(wall(L, H, LIME, [(dz - ZB - dw / 2, 0, dw, dh)], density=.75, uv_offset=(.2, .3)).tf(right), flush_door(dw, dh).at(dz - ZB, 0, 0).tf(right))
    front, nw, nh = T(X1, F, ZF) @ RY(180), 2.5, .74                               # niche above the sofa, in pale stone that mirrors softly
    nx = X1 - .2 - nw / 2
    room.add(wall(X1 - X0, H, "mat:travertine", [(nx, 1.02, nw, nh)], density=.35).tf(front), bar_niche(nw, nh).at(nx, 1.02, 0).tf(front))
    # skirting: a flat painted board, slightly proud
    sk = _clean([(.009, 0), (.009, .058), (.0075, .060), (0, .060)])
    for a, b in (((WX + .002, ZB), (-PW / 2 - .02, ZB)), ((PW / 2 + .02, ZB), (X1, ZB))):
        room.add(sweep([(a[0], F, a[1]), (b[0], F, b[1])], sk, "own:dark-paint", density=.8, caps=True))
    room.add(sweep([(X0, F, ZF), (X0, F, WZ + .002)], sk, "own:dark-paint", density=.5, caps=True))
    room.add(sweep([(X1, F, ZB), (X1, F, dz - dw / 2 - .001)], sk, "own:dark-paint", density=.7, caps=True), sweep([(X1, F, dz + dw / 2 + .001), (X1, F, ZF)], sk, "own:dark-paint", density=.4, caps=True))
    room.add(walnut_wall(), corner_window(), city_backdrop())

    # curtains: heavy linen on a black ceiling track -----------------------------------------------------------------
    hh = H - .022
    room.add(curtain(.40, hh, folds=6, mat="own:linen", seed_=12, depth=.052, spread=1.10, puddle=.010, density=.9, nv=22).at(WX + .115, F + .010, ZB + .085))
    room.add(curtain(.52, hh, folds=7, mat="own:linen", seed_=15, depth=.052, spread=1.10, puddle=.010, density=.7, nv=22).tf(T(X0 + .095, F + .010, WZ + .16), RY(90)))
    room.add(tube([(X0 + .095, TOP - .010, WZ + .46), (X0 + .095, TOP - .010, ZB + .30), (X0 + .12, TOP - .010, ZB + .16), (X0 + .28, TOP - .010, ZB + .085), (WX + .36, TOP - .010, ZB + .085)], .010, "own:black", 8, density=.3))

    # seat by the window ------------------------------------------------------------------------------------------------
    cx, cz, ry = CHAIR
    room.add(tub_chair(density=1.25).at(cx, F, cz, ry=ry))
    lx, lz, la = LAMP
    room.add(arc_lamp().at(lx, F, lz, ry=la))
    tx, tz = TABLE
    ty = F + .47
    room.add(marble_table().at(tx, F, tz, ry=25))
    room.add(art_book(.215, .160, .024, "own:cloth-ink", 2).at(tx - .030, ty, tz - .030, ry=24), art_book(.185, .140, .016, "own:cloth-bone", 3, (.30, .42, .42)).at(tx - .034, ty + .024, tz - .034, ry=196))
    room.add(coffee_cup().at(tx + .098, ty, tz + .098))
    # flex of the lamp, across the floor to the wall
    q = spline([(lx + .06, F + .012, lz - .13), (lx + .15, F + .0045, lz - .16), (lx + .33, F + .0045, lz - .10), (lx + .52, F + .0045, lz - .19), (WX + .12, F + .0045, ZB + .035), (WX + .16, F + .05, ZB + .012), (WX + .16, F + .19, ZB + .010)], 46)
    room.add(tube(q, .0032, "own:black", 6, density=.3))
    room.add(rbox((.082, .082, .008), (WX + .16, F + .23, ZB + .004), BRASS, .002, "y", "-z", .7))

    # canvas and console on the right --------------------------------------------------------------------------------------
    ax, ay, aw, ah = ART
    room.add(framed_canvas(aw, ah).at(ax, ay, ZB + .001, rz=.25))
    a, b, d, h = CON
    room.add(console(b - a, d, h).at((a + b) / 2, F, ZB + .003))
    y, z = F + h, ZB + .21
    urn = [(.0, 0), (.046, 0), (.049, .004), (.078, .045), (.106, .105), (.112, .165), (.092, .225), (.052, .262), (.034, .285), (.033, .312), (.040, .328), (.037, .330), (.028, .312), (.027, .285)]
    room.add(vase(urn, "own:ceramic", 1.0, 48).at(2.66, y, z - .01), branches(5, .74, .46, mat="own:twig", seed_=9, density=.5).at(2.66, y + .27, z - .01, ry=70))
    room.add(art_book(.30, .235, .030, "own:cloth-moss", 5).at(1.76, y, z + .02, ry=4), art_book(.27, .21, .022, "own:cloth-bone", 6).at(1.755, y + .030, z + .012, ry=176))
    room.add(vase("bowl", "mat:verdigris-bronze", .74, 48).at(1.76, y + .052, z + .01))
    # smoked hurricane with a candle
    hx, hz = 2.30, z + .03
    room.add(lathe(_clean([(.0, 0), (.047, 0), (.049, .003), (.049, .150), (.0478, .1512), (.0466, .150), (.0466, .008), (.0, .0075)]), "own:crystal", 40, density=.2).at(hx, y, hz))
    room.add(lathe(_clean([(.030, .008), (.030, .072), (.028, .075), (.012, .0725), (0, .072)]), "own:candle", 28, density=.8).at(hx, y, hz))
    room.add(lathe(_clean([(0, .074), (.0042, .080), (.0052, .087), (.0030, .098), (0, .108)]), "own:flame", 10, density=.3).at(hx, y, hz))
    # switch plate by the door
    sw = merge(rbox((.082, .082, .006), (0, 0, .003), BRASS, .0015, "y", "-z", .9), tube([(0, 0, .005), (0, -.004, .019)], [.0042, .0036], BRASS, 10, density=.6))
    room.add(sw.tf(T(X1, F + 1.08, dz - dw / 2 - .16), RY(-90)))

    room.add(sofa().at(.2, F, 3.52, ry=180))
    return room


def openings():
    return [(((GX + WX) / 2, F + H / 2, GZ - .06), (0, 0, 1), WX - GX - .06, H - .14), ((GX - .06, F + H / 2, (GZ + WZ) / 2), (1, 0, 0), WZ - GZ - .06, H - .14)]


def spot(pos, target, watts, color, angle, blend=.6, radius=.015):
    l = bpy.data.lights.new("spot", "SPOT")
    l.energy, l.color, l.spot_size, l.spot_blend, l.shadow_soft_size = watts, color, math.radians(angle), blend, radius
    ob = bpy.data.objects.new("spot", l)
    bpy.context.scene.collection.objects.link(ob)
    R._aim(ob, pos, target)
    ob.visible_camera = ob.visible_glossy = False
    return ob


def lights(rig):
    if rig == "day":
        rig_day(openings(), sky=1.0, sun_dir=(-1, .52, .30), sun_strength=.40, sun_angle=22)
        # what a photographer would add: light from the unseen half of the room
        area((.9, 1.0, 3.7), (.2, .3, -.6), (3.2, 1.7), .25, (1.0, .97, .93))
    elif rig == "evening":
        rig_dusk(openings(), sky=.022)
        # warm lines behind both edges of the walnut wall, and in the slot above it
        for sx in (-1, 1):
            area((sx * (PW / 2 - .014), F + H / 2, ZB + .012), (sx * 3, F + H / 2, ZB + .012), (.018, H - .10), 1.9, WARM)
        area((0, TOP + .105, -.455), (0, TOP - .62, ZB + .045), (2.5, .02), 2.1, WARM, spread=130)
        lx, lz, la = LAMP
        c, s = math.cos(math.radians(la)), math.sin(math.radians(la))
        point((lx + 1.182 * c, F + 1.584, lz - 1.182 * s), 2.6, WARM, .040)
        spot((ART[0], TOP - .01, .42), (ART[0], ART[1] - .05, ZB), 2.0, WARM, 60, .8)
        point((2.30, F + CON[3] + .092, ZB + .24), .035, AMBER, .006)
        a, b, d, h = CON
        area(((a + b) / 2, F + .052, ZB + d - .055), ((a + b) / 2, F, ZB + d + .02), (b - a - .14, .010), 1.5, WARM, spread=160)
        # a warm wash down the stone wall behind the viewer, which brass and marble mirror
        area((.1, TOP - .03, ZF - .24), (.1, F + .7, ZF), (5.2, .03), 3.6, WARM, spread=150)
        # the rest of the lamplit room, never in shot
        area((.2, 1.05, 3.7), (0, .30, -.6), (3.4, 1.8), .055, (1.0, .80, .60))
        area((0, TOP - .05, 1.8), (0, 0, 1.7), (2.8, 2.4), .075, (1.0, .78, .56))
    else:
        rig_glow()


def thin_glass():
    """The library's glass is meant for flat panes: on round vessels the back faces would mirror everything. Use the
    viewing angle alone, which is the same from both sides."""
    for m in bpy.data.materials:
        if m.name.startswith("own:crystal"):
            nt = m.node_tree
            fr = next(n for n in nt.nodes if n.type == "FRESNEL")
            lw, pw = nt.nodes.new("ShaderNodeLayerWeight"), nt.nodes.new("ShaderNodeMath")
            pw.operation = "POWER"
            pw.inputs[1].default_value = 4
            nt.links.new(lw.outputs["Facing"], pw.inputs[0])
            nt.links.new(pw.outputs[0], fr.outputs[0].links[0].to_socket)


def plain_fronts(w, h, cols, rows, mat, *_, **k):
    """Flat push-to-open doors for the stand in the thumbnail, in place of the library's framed panels."""
    n = cols if isinstance(cols, int) else len(cols)
    return merge([rbox((w / n - .003, h, .02), (w * (i + .5) / n, h / 2, -.01), mat, .0015, "y", "-z") for i in range(n)])


def thumb(room, a):
    """Evening, with the tank as the brightest thing in the room."""
    from room_study import TANK                       # the shared planting of the placeholder tank
    city_picture(room, "evening")
    room.scene("evening")
    thin_glass()
    lights("evening")
    keep, R.panelling = R.panelling, plain_fronts
    try:
        placeholder_tank(OWN, NERO, NERO, GAIN["evening"], lamp=38, layout=TANK)
    finally:
        R.panelling = keep
    # what the water box throws on the wall behind it
    area((0, .30, -.22), (0, .34, -1), (.9, .40), 1.1 / GAIN["evening"], (.62, .93, .95), spread=170)
    setup_cycles(int(a.get("samples", 512)))
    k = float(a.get("scale", 1))
    render(room.renders / "thumb.png", (.70, .50, 2.30), (-.24, .15, -.1), 44, (int(1280 * k), int(800 * k)), math.log2(GAIN["evening"]) + float(a.get("exposure", .55)))
    im = bpy.data.images.load(str(room.renders / "thumb.png"))
    im.scale(640, 400)
    im.file_format = "WEBP"
    im.save(filepath=str(room.out / "thumb.webp"), quality=90)


VIEWS = {  # position, target, vertical fov, resolution
    "main": ((0, .45, 1.6), (0, .28, 0), 45, (1280, 800)),
    "wide": ((0, .60, 3.0), (0, .35, -.3), 50, (1280, 800)),
    "left": ((1.7, .55, 1.9), (-1.5, .25, .2), 50, (1280, 800)),
    "right": ((-1.8, .55, 1.9), (1.5, .15, .1), 50, (1280, 800)),
    "orbit": ((1.7, .55, 1.9), (0, .2, 0), 45, (1280, 800)),
    "chair": ((-.75, .25, 1.35), (-1.98, -.28, .0), 42, (1000, 900)),
    "table": ((-.70, .12, .75), (-1.46, -.36, -.2), 38, (1000, 900)),
    "dome": ((-.55, .55, 1.35), (-1.7, .75, .1), 44, (1000, 900)),
    "canvas": ((1.55, .55, 1.45), (2.15, .40, -.6), 55, (1000, 1100)),
    "console": ((1.45, .12, .75), (2.15, -.30, -.5), 45, (1100, 900)),
    "window": ((-.6, .5, 2.4), (-2.6, .35, -.3), 55, (900, 1100)),
    "wall": ((.75, .9, .9), (-.15, .75, -.6), 50, (1100, 900)),
    "tankside": ((-.3, .35, 1.5), (-1.0, .1, -.5), 45, (1100, 900)),
    "door": ((.4, .5, .6), (3.0, .3, 1.3), 60, (1000, 1000)),
    "front": ((0, .6, -.2), (.3, .2, 4), 75, (1280, 800)),
}
EXPOSURE = {"day": 1.1, "evening": 0.8, "glow": 0.6}


INFO = {
    "id": ID, "name": "Night lounge",
    "description": "A dim evening room with dark limewash, book-matched walnut and thin brass lines, and the city lights in a corner window.",
    "sunDirection": [-0.857, 0.446, 0.257], "keyColour": "#ffd2a0", "standSuggestion": "nero-marquina-marble",
}


def main():
    a = argv()
    stages = set(a.get("stage", "preview").split(","))
    glb = ROOT / f"public/assets/rooms/{ID}/room.glb"
    check = lambda: check_glb(glb, ((-1.2, 1.2), (-.735, 1.1), (-.45, 2.6)))
    if stages == {"check"}:
        return check()
    room = build().finish(pack=bool(stages & {"bake", "post", "export"}), start=float(a.get("start", 640)))
    rigs = a.get("rig", "day,evening,glow").split(",")
    fine = int(a.get("fine", a.get("samples", 768)))            # samples for light maps and panoramas, --samples is for stills

    def scene(rig):
        city_picture(room, rig)
        room.scene(rig)
        thin_glass()
        lights(rig)
    if "preview" in stages:
        for rig in rigs:
            scene(rig)
            setup_cycles(int(a.get("samples", 160)))
            for v in a.get("views", "main").split(","):
                pos, tgt, fov, res = VIEWS[v]
                k = float(a.get("scale", 1))
                render(room.renders / f"{v}-{rig}.png", pos, tgt, fov, (int(res[0] * k), int(res[1] * k)), float(a.get("exposure", EXPOSURE[rig])) + math.log2(GAIN[rig]))
    city_picture(room)
    if stages & {"bake", "post"}:
        for rig in rigs:
            if "bake" in stages:                      # otherwise only gains or glow values changed
                bake(room, rig, lambda: lights(rig), fine)
            room.glow_map(rig)
            city_glow(room, rig)
            probe(room, rig, WALNUT, (-1.3, .10, -.60), (1.3, 1.2, -.5))
            probe(room, rig, LIME, (-9, -.5, -.62), (9, 1.6, -.58))
            probe(room, rig, "own:terrazzo", (-3, -1, -.4), (3, 0, 3))
        post(room, "lightmaps", json.dumps({r: GAIN[r] for r in rigs}))
    if "export" in stages:
        export_glb(room)
        (room.out / "room.json").write_text(json.dumps(INFO, indent=2) + "\n")
    if "env" in stages:
        for rig in [r for r in rigs if r != "glow"]:
            scene(rig)
            setup_cycles(fine)
            panorama(room.cache / f"env-{rig}.npy")
        post(room, "panoramas", json.dumps({r: GAIN[r] for r in rigs if r != "glow"}))
    if "thumb" in stages:
        thumb(room, a)
    if "check" in stages:
        check()


if __name__ == "__main__":
    main()
