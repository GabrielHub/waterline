"""Builds the texture atlases for plants part 2 from the reference plates. Usage: python textures.py [id ...]

Leaf axes are given in plate pixels as (base, tip, half width), read off the plates by eye.
"""
import sys

import numpy as np

from texlib import (Tile, bleed, build_atlas as pack_atlas, comp_leaf, components, grab, leaf, matte, plate, recolour, round_top, sheet_rows,
                    stem_strip, synth_stem, underside)


# The plates have studio contrast with almost no blue in the greens. (saturation, gain) brings the sheets to the albedo of real
# submerged leaves and to the same range as the rosette plants of part 1, so both sets sit together in one tank.
GRADE = {"water-wisteria": (0.80, 0.86), "hygrophila-polysperma": (0.82, 0.84), "bacopa-caroliniana": (0.82, 0.90), "hornwort": (0.85, 0.84),
         "cabomba": (0.80, 0.98), "monte-carlo": (0.80, 0.91), "dwarf-hairgrass": (0.80, 0.90), "frogbit": (0.84, 0.95),
         "duckweed": (0.90, 0.95), "rotala-rotundifolia": (0.93, 0.97)}


def build_atlas(pid, *args, **kw):
    s, g = GRADE.get(pid, (1.0, 1.0))
    kw["sat"], kw["gain"] = kw.get("sat", 1.0)*s, kw.get("gain", 1.0)*g
    return pack_atlas(pid, *args, **kw)


def axes(img, items, prefix, **kw):
    out = {}
    for i, (b, t, hw, *ex) in enumerate(items):
        k = dict(kw)
        if ex:
            k.update(ex[0])
        out[f"{prefix}{i}"] = leaf(img, b, t, hw, **k)
    return out


def M(*pts):
    return dict(mids=list(pts))


def three(pid, img, young, mid, old, stem, weights=(0.9, 1.0, 0.9), extra=None, kw=None, tint=None, young_tint=None, **bk):
    kw = kw or {}
    T, A = {}, {}
    for nm, it, w in (("young", young, weights[0]), ("mid", mid, weights[1]), ("old", old, weights[2])):
        d = axes(img, it, nm[0], **kw)
        A[nm] = list(d)
        T.update({k: (v, w) for k, v in d.items()})
    for nm, d in (extra or {}).items():
        for k, v in d.items():
            T[k] = v
            A[nm].append(k)
    if tint:                                                                 # (multiplier, saturation) applied to every leaf
        T = {k: (recolour(v[0], *tint), v[1]) if isinstance(v, tuple) else recolour(v, *tint) for k, v in T.items()}
    if young_tint:                                                           # the same for the crown leaves only
        for k in A["young"]:
            v = T[k]
            T[k] = (recolour(v[0], *young_tint), v[1]) if isinstance(v, tuple) else recolour(v, *young_tint)
    build_atlas(pid, T, A, stem=stem, **bk)


def rotala():
    im = plate("rotala-sprig")
    ex = {}
    try:
        sh = plate("stem-leaves-red")
        row = sheet_rows(components(sh))[0]
        ls = [comp_leaf(sh, c, trim=0.13) for c in row]
        red = sorted(range(len(ls)), key=lambda i: -(ls[i].rgb[..., 0].mean() - ls[i].rgb[..., 1].mean()))
        ex = {"young": {f"s{i}": ls[i] for i in red[:3]}, "mid": {f"s{i}": ls[i] for i in red[3:]}}
    except FileNotFoundError:
        pass
    three("rotala-rotundifolia", im,
          [((524, 295), (773, 165), 44, M((620, 230), (700, 193))), ((495, 297), (258, 204), 34, M((400, 240), (320, 210)))],
          [((488, 398), (252, 255), 44, M((420, 330), (340, 288))), ((520, 500), (812, 458), 40, M((600, 466), (700, 453))), ((472, 620), (202, 465), 42, M((400, 548), (300, 487))),
           ((470, 748), (190, 690), 46, M((400, 708), (300, 685)))],
          [((510, 860), (783, 820), 44, M((580, 818), (680, 805))), ((472, 870), (275, 772), 36, M((400, 808), (330, 780))), ((508, 985), (711, 888), 36, M((570, 935), (640, 905))),
           ((512, 1145), (806, 1092), 42, M((600, 1102), (700, 1090))), ((518, 1290), (728, 1214), 38, M((600, 1240), (670, 1215)))],
          stem_strip(im, [(492, 1510), (497, 1230), (490, 900), (496, 560), (506, 250)], 12), extra=ex, vein=0.9, rough=0.42)


def ludwigia():
    im = plate("ludwigia-sprig")
    ex = {}
    try:
        sh = plate("stem-leaves-red")
        row = sheet_rows(components(sh))[1]
        ex = {"mid": {f"s{i}": comp_leaf(sh, c, trim=0.05) for i, c in enumerate(row[:4])}}
    except (FileNotFoundError, IndexError):
        pass
    three("ludwigia-super-red", im,
          [((512, 262), (605, 42), 46, dict(env=(0.15, 2.0))), ((488, 355), (283, 114), 92, dict(env=(0.12, 2.4)))],
          [((480, 510), (129, 312), 130), ((515, 500), (905, 283), 130), ((488, 705), (34, 619), 130), ((520, 700), (981, 568), 130)],
          [((485, 972), (46, 875), 140), ((520, 968), (975, 870), 140), ((523, 1255), (986, 1184), 150)],
          stem_strip(im, [(504, 1500), (500, 1100), (503, 800), (498, 450), (508, 310)], 13), extra=ex, vein=0.8, rough=0.40)


