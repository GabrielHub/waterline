"""Contact sheet of images: python sheet.py out.png cols height file..."""
import sys
from PIL import Image
out, cols, h = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
ims = [Image.open(f).convert("RGBA") for f in sys.argv[4:]]
ims = [i.resize((max(1, int(i.width * h / i.height)), h), Image.LANCZOS) for i in ims]
rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]
W = max(sum(i.width + 6 for i in r) for r in rows)
s = Image.new("RGB", (W, (h + 6) * len(rows)), (70, 80, 84))
for y, r in enumerate(rows):
    x = 0
    for i in r:
        s.paste(i, (x, y * (h + 6)), i)
        x += i.width + 6
s.save(out)
