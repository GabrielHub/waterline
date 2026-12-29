"""Draws the printed markings (RGBA, alpha = ink) used by the equipment models. Run with system Python."""
import math
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "decals"); os.makedirs(OUT, exist_ok=True)
F = "C:/Windows/Fonts/"
def font(n, s): return ImageFont.truetype(F + n, int(s))


class D:
    def __init__(s, w, h, ss=2, bg=(255, 255, 255, 0)):
        s.w, s.h, s.k = w, h, ss; s.im = Image.new("RGBA", (w * ss, h * ss), bg); s.d = ImageDraw.Draw(s.im)

    def text(s, xy, t, size, col=(255, 255, 255, 255), f="bahnschrift.ttf", anchor="mm", rot=0, track=0):
        fo = font(f, size * s.k); x, y = xy[0] * s.k, xy[1] * s.k
        if rot:
            b = fo.getbbox(t, anchor="lt"); T = Image.new("RGBA", (b[2] + 20, b[3] + 20), (*col[:3], 0)); ImageDraw.Draw(T).text((10, 10), t, col, fo, anchor="lt")
            T = T.rotate(rot, expand=True, resample=Image.BICUBIC); s.im.alpha_composite(T, (int(x - T.width / 2), int(y - T.height / 2))); return
        if track:
            W = sum(fo.getlength(c) + track * s.k for c in t) - track * s.k; X = x - (W / 2 if anchor[0] == "m" else 0)
            for c in t: s.d.text((X, y), c, col, fo, anchor="l" + anchor[1]); X += fo.getlength(c) + track * s.k
            return
        s.d.text((x, y), t, col, fo, anchor=anchor)

    def line(s, a, b, w, col=(255, 255, 255, 255)): s.d.line([a[0] * s.k, a[1] * s.k, b[0] * s.k, b[1] * s.k], col, max(1, int(w * s.k)))
    def rect(s, a, b, col, r=0, outline=None, w=0): s.d.rounded_rectangle([a[0] * s.k, a[1] * s.k, b[0] * s.k, b[1] * s.k], r * s.k, col, outline, int(w * s.k))
    def circ(s, c, r, col=None, outline=None, w=0): s.d.ellipse([(c[0] - r) * s.k, (c[1] - r) * s.k, (c[0] + r) * s.k, (c[1] + r) * s.k], col, outline, int(w * s.k))
    def tri(s, pts, col): s.d.polygon([(x * s.k, y * s.k) for x, y in pts], col)

    def save(s, name, wear=0):
        im = s.im.resize((s.w, s.h), Image.LANCZOS)
        # ink colour everywhere, so that filtering never pulls in a dark fringe
        px = im.convert("RGBA"); a = px.getchannel("A"); solid = px.copy()
        for r in (2, 6, 20): solid = Image.alpha_composite(solid.filter(ImageFilter.GaussianBlur(r)), solid)
        rgb = solid.convert("RGB") if a.getextrema()[1] else px.convert("RGB")
        Image.merge("RGBA", (*rgb.split(), a)).save(os.path.join(OUT, name + ".png"))


W = (240, 242, 243, 255)
RED = (214, 52, 38, 255); BLUE = (40, 110, 200, 255); GREEN = (54, 160, 80, 255); BLK = (22, 23, 25, 255)

# Heater dial: temperatures around the collar (270 degrees wide)
d = D(1536, 150)
for i, t in enumerate(range(18, 35)):
    x = 60 + i * (1536 - 120) / 16
    d.line((x, 104 if t % 2 else 88), (x, 140), 5 if t % 2 else 8)
    if t % 2 == 0: d.text((x, 44), str(t), 62, f="bahnschrift.ttf")
d.save("dial_c")

# Heater glass print, one tall panel
d = D(512, 1536)
d.line((20, 130), (492, 130), 7); d.tri([(236, 118), (276, 118), (256, 88)], W)
d.text((256, 176), "MIN. WATER LEVEL", 40, track=1)
d.text((256, 520), "200", 190, track=2); d.text((256, 650), "WATT", 62, track=14)
d.line((120, 716), (392, 716), 4)
d.text((256, 768), "120 V~  60 Hz", 40); d.text((256, 822), "FULLY SUBMERSIBLE", 36, track=1)
d.text((256, 872), "IP68   1.2 m", 36)
for i, t in enumerate(["Unplug before", "removing from water.", "Let it cool for", "15 minutes."]): d.text((256, 980 + i * 42), t, 33, f="arial.ttf")
d.save("heater_print")

d = D(512, 512)
d.line((20, 60), (492, 60), 7); d.tri([(236, 48), (276, 48), (256, 18)], W); d.text((256, 106), "MIN", 44, track=4)
d.text((256, 260), "300 W", 120); d.text((256, 360), "120 V~ 60 Hz", 40); d.text((256, 420), "SUBMERSIBLE", 38, track=3)
d.save("guard_print")

# LED segment readout for the guarded heater
d = D(512, 256, bg=(255, 255, 255, 0)); d.rect((0, 0), (512, 256), (14, 15, 17, 255), 26)
def seg(cx, cy, w, h, on, col):
    t = 17
    S = {"a": ((cx - w / 2 + t * .7, cy - h / 2), (cx + w / 2 - t * .7, cy - h / 2)), "d": ((cx - w / 2 + t * .7, cy + h / 2), (cx + w / 2 - t * .7, cy + h / 2)), "g": ((cx - w / 2 + t * .7, cy), (cx + w / 2 - t * .7, cy)),
         "f": ((cx - w / 2, cy - h / 2 + t * .7), (cx - w / 2, cy - t * .7)), "b": ((cx + w / 2, cy - h / 2 + t * .7), (cx + w / 2, cy - t * .7)), "e": ((cx - w / 2, cy + t * .7), (cx - w / 2, cy + h / 2 - t * .7)), "c": ((cx + w / 2, cy + t * .7), (cx + w / 2, cy + h / 2 - t * .7))}
    for k, (a, b) in S.items(): d.line(a, b, t, col if k in on else (30, 30, 34, 255))