def bacopa():
    im = plate("bacopa-sprig")
    three("bacopa-caroliniana", im,
          [((512, 148), (492, 27), 35, dict(env=(0.18, 1.7))), ((495, 205), (338, 88), 46, dict(env=(0.15, 1.7), mids=[(425, 150)]))],
          [((525, 320), (777, 195), 92), ((480, 385), (217, 330), 100), ((515, 495), (771, 432), 95), ((480, 590), (205, 543), 95)],
          [((515, 735), (805, 665), 108), ((480, 825), (186, 755), 112), ((517, 950), (805, 885), 100), ((480, 1068), (190, 992), 108), ((518, 1415), (824, 1345), 108)],
          stem_strip(im, [(496, 1500), (501, 1200), (497, 800), (498, 420), (509, 230)], 15), vein=0.7, rough=0.40, kw=dict(env=(0.16, 3.2)))


def hygrophila():
    im = plate("hygrophila-sprig")
    three("hygrophila-polysperma", im,
          [((495, 275), (706, 97), 46), ((478, 395), (185, 130), 80), ((495, 390), (840, 207), 72)],
          [((478, 555), (86, 331), 95), ((498, 555), (906, 412), 92), ((470, 742), (160, 539), 92), ((495, 745), (880, 644), 88)],
          [((470, 915), (78, 803), 98), ((472, 1095), (96, 1124), 92), ((497, 1097), (924, 1028), 98), ((499, 1302), (830, 1248), 92)],
          stem_strip(im, [(483, 1490), (486, 1200), (481, 800), (488, 480), (489, 280)], 9), vein=0.8, rough=0.42)


def alternanthera():
    im = plate("alternanthera-sprig")
    ex = {}
    try:
        sh = plate("stem-leaves-red")
        row = sheet_rows(components(sh))[2]
        ex = {"mid": {f"s{i}": comp_leaf(sh, c) for i, c in enumerate(row[:4])}}
    except (FileNotFoundError, IndexError):
        pass
    three("alternanthera-reineckii", im,
          [((499, 258), (539, 22), 54, dict(env=(0.25, 1.8))), ((487, 420), (107, 251), 70, M((400, 340), (300, 290), (200, 262)))],
          [((497, 745), (46, 543), 92, dict(env=(0.09, 1.5), mids=[(410, 655), (300, 600), (180, 555)])), ((525, 735), (963, 529), 72, dict(env=(0.12, 1.5), mids=[(590, 622), (700, 562), (830, 527)]))],
          [((497, 985), (120, 854), 64, M((410, 905), (300, 877), (200, 873))), ((525, 1070), (908, 960), 76, M((600, 990), (700, 937), (800, 917), (870, 930))),
           ((515, 1340), (896, 1225), 68, M((580, 1290), (680, 1245), (790, 1225))), ((490, 1425), (138, 1362), 66, M((420, 1357), (330, 1325), (230, 1325)))],
          stem_strip(im, [(500, 1500), (503, 1200), (518, 880), (514, 650), (506, 440)], 11), extra=ex, tint=((0.90, 1.0, 0.80), 0.86), young_tint=((0.92, 1.05, 0.84), 0.76), vein=0.9, rough=0.42)


def sheet(name, r, idx=None, **kw):
    im = plate(name)
    row = sheet_rows(components(im))[r]
    return [comp_leaf(im, c, **kw) for i, c in enumerate(row) if idx is None or i in idx]


def wisteria():
    im = plate("wisteria-leaf")
    kw = dict(solid=False, straighten=False, env=(2, 0))
    T = {"m0": (leaf(im, (499, 1400), (505, 24), 505, **kw), 1.0)}
    # side lobes and the upper half stand in for the simpler young and old leaves
    top = [(440, 660), (560, 690), (700, 470), (820, 440), (800, 290), (715, 170), (610, 120), (505, 10), (425, 75), (370, 130), (240, 300), (300, 330), (400, 470), (470, 480)]
    T["y0"] = (leaf(im, (498, 640), (505, 24), 330, poly=top, **kw), 0.75)
    T["y1"] = (leaf(im, (515, 1105), (985, 745), 190, poly=[(505, 1130), (505, 1080), (560, 1010), (590, 900), (660, 830), (700, 770), (790, 745), (860, 735), (1000, 730), (1000, 760), (940, 850), (955, 900), (890, 1000), (760, 960), (640, 1010), (560, 1080)], **kw), 0.75)
    T["o0"] = (leaf(im, (485, 1120), (36, 858), 190, poly=[(495, 1140), (495, 1110), (440, 1030), (405, 980), (350, 870), (270, 840), (170, 780), (100, 820), (20, 850), (70, 920), (120, 975), (190, 1000), (330, 1010), (420, 1080)], **kw), 0.75)
    T["o1"] = (leaf(im, (515, 850), (880, 455), 170, poly=[(505, 870), (510, 840), (560, 790), (570, 690), (650, 570), (680, 500), (720, 500), (740, 540), (800, 470), (890, 445), (890, 610), (770, 680), (690, 720), (590, 800)], **kw), 0.75)
    A = dict(young=["y0", "y1"], mid=["m0", "m0", "o1"], old=["m0", "o0", "o1"])
    build_atlas("water-wisteria", T, A, stem=stem_strip(im, [(499, 1495), (499, 1230), (507, 860), (490, 640)], 8), vein=0.8, rough=0.42)


