"""Transfer the sculpt to the low-poly in texture space, shade it, write the GLB and index entry (system Python).

python bake.py <id> [<id> ...]
Every texel finds the nearest sculpt surface (KD-tree), takes its normal and attributes, evaluates materials.py,
and stores base colour, tangent-space normal and ORM. Tangents are written to the GLB, so three.js and the bake agree.
"""
import importlib, io, json, struct, sys, time
import numpy as np
from numba import njit, prange
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
import colliders, materials
from catalog import CATALOG, TEX
from core import CACHE, ROOT, J, normals
from pack import pack
from shade import Graph, srgb

OUT = ROOT / "public" / "assets" / "hardscape"; OUT.mkdir(parents=True, exist_ok=True)
F = np.float32


@njit(**J)
def raster(uv, T):
    """Face index and barycentrics for every texel centre (rows run from v = 1 down)."""
    fid = np.full((T, T), -1, np.int32); bc = np.zeros((T, T, 2), np.float32)
    for f in range(len(uv)):
        x0, y0, x1, y1, x2, y2 = uv[f, 0, 0] * T, (1 - uv[f, 0, 1]) * T, uv[f, 1, 0] * T, (1 - uv[f, 1, 1]) * T, uv[f, 2, 0] * T, (1 - uv[f, 2, 1]) * T
        den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(den) < 1e-12: continue
        # Grow every triangle by about half a texel so borders are covered.
        e = min(.5, .75 * max(abs(x0 - x1) + abs(y0 - y1), abs(x1 - x2) + abs(y1 - y2), abs(x2 - x0) + abs(y2 - y0)) / abs(den))
        for j in range(max(0, int(min(y0, y1, y2)) - 1), min(T, int(max(y0, y1, y2)) + 2)):
            for i in range(max(0, int(min(x0, x1, x2)) - 1), min(T, int(max(x0, x1, x2)) + 2)):
                px, py = i + .5, j + .5
                a = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / den; b = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / den; m = min(a, b, 1 - a - b)
                if m >= -1e-6 or (m > -e and fid[j, i] < 0): fid[j, i] = f; bc[j, i, 0] = a; bc[j, i, 1] = b
    return fid, bc


@njit(parallel=True, **J)
def ao_rays(p, n, occ, lo, h, dirs, reach):
    """Share of the sky each point sees through a voxel shell; cosine weighted, fading with distance."""
    out = np.empty(len(p), np.float32); X, Y, Z = occ.shape; m = int(reach / h)
    for i in prange(len(p)):
        s = w = 0.0; ox = p[i, 0] + n[i, 0] * h * 1.3 - lo[0]; oy = p[i, 1] + n[i, 1] * h * 1.3 - lo[1]; oz = p[i, 2] + n[i, 2] * h * 1.3 - lo[2]
        for d in range(len(dirs)):
            dx, dy, dz = dirs[d]; c = dx * n[i, 0] + dy * n[i, 1] + dz * n[i, 2]
            if c < .06: continue
            w += c; hit = 0.0
            for k in range(2, m):
                t = k * h; a = int((ox + dx * t) / h); b = int((oy + dy * t) / h); g = int((oz + dz * t) / h)
                if a < 0 or b < 0 or g < 0 or a >= X or b >= Y or g >= Z: break
                if occ[a, b, g]: hit = 1 - (k / m) ** 1.5; break
            s += c * (1 - hit)
        out[i] = s / max(w, 1e-6)
    return out


def ambient(v, n, reach, count=260000):
    size = np.ptp(v, axis=0).max(); h = max(min(.0011, reach / 14), size / 190); lo = v.min(0) - 2 * h; dim = ((v.max(0) - lo) / h).astype(int) + 3
    occ = np.zeros(dim, bool); q = ((v - lo) / h).astype(int); occ[q[:, 0], q[:, 1], q[:, 2]] = True
    k = np.arange(96) + .5; ph = np.arccos(1 - 2 * k / 96); th = np.pi * (1 + 5 ** .5) * k; dirs = np.c_[np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)]
    pick = np.random.default_rng(1).choice(len(v), min(count, len(v)), False)
    return pick, ao_rays(v[pick].astype(float), n[pick].astype(float), occ, lo.astype(float), h, dirs, reach)


