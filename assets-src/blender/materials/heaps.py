"""A poured heap of every loose material of the library, grain by grain, for the pages. All heaps are 12 cm wide and seen
through the same camera, so a pea gravel is as much coarser than a play sand here as it is in the hand.
Grain sizes come from src/data/kb/materials.json; colours and shapes of the grains are in STUFF.
blender --background --factory-startup --python heaps.py -- [id ...] [--px 1024] [--spp 96]"""
import json
import math
import os
import random
import sys
import bmesh
import bpy
import numpy as np
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, "..", "..", "..")); sys.path.insert(0, os.path.join(HERE, "..", "equipment"))
import preview
from look import srgb
OUT = os.path.join(ROOT, "assets-src", "renders", "heaps"); os.makedirs(OUT, exist_ok=True)
A, B, H, VIEW = 56.0, 38.0, 35.0, 124.0   # half width, half depth and height of the heap and width of the picture, in mm
FINEST = 0.30                             # dust is not drawn grain by grain

# id: (shape of the grains, roughness, share that is see-through, colours from most to least common)
STUFF = {
    "ada-aqua-soil-amazonia": ("pearl", .85, 0, ["#3a2a20", "#2e221b", "#4a3527", "#38291f"]),
    "akadama": ("lump", .9, 0, ["#a4693a", "#b37b4a", "#8f5a30", "#c08c5c"]),
    "aragonite-sand": ("round", .55, 0, ["#eee6d6", "#e4d8c2", "#f6f1e6", "#d8c8ae"]),
    "basalt-gravel": ("chip", .6, 0, ["#3f4446", "#33383a", "#4f5456", "#2b2f31"]),
    "black-aquarium-sand": ("round", .35, 0, ["#1f2122", "#2a2c2d", "#17191a", "#3a3c3d"]),
    "black-diamond-blasting-sand": ("chip", .12, 0, ["#151718", "#1d2022", "#101213", "#2a2d30"]),
    "calcined-clay": ("chip", .92, 0, ["#a08c74", "#b39d82", "#8f7b65", "#c2ad92"]),
    "caribsea-eco-complete": ("lump", .7, 0, ["#26272a", "#1c1d1f", "#35322f", "#4a3a32"]),
    "cichlid-sand-mix": ("round", .55, 0, ["#e9e2d2", "#2c2d2e", "#d9cdb6", "#45464a", "#f3efe4"]),
    "coated-coloured-gravel": ("round", .22, 0, ["#2f7fc0", "#d8455a", "#f0c63c", "#45a86a", "#8a58b8"]),
    "cosmetic-sand": ("round", .38, .25, ["#dcb679", "#c99a5c", "#e8cb98", "#b98748", "#f0ddb6"]),
    "crushed-coral": ("shard", .7, 0, ["#efe6d8", "#e6d5c2", "#f7f2e9", "#e2bda8"]),
    "dirted-potting-soil": ("lump", .97, 0, ["#2f2218", "#251a12", "#41301f", "#5b452c"]),
    "dolomite-gravel": ("chip", .55, 0, ["#d9d8d2", "#c4c5c2", "#eceae4", "#a9aba9"]),
    "fluval-stratum": ("pearl", .88, 0, ["#3e322c", "#4b3d35", "#332923", "#5a483d"]),
    "jbl-manado": ("lump", .9, 0, ["#8c5a3c", "#7a4b31", "#a06c4a", "#6a4430"]),
    "laterite": ("lump", .9, 0, ["#7e3722", "#6a2c1a", "#93482c", "#552417"]),
    "natural-gravel-fine": ("pebble", .4, .1, ["#a08a70", "#c6b498", "#7f6f5e", "#d8cbb4", "#8f6f54"]),
    "pea-gravel": ("pebble", .38, 0, ["#8d7c69", "#b7a58c", "#6d655d", "#cdbfa8", "#96714f", "#555250"]),
    "play-sand": ("round", .6, 0, ["#c9a878", "#b58f5e", "#dcc398", "#94714a", "#6f5a44"]),
    "pool-filter-sand": ("round", .42, .3, ["#ded0b2", "#d2c09c", "#e9dec6", "#c8b48e"]),
    "pumice-gravel": ("lump", .95, 0, ["#bdb09a", "#ab9d86", "#cfc4b0", "#97886f"]),
    "quartz-sand": ("round", .25, .4, ["#ecebe6", "#dfdcd3", "#f6f5f2", "#cfc8ba"]),
    "seachem-flourite": ("chip", .85, 0, ["#5a3f33", "#6d4a39", "#46342c", "#83563f"]),
    "tropica-aquarium-soil": ("pearl", .88, 0, ["#4d3626", "#3f2c20", "#5d4430", "#36261c"]),
    "tropica-plant-growth-substrate": ("lump", .95, 0, ["#2b211b", "#1f1916", "#6a4a34", "#3a2c23"]),
    "uns-controsoil": ("pearl", .88, 0, ["#4a3a30", "#59483b", "#3d2f27", "#66523f"]),
}