def cabomba():
    im = plate("cabomba-whorl")
    kw = dict(solid=False, straighten=False, env=(2, 0), lo=0.06, hi=0.2)
    items = {
        "m0": ((622, 645), (590, 1235), 420, [(595, 640), (640, 640), (600, 760), (770, 900), (830, 1190), (600, 1250), (320, 1170), (140, 1000), (100, 790), (430, 760), (540, 740)]),
        "m1": ((612, 612), (25, 590), 300, [(610, 585), (610, 632), (500, 612), (440, 780), (330, 800), (60, 790), (0, 600), (60, 280), (230, 230), (350, 250), (400, 330), (480, 560)]),
        "m2": ((655, 612), (1235, 600), 330, [(655, 592), (655, 632), (790, 618), (850, 810), (900, 930), (1150, 910), (1254, 680), (1254, 560), (1130, 280), (1020, 255), (900, 300), (890, 450), (800, 588)]),
        "m3": ((682, 590), (745, 25), 330, [(668, 595), (695, 600), (712, 505), (870, 470), (910, 330), (1070, 190), (880, 30), (730, 40), (620, 5), (585, 100), (520, 250), (515, 350), (640, 430), (688, 480)]),
        "m4": ((560, 560), (400, 45), 260, [(575, 545), (560, 570), (520, 540), (478, 430), (380, 425), (320, 300), (205, 240), (205, 155), (400, 25), (560, 55), (592, 90), (560, 290), (520, 370), (505, 420), (540, 510)]),
        "y0": ((628, 612), (625, 400), 105, [(606, 612), (650, 612), (668, 540), (664, 430), (640, 395), (540, 395), (522, 480)]),
    }
    T = {}
    for n, (b, t, hw, poly) in items.items():
        q = leaf(im, b, t, hw, poly=poly, **kw)
        q.kw.update(boost=1.5, round=0.35, sigma=5, fat=0.5)
        T[n] = (q, 1.5 if n == "y0" else 1.0)
    A = dict(young=["y0", "m4", "m1"], mid=["m0", "m1", "m2", "m3", "m4"], old=["m0", "m1", "m2", "m3"])
    build_atlas("cabomba", T, A, stem=synth_stem((0.30, 0.34, 0.08), (0.55, 0.62, 0.16), 3, nodes=14), vein=0.5, rough=0.42)


def hornwort():
    im = plate("hornwort-whorl")
    kw = dict(solid=False, straighten=False, env=(2, 0))
    items = [
        ((617, 610), (612, 12), 235, [(597, 615), (637, 615), (652, 425), (850, 70), (740, -20), (430, -20), (380, 60), (400, 140), (588, 430)]),
        ((638, 603), (1015, 205), 215, [(625, 588), (655, 620), (830, 465), (1125, 335), (1115, 190), (1000, 130), (900, 105), (855, 125), (770, 430)]),
        ((606, 600), (235, 205), 215, [(615, 588), (590, 618), (430, 485), (90, 330), (100, 200), (240, 130), (385, 105), (475, 435)]),
        ((650, 614), (1225, 610), 245, [(650, 595), (650, 634), (800, 632), (1080, 850), (1250, 810), (1250, 400), (1080, 350), (850, 560)]),
        ((596, 622), (8, 600), 230, [(605, 595), (605, 640), (430, 642), (150, 840), (0, 800), (0, 470), (130, 370), (400, 580)]),
        ((640, 636), (1070, 960), 190, [(630, 640), (650, 612), (830, 735), (1180, 840), (1130, 980), (1050, 1050), (955, 1095), (875, 920), (790, 785)]),
        ((605, 640), (155, 965), 190, [(612, 625), (600, 660), (470, 745), (350, 880), (290, 1095), (130, 1040), (50, 920), (50, 810), (400, 715)]),
        ((612, 655), (440, 1200), 190, [(592, 655), (625, 665), (585, 800), (590, 1000), (622, 1250), (430, 1250), (300, 1190), (250, 1040), (430, 895), (530, 790)]),
        ((640, 652), (745, 1200), 175, [(628, 652), (662, 645), (702, 770), (800, 900), (930, 1000), (915, 1180), (780, 1250), (610, 1250), (640, 950), (668, 800)]),
    ]
    T = {}
    for i, (b, t, hw, poly) in enumerate(items):
        q = leaf(im, b, t, hw, poly=poly, **kw)
        q.kw.update(boost=1.3, round=0.35, sigma=6, fat=1.15)
        T[f"m{i}"] = q
    names = list(T)
    A = dict(young=names[5:], mid=names, old=names)
    build_atlas("hornwort", T, A, stem=synth_stem((0.24, 0.30, 0.07), (0.36, 0.46, 0.09), 5, nodes=18), vein=0.7, rough=0.50, gain=1.22)


