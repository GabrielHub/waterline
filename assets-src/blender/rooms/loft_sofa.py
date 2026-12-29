"""The leather sofa of the brick loft. Cushions, the loose linen pillow and the wool throw are real cloth simulations, so that
creases, sagging and contact come from physics and not from noise.

    blender --background --factory-startup --python rooms/loft_sofa.py -- [--preview]      simulates, writes tex/sofa.npz
loft.py only reads the result:  sofa() returns the finished Geo. Local frame: origin on the floor under the centre, front +Z."""
import math, sys
from pathlib import Path
import numpy as np
sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[1])]
import roomlib as R
from roomlib import *

FILE = ROOT / "assets-src/renders/loft/tex/sofa.npz"
W, D = 1.74, .94                       # outer width and depth
ARM, ARM_H, DECK, FOOT = .15, .615, .290, .150
ZB_, ZF_ = -.235, D / 2 - .012          # seat cavity: front of the back pad at deck height, front of the cushions
RAKE = .15                             # the back leans by this many metres per metre
IW = W - 2 * ARM                       # clear width between the arms
HIDE, STEEL = "own:cognac", "mat:blackened-steel"


# --- cloth pieces: closed cushions are one welded sheet of top, band and bottom ---------------------------------------
def cushion_grid(w, d, h, nx, ny, nh, crown=.02, power=9.0):
    """Vertices (x, y, z), quads and the panel layout of a boxed cushion lying flat, centre at the origin."""
    u, v = np.meshgrid(np.linspace(-1, 1, nx + 1), np.linspace(-1, 1, ny + 1), indexing="ij")
    m = np.maximum(np.abs(u), np.abs(v)) + 1e-9
    k = 1 / np.maximum((np.abs(u / m) ** power + np.abs(v / m) ** power) ** (1 / power), 1)          # rounded corners in plan
    k = 1 + (k - 1) * m ** 6
    x, z = u * k * w / 2, v * k * d / 2
    dome = crown * (1 - np.abs(u) ** 3) * (1 - np.abs(v) ** 3)
    V, idx = [], {}

    def vid(key, p):
        if key not in idx:
            idx[key] = len(V)
            V.append(p)
        return idx[key]
    key = lambda i, j, l: ("t", i, j) if l == nh else ("b", i, j) if l == 0 else ("s", i, j, l)
    top = np.array([[vid(key(i, j, nh), (x[i, j], h / 2 + dome[i, j], z[i, j])) for j in range(ny + 1)] for i in range(nx + 1)])
    bot = np.array([[vid(key(i, j, 0), (x[i, j], -h / 2 - dome[i, j], z[i, j])) for j in range(ny + 1)] for i in range(nx + 1)])
    ring = [(i, ny) for i in range(nx + 1)] + [(nx, j) for j in range(ny - 1, -1, -1)] + [(i, 0) for i in range(nx - 1, -1, -1)] + [(0, j) for j in range(1, ny)]
    band = np.array([[vid(key(i, j, l), (x[i, j] * (1 + .012 * math.sin(math.pi * l / nh)), -h / 2 + h * l / nh, z[i, j] * (1 + .012 * math.sin(math.pi * l / nh)))) for l in range(nh + 1)] for i, j in ring + ring[:1]])
    q = lambda A: np.stack([A[:-1, :-1], A[1:, :-1], A[1:, 1:], A[:-1, 1:]], 2).reshape(-1, 4)
    F = np.concatenate([q(top)[:, ::-1], q(bot), q(band)])
    return np.array(V, float), F, dict(top=top, bot=bot, band=band, seam=np.unique(np.r_[band[:, 0], band[:, -1]]))