def unit(a): return a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-20)


def vertices(z, k):
    """Split low-poly corners into glTF vertices with smooth normals and tangents."""
    fs = np.flatnonzero(z["lod"] == k); f = z["f"][fs]; v = z["v"]; used = np.unique(f); remap = np.zeros(len(v), int); remap[used] = np.arange(len(used)); v, f = v[used].astype(float), remap[f]
    # Weld by position so that seams stay smooth; weight normals by corner angle.
    w = np.unique(np.round(v * 2e5).astype(int), axis=0, return_inverse=True)[1].ravel(); g = w[f]
    if "hard" in z: g = np.unique(g + (w.max() + 1) * z["hard"][fs][:, None].astype(np.int64), return_inverse=True)[1].reshape(-1, 3)      # the two faces of a thin shell keep their own normals
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]; fn = unit(np.cross(b - a, c - a)); N = np.zeros((g.max() + 1, 3))
    for i, (p, q, r) in enumerate(((a, b, c), (b, c, a), (c, a, b))):
        np.add.at(N, g[:, i], fn * np.arccos(np.clip((unit(q - p) * unit(r - p)).sum(1), -1, 1))[:, None])
    N = unit(N); uv = z["uv"][fs].astype(float); key = np.c_[g.ravel(), np.round(uv.reshape(-1, 2) * 1e6).astype(int)]
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1, 3); P, NN, UV = v[f.ravel()[first]], N[g.ravel()[first]], uv.reshape(-1, 2)[first]
    d1, d2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; sg = np.where(det < 0, -1., 1.); ar = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    t = unit(((b - a) * d2[:, 1:2] - (c - a) * d1[:, 1:2]) * sg[:, None]); T = np.zeros((len(P), 3)); W = np.zeros(len(P))
    for i in range(3): np.add.at(T, inv[:, i], t * ar[:, None]); np.add.at(W, inv[:, i], sg * ar)
    T -= NN * (T * NN).sum(1)[:, None]; bad = np.linalg.norm(T, axis=1) < 1e-14; T = np.where(bad[:, None], np.cross(NN, [.31, .77, .55]), T)
    return dict(p=P.astype(F), n=NN.astype(F), t=np.c_[unit(T), np.where(W < 0, -1, 1)].astype(F), uv=UV.astype(F), f=inv.astype(np.int32), c=z["chart"][fs], area=ar.sum() / 2)


def diff(A, ch, ax):
    """Finite difference along an image axis that never crosses a chart border."""
    f, b = np.roll(A, -1, ax), np.roll(A, 1, ax); of, ob = np.roll(ch, -1, ax) == ch, np.roll(ch, 1, ax) == ch
    if A.ndim == 3: of, ob = of[..., None], ob[..., None]
    return (np.where(of, f, A) - np.where(ob, b, A)) / np.maximum(of.astype(F) + ob, 1)


def bleed(img, mask, px=20):
    """Grow island borders outwards; the far background becomes flat so it costs nothing."""
    d, (i, j) = ndi.distance_transform_edt(~mask, return_indices=True); return np.where((d <= px)[..., None], img[i, j], img[mask].mean(0))


@njit(parallel=True, **J)
def trace(p, n, d, lo, h, up, down):
    """March from just above the low-poly along its inward normal to the sculpt; points that miss stay put."""
    o = p.copy(); X, Y, Z = d.shape
    for i in prange(len(p)):
        t = -up
        for _ in range(60):
            q = ((p[i, 0] - n[i, 0] * t) - lo[0]) / h, ((p[i, 1] - n[i, 1] * t) - lo[1]) / h, ((p[i, 2] - n[i, 2] * t) - lo[2]) / h; a, b, c = int(q[0]), int(q[1]), int(q[2])
            if a < 0 or b < 0 or c < 0 or a >= X - 1 or b >= Y - 1 or c >= Z - 1: t += h; continue
            u, v, w = q[0] - a, q[1] - b, q[2] - c; s = 0.0
            for e in range(8): s += d[a + (e & 1), b + (e >> 1 & 1), c + (e >> 2)] * (u if e & 1 else 1 - u) * (v if e >> 1 & 1 else 1 - v) * (w if e >> 2 else 1 - w)
            if s < .06 * h:
                for k in range(3): o[i, k] = p[i, k] - n[i, k] * t
                break
            t += max(.25 * h, .7 * s)
            if t > down: break
    return o