def pogostemon():
    im = plate("pogostemon-whorl")
    e = dict(env=(0.12, 1.8), straighten=False, tipenv=(0.22, 3.2))
    T, A = {}, dict(young=[], mid=[], old=[])
    for nm, it in (("young", [((627, 640), (650, 838), 25, ()), ((630, 545), (697, 255), 27, ((660, 420),)), ((605, 588), (408, 690), 27, ((500, 598), (445, 640))), ((660, 578), (947, 720), 36, ((780, 598), (870, 645)))]),
                   ("mid", [((655, 640), (940, 1132), 54, ((765, 778), (870, 950))), ((598, 640), (154, 1024), 54, ((400, 765), (270, 885))), ((596, 650), (387, 1106), 44, ((520, 785), (470, 905), (432, 1010))),
                            ((590, 560), (101, 203), 56, ((400, 400), (250, 262), (165, 212))), ((640, 520), (868, 22), 58, ((740, 325), (800, 180))), ((600, 540), (334, 122), 40, ((560, 365), (490, 230), (415, 158))),
                            ((560, 572), (12, 645), 42, ((350, 575), (200, 590), (90, 622))), ((560, 560), (170, 460), 44, ((440, 512), (300, 487)))]),
                   ("old", [((612, 500), (622, 22), 46, ((612, 250),)), ((740, 562), (1236, 552), 50, ((900, 527), (1050, 516), (1170, 520))), ((705, 660), (1111, 1027), 46, ((850, 772), (1000, 900), (1078, 978))),
                            ((580, 625), (62, 790), 44, ((400, 655), (250, 705), (130, 762)))])):
        for i, (b, t, hw, mid) in enumerate(it):
            T[nm[0] + str(i)] = leaf(im, b, t, hw, mids=list(mid), **e)
            A[nm].append(nm[0] + str(i))
    A["mid"] += ["y1"]
    build_atlas("pogostemon-stellatus", T, A, stem=synth_stem((0.42, 0.40, 0.14), (0.55, 0.20, 0.26), 7, nodes=12), vein=0.9, rough=0.42)


def mat_tile(im, gain=0.62, seed=2, copies=16):
    """Opaque, edge to edge version of a patch plate for the sheet under the leaves: shaded copies fill the corners and holes."""
    from scipy import ndimage as ndi
    a = matte(im, 0.05, 0.16)
    H, W = a.shape
    r = np.random.default_rng(seed)
    g = ndi.gaussian_filter(im, (30, 30, 0)) / np.maximum(ndi.gaussian_filter(a, 30)[..., None], 0.05)
    out = np.clip(g, 0, 1) * 0.22
    yy, xx = np.mgrid[:H, :W].astype(np.float32)
    for k in range(copies + 1):
        last = k == copies
        t, s = r.uniform(0, 6.28), r.uniform(0.9, 1.15)
        cx, cy = (W/2, H/2) if last else (r.uniform(0, W), r.uniform(0, H))
        if last:
            t, s = 0, 1
        X = (xx - cx)*np.cos(t)*s - (yy - cy)*np.sin(t)*s + W/2
        Y = (xx - cx)*np.sin(t)*s + (yy - cy)*np.cos(t)*s + H/2
        al = ndi.map_coordinates(a, [Y, X], order=1)[..., None]
        rgb = np.stack([ndi.map_coordinates(im[..., i], [Y, X], order=1) for i in range(3)], -1)
        out = out*(1 - al) + rgb*al*(0.45 + 0.55*k/copies)
    return Tile(np.clip(out*gain, 0, 1).astype(np.float32), np.ones(a.shape, np.float32), kind="disc")


def monte_carlo():
    im = plate("monte-carlo-patch")
    ls = sheet("stem-leaves-green", 2, trim=0.16)
    T = {f"l{i}": (t, 0.62) for i, t in enumerate(ls)}
    # lighter young leaves and a slightly yellowed old one
    T["l5"] = (recolour(ls[2], (1.18, 1.10, 1.0)), 0.5)
    T["l6"] = (recolour(ls[4], (0.80, 0.86, 0.85)), 0.5)
    T["l7"] = (recolour(ls[0], (1.02, 0.96, 1.15), 0.92), 0.6)
    T["l8"] = (recolour(ls[1], (1.10, 0.98, 0.80), 0.95), 0.5)
    A = dict(mid=[f"l{i}" for i in (0, 1, 2, 3, 4, 5, 5, 6, 7, 8)])
    T["mat"] = (mat_tile(im, 0.66), 0.42)
    build_atlas("monte-carlo", T, A, vein=0.7, rough=0.42)


