"""The conservatory: a Victorian garden room of painted iron and old glass. Built with roomlib, see ROOMLIB.md.

blender --background --factory-startup --python rooms/conservatory.py -- --stage preview --rig day --views main,left
stages: preview, bake, post, export, env, thumb, check, all; several with commas run in this order in one process.
Run rooms/conservatory_textures.py once before. Plants, ironwork and furniture live in rooms/conservatory_parts.py."""
import json, math, struct, sys
from pathlib import Path
sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[1])]
import roomlib as R
from roomlib import *
import conservatory_parts as C
from conservatory_parts import *

X, ZG, ZF, F = 2.9, -.74, 4.1, FLOOR                    # glass planes left/right and behind the tank, house wall, floor
LEDGE = .18                                              # the dwarf wall stands this far in front of the glass
COP, SPRING, TRANSOM, EAVES = .68, 1.72, 2.17, 2.41      # heights above the floor: coping, arch springing, transom, eaves
YE, RISE = F + 2.45, 1.45                                # springing line and rise of the elliptical glass vault
BAYS_B, BAYS_S = 7, 6
RIBS = [ZG + (ZF - ZG) * i / BAYS_S for i in range(BAYS_S + 1)]
GAIN = {"day": .72, "evening": 1.25, "glow": 1.0}
WARM = (1.0, .74, .44)

OWN = {
    "own:foliage": dict(albedo=TEX / "foliage-albedo.webp", normal=TEX / "foliage-normal.webp", rough=.52, nscale=.8, vcol=True, double=True, cutout=.38, through=.40, through_tint=(1.0, 1.12, .55)),
    "own:stem": dict(color="#8c9a58", rough=.6, vcol=True),
    "own:iron-paint": dict(albedo=TEX / "iron-albedo.webp", normal=TEX / "iron-normal.webp", orm=TEX / "iron-orm.webp", tile=.6, nscale=.7),
    "own:slate": dict(albedo=TEX / "slate-albedo.webp", normal=TEX / "slate-normal.webp", orm=TEX / "slate-orm.webp", tile=.9, nscale=.55, vcol=True),
    "own:joint": dict(albedo=TEX / "soil-albedo.webp", rough=.97, tile=.2),
    "own:soil": dict(albedo=TEX / "soil-albedo.webp", normal=TEX / "soil-normal.webp", rough=.95, tile=.2),
    "own:moss": dict(albedo=TEX / "moss-albedo.webp", normal=TEX / "moss-normal.webp", rough=.95, tile=.075, nscale=1.6),
    "own:clay": dict(albedo=TEX / "clay-albedo.webp", normal=TEX / "clay-normal.webp", rough=.86, tile=.5, nscale=.7, vcol=True),
    "own:bark": dict(color="#6d6250", normal=TEX / "soil-normal.webp", rough=.9, tile=.12, nscale=.6),
    "own:mortar": dict(color="#8b8470", rough=.96),
    "own:stone": dict(albedo=TEX / "stone-albedo.webp", normal=TEX / "stone-normal.webp", rough=.93, tile=.7, nscale=.9, vcol=True),
    "own:wicker": dict(albedo=TEX / "wicker-albedo.webp", normal=TEX / "wicker-normal.webp", orm=TEX / "wicker-orm.webp", tile=.24),
    "own:plait": dict(albedo=TEX / "plait-albedo.webp", normal=TEX / "plait-normal.webp", rough=.5, tile=.08),
    "own:cane-pole": dict(color="#93683a", rough=.42, coat=.3, coat_rough=.25),
    "own:ticking": dict(albedo=TEX / "ticking-albedo.webp", normal=TEX / "ticking-normal.webp", rough=.93, tile=.24, nscale=.8),
    "own:pillow": dict(color="#7d8570", normal=TEX / "ticking-normal.webp", rough=.95, tile=.24, nscale=.8),
    "own:lemon": dict(color="#e3bd2c", rough=.42, vcol=True),
    "own:ash-handle": dict(color="#8b6b49", rough=.55),
    "own:jute": dict(color="#a2875a", rough=.95),
    "own:china": dict(color="#e9e5da", rough=.16, coat=.5, coat_rough=.05),
    "own:tea": dict(color="#5b2a0c", rough=.04),
    "own:bell-glass": dict(color="#dfe8e4", rough=.02, alpha=.10, glass=True, bake=False),
    "own:glass-edge": dict(color="#9fbcaf", rough=.10),
    "own:candle": dict(color="#e8dcc0", rough=.5, glow={"evening": (2.6, 1.7, .8)}),
    "own:wick": dict(color="#15110d", rough=.9),
    "own:flame": dict(color="#fff0cf", rough=.4, bake=False, shadow=False, glow={"evening": (8, 5.6, 2.4)}),
    "own:bulb": dict(color="#fff4e0", rough=.12, bake=False, shadow=False, glow={"day": .8, "evening": (8, 5.9, 3.3)}),
    "own:opal-glass": dict(color="#ece6d8", rough=.2, glow={"evening": (7, 5.4, 3.4)}),
    "own:cable": dict(color="#1c1b18", rough=.6),
    "own:door-paint": dict(color="#4c5a4c", rough=.42),
    "own:window-glass": dict(albedo=TEX / "glass-albedo.webp", rough=.08, film=True, double=True, nscale=0),
    "own:window-view": dict(albedo=TEX / "window-view-albedo.webp", rough=1, bake=False, shadow=False, unlit=True, double=True, glow={"day": (1.72, 1.69, 1.58), "evening": (.062, .110, .23), "glow": 0}),
}


# ---------------------------------------------------------------------------------------------------------------
# cut-out leaves and dirty glass: roomlib has no alpha textures, so they are wired in here
# ---------------------------------------------------------------------------------------------------------------
_material, _export, _setup = R.cycles_material, R.export_glb, R.setup_cycles


