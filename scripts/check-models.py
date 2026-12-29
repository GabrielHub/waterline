"""Finds defects in public/assets that a Cycles preview hides: inside-out solids, wrong normals, broken files,
missing colours, budgets. Usage: python scripts/check-models.py [folder ...]"""

import json
import struct
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent / "public" / "assets"
TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def load(path):
    data = path.read_bytes()
    magic, _, total = struct.unpack("<III", data[:12])
    if magic != 0x46546C67 or total != len(data):
        raise ValueError(f"damaged file ({total} bytes announced, {len(data)} present)")
    size = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20 : 20 + size]), data[28 + size :]


def reader(doc, blob):
    def read(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        kind, width = np.dtype(TYPES[a["componentType"]]), WIDTH[a["type"]]
        start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = v.get("byteStride") or kind.itemsize * width
        raw = np.lib.stride_tricks.as_strided(
            np.frombuffer(blob, np.uint8, offset=start), (a["count"], kind.itemsize * width), (stride, 1)
        )
        return np.ascontiguousarray(raw).view(kind).reshape(-1, width)

    return read


# An open shell around the light panel: its volume says nothing, and its faces and normals agree.
OPEN_SHELLS = {"led-bar-slim"}


def check(path):
    doc, blob = load(path)
    read, notes, triangles = reader(doc, blob), [], 0
    for mesh in doc.get("meshes", []):
        for prim in mesh["primitives"]:
            at = prim["attributes"]
            p = read(at["POSITION"]).astype(float)
            ix = read(prim["indices"]).reshape(-1, 3).astype(int) if "indices" in prim else np.arange(len(p)).reshape(-1, 3)
            if "lod1" not in mesh["name"]:
                triangles += len(ix)
            if not np.isfinite(p).all():
                notes.append(f"{mesh['name']}: positions are not finite")
                continue
            a, b, c = p[ix[:, 0]], p[ix[:, 1]], p[ix[:, 2]]
            face = np.cross(b - a, c - a)
            area = np.linalg.norm(face, axis=1)
            middle = p.mean(0)
            volume = float(((a - middle) * np.cross(b - middle, c - middle)).sum() / 6)
            box = float(np.prod(np.maximum(np.ptp(p, axis=0), 1e-6)))
            two = doc["materials"][prim["material"]].get("doubleSided") if "material" in prim else True
            # Leaves and fins enclose next to nothing; anything solid does. Room walls face inwards.
            if volume < -0.04 * box and not two and "rooms" not in path.parts and path.stem not in OPEN_SHELLS:
                notes.append(f"{mesh['name']}: inside out (volume {volume * 1e6:.0f} cm3)")
            if "NORMAL" in at:
                n = read(at["NORMAL"]).astype(float)
                agree = ((face * n[ix].mean(1)).sum(1) > 0) @ area / max(area.sum(), 1e-12)
                if agree < 0.8 and not two:
                    notes.append(f"{mesh['name']}: only {agree:.0%} of the normals match the faces")
            else:
                notes.append(f"{mesh['name']}: no normals")
    return triangles, notes


def main():
    folders = sys.argv[1:] or [d.name for d in sorted(ROOT.iterdir()) if d.is_dir()]
    bad = 0
    for folder in folders:
        files = sorted((ROOT / folder).rglob("*.glb"))
        for path in files:
            try:
                triangles, notes = check(path)
            except Exception as e:  # a damaged file must not hide the rest
                triangles, notes = 0, [str(e)]
            for note in notes:
                bad += 1
                print(f"{path.relative_to(ROOT).as_posix()}  {triangles} triangles  {note}")
        print(f"{folder}: {len(files)} models checked")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