def ellipse(cx, cy, rx, ry, ang=0.0, n=60):
    t = np.linspace(0, 2*np.pi, n, endpoint=False)
    c, s = np.cos(ang), np.sin(ang)
    x, y = rx*np.cos(t), ry*np.sin(t)
    return [(cx + c*a - s*b, cy + s*a + c*b) for a, b in zip(x, y)]


def hairgrass():
    """Blades are about 1 mm wide, so each one is a painted strip with the colours sampled from the tuft plate."""
    im = plate("hairgrass-tuft")
    a = matte(im) > 0.9

    def col(y0, y1, q):
        px = im[y0:y1][a[y0:y1]]
        l = px.sum(1)
        o = np.argsort(l)
        k = o[int(len(o)*(q-0.08)):int(len(o)*(q+0.08))]
        return px[k].mean(0)
    T, names = {}, []
    r = np.random.default_rng(4)
    H, W = 500, 26
    from scipy import ndimage as ndi
    for i in range(10):
        q = 0.42 + 0.05*i
        keys = [(0.0, col(1330, 1385, min(q+0.1, .9))), (0.13, col(1200, 1280, q)), (0.35, col(850, 1000, q)), (0.7, col(400, 600, q)), (0.95, col(150, 330, q)), (1.0, np.array([0.55, 0.36, 0.14]))]
        t = np.linspace(1, 0, H)
        c = np.stack([np.interp(t, [k[0] for k in keys], [k[1][j] for k in keys]) for j in range(3)], -1)[:, None]
        x = np.linspace(-1, 1, W)[None]
        shade = 1.0 + 0.16*np.exp(-((x-0.05*r.normal())/0.22)**2) - 0.16*np.abs(x)**2
        fib = ndi.gaussian_filter(r.normal(size=(H, W)), (40, 0.7))
        blot = ndi.gaussian_filter(r.normal(size=(H, 1)), (14, 0))
        rgb = c*(shade*(1 + 0.10*fib/fib.std() + 0.05*blot/blot.std()))[..., None]
        T[f"b{i}"] = Tile(np.clip(rgb, 0, 1).astype(np.float32), np.ones((H, W), np.float32), kind="leaf", sigma=4)
        names.append(f"b{i}")
    build_atlas("dwarf-hairgrass", T, dict(mid=names), size=(512, 512), vein=0.8, rough=0.40, max_scale=1.0)


def java_moss():
    sh = plate("moss-strands")
    kw = dict(solid=False, straighten=False)
    T = {}
    comps = [c for r in sheet_rows(components(sh, close=4), gap=0.5) for c in r]
    for i, c in enumerate(comps[:10]):
        q = comp_leaf(sh, c, **kw)
        q.kw.update(boost=1.35, sigma=6, round=0.12)
        T[f"s{i}"] = (recolour(q, (0.92, 0.94, 1.0), 0.92), 1.0)
    im = plate("java-moss-clump")
    A = dict(mid=list(T))
    T["mat"] = (mat_tile(im, 0.75), 0.40)
    build_atlas("java-moss", T, A, vein=0.8, rough=0.70)


def christmas_moss():
    im = plate("christmas-moss-frond")
    kw = dict(solid=False, straighten=False, env=(2, 0), lo=0.06, hi=0.17)
    T = {
        "w": (leaf(im, (485, 1440), (492, 26), 490, **kw), 0.85),
        "t": (leaf(im, (517, 800), (492, 26), 360, poly=[(500, 800), (535, 800), (880, 720), (860, 600), (700, 380), (560, 100), (492, 10), (420, 80), (330, 330), (200, 600), (140, 720), (300, 800)], **kw), 0.85),
        "r0": (leaf(im, (512, 1292), (996, 1106), 150, poly=[(505, 1310), (508, 1280), (560, 1230), (590, 1140), (700, 1110), (800, 1090), (900, 1075), (1010, 1090), (1010, 1120), (930, 1170), (840, 1220), (755, 1330), (700, 1345), (600, 1300)], **kw), 1.1),
        "l0": (leaf(im, (485, 1298), (24, 1136), 150, poly=[(490, 1310), (490, 1285), (410, 1200), (330, 1150), (260, 1100), (150, 1085), (90, 1085), (15, 1120), (15, 1150), (90, 1175), (160, 1240), (240, 1310), (340, 1280)], **kw), 1.1),
        "r1": (leaf(im, (516, 940), (928, 898), 130, poly=[(510, 955), (512, 925), (560, 880), (640, 850), (800, 880), (935, 890), (935, 915), (880, 970), (790, 1000), (690, 960), (600, 950)], **kw), 1.1),
    }
    for q, _ in T.values():
        q.kw.update(boost=1.25, sigma=6, round=0.10)
    deep = {"wd": (recolour(T["w"][0], (0.74, 0.72, 0.62), 0.85), 0.52), "td": (recolour(T["t"][0], (0.66, 0.70, 0.66), 0.88), 0.52)}
    T = {**{k: (recolour(q, (0.84, 0.93, 0.98), 0.94), w) for k, (q, w) in T.items()}, **deep}
    A = dict(mid=["w", "t", "t", "w", "r0", "l0", "r1"], old=["wd", "td", "td"])        # older, shaded fronds for the lower layer
    d = plate("java-moss-clump")
    T["mat"] = (mat_tile(d, 0.62), 0.36)
    build_atlas("christmas-moss", T, A, vein=0.8, rough=0.68, gain=0.92)


