"""Places every shipped model in a 90 x 45 x 45 cm tank with nothing but the data from index.json. Verifies mounts, ports and scale.
blender --background --factory-startup --python tank_preview.py -- [--ports] [--set a|b|all] [--px 1400] [--spp 96] [--view front|left|top]"""
import json
import math
import os
import sys
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pipe, preview
from look import srgb

A = sys.argv[sys.argv.index("--") + 1:]; opt = lambda n, d, t=int: t(A[A.index(n) + 1]) if n in A else d
IDX = {e["id"]: e for e in json.load(open(os.path.join(pipe.OUT, "index.json")))}
RIM, HX, HZ, GROUND = .45, .44, .215, .06      # inner half sizes and substrate height
# where the app would put them: (id, wall or spot, offset along the wall, height of the anchor or None for its default)
SETS = {
    "a": [("hob-filter", "back", .22, None), ("heater-rod", "back", -.36, .15), ("canister-intake-outflow-glass", "left", -.05, None), ("co2-diffuser-glass", "back", .03, .16), ("drop-checker", "right", .06, .30),
          ("thermometer-glass", "back", -.16, .33), ("led-bar-slim", "rim", 0, None), ("air-stone", "ground", (-.18, .02), None), ("air-bar", "ground", (.12, -.13), None), ("feeding-ring", "front", -.28, None)],
    "b": [("canister-intake-outflow-black", "back", -.17, None), ("heater-guarded", "back", .37, .16), ("internal-filter", "back", .14, .24), ("sponge-filter", "ground", (-.02, -.10), None), ("wave-pump", "right", -.03, .32),
          ("glass-lid", "rim", 0, None), ("led-bar-wood-trim", "rim", 0, None), ("matten-filter-panel", "ground", (-.35, 0), None, 90), ("algae-scraper", "hand", (.27, .10, .24), None), ("net", "hand", (.16, .08, .42), None)],
}
sc = preview.reset(); preview.world(sc, (.8, .86, .88), (.2, .22, .22), .7)


def g2b(p): return Vector((p[0], -p[2], p[1]))


def glass_box():
    m = bpy.data.materials.new("tank"); b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); b.inputs["Transmission Weight"].default_value = 1; b.inputs["Roughness"].default_value = 0; b.inputs["IOR"].default_value = 1.5; b.inputs["Base Color"].default_value = (.95, .99, .975, 1)
    t = .010
    for c, s in (((0, 0, t / 2), (.90, .45, t)), ((0, .22, .23), (.90, t, .44)), ((0, -.22, .23), (.90, t, .44)), ((.445, 0, .23), (t, .43, .44)), ((-.445, 0, .23), (t, .43, .44))):
        bpy.ops.mesh.primitive_cube_add(size=1, location=c, scale=s); bpy.context.object.data.materials.append(m)
    g = bpy.data.materials.new("soil"); b = next(n for n in g.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); b.inputs["Base Color"].default_value = srgb("#6d5f4c"); b.inputs["Roughness"].default_value = .95
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, .010 + (GROUND - .010) / 2), scale=(.8796, .4296, GROUND - .010)); bpy.context.object.data.materials.append(g)


def arrow(p, d, col):
    n = "port" + col; m = bpy.data.materials.get(n)
    if not m:
        m = bpy.data.materials.new(n); b = next(q for q in m.node_tree.nodes if q.type == "BSDF_PRINCIPLED"); b.inputs["Emission Color"].default_value = srgb(col); b.inputs["Emission Strength"].default_value = 1.5; b.inputs["Base Color"].default_value = srgb(col)
    r = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    for L, a, b_, off in ((.040, .0014, .0014, .020), (.012, .0045, 0, .046)):
        bpy.ops.mesh.primitive_cone_add(radius1=a, radius2=b_, depth=L, vertices=12); o = bpy.context.object; o.matrix_world = Matrix.Translation(p + d * off) @ r; o.data.materials.append(m)


glass_box()
for item in (SETS["a"] + SETS["b"] if opt("--set", "a", str) == "all" else SETS[opt("--set", "a", str)]):
    id, where, off, h = item[:4]; yaw = item[4] if len(item) > 4 else {"back": 0, "left": 90, "right": -90, "front": 180}.get(where, 0)
    if id not in IDX: print("skip", id); continue
    e = IDX[id]; mt = e["mount"]; an = Vector(mt["anchor"]); obs = preview.load(id)
    if where in ("back", "left", "right", "front"):
        if mt["type"] == "rim-hang": h = RIM
        if mt["type"] == "surface": h = .42 - (mt["waterY"] - an.y)
        w = {"back": (off, h, -HZ), "front": (off, h, HZ), "left": (-HX, h, off), "right": (HX, h, off)}[where]
    elif where == "rim": w = (0, RIM, 0)
    elif where == "ground": w = (off[0], GROUND, off[1])
    else: w = off; 
    a = math.radians(yaw); R = Matrix.Rotation(a, 4, "Y")    # glTF frame
    pos = Vector(w) - R @ an
    toB = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    M = toB @ Matrix.Translation(pos) @ R @ toB.inverted()
    for k, o in obs.items(): o.matrix_world = M @ o.matrix_world
    if "--ports" in A:
        for p in e["ports"]:
            col = {"outflow": "#1f7bff", "intake": "#ff5a1f", "bubbles": "#22c55e", "co2-out": "#22c55e", "emitter": "#f5b301"}.get(p["name"], "#c026d3")
            arrow(M @ g2b(p["position"]), (M.to_3x3() @ g2b(p["direction"])).normalized(), col)
preview.light(sc, "top", (0, 0, 1.5), (0, 0, 0), 1.2, 22, (.95, .98, 1), .6); preview.light(sc, "l", (-1.6, -1.4, .9), (0, 0, .2), .5, 16, (.92, .97, 1), 1.2); preview.light(sc, "r", (1.7, -.6, .8), (0, 0, .2), .4, 12, (1, .97, .92), 1.2)
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0)); m = bpy.data.materials.new("fl"); next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = srgb("#a9aeac"); bpy.context.object.data.materials.append(m)
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 1.2, 0), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(m)
v = opt("--view", "front", str)
az, el, t, H = {"front": (14, 12, (0, 0, .24), .74), "left": (-50, 18, (0, 0, .24), .8), "top": (20, 52, (0, 0, .3), .8), "back": (200, 16, (0, 0, .24), .8)}[v]
preview.camera(sc, az, el, Vector(t), H, opt("--px", 900), 1.55)
preview.render(sc, os.path.join(preview.REN, f"tank_{opt('--set', 'a', str)}_{v}{'_ports' if '--ports' in A else ''}.png"), opt("--spp", 96))
print("RENDERED tank", flush=True)
