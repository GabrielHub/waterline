"""Checks the light data of a finished room, using nothing but the shipped files (system Python: numpy, Pillow).

    python roomcheck.py <room> [rays]

1. Size, brightness and clipping of the three lightmaps and the two panoramas.
2. Exposure: shoots rays from the panorama position into room.glb. Where a ray meets a matte surface, the panorama must
   show albedo * E / pi, with E read from the lightmap at the same point. The printed ratio (panorama / lightmap) has to
   be close to 1 for matte materials. Polished ones are higher, because the panorama also holds their reflections.
3. Overlaps: two surfaces that are far apart in the room but share a texel of the atlas."""
import io, json, struct, sys
import numpy as np
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
LUM = np.array([.2126, .7152, .0722])
TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_glb(path):
    b = Path(path).read_bytes()
    n = struct.unpack("<I", b[12:16])[0]
    j, bin_ = json.loads(b[20:20 + n]), b[28 + n:]

    def acc(i):
        a = j["accessors"][i]
        v, t, w = j["bufferViews"][a["bufferView"]], np.dtype(TYPES[a["componentType"]]), WIDTH[a["type"]]
        o, st = v.get("byteOffset", 0) + a.get("byteOffset", 0), v.get("byteStride") or t.itemsize * w
        raw = np.frombuffer(bin_, np.uint8, count=st * (a["count"] - 1) + t.itemsize * w, offset=o)
        x = np.lib.stride_tricks.as_strided(raw, (a["count"], t.itemsize * w), (st, 1)).copy().view(t).reshape(-1, w)
        if a.get("normalized"):
            x = np.maximum(x / np.iinfo(t).max, -1)
        return x if a["type"] == "SCALAR" else x.astype(np.float64)

    def image(tex):
        t = j["textures"][tex]
        v = j["bufferViews"][j["images"][t.get("extensions", {}).get("EXT_texture_webp", t)["source"]]["bufferView"]]
        o = v.get("byteOffset", 0)
        return np.asarray(Image.open(io.BytesIO(bin_[o:o + v["byteLength"]])).convert("RGB"), np.float32) / 255
    out = []
    for node in j["nodes"]:
        if "mesh" not in node:
            continue
        s, t = np.array(node.get("scale", [1, 1, 1])), np.array(node.get("translation", [0, 0, 0]))
        for p in j["meshes"][node["mesh"]]["primitives"]:
            m = j["materials"][p["material"]]
            f = acc(p["indices"]).reshape(-1, 3).astype(np.int64)
            out.append(dict(name=m["name"], v=acc(p["attributes"]["POSITION"]) * s + t, f=f, uv1=acc(p["attributes"]["TEXCOORD_1"]), mat=m, image=image))
    return out


def albedo(p):
    """Mean linear base colour of a material."""
    n = p["name"]
    if n.startswith("mat:"):
        a = np.asarray(Image.open(ROOT / f"public/assets/materials/{n[4:]}/albedo.webp").convert("RGB"), np.float32) / 255
        return (a ** 2.2).mean((0, 1))
    r = p["mat"].get("pbrMetallicRoughness", {})
    c = np.array(r.get("baseColorFactor", [1, 1, 1, 1])[:3], float)
    return c * (p["image"](r["baseColorTexture"]["index"]) ** 2.2).mean((0, 1)) if "baseColorTexture" in r else c


def decode(path):
    im = Image.open(path)
    return 8 * (np.asarray(im.convert("RGB"), np.float32) / 255) ** 2.2