def wrap_noise(r, H, W, s):
    from scipy import ndimage as ndi
    n = ndi.gaussian_filter(r.normal(size=(H, W)), s, mode="wrap")
    return n / n.std()


def pile(size, n, lean, width, dark, light, seed, layers=((0.0, 0.55), (0.5, 1.0)), ss=3):
    """Tileable filament pile cut into layers, seen from above: the same leaning filaments continue from one layer to the next.
    Returns [(rgb, alpha), ...], one per layer."""
    from PIL import Image, ImageDraw
    r = np.random.default_rng(seed)
    W = size*ss
    flow, patch = wrap_noise(r, size, size, 34), wrap_noise(r, size, size, 46)
    ims = [Image.new("RGBA", (W, W), (0, 0, 0, 0)) for _ in layers]
    dr = [ImageDraw.Draw(im) for im in ims]
    dark, light = np.array(dark), np.array(light)
    P = r.uniform(0, size, (n, 2))
    for x, y in P:
        a = 2.2*flow[int(y), int(x)] + r.normal()*0.75
        L, h, cu = lean*r.uniform(0.6, 1.3), r.uniform(0.35, 1.15), r.normal()*0.8
        tone, hue = 1 + 0.05*patch[int(y), int(x)] + np.clip(r.normal()*0.26, -0.45, 0.6), r.normal(size=3)*0.04
        for (t0, t1), d in zip(layers, dr):
            if h < t0 + 0.12:
                continue
            q = np.linspace(t0, min(t1, h), 4)
            px, py = (x + np.cos(a + cu*q)*L*q)*ss, (y + np.sin(a + cu*q)*L*q)*ss
            for edge in (True, False):                          # a dark rim keeps crossing filaments apart
                for k in range(3):
                    c = (dark + (light - dark)*q[k + 1]**1.2)*(tone*(1 + hue) if not edge else 0.72)
                    c = tuple(int(255*np.clip(v, 0, 1)) for v in c) + (255,)
                    w = max(1, int(round((width*(1.1 - 0.45*q[k]) + (0.75 if edge else 0))*ss)))
                    for ox in (0, W, -W):
                        for oy in (0, W, -W):
                            if -20 < px[k] + ox < W + 20 and -20 < py[k] + oy < W + 20:
                                d.line([(px[k] + ox, py[k] + oy), (px[k + 1] + ox, py[k + 1] + oy)], fill=c, width=w)
    out = []
    for im in ims:
        im = np.asarray(im).astype(np.float32)/255
        a = im[..., 3].reshape(size, ss, size, ss).mean((1, 3))
        rgb = (im[..., :3]*im[..., 3:]).reshape(size, ss, size, ss, 3).mean((1, 3))/np.maximum(a[..., None], 1e-3)
        out.append((bleed(rgb, a), a))
    return out


def fuzz(size, n, width, dark, light, seed, ss=4):
    """Strip of short upright filaments rooted along the lower edge, thinning out towards both ends."""
    from PIL import Image, ImageDraw
    r = np.random.default_rng(seed)
    W, H = size[0]*ss, size[1]*ss
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    dark, light = np.array(dark), np.array(light)
    for i in range(n):
        u = np.clip(0.5 + r.normal()*0.21, 0.05, 0.95)
        L = H*r.uniform(0.35, 0.97)*(1 - 1.5*(u - 0.5)**2)
        a, cu, q = np.pi/2 + r.normal()*0.30, r.normal()*0.7, np.linspace(0, 1, 6)
        x = u*W + np.concatenate([[0], np.cumsum(np.cos(a + cu*q[1:]))])*L/5
        y = H - np.concatenate([[0], np.cumsum(np.sin(a + cu*q[1:]))])*L/5
        tone, hue = 1 + r.normal()*0.14, r.normal(size=3)*0.04
        for k in range(5):
            c = tuple(int(255*np.clip(v, 0, 1)) for v in (dark + (light - dark)*q[k + 1])*tone*(1 + hue)) + (255,)
            d.line([(x[k], y[k]), (x[k + 1], y[k + 1])], fill=c, width=max(1, int(round(width*ss*(1.1 - 0.55*q[k])))))
    im = np.asarray(im).astype(np.float32)/255
    a = im[..., 3].reshape(size[1], ss, size[0], ss).mean((1, 3))
    rgb = (im[..., :3]*im[..., 3:]).reshape(size[1], ss, size[0], ss, 3).mean((1, 3))/np.maximum(a[..., None], 1e-3)
    return Tile(bleed(rgb, a), a, kind="leaf", boost=1.3, sigma=4)


