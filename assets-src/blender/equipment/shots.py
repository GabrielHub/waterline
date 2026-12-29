"""Catalogue pictures of devices for the pages: whole things, seen from the front right, lit from behind so that
black plastic stands out on dark water. Models that swim in the 3D tank come from their GLB; the rest is built here,
for the picture only. pictures.py trims the renders into public/assets/devices.
run.sh shots [id ...] [--px 1000] [--spp 128]"""
import math
import os
import random
import sys
import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import preview
from geo import *
from look import flat, foam, metal, plastic, plate, rubber, srgb, LOOKS
OUT = os.path.normpath(os.path.join(HERE, "..", "..", "renders", "devices")); os.makedirs(OUT, exist_ok=True)
D = math.degrees


# ------------------------------------------------------------------ materials
def clear(name, tint="#eef6f3", rough=0.03, ior=1.45, tx=1.0):
    if name in bpy.data.materials: return bpy.data.materials[name]
    m = bpy.data.materials.new(name); b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); I = b.inputs
    I["Base Color"].default_value = srgb(tint); I["Roughness"].default_value = rough; I["IOR"].default_value = ior; I["Transmission Weight"].default_value = tx
    return m


def glow(name, color, k=1.0):
    m = clear(name, color, 0.4, tx=0.0); b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Emission Color"].default_value = srgb(color); b.inputs["Emission Strength"].default_value = k; return m


black = lambda: plastic("black", "#26292b", 0.40, wear=0.1, grime=0.0)
grey = lambda: plastic("grey", "#4a5053", 0.42, wear=0.1, grime=0.0)
pale = lambda: plastic("pale", "#c9cdc8", 0.42, wear=0.05, grime=0.0)
white = lambda: plastic("white", "#e8e8e2", 0.38, wear=0.0, grime=0.0)
steel = lambda: metal("steel", "#c4c8c9", 0.26, wear=0.2)
brass = lambda: metal("brass", "#c9a25a", 0.28, wear=0.2)
gum = lambda: rubber("gum", "#1d1f20", 0.6, 0.0)
hose = lambda: clear("hose", "#cfe0dc", 0.22, tx=0.8)
greenhose = lambda: clear("greenhose", "#5f9c8a", 0.2, tx=0.72)
glass = lambda: clear("glass", "#e6f3ee", 0.01, 1.47)
paper = lambda: flat("paper", "#efe8d6", 0.62)
ink = lambda: flat("ink", "#2b3a38", 0.6)


def hue(name, color, rough=0.45): return flat(name, color, rough)


# ------------------------------------------------------------------ small parts
def cord(points, r=0.0028, mat=None, n=60): return tube(spline(points, n), r, mat or gum(), 16)
def disc(p, d, r, h, mat, seg=40): return move(lathe(fillet([(0, 0), (r, 0), (r, h), (0, h)], [0, min(r, h) * .25, min(r, h) * .25, 0], 3), mat, seg), p, along(d))
def panel(c, w, h, mat, d=0.0012, r=0.002): return box(c, (w, d, h), mat, min(r, d * .45), 2)


def label(r, z0, z1, color, name, a=(-160, -20)):
    """A printed sleeve on something round: paper, a band of colour and a round mark. No words, nobody's brand."""
    h = z1 - z0
    lathe([(r, z0), (r, z1)], paper(), 48)
    lathe([(r + .0003, z0 + h * .10), (r + .0003, z0 + h * .44)], hue(name, color), 48)
    lathe([(r + .0003, z0 + h * .88), (r + .0003, z0 + h * .93)], hue(name, color), 48)
    for k in range(3): lathe([(r + .0004, z0 + h * (.54 + k * .08)), (r + .0004, z0 + h * (.56 + k * .08))], ink(), 24, arc=(-125 + k * 6, -70 - k * 9))


def screwcap(z, r, h, mat, n=36):
    lathe(fillet([(0, z), (r, z), (r, z + h), (0, z + h)], [0, h * .06, h * .16, 0], 4), mat, 48)
    for i in range(n):
        a = 2 * math.pi * i / n; move(rib((0, 0, z + h * .44), (.0011, .0011, h * .72), mat), (r * math.cos(a), r * math.sin(a), 0), (0, 0, D(a)))


def bottle(r, h, neck, cap, body, sleeve, sname, capcol=None, x=0, y=0, spout=False):
    have = set(bpy.context.scene.objects)
    z1 = h * .74
    lathe(fillet([(0, 0), (r, 0), (r, z1), (neck, h * .90), (neck, h), (0, h)], [0, r * .18, r * .75, r * .22, 0, 0], 8), body, 56)
    label(r + .0004, h * .10, h * .64, sleeve, sname)
    screwcap(h, neck * 1.18, cap, capcol or white())
    if spout: lathe(fillet([(neck * .9, h + cap), (neck * .32, h + cap * 1.5), (neck * .2, h + cap * 2.4), (0, h + cap * 2.45)], [0, .002, .001, 0], 3), capcol or white(), 24)
    shift(have, (x, y, 0))


def shift(before, t, rot=None):
    for o in list(bpy.context.scene.objects):
        if o not in before and o.type == "MESH": move(o, t, rot)


def heap(n, r, zmax, make, seed=1):
    """Loose things in a pile: they lie flat enough to look settled."""
    rnd = random.Random(seed)
    for i in range(n):
        a, q = rnd.random() * 2 * math.pi, math.sqrt(rnd.random()); z = zmax * (1 - q) * rnd.random() ** .5
        make(rnd, (q * r * math.cos(a), q * r * math.sin(a), z), (rnd.uniform(-26, 26), rnd.uniform(-26, 26), rnd.uniform(0, 360)))


def barb(p, d, r=0.006, L=0.022, mat=None):
    prof = [(0, 0), (r, 0)]
    for k in range(3): prof += [(r, L * (.3 + k * .22)), (r * 1.18, L * (.3 + k * .22)), (r * .94, L * (.5 + k * .22))]
    move(lathe(prof + [(0, L)], mat or black(), 24), p, along(d))


def plugpin(p, d, mat=None):
    for s in (-1, 1): move(tube([(s * .0095, 0, 0), (s * .0095, 0, .018)], .0021, mat or steel(), 12), p, along(d))


def aquarium(w, d, h, t=0.006, trims=False, corner=0.0):
    g = clear("pane", "#dcefe8", 0.0, 1.5); e = clear("edge", "#7fc0ac", 0.25, 1.45, 0.35)
    for s in (-1, 1):
        box((0, s * (d / 2 - t / 2), h / 2), (w, t, h), g, 0.0005, 1); box((s * (w / 2 - t / 2), 0, h / 2), (t, d - 2 * t, h), g, 0.0005, 1)
    box((0, 0, t / 2), (w, d, t), g, 0.0005, 1)
    q = .0022
    for s in (-1, 1):
        box((0, s * (d / 2 - t / 2), h), (w, t, q), e, 0, 1); box((s * (w / 2 - t / 2), 0, h), (t, d, q), e, 0, 1)
        for u in (-1, 1): box((s * (w / 2 - q / 2), u * (d / 2 - q / 2), h / 2), (q, q, h), e, 0, 1)
    sand = plate_sand(); box((0, 0, t + .012), (w - 2 * t - .001, d - 2 * t - .001, .024), sand, 0.002, 2)
    if trims:
        for z in (0.010, h - .008):
            for s in (-1, 1): box((0, s * d / 2, z), (w + .008, .010, .026), black(), 0.003, 3); box((s * w / 2, 0, z), (.010, d + .008, .026), black(), 0.003, 3)


def plate_sand():
    from look import sinter
    return LOOKS["sand"]["g"].m if "sand" in LOOKS else sinter("sand", "#a98f66", "#d9c79c", 0.0016, 0.0005, 0.0)


