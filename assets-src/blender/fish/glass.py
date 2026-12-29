"""Glass-clear bodies (glass catfish). Called by prep.py when the annotation has a "glass" block.

A lateral plate of a transparent fish shows its inside. Projected on the skin it would look like painted paper, so the picture is split:
the skin keeps the head, the dark edges and a faint sheen (alpha about .1); spine, ribs and vessels go on a sheet in the mid plane;
the spine becomes a tube and the silvery organ sac a closed, opaque body. Everything stays in the mesh `body`, inner parts first, so that
a renderer that draws triangles in index order composites them correctly.

Texture layout: rows 0 .. SKIN of the body maps hold the unwrapped skin, the rest a lateral picture of the inside.

"glass": {
  "head": [[x, alpha], ...]     skin opacity floor along x (plate px)
  "sheen": .10                  alpha of the clear skin,  "tint": "#rrggbb" its colour
  "edge": 22                    px over which the dark dots along back and belly stay on the skin
  "spine": [[x, y], ...], "spineRadius": [7, 3]
  "sac": {"c": [x, y], "r": [rx, ry], "depth": px}   silvery organ sac; "taper" 0..1 narrows its rear end, "tilt" dy/dx slants it,
         "clear" 0..1 how far its lower part clears up
  "from": x                     the inner sheet starts here
}
"""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

SKIN, GAP, SIZE = 720, 16, 1024  # rows of the skin, gutter, texture height


