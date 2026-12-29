"""Minimal GLB writer: one material, WebP textures embedded as they are, 16-bit linear COLOR_0."""
import json
import struct
import numpy as np


def write(path, meshes, tex, alpha_cutoff=0.45, normal_scale=1.0):
    """meshes: {name: Merged} in the Blender frame (Z up). tex: {'base','normal','orm'} -> webp bytes."""
    blob, views, accs = bytearray(), [], []

    def view(data, target=None):
        while len(blob) % 4:
            blob.append(0)
        v = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(data)}
        if target:
            v["target"] = target
        blob.extend(data)
        views.append(v)
        return len(views) - 1

    def acc(a, ctype, typ, target, norm=False, mm=False):
        d = {"bufferView": view(a.tobytes(), target), "componentType": ctype, "count": len(a), "type": typ}
        if norm:
            d["normalized"] = True
        if mm:
            d["min"], d["max"] = a.min(0).tolist(), a.max(0).tolist()
        accs.append(d)
        return len(accs) - 1

    gm, nodes = [], []
    for name, m in meshes.items():
        yup = lambda q: np.stack([q[:, 0], q[:, 2], -q[:, 1]], -1).astype("<f4")
        col = np.stack([m.sway, m.phase, m.ao, np.ones(len(m.pos))], -1)
        assert len(m.pos) < 65535
        at = {"POSITION": acc(yup(m.pos), 5126, "VEC3", 34962, mm=True),
              "NORMAL": acc(yup(m.nrm), 5126, "VEC3", 34962),
              "TEXCOORD_0": acc(m.uv.astype("<f4"), 5126, "VEC2", 34962),
              "COLOR_0": acc((col.clip(0, 1) * 65535 + 0.5).astype("<u2"), 5123, "VEC4", 34962, norm=True)}
        idx = acc(m.tri.reshape(-1).astype("<u2"), 5123, "SCALAR", 34963)
        gm.append({"name": name, "primitives": [{"attributes": at, "indices": idx, "material": 0}]})
        nodes.append({"name": name, "mesh": len(gm) - 1})
    images = [{"bufferView": view(tex[k]), "mimeType": "image/webp", "name": k} for k in ("base", "normal", "orm")]
    doc = {
        "asset": {"version": "2.0", "generator": "aquarium leafy plant builder (Blender)"},
        "extensionsUsed": ["EXT_texture_webp"], "extensionsRequired": ["EXT_texture_webp"],
        "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": gm,
        "materials": [{"name": "leaf", "doubleSided": True, "alphaMode": "MASK", "alphaCutoff": alpha_cutoff,
                       "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2},
                                                "metallicFactor": 1.0, "roughnessFactor": 1.0},
                       "normalTexture": {"index": 1, "scale": normal_scale}, "occlusionTexture": {"index": 2, "strength": 1.0}}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "textures": [{"sampler": 0, "extensions": {"EXT_texture_webp": {"source": i}}} for i in range(3)],
        "images": images, "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": 0}]}
    while len(blob) % 4:
        blob.append(0)
    doc["buffers"][0]["byteLength"] = len(blob)
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(blob)))
        f.write(struct.pack("<I4s", len(js), b"JSON") + js)
        f.write(struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))