# ------------------------------------------------------------------ filters
def canister():
    b = plastic("can", "#2c3032", 0.40, wear=0.1, grime=0.0); w = .205; n = 8
    S = lambda k, z, r=.045: (rr(w * k, w * k, r * k, n), z)
    loft([S(.90, 0), S(.94, .006), S(.95, .02), S(.955, .19), S(.975, .20), S(.975, .206), S(.955, .216), S(.97, .245), S(1.02, .252), S(1.02, .262)], b)
    top = grey()
    loft([S(1.03, .263), S(1.05, .270), S(1.05, .300), S(1.0, .324), S(.86, .338), S(.6, .345)], top)
    for i in range(9): box((-.052 + i * .013, -w * .487, .105), (.0045, .006, .15), b, .002, 2)
    for s in (-1, 1):
        box((s * w * .52, 0, .262), (.014, .052, .070), hue("clip", "#d9dcd6", .4), .005, 3)
        box((s * .034, -.052 * 0, .362), (.036, .052, .040), top, .007, 3)
        tube(fillet([(s * .034, 0, .375), (s * .034, 0, .412), (s * .052, .02, .425)], [0, .012, 0], 6), .0098, top, 26)
        tube(spline([(s * .034, 0, .405), (s * .036, .004, .47), (s * .10, .05, .56), (s * .20, .10, .50), (s * .235, .10, .30), (s * .21, .06, .10), (s * .17, .04, .012)], 80), .0092, greenhose(), 26)
    lathe(fillet([(0, .345), (.020, .345), (.020, .357), (0, .360)], [0, 0, .003, 0], 3), hue("button", "#c0452f", .4), 40)
    panel((0, -w * .53, .288), .062, .014, hue("badge", "#d6dad4", .4), .003)


def sump():
    aquarium(.60, .28, .30, .006)
    p = clear("baffle", "#d5ebe3", .02, 1.5); z = .012
    for x, h in ((-.17, .24), (-.06, .20), (.05, .24)): box((x, 0, h / 2 + .01), (.005, .262, h), p, .0005, 1)
    f = foam("blue", "#3f7f96", 0.003, 0.3, 0.0); box((-.115, 0, .115), (.095, .25, .18), f, .006, 2)
    sock = hue("sock", "#e9e7dc", .9)
    for y in (-.06,): lathe(fillet([(0, .07), (.045, .07), (.050, .28), (.056, .285), (.056, .292), (.050, .292)], [0, .03, 0, 0, 0, 0], 5), sock, 40, c=(-.235, y, 0))
    b = black(); box((.17, 0, .075), (.10, .075, .085), b, .012, 4); barb((.17, 0, .115), (0, 0, 1), .010, .03, b)
    tube(fillet([(.17, 0, .135), (.17, 0, .43), (.27, 0, .43)], [0, .025, 0], 8), .0115, white(), 28)
    r = random.Random(3); m = black()
    for i in range(26): lathe([(0, -.011), (.010, -.011), (.012, 0), (.010, .011), (0, .011)], m, 12, c=(-.005 + r.uniform(-.045, .045), r.uniform(-.115, .115), .05 + r.random() * .05))


def undergravel():
    b = grey(); w, d = .40, .26
    box((0, 0, .022), (w, d, .006), b, .002, 2)
    for i in range(26):
        for j in range(9): box((-w / 2 + .018 + i * .0146, -d / 2 + .02 + j * .0275, .026), (.0036, .019, .003), black(), .001, 1)
    for x in np.linspace(-.18, .18, 7): box((x, 0, .010), (.006, d - .01, .020), b, .001, 1)
    for x in (-.155, .155):
        lathe(fillet([(0, .024), (.023, .024), (.023, .036), (.0175, .044), (0, .044)], [0, .002, .003, 0, 0], 3), b, 40, c=(x, .085, 0))
        tube([(x, .085, .04), (x, .085, .30)], .0145, clear("lift", "#dcefe9", .05), 32)
        tube(fillet([(x, .085, .295), (x, .085, .335), (x, .030, .345)], [0, .02, 0], 7), .0168, b, 32); tube([(x, .085, .06), (x, .085, .40)], .0026, hose(), 12)


def media_bag():
    """A flat pouch of fine mesh, tied at the top, full of small beads that show through."""
    r = random.Random(1); beads = [hue("beads", "#ead9b0", .4), hue("beads2", "#d9bf86", .4)]; have = set(bpy.context.scene.objects)
    W, H = .062, .080; half = lambda x, z: .020 * max(0.0, 1 - abs(x / W) ** 3 - abs(z / H) ** 3) ** .55
    for i in range(1500):
        x, z = r.uniform(-W, W), r.uniform(-H, H * .86); q = half(x, z)
        if q < .004: continue
        k = r.uniform(.0021, .0030); lathe([(0, -k), (k * .8, -k * .7), (k, 0), (k * .8, k * .7), (0, k)], beads[i % 2], 8, c=(x, -q * r.uniform(.86, 1.0), z))
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=32, radius=1)
    for v in bm.verts: v.co = (math.copysign(abs(v.co.x) ** .7, v.co.x) * W * .93, v.co.y * .013, math.copysign(abs(v.co.z) ** .7, v.co.z) * H * .90)
    bm_obj(bm, hue("beads3", "#b3945c", .8))
    net = hue("mesh", "#f4f6f1", .8); P = lambda x, z: (x, -half(x, z) - .0034, z)
    for u in np.arange(-W * .94, W * .95, .0052):
        L = H * max(0.0, 1 - abs(u / W) ** 3) ** (1 / 3); tube([P(u, z) for z in np.linspace(-L, L, 24)], .00042, net, 6, None, None)
    for v in np.arange(-H * .94, H * .95, .0052):
        L = W * max(0.0, 1 - abs(v / H) ** 3) ** (1 / 3); tube([P(x, v) for x in np.linspace(-L, L, 24)], .00042, net, 6, None, None)
    rim = [(W * math.copysign(abs(math.cos(a)) ** .67, math.cos(a)), -.002, H * math.copysign(abs(math.sin(a)) ** .67, math.sin(a))) for a in np.linspace(0, 2 * math.pi, 90)]; tube(rim, .0021, net, 12)
    for q in range(9): x = -.016 + q * .004; tube(spline([(x * 1.9, -.006, H * .93), (x * .55, -.003, H + .010), (x * 1.5, -.002, H + .030)], 14), .0016, net, 8)
    blue = hue("string", "#3f7f96", .8); ring((0, -.003, H + .010), (0, 0, 1), .0112, .0022, blue, 30, 8); cord([(.010, -.010, H + .010), (.034, -.014, H + .002), (.044, -.022, H - .030), (.060, -.026, H - .045)], .0016, blue); shift(have, (0, 0, H), (-16, 0, -4))
    for i in range(60): a = r.random() * 6.3; q = r.random() ** .6 * .030; lathe([(0, 0), (.0022, .0008), (.0029, .0028), (.0022, .0048), (0, .0056)], beads[i % 2], 10, c=(.066 + q * math.cos(a), -.052 + q * math.sin(a), 0))


# ------------------------------------------------------------------ warmth and cold
def inline_heater():
    b = black(); lathe(fillet([(0, 0), (.030, 0), (.030, .30), (0, .30)], [0, .006, .006, 0], 5), b, 48)
    for z in (.03, .27): lathe(fillet([(.030, z - .012), (.0335, z - .012), (.0335, z + .012), (.030, z + .012)], [0, .002, .002, 0], 3), grey(), 48)
    for z, s in ((.055, -1), (.245, -1)): barb((0, s * .028, z), (0, s, 0), .0105, .038, b)
    lathe(fillet([(0, .30), (.026, .30), (.026, .338), (0, .346)], [0, 0, .006, 0], 5), grey(), 48); lathe(fillet([(0, .346), (.017, .346), (.015, .362), (0, .363)], [0, 0, .003, 0], 4), hue("dial", "#c0452f", .4), 40)
    lathe([(.0304, .10), (.0304, .20)], hue("scale", "#d6dad4", .5), 24, arc=(-110, -70)); lathe([(.0308, .118), (.0308, .182)], glow("amber", "#e88b3a", .6), 8, arc=(-93, -87))
    cord([(.012, .01, .345), (.05, .03, .38), (.09, .03, .30), (.085, .0, .15), (.11, -.02, .02)])


def titanium_heater():
    t = metal("titan", "#9ba0a2", 0.34, brush=(1, 1, 40), wear=0.2); lathe(fillet([(0, 0), (.0135, 0), (.0135, .27), (0, .27)], [0, .010, 0, 0], 6), t, 40)
    lathe(fillet([(0, .268), (.017, .268), (.017, .330), (.010, .340), (0, .340)], [0, .002, .005, .002, 0], 4), black(), 40)
    for z in (.07, .22):
        box((0, .012, z), (.034, .016, .014), black(), .003, 3); move(suction_cup(clear("cup", "#cfd8d4", .3, 1.41, .8), .034), (0, .022, z), (0, 0, 180))
    cord([(0, 0, .338), (.004, .0, .37), (.05, .0, .40), (.085, -.01, .33), (.075, -.02, .12), (.10, -.03, .01)])