def cycles_material(m, rig, target=None, gain=1.0):
    """roomlib's material plus: cutout (alpha test), through (share of light a leaf lets pass) and film (alpha blended grime
    on clear glass). In a bake the lit point itself counts as solid, everything the light meets on its way is cut out."""
    bm = _material(m, rig, target, gain)
    cutout, film, through = (getattr(m, k, None) for k in ("cutout", "film", "through"))
    if not (cutout or film):
        return bm
    nt = bm.node_tree
    N, L, active = nt.nodes.new, nt.links.new, nt.nodes.active
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    tex = next(n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image and "albedo" in n.image.name)
    sh = out.inputs[0].links[0].from_socket
    if through or film:
        t, mu, mx = N("ShaderNodeBsdfTranslucent"), N("ShaderNodeMix"), N("ShaderNodeMixShader")
        mu.data_type, mu.blend_type = "RGBA", "MULTIPLY"
        mu.inputs[0].default_value = 1
        L(tex.outputs[0], mu.inputs[6])
        mu.inputs[7].default_value = (*getattr(m, "through_tint", (1, 1, 1)), 1)
        L(mu.outputs[2], t.inputs[0])
        mx.inputs[0].default_value = through or .5
        L(sh, mx.inputs[1]); L(t.outputs[0], mx.inputs[2])
        sh = mx.outputs[0]
    fac = tex.outputs[1]
    if cutout:
        gt = N("ShaderNodeMath")
        gt.operation = "GREATER_THAN"
        gt.inputs[1].default_value = cutout
        L(fac, gt.inputs[0])
        fac = gt.outputs[0]
    clear = N("ShaderNodeBsdfTransparent").outputs[0]
    if target:
        lp, hi = N("ShaderNodeLightPath"), N("ShaderNodeMath")
        hi.operation = "MAXIMUM"
        L(fac, hi.inputs[0]); L(lp.outputs["Is Camera Ray"], hi.inputs[1])
        fac = hi.outputs[0]
    elif film:
        gl, fr, mg = N("ShaderNodeBsdfGlossy"), N("ShaderNodeFresnel"), N("ShaderNodeMixShader")
        gl.inputs["Roughness"].default_value = .01
        fr.inputs["IOR"].default_value = 1.30
        L(fr.outputs[0], mg.inputs[0]); L(clear, mg.inputs[1]); L(gl.outputs[0], mg.inputs[2])
        clear = mg.outputs[0]
    mx = N("ShaderNodeMixShader")
    L(fac, mx.inputs[0]); L(clear, mx.inputs[1]); L(sh, mx.inputs[2]); L(mx.outputs[0], out.inputs[0])
    nt.nodes.active = active
    return bm


def export_glb(room, path=None):
    """roomlib's export, then the alpha modes. Tints here never exceed 1, so they are stored as they are."""
    g = room.g
    keep = g.col.copy()
    v = np.array([room.mats[MATS[i]].vcol if MATS[i] in room.mats else False for i in range(len(MATS))])[g.mat]
    g.col[v] *= 1.25
    path = _export(room, path)
    g.col = keep
    b = path.read_bytes()
    n = struct.unpack("<I", b[12:16])[0]
    j, rest = json.loads(b[20:20 + n]), b[20 + n:]
    for m in j["materials"]:
        q = room.mats[m["name"]]
        if getattr(q, "cutout", None):
            m["alphaMode"], m["alphaCutoff"] = "MASK", q.cutout
        if getattr(q, "film", None):
            m["alphaMode"] = "BLEND"
    t = json.dumps(j, separators=(",", ":")).encode()
    t += b" " * (-len(t) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 20 + len(t) + len(rest)) + struct.pack("<I4s", len(t), b"JSON") + t + rest)
    return path


def cycles(samples=128, denoise=True, bounces=8):
    sc = _setup(samples, denoise, bounces)
    sc.cycles.transparent_max_bounces = 48                    # many leaves and panes behind one another
    return sc


R.cycles_material, R.setup_cycles = cycles_material, cycles


# ---------------------------------------------------------------------------------------------------------------
# the building
# ---------------------------------------------------------------------------------------------------------------
def vault(t, z=0.0, inset=0.0):
    """Point of the glass vault at the angle t (0 right eaves, pi left eaves) and its normal into the room."""
    t = np.asarray(t, float)
    n = -unit(np.stack([np.cos(t) / X, np.sin(t) / RISE, 0 * t], -1))
    return np.stack([X * np.cos(t), YE + RISE * np.sin(t), np.full(t.shape, z)], -1) + n * inset, n


PURLINS = np.radians([0, 36, 66, 90, 114, 144, 180])


def roof():
    out = []
    t = np.linspace(0, np.pi, 29)
    for i, z in enumerate(RIBS):
        P, n = vault(t, z + (.03 if i == 0 else -.03 if i == len(RIBS) - 1 else 0))
        out.append(bar(P, n, MULLION, density=.5, scale=1.25))
    zs = []
    for a, b in zip(RIBS, RIBS[1:]):
        zs += [a, a + (b - a) / 3, a + (b - a) * 2 / 3]
    zs.append(RIBS[-1])
    t2 = np.linspace(0, np.pi, 21)
    for i, z in enumerate(zs):
        if i % 3:
            P, n = vault(t2, z)
            out.append(bar(P, n, ROOFBAR, density=.4))
    for a in PURLINS[1:-1]:
        P, n = vault(np.array([a, a]))
        P[:, 2] = (ZF, ZG)
        ridge = abs(a - np.pi / 2) < .01
        out.append(bar(P, n, MULLION, density=.5, scale=1.35 if ridge else .85))
    for a, b in zip(zs, zs[1:]):                                       # glass, one sheet per opening
        for t0, t1 in zip(PURLINS, PURLINS[1:]):
            tt = np.linspace(t0, t1, 5) if t0 < np.pi / 2 - .01 else np.linspace(t1, t0, 5)
            P = np.stack([vault(tt, z)[0] for z in (a, b)])
            g = grid(P, "own:window-glass", density=.08)
            lo, hi = g.lm.reshape(-1, 2).min(0), g.lm.reshape(-1, 2).max(0)
            g.uv = (g.lm - lo) / (hi - lo)
            out.append(g)
    # tie rods with a turnbuckle, they also carry the baskets and the lamp
    for z in RIBS[1:-1]:
        out.append(tube([(-X + .03, YE + .02, z), (X - .03, YE + .02, z)], .0075, IRON, 8, density=.5, caps=False))
        out.append(tube([(-.09, YE + .02, z), (-.075, YE + .02, z), (.075, YE + .02, z), (.09, YE + .02, z)], [.008, .016, .016, .008], IRON, 8, density=.5, caps=False))
        t = math.radians(78)
        out.append(tube([(0, YE + .035, z), (0, YE + RISE - .06, z)], .006, IRON, 6, density=.4, caps=False))
    return merge(out)


