"""Catalogue pictures of plants, stones, ornaments and equipment: transparent cut-outs, rendered from the shipped models.

    node slot.mjs -- blender -b --factory-startup --python cutouts.py -- plants [id ...]
    python cutouts.py --index            write "thumb" and "aspect" into the index files
    python cutouts.py --outline          write "foot" and "crest" into them, from the pictures that are there

Plants are seen straight from the side, so the library can stand them next to each other at true scale.
Everything else is seen from a little above and to one side, like in a shop catalogue.
"""
import json, math, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
ASSETS = ROOT / "public/assets"
OUT = ROOT / "assets-src/renders/cutouts"
FOLDERS = ("plants", "hardscape", "decor", "equipment")
LONG = 640


def write_index():
    from PIL import Image
    for folder in FOLDERS:
        file = ASSETS / folder / "index.json"
        rows, done = json.loads(file.read_text("utf8")), 0
        for row in rows:
            shot = OUT / folder / f"{row['id']}.png"
            if not shot.exists():
                continue
            im = Image.open(shot).convert("RGBA")
            box = im.getchannel("A").point(lambda v: 255 if v > 6 else 0).getbbox()
            im = im.crop(box)
            k = LONG / max(im.size)
            if k < 1:
                im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
            im.save(ASSETS / folder / f"{row['id']}.webp", quality=86, method=6)
            row["thumb"], row["aspect"] = f"{row['id']}.webp", round(im.width / im.height, 4)
            done += 1
        file.write_text("[\n" + ",\n".join("  " + json.dumps(r) for r in rows) + "\n]\n", "utf8")
        print(f"{folder}: {done} of {len(rows)} pictures")


def write_outline():
    """What the drawing of the tank stands things on the bed and on each other with. "foot": where a plant leaves the
    ground, left and right as shares of its width. "crest": how high a stone or ornament is at 21 places from left to
    right, as shares of its height. Of wood only what is thick enough to carry a plant counts, and 0 is where nothing is."""
    from PIL import Image, ImageFilter
    for folder in ("plants", "hardscape", "decor"):
        file = ASSETS / folder / "index.json"
        rows = json.loads(file.read_text("utf8"))
        for row in rows:
            seen = Image.open(ASSETS / folder / row["thumb"]).convert("RGBA").getchannel("A").point(lambda v: 255 if v > 110 else 0)
            w, h = seen.size
            if folder == "plants":
                # Roots are too fine to count, and what creeps over wood has its stem above them.
                low = seen.getbbox()[3] - h * (0.2 if row["kind"] == "epiphyte" else 0.05)
                left, _, right, _ = seen.crop((0, round(low), w, h)).getbbox()
                row["foot"] = [round(left / w, 3), round(right / w, 3)]
            else:
                thick = round(w * 0.016) if row.get("category") == "wood" else 0
                if thick: seen = seen.filter(ImageFilter.MinFilter(thick * 2 + 1))
                tops = [seen.crop((max(0, round(w * (i - 0.4) / 20)), 0, min(w, round(w * (i + 0.4) / 20) + 1), h)).getbbox() for i in range(21)]
                row["crest"] = [round(1 - (t[1] - thick) / h, 2) if t else 0 for t in tops]
                row.pop("foot", None)
        file.write_text("[\n" + ",\n".join("  " + json.dumps(r) for r in rows) + "\n]\n", "utf8")


def light_through(m):
    """Thin leaves glow when light comes from behind: half of what is not reflected passes through."""
    t = m.node_tree
    out = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL")
    paint = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    colour = paint.inputs["Base Color"]
    glow, vivid, mix = (t.nodes.new(k) for k in ("ShaderNodeBsdfTranslucent", "ShaderNodeHueSaturation", "ShaderNodeMixShader"))
    vivid.inputs["Saturation"].default_value, vivid.inputs["Value"].default_value = 1.15, 1.9
    if colour.is_linked:
        t.links.new(colour.links[0].from_socket, vivid.inputs["Color"])
    else:
        vivid.inputs["Color"].default_value = colour.default_value
    t.links.new(vivid.outputs[0], glow.inputs["Color"])
    # Keep the cut-out edge of the leaf: the see-through part stays in the principled shader and in a mask.
    alpha = paint.inputs["Alpha"]
    clear, cut = t.nodes.new("ShaderNodeBsdfTransparent"), t.nodes.new("ShaderNodeMixShader")
    if alpha.is_linked:
        t.links.new(alpha.links[0].from_socket, cut.inputs[0])
    else:
        cut.inputs[0].default_value = 1
    t.links.new(clear.outputs[0], cut.inputs[1])
    t.links.new(glow.outputs[0], cut.inputs[2])
    mix.inputs[0].default_value = 0.5
    t.links.new(paint.outputs[0], mix.inputs[1])
    t.links.new(cut.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], out.inputs["Surface"])


