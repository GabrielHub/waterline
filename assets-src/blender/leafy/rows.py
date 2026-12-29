"""Stack the v0 to v2 row previews two per line. python rows.py out.png id id ..."""
import sys
from PIL import Image

W = 1250
ims = [Image.open(f'{i}-row.png').convert('RGB') for i in sys.argv[2:]]
ims = [i.resize((W, i.height * W // i.width), Image.LANCZOS) for i in ims]
rows = [ims[k:k + 2] for k in range(0, len(ims), 2)]
s = Image.new('RGB', (W * 2 + 6, sum(max(a.height for a in r) + 6 for r in rows)))
y = 0
for r in rows:
    for x, a in enumerate(r):
        s.paste(a, (x * (W + 6), y))
    y += max(a.height for a in r) + 6
s.save(sys.argv[1])
print(s.size)