def transfer(id, spec, hi, V, hn, P, N):
    field = CACHE / f"{id}_field.npz"
    tree = cKDTree(V, balanced_tree=False, compact_nodes=False)
    if field.exists():                                                         # pits closed in the low-poly are found along the normal
        z = np.load(field); h = float(z["h"]); P = trace(P.astype(F), N.astype(F), z["d"].astype(F), z["lo"].astype(float), h, 2 * h, spec.get("depth", .010)); del z
    # Nearest sculpt vertices that face the same way, blended by distance.
    d, ix = tree.query(P, k=6, workers=6); d = d.astype(F); ok = (hn[ix] * N[:, None]).sum(2) > -.15; ok[:, 0] |= ~ok.any(1)
    sp = np.median(d[:, 0]) + 1e-6; k = ok / (d ** 2 + (.6 * sp) ** 2); k = (k / k.sum(1, keepdims=True)).astype(F); take = lambda a: np.einsum("nk,nk...->n...", k, a[ix]).astype(F)
    HP, HN = take(V), unit(take(hn))
    if "steep" in spec: HN = unit(HN + N * (2.4 * np.clip(spec["steep"] - (HN * N).sum(1), 0, .5))[:, None])          # on thin walls the lookup flips between both sides: ease normals that lie flat
    at = {a[2:]: take(hi[a]) for a in hi.files if a.startswith("a_")}
    if "grain" in spec: at.update(importlib.import_module(spec["grain"]).texel_attrs(id, HP, HN))       # exact limb coordinates per texel
    near = np.where(ok, d, 9).argmin(1); near = ix[np.arange(len(ix)), near]; at.update({n: hi["a_" + n][near] for n in ("rnd", "idx") if n in at}); gap = np.percentile(d[:, 0], 99) * 1000; return HP, HN, at, gap


