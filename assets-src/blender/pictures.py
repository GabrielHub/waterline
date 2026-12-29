"""Cuts the renders of equipment/shots.py and materials/heaps.py to what is on them and saves them for the pages.
python pictures.py   (Pillow, no Blender)"""
import glob
import json
import os
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))


def seen(im): return im.getchannel("A").point(lambda a: 255 if a > 12 else 0).getbbox()


def save(im, folder, id, quality):
    os.makedirs(os.path.join(ROOT, "public", "assets", folder), exist_ok=True); im.save(os.path.join(ROOT, "public", "assets", folder, id + ".webp"), quality=quality, alpha_quality=90, method=6)


def renders(folder): return {os.path.basename(f)[:-4]: Image.open(f).convert("RGBA") for f in sorted(glob.glob(os.path.join(ROOT, "assets-src", "renders", folder, "*.png")))}


def write(name, table):
    """One line for each picture, next to the code that reads it."""
    with open(os.path.join(ROOT, "src", "ui", "figures", name), "w", encoding="utf-8", newline="\n") as f: f.write("{\n" + ",\n".join(f'  "{k}": {json.dumps(v)}' for k, v in table.items()) + "\n}\n")


sizes = {}
for id, im in renders("devices").items():
    # The renderer leaves grain in clear glass, where its denoiser does not look: the see-through part is smoothed, edges are kept.
    calm = im.filter(ImageFilter.MedianFilter(5)); glass = im.getchannel("A").filter(ImageFilter.MinFilter(3)).point(lambda a: 255 if 12 < a < 150 else 0); im.paste(calm, (0, 0), glass)
    im = im.crop(seen(im)); sizes[id] = list(im.size); save(im, "devices", id, 84)
write("deviceSizes.json", sizes)
# One frame for all heaps: they are drawn to one scale and stand on one ground.
heaps = renders("heaps"); boxes = [seen(im) for im in heaps.values()]; top, foot = min(b[1] for b in boxes), max(b[3] for b in boxes)
for id, im in heaps.items(): save(im.crop((0, top, im.width, foot)), "heaps", id, 82)


def colour(im):
    """What the heap looks like from far away: the middle of its lit side."""
    im = im.convert("RGB").crop((int(im.width * .3), int(im.height * .3), int(im.width * .6), int(im.height * .6))).resize((1, 1), Image.BOX); return "#%02x%02x%02x" % im.getpixel((0, 0))


write("heapColours.json", {id: colour(im) for id, im in heaps.items()})
print(len(sizes), "devices;", len(heaps), "heaps", next(iter(heaps.values())).width, "x", foot - top)