def moss_ball():
    """Marimo: a dark core, two layers of filaments lying over it and short fuzz strips."""
    dark, light = (0.135, 0.215, 0.055), (0.38, 0.50, 0.170)
    core = pile(420, 11000, 26, 1.7, np.array(dark)*0.62, np.array(light)*0.60, 11, layers=((0.0, 1.0),))[0]
    ground = np.array(dark, np.float32)*0.45
    T = {"fur": Tile((core[0]*core[1][..., None] + ground*(1 - core[1][..., None])).astype(np.float32), np.ones_like(core[1]), kind="disc", sigma=5)}
    for k, (rgb, a) in enumerate(pile(500, 8200, 28, 1.45, dark, light, 12)):
        T[f"sh{k}"] = Tile(rgb, a, kind="disc", sigma=4, boost=1.15)
    names = []
    for i in range(6):
        T[f"t{i}"] = fuzz((168, 66), 58 + 4*i, 1.5, (0.12, 0.20, 0.05), (0.39, 0.51, 0.18), 20 + i)
        names.append(f"t{i}")
    build_atlas("moss-ball", T, dict(mid=names), vein=0.7, rough=0.85, max_scale=1.0)


def root_strips(cols, hw, **kw):
    im = plate("floater-roots")
    out = []
    for x, xt in cols:
        q = leaf(im, (x, 48), (xt, 1506), hw, solid=False, straighten=False, env=(2, 0), unmult=0.62, over=0.0)
        q.kw.update(boost=1.5, sigma=5, round=0.10, **kw)
        out.append(q)
    return out


def frogbit():
    im = plate("frogbit-rosette")
    H = np.pi/2
    tops = [round_top(im, 635, 249, 238, ang=-H, poly=ellipse(635, 249, 234, 219)),
            round_top(im, 269, 702, 243, ang=np.pi, poly=[(492, 745), (486, 790), (466, 838), (428, 886), (380, 922), (320, 939), (260, 937), (200, 922), (150, 896), (102, 850), (68, 790), (49, 720), (49, 650), (65, 590), (102, 541), (150, 498), (210, 470), (270, 463), (330, 468), (388, 493), (432, 538), (459, 590), (462, 630), (440, 655), (464, 680), (486, 712)]),
            round_top(im, 612, 1006, 220, ang=H, poly=ellipse(612, 1006, 212, 215)),
            round_top(im, 743, 635, 105, ang=-0.35, poly=ellipse(743, 635, 102, 101))]
    tops.append(recolour(tops[2], (1.10, 1.03, 0.95)))
    T = {}
    for i, t in enumerate(tops):
        k = 2.0 if i == 3 else 1.0
        T[f"t{i}"] = (t, k)
        T[f"u{i}"] = (underside(t, (0.62, 0.74, 0.42), 0.58, 0.10, i, 0.45), k*0.8)
    for i, q in enumerate(root_strips([(60, 60), (182, 180), (297, 297), (418, 413)][:3], 62)):
        T[f"r{i}"] = (q, 1.35)
    A = dict(top=["t0", "t1", "t2", "t4", "t3"], under=["u0", "u1", "u2", "u4", "u3"], root=["r0", "r1", "r2"])
    build_atlas("frogbit", T, A, stem=synth_stem((0.55, 0.66, 0.30), (0.45, 0.60, 0.18), 9, w=40), stem_w=40, vein=0.6, rough=0.34)


def red_root():
    im = plate("red-root-floater")
    H = np.pi/2
    tops = [round_top(im, 602, 181, 170, ang=-H+0.5, poly=ellipse(603, 181, 160, 164)),
            round_top(im, 420, 435, 152, ang=np.pi, poly=ellipse(420, 435, 146, 147)),
            round_top(im, 803, 650, 185, ang=0.25, poly=[(727, 618), (708, 570), (715, 530), (745, 490), (800, 472), (860, 478), (915, 520), (950, 570), (966, 640), (953, 700), (925, 745), (880, 790), (820, 820), (750, 818), (690, 793), (650, 755), (638, 715), (690, 690), (725, 640)]),
            round_top(im, 672, 928, 180, ang=0.55, poly=[(585, 880), (574, 840), (600, 792), (650, 767), (710, 759), (770, 782), (808, 825), (830, 890), (828, 960), (798, 1028), (750, 1078), (690, 1098), (620, 1088), (560, 1050), (522, 1000), (514, 940), (540, 905)]),
            round_top(im, 441, 936, 93, ang=np.pi, poly=ellipse(441, 936, 84, 88)),
            round_top(im, 559, 576, 78, ang=np.pi*0.8, poly=ellipse(559, 576, 73, 68)),
            round_top(im, 348, 227, 100, ang=np.pi, poly=ellipse(346, 227, 94, 91))]
    T = {}
    for i, t in enumerate(tops):
        k = (0.9, 0.95, 0.85, 0.85, 1.25, 1.3, 1.25)[i]
        T[f"t{i}"] = (t, k)
        T[f"u{i}"] = (underside(recolour(t, (1.0, 0.72, 0.75)), (0.70, 0.34, 0.34), 0.45, 0.08, i, 0.5), k*0.8)
    for i, q in enumerate(root_strips([(513, 511), (603, 590), (697, 682)], 26)):
        q.kw.update(boost=1.8)
        T[f"r{i}"] = (q, 1.0)
    A = dict(top=[f"t{i}" for i in range(7)], under=[f"u{i}" for i in range(7)], root=["r0", "r1", "r2"])
    build_atlas("red-root-floater", T, A, stem=synth_stem((0.50, 0.10, 0.12), (0.62, 0.16, 0.18), 13, w=32), stem_w=32, vein=0.6, rough=0.42)