def simulate(puff=1.0, file=FILE):
    """The filling keeps its volume: pressure = fill * (wanted / present volume - 1 + a little). puff scales the wanted volume.
    Every collider is a closed body, because the solver pushes cloth to the front of single sheets."""
    import bpy
    Room.clear()
    sc = bpy.context.scene
    sc.gravity = (0, 0, -9.81)

    def mesh(name, V, F):
        me = bpy.data.meshes.new(name)
        me.from_pydata((np.asarray(V) @ TO_BL.T).tolist(), [], [tuple(int(k) for k in f) for f in F])
        me.update()
        ob = bpy.data.objects.new(name, me)
        sc.collection.objects.link(ob)
        return ob

    def solid(ob, thick=.003, friction=18):
        ob.modifiers.new("hit", "COLLISION")
        ob.collision.thickness_outer, ob.collision.thickness_inner = thick, .03
        ob.collision.cloth_friction = friction
        ob.collision.damping = .6
        return ob

    def box(size, c, rake=0.0, r=.02):
        g = softbox(size, r, HIDE, 3)
        if rake:
            g.v[:, 2] -= (g.v[:, 1] + c[1] - DECK) * rake
        g.v += c
        v, inv = np.unique(np.round(g.v, 6), axis=0, return_inverse=True)
        return solid(mesh("solid", v, inv.reshape(-1)[g.f]))

    def cloth(ob, frames, start=None, seam=None, mass=.35, stiff=40, bend=6, fill=0, volume=None, shrink=0, grav=1.0, damp=8, gap=.003, selfc=True):
        """Run the simulation. The rest shape is the mesh as built, start = initial vertex positions."""
        if start is not None:
            ob.shape_key_add(name="rest")
            k = ob.shape_key_add(name="start")
            k.data.foreach_set("co", (np.asarray(start) @ TO_BL.T).astype(np.float32).ravel())
            k.value = 1
        m = ob.modifiers.new("cloth", "CLOTH")
        s, c = m.settings, m.collision_settings
        if start is not None:
            s.rest_shape_key = ob.data.shape_keys.key_blocks["rest"]
        s.quality, s.mass = 9, mass
        s.tension_stiffness = s.compression_stiffness = stiff
        s.shear_stiffness, s.bending_stiffness = stiff * .5, bend
        s.tension_damping = s.compression_damping = s.shear_damping = damp
        s.bending_damping, s.air_damping = .8, 1.5
        s.effector_weights.gravity = grav
        if fill:
            s.use_pressure, s.pressure_factor, s.uniform_pressure_force = True, fill, .02
            s.use_pressure_volume, s.target_volume = True, volume
        if seam is not None and shrink:
            vg = ob.vertex_groups.new(name="seam")
            vg.add([int(i) for i in seam], 1.0, "REPLACE")
            s.vertex_group_shrink, s.shrink_min, s.shrink_max = "seam", 0, shrink
        c.use_collision, c.collision_quality, c.distance_min, c.friction = True, 3, gap, 12
        c.use_self_collision, c.self_distance_min = selfc, gap
        m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
        sc.frame_start, sc.frame_end = 1, frames
        t = time.time()
        for f in range(1, frames + 1):
            sc.frame_set(f)
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        v = np.empty(len(ev.data.vertices) * 3, np.float32)
        ev.data.vertices.foreach_get("co", v)
        P = v.reshape(-1, 3) @ TO_BL
        F = [tuple(p.vertices) for p in ob.data.polygons]
        bpy.data.objects.remove(ob)
        print(f"[cloth] {len(P)} vertices, {frames} frames, {time.time() - t:.0f}s, y {P[:, 1].min():.3f}..{P[:, 1].max():.3f}")
        return P.astype(float), F
    out = {}
    # the frame, as solid boxes
    box((W, .20, D + .1), (0, DECK - .10, 0))
    for s in (-1, 1):
        box((ARM, ARM_H - .1, D), (s * (W - ARM) / 2, .1 + (ARM_H - .1) / 2, 0), r=.03)
    box((IW + .1, .60, .20), (0, .55, ZB_ - .10), RAKE)
    # seat cushions: a little too large for their place, so the hide has to buckle at the sides
    cd, cw, ch = ZF_ - ZB_, IW / 2, .165
    spacer = lambda s: box((.30, 1.2, 1.3), (-s * .153, .88, 0), r=.004)                  # stands in for the neighbour
    volume = lambda V, F: float(np.einsum("ij,ij->", V[F].mean(1), np.cross(V[F[:, 2]] - V[F[:, 0]], V[F[:, 3]] - V[F[:, 1]])) / 6)
    r = np.random.default_rng(4)
    done = []
    for i, s in enumerate((-1, 1)):
        side = spacer(s)
        V, F, lay = cushion_grid(cw * 1.035, cd * 1.03, ch, 56, 56, 8, .016)
        V[:, 1] += .0015 * noise3(V * 14 + i * 7, 3)
        c = np.array([s * cw / 2, DECK + ch / 2 + .016, ZB_ + cd / 2 + .012])
        ob = mesh("seat", V, F)
        P, F2 = cloth(ob, 70, (V * [.955, .94, .955]) + c, lay["seam"], mass=.05, stiff=60, bend=3.0 + i, fill=220, volume=volume(V, F) * (.97 + .03 * i) * puff, shrink=.045)
        out[f"seat{i}"] = P
        bpy.data.objects.remove(side)
        done.append((P, F2))
    for P, F2 in done:
        solid(mesh("seat done", P, F2), .003, 25)
    # back cushions, fuller at the bottom, resting on the seat and against the raked back
    bw, bh, bd = IW / 2, .47, .185
    done = []
    for i, s in enumerate((-1, 1)):
        side = spacer(s)
        V, F, lay = cushion_grid(bw * 1.03, bh, bd, 56, 44, 8, .030, 7.0)
        V[:, 1] += .0015 * noise3(V * 14 + i * 5, 9)
        # stand it up: cushion z becomes height, the crowned top faces the front
        th = math.degrees(math.atan(RAKE)) + 3
        M = T(s * bw / 2, DECK + ch + .045 + bh / 2, ZB_ + bd / 2 + .018) @ RX(90 - th)
        S0 = V * [.955, .94, .95]
        ob = mesh("back", V, F)
        P, F2 = cloth(ob, 80, S0 @ M[:3, :3].T + M[:3, 3], lay["seam"], mass=.05, stiff=50, bend=2.2 + i * .6, fill=150, volume=volume(V, F) * (.93 + .03 * i) * puff, shrink=.05)
        out[f"back{i}"] = P
        bpy.data.objects.remove(side)
        done.append((P, F2))
    for P, F2 in done:
        solid(mesh("back done", P, F2), .003, 25)
    # linen pillow thrown into the left corner
    V, F, lay = cushion_grid(.50, .50, .012, 44, 44, 1, .055, 30.0)
    V[:, 1] += .001 * noise3(V * 18, 5)
    M = T(-W / 2 + ARM + .275, DECK + ch + .290, ZB_ + .335) @ RY(24) @ RX(90 - 24) @ RY(8)
    ob = mesh("pillow", V, F)
    P, F2 = cloth(ob, 80, V * .97 @ M[:3, :3].T + M[:3, 3], lay["seam"], mass=.05, stiff=22, bend=.45, fill=60, volume=volume(V, F) * .92 * puff, shrink=.05, gap=.004)
    out["pillow"] = P
    solid(mesh("pillow done", P, F2), .003, 25)
    # wool throw over the right arm: rows run along x, over the arm and onto the seat
    nx, nz = 78, 34
    u, v = np.meshgrid(np.linspace(-.5, .5, nx + 1), np.linspace(-.5, .5, nz + 1), indexing="ij")
    V = np.stack([u * 1.24, .010 * noise1(v * 9 + 4, 3) + .012 * noise1(u * 7 + v * 5 + 9, 8), v * .56], -1).reshape(-1, 3)
    idx = np.arange(len(V)).reshape(nx + 1, nz + 1)
    F = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    squeeze = V * [1, 1, .84]
    squeeze[:, 1] += .016 * np.cos(V[:, 2] / .56 * 2 * np.pi * 3.5)                       # it was gathered, not spread out
    M = T(W / 2 - ARM / 2 - .06, ARM_H + .075, .10) @ RY(-7)
    ob = mesh("throw", V, F)
    P, _ = cloth(ob, 95, squeeze @ M[:3, :3].T + M[:3, 3], None, mass=.16, stiff=14, bend=.35, damp=6, gap=.006)
    out["throw"] = P
    file.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(file, **{k: v.astype(np.float32) for k, v in out.items()})
    for k, v in out.items():
        print("  ", k, v.min(0).round(3), v.max(0).round(3))
    print("[sofa] saved", file)