def gable():
    """Fanlight behind the tank: rays and arcs of cast iron under the end of the vault."""
    out, Z = [], np.array([0, 0, 1.])
    c = np.array([0, YE + .03, ZG])
    e = lambda t, k: np.stack([X * k * np.cos(t), (RISE - .03) * k * np.sin(t), 0 * t], -1) + c
    t = np.linspace(0, np.pi, 33)
    for k, prof, n in ((.30, MULLION, 17), (.66, ARCHBAR, 25)):
        out.append(bar(e(np.linspace(np.pi, 0, n), k), Z, prof, density=.6))
    rays = np.radians(np.linspace(0, 180, 13))
    for i, a in enumerate(rays[1:-1]):
        out.append(bar(e(np.array([a, a]), 1) * 0 + np.stack([e(np.array(a), .30), e(np.array(a), .99)]), Z, GLAZING if i % 2 else ARCHBAR, density=.6))
    for a in np.radians([45, 90, 135]):
        out.append(bar(np.stack([e(np.array(a), .06), e(np.array(a), .30)]), Z, GLAZING, density=.6))
    out.append(bar(e(np.linspace(np.pi, 0, 9), .07), Z, ARCHBAR, density=.6))
    for a, b in zip(rays, rays[1:]):                                   # scallops between the rays
        m = (a + b) / 2
        out.append(ring(e(np.array(m), .575) + [0, 0, .004], .062, .006, 16, density=.45))
        for k0, k1 in ((.30, .66), (.66, 1.0)):
            q = np.linspace(a, b, 4)
            P = np.stack([np.stack([e(np.array(s), k0), e(np.array(s), k1)]) for s in q[::-1]])
            g = grid(P, "own:window-glass", density=.08)
            u, v = np.meshgrid(np.linspace(0, 1, 4), [0, 1.], indexing="ij")
            I = np.arange(8).reshape(4, 2)
            f = np.stack([I[:-1, :-1], I[1:, :-1], I[1:, 1:], I[:-1, 1:]], 2).reshape(-1, 4)
            g.uv = np.stack([u, v], -1).reshape(-1, 2)[f][: len(g.f)]
            out.append(g)
    P = np.stack([np.stack([c + [0, 0, 0], e(np.array(s), .30)]) for s in np.linspace(np.pi, 0, 9)])
    g = grid(P, "own:window-glass", density=.08)
    g.uv = .3 + .4 * g.uv / 2
    out.append(g)
    return merge(out)


def house_wall():
    """Old brick wall of the house behind the viewer, with a glazed garden door."""
    dw, dh = 1.06, 2.16
    xs = np.unique(np.r_[np.linspace(-X, X, 31), -dw / 2, dw / 2])
    top = YE + RISE * np.sqrt(np.clip(1 - (xs / X) ** 2, 0, 1))
    out = []
    for a, b, ya, yb in zip(xs, xs[1:], top, top[1:]):
        y0 = F + dh if abs((a + b) / 2) < dw / 2 else F
        P = np.array([[(-a, y0, ZF), (-a, ya, ZF)], [(-b, y0, ZF), (-b, yb, ZF)]], float)
        P[..., 0] *= -1
        out.append(np.array(P))
    ch, part, gs = R._new("chart"), R._new("part"), []
    for P in out:
        g = grid(P[::-1], "mat:old-brick", uv=np.stack([-P[::-1][..., 0], P[::-1][..., 1]], -1), lm=np.stack([X - P[::-1][..., 0], P[::-1][..., 1] - F], -1), density=.35)
        g.ch[:], g.part[:] = ch, part
        gs.append(g)
    M = T(0, F, ZF) @ RY(180)
    d = [sash_window(dw - .02, dh - .02, (2, 3), "own:door-paint", reveal=.14, density=.35, architrave=.0, sill=False, shutters=False).set(density=.3)]
    for g in d:
        g.mat[g.mat == mat_id("own:window-glass")] = mat_id("own:bell-glass")
    d.append(rbox((dw + .24, .16, .05), (0, dh + .08, .012), STONE, .006, "x", "-z", .4))
    d.append(rbox((dw + .2, .05, .26), (0, .025, .10), STONE, .012, "x", "-y -z", .5))
    dark = quad((-dw, -.1, -.30), (dw, -.1, -.30), (dw, dh + .2, -.30), (-dw, dh + .2, -.30), "own:door-paint", density=.1)
    return merge(gs, merge(d, dark).tf(M))