def duckweed():
    im = plate("duckweed-cluster")
    H = np.pi/2
    E = [(350, 222, 71, 90, -H), (616, 143, 67, 84, -H), (1082, 272, 62, 76, -H), (395, 787, 79, 91, -H), (714, 450, 58, 90, H), (300, 1088, 61, 82, H), (948, 386, 61, 72, -H), (515, 672, 69, 86, H)]
    T = {}
    for i, (cx, cy, rx, ry, a) in enumerate(E):
        t = round_top(im, cx, cy, max(rx, ry) + 4, ang=a, poly=ellipse(cx, cy, rx*0.95, ry*0.95), pad=1.0)
        T[f"t{i}"] = t
        T[f"u{i}"] = (underside(t, (0.70, 0.76, 0.50), 0.62, 0.10, i, 0.3), 0.6)
    q = root_strips([(60, 60)], 5)[0]
    q = Tile(np.clip(q.rgb*0 + np.array([0.80, 0.82, 0.62], np.float32)*(0.8 + 0.4*q.rgb.mean(2, keepdims=True)), 0, 1), np.ones_like(q.a), kind="leaf", sigma=4)
    T["r0"] = (q, 0.35)
    A = dict(top=[f"t{i}" for i in range(8)], under=[f"u{i}" for i in range(8)], root=["r0"])
    build_atlas("duckweed", T, A, vein=0.7, rough=0.40)


def salvinia():
    im = plate("salvinia-leaves")
    kw = dict(straighten=False, env=(2, 0), solid=True, holes=0)
    ax = [((202, 348), (207, 55), 200), ((620, 378), (632, 32), 200), ((1035, 345), (1037, 42), 205), ((207, 752), (210, 448), 198), ((628, 780), (632, 434), 214), ((1052, 735), (1050, 450), 200),
          ((213, 1170), (217, 850), 200), ((625, 1172), (636, 845), 200), ((1022, 1172), (1045, 852), 205)]
    T = {}
    for i in (0, 1, 3, 4, 5, 7):
        b, t, hw = ax[i]
        # the two lobes reach below the midrib, so the base sits a little lower
        q = leaf(im, (b[0], b[1] + 50), (t[0], t[1] - 4), hw, **kw)
        q.kw.update(sigma=7)
        j = len(T)//2
        T[f"t{j}"] = (q, 1.0)
        T[f"u{j}"] = (underside(q, (0.60, 0.62, 0.34), 0.5, 0.10, i, 0.35), 0.6)
    n = len(T)//2
    for i, q in enumerate(root_strips([(822, 797), (950, 948)], 84)):
        T[f"r{i}"] = (recolour(q, (0.92, 0.80, 0.66)), 0.8)
    A = dict(top=[f"t{i}" for i in range(n)], under=[f"u{i}" for i in range(n)], root=["r0", "r1"])
    build_atlas("salvinia", T, A, stem=synth_stem((0.36, 0.30, 0.14), (0.45, 0.50, 0.20), 15, w=32), stem_w=32, vein=0.9, rough=0.60)


def water_lettuce():
    im = plate("water-lettuce-leaves")
    rows = sheet_rows(components(im))
    T = {}
    for i, c in enumerate([rows[0][0], rows[0][1], rows[0][2], rows[1][0], rows[1][1]]):
        q = leaf(im * 1.0, ((c["x0"] + c["x1"])/2, c["y1"] - 8), ((c["x0"] + c["x1"])/2, c["y0"] - 2), (c["x1"] - c["x0"])/2 + 8, env=(2, 0), straighten=False)
        q.kw.update(sigma=14)
        T[f"t{i}"] = q
    for i, q in enumerate(root_strips([(822, 797), (950, 948)], 84)):
        T[f"r{i}"] = (q, 1.0)
    A = dict(top=[f"t{i}" for i in range(5)], root=["r0", "r1"])
    build_atlas("water-lettuce", T, A, vein=1.3, rough=0.62)


JOBS = {"rotala-rotundifolia": rotala, "ludwigia-super-red": ludwigia, "bacopa-caroliniana": bacopa,
        "hygrophila-polysperma": hygrophila, "alternanthera-reineckii": alternanthera, "water-wisteria": wisteria, "cabomba": cabomba,
        "hornwort": hornwort, "pogostemon-stellatus": pogostemon, "monte-carlo": monte_carlo, "dwarf-hairgrass": hairgrass,
        "java-moss": java_moss, "christmas-moss": christmas_moss, "moss-ball": moss_ball, "frogbit": frogbit,
        "red-root-floater": red_root, "duckweed": duckweed, "salvinia": salvinia, "water-lettuce": water_lettuce}

if __name__ == "__main__":
    for i in sys.argv[1:] or JOBS:
        JOBS[i]()
