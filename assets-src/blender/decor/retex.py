"""Puts freshly baked maps into a shipped GLB without Blender: python retex.py <id> ...
Only for a bake whose unwrap is the one already in the file: each map must agree with the embedded one on nearly all covered texels, else nothing is written."""
import io, json, os, struct, sys
import numpy as np
from PIL import Image
from audit import OUT, accessor, load

WORK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../renders/decor"); QUALITY = 90


def covered(j, b, n):
    """Texels under the triangle centres of LOD0: a fair sample of the used atlas."""
    P = next(m for m in j["meshes"] if m["name"] == "lod0")["primitives"][0]; U = accessor(j, b, P["attributes"]["TEXCOORD_0"]); T = accessor(j, b, P["indices"]).reshape(-1, 3)
    c = np.clip((U[T].mean(1) * n).astype(int), 0, n - 1); return c[:, 1], c[:, 0]


def retex(ident):
    p = f"{OUT}/{ident}.glb"; j, b = load(p); b = bytes(b); views = [b[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in j["bufferViews"]]
    for im in j["images"]:
        old = np.asarray(Image.open(io.BytesIO(views[im["bufferView"]])).convert("RGB")).astype(int); key = next(k for k in ("normal", "orm", "color") if k in im["name"].lower() or (k == "color" and "albedo" in im["name"].lower()))
        f = io.BytesIO(); Image.open(f"{WORK}/{ident}/{key}.png").convert("RGB").save(f, "WEBP", quality=QUALITY, method=6); views[im["bufferView"]] = f.getvalue()      # compare after encoding: WebP alone shifts noisy maps a lot
        new = np.asarray(Image.open(f).convert("RGB")).astype(int); same = new.shape == old.shape
        if same:
            y, x = covered(j, b, old.shape[0]); d = np.abs(new[y, x] - old[y, x]).max(1); off = (d > 40).mean(); print(ident, key, f"differs on {off * 100:.2f}% of samples, median {np.median(d):.0f}")
        if not same or off > 0.03:
            print(ident, "NOT the same unwrap, nothing written"); return False
    blob = b""
    for v, d in zip(j["bufferViews"], views):
        v["byteOffset"], v["byteLength"] = len(blob), len(d); blob += d + b"\0" * (-len(d) % 4)
    j["buffers"][0]["byteLength"] = len(blob); t = json.dumps(j, separators=(",", ":")).encode(); t += b" " * (-len(t) % 4)
    tmp = p + ".tmp"
    with open(tmp, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(t) + 8 + len(blob)) + struct.pack("<II", len(t), 0x4E4F534A) + t + struct.pack("<II", len(blob), 0x004E4942) + blob)
    os.replace(tmp, p); print(ident, "written", os.path.getsize(p) // 1024, "KB"); return True


if __name__ == "__main__":
    for i in sys.argv[1:]:
        retex(i)
