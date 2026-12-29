"""Shows an atlas over grey beside its normal and ORM maps: python view_atlas.py <id>"""
import sys
from PIL import Image
import plate as P
d = P.ROOT / "assets-src/renders/plants-leafy/atlas" / sys.argv[1]
b = Image.open(d / "base.png")
h = 1000
w = b.width * h // b.height
s = Image.new("RGB", (w * 2, h), (120, 128, 132))
bb = b.resize((w, h), Image.LANCZOS)
s.paste(bb, (0, 0), bb)
s.paste(Image.open(d / "normal.webp").resize((w, h)), (w, 0))
s.save(d / "view.png")