O = (255, 92, 40, 255)
seg(140, 128, 84, 150, "abged", O); seg(280, 128, 84, 150, "acdfg", O); d.circ((372, 62), 13, outline=O, w=7); d.text((430, 128), "C", 150, O)
d.save("readout_25")

# Glass thermometer card: 0 to 40 C, green comfort band, black on white
d = D(256, 2048, bg=(246, 246, 240, 255))
def ty(t): return 1900 - (t - 0) / 40 * 1700
d.rect((0, ty(28)), (256, ty(22)), (150, 214, 150, 255))
for t in range(0, 41):
    big = t % 10 == 0; mid = t % 5 == 0; y = ty(t); w = 6 if mid else 4
    L = 70 if big else 54 if mid else 36
    d.line((0, y), (L, y), w, BLK); d.line((256 - L, y), (256, y), w, BLK)
for t in range(0, 41, 10): d.text((52, ty(t) - 34), str(t), 56, BLK); d.text((206, ty(t) - 34), str(t), 56, BLK)
d.text((206, 110), "°C", 64, BLK); d.text((52, 110), "°C", 64, BLK)
d.save("thermo_scale")

# Small product markings
d = D(1024, 256); d.text((20, 96), "H-300", 128, anchor="lm"); d.text((22, 200), "HANG-ON FILTER   300 L/H", 46, anchor="lm", track=2); d.save("hob_label")
d = D(1024, 160); d.line((0, 40), (1024, 40), 8); d.text((512, 104), "MAX WATER LEVEL", 56, track=6); d.save("max_level")
d = D(512, 512); d.text((256, 200), "IN 450", 110); d.text((256, 300), "450 L/H  6 W", 48); d.save("internal_label")
d = D(512, 512)
d.d.arc([60 * 2, 60 * 2, 452 * 2, 452 * 2], 150, 390, W, 26)
d.text((70, 420), "–", 110); d.text((442, 420), "+", 100); d.save("flow_dial")
d = D(1024, 128); d.text((512, 64), "S90   RGB+W   62 W   6500 K", 56, track=3); d.save("led_label")
d = D(512, 512); d.d.arc([96 * 2, 96 * 2, 416 * 2, 416 * 2], -60, 240, W, 40); d.line((256, 60), (256, 236), 40); d.save("power")
d = D(1024, 256); d.text((512, 100), "FLOW 4000", 128); d.text((512, 206), "4000 L/H   7 W   24 V DC", 50, track=2); d.save("pump_label")
d = D(1024, 128); d.text((512, 64), "SUPER STAINLESS   MADE FOR GLASS", 44, BLK, track=4); d.save("blade_label")
d = D(1024, 256); d.text((512, 128), "tempered 5 mm", 60, (255, 255, 255, 150), track=3); d.save("lid_label")

# Copper side of the heater thermostat board
d = D(420, 2050); C = (176, 104, 58, 255); S = (188, 190, 190, 255)
for pts, w in (([(60, 60), (60, 700), (130, 780), (130, 1500), (70, 1580), (70, 1990)], 34), ([(350, 80), (350, 520), (280, 600), (280, 980)], 30), ([(330, 1060), (330, 1700), (250, 1790), (250, 1980)], 40), ([(200, 300), (200, 640)], 24)):
    for a, b in zip(pts, pts[1:]): d.line(a, b, w, C); d.circ(b, w / 2, C)
for p in ((60, 60), (70, 1990), (350, 80), (280, 980), (330, 1060), (250, 1980), (200, 300), (200, 640), (130, 1200)): d.circ(p, 30, S); d.circ(p, 10, (60, 44, 34, 255))
d.text((215, 1850), "TH-2 R4", 40, (225, 220, 200, 255), rot=90)
d.save("pcb")

# Netting, tileable: 8 x 8 knitted diamond mesh cells with thread shading
import numpy as np
n = 512; c = 12
y, x = np.mgrid[0:n, 0:n] / n * c
def thread(u, wob):
    p = np.abs(((u + wob) % 1) - 0.5)            # 0.5 on the thread
    t = np.clip((p - 0.36) / 0.05, 0, 1); shade = np.clip((p - 0.36) / 0.14, 0, 1); return t, shade
w1 = 0.05 * np.sin(2 * math.pi * y); w2 = 0.05 * np.sin(2 * math.pi * x)
a1, s1 = thread(x, w1); a2, s2 = thread(y, w2)
over = (np.floor(x + 0.5) + np.floor(y + 0.5)) % 2 > 0
al = np.maximum(a1, a2); sh = np.where((a1 > 0) & (a2 > 0), np.where(over, s1, s2), np.maximum(s1, s2))
twist = 0.88 + 0.12 * np.sin(2 * math.pi * (x + y) * 5)
v = (0.42 + 0.58 * sh) * twist
rgb = np.stack([v * 0.93, v * 0.97, v * 0.95], -1)
rgb[al <= 0] = (0.6, 0.63, 0.62)
Image.fromarray((np.dstack([rgb, al]) * 255).clip(0, 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, "netting.png"))
print("decals:", len(os.listdir(OUT)))
