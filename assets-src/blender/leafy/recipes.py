"""Texture recipes: which plate feeds which leaf cells, and how every cell is varied, graded and aged."""


def leaf(name, plate, tag, **k):
    return dict(name=name, plate=plate, tags=[tag], **k)


def petiole(plate, px=(40, 420), load=None, **g):
    return dict(name="petiole", strip="petiole", plate=plate, px=px, load=load or {}, grade=g)


def rhizome(px=(150, 700), **g):
    return dict(name="rhizome", strip="plate", plate="rhizome-segment", px=px, grade=g, maps=dict(quilt=1.2, rough=0.6))


def root(px=(28, 420), col=(0.34, 0.25, 0.15), name="root"):
    return dict(name=name, strip="root", px=px, col=col, maps=dict(rough=0.75))


LINE = dict(midrib=False, pin=True)
PIN = dict(pin=True)
COR = dict(cordate=True)
FROND = dict(fill=False, midrib=False, base_frac=0.12)
ANU = dict(sat=0.84, gamma=0.92, val=0.94, hue=0.006)
JAV = dict(hue=0.016, sat=0.78, val=0.70, gamma=1.08)
SWO = dict(hue=0.012, sat=0.78, val=0.82, gamma=1.0)
CRG = dict(hue=0.012, sat=0.92, val=0.92)
CRB = dict(sat=0.92, val=0.86)
VAL = dict(sat=0.74)
BUC = dict(sat=0.80, gamma=0.86, hue=-0.03)
LOT = dict(sat=0.92, hue=0.012, val=1.0)

