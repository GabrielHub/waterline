"""Pictures of what hangs, sticks or stands in the tank, for the drawing of the tank as a section: seen straight on and
to scale, from the front and from the side. The cable or hose is left out, because the drawing runs it up to the rim of
the tank it stands in.
run.sh section [id ...]              renders
python section.py --index            trims them into src/ui/cutaway/devices and writes devices.json beside it"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
OUT = os.path.join(ROOT, "assets-src", "renders", "section"); os.makedirs(OUT, exist_ok=True)
PX = 24     # per cm, twice what the largest drawing needs
SIDE = 60   # cm, the height and width of a render. The model's origin is at the middle of its foot, 6 cm up.
IDS = ["air-bar", "air-stone", "canister-intake-outflow-black", "canister-intake-outflow-glass", "co2-diffuser-glass", "drop-checker", "feeding-ring", "heater-guarded", "heater-rod", "hob-filter",
       "internal-filter", "matten-filter-panel", "sponge-filter", "thermometer-glass", "wave-pump"]


def render(ids):
    import bpy
    from mathutils import Vector
    sys.path.insert(0, HERE)
    import preview
    import shots
    for id in ids:
        for view, az in (("front", 0), ("side", -90)):
            sc = preview.reset(); obs = preview.load(id); cable = obs.pop("cable", None); cord = None
            wall = {r["id"]: r for r in json.load(open(os.path.join(ROOT, "public/assets/equipment/index.json"), encoding="utf8"))}[id]["mount"]; back = -wall.get("wallZ", wall["anchor"][2])
            if cable:
                inside = [p for p in (cable.matrix_world @ v.co for v in cable.data.vertices) if p.y < back]; bpy.data.objects.remove(cable)
                if inside: low = min(p.z for p in inside); root = [p for p in inside if p.z < low + .004]; cord = [sum(p.x for p in root) / len(root) * 100, -sum(p.y for p in root) / len(root) * 100, low * 100]
            main = list(obs.values()); lo, hi = preview.bounds(main)
            cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = SIDE / 100; o = bpy.data.objects.new("c", cam); sc.collection.objects.link(o); sc.camera = o
            a, e = math.radians(az), math.radians(3); d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
            o.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler(); bpy.context.view_layer.update()
            o.location = d * 3 + o.matrix_world.to_3x3() @ Vector((0, SIDE / 200 - .06, 0)); cam.clip_start = .01
            sc.render.resolution_x = sc.render.resolution_y = PX * SIDE; bpy.context.view_layer.update(); shots.lights(sc, lo, hi, o, False)
            sc.cycles.film_transparent_glass = True; sc.cycles.film_transparent_roughness = .3
            preview.render(sc, os.path.join(OUT, f"{id}.{view}.png"), 128, True)
        json.dump({"cord": cord}, open(os.path.join(OUT, id + ".json"), "w")); print("SECTION", id, cord, [round(v * 100, 1) for v in (*lo, *hi)], flush=True)


def index():
    """The part of each picture that holds something, and where that lies: left, foot, width and height in cm from the origin of the model. "over" is how
    far it stands above the rim that it hangs on."""
    from PIL import Image, ImageFilter
    dest = os.path.join(ROOT, "src/ui/cutaway/devices"); os.makedirs(dest, exist_ok=True); table = {}
    mounts = {r["id"]: r["mount"] for r in json.load(open(os.path.join(ROOT, "public/assets/equipment/index.json"), encoding="utf8"))}
    for id in IDS:
        cord = json.load(open(os.path.join(OUT, id + ".json")))["cord"]; table[id] = {}
        for view in ("front", "side"):
            im = Image.open(os.path.join(OUT, f"{id}.{view}.png")).convert("RGBA")
            calm = im.filter(ImageFilter.MedianFilter(5)); glass = im.getchannel("A").filter(ImageFilter.MinFilter(3)).point(lambda a: 255 if 12 < a < 150 else 0); im.paste(calm, (0, 0), glass)
            x0, y0, x1, y1 = im.getchannel("A").point(lambda a: 255 if a > 12 else 0).getbbox(); r = lambda v: round(v, 2)
            table[id][view] = [r(x0 / PX - SIDE / 2), r(SIDE - 6 - y1 / PX), r((x1 - x0) / PX), r((y1 - y0) / PX)]
            im.crop((x0, y0, x1, y1)).save(os.path.join(dest, f"{id}-{view}.webp"), quality=84, alpha_quality=88, method=6)
        # Behind the mat nobody sees its hose.
        if cord and id != "matten-filter-panel": table[id]["cord"] = [round(cord[0], 2), round(cord[1], 2), round(max(0, cord[2]), 2)]
        if mounts[id]["type"] == "rim-hang": _, foot, _, tall = table[id]["front"]; table[id]["over"] = r(foot + tall - mounts[id]["rimY"] * 100)
    with open(os.path.join(ROOT, "src/ui/cutaway/devices.json"), "w", encoding="utf8", newline="\n") as f: f.write("{\n" + ",\n".join(f'  "{k}": {json.dumps(v)}' for k, v in table.items()) + "\n}\n")


if __name__ == "__main__":
    if "--index" in sys.argv: index()
    else: render(sys.argv[sys.argv.index("--") + 1:] or IDS)
