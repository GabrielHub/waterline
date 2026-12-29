"""Contact sheet of the rendered views.  python sheet.py <id> [views...]  -> renders/fish/<id>/sheet.jpg"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
D = Path(__file__).resolve().parents[3] / "assets-src/renders/fish"


def sheet(id_, views=("side", "tq", "front", "rear", "top", "head"), cols=2, w=1000):
    ims = [(v, Image.open(D / id_ / f"view_{v}.png").convert("RGB")) for v in views if (D / id_ / f"view_{v}.png").exists()]
    rows, y = [], 0
    for i in range(0, len(ims), cols):
        r = [(v, im.resize((w, int(im.height * w / im.width)), Image.LANCZOS)) for v, im in ims[i:i + cols]]
        rows.append((y, r)); y += max(im.height for _, im in r)
    S = Image.new("RGB", (cols * w, y))
    d = ImageDraw.Draw(S)
    for y0, r in rows:
        for k, (v, im) in enumerate(r):
            S.paste(im, (k * w, y0)); d.text((k * w + 8, y0 + 6), f"{id_} {v}", fill=(255, 255, 255))
    S.save(D / id_ / "sheet.jpg", quality=88)
    return D / id_ / "sheet.jpg"


if __name__ == "__main__":
    print(sheet(sys.argv[1], *( [tuple(sys.argv[2:])] if len(sys.argv) > 2 else [])))