# --- finished sofa ------------------------------------------------------------------------------------------------------
def _panel(P, st, mat, step, density, flip=False, smooth=80):
    """Quad sheet from simulated points, every step-th row, UV0 and lightmap from the flat cutting pattern."""
    pick = lambda n: np.unique(np.r_[np.arange(0, n - 1, step), n - 1])
    a, b = pick(P.shape[0]), pick(P.shape[1])
    P, st = P[np.ix_(a, b)], st[np.ix_(a, b)]
    return grid(P, mat, uv=st + R.rng.uniform(0, 1.5, 2), lm=st - st.reshape(-1, 2).min(0), flip=flip, smooth=smooth, density=density)


def _cushion(P, args, mat, step, density, bottom=False, piping=.0036, hollow=0.0):
    V, F, lay = cushion_grid(*args)
    if hollow:                                                            # the place where people sit
        u, v = V[:, 0] / args[0] * 2, V[:, 2] / args[1] * 2
        P = P - np.array([0, 1, 0]) * (hollow * np.exp(-(u ** 2 * 1.6 + (v + .05) ** 2 * 1.6)) * (V[:, 1] > 0))[:, None]
    top, band = lay["top"], lay["band"]
    out = [_panel(P[top], V[top][..., [0, 2]] * [1, -1], mat, step, density, True)]
    if bottom:
        out.append(_panel(P[lay["bot"]], V[lay["bot"]][..., [0, 2]], mat, step, density * .8))
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(V[band[:, 0]], axis=0), axis=1))]
    st = np.stack(np.broadcast_arrays(s[:, None], np.linspace(0, args[2], args[5] + 1)[None]), -1)
    out.append(_panel(P[band], st, mat, step, density))
    if piping:
        for l in ((-1, 0) if bottom or args[5] > 1 else (0,)):
            loop = P[band[::step, l]]
            loop = np.vstack([loop[:-1] if np.allclose(loop[0], loop[-1]) else loop, loop[:1]])
            out.append(tube(loop, piping, mat, 5, closed=True, density=density * 1.1))
    return merge(out)