def bake(id):
    t0 = time.time(); spec = CATALOG[id]; T = spec.get("tex", TEX); z = dict(np.load(CACHE / f"{id}_low.npz")); z["uv"] = pack(z["uv"], z["chart"], T); hi = np.load(CACHE / f"{id}.npz"); V, Fc = hi["v"], hi["f"]
    lods = [vertices(z, 0), vertices(z, 1)]; off = [0, len(lods[0]["p"])]; f = np.concatenate([l["f"] + o for l, o in zip(lods, off)]); al = {k: np.concatenate([l[k] for l in lods]) for k in ("p", "n", "t", "uv")}
    ch = np.concatenate([l["c"] for l in lods]); fid, bc = raster(al["uv"][f].astype(float), T); mask = fid >= 0; q = fid[mask]; w = np.c_[bc[mask], 1 - bc[mask].sum(1)].astype(F)
    lerp = lambda a: (a[f[q]] * w[..., None]).sum(1); P, N, TT = lerp(al["p"]), unit(lerp(al["n"])), unit(lerp(al["t"][:, :3])); sgn = al["t"][f[q, 0], 3]
    e = al["uv"][lods[0]["f"]]; e1, e2 = e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]; den = np.sqrt(np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum() / 2 / lods[0]["area"]) * T
    direct = [k for k in z if k.startswith("ca_")]; hn = normals(V, Fc)
    if direct: HP, HN, gap = P, N, 0.0; at = {k[3:]: (z[k][q] * w.reshape(w.shape + (1,) * (z[k].ndim - 2))).sum(1).astype(F) for k in direct}                # the low-poly already is the shape: attributes come per corner
    else: HP, HN, at, gap = transfer(id, spec, hi, V, hn, P, N)
    pick, ao = ambient(V, hn, spec.get("ao", .05)); dd, jj = cKDTree(V[pick]).query(HP, k=6, workers=6); kk = 1 / (dd ** 2 + 1e-7) * ((hn[pick][jj] * HN[:, None]).sum(2) > .2) + 1e-3; AO = (ao[jj] * kk).sum(1) / kk.sum(1); del dd, jj, kk
    print(f"  transfer {time.time()-t0:.0f}s, {den/1000:.2f} px/mm, {mask.mean()*100:.0f}% used, gap p99 {gap:.2f} mm")
    g = Graph(HP, HN, at, den); col, rough, height = materials.FAMILY[spec["material"]](g, spec); col, rough, height = col.a, g.full(rough), g.full(height)

    def grid(a): o = np.zeros((T, T) + a.shape[1:], F); o[mask] = a; return o
    # Micro relief: gradient of the bump height along the surface, chart by chart.
    C = np.full((T, T), -1, np.int64); C[mask] = ch[q]; Hg, Pg = grid(height), grid(HP); hu, hv, a, b = [diff(X, C, ax)[mask] for X, ax in ((Hg, 1), (Hg, 0), (Pg, 1), (Pg, 0))]
    r1, r2 = np.cross(b, HN), np.cross(HN, a); det = (a * r1).sum(1); bump = np.sign(det)[:, None] * (hu[:, None] * r1 + hv[:, None] * r2)
    n = unit(np.maximum(np.abs(det), (.35 / den) ** 2)[:, None] * HN - bump); B = np.cross(N, TT) * sgn[:, None]
    nt = unit(np.stack([(n * TT).sum(1), (n * B).sum(1), np.maximum((n * N).sum(1), .06)], 1))
    im = {"base": srgb(col), "normal": nt * .5 + .5, "orm": np.stack([np.clip(AO, 0, 1), np.clip(rough, .05, 1), np.zeros_like(AO)], 1)}; blobs = {}; (CACHE / "bake").mkdir(exist_ok=True)
    for name, quality in (("base", 90), ("normal", 90), ("orm", 88)):
        I = Image.fromarray((np.clip(bleed(grid(im[name].astype(F)), mask), 0, 1) * 255 + .5).astype(np.uint8)); I.save(CACHE / "bake" / f"{id}_{name}.png", compress_level=1)
        o = io.BytesIO(); I.save(o, "WEBP", quality=quality, method=5); blobs[name] = o.getvalue()
    if "inst" in z: lods = [place(l, z["inst"], float(z["pitch"])) for l in lods]
    mid = middle(lods[0]["p"], spec.get("anchor")); lods = [{**l, "p": (l["p"] - mid).astype(F)} for l in lods]
    write_glb(OUT / f"{id}.glb", id, lods, blobs); index(id, spec, lods[0]["p"].min(0), lods[0]["p"].max(0), colliders.fit(*colliders.lod0(OUT / f"{id}.glb")))
    print(f"  {id}: lod0 {len(lods[0]['f'])}, lod1 {len(lods[1]['f'])} tris, {(OUT / f'{id}.glb').stat().st_size/1e6:.1f} MB, mean AO {AO.mean():.2f}, albedo {col.mean(0).round(3)}, {time.time()-t0:.0f}s", flush=True)


def place(l, inst, pitch):
    """Copies of baked prototypes (standing `pitch` apart along x) that share one set of texels."""
    who = np.round(l["p"][:, 0] / pitch).astype(int); out = {k: [] for k in ("p", "n", "t", "uv", "f")}; o = 0
    for i in inst:
        M, t = i[1:10].reshape(3, 3), i[10:]; vs = np.flatnonzero(who == int(i[0])); new = np.full(len(who), -1); new[vs] = np.arange(len(vs)) + o; o += len(vs); f = new[l["f"]]
        out["p"].append(l["p"][vs] @ M.T + t); out["n"].append(unit(l["n"][vs] @ M.T)); out["t"].append(np.c_[unit(l["t"][vs, :3] @ M.T), l["t"][vs, 3]]); out["uv"].append(l["uv"][vs]); out["f"].append(f[f[:, 0] >= 0])
    return {k: np.concatenate(v).astype(np.int32 if k == "f" else F) for k, v in out.items()}