RECIPES = {
    "anubias-barteri": dict(size=(2048, 2048), flat=(0.2, 0.02), maps=dict(veins=0.9, quilt=1.3, strength=1.0, rough=0.36), cells=[
        leaf("m0", "anubias-leaf", "mature", load=COR, width=0.90, warp=dict(amp=0.015), grade=ANU, age=dict(algae=0.12)),
        leaf("m1", "anubias-leaf-b", "mature", load=PIN, warp=dict(amp=0.02), grade=ANU, age=dict(algae=0.15)),
        leaf("m2", "anubias-leaf", "mature", load=COR, mirror=True, width=0.78, warp=dict(amp=0.05, taper=0.10), grade=dict(ANU, val=0.93), age=dict(algae=0.22, holes=1)),
        leaf("y0", "anubias-leaf", "young", load=COR, width=0.80, scale=0.72, warp=dict(amp=0.04, taper=-0.12), grade=dict(hue=-0.030, sat=1.0, val=1.40, gamma=0.82)),
        leaf("o0", "anubias-leaf-b", "old", load=PIN, mirror=True, warp=dict(amp=0.05), grade=dict(ANU, val=0.86), age=dict(algae=0.75, yellow=0.25, brown=0.6, holes=3, bites=2)),
        petiole("anubias-leaf", load=COR, sat=0.8, val=0.85), rhizome(val=0.60, sat=0.62), root()]),
    "anubias-nana-petite": dict(size=(1024, 1024), normal_size=1024, flat=(0.2, 0.02), maps=dict(veins=0.7, quilt=1.2, strength=0.9, rough=0.36), cells=[
        leaf("m0", "anubias-leaf-b", "mature", load=PIN, width=0.95, warp=dict(amp=0.02), grade=ANU, age=dict(algae=0.10)),
        leaf("m1", "anubias-leaf", "mature", load=COR, width=0.82, warp=dict(amp=0.04, taper=0.08), grade=ANU, age=dict(algae=0.15)),
        leaf("m2", "anubias-leaf-b", "mature", load=PIN, mirror=True, width=0.85, warp=dict(amp=0.05), grade=dict(ANU, val=0.92), age=dict(algae=0.25, holes=1)),
        leaf("y0", "anubias-leaf-b", "young", load=PIN, width=0.88, scale=0.8, warp=dict(amp=0.03), grade=dict(hue=-0.030, sat=1.0, val=1.35, gamma=0.82)),
        leaf("o0", "anubias-leaf", "old", load=COR, width=0.86, mirror=True, warp=dict(amp=0.05), grade=dict(ANU, val=0.85), age=dict(algae=0.8, yellow=0.2, brown=0.6, holes=2, bites=1)),
        petiole("anubias-leaf", px=(26, 220), load=COR, sat=0.8, val=0.85), rhizome(px=(90, 420), val=0.60, sat=0.62), root(px=(20, 220))]),
    "java-fern": dict(size=(2048, 2048), flat=(0.45, 0.008), maps=dict(veins=0.8, quilt=0.6, bumps=0.5, strength=1.1, rough=0.45), cells=[
        leaf("m0", "java-fern-leaf", "mature", load=LINE, warp=dict(amp=0.02), grade=JAV, age=dict(algae=0.18)),
        leaf("m1", "java-fern-leaf", "mature", load=LINE, mirror=True, width=0.86, warp=dict(amp=0.06, edge=0.10), grade=dict(JAV, val=0.68), age=dict(algae=0.25)),
        leaf("m2", "java-fern-leaf", "mature", load=LINE, width=1.12, warp=dict(amp=0.07, taper=0.12, edge=0.12), grade=dict(JAV, val=0.72, hue=0.02), age=dict(algae=0.22, holes=2)),
        leaf("m3", "java-fern-leaf", "mature", load=LINE, mirror=True, width=1.0, warp=dict(amp=0.08, taper=-0.15, edge=0.10), grade=dict(JAV, val=0.62), age=dict(algae=0.4, holes=1, bites=1)),
        leaf("y0", "java-fern-leaf", "young", load=LINE, width=0.8, scale=0.8, warp=dict(amp=0.04), grade=dict(hue=-0.005, sat=0.85, val=0.95)),
        leaf("o0", "java-fern-leaf", "old", load=LINE, width=1.05, warp=dict(amp=0.06, edge=0.12), grade=dict(JAV, val=0.55), age=dict(algae=1.0, yellow=0.3, brown=1.0, holes=5, bites=2)),
        petiole("java-fern-leaf", val=0.55, sat=0.8), rhizome(val=0.36, sat=0.60, hue=-0.02), root(col=(0.20, 0.13, 0.07))]),
    "java-fern-narrow": dict(size=(1024, 2048), normal_size=1024, flat=(0.55, 0.008), maps=dict(veins=0.7, quilt=0.5, bumps=0.4, strength=1.0, rough=0.45), cells=[
        leaf("m0", "java-fern-leaf", "mature", load=LINE, width=0.34, warp=dict(amp=0.04), grade=JAV, age=dict(algae=0.18)),
        leaf("m1", "java-fern-leaf", "mature", load=LINE, mirror=True, width=0.30, warp=dict(amp=0.08), grade=dict(JAV, val=0.66), age=dict(algae=0.25)),
        leaf("m2", "java-fern-leaf", "mature", load=LINE, width=0.40, warp=dict(amp=0.08, taper=0.15), grade=dict(JAV, hue=0.02), age=dict(algae=0.2)),
        leaf("m3", "java-fern-leaf", "mature", load=LINE, mirror=True, width=0.36, warp=dict(amp=0.09, taper=-0.12), grade=dict(JAV, val=0.62), age=dict(algae=0.4)),
        leaf("y0", "java-fern-leaf", "young", load=LINE, width=0.28, scale=0.85, warp=dict(amp=0.05), grade=dict(hue=-0.005, sat=0.85, val=0.95)),
        leaf("o0", "java-fern-leaf", "old", load=LINE, width=0.38, warp=dict(amp=0.08), grade=dict(JAV, val=0.55), age=dict(algae=1.0, yellow=0.3, brown=0.8, holes=2)),
        petiole("java-fern-leaf", px=(28, 360), val=0.55, sat=0.8), rhizome(px=(120, 560), val=0.36, sat=0.60, hue=-0.02), root(px=(20, 360), col=(0.20, 0.13, 0.07))]),
    "amazon-sword": dict(size=(2048, 2048), maps=dict(veins=1.1, quilt=1.0, strength=1.0, rough=0.42), cells=[
        leaf("m0", "amazon-sword-leaf", "mature", load=PIN, width=0.60, warp=dict(amp=0.02), grade=SWO, age=dict(algae=0.08)),
        leaf("m1", "amazon-sword-leaf-b", "mature", load=PIN, warp=dict(amp=0.02), grade=SWO, age=dict(algae=0.10)),
        leaf("m2", "amazon-sword-leaf", "mature", load=PIN, mirror=True, width=0.52, warp=dict(amp=0.06, taper=0.10, edge=0.05), grade=dict(SWO, val=0.80), age=dict(algae=0.15, holes=2)),
        leaf("m3", "amazon-sword-leaf-b", "mature", load=PIN, mirror=True, width=0.92, warp=dict(amp=0.06, taper=-0.08), grade=dict(SWO, val=0.90), age=dict(algae=0.12)),
        leaf("y0", "amazon-sword-leaf", "young", load=PIN, width=0.46, scale=0.85, warp=dict(amp=0.03), grade=dict(hue=-0.010, sat=0.84, val=1.05, gamma=0.88)),
        leaf("o0", "amazon-sword-leaf-b", "old", load=PIN, width=1.05, warp=dict(amp=0.05), grade=dict(SWO, val=0.80), age=dict(algae=0.7, yellow=0.7, brown=0.9, holes=6, bites=2)),
        petiole("amazon-sword-leaf", sat=0.8, val=0.85)]),
    "crypt-wendtii-green": dict(size=(2048, 1536), normal_size=1024, flat=(0.45, 0.012), maps=dict(veins=0.8, quilt=0.8, bumps=0.3, strength=1.0, rough=0.42), cells=[
        leaf("m0", "crypt-green-leaf", "mature", load=PIN, width=0.72, warp=dict(amp=0.02), grade=CRG, age=dict(algae=0.10)),
        leaf("m1", "crypt-green-leaf", "mature", load=PIN, mirror=True, width=0.62, warp=dict(amp=0.06, taper=0.10, edge=0.08), grade=dict(CRG, val=0.86, hue=0.02), age=dict(algae=0.15)),
        leaf("m2", "crypt-green-leaf", "mature", load=PIN, width=0.66, warp=dict(amp=0.08, taper=-0.12, edge=0.08), grade=dict(CRG, val=0.98, hue=0.0), age=dict(algae=0.12, holes=1)),
        leaf("m3", "crypt-green-leaf", "mature", load=PIN, mirror=True, width=0.76, warp=dict(amp=0.07, edge=0.06), grade=dict(CRG, val=0.80), age=dict(algae=0.25, bites=1)),
        leaf("y0", "crypt-green-leaf", "young", load=PIN, width=0.55, scale=0.8, warp=dict(amp=0.04), grade=dict(hue=0.0, sat=0.9, val=1.18, gamma=0.9)),
        leaf("o0", "crypt-green-leaf", "old", load=PIN, width=0.72, warp=dict(amp=0.06), grade=dict(CRG, val=0.80), age=dict(algae=0.8, yellow=0.6, brown=0.8, holes=4, bites=1)),
        petiole("crypt-green-leaf")]),
    "crypt-wendtii-brown": dict(size=(2048, 1536), normal_size=1024, flat=(0.50, 0.007), maps=dict(veins=0.6, quilt=0.0, bumps=1.1, strength=1.15, rough=0.38), cells=[
        leaf("m0", "crypt-brown-leaf", "mature", width=0.78, warp=dict(amp=0.02), grade=CRB, age=dict(algae=0.06)),
        leaf("m1", "crypt-brown-leaf", "mature", mirror=True, width=0.68, warp=dict(amp=0.06, taper=0.10, edge=0.06), grade=dict(sat=0.9, val=0.74, hue=0.006), age=dict(algae=0.12)),
        leaf("m2", "crypt-brown-leaf", "mature", width=0.72, warp=dict(amp=0.07, taper=-0.10, edge=0.06), grade=dict(sat=0.85, val=0.84, hue=0.022), age=dict(algae=0.10, holes=1)),
        leaf("m3", "crypt-brown-leaf", "mature", mirror=True, width=0.82, warp=dict(amp=0.07, edge=0.05), grade=dict(sat=0.90, val=0.80, hue=-0.008), age=dict(algae=0.2, bites=1)),
        leaf("y0", "crypt-brown-leaf", "young", width=0.60, scale=0.8, warp=dict(amp=0.04), grade=dict(hue=0.008, sat=0.92, val=1.08, gamma=0.95)),
        leaf("o0", "crypt-brown-leaf", "old", width=0.80, warp=dict(amp=0.06), grade=dict(sat=0.75, val=0.80, hue=0.03), age=dict(algae=0.8, brown=0.8, holes=4, bites=1)),
        petiole("crypt-brown-leaf")]),
    "crypt-parva": dict(size=(1024, 512), normal_size=1024, flat=(0.3, 0.012), maps=dict(veins=0.7, quilt=0.6, strength=0.8, rough=0.42), cells=[
        leaf("m0", "amazon-sword-leaf", "mature", load=PIN, width=0.52, warp=dict(amp=0.03, taper=0.15), grade=dict(SWO, val=0.72, hue=0.02), age=dict(algae=0.10)),
        leaf("m1", "amazon-sword-leaf", "mature", load=PIN, mirror=True, width=0.45, warp=dict(amp=0.06), grade=dict(SWO, val=0.64, hue=0.02), age=dict(algae=0.15)),
        leaf("m2", "crypt-green-leaf", "mature", load=PIN, width=0.38, warp=dict(amp=0.04), grade=dict(CRG, val=0.95, hue=0.03), age=dict(algae=0.10)),
        leaf("y0", "amazon-sword-leaf", "young", load=PIN, width=0.40, scale=0.8, warp=dict(amp=0.03), grade=dict(sat=0.82, val=0.95)),
        leaf("o0", "amazon-sword-leaf", "old", load=PIN, width=0.50, warp=dict(amp=0.06), grade=dict(SWO, val=0.62), age=dict(algae=0.8, yellow=0.5, brown=0.8, holes=1)),
        petiole("amazon-sword-leaf", px=(20, 200), sat=0.8, val=0.80)]),
    "vallisneria": dict(size=(1024, 2048), normal_size=1024, maps=dict(veins=1.0, quilt=0.4, strength=0.8, rough=0.40), cells=[
        dict(name=f"b{i}", plate="vallisneria-blade", ribbon=True, tags=["mature"], load=dict(base_frac=0.05), px=(w, 2016), tip=1.4, sharp=0.55, base=0.25,
             along=3.0, mirror=bool(i % 2), grade=dict(VAL, val=v * 0.86, hue=h + 0.022), tip_amt=t, tip_len=tl, pale=0.75, age=dict(algae=al, holes=ho, hole_size=0.0022))
        for i, (w, v, h, t, tl, al, ho) in enumerate([
            (120, 0.80, 0.010, 0.15, 0.20, 0.10, 0), (120, 0.72, 0.018, 0.40, 0.30, 0.25, 2), (116, 0.88, 0.000, 0.10, 0.15, 0.05, 0), (120, 0.66, 0.012, 0.55, 0.45, 0.45, 3),
            (112, 0.78, 0.022, 0.25, 0.25, 0.15, 1), (120, 0.84, 0.006, 0.30, 0.20, 0.12, 0), (120, 0.62, 0.004, 0.70, 0.35, 0.65, 4)])] + [root(px=(28, 400), col=(0.62, 0.58, 0.45))]),
    "dwarf-sagittaria": dict(size=(1024, 1024), normal_size=1024, maps=dict(veins=1.0, quilt=0.5, strength=0.9, rough=0.40), cells=[
        dict(name=n, plate="vallisneria-blade", ribbon=True, tags=[tg], load=dict(base_frac=0.05), px=(w, 992), tip=3.6, sharp=0.62, base=0.35, along=1.6, mirror=bool(i % 2),
             grade=dict(VAL, val=v * 0.86, hue=h + 0.022), tip_amt=t, tip_len=0.2, pale=0.7, age=dict(algae=al, holes=ho, hole_size=0.005, brown=br, yellow=ye))
        for i, (n, tg, w, v, h, t, al, ho, br, ye) in enumerate([
            ("m0", "mature", 96, 0.86, 0.010, 0.05, 0.08, 0, 0, 0), ("m1", "mature", 88, 0.78, 0.018, 0.12, 0.15, 0, 0, 0), ("m2", "mature", 100, 0.92, 0.002, 0.05, 0.10, 1, 0, 0),
            ("m3", "mature", 92, 0.74, 0.010, 0.2, 0.25, 1, 0, 0), ("y0", "young", 80, 1.02, -0.004, 0.0, 0.0, 0, 0, 0), ("o0", "old", 96, 0.72, 0.0, 0.6, 0.8, 3, 0.8, 0.6)])]),
    "bucephalandra": dict(size=(1024, 1024), normal_size=1024, flat=(0.35, 0.02), maps=dict(veins=0.4, quilt=0.9, strength=0.9, rough=0.32), cells=[
        leaf("m0", "bucephalandra-leaf", "mature", width=0.74, warp=dict(amp=0.02), grade=BUC, age=dict(algae=0.05)),
        leaf("m1", "bucephalandra-leaf", "mature", mirror=True, width=0.62, warp=dict(amp=0.06, edge=0.05), grade=dict(BUC, hue=-0.10, val=0.95), age=dict(algae=0.10)),
        leaf("m2", "bucephalandra-leaf", "mature", width=0.68, warp=dict(amp=0.07, taper=0.10), grade=dict(BUC, hue=-0.06, val=1.05), age=dict(algae=0.08, holes=1)),
        leaf("m3", "bucephalandra-leaf", "mature", mirror=True, width=0.80, warp=dict(amp=0.05, taper=-0.1), grade=dict(BUC, hue=0.0, sat=0.7), age=dict(algae=0.15)),
        leaf("y0", "bucephalandra-leaf", "young", width=0.60, scale=0.8, warp=dict(amp=0.04), grade=dict(hue=-0.02, sat=0.8, val=0.72, gamma=0.95, tint=(0.36, 0.17, 0.09), tint_amt=0.55)),
        leaf("o0", "bucephalandra-leaf", "old", width=0.76, warp=dict(amp=0.06), grade=dict(BUC, hue=-0.12, val=0.85), age=dict(algae=0.8, brown=0.5, holes=2, bites=1)),
        petiole("bucephalandra-leaf", px=(28, 240), val=0.55, sat=0.72, hue=-0.01), rhizome(px=(90, 420), val=0.45, sat=0.60, hue=-0.02), root(px=(20, 240), col=(0.27, 0.18, 0.11))]),
    "red-tiger-lotus": dict(size=(2048, 2048), maps=dict(veins=1.0, quilt=1.0, strength=0.9, rough=0.42), cells=[
        leaf("m0", "tiger-lotus-leaf", "mature", load=COR, warp=dict(amp=0.012), grade=LOT, age=dict(algae=0.05)),
        leaf("m1", "tiger-lotus-leaf-b", "mature", load=COR, warp=dict(amp=0.012), grade=LOT, age=dict(algae=0.05)),
        leaf("m2", "tiger-lotus-leaf", "mature", load=COR, mirror=True, width=0.93, warp=dict(amp=0.025, taper=0.05), grade=dict(LOT, val=0.88, hue=0.025), age=dict(algae=0.12, holes=2, hole_size=0.008)),
        leaf("y0", "tiger-lotus-leaf-b", "young", load=COR, mirror=True, width=0.85, scale=0.75, warp=dict(amp=0.04), grade=dict(LOT, val=1.12)),
        leaf("o0", "tiger-lotus-leaf", "old", load=COR, warp=dict(amp=0.04), grade=dict(LOT, val=0.80, sat=0.75, hue=0.04), scale=0.9, age=dict(algae=0.45, yellow=0.25, brown=0.45, holes=4, bites=2, hole_size=0.010)),
        petiole("tiger-lotus-leaf", load=COR), root(px=(28, 420), col=(0.55, 0.48, 0.36)), root(px=(90, 260), col=(0.22, 0.15, 0.09), name="bulb")]),
    "aponogeton-crispus": dict(size=(2048, 2048), flat=(0.5, 0.010), maps=dict(veins=0.9, quilt=0.5, bumps=0.5, strength=1.0, rough=0.40), cells=[
        leaf("m0", "aponogeton-leaf", "mature", load=PIN, width=0.95, warp=dict(amp=0.02), grade=dict(sat=0.80, val=0.90, hue=0.022), age=dict(algae=0.08)),
        leaf("m1", "aponogeton-leaf", "mature", load=PIN, mirror=True, width=0.85, warp=dict(amp=0.06, taper=0.10, edge=0.06), grade=dict(sat=0.80, val=0.82, hue=0.032), age=dict(algae=0.15)),
        leaf("m2", "aponogeton-leaf", "mature", load=PIN, width=0.80, warp=dict(amp=0.07, taper=-0.12, edge=0.06), grade=dict(sat=0.78, val=0.95, hue=0.015), age=dict(algae=0.1, holes=2)),
        leaf("m3", "aponogeton-leaf", "mature", load=PIN, mirror=True, width=0.98, warp=dict(amp=0.06, edge=0.05), grade=dict(sat=0.78, val=0.78, hue=0.026), age=dict(algae=0.25, holes=1)),
        leaf("y0", "aponogeton-leaf", "young", load=PIN, width=0.75, scale=0.8, warp=dict(amp=0.04), grade=dict(sat=0.9, val=1.12, hue=0.005, gamma=0.92)),
        leaf("o0", "aponogeton-leaf", "old", load=PIN, width=0.95, warp=dict(amp=0.05), grade=dict(sat=0.8, val=0.80), age=dict(algae=0.8, yellow=0.6, brown=0.8, holes=5, bites=2)),
        petiole("aponogeton-leaf"), root(px=(90, 260), col=(0.24, 0.17, 0.10), name="bulb")]),
    "bolbitis": dict(size=(2048, 2048), maps=dict(veins=0.8, quilt=0.6, strength=0.9, rough=0.42), cells=[
        leaf("m0", "bolbitis-frond", "mature", load=FROND, warp=dict(amp=0.015), grade=dict(sat=0.80, val=0.92), age=dict(algae=0.10)),
        leaf("m1", "bolbitis-frond", "mature", load=FROND, mirror=True, width=0.88, warp=dict(amp=0.05, taper=0.10), grade=dict(sat=0.78, val=0.82), age=dict(algae=0.18)),
        leaf("m2", "bolbitis-frond", "mature", load=FROND, width=0.95, warp=dict(amp=0.06, taper=-0.12), grade=dict(sat=0.76, val=0.88, hue=-0.008), age=dict(algae=0.12)),
        leaf("y0", "bolbitis-frond", "young", load=FROND, width=0.82, scale=0.75, warp=dict(amp=0.04), grade=dict(sat=0.9, val=1.35, hue=-0.03, gamma=0.9)),
        leaf("o0", "bolbitis-frond", "old", load=FROND, mirror=True, warp=dict(amp=0.05), grade=dict(sat=0.75, val=0.75), scale=0.9, age=dict(algae=0.9, brown=0.4)),
        petiole("bolbitis-frond"), rhizome(val=0.30, sat=0.55, hue=-0.03), root(col=(0.14, 0.09, 0.05))]),
    "water-sprite": dict(size=(2048, 2048), maps=dict(veins=0.6, quilt=0.6, strength=0.8, rough=0.45), cells=[
        leaf("m0", "water-sprite-frond", "mature", load=FROND, warp=dict(amp=0.012), grade=dict(sat=0.80, val=0.80, hue=0.028)),
        leaf("m1", "water-sprite-frond", "mature", load=FROND, mirror=True, width=0.85, warp=dict(amp=0.05, taper=0.12), grade=dict(sat=0.78, val=0.72, hue=0.036), age=dict(algae=0.12)),
        leaf("m2", "water-sprite-frond", "mature", load=FROND, width=0.75, warp=dict(amp=0.07, taper=-0.15), grade=dict(sat=0.80, val=0.85, hue=0.020)),
        leaf("y0", "water-sprite-frond", "young", load=FROND, mirror=True, width=0.70, scale=0.75, warp=dict(amp=0.05), grade=dict(sat=0.80, val=1.0, hue=0.010)),
        leaf("o0", "water-sprite-frond", "old", load=FROND, mirror=True, width=0.9, warp=dict(amp=0.04), grade=dict(sat=0.75, val=0.72, hue=0.005), scale=0.9, age=dict(algae=0.6)),
        petiole("water-sprite-frond", sat=0.85, val=0.9), root(col=(0.36, 0.27, 0.17))]),
    "banana-plant": dict(size=(1024, 1024), normal_size=1024, maps=dict(veins=0.9, quilt=0.9, strength=0.9, rough=0.38), cells=[
        leaf("m0", "banana-plant-leaf", "mature", load=COR, warp=dict(amp=0.012), age=dict(algae=0.06)),
        leaf("m1", "banana-plant-leaf", "mature", load=COR, mirror=True, width=0.92, warp=dict(amp=0.04), grade=dict(val=0.90), age=dict(algae=0.15, holes=1, hole_size=0.01)),
        leaf("y0", "banana-plant-leaf", "young", load=COR, width=0.88, scale=0.75, warp=dict(amp=0.04), grade=dict(val=1.15, hue=-0.01)),
        leaf("o0", "banana-plant-leaf", "old", load=COR, warp=dict(amp=0.04), scale=0.85, grade=dict(val=0.85), age=dict(algae=0.4, yellow=0.4, brown=0.4, holes=3, bites=1, hole_size=0.012)),
        petiole("banana-plant-leaf", px=(26, 300), load=COR), dict(name="tuber", strip="tuber", tags=[], px=(120, 300), maps=dict(veins=0.5, quilt=0.5, rough=0.45))]),
}