def controller():
    b = black(); box((0, 0, .075), (.150, .034, .125), b, .012, 5); panel((0, -.0172, .100), .118, .050, hue("screen", "#0d1615", .15), .003)
    seg = glow("red", "#ff5a3c", 2.2); g = glow("green", "#6fe08a", 1.8)
    for x, digits in ((-.026, "255"), (.030, "250")):
        for i, ch in enumerate(digits): digit(ch, x - .017 + i * .0155, -.0196, .100, .010, .020, seg if x < 0 else g)
    for i in range(3): disc((-.036 + i * .036, -.017, .050), (0, -1, 0), .0075, .004, grey(), 28)
    cord([(-.05, 0, .014), (-.052, .0, -.02), (-.11, -.02, -.035), (-.13, -.06, -.02), (-.09, -.10, -.03)], .0030)
    lathe(fillet([(0, 0), (.0045, 0), (.0045, .040), (0, .040)], [0, .004, .001, 0], 4), steel(), 24, c=(0, 0, 0)).data.transform(Matrix.Translation((-.092, -.100, -.030)) @ euler((0, 90, -8)))
    for s, x in ((1, .035), (-1, .085)):
        cord([(x * .6, 0, .014), (x * .9, .0, -.03), (x * 1.2, -.02, -.055)], .0036); box((x * 1.35, -.035, -.055), (.044, .055, .034), pale(), .008, 4)
        for q in (-1, 1): disc((x * 1.35 + q * .008, -.0625, -.055), (0, -1, 0), .003, .0004, ink(), 16)


SEG = {"0": "abcdef", "1": "bc", "2": "abged", "5": "afgcd", "7": "abc", "8": "abcdefg", "6": "afgedc", "4": "fgbc"}


def digit(ch, x, y, z, w, h, mat):
    P = {"a": (0, .5, 1), "g": (0, 0, 1), "d": (0, -.5, 1), "f": (-.5, .25, 0), "b": (.5, .25, 0), "e": (-.5, -.25, 0), "c": (.5, -.25, 0)}
    for s in SEG[ch]:
        px, pz, flatly = P[s]; box((x + px * w, y, z + pz * h), (w * .8, .0008, .0022) if flatly else (.0022, .0008, h * .42), mat, 0, 1)


def chiller():
    b = plastic("chill", "#3a4043", 0.45, wear=0.1, grime=0.0); box((0, 0, .20), (.30, .40, .38), b, .018, 5); box((0, -.201, .19), (.25, .006, .27), black(), .003, 2)
    for i in range(20): box((0, -.206, .072 + i * .0128), (.236, .006, .0050), grey(), .001, 1)
    box((0, -.150, .392), (.26, .09, .010), grey(), .004, 3); panel((-.03, -.2025, .355), .10, .034, hue("screen", "#0d1615", .15), .003)
    for i, ch in enumerate("240"): digit(ch, -.052 + i * .020, -.2045, .355, .011, .020, glow("blue", "#7fd4ff", 2))
    for i in range(3): disc((.05 + i * .022, -.202, .355), (0, -1, 0), .006, .003, pale(), 24)
    for x in (-.07, .07): barb((x, .02, .39), (0, 0, 1), .0125, .045, black()); tube([(x, .02, .386), (x, .02, .40)], .019, grey(), 30)
    for x in (-.12, .12):
        for y in (-.16, .16): disc((x, y, 0), (0, 0, 1), .018, .014, gum(), 24)


def fan():
    b = black()
    for x in (-.062, .062):
        ring((x, 0, .10), (0, -1, 0), .054, .0048, b, 56, 10); ring((x, .02, .10), (0, -1, 0), .054, .0048, b, 56, 10)
        for i in range(24): a = i * math.pi / 12; box((x + .054 * math.cos(a), .010, .10 + .054 * math.sin(a)), (.004, .022, .004), b, .001, 1)
        for R in (.018, .030, .042): ring((x, -.003, .10), (0, -1, 0), R, .0010, grey(), 44, 6)
        for i in range(6): a = i * math.pi / 3; tube([(x, -.003, .10), (x + .053 * math.cos(a), -.003, .10 + .053 * math.sin(a))], .0010, grey(), 8)
        disc((x, .004, .10), (0, -1, 0), .015, .012, grey(), 32)
        for i in range(7):
            a = i * 2 * math.pi / 7; m = move(box((.031, 0, 0), (.036, .0014, .022), pale(), .0006, 1), (0, 0, 0), (38, 0, 0)); move(m, (x, .010, .10), (0, D(a), 0))
    box((0, .034, .055), (.17, .020, .020), b, .006, 3); box((0, .034, .020), (.030, .030, .070), b, .006, 3); box((0, .052, .000), (.030, .006, .060), b, .002, 2); disc((0, .016, .006), (0, -1, 0), .010, .012, grey(), 28)
    cord([(.08, .036, .052), (.12, .05, .03), (.15, .03, -.01), (.13, -.01, -.03), (.17, -.04, -.03)], .0022)


# ------------------------------------------------------------------ light, air, gas
def clip_light():
    b = black(); prism(rr(.15, .072, .018, 8), .215, .229, b, .004, 4); prism(rr(.135, .058, .012, 8), .2125, .2160, glow("leds", "#fff3dc", 3.2), .0006, 1)
    tube(spline([(0, .030, .222), (0, .070, .222), (0, .098, .190), (0, .086, .13), (0, .078, .075), (0, .070, .045)], 60), .0055, metal("goose", "#6a6f72", .38, brush=(1, 1, .2)), 20)
    box((0, .070, .030), (.036, .052, .012), b, .004, 3); box((0, .092, .000), (.036, .010, .066), b, .004, 3); box((0, .070, -.032), (.036, .052, .010), b, .004, 3)
    tube([(0, .060, -.060), (0, .060, .002)], .0032, steel(), 16); disc((0, .060, -.066), (0, 0, 1), .011, .012, grey(), 24); disc((0, .060, .001), (0, 0, 1), .010, .005, gum(), 24)
    cord([(0, .098, .02), (.02, .115, -.01), (.06, .11, -.045), (.09, .07, -.066)], .0022)


def hood():
    b = black(); w, d = .52, .26
    loft([(rr(w, d, .02, 6), 0), (rr(w, d, .02, 6), .024), (rr(w * .985, d * .97, .02, 6), .030), (rr(w * .90, d * .62, .02, 6), .066, (0, .03)), (rr(w * .86, d * .54, .016, 6), .070, (0, .03))], b, cap0=False)
    prism(rr(w * .9, .070, .008, 5), .004, .010, glow("leds", "#fff3dc", 2.6), .0006, 1); box((0, -.102, .046), (.11, .038, .008), grey(), .003, 3)
    for i in range(12): box((-.13 + i * .024, .045, .0715), (.012, .060, .003), grey(), .001, 1)
    disc((.19, .02, .070), (0, 0, 1), .010, .005, hue("dial", "#c0452f", .4), 28); cord([(-.23, .10, .05), (-.27, .13, .03), (-.29, .10, -.002), (-.25, .03, -.004)], .0026)


def air_pump():
    b = plastic("pump", "#33383a", 0.42, wear=0.1, grime=0.0); S = lambda k, z, x=0: (rr(.135 * k, .085 * k ** .8, .036 * k, 9), z, (x, 0))
    loft([S(.92, .010), S(1, .016), S(1, .040), S(.97, .052), S(.86, .068), S(.62, .078), S(.3, .081)], b)
    for i in range(5): tube([(-.030 + i * .015, -.018, .0810), (-.030 + i * .015, .018, .0810)], .0026, grey(), 10)
    prism(rr(.1362, .0862, .036, 9), .0275, .0295, ink(), .0004, 1)
    disc((.036, -.036, .040), (0.25, -1, .25), .011, .008, pale(), 30)
    for x in (-.044, .044):
        for y in (-.026, .026): lathe(fillet([(0, 0), (.011, 0), (.009, .013), (0, .013)], [0, .002, .002, 0], 3), gum(), 24, c=(x, y, 0))
    for s in (-1,): barb((-.064, s * .012, .040), (-1, -.1, 0), .0030, .015, white()); tube(spline([(-.070, -.013, .040), (-.10, -.016, .042), (-.125, -.05, .02), (-.09, -.085, .004), (-.02, -.075, .003), (.02, -.10, .003)], 80), .0032, hose(), 16)
    cord([(.066, .012, .035), (.10, .02, .03), (.13, -.01, .006), (.12, -.06, .003)], .0025)


