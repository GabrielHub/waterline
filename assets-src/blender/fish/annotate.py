"""Annotation helper for the fish pipeline (system Python).

  python annotate.py grid <id> [...]     plate with a labelled pixel grid + 2x head crop  -> renders/fish/<id>/grid.jpg, head.jpg
  python annotate.py crop <id> x0 y0 x1 y1 [zoom]   any crop with a grid                   -> renders/fish/<id>/crop.jpg
  python annotate.py overlay <id> [...]  snapped outline, eye, gill, mouth, fins on the plate -> renders/fish/<id>/overlay.jpg
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
PLATES = ROOT / "assets-src/plates/fish"
OUT = ROOT / "assets-src/renders/fish"


def font(size):
    try:
        return ImageFont.truetype("arial.ttf", size)
    except OSError:
        return ImageFont.load_default()


def gridded(im, box, zoom, step):
    x0, y0, x1, y1 = box
    c = im.crop(box).resize((int((x1 - x0) * zoom), int((y1 - y0) * zoom)), Image.LANCZOS)
    d = ImageDraw.Draw(c, "RGBA")
    f = font(15)
    for x in range((x0 // step + 1) * step, x1, step):
        X = (x - x0) * zoom
        major = x % (step * 2) == 0
        d.line([(X, 0), (X, c.height)], fill=(255, 255, 0, 110 if major else 55))
        if major:
            d.text((X + 2, 1), str(x), fill=(255, 255, 0), font=f)
    for y in range((y0 // step + 1) * step, y1, step):
        Y = (y - y0) * zoom
        major = y % (step * 2) == 0
        d.line([(0, Y), (c.width, Y)], fill=(0, 255, 255, 110 if major else 55))
        if major:
            d.text((2, Y + 1), str(y), fill=(0, 255, 255), font=f)
    return c


def main():
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == "grid":
        for id_ in args:
            im = Image.open(PLATES / f"{id_}.png").convert("RGB")
            o = OUT / id_
            o.mkdir(parents=True, exist_ok=True)
            gridded(im, (0, 0, *im.size), 1, 25).save(o / "grid.jpg", quality=88)
            h = im.height
            gridded(im, (0, h // 4, 450, h // 4 + 520), 2.4, 10).save(o / "head.jpg", quality=88)
            print(o / "grid.jpg")
    elif cmd == "crop":
        id_, *b = args
        z = float(b[4]) if len(b) > 4 else 3
        b = [int(v) for v in b[:4]]
        im = Image.open(PLATES / f"{id_}.png").convert("RGB")
        o = OUT / id_
        o.mkdir(parents=True, exist_ok=True)
        gridded(im, tuple(b), z, 10 if z >= 2 else 25).save(o / "crop.jpg", quality=90)
        print(o / "crop.jpg")
    elif cmd == "overlay":
        import prep
        for id_ in args:
            print(prep.overlay(id_))
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main()
