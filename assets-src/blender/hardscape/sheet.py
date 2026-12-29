"""Join preview renders into one contact sheet: python sheet.py <out.png> <columns> <tile px> <image>..."""
import sys
from PIL import Image
out, c, t = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); fs = sys.argv[4:]
S = Image.new("RGB", (c * t, t * -(-len(fs) // c)))
for i, f in enumerate(fs): S.paste(Image.open(f).convert("RGB").resize((t, t), Image.LANCZOS), (i % c * t, i // c * t))
S.save(out)