def main(room, rays=1500):
    d = ROOT / f"public/assets/rooms/{room}"
    P = read_glb(d / "room.glb")
    tri = np.concatenate([p["v"][p["f"]] for p in P])
    uv = np.concatenate([p["uv1"][p["f"]] for p in P])
    mid = np.concatenate([np.full(len(p["f"]), i) for i, p in enumerate(P)])
    print(f"{room}: {len(tri):,} triangles, {len(P)} materials, TEXCOORD_1 {uv.min():.4f}..{uv.max():.4f}")
    maps = {r: decode(d / f"{r}.webp") for r in ("day", "evening", "glow")}
    envs = {r: decode(d / f"env-{r}.webp") for r in ("day", "evening")}
    # texels that belong to a surface, weighted by area in metres instead of texels
    r = np.random.default_rng(1)
    area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
    seen = ~np.array(["window" in p["name"] for p in P])[mid]                       # the garden view would dominate
    pick = r.choice(len(tri), 200000, p=area * seen / (area * seen).sum())
    b = r.dirichlet((1, 1, 1), len(pick))
    q = (uv[pick] * b[..., None]).sum(1)
    look = lambda a, q: a[(q[:, 1] * a.shape[0]).astype(int).clip(0, a.shape[0] - 1), (q[:, 0] * a.shape[1]).astype(int).clip(0, a.shape[1] - 1)]
    for k, a in maps.items():
        x = look(a, q) @ LUM
        print(f"  {k:8s} {a.shape[1]} px  E by area: median {np.median(x):.3f}  mean {x.mean():.3f}  90% {np.percentile(x, 90):.2f}  99% {np.percentile(x, 99):.2f}  clipped {(look(a, q).max(1) > 7.95).mean():.2%}")
    for k, a in envs.items():
        w = np.sin((np.arange(a.shape[0]) + .5) / a.shape[0] * np.pi)[:, None]
        print(f"  env-{k:8s} {a.shape[1]} x {a.shape[0]}  mean radiance {(a @ LUM * w).sum() / w.sum() / a.shape[1]:.3f}  median {np.median(a @ LUM):.3f}")
    e1, e2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    a = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) * seen
    i = r.choice(len(tri), 2000000, p=a / a.sum())
    b = r.dirichlet((1, 1, 1), len(i))[..., None]
    q, x = ((uv[i] * b).sum(1) * maps["day"].shape[0]).astype(np.int64), (tri[i] * b).sum(1)
    key = q[:, 1] * maps["day"].shape[1] + q[:, 0]
    o = np.argsort(key)
    at = np.r_[0, np.nonzero(np.diff(key[o]))[0] + 1]
    far = np.linalg.norm(np.maximum.reduceat(x[o], at) - np.minimum.reduceat(x[o], at), axis=1) > .10
    print(f"  atlas: {len(at):,} texels sampled, {far.sum()} shared by surfaces more than 10 cm apart")
    # rays, equally spread over the sphere
    o = np.array([0, .25, .4])
    n = np.arange(rays) + .5
    y, ph = 1 - 2 * n / rays, n * np.pi * (1 + 5 ** .5)
    s = np.sqrt(1 - y * y)
    D = np.stack([s * np.cos(ph), y, s * np.sin(ph)], 1)
    e1, e2, T = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0], o - tri[:, 0]
    Q = np.cross(T, e1)
    e2Q = (e2 * Q).sum(1)
    hits = []
    for v in D:
        h = np.cross(v, e2)
        det = (e1 * h).sum(1)
        with np.errstate(divide="ignore", invalid="ignore"):
            u, w, t = (T * h).sum(1) / det, Q @ v / det, e2Q / det
        t = np.where((np.abs(det) > 1e-14) & (u >= 0) & (w >= 0) & (u + w <= 1) & (t > 1e-3), t, np.inf)
        i = int(np.argmin(t))
        if np.isfinite(t[i]):
            hits.append((i, *(uv[i, 0] * (1 - u[i] - w[i]) + uv[i, 1] * u[i] + uv[i, 2] * w[i]), np.arctan2(v[2], v[0]) / (2 * np.pi) + .5, .5 - np.arcsin(v[1]) / np.pi))
    H = np.array(hits)
    A = np.array([albedo(p) for p in P])
    m = mid[H[:, 0].astype(int)]
    for k, env in envs.items():
        E, L = look(maps[k], H[:, 1:3]), look(env, H[:, 3:5])
        inside = np.array(["window" not in P[i]["name"] for i in m])
        x = E[inside] @ LUM
        print(f"  {k}: E seen from the tank: 10% {np.percentile(x, 10):.2f}  median {np.median(x):.2f}  90% {np.percentile(x, 90):.2f};  panorama / (albedo x lightmap / pi):")
        for i in np.unique(m):
            c = m == i
            if c.sum() >= 15 and "window" not in P[i]["name"]:
                est = (E[c] * A[i] / np.pi).mean(0)
                print(f"    {P[i]['name']:26s} {c.sum():4d} rays   {(L[c].mean(0) @ LUM) / max(est @ LUM, 1e-6):5.2f}   lightmap E {(E[c] @ LUM).mean():.2f}")


if __name__ == "__main__":
    main(sys.argv[1], *(int(x) for x in sys.argv[2:3]))
