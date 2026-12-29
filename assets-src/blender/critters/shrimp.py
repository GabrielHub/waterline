"""Dwarf shrimp: blender ... --python shrimp.py -- cherry-shrimp [more ids]
Shell plates are Coons patches digitised on the lateral reference plate, inflated to 3D, so plate pigment lands exactly where it belongs.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from critlib import *

# Digitised in zoomed crops: tag a: x = 120 + X / 2.4, y = 350 + Y / 2.4; b: x = 580 + X / 2.1, y = 350 + Y / 2.1; l: x = 180 + X / 2.4, y = 560 + Y / 2.4; t: tail tile, X / 3 + 1270, Y / 3 + y0.
A = lambda *p: np.array([(120 + x / 2.4, 350 + y / 2.4) for x, y in p]); B = lambda *p: np.array([(580 + x / 2.1, 350 + y / 2.1) for x, y in p])
L = lambda *p: np.array([(180 + x / 2.4, 560 + y / 2.4) for x, y in p]); T = lambda y0, *p: np.array([(1270 + x / 3, y0 + y / 3) for x, y in p])

CHERRY = dict(
    plate="critters/cherry-shrimp.png", x=(152, 1505), eye=(302, 475, 22), rost=(A((78, 265), (150, 243), (290, 228), (440, 206), (560, 200), (690, 188)), A((78, 265), (180, 288), (290, 292), (380, 285), (520, 262), (690, 240))),
    car=dict(T=A((500, 208), (560, 203), (680, 190), (780, 184), (900, 182), (1000, 183), (1080, 190), (1200, 208), (1305, 228)), L=A((500, 208), (508, 260), (508, 330), (480, 375), (470, 400), (490, 460), (480, 510)),
             R=B((177, 195), (190, 260), (200, 320), (224, 385), (222, 455), (200, 525), (162, 582)), B=A((480, 510), (520, 575), (610, 640), (700, 682), (800, 716), (950, 741), (1100, 742), (1200, 715), (1290, 665))),
    segs=[dict(T=B((177, 195), (250, 178), (330, 168), (395, 172)), L=B((177, 195), (190, 260), (200, 320), (224, 385), (222, 455), (195, 540), (170, 590)), R=B((395, 172), (405, 235), (420, 310), (435, 370), (410, 410), (383, 450), (372, 530), (362, 590), (322, 665)), B=B((170, 590), (185, 640), (215, 668), (255, 682), (295, 675), (322, 665))),
          dict(T=B((395, 172), (470, 160), (550, 157), (610, 162), (640, 168)), L=B((395, 172), (405, 235), (420, 310), (435, 370), (410, 410), (383, 450), (372, 530), (362, 590), (322, 665)), R=B((640, 168), (655, 240), (672, 330), (672, 362), (710, 420), (733, 480), (730, 560), (710, 610), (672, 645)), B=B((322, 665), (345, 690), (380, 702), (450, 700), (540, 692), (610, 675), (672, 645))),
          dict(T=B((640, 168), (720, 168), (800, 175), (880, 190)), L=B((640, 168), (655, 240), (672, 330), (672, 362), (710, 420), (733, 480), (730, 560), (710, 610), (672, 645)), R=B((880, 190), (888, 260), (890, 330), (888, 372), (915, 430), (937, 490), (932, 550), (905, 597)), B=B((672, 645), (690, 650), (750, 652), (820, 645), (860, 625), (905, 597))),
          dict(T=B((880, 190), (980, 200), (1040, 212), (1068, 228)), L=B((880, 190), (888, 260), (890, 330), (888, 372), (915, 430), (937, 490), (932, 550), (905, 597)), R=B((1068, 228), (1073, 290), (1072, 375), (1100, 430), (1122, 490), (1118, 525)), B=B((905, 597), (940, 580), (1000, 586), (1050, 580), (1095, 558), (1118, 525))),
          dict(T=B((1068, 228), (1140, 240), (1210, 252), (1240, 262)), L=B((1068, 228), (1073, 290), (1072, 375), (1100, 430), (1118, 480), (1122, 500)), R=B((1240, 262), (1245, 330), (1238, 385), (1262, 440), (1285, 490), (1283, 515)), B=B((1122, 500), (1160, 518), (1220, 529), (1270, 525), (1283, 515))),
          dict(T=B((1240, 262), (1330, 275), (1430, 295), (1500, 320), (1538, 340)), L=B((1240, 262), (1245, 330), (1238, 385), (1262, 440), (1280, 478)), R=B((1538, 340), (1535, 395), (1525, 425), (1485, 450), (1472, 488)), B=B((1280, 478), (1350, 486), (1420, 490), (1472, 488)))],
    legs=[(L((865, 285), (650, 404), (607, 548), (565, 730), (572, 798)), 15), (L((1095, 275), (1045, 410), (1140, 525), (1270, 680), (1295, 745)), 15)],
    exo=(T(480, (230, 130), (400, 118), (560, 128), (690, 150)), (10, 28, 36, 14)), endo=(T(480, (310, 172), (450, 225), (580, 270), (700, 308)), (8, 30, 38, 12)), telson=(T(480, (125, 165), (250, 215), (400, 278), (570, 350)), (55, 45, 30, 4)),
    pleo=(B((345, 690), (190, 770)), 14), ped=(A((380, 350), (95, 335)), 20), scale=(A((380, 420), (30, 398)), 12), face=(300, 535), ant=("#e9b9a8", "#a81414"), grade=(0.90, 1.22), tint="#c9685c", rough=0.24)
CRYSTAL = dict(
    plate="critters/crystal-red-shrimp.png", x=(188, 1510), eye=(281, 413, 23), rost=(A((160, 95), (230, 72), (330, 52), (470, 38), (560, 31), (660, 25)), A((160, 95), (240, 108), (330, 116), (400, 100), (520, 85), (660, 75))),
    car=dict(T=A((470, 42), (560, 33), (660, 26), (760, 24), (860, 28), (960, 38), (1060, 58), (1130, 75), (1190, 92)), L=A((470, 42), (472, 100), (465, 180), (432, 235), (447, 290), (445, 340), (436, 390)),
             R=B((70, 80), (85, 130), (105, 200), (118, 260), (118, 330), (110, 400), (90, 455), (44, 520)), B=A((436, 390), (480, 440), (540, 490), (640, 545), (740, 590), (830, 615), (940, 632), (1030, 630), (1100, 618), (1155, 602))),
    segs=[dict(T=B((70, 80), (150, 70), (250, 72)), L=B((70, 80), (85, 130), (105, 200), (118, 260), (118, 330), (110, 400), (98, 455)), R=B((250, 72), (262, 130), (285, 200), (305, 270), (300, 320), (303, 400), (307, 480), (295, 540), (288, 565)), B=B((98, 455), (105, 510), (130, 560), (170, 580), (220, 586), (260, 578), (288, 565))),
          dict(T=B((250, 72), (330, 55), (410, 51), (478, 60)), L=B((250, 72), (262, 130), (285, 200), (305, 270), (300, 320), (303, 400), (307, 480), (295, 540), (288, 565)), R=B((478, 60), (492, 120), (515, 190), (528, 265), (515, 330), (522, 410), (525, 480), (512, 520), (500, 545)), B=B((288, 565), (320, 585), (360, 593), (410, 594), (450, 580), (500, 545))),
          dict(T=B((478, 60), (560, 50), (650, 47), (730, 60), (805, 82)), L=B((478, 60), (492, 120), (515, 190), (528, 265), (515, 330), (522, 410), (525, 480), (512, 520), (500, 545)), R=B((805, 82), (805, 150), (808, 240), (805, 285), (830, 335), (852, 390), (860, 440), (850, 490), (838, 510)), B=B((500, 545), (540, 575), (600, 580), (640, 570), (720, 570), (780, 550), (838, 510))),
          dict(T=B((805, 82), (880, 87), (950, 102), (1007, 122)), L=B((805, 82), (805, 150), (808, 240), (805, 285), (830, 335), (852, 390), (860, 440), (858, 470)), R=B((1007, 122), (1002, 190), (996, 270), (1015, 320), (1028, 380), (1030, 430), (1010, 475)), B=B((858, 470), (880, 487), (940, 500), (980, 495), (1010, 475))),
          dict(T=B((1007, 122), (1090, 133), (1168, 152)), L=B((1007, 122), (1002, 190), (996, 270), (1015, 320), (1028, 380), (1030, 430)), R=B((1168, 152), (1165, 220), (1155, 290), (1180, 350), (1190, 390), (1185, 425), (1165, 447)), B=B((1030, 430), (1060, 443), (1110, 450), (1165, 447))),
          dict(T=B((1168, 152), (1260, 168), (1350, 188), (1420, 210), (1480, 238)), L=B((1168, 152), (1165, 220), (1155, 290), (1180, 350), (1190, 398)), R=B((1480, 238), (1488, 290), (1480, 345), (1450, 370), (1435, 398)), B=B((1190, 398), (1260, 402), (1350, 401), (1435, 398)))],
    legs=[(L((840, 185), (620, 280), (632, 425), (657, 595), (686, 668)), 16), (L((1020, 185), (1190, 260), (1283, 380), (1385, 545), (1400, 620)), 14)],
    exo=(T(460, (205, 105), (370, 105), (530, 105), (640, 118)), (8, 34, 40, 14)), endo=(T(460, (290, 152), (420, 192), (560, 218), (705, 268)), (8, 32, 44, 12)), telson=(T(460, (75, 145), (180, 170), (320, 195), (455, 238)), (45, 36, 22, 4)),
    pleo=(B((370, 605), (275, 638)), 12), ped=(A((320, 215), (70, 195)), 24), scale=(A((330, 292), (60, 248)), 12), face=(290, 470), ant=("#f3ead9", "#c23a28"), grade=(0.96, 1.10), tint="#efdcc8", rough=0.2)
AMANO = dict(
    plate="critters/amano-shrimp.png", x=(147, 1512), eye=(271, 451, 26), rost=(A((62, 206), (180, 175), (300, 148), (450, 128), (560, 124), (680, 113)), A((62, 206), (130, 218), (240, 205), (380, 180), (520, 160), (680, 150))),
    car=dict(T=A((450, 132), (560, 126), (680, 115), (780, 110), (880, 113), (960, 122), (1040, 140), (1155, 157)), L=A((450, 132), (455, 190), (450, 250), (435, 300), (445, 350), (448, 400), (452, 450)),
             R=B((45, 135), (65, 170), (80, 240), (95, 300), (100, 350), (95, 420), (80, 480), (23, 540)), B=A((452, 450), (490, 490), (560, 540), (650, 585), (730, 610), (820, 630), (900, 638), (1000, 636), (1080, 625), (1132, 612))),
    segs=[dict(T=B((45, 135), (140, 128), (250, 122)), L=B((45, 135), (65, 170), (80, 240), (95, 300), (100, 350), (95, 420), (80, 480), (40, 540)), R=B((250, 122), (262, 190), (275, 270), (290, 325), (315, 360), (305, 440), (290, 490), (275, 540), (262, 585)), B=B((40, 540), (50, 570), (90, 585), (140, 586), (200, 580), (262, 585))),
          dict(T=B((250, 122), (360, 110), (475, 108)), L=B((250, 122), (262, 190), (275, 270), (290, 325), (315, 360), (305, 440), (290, 490), (275, 540), (262, 585)), R=B((475, 108), (490, 160), (505, 240), (525, 300), (560, 345), (585, 410), (590, 470), (580, 540), (560, 580)), B=B((262, 585), (300, 585), (340, 597), (400, 600), (470, 596), (520, 588), (560, 580))),
          dict(T=B((475, 108), (560, 102), (650, 97), (700, 100), (735, 108)), L=B((475, 108), (490, 160), (505, 240), (525, 300), (560, 345), (585, 410), (590, 470), (580, 540), (560, 580)), R=B((735, 108), (748, 170), (762, 250), (775, 295), (805, 345), (822, 410), (820, 480), (800, 530), (770, 560)), B=B((560, 580), (640, 585), (700, 580), (740, 568), (770, 560))),
          dict(T=B((735, 108), (840, 115), (910, 125), (962, 145)), L=B((735, 108), (748, 170), (762, 250), (775, 295), (805, 345), (822, 410), (820, 480), (800, 530), (770, 560)), R=B((962, 145), (975, 200), (975, 280), (1005, 320), (1028, 380), (1030, 450), (1012, 508)), B=B((770, 560), (810, 552), (880, 547), (950, 534), (1012, 508))),
          dict(T=B((962, 145), (1080, 165), (1165, 185)), L=B((962, 145), (975, 200), (975, 280), (1005, 320), (1028, 380), (1030, 450), (1012, 508)), R=B((1165, 185), (1172, 240), (1170, 280), (1185, 320), (1205, 370), (1200, 410), (1170, 455)), B=B((1012, 508), (1060, 490), (1110, 476), (1145, 468), (1170, 455))),
          dict(T=B((1165, 185), (1270, 190), (1370, 200), (1470, 215), (1518, 235)), L=B((1165, 185), (1172, 240), (1170, 280), (1185, 320), (1203, 406)), R=B((1518, 235), (1510, 290), (1505, 330), (1480, 355), (1455, 403)), B=B((1203, 406), (1300, 408), (1390, 407), (1455, 403)))],
    legs=[(L((795, 195), (525, 345), (530, 470), (562, 648), (601, 705)), 15), (L((945, 200), (962, 285), (1040, 375), (1175, 590), (1172, 670)), 14)],
    exo=(T(420, (240, 200), (390, 150), (530, 105), (640, 98), (705, 105)), (6, 32, 54, 60, 26)), endo=(T(420, (300, 225), (420, 238), (560, 265), (690, 250)), (12, 45, 65, 16)), telson=(T(420, (115, 210), (250, 260), (400, 308), (530, 360)), (48, 36, 22, 4)),
    pleo=(B((225, 592), (30, 675)), 14), ped=(A((290, 285), (50, 290)), 22), scale=(A((360, 388), (15, 372)), 10), face=(290, 500), ant=("#d9c4a0", "#8a4420"), grade=(0.74, 1.15), tint="#9a8a68", rough=0.24,
    stripe=0.13, dorsal="#efe2b6")
BLUE_SEG = [dict(T=B((290, 100), (370, 92), (445, 90)), L=B((290, 100), (310, 145), (330, 215), (348, 295), (350, 335), (362, 390), (368, 450), (358, 530), (338, 575)), R=B((445, 90), (462, 140), (480, 210), (498, 285), (530, 345), (560, 395), (577, 460), (575, 530), (562, 565)), B=B((338, 575), (365, 602), (410, 617), (460, 619), (510, 607), (545, 585), (562, 565))),
            dict(T=B((445, 90), (520, 75), (620, 66), (680, 67), (725, 78)), L=B((445, 90), (462, 140), (480, 210), (498, 285), (530, 345), (560, 395), (577, 460), (575, 530), (562, 565)), R=B((725, 78), (738, 140), (750, 215), (755, 275), (785, 330), (803, 380), (810, 440), (805, 495), (795, 520)), B=B((562, 565), (590, 585), (640, 595), (690, 593), (740, 575), (775, 548), (795, 520))),
            dict(T=B((725, 78), (800, 73), (880, 80), (940, 92), (965, 103)), L=B((725, 78), (738, 140), (750, 215), (755, 275), (785, 330), (803, 380), (810, 440), (805, 495), (795, 520)), R=B((965, 103), (968, 170), (965, 250), (962, 285), (980, 350), (988, 410), (984, 455), (972, 492)), B=B((795, 520), (815, 540), (860, 555), (900, 551), (940, 534), (972, 492))),
            dict(T=B((965, 103), (1040, 110), (1110, 128), (1155, 150)), L=B((965, 103), (968, 170), (965, 250), (962, 285), (980, 350), (988, 410), (985, 455)), R=B((1155, 150), (1150, 220), (1140, 300), (1158, 355), (1166, 410), (1162, 440), (1150, 470)), B=B((985, 455), (1010, 480), (1050, 499), (1085, 502), (1120, 491), (1150, 470))),
            dict(T=B((1155, 150), (1240, 160), (1328, 190)), L=B((1155, 150), (1150, 220), (1140, 300), (1158, 355), (1168, 425)), R=B((1328, 190), (1315, 240), (1298, 310), (1300, 390), (1298, 438)), B=B((1168, 425), (1200, 445), (1250, 452), (1298, 438))),
            dict(T=B((1328, 190), (1430, 220), (1500, 248), (1545, 270)), L=B((1328, 190), (1315, 240), (1298, 310), (1300, 398)), R=B((1545, 270), (1535, 330), (1505, 365), (1480, 395), (1470, 423)), B=B((1300, 398), (1380, 413), (1470, 423)))]
BLUE = dict(CHERRY, plate="critters/blue-velvet-shrimp.png", tex=dict(
    car=dict(T=A((470, 92), (600, 88), (700, 80), (800, 70), (900, 64), (1000, 66), (1080, 72), (1160, 90), (1230, 112), (1292, 138)), L=A((470, 92), (472, 150), (468, 215), (445, 270), (457, 310), (452, 365), (437, 420)),
             R=B((163, 118), (180, 175), (195, 240), (198, 290), (205, 330), (221, 375), (210, 430), (190, 475), (160, 513)), B=A((437, 420), (470, 470), (540, 530), (620, 580), (700, 615), (800, 645), (900, 668), (1000, 676), (1080, 674), (1150, 660), (1210, 640), (1265, 607))),
    segs=BLUE_SEG, rost=(A((30, 180), (130, 145), (330, 120), (450, 98), (560, 92), (690, 82)), A((30, 180), (110, 200), (230, 206), (310, 206), (500, 150), (690, 120)))),
    legs=[(L((800, 230), (560, 310), (505, 450), (465, 645), (470, 755)), 14), (L((1085, 210), (1033, 320), (1135, 455), (1290, 635), (1335, 735)), 14)],
    exo=(T(460, (230, 120), (385, 115), (535, 118), (640, 108), (680, 108)), (8, 26, 40, 34, 14)), endo=(T(460, (290, 162), (420, 198), (550, 235), (640, 285)), (8, 24, 38, 14)), telson=(T(460, (125, 130), (250, 180), (400, 245), (525, 318)), (48, 34, 20, 4)),
    pleo=(B((320, 632), (190, 722)), 14), ped=(A((330, 262), (60, 245)), 20), scale=(A((320, 312), (50, 292)), 10), face=(295, 495), ant=("#9cb9e6", "#1c3f94"), face_gain=0.55, grade=(0.92, 1.12), tint="#4c7fd0", rough=0.2, alpha=1.0)
SPECIES = {"cherry-shrimp": CHERRY, "blue-velvet-shrimp": BLUE, "amano-shrimp": AMANO, "crystal-red-shrimp": CRYSTAL}


class Coons:
    """Plate-space patch: top, bottom, left (front) and right (rear) curves. (s, f) in 0..1 to pixels."""
    def __init__(s, d): s.T, s.B, s.L, s.R = (Spline(d[k], tight=True) for k in "TBLR")
    def __call__(s, u, f):
        u, f = np.broadcast_arrays(u, f); e = lambda a: a[..., None]; c, d = clamp(u), clamp(f); p = (e(1 - d) * s.T(c) + e(d) * s.B(c) + e(1 - c) * s.L(d) + e(c) * s.R(d)
            - e((1 - c) * (1 - d)) * s.T(0.0) - e(c * (1 - d)) * s.T(1.0) - e((1 - c) * d) * s.B(0.0) - e(c * d) * s.B(1.0))
        return p


class Strip:
    """Ribbon on the plate: centre line, half width in pixels. (s, t in -1..1) to pixels."""
    def __init__(s, pts, hw, knots=None):
        s.c = Spline(pts, tight=True); s.hw = Curve1(*zip(np.linspace(0, 1, len(hw)), hw)) if np.ndim(hw) else (lambda u: np.full(np.shape(u), float(hw)))
    def __call__(s, u, t):
        d = norm(s.c(clamp(u + 0.01)) - s.c(clamp(u - 0.01))); n = np.stack([-d[..., 1], d[..., 0]], -1); return s.c(clamp(u)) + n * (s.hw(clamp(u)) * t)[..., None]


def build(cid):
    sp = SPECIES[cid]; img = plate(sp["plate"]); soft = plate(sp["plate"], 5); x0, x1 = sp["x"]; k = 1 / (x1 - x0); xc = (x0 + x1) / 2; ex, ey, er = sp["eye"]; parts = []
    bg = np.median(img[10:60, 600:900].reshape(-1, 3), 0) * sp["grade"][0]; stripe = sp.get("stripe", 0.03)
    car, segs = Coons(sp["car"]), [Coons(d) for d in sp["segs"]]; tx = sp.get("tex", sp); tcar, tsegs = Coons(tx["car"]), [Coons(d) for d in tx["segs"]]
    zb = car.B(0.75)[1]; lift = 0.102                                  # belly line of the carapace sits this far above the sand
    X = lambda px: (xc - px) * k; Z = lambda py: (zb - py) * k + lift; mid = Z(car.T(0.8)[1]) * 0.45 + Z(zb) * 0.55

    # posture: the abdomen arches over segment 3 and droops to the tail
    xs = np.linspace(0.6, -0.8, 1400); th = np.radians(Curve1((-0.8, -34), (-0.5, -33), (-0.36, -30), (-0.22, -20), (-0.08, -4), (0.04, 5), (0.12, 2), (0.2, 0), (0.6, 0))(xs[::-1])[::-1]); h = xs[0] - xs[1]
    cx = xs[0] - np.r_[0, np.cumsum(np.cos(th[1:]) * h)]; cz = mid + np.r_[0, np.cumsum(np.sin(th[1:]) * h)]
    def bend(P):
        f = lambda a: np.interp(-P[..., 0], -xs, a); t, dz = f(th), P[..., 2] - mid; return np.stack([f(cx) + np.sin(t) * dz, P[..., 1], f(cz) + np.cos(t) * dz], -1)
    along = lambda P: clamp(0.5 - P[..., 0]); W = Curve1((-0.40, 0.020), (-0.34, 0.023), (-0.2, 0.034), (-0.1, 0.045), (0.02, 0.056), (0.12, 0.062), (0.22, 0.063), (0.30, 0.056), (0.36, 0.044), (0.40, 0.034), (0.5, 0.02))

    gain, sat = sp["grade"]
    def colour(px, blur=False): c = sample(soft if blur else img, px[..., 0], px[..., 1]); g = lum(c)[..., None]; return clamp((g + (c - g) * sat) * gain)
    def relief(px, gain):  # fine relief: pale cuticle lines stand proud, pits sink
        return gain * clamp((lum(colour(px)) - lum(colour(px, True))) * 6, -1, 1)
    detail = lambda P: fbm(P, 260, 3, 5)

    # ------------------------------------------------ shell plates
    def shell(name, geo, tex, idx, nu, nq, phimax=128):
        pm = np.radians(phimax); lip, ov = 0.05, 0.16
        def fn(u, q):
            s, c = np.minimum(u, 1), np.minimum(q, 1); phi = c * pm; f = (1 - np.cos(phi)) / (1 - np.cos(pm)); px = geo(clamp(s), f); fwd = np.minimum(s, 0) * (1 - 0.72 * smooth(0.40, 0.58, c) if idx == 2 else 1)
            x, z = X(px[..., 0]) - fwd * (X(geo(0.0, 0.0)[0]) - X(geo(1.0, 0.0)[0])), Z(px[..., 1]); top, bot = Z(geo(clamp(s), 0 * f)[..., 1]), Z(geo(clamp(s), 0 * f + 1)[..., 1])
            x = x - (0.036 * smooth(0.45, 1.0, c) * (1 - smooth(0.0, 0.32, s)) if idx == 0 else 0) - (0.016 * smooth(0.35, 0.55, c) * smooth(0.55, 1.0, s) if idx == 1 else 0); y = W(x) * np.sin(phi) ** 0.88 * (1 - 0.10 * smooth(0.75, 1, c)); cz = lerp(bot, top, 0.52); half = (top - bot) / 2
            inn = 0.055 * (1 - smooth(-ov, 0.30, s)) if idx > 0 else 0 * s                                              # front edge dives under the previous plate
            if idx == 2: inn = inn * (1 - smooth(0.45, 0.62, c)) - 0.05 * smooth(0.5, 0.68, c) * (1 - smooth(0.0, 0.5, s))  # second pleuron overlaps the first
            if idx == 1: inn = inn + 0.035 * smooth(0.45, 0.65, c) * smooth(0.45, 0.95, s)
            inn = inn - 0.013 * smooth(0.8, 0.98, s) + 1.0 * np.maximum(u - 1, 0) * 1.6 + np.maximum(q - 1, 0) * 1.2        # flared rear margin, then a rolled lip
            y = y * (1 - inn) * (1 - 0.52 * smooth(0.30, 0.95, c) * (1 - smooth(0.0, 0.22, s)) ** 1.6 if idx == 0 else 1)          # cheeks curl in under the head
            z = cz + (z - cz) * (1 - inn * 0.9); return bend(np.stack([x, np.where(q <= 0, 0, y), z], -1))
        def paint(c):
            s, q = clamp(np.abs(c["u"]), 0.004, 0.996), clamp(c["v"]); f = (1 - np.cos(q * pm)) / (1 - np.cos(pm)); ft = stripe + (0.975 - stripe) * (0.55 * f + 0.45 * q); px = tex(s, ft)
            col = colour(px); low = smooth(0.78, 1.0, q)
            if "dorsal" in sp:  # pale line along the back, laid on the midline
                P = c["P"]; d, _, rn = spots(P, 0.0075, 11); line = smooth(0.0088, 0.0058, np.abs(P[:, 1]) + 0.0012 * vnoise(P, 160, 6)); col = mix(col, hexc(sp["dorsal"]) * (0.80 + 0.14 * vnoise(P, 90, 7))[:, None], 0.86 * line); col = mix(col, hexc("#7a2f10"), 0.75 * line * smooth(0.0020, 0.0009, d) * (rn > 0.55))
            r = sp["rough"] + 0.10 * detail(c["P"]) + 0.05 * low
            return dict(col=col, rough=r, disp=relief(px, 0.00016) + 0.00006 * detail(c["P"]) + 0.0006 * bump(c["u"], 0.965, 0.03) * (idx < 7), cav=clamp(1 - 0.5 * bump(c["u"], 0.0, 0.05) - 0.5 * smooth(1.0, 1.05, c["u"])))
        lo_u = np.r_[np.array([-ov]) if idx else [], np.linspace(0, 1, nu), 1 + lip]; lo_q = np.r_[np.linspace(0, 1, nq) ** 0.95, 1 + lip]
        an = lambda u, q, P: (along(np.stack([X(geo(clamp(u), 0 * u)[..., 0])], -1)), 0 * u, 0 * u + BODY, 0 * u + 1)
        p = surface(name, fn, lo_u, lo_q, paint, an, sew=True, flip=True); p.open = True; mirrored(p); parts.append(p)
    shell("carapace", car, tcar, 0, 13, 10, 132)
    for i, (g, t) in enumerate(zip(segs, tsegs), 1): shell(f"seg{i}", g, t, i, 6 if i < 6 else 7, 9 if i < 5 else 7, 126 if i < 6 else 165)

    # ------------------------------------------------ rostrum: a toothed blade
    tint = hexc(sp["tint"]); rt, rb = (Spline(p, tight=True) for p in sp["rost"]); trt, trb = (Spline(p, tight=True) for p in tx.get("rost", sp["rost"])); nteeth = 9
    def rfn(u, v):
        a, b = rt(u), rb(u); side = np.cos(2 * np.pi * v); hgt = 0.5 + 0.5 * np.sin(2 * np.pi * v); x = X(lerp(b[..., 0], a[..., 0], hgt)); z = lerp(Z(b[..., 1]), Z(a[..., 1]), hgt)
        saw = (u * nteeth * 1.35) % 1.0; tooth = np.where((u > 0.08) & (u < 0.74), saw, 0) * (0.0044 + 0.0012 * np.sin(np.floor(u * nteeth * 1.35) * 2.4)) * smooth(0.86, 1.0, hgt); th_ = Curve1((0, 0.0006), (0.25, 0.0032), (0.55, 0.0065), (0.8, 0.0125), (1, 0.016))(u)
        return np.stack([x + tooth * 0.9, th_ * side * (0.35 + 0.65 * (1 - np.abs(2 * hgt - 1) ** 3)), z + tooth - 0.0075 * smooth(0.74, 1.0, u)], -1)
    def rpaint(c):
        hgt = 0.5 + 0.5 * np.sin(2 * np.pi * c["v"]); px = lerp(trb(c["u"]), trt(c["u"]), (0.24 + 0.48 * hgt)[..., None]); col = colour(px); dist = np.linalg.norm(lin2srgb(col) - lin2srgb(bg), axis=-1); return dict(col=mix(col, np.broadcast_to(tint, col.shape), 0.8 * smooth(0.24, 0.05, dist)), rough=sp["rough"] + 0.05, disp=relief(px, 0.00012))
    lu = np.unique(np.concatenate([[0, 0.04], *[[i / (nteeth * 1.35) + 0.001, (i + 0.98) / (nteeth * 1.35)] for i in range(1, 9)], [0.8, 0.9, 1.0]]))
    parts.append(surface("rostrum", rfn, lu, np.linspace(-0.25, 0.75, 7), rpaint, lambda u, v, P: (along(P), 0 * u, 0 * u, 0 * u + 1), closed=True))

    # ------------------------------------------------ inner body: muscle, gut and sternum under the shell
    allseg = [car] + segs; rows = [(X(g(s, 0.0)[0]), Z(g(s, 0.0)[1]), Z(g(s, 1.0)[1])) for g in allseg for s in (0.08, 0.5, 0.92)]; rows.sort(); R_ = np.array(rows); fx = X(sp["face"][0])
    topc, botc = Curve1(*[(r[0], r[1]) for r in R_]), Curve1(*[(r[0], r[2]) for r in R_]); xa, xb = X(ex) + 0.012, R_[0, 0] - 0.004
    def cfn(u, v):
        x = lerp(xa, xb, u); hd = smooth(0, 0.16, u); a = 2 * np.pi * v; top, bot = topc(x) - 0.006, botc(x) + 0.010 * smooth(-0.3, -0.1, x); top = lerp(Z(ey) + 0.013, top, hd); bot = lerp(Z(sp["face"][1]) + 0.004, bot, smooth(0.0, 0.17, u) ** 0.7)
        cz_, hh = (top + bot) / 2, (top - bot) / 2; e = (1 - (1 - np.minimum(u / 0.05, 1)) ** 2) ** 0.5; e = np.where(u > 0.999, 0, e)
        x = x - 0.034 * smooth(0.5, -0.9, np.sin(a)) * (1 - u) ** 9; return bend(np.stack([x, (1 - 0.34 * smooth(0.3, -0.8, np.sin(a)) * (1 - smooth(0.0, 0.16, u))) * W(x) * lerp(0.93, 0.86, smooth(0.03, 0.10, u)) * np.cos(a) * e * lerp(0.86, 1, hd), cz_ + hh * np.sin(a) * e], -1))
    fc = colour(np.array([sp["face"]], float), True)[0] * sp.get("face_gain", 1.0); bellyc = np.mean([colour(g(np.linspace(0.2, 0.8, 9), np.full(9, 0.86)), True).mean(0) for g in tsegs[:4]], 0)
    def cpaint(c):
        P = c["P"]; hf = clamp(0.5 + 0.5 * np.sin(2 * np.pi * c["v"])); u = c["u"]; base = np.empty((len(u), 3))
        xq = X(car.T(0.0)[0]) ; m = 0.5 + 0.5 * vnoise(P, 60, 3)
        base = mix(np.broadcast_to(bellyc, base.shape), bellyc * 0.55, 0.5 * m)
        head = 1 - smooth(0.05, 0.2, u); base = mix(base, np.broadcast_to(fc, base.shape), head); return dict(col=base, rough=0.35, disp=0.0010 * fbm(P, 130, 3, 9) + 0.0006 * np.sin(P[:, 0] * 420) * (hf < 0.35))
    parts.append(surface("core", cfn, np.r_[0, 0.02, 0.05, 0.1, np.linspace(0.18, 1, 13)], np.linspace(-0.25, 0.75, 13), cpaint, lambda u, v, P: (along(P), 0 * u, 0 * u, 0 * u + 1), closed=True, uvscale=0.55))

    # ------------------------------------------------ mouthparts: folded mandibles and maxillae that fill the head opening
    xf = X(car.L(0.5)[0]); zt, zl = Z(ey) - 0.010, Z(car.B(0.10)[1]) + 0.004; mc = np.array([xf - 0.009, 0, (zt + zl) / 2])
    def mfn(u, v):
        t, a = np.pi * u, 2 * np.pi * v; f = 0.5 - 0.5 * np.cos(t); w = 0.034 * (1 - 0.40 * f ** 2); return mc + np.stack([(0.021 - 0.008 * f) * np.sin(t) ** 0.8 * np.cos(a) - 0.034 * f ** 1.4, w * np.sin(t) ** 0.7 * np.sin(a), (zt - zl) / 2 * np.cos(t)], -1)
    def mpaint(c):
        P = c["P"]; y = np.abs(P[:, 1]); fold = bump(y + 0.18 * (P[:, 2] - mc[2]), 0.0095, 0.0011) + bump(y, 0, 0.0009) + bump(y - 0.10 * (P[:, 2] - mc[2]), 0.0195, 0.0011) + 0.45 * bump(P[:, 2] - mc[2] - 0.55 * y + 0.004 * vnoise(P, 60, 8), 0.004, 0.0012); hair = 0.5 + 0.5 * np.sin(P[:, 2] * 2600 + 5 * vnoise(P, 180, 2))
        return dict(col=mix(np.broadcast_to(fc, P.shape), np.broadcast_to(bellyc, P.shape), 0.35 + 0.25 * vnoise(P, 60, 9)) * ((1.05 + 0.25 * vnoise(P, 170, 4) + 0.12 * hair) * (1 - 0.45 * clamp(fold)))[:, None], rough=0.42, disp=0.0007 * vnoise(P, 170, 4) - 0.0014 * clamp(fold) + 0.0001 * hair, cav=1 - 0.35 * clamp(fold))
    parts.append(surface("mouth", mfn, np.linspace(0, 1, 9), np.linspace(0, 1, 13), mpaint, lambda u, v, P: (along(P), 0 * u, 0 * u, 0 * u + 1), closed=True))

    # ------------------------------------------------ eyes on short stalks
    r = er * k; ec = np.array([X(ex), 0.030, Z(ey)])
    def efn(u, v): t = np.pi * u; a = 2 * np.pi * v; return ec + r * np.stack([np.sin(t) * np.cos(a) * 1.0, np.cos(t) * 0.94, np.sin(t) * np.sin(a)], -1)
    def epaint(c):
        d, _, rn = spots(c["P"], r * 0.075, 4); fac = np.minimum(d / (r * 0.05), 1); n = c["N"]; warm = hexc("#3a201a") if cid in ("blue-velvet-shrimp", "amano-shrimp") else hexc("#171210")
        return dict(col=mix(hexc("#050404"), warm, 0.25 + 0.5 * smooth(0.0, 0.9, 1 - n[:, 1])) * (0.7 + 0.3 * (1 - fac[:, None])), rough=0.12, disp=0.00012 * (1 - fac))
    p = surface("eye", efn, np.linspace(0, 1, 10), np.linspace(0, 1, 17), epaint, lambda u, v, P: (along(P), 0 * u, 0 * u + EYE, 0 * u + 1), closed=True); mirrored(p); parts.append(p)
    st = Sweep(Spline([(ec[0] - 0.012, 0.006, ec[2] - 0.004), (ec[0] - 0.004, 0.022, ec[2] - 0.001), (ec[0], 0.03, ec[2])]), Curve1((0, 0.009), (0.6, 0.010), (1, r * 0.86)))
    p = tube("stalk", st, [0, 0.35, 0.7, 1], 8, lambda c: dict(col=np.broadcast_to(fc * 0.9 + 0.05, c["P"].shape) * (1 + 0.25 * vnoise(c["P"], 500, 1))[:, None], rough=0.3), lambda u, v, P: (along(P), 0 * u, 0 * u, 0 * u + 1)); mirrored(p); parts.append(p)

    # ------------------------------------------------ limbs textured from digitised plate legs
    tint = hexc(sp["tint"])
    def undirt(c, a): return clamp((c - (1 - a)[..., None] * bg) / a[..., None])
    def limb(name, pts, radii, strip, part, phase, mesh="body", sides=6, lown=None, mirror=True, joints=True, tipfade=None):
        cv = Polyline(pts, 0.10); kn = cv.k; rk = []; low = [0.0]
        for i in range(len(kn) - 1):
            a, b = kn[i], kn[i + 1]; w = (b - a); r0, r1 = radii[i]; rk += [(a + 0.02 * w + 1e-4 * i, r0 * 0.86), (a + 0.12 * w, r0), (b - 0.12 * w, r1), (b - 0.02 * w, r1 * 0.92)]; low += [a + 0.10 * w, (a + b) / 2, b - 0.10 * w, b]
        rc = Curve1(*rk); sw = Sweep(cv, rc, lambda u: rc(u) * 1.12, up=(0.3, 0, 1)); st_ = Strip(*strip); sk = np.linspace(0, 1, 5) if len(kn) == 5 else None; tk = st_.c
        pk = np.array([np.argmin(np.linalg.norm(tk.p - q, axis=1)) for q in strip[0]]) / (len(tk.p) - 1); pk = np.interp(pk, np.linspace(0, 1, len(tk.s)), tk.s)
        mp = (lambda u: np.interp(u, kn, pk)) if len(kn) == len(pk) else (lambda u: u)
        def pp(c):
            t = np.sin(2 * np.pi * c["v"]) * 0.0 + (2 * np.abs(((c["v"] + 0.25) % 1) * 2 - 1) - 1) * 0.55; px = st_(mp(c["u"]), t); col = colour(px); dist = np.linalg.norm(lin2srgb(col) - lin2srgb(bg), axis=-1); a = clamp(0.62 + 1.2 * dist, 0.55, 1); col = mix(col, tint * (0.75 + 0.5 * clamp(lum(col) / lum(bg) - 0.5))[:, None], 0.85 * smooth(0.26, 0.05, dist))
            joint = sum(bump(c["u"], q, 0.012) for q in kn[1:-1]); return dict(col=undirt(col, a), rough=0.3 + 0.08 * detail(c["P"]), disp=relief(px, 0.0001) - 0.0006 * joint, cav=1 - 0.35 * clamp(joint))
        an = lambda u, v, P: (along(P), u, 0 * u + part, 0 * u + phase); p = tube(name, sw, np.unique(low), sides, pp, an, mesh=mesh); parts.append(p)
        if mirror: mirrored(p, phase=(phase + 0.5) % 1)
        return p
    hz = lift + 0.012; la, lb = sp["legs"]; q = 0.001
    R5 = lambda s: [(0.0058 * s, 0.0052 * s), (0.0046 * s, 0.0054 * s), (0.0040 * s, 0.0034 * s), (0.0023 * s, 0.0005)]
    limb("leg3", [(.205, .030, hz), (.300, .080, .100), (.322, .104, .058), (.332, .128, .014), (.322, .135, q)], R5(1), la, LEG, 0.10)
    limb("leg4", [(.172, .030, hz), (.222, .098, .118), (.205, .130, .070), (.186, .160, .015), (.170, .165, q)], R5(1), lb, LEG, 0.45)
    limb("leg5", [(.138, .030, hz), (.140, .094, .124), (.092, .124, .076), (.030, .148, .015), (.014, .150, q)], R5(1), lb, LEG, 0.80)
    # picking legs with small pincers
    limb("leg2", [(.250, .026, hz), (.335, .066, .094), (.383, .064, .056), (.404, .054, .026), (.414, .050, .012)], [(0.0048, 0.0044), (0.0036, 0.0044), (0.0044, 0.0040), (0.0026, 0.0008)], la, LEG, 0.30)
    limb("leg1", [(.280, .022, hz), (.345, .046, .088), (.376, .042, .058), (.390, .033, .036), (.396, .029, .024)], [(0.0046, 0.0042), (0.0036, 0.0044), (0.0044, 0.0042), (0.0026, 0.0008)], la, LEG, 0.62)
    limb("mxp", [(.312, .016, hz + 0.004), (.372, .020, .108), (.415, .018, .096), (.446, .014, .094)], [(0.0052, 0.0050), (0.0046, 0.0042), (0.0038, 0.0008)], (la[0][:4], la[1]), LEG, 0.2)
    for nm, a, b in (("ch2", (.402, .054, .029), (.412, .044, .010)), ("ch1", (.389, .033, .038), (.392, .023, .024))):  # movable finger of the pincer
        limb(nm, [a, tuple(lerp(np.array(a), np.array(b), 0.5) + np.array([.003, -.001, 0])), b], [(0.0016, 0.0018), (0.0018, 0.0005)], (la[0][3:], 8), LEG, 0.3, sides=4)

    # ------------------------------------------------ head appendages
    pz, sz = Z(sp["ped"][0][0][1]), Z(sp["scale"][0][0][1]); px0, px1 = X(sp["ped"][0][0][0]), X(sp["ped"][0][1][0]); sx1 = X(sp["scale"][0][1][0])
    limb("peduncle", [(px0 - 0.03, .010, pz - 0.004), (lerp(px0, px1, .45), .014, pz), (lerp(px0, px1, .75), .015, pz + 0.001), (px1, .016, pz + 0.001)], [(0.0085, 0.0080), (0.0070, 0.0066), (0.0058, 0.0048)], sp["ped"], ANTENNA, 0.0)
    ea, eb = Strip(*sp["exo"]), Strip(*sp["endo"]); ss_ = Strip(*sp["scale"])
    def blade(name, base, yaw, pitch, length, width, strip, part, phase, mesh="fins", cup=0.12, roll=0.0, nu=7, nv=5, fringe=0.10, dense=0.62, hair=70, bendf=False, prof=((0, 0.35), (0.25, 0.8), (0.6, 1), (0.85, 0.82), (1, 0.30)), curl=0.0, g=1.0, thick=False):
        w = Curve1(*prof); R = rot("Z", yaw) @ rot("Y", pitch) @ rot("X", roll); base = np.array(base)
        def fn(u, v):
            t = 2 * v - 1; x = u * length; y = t * width * w(u) + 0.0; z = -cup * width * (t * t) * 1.0 + curl * length * u * u + 0.05 * width * np.exp(-(t / 0.12) ** 2); P = np.stack([-x, y, z], -1) @ R.T + base; return bend(P) if bendf else P
        def pp(c):
            u, t = c["u"], 2 * c["v"] - 1; edge = np.maximum(np.abs(t), 0); px = strip(clamp(u * 0.97 + 0.02), t * 0.86); col = colour(px); d = np.linalg.norm(lin2srgb(col) - lin2srgb(bg), axis=-1)
            a = clamp(dense + 1.3 * d); col = undirt(col, clamp(a, 0.4, 1)); ex_ = np.maximum(smooth(1 - fringe * 1.6, 1 - fringe * 0.7, edge), smooth(1 - fringe, 1 - 0.45 * fringe, u)); ang = np.where(u > 0.9, t * 6 + u * 2, u * hair * 0.35 + edge * 3)
            comb = smooth(0.25, 0.75, 0.5 + 0.5 * np.sin(ang * 2 * np.pi * (1 if hair else 0) * 1.6)); end = np.maximum(smooth(0.94, 1.0, edge), smooth(0.965, 1.0, u)); al = a * (1 - ex_) + ex_ * (0.55 * comb) * (1 - end)
            col = mix(col, np.broadcast_to(clamp(lum(col)[:, None] * 0.5 + 0.35 * np.array(hexc(sp["ant"][0]))), col.shape), ex_ * 0.8); rib = 0.0007 * np.exp(-(t / 0.08) ** 2) + 0.00008 * np.sin(t * 38 + u * 3); return dict(col=col, alpha=al * smooth(0, 0.04, u + 0.02), rough=0.28, disp=rib)
        an = lambda u, v, P: (along(P), g * u, 0 * u + part, 0 * u + phase); p = surface(name, fn, np.linspace(0, 1, nu), np.linspace(0, 1, nv), pp, an, mesh=mesh); parts.append(p); return p
    p = blade("scale", (px0 - 0.004, .020, sz + 0.002), 180 - 10, 0, px1 - px0 + 0.045, 0.012, ss_, ANTENNA, 0.0, cup=0.25, roll=-14, g=0.15, fringe=0.2, dense=0.7); mirrored(p)

    bc = np.array([px0 - 0.038, 0.020, sz + 0.001])
    def bfn(u, v): t = np.pi * u; a = 2 * np.pi * v; return bc + np.stack([0.034 * np.cos(t), 0.0092 * np.sin(t) * np.cos(a), 0.0100 * np.sin(t) * np.sin(a)], -1)
    p = surface("antenna-base", bfn, np.linspace(0, 1, 7), np.linspace(0, 1, 10), lambda c: dict(col=mix(colour(Strip(*sp["ped"])(clamp(0.05 + 0.5 * c["u"]), 0.6 * np.cos(2 * np.pi * c["v"]))), np.broadcast_to(fc, c["P"].shape), 0.35) * (0.95 + 0.2 * vnoise(c["P"], 300, 3))[:, None], rough=0.3, disp=0.0003 * vnoise(c["P"], 300, 3)), lambda u, v, P: (along(P), 0 * u, 0 * u, 0 * u + 1), closed=True); mirrored(p); parts.append(p)

    # tail fan: telson on top, two uropods each side
    te = Strip(*sp["telson"]); bx, bz = X(segs[5].R(0.35)[0]) + 0.012, Z(segs[5].R(0.35)[1])
    tw = Curve1((0, .0175), (0.3, .0155), (0.7, .0095), (0.95, .0045), (1, .002))
    def tfn(u, v): a = 2 * np.pi * v; w = tw(u); return bend(np.stack([bx - u * 0.118, w * np.cos(a), bz + 0.004 - 0.006 * u + w * 0.50 * np.sin(a)], -1))
    def tpaint(c): px = te(c["u"], np.cos(2 * np.pi * c["v"]) * 0.75); return dict(col=colour(px), rough=sp["rough"] + 0.05, disp=relief(px, 0.00012))
    parts.append(surface("telson", tfn, np.linspace(0, 1, 6), np.linspace(-0.25, 0.75, 9), tpaint, lambda u, v, P: (0.86 + 0.14 * u, 0.3 * u, 0 * u + TAIL, 0 * u + 1), closed=True))
    p = blade("endopod", (bx + 0.004, .010, bz - 0.006), 13, 1, 0.142, 0.0195, eb, TAIL, 0.25, bendf=True, cup=0.22, roll=6, g=0.6, dense=0.72); mirrored(p, phase=0.75)
    p = blade("exopod", (bx + 0.004, .014, bz - 0.009), 29, 2, 0.146, 0.0225, ea, TAIL, 0.25, bendf=True, cup=0.22, roll=12, g=0.7, dense=0.72); mirrored(p, phase=0.75)

    # swimmerets: two fringed paddles per segment and side
    ps = Strip(sp["pleo"][0], sp["pleo"][1])
    for i in range(5):
        g = segs[i]; m = g.B(0.55); b = np.array([X(m[0]) + 0.012, 0.022 - 0.002 * i, Z(m[1]) + 0.012]); Lp = 0.082 - 0.007 * i
        for j, (yw, ln, pt) in enumerate(((10, 1.0, 38), (-6, 0.8, 48))):
            p = blade(f"pleo{i}{j}", b + np.array([-0.004 * j, 0.004 - 0.008 * j, 0]), yw, -pt, Lp * ln, 0.0095, ps, GILL, i / 5 + 0.02, bendf=True, cup=0.3, nu=5, nv=4, fringe=0.45, dense=0.5, hair=40, roll=20); mirrored(p)
            if i or j: pass

    # antennae: banded, tapering, in the membrane mesh so that thin ends can fade out
    ca, cb = hexc(sp["ant"][0]), hexc(sp["ant"][1])
    def flag(name, pts, r0, phase, n=16):
        cv = Spline(pts); rc = lambda u: r0 * (1 - 0.80 * np.asarray(u) ** 0.8); sw = Sweep(cv, rc)
        def pp(c): seg_ = c["u"] * cv.length / 0.0065; band = smooth(0.35, 0.6, vnoise(np.c_[c["u"] * cv.length / 0.017, 0 * c["u"], 0 * c["u"] + phase * 9], 1, 3) * 0.5 + 0.5); ring = np.abs((seg_ % 1) - 0.5) * 2; return dict(col=mix(ca, cb, band * 0.85) * (0.8 + 0.2 * smooth(0, 0.35, ring))[:, None], alpha=0.95 - 0.45 * c["u"] ** 1.5, rough=0.35)
        p = tube(name, sw, np.linspace(0, 1, n) ** 1.15, 4, pp, lambda u, v, P: (along(P), u, 0 * u + ANTENNA, 0 * u + phase), mesh="fins", uvscale=0.8); mirrored(p, phase=(phase + 0.5) % 1); parts.append(p)
    ax, az = px1, pz
    flag("ant1a", [(ax - .004, .016, az), (ax + .07, .030, az + .035), (ax + .17, .062, az + .105), (ax + .25, .10, az + .16)], 0.0019, 0.15, 16)
    flag("ant1b", [(ax - .004, .014, az - .002), (ax + .08, .026, az + .002), (ax + .18, .058, az + .010), (ax + .27, .095, az - .015)], 0.0017, 0.40, 16)
    flag("ant2", [(px0 + .03, .024, sz + .002), (px0 + .11, .032, sz + .004), (px0 + .22, .085, sz + .05), (px0 + .22, .20, sz + .14), (px0 + .05, .32, sz + .20), (px0 - .20, .39, sz + .19)], 0.0021, 0.70, 40)
    return parts


if __name__ == "__main__":
    ids = [a for a in sys.argv[sys.argv.index("--") + 1:]] or list(SPECIES)
    for cid in ids:
        reset(); finish(cid, build(cid), body_double=True, ao_dist=0.12, ao_floor=0.3)
