"""Audits shipped decor GLBs without Blender: python audit.py [<id> ...]
Reports triangle counts, texel density (px/mm), the share of surface whose texture is starved (under a third of the median density), and image sizes."""
import io, json, os, struct, sys
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../public/assets/decor")


def load(path):
    b = open(path, "rb").read(); magic, ver, total = struct.unpack("<4sII", b[:12])
    assert magic == b"glTF" and total == len(b), "damaged file"
    n = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + n]); return j, b[28 + n:]


def accessor(j, bin_, i):
    a = j["accessors"][i]; v = j["bufferViews"][a["bufferView"]]; t = {5126: "<f4", 5123: "<u2", 5125: "<u4", 5121: "u1"}[a["componentType"]]; k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    return np.frombuffer(bin_, t, a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k)


def texture(j, bin_, slot):
    t = j["textures"][slot["index"]]; v = j["bufferViews"][j["images"][t.get("source", t.get("extensions", {}).get("EXT_texture_webp", {}).get("source"))]["bufferView"]]; o = v.get("byteOffset", 0)
    return np.asarray(Image.open(io.BytesIO(bin_[o:o + v["byteLength"]])).convert("RGB")).astype(int)


def inverted(j, bin_, T, U, A):
    """Share of the open (not occluded) surface whose normal map points inwards: a sign of a flipped high poly or a bake that hit the wrong part."""
    m = j["materials"][0]; nor, orm = texture(j, bin_, m["normalTexture"]), texture(j, bin_, m["pbrMetallicRoughness"]["metallicRoughnessTexture"]); n = nor.shape[0]; c = np.clip((U[T].mean(1) * n).astype(int), 0, n - 1)
    q = orm[c[:, 1], c[:, 0], 0] > 70; return A[(nor[c[:, 1], c[:, 0], 2] < 118) & q].sum() / A[q].sum()


def audit(ident):
    j, bin_ = load(f"{OUT}/{ident}.glb"); out = [ident.ljust(26)]; bad = []
    ims = []
    for im in j["images"]:
        v = j["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); g = Image.open(io.BytesIO(bin_[o:o + v["byteLength"]])); g.load(); ims.append((g.format, g.size[0]))
    names = [n["name"] for n in j["nodes"] if "mesh" in n]
    if sorted(names) != ["lod0", "lod1"]: bad.append(f"names {names}")
    if any(k in n for n in j["nodes"] for k in ("scale", "rotation", "translation")): bad.append("node transform")
    if len(ims) != 3 or any(f != "WEBP" for f, _ in ims): bad.append(f"images {ims}")
    if len(j["materials"]) != 1: bad.append("materials")
    for name, lim in (("lod0", 14000), ("lod1", 2500)):
        pr = j["meshes"][next(n["mesh"] for n in j["nodes"] if n.get("name") == name)]["primitives"]
        P = pr[0]; V, U = accessor(j, bin_, P["attributes"]["POSITION"]), accessor(j, bin_, P["attributes"]["TEXCOORD_0"]); T = accessor(j, bin_, P["indices"]).reshape(-1, 3)
        N = accessor(j, bin_, P["attributes"]["NORMAL"]); v, u = V[T].astype(float), U[T].astype(float)
        c = np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]); A = np.linalg.norm(c, axis=1) / 2; e1, e2 = u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]; B = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2 * ims[0][1] ** 2
        d = np.sqrt(B / np.maximum(A * 1e6, 1e-9)); o = np.argsort(d); cum = np.cumsum(A[o]); med = d[o][np.searchsorted(cum, cum[-1] / 2)]; starved = A[d < med / 3].sum() / A.sum()
        flip = A[(c * N[T].mean(1)).sum(1) < 0].sum() / A.sum()
        out.append(f"{name} {len(T):5d} tris {med:5.2f} px/mm starved {starved * 100:5.2f}% flipped {flip * 100:4.2f}%")
        if len(T) > lim: bad.append(f"{name} {len(T)} tris")
        if starved > (0.03 if name == "lod0" else 0.10): bad.append(f"{name} starved")
        if not np.isfinite(U).all() or not np.isfinite(V).all() or not np.isfinite(N).all(): bad.append("not finite")
        if name == "lod0":
            w = inverted(j, bin_, T, U, A); out[-1] += f" inverted {w * 100:4.2f}%"
            if w > 0.02: bad.append("inverted normals")
            lo, hi = V.min(0), V.max(0)
            if not -0.06 < lo[1] < -0.002: bad.append(f"base {lo[1]:.4f}")
    e = {x["id"]: x for x in json.load(open(f"{OUT}/index.json", encoding="utf8"))}.get(ident)
    if e is None: bad.append("not in index")
    elif np.abs(np.array(e["size"]) - (hi - lo)).max() > 0.002: bad.append("index size")
    elif not 4 <= len(e["colliders"]) <= 14: bad.append("colliders")
    print(" | ".join(out), "|", ims[0][1], "px |", "OK" if not bad else "PROBLEMS " + "; ".join(bad), flush=True)


if __name__ == "__main__":
    for i in sys.argv[1:] or sorted(f[:-4] for f in os.listdir(OUT) if f.endswith(".glb")):
        try: audit(i)
        except Exception as x: print(i, "FAILED", repr(x))