def regulator(z, k=1.0):
    n = brass(); s = steel()
    lathe(fillet([(0, z), (.012, z), (.012, z + .030), (0, z + .030)], [0, .002, .002, 0], 3), n, 32); move(lathe(fillet([(0, 0), (.015, 0), (.015, .034), (0, .034)], [0, .002, .002, 0], 3), n, 6), (0, -.004, z + .015), (90, 0, 0))
    box((0, -.045, z + .015), (.036, .034, .034), s, .006, 4); move(lathe(fillet([(0, 0), (.017, 0), (.015, .034), (0, .036)], [0, 0, .003, 0], 3), black(), 36), (0, -.060, z + .015), (90, 0, 0))
    for sx, a in ((-1, -50), (1, 30)):
        tube([(sx * .014, -.045, z + .020), (sx * .034, -.045, z + .036)], .0045, n, 20); c = (sx * .046, -.050, z + .050)
        disc((c[0], c[1] + .010, c[2]), (0, -1, 0), .0245, .016, s, 48); disc((c[0], c[1] - .0062, c[2]), (0, -1, 0), .0215, .0006, paper(), 48)
        for i in range(9): t = math.radians(-130 + i * 32.5); box((c[0] + .0172 * math.sin(t), c[1] - .0072, c[2] + .0172 * math.cos(t)), (.0011, .0006, .0011), ink(), 0, 1)
        t = math.radians(a); tube([(c[0], c[1] - .0078, c[2]), (c[0] + .015 * math.sin(t), c[1] - .0078, c[2] + .015 * math.cos(t))], .0007, hue("needle", "#c0452f", .4), 8); disc((c[0], c[1] - .0065, c[2]), (0, -1, 0), .0022, .002, ink(), 16)
    box((.034, -.045, z - .004), (.026, .026, .040), black(), .004, 3); tube(spline([(.034, -.045, z - .022), (.034, -.047, z - .05), (.066, -.06, z - .10), (.085, -.05, z - .20), (.075, -.05, .03)], 60), .0028, hose(), 14)


def co2_cylinder():
    b = metal("cyl", "#7d8785", 0.42, wear=0.1, metallic=0.35); lathe(fillet([(0, 0), (.054, 0), (.054, .255), (.018, .305), (.018, .318), (0, .318)], [0, .012, .045, .012, 0, 0], 10), b, 64)
    label(.0546, .07, .19, "#3f7f96", "gasband"); lathe(fillet([(0, .316), (.016, .316), (.014, .350), (0, .350)], [0, .002, .002, 0], 3), brass(), 32)
    lathe(fillet([(0, .372), (.010, .350), (.010, .372), (.021, .374), (.021, .386), (0, .388)], [0, 0, 0, .003, .003, 0], 3), black(), 10); regulator(.325)


def co2_bottles():
    p = clear("pet", "#e2efe9", .04, 1.4); liquid = {-.055: ("#d9cfa6", .13), .055: ("#cfe3df", .10)}
    for x in (-.055, .055):
        lathe(fillet([(0, .004), (.030, 0), (.043, .010), (.043, .165), (.014, .225), (.014, .245), (0, .245)], [0, .004, .006, .045, .010, 0, 0], 8), p, 56, c=(x, 0, 0))
        c, h = liquid[x]; lathe([(0, .006), (.0405, .012), (.0405, h), (0, h)], clear(f"mix{x}", c, .12, 1.33, .35), 48, c=(x, 0, 0)); lathe(fillet([(0, .240), (.0175, .240), (.0175, .262), (0, .264)], [0, .001, .003, 0], 3), hue("capgreen", "#2f6f62", .4), 40, c=(x, 0, 0)); barb((x, 0, .262), (0, 0, 1), .003, .012, steel())
    tube(spline([(-.055, 0, .272), (-.055, 0, .30), (-.02, 0, .335), (.03, 0, .325), (.055, 0, .295), (.055, 0, .272)], 60), .0027, hose(), 14)
    g = steel(); box((.062, -.004, .292), (.018, .016, .016), g, .003, 3); disc((.066, -.018, .300), (0, -1, 0), .015, .008, g, 36); disc((.066, -.0262, .300), (0, -1, 0), .0130, .0005, paper(), 36)
    tube(spline([(.071, 0, .292), (.10, 0, .30), (.125, -.01, .22), (.115, -.03, .05), (.14, -.05, .006)], 60), .0027, hose(), 14)


def co2_cartridge():
    t = metal("tin", "#b9c2bf", .34, wear=0.1, metallic=0.8); lathe(fillet([(0, 0), (.033, 0), (.033, .150), (.013, .172), (.011, .180), (0, .180)], [0, .006, .020, .006, 0, 0], 8), t, 56); label(.0334, .022, .118, "#2f6f62", "capgreen2")
    lathe(fillet([(0, .176), (.016, .176), (.016, .205), (0, .207)], [0, .002, .003, 0], 3), black(), 40); lathe(fillet([(0, .205), (.011, .205), (.010, .225), (0, .226)], [0, 0, .003, 0], 3), hue("dial", "#c0452f", .4), 12)
    barb((.014, 0, .192), (1, 0, 0), .003, .014, steel()); tube(spline([(.025, 0, .192), (.05, 0, .19), (.075, -.01, .13), (.07, -.03, .03), (.055, -.045, .006)], 60), .0027, hose(), 14)
    for x, y in ((.085, -.055), (.118, -.040)): lathe(fillet([(0, 0), (.011, 0), (.011, .050), (.004, .062), (.004, .070), (0, .070)], [0, .010, .010, .003, 0, 0], 6), steel(), 36, c=(x, y, 0))


# ------------------------------------------------------------------ tanks and stands
def tank_glass(): aquarium(.60, .30, .36, .006, True)
def tank_rimless(): aquarium(.60, .34, .36, .009)


def tank_kit():
    aquarium(.42, .26, .30, .005, True); b = black(); loft([(rr(.43, .27, .012, 5), .300), (rr(.43, .27, .012, 5), .318), (rr(.40, .20, .012, 5), .352, (0, .02))], b)
    box((0, -.100, .330), (.09, .035, .006), grey(), .002, 2); prism(rr(.36, .06, .006, 4), .292, .299, glow("leds", "#fff3dc", 2.2), .0005, 1); box((.155, .085, .17), (.075, .055, .22), b, .006, 3)


def stand_open():
    b = plastic("frame", "#303537", .5, wear=0.1, grime=0.0); w, d, h, t = .62, .32, .72, .026
    for x in (-1, 1):
        for y in (-1, 1): box((x * (w - t) / 2, y * (d - t) / 2, h / 2), (t, t, h), b, .002, 2); disc((x * (w - t) / 2, y * (d - t) / 2, -.012), (0, 0, 1), .015, .012, gum(), 20)
    for z in (.10, h - t / 2):
        for y in (-1, 1): box((0, y * (d - t) / 2, z), (w, t, t), b, .002, 2)
        for x in (-1, 1): box((x * (w - t) / 2, 0, z), (t, d, t), b, .002, 2)
    board = plate("oak", "oak", .6, 0) if os.path.exists(os.path.join(HERE, "..", "..", "plates", "materials", "oak.png")) else hue("oak", "#a87f52", .55)
    box((0, 0, h + .009), (w + .012, d + .012, .018), board, .002, 2); box((0, 0, .10 + t / 2 + .006), (w - .02, d - .02, .012), board, .002, 2)


def stand_cabinet():
    c = hue("cab", "#d5d3c8", .5); w, d, h = .62, .34, .72; box((0, .004, h / 2 + .04), (w, d - .02, h), c, .003, 3); box((0, 0, h + .052), (w + .006, d + .006, .022), hue("cabtop", "#3a4143", .45), .003, 3); box((0, .02, .02), (w - .05, d - .07, .04), black(), .002, 2)
    for s in (-1, 1): box((s * w / 4, -d / 2 + .002, h / 2 + .04), (w / 2 - .006, .020, h - .008), c, .003, 3); tube(fillet([(s * .030, -d / 2 - .008, .46), (s * .030, -d / 2 - .030, .46), (s * .030, -d / 2 - .030, .60), (s * .030, -d / 2 - .008, .60)], [0, .008, .008, 0], 5), .0048, steel(), 16)