def render(folder, ids):
    import bpy
    from mathutils import Vector
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    s.cycles.device = "GPU"
    s.cycles.samples, s.cycles.use_denoising = 96, True
    s.cycles.transparent_max_bounces = 48
    s.render.film_transparent = True
    s.cycles.film_transparent_glass = True
    s.render.image_settings.file_format, s.render.image_settings.color_mode = "PNG", "RGBA"
    s.view_settings.view_transform = "Khronos PBR Neutral"
    world = bpy.data.worlds.new("w")
    s.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.86, 0.93, 1, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.15 if folder == "plants" else 0.8
    plant = folder == "plants"
    s.view_settings.exposure = 0.55 if plant else 0.1

    for id in ids:
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.ops.import_scene.gltf(filepath=str(ASSETS / folder / f"{id}.glb"))
        shown = []
        for o in list(bpy.data.objects):
            stem = o.name.split(".")[0]
            coarse = "lod" in stem and not stem.startswith("lod0")
            other = stem[:1] == "v" and stem[1:2].isdigit() and not stem.startswith("v0")
            if o.type != "MESH" or coarse or other or "_lod" in stem:
                o.hide_render = True
            else:
                shown.append(o)
        # Vertex colours carry animation data, not paint.
        for m in bpy.data.materials:
            if m.use_nodes:
                for n in [n for n in m.node_tree.nodes if n.type in ("VERTEX_COLOR", "ATTRIBUTE")]:
                    m.node_tree.nodes.remove(n)
        if plant:
            for m in {slot.material for o in shown for slot in o.material_slots if slot.material}:
                light_through(m)
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ Vector(c) for o in shown for c in o.bound_box]
        lo = Vector([min(p[i] for p in pts) for i in range(3)])
        hi = Vector([max(p[i] for p in pts) for i in range(3)])
        mid, size = (lo + hi) / 2, (hi - lo).length
        turn, rise = (0, math.radians(3)) if plant else (math.radians(24), math.radians(16))
        away = Vector((math.sin(turn) * math.cos(rise), -math.cos(turn) * math.cos(rise), math.sin(rise)))
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        s.collection.objects.link(cam)
        s.camera = cam
        cam.data.type = "ORTHO" if plant else "PERSP"
        cam.data.ortho_scale = size * 1.02
        cam.data.angle = math.radians(18)
        far = size * 4 if plant else size * 0.53 / math.tan(math.radians(9))
        cam.location = mid + away * far
        cam.rotation_euler = (-away).to_track_quat("-Z", "Y").to_euler()
        cam.data.clip_start, cam.data.clip_end = size * 0.01, size * 20
        for at, power, width, colour in (((-1.1, -1.5, 1.9), 34, 1.2, (1, 0.96, 0.9)), ((1.8, -0.9, 0.7), 9, 1.8, (0.88, 0.94, 1)), ((0.4, 1.7, 1.6), 22, 1.0, (1, 1, 1))):
            light = bpy.data.objects.new("light", bpy.data.lights.new("light", "AREA"))
            light.data.energy, light.data.size, light.data.color = power * size * size, width * size, colour
            light.location = mid + Vector(at) * size
            light.rotation_euler = (mid - light.location).to_track_quat("-Z", "Y").to_euler()
            s.collection.objects.link(light)
        s.render.resolution_x = s.render.resolution_y = 1000
        s.render.filepath = str(OUT / folder / f"{id}.png")
        bpy.ops.render.render(write_still=True)
        print("CUTOUT", folder, id, flush=True)


if __name__ == "__main__":
    if "--index" in sys.argv:
        write_index()
    elif "--outline" in sys.argv:
        write_outline()
    else:
        folder, *ids = sys.argv[sys.argv.index("--") + 1:]
        render(folder, ids or [r["id"] for r in json.loads((ASSETS / folder / "index.json").read_text("utf8"))])