def height(x, y):
    """Straight sides, a rounded top and a foot that runs out, a little uneven."""
    n = np.sin(x * .11 + 1.3) * np.cos(y * .09 + .4) * .03 + np.sin(x * .031 + y * .07) * .03
    r = np.sqrt((x / A) ** 2 + (y / B) ** 2) * (1 + n)
    return H * np.maximum(0, 1.03 - np.sqrt(r * r + .05)) ** 1.18


def grain(kind, seed):
    """One grain about one unit across. pebble: worn flat; lump: broken clay; chip: split stone; shard: bits of coral."""
    rnd = random.Random(seed); bm = bmesh.new()
    if kind == "chip":
        for _ in range(14): v = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized(); bm.verts.new((v.x * .60, v.y * .52, v.z * .42))
        bmesh.ops.convex_hull(bm, input=list(bm.verts)); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=.018, segments=1, affect="EDGES")
    else:
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=.5); rough, sx, sz = {"pearl": (.26, 1.04, .92), "round": (.34, 1.08, .84), "pebble": (.22, 1.2, .66), "lump": (.50, 1.08, .84), "shard": (.75, 1.75, .74)}[kind]
        off = Vector((seed * 7.1, seed * 3.3, seed * 1.7))
        for v in bm.verts:
            k = 1 + rough * noise.noise(v.co * 2.4 + off) + ({"lump": .24, "pearl": .10, "shard": .22}.get(kind, .04) * noise.noise(v.co * 7 + off)); v.co = Vector((v.co.x * sx, v.co.y, v.co.z * sz)) * k
    me = bpy.data.meshes.new(f"grain{seed}"); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = kind not in ("chip",)
    return me