# ------------------------------------------------------------------ tests and water
def test_kit():
    cols = (("#c8a43a", "t1"), ("#b0483a", "t2"), ("#3f7f96", "t3"), ("#5c8a4c", "t4")); cap = white()
    for i, (c, n) in enumerate(cols):
        x = -.022 + i * .031; lathe(fillet([(0, 0), (.0125, 0), (.0125, .046), (.006, .056), (.006, .060), (0, .060)], [0, .002, .008, .002, 0, 0], 5), white(), 36, c=(x, .012, 0))
        lathe([(.0127, .010), (.0127, .036)], hue(n, c), 36, c=(x, .012, 0)); lathe(fillet([(0, .058), (.0078, .058), (.0055, .082), (.002, .092), (0, .092)], [0, .001, .002, .001, 0], 3), hue(n, c), 24, c=(x, .012, 0))
    for i, c in enumerate(("#e8c33e", "#7cc0a0")):
        x = .112 + i * .026; lathe(fillet([(.0082, .088), (.0082, .004), (0, 0)], [0, .006, 0], 6)[::-1], clear("tubeglass", "#e8f4f0", .01, 1.47), 32, c=(x, -.006, 0)); lathe([(0, .0025), (.0062, .007), (.0072, .012), (.0072, .056), (0, .056)], clear(f"sample{i}", c, .08, 1.33, .45), 32, c=(x, -.006, 0)); lathe(fillet([(0, .086), (.0098, .086), (.0098, .100), (0, .101)], [0, .001, .002, 0], 3), white(), 30, c=(x, -.006, 0))
    card(-.112, -.004, 5, .115)


def card(x, y, n, w=.13):
    """A colour chart, leaning back a little."""
    have = set(bpy.context.scene.objects); box((0, 0, .032), (w, .0012, .064), paper(), .0005, 1); ramps = (("#f0dc6a", "#6fa86a"), ("#f3e3cf", "#c0482f"), ("#e6d38a", "#2f7f86"))
    for j, (a, b) in enumerate(ramps):
        A, B = [int(a[k:k + 2], 16) for k in (1, 3, 5)], [int(b[k:k + 2], 16) for k in (1, 3, 5)]
        for i in range(n): t = i / (n - 1); c = "#" + "".join(f"{round(p + (q - p) * t):02x}" for p, q in zip(A, B)); box((-w * .38 + i * w * .76 / (n - 1), -.0009, .014 + j * .0185), (w * .76 / n * .8, .0008, .013), hue(f"chip{j}{i}", c), 0, 1)
    shift(have, (x, y, 0), (-22, 0, 0))


def test_strips():
    lathe(fillet([(0, 0), (.0165, 0), (.0165, .080), (0, .080)], [0, .003, 0, 0], 4), white(), 48); label(.0169, .012, .066, "#3f7f96", "gasband"); lathe(fillet([(0, .080), (.0178, .080), (.0178, .094), (0, .095)], [0, .001, .003, 0], 3), hue("t3", "#3f7f96"), 48)
    for k, (x, y, r) in enumerate(((.040, -.040, 24), (.066, -.044, 4))):
        have = set(bpy.context.scene.objects); box((0, 0, .001), (.0065, .085, .0008), white(), 0, 1)
        for i, c in enumerate(("#e7cf72", "#d9836a", "#8fb8a0", "#e5b7a8", "#6f9ec0")): box((0, -.036 + i * .0105, .0017), (.0062, .0072, .0008), hue(f"pad{i}", c, .8), 0, 1)
        shift(have, (x, y, .0015 * k), (0, 0, r))
    card(-.075, .0, 5, .085)


def meter():
    y = plastic("pen", "#e0b13c", .42, wear=0.0, grime=0.0); S = lambda w, d, z: (rr(w, d, min(w, d) * .42, 7), z)
    loft([S(.026, .016, .030), S(.032, .020, .040), S(.034, .021, .085), S(.034, .021, .140), S(.030, .018, .152), S(.020, .012, .156)], y); loft([S(.022, .013, 0), S(.025, .0155, .004), S(.0265, .0165, .031)], clear("cover", "#d9e6e2", .12, 1.45, .7))
    panel((0, -.0104, .118), .024, .022, hue("lcd", "#b9c7b2", .2), .0014)
    for i, ch in enumerate("72"): digit(ch, -.0040 + i * .0084, -.0114, .118, .0046, .0110, ink())
    box((0, -.0116, .1127), (.0014, .0006, .0014), ink(), 0, 1); disc((0, -.0102, .094), (0, -1, 0), .0060, .0022, hue("button", "#c0452f", .4), 28)
    for s in (-1, 1):
        for i in range(5): box((s * .0166, 0, .055 + i * .007), (.0016, .012, .0026), black(), .0007, 1)


def badge():
    move(suction_cup(clear("cup", "#cfd8d4", .3, 1.41, .8), .036), (0, .024, 0), (0, 0, 180)); disc((0, .010, 0), (0, -1, 0), .034, .008, white(), 64)
    for i, c in enumerate(("#e9c94c", "#9fbf63", "#5d9c7a", "#3d7a8c")):
        a0 = 90 + 45 + i * 67.5; move(lathe([(.019, .0), (.031, .0)], hue(f"ring{i}", c), 16, arc=(a0 + 2, a0 + 64)), (0, .0012, 0), (90, 0, 0))
    disc((0, .0018, 0), (0, -1, 0), .015, .0016, hue("ring0", "#e9c94c"), 48)


def dose_bottle(): bottle(.036, .165, .015, .026, plastic("hdpe", "#dfe4df", .4, wear=0, grime=0), "#2f7f86", "teal", hue("teal", "#2f7f86"))


def tub(z, r, body, sleeve, sname, lidmat):
    lathe(fillet([(0, 0), (r, 0), (r, z), (0, z)], [0, .004, 0, 0], 4), body, 64); label(r + .0004, z * .12, z * .86, sleeve, sname); lathe(fillet([(0, z), (r * 1.05, z), (r * 1.05, z + .014), (0, z + .015)], [0, .001, .003, 0], 4), lidmat, 64)


def powder_tub():
    tub(.085, .043, white(), "#7a5c8e", "violet", hue("violet", "#7a5c8e")); p = hue("salt", "#f1efe6", .9)
    lathe(fillet([(0, .0005), (.032, .0005), (.022, .006), (.008, .016), (0, .018)], [0, .002, .01, .01, 0], 5), p, 40, c=(.066, -.050, 0)); have = set(bpy.context.scene.objects)
    lathe([(0, 0), (.011, .001), (.0135, .010), (.0125, .010), (.0102, .002), (0, .0015)], clear("scoop", "#bcd6d8", .1, 1.45, .6), 32); box((.036, 0, .0088), (.048, .007, .0020), clear("scoop"), .0008, 2); shift(have, (.050, -.050, .014), (12, -14, 205))


def ro_unit():
    w = white(); box((0, .035, .28), (.30, .010, .11), pale(), .004, 3); cl = clear("housing", "#d5e6e4", .05, 1.45, .92)
    for i, c in enumerate(("#ece8dc", "#2a2d2f", "#2a2d2f")):
        x = -.095 + i * .095; lathe(fillet([(0, 0), (.034, .004), (.036, .235), (0, .235)], [0, .010, 0, 0], 5), cl, 48, c=(x, 0, 0)); lathe(fillet([(0, .012), (.026, .012), (.026, .225), (0, .225)], [0, .003, .003, 0], 3), hue(f"core{c}", c, .85), 40, c=(x, 0, 0)); lathe(fillet([(0, .232), (.040, .232), (.040, .285), (.026, .295), (0, .295)], [0, .002, .006, .003, 0], 4), w, 48, c=(x, 0, 0))
    m = tube([(-.14, 0, .355), (.14, 0, .355)], .026, w, 48); 
    for s in (-1, 1): tube([(s * .125, 0, .355), (s * .160, 0, .355)], .029, pale(), 48)
    for a, b in ((-.060, -.035), (.035, .060)): tube([(a, 0, .262), (b, 0, .262)], .0055, w, 20)
    tube(spline([(.135, 0, .262), (.175, -.004, .262), (.20, -.004, .31), (.19, 0, .355), (.160, 0, .355)], 40), .0036, hue("bluehose", "#3f7f96", .4), 16); tube(spline([(-.160, 0, .355), (-.20, 0, .35), (-.215, -.02, .22), (-.19, -.05, .05), (-.22, -.07, .004)], 60), .0036, hue("bluehose", "#3f7f96", .4), 16)


