"""Final colour grade for finished material albedos. Run after build_materials.py.

    python assets-src/blender/materials/regrade.py

The mahogany plate came out as a pure red. Real polished mahogany of this age is a red-brown, so some of
the red is moved into green and blue. The original is kept next to the plates and the grade always starts from it.
"""
import os, shutil
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
GRADES = {"mahogany-antique": [[0.92, 0.10, 0.0], [0.19, 0.95, 0.0], [0.13, 0.10, 0.95]]}

for name, m in GRADES.items():
    out = os.path.join(ROOT, "public", "assets", "materials", name, "albedo.webp")
    raw = os.path.join(ROOT, "assets-src", "plates", "materials", f"{name}.albedo-raw.webp")
    if not os.path.exists(raw):
        shutil.copyfile(out, raw)
    a = np.asarray(Image.open(raw).convert("RGB"), np.float32)
    b = np.clip(a @ np.array(m, np.float32).T, 0, 255)
    Image.fromarray(b.astype(np.uint8)).save(out, quality=92, method=6)
    print(name, a.mean((0, 1)).round(), "->", b.mean((0, 1)).round())