def apply(F, b):
    from prep import along, blur, lin, sample, smooth, srgb, to3
    g = F.cfg["glass"]
    C, B, amin = F.layer
    h, w = amin.shape
    hexc = lambda s: lin(np.array([int(s[i:i + 2], 16) / 255 for i in (1, 3, 5)]))
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    q = np.sqrt(np.clip((xx[0].clip(F.x0, F.xe) - F.x0) / (F.xe - F.x0), 0, 1))
    top, bot = np.interp(q, F.Q, F.yt)[None], np.interp(q, F.Q, F.yb)[None]

    # Straight colour and alpha of everything the plate shows, over its grey background.
    a = np.clip(amin ** g.get("gamma", .62) * g.get("gain", 1.15), 0, 1)
    col = np.clip((C - B) / np.maximum(a, .06)[..., None] + B, 0, 1)
    wt = (a * F.fg)[..., None] + 1e-4
    col = np.where((a > .08)[..., None], col, blur(col * wt, 4) / blur(wt, 4))

    # ---- skin
    hx = np.array(g["head"], float)
    head = np.interp(xx, hx[:, 0], hx[:, 1])
    ex, ey, er = F.cfg["eye"]
    eye = 1 - smooth(1.0, 1.12, np.hypot(xx - ex, yy - ey) / er)
    d = np.minimum(yy - top, bot - yy)
    edge = 1 - smooth(.35, 1, d / g.get("edge", 22))
    onhead = smooth(0, .35, head)
    sheen = g.get("sheen", .10)
    sa = np.maximum(sheen, np.maximum(head, onhead * a * .95))
    sa = np.maximum(sa, edge * np.clip(a * .8, 0, .75))
    sa = np.maximum(sa, eye)
    tint = hexc(g.get("tint", "#d4dedb"))
    k = np.clip(np.maximum(onhead, edge) + eye, 0, 1)[..., None]
    plate = lin(np.clip(F.skin, 0, 1))
    sc = tint * (1 - k) + (col * (1 - eye[..., None]) + plate * eye[..., None]) * k
    sc = np.where((head > .5)[..., None] & (eye < .5)[..., None], sc * .55 + plate * .45, sc)

    # ---- inside: a lateral picture of the plate, without what already sits on the skin
    ia = np.clip(a * 1.05, 0, 1) * (1 - .9 * np.clip(np.maximum(onhead, edge), 0, 1)) * F.body
    sac = g["sac"]
    (cx, cy), (rx, ry) = sac["c"], sac["r"]
    tilt, narrow = sac.get("tilt", 0), lambda u: 1 - sac.get("taper", 0) * smooth(-.25, 1.05, u)
    axis = lambda x: cy + tilt * (x - cx)
    rho = np.hypot((xx - cx) / rx, (yy - axis(xx)) / (ry * narrow((xx - cx) / rx)))
    insac = 1 - smooth(.93, 1.0, rho)
    # The same layers flattened, for the 2D cutout: straight colour and alpha.
    solid = np.maximum(insac * .9, eye)
    ca = np.clip(np.maximum(1 - (1 - np.clip(sa * 1.15, 0, 1)) * (1 - np.clip(a * 1.1, 0, .92)), solid), 0, 1)
    F.glass2d = (np.where((np.maximum(solid, np.clip(onhead, 0, 1)) > .5)[..., None], plate, col * .80), ca)  # a little darker: clear rays stay visible on light pages
    x0, x1 = g["from"] - 8, F.xe + 14
    y0, y1 = top.min() - 4, bot.max() + 4
    IH = SIZE - SKIN - GAP
    U = lambda x: (np.asarray(x) - x0) / (x1 - x0)
    s = min((IH - 4) / (y1 - y0), SIZE / (x1 - x0))
    V = lambda y: (SKIN + GAP + 2 + (np.asarray(y) - y0) * s) / SIZE

    M = F.baked
    H0 = M["albedo"].shape[0]
    tx = np.zeros((SIZE, SIZE, 4)); nm = np.zeros((SIZE, SIZE, 3)); orm = np.zeros((SIZE, SIZE, 3))
    fit = lambda A: np.stack([ndi.zoom(blur(A[..., i], ((H0 / SKIN - 1) * .5 + .01, 0)), (SKIN / H0, 1), order=1, grid_mode=True, mode="nearest") for i in range(A.shape[2])], -1)
    # Relief baked for an opaque skin is kept, the vertical slope grows with the squeeze.
    rgb = np.stack([sample(sc[..., i], M["x"], M["y"]) for i in range(3)], -1)
    al = sample(sa, M["x"], M["y"])
    tx[:SKIN] = np.concatenate([srgb(fit(rgb)), fit(al[..., None])], -1)
    nm[:SKIN], orm[:SKIN] = fit(M["normal"]), fit(M["orm"])
    tx[SKIN:SKIN + GAP // 2], nm[SKIN:SKIN + GAP // 2], orm[SKIN:SKIN + GAP // 2] = tx[:1], nm[:1], orm[:1]  # belly seam
    R = np.arange(SKIN + GAP // 2, SIZE)
    px = x0 + (np.arange(SIZE) + .5) / SIZE * (x1 - x0)
    py = y0 + (R + .5 - SKIN - GAP - 2) / s
    X, Y = np.meshgrid(px, py)
    # The organ sac sits in the same picture: opaque, silvery, its lower part is seen against the clear belly in the plate.
    rs = sample(insac, X, Y)[..., None]
    pc = np.stack([sample(blur(col[..., i], .5), X, Y) for i in range(3)], -1)
    raw = np.stack([sample(C[..., i], X, Y) for i in range(3)], -1)
    silver = hexc(sac.get("color", "#c9cec9"))
    vs = (Y - axis(X)) / (ry * narrow((X - cx) / rx))
    if sac.get("clear"):  # the lower part is thin tissue: only its rim and some silver remain
        rim = np.exp(-((np.hypot((X - cx) / rx, vs) - .95) / .07) ** 2)
        keep = 1 - sac["clear"] * smooth(-.05, .75, vs + .22 * (blur(np.random.default_rng(2).normal(0, 1, X.shape), 9) * 22)) * (1 - .55 * rim)
        rs = rs * keep[..., None]
    shade = np.interp(vs, [-1, -.5, 0, .5, 1], [1.0, 1.05, .82, .62, .5])[..., None]
    rel = np.clip(raw / np.maximum(blur(raw, 9), 1e-3), .6, 1.6)
    grain = np.clip(raw / .55, 0, 1.4) * .5 + rel * .5
    silver = np.clip(silver * shade * grain, 0, 1)
    tx[R] = np.concatenate([srgb(pc * (1 - rs) + silver * rs), np.maximum(sample(ia, X, Y)[..., None] * (1 - rs), rs)], -1)
    nm[R] = [.5, .5, 1]
    orm[R] = np.concatenate([np.ones_like(rs), .45 - .17 * rs, .55 * rs], -1)
    save = lambda n, A, qy: Image.fromarray((np.clip(A, 0, 1) * 255 + .5).astype(np.uint8)).save(F.out / n, quality=qy, method=4, exact=True)
    save("body_albedo.webp", tx, 92); save("body_normal.webp", nm, 90); save("body_orm.webp", orm, 88)

    # ---- inner meshes (plate px, lateral offset)
    P, T, UV = [], [], []

    def add(p, t, uv=None):
        n = sum(len(v) for v in P)
        P.append(np.asarray(p, float)); T.append(np.asarray(t) + n)
        UV.append(np.stack([U(P[-1][:, 0]), V(P[-1][:, 1])], -1) if uv is None else uv)

    def grid(p, nx, ny):
        t = []
        for i in range(nx - 1):
            for j in range(ny - 1):
                k = i * ny + j
                t += [[k, k + ny, k + ny + 1], [k, k + ny + 1, k + 1]]
        return p, t

    n, m = 27, 5
    gx = np.linspace(g["from"], F.xe + 6, n)
    qx = np.sqrt(np.clip((np.minimum(gx, F.xe) - F.x0) / (F.xe - F.x0), 0, 1))
    ya, yb = np.interp(qx, F.Q, F.yt) + 2, np.interp(qx, F.Q, F.yb) - 2
    f = np.linspace(0, 1, m)
    p = np.stack([np.repeat(gx, m), (ya[:, None] + (yb - ya)[:, None] * f).ravel(), np.zeros(n * m)], -1)
    add(*grid(p, n, m))
    sp = np.array(g["spine"], float)
    r0, r1 = g.get("spineRadius", [7, 3])
    n, m = 20, 5
    sx = np.linspace(sp[0, 0], sp[-1, 0], n)
    sy, sr = np.interp(sx, sp[:, 0], sp[:, 1]), np.linspace(r0, r1, n)
    an = np.arange(m) / m * 2 * np.pi
    p = np.stack([np.repeat(sx, m), (sy[:, None] + sr[:, None] * np.cos(an)).ravel(), (sr[:, None] * np.sin(an)).ravel()], -1)
    t = []
    for i in range(n - 1):
        for j in range(m):
            k, l = i * m + j, i * m + (j + 1) % m
            t += [[k, k + m, l + m], [k, l + m, l]]
    add(p, t)
    rings, seg = 5, 24
    rr = np.sin(np.pi / 2 * np.arange(1, rings + 1) / rings) * .985
    for sg in (1, -1):
        p = [[cx, axis(cx), sg * sac["depth"]]]
        for r in rr:
            for k in range(seg):
                an_ = 2 * np.pi * k / seg
                u_ = r * np.cos(an_)
                p.append([cx + rx * u_, axis(cx + rx * u_) + ry * narrow(u_) * r * np.sin(an_), sg * sac["depth"] * narrow(u_) * np.sqrt(max(1 - r * r, 0))])
        i_ = lambda a_, k: 1 + a_ * seg + k % seg
        t = [[0, i_(0, k), i_(0, k + 1)] for k in range(seg)]
        for a_ in range(rings - 1):
            for k in range(seg):
                t += [[i_(a_, k), i_(a_ + 1, k), i_(a_ + 1, k + 1)], [i_(a_, k), i_(a_ + 1, k + 1), i_(a_, k + 1)]]
        add(p, np.array(t) if sg < 0 else np.array(t)[:, ::-1])
    P, T, UV = np.concatenate(P), np.concatenate(T), np.concatenate(UV)
    XI = to3(F, P[:, 0], P[:, 1], P[:, 2])
    # Closed parts point outward: flip triangles whose normal looks at the axis of their part.
    ci = np.stack([along(F, P[:, 0]), np.zeros(len(P)), np.zeros(len(P)), np.ones(len(P))], -1)
    uv = b["uv"].copy()
    uv[..., 1] = uv[..., 1] * SKIN / SIZE
    F.inner = len(T)
    return dict(v=np.concatenate([XI, b["v"]]), f=np.concatenate([T, b["f"] + len(XI)]), uv=np.concatenate([UV[T], uv]), c=np.concatenate([ci, b["c"]]))