# ------------------------------------------------------------------ plant food and fish food
def pump_bottle():
    r, h = .038, .150; lathe(fillet([(0, 0), (r, 0), (r, h * .80), (.015, h), (.015, h + .012), (0, h + .012)], [0, .006, .028, .008, 0, 0], 8), clear("brown", "#6a3f1c", .06, 1.45, .75), 56); label(r + .0004, .016, .100, "#5c8a4c", "leaf")
    lathe(fillet([(0, h + .010), (.018, h + .010), (.018, h + .032), (.008, h + .038), (.008, h + .060), (0, h + .060)], [0, .001, .003, .002, 0, 0], 3), white(), 40); tube([(0, 0, h + .055), (0, 0, h + .082)], .0042, white(), 20)
    tube(fillet([(0, .012, h + .086), (0, -.030, h + .086), (0, -.046, h + .074)], [0, .010, 0], 5), .0062, white(), 24); disc((0, 0, h + .084), (0, 0, 1), .013, .010, white(), 36)


def salt_jar():
    r, h = .038, .090; lathe(fillet([(0, 0), (r, 0), (r, h), (r * .82, h + .010), (0, h + .010)], [0, .008, .010, 0, 0], 6), glass(), 56)
    for k, (z0, z1, c) in enumerate(((.004, .030, "#f3f1e9"), (.030, .052, "#cfdde0"), (.052, .070, "#e6d3a6"))): lathe(fillet([(0, z0), (r * .93, z0), (r * .93, z1), (0, z1 + .002)], [0, .005 if k == 0 else 0, 0, 0], 4), hue(f"salt{k}", c, .9), 48)
    screwcap(h + .008, r * .90, .018, metal("lid", "#b9bfbd", .34, metallic=.8), 48)


def tablets():
    m = hue("clay", "#a5623c", .85); make = lambda rnd, p, rot: move(lathe(fillet([(0, 0), (.0095, 0), (.0095, .0062), (0, .0062)], [0, .0014, .0014, 0], 3), m, 32), p, rot); heap(26, .034, .020, make, 5)
    pack = clear("pack", "#e4efec", .06, 1.45, .92); foil = metal("foil", "#c9cdcb", .32, wear=.6); have = set(bpy.context.scene.objects); box((0, 0, 0), (.105, .066, .0012), foil, 0, 1)
    for i in range(5):
        for j in range(3): c = (-.040 + i * .020, -.020 + j * .020, .0006); lathe(fillet([(.0088, 0), (.0082, .0075), (0, .0078)], [0, .002, 0], 3), pack, 28, c=c); lathe(fillet([(0, 0), (.0066, 0), (.0066, .0056), (0, .0056)], [0, .001, .001, 0], 2), m, 24, c=c)
    shift(have, (.062, .030, .032), (58, 0, -18))


def flakes():
    tub(.078, .040, white(), "#c8703a", "orange", hue("orange", "#c8703a")); cs = [hue(f"fl{i}", c, .7) for i, c in enumerate(("#c0452f", "#d79a3c", "#7f8f3f", "#a5623c"))]

    def make(rnd, p, rot):
        n = 7; o = np.array([(math.cos(a) * rnd.uniform(.0035, .0072), math.sin(a) * rnd.uniform(.0035, .0072)) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]); move(prism(o, 0, .0005, rnd.choice(cs), 0), p, rot)
    have = set(bpy.context.scene.objects); heap(150, .044, .017, make, 2); shift(have, (.072, -.045, .0015))


def grains(name, colors, size, n, spread, top): 
    ms = [hue(f"{name}{i}", c, .75) for i, c in enumerate(colors)]

    def make(rnd, p, rot): s = size * rnd.uniform(.82, 1.15); move(lathe(fillet([(0, -s), (s * .8, -s * .8), (s, 0), (s * .8, s * .8), (0, s)], [0, s * .4, s * .5, s * .4, 0], 3), rnd.choice(ms), 14), (p[0], p[1], p[2] + s), rot)
    heap(n, spread, top, make, 4)


def pellets():
    r, h = .036, .088; c = ("#8a4a2c", "#a5623c", "#6f7a3c"); lathe(fillet([(0, 0), (r, 0), (r, h), (r * .84, h + .008), (0, h + .008)], [0, .006, .008, 0, 0], 6), clear("petjar", "#e8f2ee", .03, 1.42), 56); have = set(bpy.context.scene.objects)
    ms = [hue(f"pel{i}", k, .75) for i, k in enumerate(c)]; rnd = random.Random(7); s = .0030
    for z in np.arange(.006, .060, .0052):
        for a in np.arange(0, 2 * math.pi, .0056 / (r * .9)): lathe([(0, -s), (s * .8, -s * .7), (s, 0), (s * .8, s * .7), (0, s)], rnd.choice(ms), 10, c=((r * .905) * math.cos(a + z * 40), (r * .905) * math.sin(a + z * 40), z + rnd.uniform(-.001, .001)))
    for q in range(150): a, k = rnd.random() * 6.283, math.sqrt(rnd.random()) * r * .9; lathe([(0, -s), (s * .8, -s * .7), (s, 0), (s * .8, s * .7), (0, s)], rnd.choice(ms), 10, c=(k * math.cos(a), k * math.sin(a), .061 + rnd.random() * .003))
    screwcap(h + .006, r * .92, .017, hue("lidteal", "#2f7f86", .4), 48); have = set(bpy.context.scene.objects); grains("pel", c, .0030, 90, .032, .010); shift(have, (.064, -.040, 0))


def wafers():
    cs = [hue(f"wf{i}", c, .8) for i, c in enumerate(("#4c6b3a", "#5f7f45", "#3f5a34"))]; make = lambda rnd, p, rot: move(lathe(fillet([(0, 0), (.0115, 0), (.0115, .0044), (0, .0050)], [0, .0012, .0012, 0], 3), rnd.choice(cs), 36), p, rot); heap(52, .050, .030, make, 6)


def frozen():
    foil = metal("foil", "#c9cdcb", .30, wear=.5); have = set(bpy.context.scene.objects); box((0, 0, .001), (.120, .088, .0016), foil, .0004, 1); ice = hue("frost", "#c65a45", .3); shell = clear("packclear", "#ffffff", .02, 1.2)
    for i in range(5):
        for j in range(3):
            c = (-.046 + i * .023, -.027 + j * .027, .0085)
            if not (i == 4 and j == 0): box(c, (.0165, .0195, .0130), ice, .003, 3)
            box((c[0], c[1], .0088), (.0190, .0225, .0150), shell, .0035, 3)
    shift(have, (0, 0, .022), (24, 0, 0)); have = set(bpy.context.scene.objects)
    for x, y, r in ((.030, -.074, 20), (.056, -.062, -14)): move(box((0, 0, .0075), (.0165, .0195, .0140), clear("frostout", "#d9705c", .3, 1.31, .25), .003, 3), (x, y, 0), (0, 0, r))


def live_jar():
    r, h = .036, .105; lathe(fillet([(0, 0), (r, 0), (r, h), (r * .92, h + .004)], [0, .010, .002, 0], 6), glass(), 56); lathe(fillet([(0, .004), (r * .92, .004), (r * .92, .080), (0, .080)], [0, .008, 0, 0], 5), clear("pondwater", "#cfe2c8", .02, 1.33, .97), 48)
    rnd = random.Random(9); m = hue("daph", "#c98a6a", .6)
    for i in range(70): a, k = rnd.random() * 6.283, math.sqrt(rnd.random()) * r * .84; s = rnd.uniform(.0008, .0015); lathe([(0, -s * 1.4), (s, -s * .4), (s * .9, s * .6), (0, s * 1.6)], m, 10, c=(k * math.cos(a), k * math.sin(a), rnd.uniform(.010, .076)))
    tube([(0, .004, .010), (0, .004, .150)], .0024, clear("lift", "#dcefe9", .05), 14)