def backdrop():
    """Garden on three sides, one picture mirrored side by side, and the hazy sky closed above. Only seen, never lit."""
    W, H, y0 = 9.4, 6.27, F - .52                          # size of the picture in the scene, its lower edge
    hx, zb, rc = 8.2, -6.4, 3.4
    pts = [(0, 15), (-hx / 2, 15), (-hx, 15)] + [(-hx, z) for z in np.linspace(9, zb + rc, 7)]
    pts += [(-hx + rc - rc * math.cos(a), zb + rc - rc * math.sin(a)) for a in np.linspace(0, np.pi / 2, 8)[1:]]
    pts += [(x, zb) for x in np.linspace(-hx + rc, 0, 4)[1:]]
    p = np.array(pts)
    p = np.vstack([p, (p[:-1] * [-1, 1])[::-1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    c = s[-1] / 2                                           # the picture is centred behind the tank
    folds = c + (np.arange(-5, 7) - .5 + .06) * W                                                      # where the picture turns over
    st = np.unique(np.round(np.r_[s, folds[(folds > 0) & (folds < s[-1])]], 5))
    q = np.stack([np.interp(st, s, p[:, 0]), np.interp(st, s, p[:, 1])], 1)
    u = (st - c) / W + .5 - .06
    out = []
    ctr = np.array([0, 1.4])
    rows = [("g", .30, .004), ("g", .62, .030), ("g", .93, .075), ("v", 0, .085), ("v", 0, .30), ("v", 0, .62), ("v", 0, .97), ("s", .80, .975), ("s", .45, .98), ("s", .02, .985)]
    ring_ = []
    for kind, f, v in rows:
        if kind == "g":
            xz, y = ctr + (q - ctr) * f, np.full(len(q), F - .02)
            if f < .5:
                xz = np.stack([np.clip(xz[:, 0], -X - .05, X + .05) * 0 + np.sign(xz[:, 0]) * np.minimum(np.abs(xz[:, 0]) * 1.2, 3.0), np.maximum(xz[:, 1], -1.0)], 1)
        elif kind == "v":
            xz, y = q, np.full(len(q), y0 + v * H)
        else:
            xz, y = ctr + (q - ctr) * f, np.full(len(q), y0 + H * .97 + (1 - f ** 1.7) * 3.6)
        ring_.append(np.stack([xz[:, 0], y, xz[:, 1]], 1))
    P = np.stack(ring_, 1)
    vv = np.array([r[2] for r in rows])
    for i in range(len(st) - 1):
        m = math.floor((u[i] + u[i + 1]) / 2)
        a, b = (u[i] - m, u[i + 1] - m) if m % 2 == 0 else (1 - (u[i] - m), 1 - (u[i + 1] - m))
        uv = np.stack(np.broadcast_arrays(np.array([a, b])[:, None], vv[None]), -1)
        out.append(grid(P[i:i + 2], "own:window-view", uv=uv, density=.03, smooth=180))
    return merge(out)


def festoon(points, sag=.10, drop=.05, per=2):
    """Garden string lights: cable swagged from hook to hook with small clear bulbs. Returns (geo, bulb positions)."""
    out, bulbs = [], []
    for a, b in zip(points, points[1:]):
        a, b = np.asarray(a, float), np.asarray(b, float)
        t = np.linspace(0, 1, 9)
        q = a + (b - a) * t[:, None] - np.stack([0 * t, sag * 4 * t * (1 - t), 0 * t], 1)
        out.append(tube(q, .0026, "own:cable", 4, density=.2, caps=False))
        for k in range(per):
            s = (k + .5) / per
            c = a + (b - a) * s - [0, sag * 4 * s * (1 - s), 0]
            out.append(lathe([(.0, .004), (.009, .003), (.0105, -.004), (.0105, -.026), (.0085, -.029)][::-1], "own:cable", 7, density=.3).at(*c))
            out.append(lathe([(0, -.074), (.010, -.071), (.0185, -.060), (.0205, -.049), (.016, -.037), (.009, -.028)], "own:bulb", 9, density=.3, smooth=90).at(*c))
            bulbs.append(c - [0, .052, 0])
    return merge(out), bulbs


def confine(g):
    """Leaves stop at the glass, and none may hang into the space that belongs to the tank."""
    leaf = np.isin(g.mat, [mat_id(LEAF), mat_id(STEM), mat_id("own:lemon")])
    idx = np.unique(g.f[leaf][g.f[leaf] >= 0])
    v = g.v[idx]
    soft = lambda d: np.where(d < .12, .03 + .09 * np.exp((np.minimum(d, .12) - .12) / .09), d)      # they bend away before they touch
    v[:, 0] = np.sign(v[:, 0]) * (X - soft(X - np.abs(v[:, 0])))
    v[:, 2] = ZG + soft(v[:, 2] - ZG)
    g.v[idx] = v
    q = g.v[np.maximum(g.f, 0)]
    bad = np.any((np.abs(q[..., 0]) < 1.215) & (q[..., 1] < 1.11) & (q[..., 1] > F + .02) & (q[..., 2] > -.462) & (q[..., 2] < 2.62), axis=1) & leaf
    dead = np.isin(g.part, np.unique(g.part[bad])) & leaf
    if dead.any():
        print(f"[confine] {dead.sum()} leaf faces removed from the tank space")
    return g.drop(~dead)


BULBS, LANTERN, GLOBE = [], (2.47, F + .82, -.36), (.0, 1.30, RIBS[5])


def build():
    r = seed(31)
    room = Room("conservatory", OWN, gain=GAIN)
    BULBS.clear()
    W, L = 2 * X, ZF - ZG
    back, left, right = T(-X, F, ZG), T(-X, F, ZF) @ RY(90), T(X, F, ZG) @ RY(-90)

    # shell ------------------------------------------------------------------------------------------------------
    room.add(flags(-X + .1, X - .1, ZG + .1, ZF + .02, density=1.0))
    room.add(stone_wall(W - 2 * LEDGE + .04, COP - .05, density=1.0).at(LEDGE - .02, 0, LEDGE).tf(back))
    room.add(stone_wall(L - LEDGE, COP - .05, density=.65).at(0, 0, LEDGE).tf(left), stone_wall(L - LEDGE, COP - .05, density=.65).at(LEDGE, 0, LEDGE).tf(right))
    room.add(coping(W, LEDGE + .06, density=1.0).at(0, COP, LEDGE + .028).tf(back))
    room.add(coping(L - LEDGE - .028, LEDGE + .06, density=.7).at(0, COP, LEDGE + .028).tf(left),
             coping(L - LEDGE - .028, LEDGE + .06, density=.7).at(LEDGE + .028, COP, LEDGE + .028).tf(right))
    room.add(glazed_wall(W, BAYS_B, COP, SPRING, TRANSOM, EAVES, density=.75).tf(back))
    room.add(glazed_wall(L, BAYS_S, COP, SPRING, TRANSOM, EAVES, density=.5, segs=13, rings=3).tf(left),
             glazed_wall(L, BAYS_S, COP, SPRING, TRANSOM, EAVES, density=.5, segs=13, rings=3).tf(right))
    for sx in (-1, 1):
        room.add(column(EAVES - COP - .02).at(sx * (X - .075), F + COP, ZG + .075))
        for z in RIBS[1:-1]:
            room.add(bracket().at(-X + .040, F + EAVES - .025, 0).tf(T(0, 0, z), RY(0 if sx < 0 else 180)))
    for i in range(1, BAYS_B):
        room.add(bracket(.26, .30).at(.040, 0, 0).tf(T(-X + W * i / BAYS_B, F + EAVES - .025, ZG), RY(-90)))
    room.add(roof(), gable(), house_wall(), backdrop())

    # lights that hang in the iron -----------------------------------------------------------------------------------
    y = F + TRANSOM - .035
    for pts, per in (([(-X + W * i / BAYS_B, y, ZG + .062) for i in range(BAYS_B + 1)], 2),
                     ([(-X + .062, y, z) for z in RIBS[:-1]], 1), ([(X - .062, y, z) for z in RIBS[:-1]], 1)):
        g, b = festoon(pts, per=per)
        BULBS.extend(b)
        room.add(g)
    gx, gy, gz = GLOBE
    room.add(sphere(.135, "own:opal-glass", 26, 16, density=.5).at(*GLOBE),
             lathe([(.075, .108), (.080, .120), (.050, .145), (.018, .158), (.012, .20), (.0, .205)], "mat:aged-brass", 22, density=.5).at(*GLOBE),
             tube([(gx, gy + .20, gz), (gx, YE + .02, gz)], .005, "mat:aged-brass", 6, density=.3))

    green = []                                               # everything that grows, kept clear of glass and tank later

    # left: palm, wicker chair, fern on a stand, lemon tree, tea table --------------------------------------------------
    green.append(potted(palm(3, 3, .92, .98, 17, .44, face=.80, spread=1.10), .205, kind="urn", x=-2.27, y=F, z=-.12))
    room.add(wicker_chair().at(-1.86, F, .93, ry=40))
    room.add(iron_table(.135, .60, .9).at(-1.52, F, -.20, ry=15))
    green.append(potted(fern(34, .40, pairs=22, pinna=.064, droop=(1.0, 2.1)), .092, kind="flower", x=-1.52, y=F + .60, z=-.20, saucer=True))
    room.add(iron_table(.205, .56).at(-1.50, F, 1.86), teacup().at(-1.47, F + .56, 1.80, ry=-35))
    green.append(potted(geranium(.13, 4, 1, size=.050), .048, x=-1.60, y=F + .56, z=1.92))
    green.append(potted(lemon_tree(), .185, kind="urn", x=-2.24, y=F, z=2.30))
    green.append(potted(fern(36, .50, pairs=24, pinna=.076), .125, x=-1.72, y=F, z=.10, saucer=True))

    for x, z, q in ((-2.27, -.12, .205), (-2.24, 2.30, .185)):                      # moss has settled on the compost of the old planters
        for k in range(4):
            a_ = 1.6 * k + r.uniform(0, 1)
            d_ = q * r.uniform(.42, .58)
            green.append(cushion(r.uniform(.024, .045), r.uniform(.022, .040), .016, fringe=10).at(x + d_ * math.cos(a_), F + q * 1.75 * .86 + .003, z + d_ * math.sin(a_)))

    # right: potting bench ----------------------------------------------------------------------------------------------
    tx, tz, ty = 1.985, -.232, F + .82
    room.add(potting_table().at(tx, F, tz))
    room.add(watering_can().at(1.70, ty, -.16, ry=163))
    green.append(potted(geranium(.19, 5, 3), .078, x=2.03, y=ty, z=-.33))
    room.add(packet_box().at(2.02, ty, -.085, ry=5))
    g, sy, _ = pot(.072, .066, "pan")
    room.add(g.at(2.335, ty, -.17), seedlings(6, .045, .055).at(2.335, ty + sy, -.17), cloche(.100, .21).at(2.335, ty, -.17))
    room.add(lantern().at(*LANTERN, ry=12))
    room.add(trowel().at(1.53, ty + .001, .000, ry=-9), trowel(False).at(2.24, ty + .001, .000, ry=6), twine().at(1.905, ty, .008, ry=70))
    sh = ty + .383
    for i, x in enumerate((1.47, 1.63, 1.80, 2.13, 2.30, 2.47)):
        rad = r.uniform(.036, .046)
        q = (lambda: seedlings(4, .02, .05), lambda: fern(13, .13, pairs=12, pinna=.030, crown=.012), lambda: seedlings(5, .024, .06), None, lambda: nest_fern(9, .12), lambda: seedlings(4, .02, .04))[i]
        z = tz - .195 + r.uniform(-.008, .008)
        green.append(potted(q(), rad, kind="long" if i % 2 else "flower", x=x, y=sh, z=z) if q else nested_pots(3, .040).at(x, sh, z))
    low = F + .224
    room.add(nested_pots(6, .070, True).at(1.62, low, -.12, ry=8), nested_pots(4, .078).at(2.36, low, -.30), nested_pots(3, .066).at(2.18, low, -.12), nested_pots(5, .052, True).at(1.72, low, -.33, ry=-5))
    room.add(pot(.125, .12, "pan", soil=0)[0].at(2.02, low, -.33))
    # on the floor beside and in front of the bench
    green.append(potted(nest_fern(19, .56), .16, kind="urn", x=2.42, y=F, z=.46))
    green.append(potted(fern(30, .34, pairs=20, pinna=.058, el=(1.4, .65)), .108, x=1.60, y=F, z=.34, saucer=True))
    room.add(nested_pots(4, .085).at(1.92, F, .36), pot(.070, soil=0)[0].tf(T(1.99, F + .0675, .60), RY(35), RX(97)))

    # right wall: auricula staging ---------------------------------------------------------------------------------------
    room.add(staging(1.24).tf(T(X - LEDGE - .03, F, 1.72), RY(-90)))
    plants = [lambda: geranium(.21, 5, 3), lambda: fern(24, .30, pairs=17, pinna=.054, crown=.018), lambda: geranium(.19, 5, 3), lambda: nest_fern(13, .28), lambda: geranium(.20, 5, 2),
              lambda: fern(22, .27, pairs=16, pinna=.050, crown=.016), lambda: geranium(.19, 5, 3), lambda: seedlings(7, .035, .09), lambda: fern(22, .26, pairs=16, pinna=.050, crown=.016), None,
              lambda: geranium(.18, 5, 2), None, lambda: nest_fern(12, .22), lambda: geranium(.17, 5, 2)]
    k = 0
    for tier, n in ((0, 5), (1, 5), (2, 4)):
        for i in range(n):
            z = 1.72 + (-.5 + (i + .5) / n) * 1.12 + r.uniform(-.015, .015)
            x = X - LEDGE - .03 - (.02 + .215 * (tier + .5)) + r.uniform(-.01, .01)
            y = F + .235 * (3 - tier)
            p, rad = plants[k], r.uniform(.064, .078)
            green.append(potted(p(), rad, kind="long" if k % 4 == 1 else "flower", x=x, y=y, z=z) if p else nested_pots(3, .066).at(x, y, z))
            k += 1

    # ledges, climbers, baskets -------------------------------------------------------------------------------------------
    ly, lz = F + COP + .001, ZG + .115
    trail = lambda x, side: [(x, .10, .03), (x + side * .04, .125, .085), (x + side * .06, .06, .135), (x + side * .075, -.10, .138), (x + side * .05, -.28, .125), (x + side * .09, -.44, .13)]
    for x, side in ((-1.075, -1), (1.10, 1)):
        g, sy, _ = pot(.060)
        green.append(g.at(x, ly, lz))
        for s, k in ((side, 1.0), (-side, .80), (side * 2.1, .62), (side * .3, 1.25), (-side * 2.0, .5), (side * 3.0, .9)):
            q = np.array(trail(0, s)) * [1, k, 1]
            q[:2, 1] = (.10, .125)
            green.append(vine(q + [x, ly, lz], [(0, 1, .2), (0, 1, .4), (0, .3, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1)], 52, (.030, .054), hang=.35, wander=.012))
        for d in (-.05, .0, .05):
            green.append(vine([(x, ly + .10, lz), (x + d * .6, ly + .16, lz + .01), (x + d * 1.6, ly + .20 - abs(d), lz + .02)], (0, .5, 1), 75, (.030, .050)))
    green.append(potted(fern(20, .20, pairs=15, pinna=.040, crown=.016, el=(1.45, .8), droop=(.8, 1.7)), .056, x=-.80, y=ly, z=lz))
    green.append(potted(geranium(.15, 4, 2, size=.056), .058, x=.80, y=ly, z=lz))
    lx = X - .115
    for x, z, p in ((-lx, .16, lambda: geranium(.15, 4, 2)), (-lx, .74, lambda: geranium(.17, 5, 2)), (-lx, 1.34, lambda: fern(16, .19, pairs=13, pinna=.040, crown=.014)), (-lx, 1.75, lambda: geranium(.14, 4, 1)),
                    (lx, .62, lambda: geranium(.16, 4, 2)), (lx, .92, lambda: seedlings(6, .03, .08))):
        green.append(potted(p(), .060, x=x, y=ly, z=z))
    # old ivy that came in through the corner: up the column, along the transom
    yt = F + TRANSOM - .02
    green.append(vine([(-2.70, F + .02, -.52), (-2.72, -.30, -.535), (-2.76, .02, -.60), (-2.775, .5, -.625), (-2.77, 1.0, -.62), (-2.74, yt - .05, -.64)], (.5, .1, 1), 62, (.034, .062), stem=.0042, wander=.02))
    green.append(vine([(-2.74, yt - .05, -.64), (-2.4, yt + .03, -.665), (-1.9, yt + .02, -.665), (-1.45, yt + .035, -.665), (-1.0, yt + .015, -.665), (-.62, yt + .03, -.665)], (0, .15, 1), 62, (.032, .058), stem=.003, wander=.016))
    for a, n in ((-2.35, .30), (-2.15, .44), (-1.78, .26), (-1.62, .36), (-1.22, .30), (-1.05, .18), (-.80, .22)):
        green.append(vine([(a, yt + .02, -.655), (a + .02, yt - n * .4, -.64), (a - .015, yt - n, -.645)], (0, 0, 1), 52, (.028, .050)))
    green.append(vine([(-2.76, .9, -.60), (-2.80, 1.15, -.3), (-2.815, yt, .1), (-2.815, yt + .02, .55)], (1, .1, .2), 40, (.030, .052), stem=.003))
    for x, z, L_ in ((1.72, RIBS[1], .44), (-1.80, RIBS[2], .40)):
        g, hk = basket()
        yb = YE + .02 - hk
        room.add(g.at(x, yb, z, ry=r.uniform(0, 90)))
        green.append(fern(44, L_, el=(1.35, .15), droop=(1.1, 1.85), pairs=22, pinna=.066, crown=.075).at(x, yb - .012, z))
        for k in range(6):
            q = 2 * np.pi * k / 6 + r.uniform(0, .5)
            o, n_ = np.array([math.cos(q), 0, math.sin(q)]), r.uniform(.30, .62)
            green.append(vine([o * .12 + [0, .01, 0], o * .175 + [0, .005, 0], o * .20 + [0, -.10, 0], o * .19 + [0, -n_ * .6, 0], o * .22 + [0, -n_, 0]], o + UP * .1, 48, (.028, .050), wander=.02).at(x, yb, z))

    # moss in the joints, fallen leaves -----------------------------------------------------------------------------------
    wx, wz = X - LEDGE, ZG + LEDGE
    for i in range(46):
        side = i % 3
        s = r.uniform(.018, .052)
        if side == 0:
            at = (r.uniform(-2.6, 2.6), F, wz + .012) if i % 2 else (r.uniform(-2.6, 2.6), ly - .004, wz + r.uniform(-.03, .012))
        else:
            sx = -1 if side == 1 else 1
            at = (sx * (wx - .012), F, r.uniform(-.5, 3.2)) if i % 2 else (sx * (wx + r.uniform(-.012, .03)), ly - .004, r.uniform(-.5, 3.0))
        green.append(cushion(s * (1.5 if side == 0 else .7), s * (.7 if side == 0 else 1.5), s * .55, fringe=12).at(*at))
    n = 34
    px = np.where(np.arange(n) % 2, r.uniform(1.25, 2.6, n), r.uniform(-2.6, -1.25, n))
    pz = r.uniform(-.4, 2.9, n)
    a = r.uniform(0, 6.28, n)
    for kind, s, sz in (("lemon", slice(0, 14), (.05, .08)), ("pinna", slice(14, 26), (.04, .065)), ("pelargonium", slice(26, 31), (.045, .06)), ("ivy", slice(31, n), (.035, .05))):
        m = len(px[s])
        green.append(leaves(kind, np.stack([px[s], np.full(m, F + .005), pz[s]], 1), np.stack([np.cos(a[s]), 0 * a[s] + .02, np.sin(a[s])], 1), UP + r.normal(0, .08, (m, 3)), r.uniform(*sz, m), 3, 2, 1, r.uniform(-.9, -.2, m), .12,
                            tint=tints(m, .5, .85, .1), pick=4 if kind == "pelargonium" else None))
    room.add(confine(merge(green)))
    return room


def lights(rig):
    if rig == "day":
        world_sky(np.array([.90, .97, 1.0]) * .95, np.array([1.0, .99, .95]) * .62, np.array([.22, .27, .14]) * .55)
        sun((-.55, .78, -.30), 5.0, (1.0, .89, .72), 2.2)
        area((0, 1.55, 3.7), (0, -.25, -.6), (3.4, 1.6), 1.5, (1.0, .96, .90))      # the pale house wall and the garden beyond throw light back
    elif rig == "evening":
        world_sky(np.array([.10, .17, .36]) * .22, np.array([.20, .24, .36]) * .26, np.array([.02, .03, .03]) * .3)
        for b in BULBS:
            point(b, 2.7, WARM, .018)
        x, y, z = LANTERN
        point((x, y + .112, z), 5.0, (1.0, .66, .34), .008)
        point(GLOBE, 190, WARM, .13)
        area((.1, 1.15, 3.6), (0, .30, -.6), (3.2, 1.6), 1.5, (1.0, .80, .58))
        area((0, 2.5, 1.5), (0, 0, 1.4), (3.0, 2.6), 1.15, (1.0, .78, .54))
    else:
        rig_glow()


TANK = [  # thumbnail only: file, position (y None = on the sand), turn, scale, mesh
    ("hardscape/spider-wood-a.glb", (.06, None, -.03), 160, .95, "lod0"), ("hardscape/dragon-stone-a.glb", (-.22, None, -.01), 35, .80, "lod0"),
    ("hardscape/dragon-stone-b.glb", (.26, None, .05), 160, .60, "lod0"),
] + [(f"plants/{n}.glb", (x, None, z), t, k, v) for n, x, z, t, k, v in (
    ("vallisneria", -.42, -.14, 0, .80, "v0"), ("vallisneria", -.34, -.15, 120, .75, "v1"), ("water-sprite", -.24, -.14, 40, .85, "v0"),
    ("bolbitis", .02, -.10, 0, .85, "v0"), ("bolbitis", .16, -.11, 90, .80, "v1"), ("rotala-rotundifolia", .27, -.15, 200, 1.0, "v2"), ("rotala-rotundifolia", .34, -.14, 60, 1.1, "v0"),
    ("vallisneria", .42, -.14, 30, .78, "v2"), ("java-fern", -.12, -.02, 20, .75, "v1"), ("crypt-wendtii-green", .36, .02, 0, .80, "v0"), ("crypt-wendtii-green", -.38, .04, 60, .72, "v1"),
    ("anubias-barteri", .12, .02, 160, .60, "v2"), ("anubias-nana-petite", -.10, .09, 30, 1.0, "v0"), ("java-fern-narrow", .22, -.02, 100, .7, "v1"), ("dwarf-sagittaria", -.28, .09, 10, .55, "v0"))
] + [("plants/monte-carlo.glb", (-.44 + .068 * i, None, .135 + .022 * math.sin(i * 2.3)), 77 * i, .90, f"v{i % 3}") for i in range(14)
] + [("fish/harlequin-rasbora.glb", (-.30 + .050 * i + .02 * math.sin(i * 3), .28 + .045 * math.sin(i * 2.1), .05 + .06 * math.cos(i * 1.7)), 12 * math.sin(i * 4), .044, None) for i in range(12)]

VIEWS = {  # position, target, vertical fov, resolution
    "main": ((0, .45, 1.6), (0, .28, 0), 45, (1280, 800)),
    "wide": ((0, .60, 3.0), (0, .35, -.3), 50, (1280, 800)),
    "left": ((1.7, .55, 1.9), (-1.5, .25, .2), 50, (1280, 800)),
    "right": ((-1.8, .55, 1.9), (1.5, .15, .1), 50, (1280, 800)),
    "sideL": ((2.0, .45, .6), (0, .28, 0), 45, (1280, 800)),
    "sideR": ((-2.0, .45, .6), (0, .28, 0), 45, (1280, 800)),
    "chair": ((-.55, .35, 2.1), (-1.86, -.25, .85), 42, (1000, 900)),
    "bench": ((1.35, .42, 1.15), (1.95, .12, -.25), 48, (1100, 900)),
    "palm": ((-.6, .45, 1.5), (-2.1, .35, -.2), 52, (900, 1100)),
    "ledge": ((-.4, .35, .75), (-.95, .02, -.6), 42, (1100, 900)),
    "wall": ((.35, .1, .8), (.75, -.30, -.55), 42, (1100, 900)),
    "stage": ((.9, .45, 1.5), (2.5, -.15, 1.65), 52, (1000, 1000)),
    "lemon": ((-.7, .35, 3.1), (-2.2, .05, 2.2), 48, (900, 1100)),
    "roof": ((.0, .0, 2.8), (0, 2.0, -.4), 75, (1280, 900)),
    "front": ((0, .6, -.2), (.3, .4, 4), 70, (1280, 800)),
}


def proof(room, rig, views, exposure, scale):
    """The room as the app gets it: shipped glb and lightmap, nothing but albedo x E / pi, without a single lamp."""
    R.Room.clear()
    d = ROOT / "public/assets/rooms/conservatory"
    bpy.ops.import_scene.gltf(filepath=str(d / "room.glb"))
    lm = bpy.data.images.load(str(d / f"{rig}.webp"))
    lm.colorspace_settings.name = "Non-Color"
    for m in [m for m in bpy.data.materials if m.name.startswith(("own:", "mat:"))]:
        name = m.name.split(".")[0]
        m.use_nodes = True
        nt = m.node_tree
        N, L = nt.nodes.new, nt.links.new
        image = next((n.image for n in nt.nodes if n.type == "TEX_IMAGE" and n.image and "albedo" in n.image.name), None)
        factor = (*room.mats[name].rgb, 1) if name.startswith("own:") else (1, 1, 1, 1)
        nt.nodes.clear()
        uv, uv1, tex, dec, mul, em, out = (N("ShaderNode" + k) for k in ("UVMap", "UVMap", "TexImage", "VectorMath", "VectorMath", "Emission", "OutputMaterial"))
        uv.uv_map, uv1.uv_map = "UVMap", "UVMap.001"
        tex.image = lm
        L(uv1.outputs[0], tex.inputs[0])
        gm = N("ShaderNodeGamma")
        gm.inputs[1].default_value = 2.2
        L(tex.outputs[0], gm.inputs[0])
        dec.operation, mul.operation = "SCALE", "MULTIPLY"
        L(gm.outputs[0], dec.inputs[0])
        dec.inputs["Scale"].default_value = 8 / math.pi
        L(dec.outputs[0], mul.inputs[0])
        alpha = None
        if name.startswith("mat:"):
            image = bpy.data.images.load(str(ROOT / f"public/assets/materials/{name[4:]}/albedo.webp"), check_existing=True)
        if image:
            t, mp = N("ShaderNodeTexImage"), N("ShaderNodeMapping")
            t.image = image
            mp.inputs["Scale"].default_value = (1 / R.Material(name).tile if name.startswith("mat:") else 1,) * 3      # own UVs are exported in tiles
            L(uv.outputs[0], mp.inputs[0]); L(mp.outputs[0], t.inputs[0])
            c, alpha = t.outputs[0], t.outputs[1]
        else:
            rgb = N("ShaderNodeRGB")
            rgb.outputs[0].default_value = factor
            c = rgb.outputs[0]
        if name.startswith("own:") and room.mats[name].vcol:
            vc, vm = N("ShaderNodeVertexColor"), N("ShaderNodeVectorMath")
            vm.operation = "MULTIPLY"
            L(c, vm.inputs[0]); L(vc.outputs[0], vm.inputs[1])
            c = vm.outputs[0]
        L(c, mul.inputs[1]); L(mul.outputs[0], em.inputs[0])
        sh = em.outputs[0]
        cut, film = (getattr(room.mats.get(name), k, None) for k in ("cutout", "film"))
        if name == "own:bell-glass" or (alpha and (cut or film)):
            mx = N("ShaderNodeMixShader")
            L(N("ShaderNodeBsdfTransparent").outputs[0], mx.inputs[1]); L(sh, mx.inputs[2])
            mx.inputs[0].default_value = .1
            if alpha:
                f = alpha
                if cut:
                    gt = N("ShaderNodeMath")
                    gt.operation = "GREATER_THAN"
                    gt.inputs[1].default_value = cut
                    L(alpha, gt.inputs[0])
                    f = gt.outputs[0]
                L(f, mx.inputs[0])
            sh = mx.outputs[0]
        L(sh, out.inputs[0])
    cycles(32)
    for v in views:
        pos, tgt, fov, res = VIEWS[v]
        render(room.renders / f"proof-{v}-{rig}.png", pos, tgt, fov, (int(res[0] * scale), int(res[1] * scale)), exposure)


EXPOSURE = {"day": 1.0, "evening": 1.6, "glow": 1.0}

INFO = {
    "id": "conservatory", "name": "The conservatory",
    "description": "A Victorian garden room of white painted iron and old glass, with ferns, palms and terracotta on worn slate, and hazy light from the garden.",
    "sunDirection": [-0.52, 0.8, -0.3], "keyColour": "#f1efe6", "standSuggestion": "reclaimed-pine",
}


def main():
    a = argv()
    stages = set(a.get("stage", "preview").split(","))
    if "all" in stages:
        stages |= {"bake", "export", "env", "thumb", "check"}
    check = lambda: check_glb(ROOT / "public/assets/rooms/conservatory/room.glb", ((-1.2, 1.2), (-.735, 1.1), (-.45, 2.6)))
    if stages == {"check"}:
        return check()
    room = build().finish(pack=bool(stages & {"bake", "post", "export"}), start=float(a["start"]) if "start" in a else None)
    if stages == {"count"}:
        return
    rigs = a.get("rig", "day,evening,glow").split(",")
    if "preview" in stages:
        for rig in a.get("preview-rig", ",".join(rigs)).split(","):
            room.scene(rig)
            lights(rig)
            cycles(int(a.get("samples", 160)))
            for v in a.get("views", "main").split(","):
                pos, tgt, fov, res = VIEWS[v]
                k = float(a.get("scale", 1))
                render(room.renders / f"{v}-{rig}.png", pos, tgt, fov, (int(res[0] * k), int(res[1] * k)), float(a.get("exposure", EXPOSURE[rig])) + math.log2(GAIN[rig]))
    if stages & {"bake", "post"}:
        probes = lambda rig: (probe(room, rig, STONE, (-9, -.7, -.62), (9, -.1, -.50)), probe(room, rig, "own:slate", (-2, -1, 0), (2, 0, 3)), probe(room, rig, IRON, (-9, 0, -.8), (9, 1.5, -.6)), probe(room, rig, LEAF, (-9, -1, -1), (9, 2, 3)))
        for rig in rigs:
            if "bake" in stages:
                bake(room, rig, lambda: lights(rig), int(a.get("samples", 512)))
            room.glow_map(rig)
            probes(rig)
        post(room, "lightmaps", json.dumps({r: GAIN[r] for r in rigs}))
    if "export" in stages:
        export_glb(room)
        (room.out / "room.json").write_text(json.dumps(INFO, indent=2) + "\n")
    if "env" in stages:
        for rig in [r for r in rigs if r != "glow"]:
            room.scene(rig)
            lights(rig)
            cycles(int(a.get("samples", 512)))
            panorama(room.cache / f"env-{rig}.npy")
        post(room, "panoramas", json.dumps({r: GAIN[r] for r in rigs if r != "glow"}))
    if "thumb" in stages:
        room.scene("day")
        lights("day")
        placeholder_tank(OWN, PINE, PINE, GAIN["day"], lamp=10, layout=TANK)
        cycles(int(a.get("samples", 512)))
        k = float(a.get("scale", 1))
        render(room.renders / "thumb.png", (.55, .58, 2.85), (.02, .20, -.1), 44, (int(1280 * k), int(800 * k)), math.log2(GAIN["day"]) + float(a.get("exposure", EXPOSURE["day"])))
        im = bpy.data.images.load(str(room.renders / "thumb.png"))
        im.scale(640, 400)
        im.file_format = "WEBP"
        im.save(filepath=str(room.out / "thumb.webp"), quality=90)
    if "proof" in stages:
        for rig in rigs:
            proof(room, rig, a.get("proof-views", "wide,left,right").split(","), float(a.get("exposure", EXPOSURE[rig])), float(a.get("scale", 1)))
    if "check" in stages:
        check()


if __name__ == "__main__":
    main()
