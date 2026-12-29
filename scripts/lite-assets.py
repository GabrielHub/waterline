"""Writes a lighter copy of the 3D files for phones and slow machines.

    python scripts/lite-assets.py

Reads public/assets and writes public/assets/lite with the same paths, plus lite/index.json with the
list of files. Pictures are capped at 1024 px (light maps at 2048 px), shapes stay as they are. A file
is left out when the copy would save little, and the app then loads the original. Run it again after
any change to the models. Copies that are newer than their original are kept.
"""
import io
import json
import os
import struct
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / "public" / "assets"
OUT = ROOT / "lite"
SIDE = 1024
LIGHTMAP = 2048
WORTH = 0.75
JSON_CHUNK, BIN_CHUNK = 0x4E4F534A, 0x004E4942


def smaller(data: bytes, side: int, normal: bool) -> bytes:
    im = Image.open(io.BytesIO(data))
    k = side / max(im.size)
    if k < 1:
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, "WEBP", quality=86 if normal else 80, method=5, exact=True)
    return out.getvalue() if len(out.getvalue()) < len(data) else data


def glb(data: bytes) -> bytes:
    """Replaces the pictures inside a GLB and packs everything else again unchanged."""
    size = struct.unpack("<I", data[12:16])[0]
    doc = json.loads(data[20 : 20 + size])
    body = data[20 + size + 8 :]
    pictures = {im["bufferView"]: im.get("name", "") for im in doc.get("images", []) if "bufferView" in im}
    blob = bytearray()
    for i, view in enumerate(doc["bufferViews"]):
        start = view.get("byteOffset", 0)
        part = body[start : start + view["byteLength"]]
        if i in pictures:
            part = smaller(part, SIDE, "normal" in pictures[i])
        while len(blob) % 4:
            blob.append(0)
        view["byteOffset"], view["byteLength"] = len(blob), len(part)
        blob += part
    while len(blob) % 4:
        blob.append(0)
    doc["buffers"][0]["byteLength"] = len(blob)
    text = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    return (
        struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(blob))
        + struct.pack("<II", len(text), JSON_CHUNK)
        + text
        + struct.pack("<II", len(blob), BIN_CHUNK)
        + bytes(blob)
    )


def convert(name: str) -> tuple[str, int, int]:
    """Returns the path, the original size and the size of the copy, which is 0 when there is none."""
    source, target = ROOT / name, OUT / name
    if target.exists() and target.stat().st_mtime >= source.stat().st_mtime:
        return name, source.stat().st_size, target.stat().st_size
    data = source.read_bytes()
    if name.endswith(".glb"):
        copy = glb(data)
    else:
        light = name.startswith("rooms/")
        copy = smaller(data, LIGHTMAP if light else SIDE, "normal" in name)
    target.parent.mkdir(parents=True, exist_ok=True)
    if len(copy) > len(data) * WORTH:
        target.unlink(missing_ok=True)
        return name, len(data), 0
    target.write_bytes(copy)
    return name, len(data), len(copy)


def wanted() -> list[str]:
    names = [p.relative_to(ROOT).as_posix() for p in ROOT.rglob("*.glb")]
    names += [p.relative_to(ROOT).as_posix() for p in (ROOT / "materials").rglob("*.webp")]
    names += [
        p.relative_to(ROOT).as_posix() for p in (ROOT / "rooms").rglob("*.webp") if p.stem in ("day", "evening", "glow")
    ]
    return sorted(n for n in names if not n.startswith("lite/"))


if __name__ == "__main__":
    names = wanted()
    with ProcessPoolExecutor(int(sys.argv[1]) if len(sys.argv) > 1 else 4) as pool:
        rows = list(pool.map(convert, names, chunksize=2))
    made = [r for r in rows if r[2]]
    # Copies of files that no longer exist.
    for old in [*OUT.rglob("*.glb"), *OUT.rglob("*.webp")]:
        if not (ROOT / old.relative_to(OUT)).exists():
            old.unlink()
    (OUT / "index.json").write_text(json.dumps([r[0] for r in made], separators=(",", ":")), encoding="utf8", newline="\n")
    print(f"{len(made)} of {len(rows)} files: {sum(r[1] for r in made) / 1e6:.0f} MB became {sum(r[2] for r in made) / 1e6:.0f} MB")