def middle(p, anchor=None):
    """Where the origin belongs: under the middle of the piece, or under its foot for things that stand like a tree."""
    q = p[p[:, 2] < p[:, 2].min() + .02] if anchor == "foot" else p; return np.r_[(q[:, :2].min(0) + q[:, :2].max(0)) / 2, 0]


def yup(a): return np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1).astype(F)


def write_glb(path, id, lods, blobs):
    buf, views, acc = bytearray(), [], []
    def view(b, target=None):
        while len(buf) % 4: buf.append(0)
        views.append({"buffer": 0, "byteOffset": len(buf), "byteLength": len(b), **({"target": target} if target else {})}); buf.extend(b); return len(views) - 1
    def accessor(a, ct, ty, target, mm=False):
        acc.append({"bufferView": view(a.tobytes(), target), "componentType": ct, "count": len(a), "type": ty, **({"min": a.min(0).tolist(), "max": a.max(0).tolist()} if mm else {})}); return len(acc) - 1
    meshes = []
    for i, l in enumerate(lods):
        uv = np.stack([l["uv"][:, 0], 1 - l["uv"][:, 1]], 1).astype(F); f = l["f"].astype(np.uint16 if len(l["p"]) < 65535 else np.uint32).ravel()
        at = {"POSITION": accessor(yup(l["p"]), 5126, "VEC3", 34962, True), "NORMAL": accessor(unit(yup(l["n"])).astype(F), 5126, "VEC3", 34962),
              "TANGENT": accessor(np.c_[unit(yup(l["t"])), l["t"][:, 3]].astype(F), 5126, "VEC4", 34962), "TEXCOORD_0": accessor(uv, 5126, "VEC2", 34962)}
        meshes.append({"name": f"lod{i}", "primitives": [{"attributes": at, "indices": accessor(f, 5123 if f.dtype == np.uint16 else 5125, "SCALAR", 34963), "material": 0}]})
    names = ("base", "normal", "orm"); images = [{"name": f"{id}_{n}", "mimeType": "image/webp", "bufferView": view(blobs[n])} for n in names]
    while len(buf) % 4: buf.append(0)
    tx = lambda i: {"index": i}
    doc = {"asset": {"version": "2.0", "generator": "aquarium hardscape baker"}, "extensionsUsed": ["EXT_texture_webp"], "extensionsRequired": ["EXT_texture_webp"],
           "scene": 0, "scenes": [{"nodes": [0, 1]}], "nodes": [{"name": m["name"], "mesh": i} for i, m in enumerate(meshes)], "meshes": meshes, "accessors": acc, "bufferViews": views,
           "buffers": [{"byteLength": len(buf)}], "images": images, "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
           "textures": [{"sampler": 0, "extensions": {"EXT_texture_webp": {"source": i}}} for i in range(3)],
           "materials": [{"name": id, "pbrMetallicRoughness": {"baseColorTexture": tx(0), "metallicRoughnessTexture": tx(2)}, "normalTexture": tx(1), "occlusionTexture": tx(2)}]}
    j = json.dumps(doc, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(buf)) + struct.pack("<I4s", len(j), b"JSON") + j + struct.pack("<I4s", len(buf), b"BIN\0") + bytes(buf))


def index(id, spec, lo, hi, col):
    p = OUT / "index.json"; r = lambda a: [round(float(x), 4) for x in a]
    e = {"id": id, "name": spec["name"], "category": spec["category"], "size": r([hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]]), "materialNote": spec["materialNote"],
         "affectsWater": spec["affectsWater"], "colliders": [r(c) for c in col]}
    old = json.loads(p.read_text("utf8")) if p.exists() else []; e = {**next((o for o in old if o["id"] == id), {}), **e}; old = [o for o in old if o["id"] != id] + [e];          # other tools add fields of their own
    order = list(CATALOG); old.sort(key=lambda o: order.index(o["id"]) if o["id"] in order else 999)
    p.write_text("[\n" + ",\n".join("  " + json.dumps(o, ensure_ascii=False) for o in old) + "\n]\n", "utf8")


if __name__ == "__main__":
    for i in sys.argv[1:]: print(i, flush=True); bake(i)