# ------------------------------------------------------------------ tools
def tool_set():
    s = steel()
    for i, (x, kind) in enumerate(((-.045, "tweezers"), (0, "scissors"), (.050, "spatula"))):
        have = set(bpy.context.scene.objects)
        if kind == "tweezers":
            for q in (-1, 1): sweep(spline([(0, 0, .27), (q * .006, 0, .24), (q * .010, 0, .16), (q * .004, 0, .06), (q * .0015, 0, 0)], 40), rr(.0075, .0016, .0006, 2), s, up=(0, 1, 0))
        elif kind == "scissors":
            for q in (-1, 1):
                tube(spline([(q * .001, 0, .115), (-q * .002, 0, .09), (-q * .008, 0, .03), (-q * .009, 0, 0)][::1], 30), np.linspace(.0030, .0009, 30), s, 14); tube([(q * .001, 0, .112), (q * .010, 0, .20)], .0028, s, 14); ring((q * .021, 0, .222), (0, 1, 0), .0145, .0028, s, 40, 10)
            disc((0, -.003, .113), (0, -1, 0), .004, .002, s, 24)
        else: tube([(0, 0, .045), (0, 0, .27)], .0028, s, 16); box((0, 0, .022), (.040, .0016, .050), s, .0006, 2)
        shift(have, (x, 0, 0), (0, (-7, 0, 8)[i], 0))


def feeder():
    b = white(); box((0, 0, .050), (.070, .062, .090), b, .010, 5); panel((-.002, -.0315, .066), .042, .022, hue("lcd", "#b9c7b2", .2), .002)
    for i, ch in enumerate("0800"): digit(ch, -.018 + i * .0092 + (.003 if i > 1 else 0), -.0330, .066, .0050, .0112, ink())
    for i in range(3): disc((-.018 + i * .018, -.031, .038), (0, -1, 0), .0052, .003, hue("teal", "#2f7f86"), 24)
    d = clear("drum", "#dbe8e6", .05, 1.45, .9); tube([(.036, 0, .052), (.095, 0, .052)], .034, d, 56); tube([(.034, 0, .052), (.042, 0, .052)], .036, black(), 48); tube([(.092, 0, .052), (.098, 0, .052)], .036, black(), 48); tube([(.044, 0, .044), (.090, 0, .044)], .024, hue("feed", "#a5623c", .9), 40)
    box((0, .0, -.004), (.060, .050, .016), black(), .004, 3); box((0, .032, -.030), (.040, .008, .060), black(), .003, 3)


def breeder():
    a = clear("acryl", "#e2f1ed", .02, 1.49); w, d, h, t = .16, .08, .13, .003; e = clear("edge", "#9fd3c4", .25, 1.45, .4)
    for s in (-1, 1): box((0, s * d / 2, h / 2), (w, t, h), a, .0004, 1); box((s * w / 2, 0, h / 2), (t, d, h), a, .0004, 1); box((0, s * d / 2, h), (w, t, .0016), e, 0, 1); box((s * w / 2, 0, h), (t, d, .0016), e, 0, 1)
    box((0, 0, t / 2), (w, d, t), a, .0004, 1); box((-.012, 0, h * .55), (t, d - .006, h * .86), a, .0004, 1); b = white()
    for i in range(9): box((-.066 + i * .0165, .0, .034), (.0040, .070, .0030), b, .001, 1)
    box((0, d / 2 + .008, h - .006), (w * .8, .016, .006), b, .002, 2); tube(fillet([(.066, .030, .02), (.066, .030, h + .012), (.066, -.004, h + .012), (.066, -.004, h - .012)], [0, .010, .010, 0], 5), .0045, b, 20)


def gfci():
    b = hue("adapter", "#d9583a", .42); box((0, 0, .065), (.060, .042, .112), b, .010, 5); box((0, -.0215, .036), (.040, .003, .040), black(), .004, 3)
    for x, w in ((-.007, .0026), (.007, .0026)): box((x, -.0232, .040), (w, .0010, .010), ink(), 0, 1)
    disc((0, -.0228, .027), (0, -1, 0), .0030, .0006, ink(), 20); box((-.011, -.0225, .092), (.017, .005, .010), black(), .002, 2); box((.011, -.0225, .092), (.017, .005, .010), pale(), .002, 2); disc((0, -.0215, .108), (0, -1, 0), .0028, .0024, glow("green", "#6fe08a", 2), 20)
    for x in (-.0064, .0064): box((x, .031, .072), (.0016, .022, .0064), steel(), .0004, 1)


def gravel_vac():
    tube([(0, 0, .0), (0, 0, .24)], .0245, clear("lift2", "#e0efea", .03), 48, None, None); lathe(fillet([(.0245, .235), (.026, .245), (.010, .285), (.0085, .300), (0, .300)], [0, .003, .010, .003, 0], 5), grey(), 48); ring((0, 0, .001), (0, 0, 1), .0245, .0016, clear("edge", "#9fd3c4", .25, 1.45, .4), 48, 8)
    tube(spline([(0, 0, .295), (.004, 0, .335), (.055, 0, .38), (.115, 0, .33), (.120, -.01, .18), (.085, -.03, .05), (.12, -.07, .012), (.19, -.05, .012), (.20, .01, .012)], 110), .0085, greenhose(), 26); box((.1195, -.006, .23), (.020, .026, .034), grey(), .004, 3)


def timer():
    b = white(); box((0, 0, .055), (.066, .036, .106), b, .010, 5); disc((0, -.017, .064), (0, -1, 0), .0270, .006, pale(), 64); disc((0, -.0225, .064), (0, -1, 0), .0150, .004, b, 48)
    for i in range(48): a = i * math.pi / 24; on = 8 <= i < 28; q = .0225; box((q * math.sin(a), -.0245 if on else -.0262, .064 + q * math.cos(a)), (.0020, .0040, .0020), hue("teal", "#2f7f86") if on else hue("peg", "#c0452f", .4), .0004, 1)
    tube([(0, -.0275, .064), (.010, -.0275, .069)], .0010, ink(), 8); box((0, -.0185, .016), (.030, .003, .018), black(), .003, 2)
    for x in (-.0095, .0095): tube([(x, .016, .066), (x, .038, .066)], .0021, steel(), 14)


def magnet():
    b = black(); f = hue("felt", "#3f7f96", .95); have = set(bpy.context.scene.objects); S = lambda k, z: (rr(.090 * k, .052 * k ** .7, .020, 8), z)
    loft([S(1, 0), S(1, .012), S(.92, .022), S(.60, .026)], b); prism(rr(.084, .046, .017, 7), -.004, .0005, f, .001, 2); tube(fillet([(-.026, 0, .020), (-.022, 0, .044), (.022, 0, .044), (.026, 0, .020)], [0, .012, .012, 0], 6), .0062, grey(), 22); shift(have, (0, 0, .055), (90, 0, 0))
    have = set(bpy.context.scene.objects); loft([S(1, 0), S(1, .012), S(.92, .020), S(.5, .022)], grey()); prism(rr(.084, .046, .017, 7), -.005, .0005, white(), .001, 2); shift(have, (.050, -.075, .006))


def coil(r, z, turns, rad, mat): return tube(np.array([(r * (1 + .10 * math.sin(t * .37)) * math.cos(t), r * (1 + .10 * math.sin(t * .37)) * math.sin(t), rad + z * t / (2 * math.pi * turns) + .002 * math.sin(t * 1.7)) for t in np.linspace(0, 2 * math.pi * turns, 260)]), rad, mat, 20)


def water_hose():
    coil(.090, .052, 5.3, .0075, greenhose()); b = hue("teal", "#2f7f86"); tube([(.075, -.060, .070), (.125, -.095, .070)], .0135, b, 30); tube([(.120, -.0915, .070), (.150, -.1125, .070)], .0165, brass(), 12); lathe(fillet([(0, 0), (.013, 0), (.013, .018), (0, .020)], [0, .002, .003, 0], 3), hue("dial", "#c0452f", .4), 28, c=(.100, -.0775, .080))


def water_pump():
    b = black(); box((0, 0, .045), (.105, .070, .080), b, .012, 5); box((-.054, 0, .042), (.012, .056, .060), grey(), .004, 3)
    for i in range(7): box((-.0605, -.021 + i * .007, .042), (.003, .0032, .050), b, .001, 1)
    barb((.020, 0, .084), (0, 0, 1), .0095, .030, grey()); tube(spline([(.020, 0, .100), (.020, 0, .135), (.06, 0, .175), (.125, -.01, .13), (.13, -.04, .04), (.09, -.10, .011), (.00, -.11, .010), (-.05, -.085, .010)], 100), .0092, greenhose(), 26); cord([(.052, .02, .05), (.09, .03, .04), (.115, .02, .004), (.16, -.02, .004)], .0028)


