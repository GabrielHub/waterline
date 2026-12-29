"""Verifies the exported GLB files against docs/assets.md.

python check.py [id ...]                                               reads the raw GLB (names, material, textures, colours, sizes)
blender --background --factory-startup --python check.py -- [id ...]   the same, plus a re-import into Blender (axes, scale, origin)
"""
import io
import json
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
DIR = os.path.abspath(os.path.join(HERE, "..", "..", "..", "public", "assets", "plants"))
IDS = ("rotala-rotundifolia ludwigia-super-red bacopa-caroliniana hygrophila-polysperma alternanthera-reineckii water-wisteria cabomba hornwort "
       "pogostemon-stellatus monte-carlo dwarf-hairgrass java-moss christmas-moss moss-ball frogbit red-root-floater duckweed salvinia water-lettuce").split()
FLOAT = {"frogbit", "red-root-floater", "duckweed", "salvinia", "water-lettuce"}
NAMES = {f"v{i}{s}" for i in range(3) for s in ("", "_lod1")}
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def load(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    return json.loads(b[20:20 + n]), b[28 + n:]


def accessor(g, bn, i):
    a = g["accessors"][i]
    v = g["bufferViews"][a["bufferView"]]
    t, c = np.dtype(CT[a["componentType"]]), NC[a["type"]]
    off, st = v.get("byteOffset", 0) + a.get("byteOffset", 0), v.get("byteStride", t.itemsize * c)
    raw = np.frombuffer(bn, np.uint8, count=(a["count"] - 1) * st + t.itemsize * c, offset=off)
    idx = np.arange(a["count"])[:, None] * st + np.arange(t.itemsize * c)[None]
    x = raw[idx].copy().view(t).reshape(-1, c).astype(np.float64)
    return x / np.iinfo(t).max if a.get("normalized") else x


def webp_size(d):
    try:
        from PIL import Image
        return Image.open(io.BytesIO(d)).size
    except ImportError:
        return None


def check(pid, index):
    bad = []

    def need(ok, msg):
        if not ok:
            bad.append(msg)
    g, bn = load(os.path.join(DIR, pid + ".glb"))
    nodes = {n["name"]: n for n in g["nodes"] if "mesh" in n}
    need(set(nodes) == NAMES, f"nodes {sorted(nodes)}")
    need(all(not ({"rotation", "scale", "matrix"} & set(n)) for n in nodes.values()), "node has a rotation or scale")
    mats = g["materials"]
    need([m["name"] for m in mats] == ["leaf"], f"materials {[m['name'] for m in mats]}")
    m = mats[0]
    p = m["pbrMetallicRoughness"]
    need(m.get("doubleSided"), "single sided")
    need(m.get("alphaMode") == "MASK", f"alphaMode {m.get('alphaMode')}")
    need("baseColorTexture" in p and "metallicRoughnessTexture" in p and "normalTexture" in m and "occlusionTexture" in m, "missing texture slot")
    need(p.get("baseColorFactor", [1, 1, 1, 1]) == [1, 1, 1, 1], "baseColorFactor")
    sizes = []
    for im in g["images"]:
        need(im.get("mimeType") == "image/webp" and "bufferView" in im, f"image {im.get('name')} {im.get('mimeType')}")
        v = g["bufferViews"][im["bufferView"]]
        sizes.append(webp_size(bn[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]))
    tris, lo, hi, col = {}, np.full(3, 1e9), np.full(3, -1e9), []
    for k, n in nodes.items():
        t = 0
        for q in g["meshes"][n["mesh"]]["primitives"]:
            at = q["attributes"]
            need({"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"} <= set(at), f"{k} attributes {sorted(at)}")
            t += g["accessors"][q["indices"]]["count"] // 3
            P = accessor(g, bn, at["POSITION"]) + np.array(n.get("translation", [0, 0, 0]))
            N = accessor(g, bn, at["NORMAL"])
            need(np.isfinite(P).all() and np.isfinite(N).all(), f"{k} has non finite data")
            lo, hi = np.minimum(lo, P.min(0)), np.maximum(hi, P.max(0))
            if "COLOR_0" in at:
                c = accessor(g, bn, at["COLOR_0"])
                need(g["accessors"][at["COLOR_0"]]["componentType"] in (5126, 5123), f"{k} COLOR_0 precision")
                if c.shape[1] == 4:
                    need(c[:, 3].min() > 0.999, f"{k} alpha {c[:, 3].min()}")
                need(c[:, :3].min() >= 0 and c[:, :3].max() <= 1.0001, f"{k} colour range")
                if pid not in FLOAT and pid != "moss-ball":
                    q0 = P[:, 1] < 0.006
                    need(c[q0, 0].mean() < 0.25 if q0.any() else True, f"{k} base sway {c[q0, 0].mean():.2f}")
                col.append((c[:, 0].min(), c[:, 0].max(), c[:, 2].min(), c[:, 2].mean()))
        tris[k] = t
        need(t <= (1400 if k.endswith("lod1") else 7000), f"{k} {t} triangles")
    if pid in FLOAT:
        need(lo[1] < -0.005 and 0 < hi[1] < 0.08, f"water line {lo[1]:.3f} {hi[1]:.3f}")
    else:
        need(-0.03 < lo[1] <= 0.002, f"base at {lo[1]:.3f}")
    need(max(abs(lo[0] + hi[0]), abs(lo[2] + hi[2])) < 0.5 * max(hi[0] - lo[0], hi[2] - lo[2]), "off centre")
    e = index.get(pid)
    need(e is not None and {"height", "spread", "kind", "covers"} <= set(e or {}), "index.json entry")
    col = np.array(col)
    print(f"{pid:25s} {'/'.join(str(tris[k]) for k in ('v0', 'v0_lod1', 'v1', 'v1_lod1', 'v2', 'v2_lod1')):34s} y {lo[1]:+.3f}..{hi[1]:.3f} x {lo[0]:+.3f}..{hi[0]:.3f} z {lo[2]:+.3f}..{hi[2]:.3f} "
          f"sway {col[:, 0].min():.2f}-{col[:, 1].max():.2f} ao {col[:, 2].min():.2f}/{col[:, 3].mean():.2f} tex {sizes} {'OK' if not bad else 'FAIL ' + '; '.join(bad)}", flush=True)
    return not bad


def reimport(pid):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(DIR, pid + ".glb"))
    ob = {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}
    P = np.array([o.matrix_world @ v.co for o in ob.values() for v in o.data.vertices])
    ca = {tuple((c.name, c.data_type, c.domain) for c in o.data.color_attributes) for o in ob.values()}
    print(f"    blender: {sorted(ob)} z {P[:, 2].min():+.3f}..{P[:, 2].max():.3f} colours {ca} materials {[m.name for m in bpy.data.materials]}", flush=True)


if __name__ == "__main__":
    bl = "bpy" in sys.modules
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ([] if bl else sys.argv[1:])
    ix = json.load(open(os.path.join(DIR, "index.json"), encoding="utf8"))
    ix = {e["id"]: e for e in (ix if isinstance(ix, list) else ix.get("plants", []))}
    ok = True
    for i in args or IDS:
        ok &= check(i, ix)
        if bl:
            reimport(i)
    print("ALL OK" if ok else "PROBLEMS FOUND")