def sofa(density=1.0, file=FILE):
    z = np.load(file)
    out = []
    cd, cw, ch = ZF_ - ZB_, IW / 2, .165
    for i in range(2):
        out.append(_cushion(z[f"seat{i}"].astype(float), (cw * 1.035, cd * 1.03, ch, 56, 56, 8, .016), HIDE, 2, density, hollow=.010))
        out.append(_cushion(z[f"back{i}"].astype(float), (IW / 2 * 1.03, .47, .185, 56, 44, 8, .030, 7.0), HIDE, 2, density))
    out.append(_cushion(z["pillow"].astype(float), (.50, .50, .012, 44, 44, 1, .055, 30.0), "own:linen", 2, density, bottom=True, piping=.0022))
    # upholstered frame: slack hide over a firm core, seams with a double line of stitches
    slack = lambda s_, a: lambda P: P + (a * noise3(P * [7, 9, 7] + s_, 3) + a * .45 * (1 - np.abs(noise3(P * [11, 30, 11] + s_, 5)) * 2))[..., None] * np.sign(P) * [1, .35, .55]
    for s in (-1, 1):
        arm = softbox((ARM, ARM_H - FOOT, D), .028, HIDE, 9, (.007, .006, .004), density, "", slack(3 * s, .0030))
        out.append(arm.jitter_uv().at(s * (W - ARM) / 2, FOOT + (ARM_H - FOOT) / 2, 0))
        for f in (-1, 1):                                                 # welt around the arm front
            x0 = s * (W - ARM) / 2 + f * (ARM / 2 - .010)
            out.append(tube([(x0, FOOT + .012, D / 2 - .008), (x0, ARM_H - .030, D / 2 - .008), (x0 - f * .016, ARM_H - .010, D / 2 - .008)], .0032, HIDE, 5, density=density * .3))
    out.append(softbox((IW + .02, DECK - FOOT, D - .05), .020, HIDE, 8, (0, 0, .005), density, "-y", slack(9, .0022)).jitter_uv().at(0, FOOT + (DECK - FOOT) / 2, -.002))
    back = softbox((IW + .012, .60, .16), .045, HIDE, 8, (0, .006, .006), density * .7, "-y", slack(14, .0030))
    back.v[:, 2] -= (back.v[:, 1] + .26) * RAKE
    out.append(back.jitter_uv().at(0, .150 + .30, ZB_ - .088))
    # blackened steel cradle
    for sx in (-1, 1):
        for sz in (-1, 1):
            out.append(rbox((.028, FOOT, .028), (sx * (W / 2 - .075), FOOT / 2, sz * (D / 2 - .085)), STEEL, .002, "y", "+y", .7))
        out.append(rbox((.028, .028, D - .20), (sx * (W / 2 - .075), FOOT - .016, 0), STEEL, .002, "z", "", .4))
    for sz in (-1, 1):
        out.append(rbox((W - .18, .028, .028), (0, FOOT - .016, sz * (D / 2 - .085)), STEEL, .002, "x", "-x +x", .5))
    # throw: outer sheet, hem and a short twisted fringe
    nx, nz = 78, 34
    P = z["throw"].astype(float).reshape(nx + 1, nz + 1, 3)
    st = np.stack(np.meshgrid(np.linspace(0, 1.24, nx + 1), np.linspace(0, .56, nz + 1), indexing="ij"), -1)
    n = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
    n = -n if n[nx // 2, nz // 2, 1] < 0 else n
    up = P + n * .0035
    g = _panel(up, st, "own:wool", 2, density)
    nn = np.cross(g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 3]] - g.v[g.f[:, 0]])
    if (nn * n[nx // 2, nz // 2]).sum() < 0 and nn[len(nn) // 2] @ n[nx // 2, nz // 2] < 0:
        g.flip()
    out.append(g)
    rim = np.concatenate([up[::2, 0], up[-1, 2::2], up[::-2, -1][1:], up[0, ::-2][1:]])
    out.append(tube(np.vstack([rim[:-1], rim[:1]]), .0038, "own:wool", 5, closed=True, density=density * 1.1))
    r = np.random.default_rng(3)
    for row, prev in ((0, 2), (nx, nx - 2)):
        for t in np.linspace(.4, nz - .4, 40):
            j = int(t)
            p = up[row, j] * (1 - t % 1) + up[row, min(j + 1, nz)] * (t % 1)
            d = up[row, j] - up[prev, j]
            d /= np.linalg.norm(d)
            fall = np.array([0, -1, 0]) if p[1] < .52 and abs(p[0]) > W / 2 else d
            q = np.array([p + (d * (1 - k) + fall * k) * .055 * k + r.normal(0, .0025, 3) * k for k in (0, .35, .7, 1)])
            if abs(p[0]) < W / 2 - ARM:                                      # on the seat: lie on the cushion
                q[:, 1] = np.maximum(q[:, 1], p[1] - .002)
            out.append(tube(q, np.array([.0016, .0019, .0017, .0009]), "own:wool", 4, density=.25, caps=False))
    return merge(out)


def preview(file=FILE, tag=""):
    room = Room("loft", __import__("loft").OWN, gain={"day": 1.0})
    seed(1)
    room.add(sofa(file=file), quad((-3, 0, 3), (3, 0, 3), (3, 0, -.6), (-3, 0, -.6), "mat:reclaimed-pine"), quad((-3, 0, -.6), (3, 0, -.6), (3, 3, -.6), (-3, 3, -.6), "mat:limewash-plaster"))
    room.finish(pack=False)
    room.scene("day")
    world_sky((.45, .5, .55), (.4, .42, .45), (.2, .18, .15))
    area((-2.4, 2.0, 1.6), (0, .3, 0), (1.2, 1.6), 9, (1, .86, .7))
    setup_cycles(96)
    render(room.renders / f"sofa-a{tag}.png", (1.3, 1.05, 2.0), (0, .36, 0), 36, (1100, 800), .2)
    render(room.renders / f"sofa-b{tag}.png", (-.5, .95, 1.5), (-.1, .45, 0), 42, (1100, 800), .2)


if __name__ == "__main__":
    a = argv()
    puffs = [float(k) for k in a.get("puff", "1").split(",")]             # several values: variants to compare, next to FILE
    for k in puffs:
        f = FILE if len(puffs) == 1 else FILE.with_name(f"sofa-{k:g}.npz")
        if "keep" not in a:
            simulate(k, f)
        if "preview" in a:
            preview(f, "" if len(puffs) == 1 else f"-{k:g}")