def lid_mesh():
    w, d = .50, .26; b = black()
    for s in (-1, 1): box((0, s * d / 2, 0), (w + .016, .016, .014), b, .003, 3); box((s * w / 2, 0, 0), (.016, d + .016, .014), b, .003, 3)
    n = metal("net", "#aeb6b4", .35, metallic=.7)
    for x in np.arange(-w / 2 + .010, w / 2, .0085): box((x, 0, 0), (.0010, d, .0010), n, 0, 1)
    for y in np.arange(-d / 2 + .010, d / 2, .0085): box((0, y, 0), (w, .0010, .0010), n, 0, 1)
    for x in (-.17, .17): box((x, -d / 2 - .010, .002), (.030, .012, .020), grey(), .003, 2)


def uv_inline():
    b = black(); tube([(-.17, 0, .075), (.17, 0, .075)], .034, b, 56)
    for s in (-1, 1): tube([(s * .160, 0, .075), (s * .195, 0, .075)], .039, grey(), 48); barb((s * .125, 0, .105), (0, 0, 1), .011, .040, b); box((s * .11, .0, .022), (.022, .066, .044), grey(), .004, 3)
    v = glow("uv", "#5a35e8", 1.5); box((0, -.0325, .078), (.075, .006, .020), v, .003, 3); box((0, -.0338, .078), (.083, .003, .028), black(), .001, 1); box((0, -.0365, .078), (.070, .002, .016), v, .0008, 2); cord([(.195, 0, .075), (.23, 0, .07), (.25, -.03, .02), (.21, -.07, .004)], .0030)


def uv_internal():
    b = black(); box((0, 0, .115), (.066, .058, .210), b, .012, 5)
    for i in range(10): box((0, -.0292, .034 + i * .0098), (.046, .003, .0044), hue("slot", "#0b0d0e", .6), .001, 1)
    v = glow("uv", "#5a35e8", 1.5); box((0, -.0296, .166), (.030, .0024, .030), v, .004, 3); tube(fillet([(0, -.010, .216), (0, -.010, .240), (0, -.055, .244)], [0, .014, 0], 6), .0098, grey(), 26)
    for z in (.06, .17): move(suction_cup(clear("cup", "#cfd8d4", .3, 1.41, .8), .036), (0, .044, z), (0, 0, 180)); disc((0, .028, z), (0, 1, 0), .007, .010, grey(), 20)
    cord([(.018, .010, .216), (.022, .016, .25), (.06, .02, .27), (.08, .02, .20), (.075, .01, .06), (.09, -.02, .0)], .0026)


# id: (how to build or which GLB, azimuth, elevation)
SHOTS = {
    "canister": (canister, 28, 12), "hob-filter": ("hob-filter", 32, 16), "internal-filter": ("internal-filter", 32, 14), "sponge-filter": ("sponge-filter", 28, 14), "matten-filter": ("matten-filter-panel", 34, 12),
    "sump": (sump, 26, 24), "undergravel-filter": (undergravel, 26, 26), "filter-media": (media_bag, 18, 18),
    "heater": ("heater-rod", 20, 10), "heater-inline": (inline_heater, 24, 14), "heater-titanium": (titanium_heater, 26, 12), "temperature-controller": (controller, 22, 14),
    "light-bar": ("led-bar-slim", 38, 20), "light-hood": (hood, 30, 22), "light-clip": (clip_light, 40, 6), "light-pendant": ("pendant-black", 30, 10), "light-pendant-brass": ("pendant-brass", 30, 10), "light-bar-wood": ("led-bar-wood-trim", 38, 20),
    "heater-guarded": ("heater-guarded", 24, 10), "air-stone": ("air-stone", 24, 16), "co2-diffuser": ("co2-diffuser-glass", 18, 10),
    "air-pump": (air_pump, 26, 24), "co2-cylinder": (co2_cylinder, 14, 10), "co2-bottles": (co2_bottles, 18, 12), "co2-cartridge": (co2_cartridge, 20, 14), "drop-checker": ("drop-checker", 14, 10),
    "tank": (tank_glass, 28, 16), "tank-rimless": (tank_rimless, 28, 18), "tank-kit": (tank_kit, 28, 14), "stand": (stand_open, 28, 14), "cabinet": (stand_cabinet, 28, 12),
    "test-kit": (test_kit, 12, 18), "test-strips": (test_strips, 14, 26), "test-meter": (meter, 26, 12), "test-badge": (badge, 28, 10), "thermometer": ("thermometer-glass", 18, 8),
    "bottle": (dose_bottle, 0, 12), "powder": (powder_tub, 10, 22), "ro-unit": (ro_unit, 22, 12), "pump-bottle": (pump_bottle, 62, 12), "salts": (salt_jar, 0, 16), "tablets": (tablets, 14, 26),
    "food-flakes": (flakes, 8, 24), "food-pellets": (pellets, 8, 20), "food-wafers": (wafers, 0, 30), "food-frozen": (frozen, 16, 34), "food-live": (live_jar, 0, 12),
    "tool-set": (tool_set, 10, 6), "feeder": (feeder, 24, 14), "breeder-box": (breeder, 28, 20), "wave-pump": ("wave-pump", 34, 12), "net": ("net", 26, 12), "adapter": (gfci, 30, 12), "gravel-vacuum": (gravel_vac, 14, 14), "timer": (timer, 26, 12), "magnet-cleaner": (magnet, 24, 22), "hose": (water_hose, 20, 34), "water-pump": (water_pump, 26, 20),
    "lid-glass": ("glass-lid", 30, 30), "lid-mesh": (lid_mesh, 30, 30), "chiller": (chiller, 32, 16), "fan": (fan, 26, 10), "uv-inline": (uv_inline, 22, 16), "uv-internal": (uv_internal, 28, 12),
}


def lights(sc, lo, hi, cam, panes):
    """A soft window in front, a lamp above as over a tank, and two tall strips behind that draw the edges of black things."""
    c = (lo + hi) / 2; s = max((hi - lo).length * .62, .02); R = cam.matrix_world.to_3x3(); right, back = R @ Vector((1, 0, 0)), -(R @ Vector((0, 0, 1))); up = Vector((0, 0, 1)); at = lambda x, y, z: c + right * x * s + back * y * s + up * z * s
    preview.world(sc, (0.86, 0.94, 0.95), (0.20, 0.27, 0.27), 0.62)
    preview.light(sc, "top", at(-.2, .1, 2.2), c, s * 2.0, 52 * s * s, (.96, 1, 1), s * 1.2)
    preview.light(sc, "window", at(-1.7, -2.0, .9), c, s * 1.5, 40 * s * s, (1, .98, .94), s * 2.0)
    preview.light(sc, "rim l", at(-1.9, 1.5, .5), c, s * .55, 95 * s * s, (.80, .98, 1.0), s * 2.6)
    preview.light(sc, "rim r", at(1.9, 1.3, .6), c, s * .55, 120 * s * s, (.86, 1.0, .98), s * 2.6)
    for o in sc.objects:   # nobody should see a lamp through the glass, or a white sheet in large panes
        if o.type == "LIGHT": o.visible_transmission = False; o.visible_glossy = not (panes and o.name.startswith("rim"))


def shoot(id, px, spp):
    what, az, el = SHOTS[id]; LOOKS.clear(); sc = preview.reset()
    if isinstance(what, str): preview.load(what, cable=False)
    else: what()
    obs = [o for o in sc.objects if o.type == "MESH"]
    for o in obs:
        for p in o.data.polygons: p.use_smooth = True
        if isinstance(what, str): continue
        finish(o)
    bpy.context.view_layer.update(); lo, hi = preview.bounds(obs); preview.fit_camera(sc, obs, az, el, px, 1.03, 100); bpy.context.view_layer.update(); lights(sc, lo, hi, sc.camera, id in ("tank", "tank-rimless", "tank-kit", "sump", "breeder-box"))
    sc.cycles.film_transparent_glass = True; sc.cycles.film_transparent_roughness = .3; preview.render(sc, os.path.join(OUT, id + ".png"), spp, True); print("SHOT", id, flush=True)


def finish(o):
    """Sharp edges stay sharp, round ones smooth."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(40): e.smooth = False
    bm.to_mesh(o.data); bm.free()


if __name__ == "__main__":
    A = sys.argv[sys.argv.index("--") + 1:]; opt = lambda n, d: int(A[A.index(n) + 1]) if n in A else d
    px, spp = opt("--px", 1000), opt("--spp", 128); skip = {A[i + 1] for i, x in enumerate(A) if x.startswith("--")}
    for id in [x for x in A if not x.startswith("--") and x not in skip] or list(SHOTS):
        try: shoot(id, px, spp)
        except Exception as e:
            import traceback; print("FAILED", id, e, flush=True); traceback.print_exc()
