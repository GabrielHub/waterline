"""Contact sheet of preview renders. python sheet.py out.png file [file ...] [--h 640]"""
import os, sys
from PIL import Image
R = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "renders", "equipment"))
a = sys.argv[1:]; h = int(a[a.index("--h") + 1]) if "--h" in a else 640
fs = [x for i, x in enumerate(a[1:], 1) if x != "--h" and a[i - 1] != "--h"]
ims = []
for f in fs:
    p = os.path.join(R, f if f.endswith(".png") else f + ".png")
    if os.path.exists(p): im = Image.open(p).convert("RGB"); ims.append(im.resize((round(im.width * h / im.height), h), Image.LANCZOS))
    else: print("missing", f)
rows, row, w = [], [], 0
for im in ims:
    if w + im.width > 2000 and row: rows.append(row); row, w = [], 0
    row.append(im); w += im.width + 6
rows.append(row)
W = max(sum(i.width + 6 for i in r) for r in rows); S = Image.new("RGB", (W, (h + 6) * len(rows)))
for j, r in enumerate(rows):
    x = 0
    for im in r: S.paste(im, (x, j * (h + 6))); x += im.width + 6
S.save(os.path.join(R, a[0])); print(S.size)