def matter(name, colors, rough, clear):
    """Every grain has a colour of its own, a little lighter or darker than its neighbour."""
    m = bpy.data.materials.new(name); t = m.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"); info = t.nodes.new("ShaderNodeObjectInfo"); ramp = t.nodes.new("ShaderNodeValToRGB"); e = ramp.color_ramp; e.interpolation = "CONSTANT"
    share = np.array([1 / (1 + i * .75) for i in range(len(colors))]); at = np.concatenate([[0], np.cumsum(share / share.sum())[:-1]])
    while len(e.elements) < len(colors): e.elements.new(.5)
    for i, c in enumerate(colors): e.elements[i].position = at[i]; e.elements[i].color = srgb(c)
    t.links.new(info.outputs["Random"], ramp.inputs[0]); more = t.nodes.new("ShaderNodeMath"); more.operation = "MULTIPLY"; more.inputs[1].default_value = 37.0; t.links.new(info.outputs["Random"], more.inputs[0]); fr = t.nodes.new("ShaderNodeMath"); fr.operation = "FRACT"; t.links.new(more.outputs[0], fr.inputs[0])
    mr = t.nodes.new("ShaderNodeMapRange"); mr.inputs[3].default_value = .78; mr.inputs[4].default_value = 1.16; t.links.new(fr.outputs[0], mr.inputs[0]); hsv = t.nodes.new("ShaderNodeHueSaturation"); t.links.new(mr.outputs[0], hsv.inputs["Value"]); t.links.new(ramp.outputs[0], hsv.inputs["Color"]); nt = t.nodes.new("ShaderNodeTexNoise"); nt.inputs["Scale"].default_value = 5; nt.inputs["Detail"].default_value = 5; tc = t.nodes.new("ShaderNodeTexCoord"); t.links.new(tc.outputs["Object"], nt.inputs["Vector"])
    mot = t.nodes.new("ShaderNodeMapRange"); mot.inputs[1].default_value = .3; mot.inputs[2].default_value = .7; mot.inputs[3].default_value = .72; mot.inputs[4].default_value = 1.18; t.links.new(nt.outputs[0], mot.inputs[0]); mix = t.nodes.new("ShaderNodeVectorMath"); mix.operation = "SCALE"; t.links.new(hsv.outputs[0], mix.inputs[0]); t.links.new(mot.outputs[0], mix.inputs["Scale"]); t.links.new(mix.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    if clear: b.inputs["Subsurface Weight"].default_value = clear; b.inputs["Subsurface Radius"].default_value = (.6, .5, .4); b.inputs["Subsurface Scale"].default_value = .5
    return m


def places(lo, hi, rng):
    """Centres and sizes: fine stuff at random in the skin of the heap, coarse stuff so that no two grains share a place."""
    wide = hi / lo > 6; lo = max(lo, hi / 11); size = lambda k: lo * (hi / lo) ** (rng.random(k) ** (2.6 if wide else 1)); mean = float(np.mean(size(4000))); skin = 2.6 if mean > 1.4 else 1.6; area = math.pi * A * B * 1.35
    n = int(min(900000, area * skin / (mean ** 2) * (1.5 if mean < 1.4 else 12)))
    a, r = rng.random(n) * 2 * math.pi, np.sqrt(rng.random(n)) * 1.12; x, y = A * r * np.cos(a), B * r * np.sin(a); d = size(n); h = height(x, y)
    keep = h > d * .10; x, y, d, h = x[keep], y[keep], d[keep], h[keep]; z = np.maximum(h - rng.random(len(x)) * d.mean() * skin, d * .35)
    k = int(60 if mean < 1.4 else 26); a = rng.random(k) * 2 * math.pi; r = 1.0 + np.abs(rng.normal(0, .035, k)); sx, sy, sd = A * r * np.cos(a), B * r * np.sin(a), size(k)
    P = np.stack([np.concatenate([x, sx]), np.concatenate([y, sy]), np.concatenate([z, sd * .38])], 1); d = np.concatenate([d, sd])
    inside = np.abs(P[:, 0]) + d * .75 < VIEW / 2; P, d = P[inside], d[inside]
    if mean < 1.4: return P, d
    order = np.argsort(-d); cell = hi; grid = {}; out = []
    for i in order:
        p, c = P[i], tuple((P[i] // cell).astype(int)); ok = True
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    for j in grid.get((c[0] + dx, c[1] + dy, c[2] + dz), ()):
                        if ((P[j] - p) ** 2).sum() < ((d[i] + d[j]) * .37) ** 2: ok = False; break
                    if not ok: break
                if not ok: break
            if not ok: break
        if ok: grid.setdefault(c, []).append(i); out.append(i)
    return P[out], d[out]


def scatter(mesh, P, d, rng, flat):
    """One small square per grain; Blender puts a copy of the grain on each, turned and sized like it."""
    n = len(P); u = rng.normal(size=(n, 3)); up = rng.normal(size=(n, 3)) * (1 - flat) + np.array([0, 0, 1.0]) * flat * 2; up /= np.linalg.norm(up, axis=1)[:, None]; u = np.cross(up, u); u /= np.linalg.norm(u, axis=1)[:, None]; v = np.cross(up, u); s = d[:, None] / 2
    V = np.stack([P - u * s - v * s, P + u * s - v * s, P + u * s + v * s, P - u * s + v * s], 1).reshape(-1, 3).astype(np.float32); me = bpy.data.meshes.new("places")
    me.vertices.add(4 * n); me.vertices.foreach_set("co", V.ravel()); me.loops.add(4 * n); me.loops.foreach_set("vertex_index", np.arange(4 * n, dtype=np.int32)); me.polygons.add(n); me.polygons.foreach_set("loop_start", np.arange(0, 4 * n, 4, dtype=np.int32)); me.update(calc_edges=True)
    e = bpy.data.objects.new("places", me); g = bpy.data.objects.new("grain", mesh); c = bpy.context.scene.collection
    c.objects.link(e); c.objects.link(g); g.parent = e; e.instance_type = "FACES"; e.use_instance_faces_scale = True; e.show_instancer_for_render = False


def pour(id, size, px, spp):
    kind, rough, clear, colors = STUFF[id]; sc = preview.reset(); rng = np.random.default_rng(sum(map(ord, id))); lo, hi = max(FINEST, size[0]), max(FINEST * 1.25, size[1])
    m = matter(id, colors, rough, clear); P, d = places(lo, hi, rng); K = 7; pick = rng.integers(0, K, len(P))
    for k in range(K):
        g = grain(kind, k + 1); g.materials.append(m); scatter(g, P[pick == k], d[pick == k], rng, .75 if kind == "pebble" else .3)
    xs, ys = np.meshgrid(np.linspace(-A, A, 90), np.linspace(-B, B, 70)); inner = height(xs, ys) - (lo * hi) ** .5 * 1.5; bm = [(x, y, z) for x, y, z in zip(xs.ravel(), ys.ravel(), inner.ravel())]; me = bpy.data.meshes.new("core"); me.from_pydata(bm, [], [(i * 90 + j, i * 90 + j + 1, (i + 1) * 90 + j + 1, (i + 1) * 90 + j) for i in range(69) for j in range(89) if min(inner[i][j], inner[i + 1][j + 1], inner[i + 1][j], inner[i][j + 1]) > 0]); core = bpy.data.materials.new("core"); next(n for n in core.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = [v * .35 for v in srgb(colors[1])[:3]] + [1]; b = next(n for n in core.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); b.inputs["Roughness"].default_value = 1; b.inputs["Specular IOR Level"].default_value = 0; me.materials.append(core); sc.collection.objects.link(bpy.data.objects.new("core", me))
    preview.world(sc, (.86, .95, .96), (.18, .22, .21), .55); L = 130
    preview.light(sc, "lamp", (-55, -30, 150), (0, 0, 10), 70, 3.6e5, (1, .99, .95), 50); preview.light(sc, "rim", (95, 95, 60), (0, 0, 10), 60, 1.9e5, (.85, 1, 1), 90); preview.light(sc, "front", (-40, -170, 40), (0, 0, 12), 120, 0.7e5, (1, .98, .94), 80)
    c = bpy.data.cameras.new("c"); c.type = "ORTHO"; c.ortho_scale = VIEW; c.clip_end = 2000; o = bpy.data.objects.new("c", c); sc.collection.objects.link(o); sc.camera = o; e = math.radians(17); o.location = Vector((0, -400 * math.cos(e), 400 * math.sin(e))) + Vector((0, 0, 8.2)); o.rotation_euler = (math.pi / 2 - e, 0, 0)
    sc.render.resolution_x = px; sc.render.resolution_y = round(px * .37); preview.render(sc, os.path.join(OUT, id + ".png"), spp, True); print("HEAP", id, len(P), flush=True)


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; opt = lambda n, d: int(a[a.index(n) + 1]) if n in a else d; skip = {a[i + 1] for i, x in enumerate(a) if x.startswith("--")}
    sizes = {m["id"]: m["grainMm"] for m in json.load(open(os.path.join(ROOT, "src", "data", "kb", "materials.json"), encoding="utf-8")) if m["type"] == "substrate"}
    assert set(sizes) == set(STUFF), set(sizes) ^ set(STUFF)
    for id in [x for x in a if not x.startswith("--") and x not in skip] or list(STUFF): pour(id, sizes[id], opt("--px", 1024), opt("--spp", 96))
