"""One growth recipe per species. Each function returns a Plant for variant k (0..2)."""
import math
import numpy as np
from growth import (Plant, rosette, creeping, rhizome_part, roots, epiphyte, Ribbon, tuber, bulb, lerp, GOLD)

SURFACE = 0.42  # vallisneria reaches the water surface here (metres above the substrate)


def anubias_barteri(at, r, k):
    pl = Plant(at, r, (11, 7, 5, 5, 0.5), (5, 3, 2, 3, 0))
    c = creeping(r, 0.082 + 0.010 * k, heading=0.25 - 0.4 * k, start=(-0.04, -0.01 + 0.012 * k, 0), wander=1.5, z=0.0025)
    pl.extra.append(rhizome_part(c, 0.0046, at.cells["rhizome"], r, 11))
    pl.extra.append(roots(r, c, 0.0046, 20, (0.03, 0.075), 0.0007, at.cells["root"]))
    epiphyte(pl, c, (24, 21, 26)[k], (0.074, 0.100), (0.048, 0.105), 0.0046, el=(0.65, 1.38), spread=(0.25, 1.75), pet_r=(0.0012, 0.0015),
             pet_bend=(-0.45, 0.10), hinge=(-0.80, -0.10), bend=(-0.75, -0.15), side=(-0.25, 0.25), twist=(-0.25, 0.25), roll=(-0.35, 0.35),
             fold=(0.12, 0.30), fold_tip=(0.02, 0.10), cup=(-0.30, 0.02), wave=(0.03, 0.09), freq=(1.2, 2.2), tip=(-0.35, 0.05), bumps=(0.0, 0.015))
    return pl


def anubias_petite(at, r, k):
    pl = Plant(at, r, (8, 5, 3, 4, 0.4), (4, 3, 2, 3, 0))
    c = creeping(r, 0.055, heading=0.15 + k, start=(-0.026 * math.cos(k), -0.026 * math.sin(k), 0), wander=1.6, z=0.0016)
    c2 = creeping(r, 0.038, heading=1.35 + k, start=tuple(c.P[8] - np.array([0, 0, 0.0016])), wander=1.2, z=0.0016, rise=0.3)
    for q, n, nd in ((c, (32, 29, 34)[k], 13), (c2, (18, 19, 17)[k], 9)):
        pl.extra.append(rhizome_part(q, 0.0018, at.cells["rhizome"], r, nd, sides=(7, 4), rows=(16, 4)))
        pl.extra.append(roots(r, q, 0.0018, 11, (0.012, 0.028), 0.00033, at.cells["root"], rows=(6, 3), min_z=-0.012, keep=(1, 0.3)))
        epiphyte(pl, q, n, (0.0175, 0.0245), (0.009, 0.021), 0.0018, el=(0.6, 1.35), spread=(0.25, 1.8), pet_r=(0.00045, 0.0006),
                 pet_bend=(-0.5, 0.1), hinge=(-0.8, -0.15), bend=(-0.7, -0.1), side=(-0.2, 0.2), twist=(-0.25, 0.25), roll=(-0.4, 0.4),
                 fold=(0.12, 0.32), fold_tip=(0.02, 0.1), cup=(-0.3, 0.05), wave=(0.02, 0.07), freq=(1.0, 1.8), tip=(-0.3, 0.05))
    return pl


def java_fern(at, r, k):
    pl = Plant(at, r, (17, 5, 4, 5, 0.6), (7, 3, 0, 3, 0))
    c = creeping(r, 0.075, heading=0.2 + 0.5 * k, start=(-0.035, -0.01, 0), wander=1.6, z=0.0014)
    pl.extra.append(rhizome_part(c, 0.0030, at.cells["rhizome"], r, 11, sides=(8, 4), rows=(18, 5)))
    pl.extra.append(roots(r, c, 0.0030, 34, (0.02, 0.05), 0.00028, at.cells["root"], rows=(6, 3), keep=(1, 0.2)))
    epiphyte(pl, c, (26, 23, 28)[k], (0.125, 0.205), (0.015, 0.035), 0.0030, el=(0.75, 1.42), spread=(0.2, 1.8), pet_r=(0.0008, 0.0011),
             pet_bend=(-0.15, 0.1), bend=(-1.35, -0.30), bend_pow=(0.8, 1.6), side=(-0.35, 0.35), twist=(-0.55, 0.55), roll=(-0.3, 0.3),
             fold=(0.05, 0.22), fold_tip=(-0.05, 0.1), cup=(-0.25, 0.1), wave=(0.16, 0.34), freq=(2.0, 3.8), tip=(-0.5, 0.2), bumps=(0.01, 0.04))
    return pl


def java_fern_narrow(at, r, k):
    pl = Plant(at, r, (14, 3, 3, 4, 0.5), (6, 3, 0, 3, 0))
    c = creeping(r, 0.075, heading=0.1 + 0.7 * k, start=(-0.035, 0, 0), wander=1.6, z=0.0013)
    pl.extra.append(rhizome_part(c, 0.0026, at.cells["rhizome"], r, 13, sides=(7, 4), rows=(16, 5)))
    pl.extra.append(roots(r, c, 0.0026, 28, (0.02, 0.045), 0.00026, at.cells["root"], rows=(6, 3), keep=(1, 0.2)))
    epiphyte(pl, c, (46, 42, 50)[k], (0.105, 0.19), (0.008, 0.02), 0.0026, el=(0.8, 1.5), spread=(0.2, 1.9), tries=10, pet_r=(0.0005, 0.0007),
             bend=(-1.2, -0.2), bend_pow=(0.8, 1.8), side=(-0.4, 0.4), twist=(-0.8, 0.8), roll=(-0.4, 0.4), fold=(0.08, 0.3), fold_tip=(0, 0.1),
             cup=(-0.2, 0.1), wave=(0.08, 0.25), freq=(2.0, 3.5), tip=(-0.5, 0.2))
    return pl


def amazon_sword(at, r, k):
    pl = Plant(at, r, (14, 7, 3, 5, 0.5), (7, 3, 2, 3, 0))
    pl.extra.append(bulb((0, 0, -0.010), 0.010, 0.022, at.cells["petiole"], r))
    rosette(pl, (30, 27, 32)[k], (0.190, 0.250), (0.060, 0.115), el=(1.50, 0.85), crown=0.009, pet_r=(0.0016, 0.0021), pet_bend=(-0.25, 0.05),
            hinge=(-0.22, 0.0), bend=lambda q, a: -lerp(0.20, 1.20, a) * q.uniform(0.75, 1.2), bend_pow=(0.7, 1.3), side=(-0.25, 0.25),
            twist=(-0.35, 0.35), roll=(-0.2, 0.2), fold=(0.10, 0.30), fold_tip=(0.0, 0.1), cup=(-0.25, 0.0), wave=(0.04, 0.13), freq=(1.6, 3.0), tip=(-0.4, 0.1),
            tries=20)
    return pl


def _crypt(pl, crowns, n, L, pet, el, **kw):
    r = pl.rng
    for (x, y), m, s in crowns:
        rosette(pl, m, (L[0] * s, L[1] * s), (pet[0] * s, pet[1] * s), centre=(x, y), el=el, **kw)


def crypt_green(at, r, k):
    pl = Plant(at, r, (15, 5, 4, 4, 0.5), (6, 3, 1 + 1, 3, 0))
    crowns = [((0, 0), 20, 1.0), ((0.034, 0.016), 14, 0.88), ((-0.028, -0.024), 11, 0.78)]
    if k == 1:
        crowns = [((0, 0), 21, 1.0), ((-0.032, 0.022), 15, 0.9), ((0.022, 0.03), 9, 0.68)]
    if k == 2:
        crowns = [((-0.016, 0), 18, 0.95), ((0.028, -0.012), 17, 1.0), ((0.004, 0.034), 10, 0.75)]
    _crypt(pl, crowns, 0, (0.072, 0.098), (0.040, 0.072), (1.48, 0.80), crown=0.004, pet_r=(0.0008, 0.0011), pet_bend=(-0.25, 0.1), hinge=(-0.25, 0.05),
           bend=lambda q, a: -lerp(0.15, 0.95, a) * q.uniform(0.6, 1.3), side=(-0.3, 0.3), twist=(-0.45, 0.45), roll=(-0.25, 0.25), fold=(0.15, 0.40), fold_tip=(0.02, 0.15), cup=(-0.35, 0.05),
           wave=(0.13, 0.26), freq=(2.6, 4.2), tip=(-0.6, 0.1), tries=16)
    return pl


def crypt_brown(at, r, k):
    pl = Plant(at, r, (15, 5, 4, 4, 0.5), (6, 3, 2, 3, 0))
    crowns = [((0, 0), 21, 1.0), ((0.034, -0.018), 14, 0.85), ((-0.030, 0.020), 10, 0.75)]
    if k == 1:
        crowns = [((0.004, 0.004), 24, 1.05), ((-0.034, -0.010), 15, 0.85)]
    if k == 2:
        crowns = [((-0.020, 0.006), 17, 0.95), ((0.026, 0.004), 17, 0.98), ((0.0, -0.032), 10, 0.7)]
    _crypt(pl, crowns, 0, (0.075, 0.105), (0.035, 0.065), (1.45, 0.68), crown=0.004, pet_r=(0.0009, 0.0012), pet_bend=(-0.3, 0.05), hinge=(-0.28, 0.05),
           bend=lambda q, a: -lerp(0.15, 1.0, a) * q.uniform(0.6, 1.3), side=(-0.3, 0.3), twist=(-0.4, 0.4), roll=(-0.25, 0.25), fold=(0.12, 0.35), fold_tip=(0.0, 0.12), cup=(-0.35, 0.05),
           wave=(0.12, 0.24), freq=(2.4, 4.0), bumps=(0.02, 0.05), tip=(-0.6, 0.1), tries=16)
    return pl


def _patch(r, n, radius, sep):
    pts = [np.zeros(2)]
    while len(pts) < n:
        best = max((r.uniform(-1, 1, 2) * radius * (1, 0.85) for _ in range(24)),
                   key=lambda q: min(min(np.linalg.norm(q - p) for p in pts), sep) - 0.25 * max(0, np.linalg.norm(q) - radius * 0.9))
        pts.append(best)
    return pts


def crypt_parva(at, r, k):
    pl = Plant(at, r, (7, 3, 3, 3, 0.3), (4, 3, 0, 3, 0))
    for p in _patch(r, (11, 10, 12)[k], 0.040, 0.021):
        rosette(pl, int(r.integers(9, 14)), (0.019, 0.028), (0.009, 0.019), centre=tuple(p), el=(1.42, 0.50), crown=0.0022, sink=0.002, pet_r=(0.00042, 0.00055),
                pet_bend=(-0.35, 0.1), hinge=(-0.3, 0.0), bend=(-0.6, -0.05), side=(-0.25, 0.25), twist=(-0.4, 0.4), roll=(-0.2, 0.2), fold=(0.15, 0.4),
                fold_tip=(0.05, 0.2), cup=(-0.2, 0.1), wave=(0.02, 0.08), freq=(1.5, 2.5), tries=6, width=(1.05, 1.30))
    return pl


def vallisneria(at, r, k):
    pl = Plant(at, r, (30, 3, 0, 3, 0), (12, 3, 0, 3, 0))
    pts = _patch(r, (7, 6, 8)[k], 0.060, 0.032)
    flow0 = (0.15, -0.2, 0.35)[k]
    cells = [c for c in at.cells if at.cells[c]["kind"] == "leaf"]
    for p in pts:
        n = int(r.integers(7, 10))
        az0 = r.uniform(0, 6.28)
        for i in range(n):
            a = i / (n - 1)
            az = az0 + i * GOLD
            # Inner blades are young and short, the outer ones reach the surface and trail along it.
            ln = lerp(0.16, 0.50, min(1, a / 0.25)) if a < 0.25 else r.uniform(0.36, 0.72)
            b = (p[0] + math.cos(az) * 0.004 * (0.3 + a), p[1] + math.sin(az) * 0.004 * (0.3 + a), -0.004)
            l = Ribbon(at, cells[r.integers(len(cells))], ln, b, az, 1.45 - 0.28 * a, r.uniform(0.0038, 0.0056), SURFACE - r.uniform(0.0015, 0.009),
                       flow0 + r.normal(0, 0.50), r.uniform(0.06, 0.17), r, lazy=r.uniform(0.05, 0.55))
            l.detail = 0.55 + 0.5 * ln / 0.7
            pl.clump.leaves.append(l)
    c0 = at.cells["root"]
    pl.extra.append(lambda lod: [])
    return pl


def dwarf_sagittaria(at, r, k):
    pl = Plant(at, r, (10, 3, 0, 3, 0), (5, 3, 0, 3, 0))
    for p in _patch(r, (11, 10, 12)[k], 0.055, 0.026):
        rosette(pl, int(r.integers(9, 13)), (0.075, 0.125), (0, 0), centre=tuple(p), el=(1.48, 0.85), crown=0.0032, sink=0.003, young=0.5, old=0.9,
                bend=lambda q, a: -lerp(0.2, 1.15, a) * q.uniform(0.6, 1.3), bend_pow=(0.8, 1.5), side=(-0.3, 0.3), twist=(-0.5, 0.5), roll=(-0.2, 0.2),
                fold=(0.25, 0.5), fold_tip=(0.05, 0.2), cup=(-0.1, 0.2), tries=6, width=(0.48, 0.66))
    return pl


def bucephalandra(at, r, k):
    pl = Plant(at, r, (12, 5, 3, 4, 0.5), (5, 3, 2, 3, 0))
    c = creeping(r, 0.065, heading=0.3 - 0.5 * k, start=(-0.032, 0, 0), wander=1.6, z=0.0010)
    c2 = creeping(r, 0.040, heading=1.6 - 0.5 * k, start=tuple(c.P[9] - np.array([0, 0, 0.0010])), wander=1.2, z=0.0010, rise=0.3)
    for q, n in ((c, (29, 27, 31)[k]), (c2, (16, 17, 15)[k])):
        pl.extra.append(rhizome_part(q, 0.0021, at.cells["rhizome"], r, 12, sides=(7, 4), rows=(16, 4)))
        pl.extra.append(roots(r, q, 0.0021, 12, (0.015, 0.035), 0.0004, at.cells["root"], rows=(6, 3), min_z=-0.013, keep=(1, 0.3)))
        epiphyte(pl, q, n, (0.032, 0.047), (0.010, 0.026), 0.0021, el=(0.5, 1.3), spread=(0.25, 1.8), pet_r=(0.0005, 0.0007), pet_bend=(-0.4, 0.15),
                 hinge=(-0.6, -0.05), bend=(-0.8, -0.1), side=(-0.3, 0.3), twist=(-0.4, 0.4), roll=(-0.35, 0.35), fold=(0.12, 0.35), fold_tip=(0, 0.12),
                 cup=(-0.3, 0.05), wave=(0.10, 0.22), freq=(2.0, 3.4), tip=(-0.5, 0.1))
    return pl


def red_tiger_lotus(at, r, k):
    pl = Plant(at, r, (17, 13, 9, 6, 0.0), (8, 5, 4, 3, 0))
    pl.extra.append(bulb((0, 0, -0.012), 0.011, 0.022, at.cells["bulb"], r))
    pl.extra.append(roots(r, creeping(r, 0.012, start=(-0.006, 0, 0), z=0.002), 0.006, 10, (0.02, 0.04), 0.0005, at.cells["root"]))
    n = (13, 11, 14)[k]
    rosette(pl, n, (0.082, 0.125), (0.085, 0.155), el=(1.40, 0.50), crown=0.006, sink=-0.004, young=0.5, old=0.95, pet_r=(0.0011, 0.0014),
            pet_bend=lambda q, a: q.uniform(-0.1, 0.35) * a, hinge=lambda q, a: -lerp(0.55, 0.75, a) + q.normal(0, 0.18), bend=(-0.55, 0.10), back_bend=(-0.7, 0.2),
            side=(-0.1, 0.1), twist=(-0.1, 0.1), roll=(-0.3, 0.3), fold=(0.05, 0.24), fold_tip=(-0.02, 0.10), cup=(-0.45, 0.35), wave=(0.08, 0.17),
            freq=(1.8, 3.0), tries=26, flat=1.0, inset=1.0)
    return pl


def aponogeton(at, r, k):
    pl = Plant(at, r, (30, 5, 5, 5, 0.75), (13, 3, 2, 3, 0))
    pl.extra.append(bulb((0, 0, -0.010), 0.009, 0.018, at.cells["bulb"], r))
    rosette(pl, (18, 16, 20)[k], (0.20, 0.28), (0.07, 0.12), el=(1.50, 0.90), crown=0.006, pet_r=(0.0012, 0.0016), pet_bend=(-0.2, 0.05), hinge=(-0.15, 0.05),
            bend=lambda q, a: -lerp(0.3, 1.5, a) * q.uniform(0.7, 1.25), bend_pow=(0.7, 1.5), side=(-0.5, 0.5), twist=(-0.9, 0.9), roll=(-0.3, 0.3), fold=(0.05, 0.25),
            fold_tip=(0, 0.1), cup=(-0.2, 0.1), wave=(0.26, 0.44), freq=(5.0, 7.0), tip=(-0.5, 0.2), tries=16)
    return pl


def bolbitis(at, r, k):
    pl = Plant(at, r, (17, 9, 5, 5, 0.85), (8, 5, 2, 3, 0))
    c = creeping(r, 0.075, heading=0.2 + 0.5 * k, start=(-0.035, 0, 0), wander=1.6, z=0.0013)
    pl.extra.append(rhizome_part(c, 0.0030, at.cells["rhizome"], r, 9, sides=(8, 4), rows=(18, 5), knob=0.2))
    pl.extra.append(roots(r, c, 0.0030, 26, (0.02, 0.045), 0.0003, at.cells["root"], rows=(6, 3), keep=(1, 0.2)))
    epiphyte(pl, c, (17, 15, 18)[k], (0.115, 0.170), (0.045, 0.080), 0.0030, el=(0.8, 1.4), spread=(0.25, 1.8), tries=20, pet_r=(0.0006, 0.0008), pet_bend=(-0.35, 0.05),
             hinge=(-0.35, -0.05), bend=(-0.9, -0.2), side=(-0.25, 0.25), twist=(-0.35, 0.35), roll=(-0.3, 0.3), fold=(0.02, 0.22), fold_tip=(-0.05, 0.1),
             cup=(-0.45, 0.0), wave=(0.06, 0.14), freq=(3.0, 5.0), bumps=(0.03, 0.07), tip=(-0.5, 0.1), width=(0.88, 1.08))
    return pl


def water_sprite(at, r, k):
    pl = Plant(at, r, (18, 9, 5, 5, 0.9), (8, 5, 2, 3, 0))
    rosette(pl, (20, 18, 22)[k], (0.15, 0.215), (0.05, 0.10), el=(1.50, 0.70), crown=0.006, young=0.45, pet_r=(0.0014, 0.0019), pet_bend=(-0.2, 0.1), hinge=(-0.2, 0.05),
            bend=lambda q, a: -lerp(0.2, 1.0, a) * q.uniform(0.7, 1.3), side=(-0.3, 0.3), twist=(-0.4, 0.4), roll=(-0.4, 0.4), fold=(0.0, 0.25), fold_tip=(-0.1, 0.1),
            cup=(-0.6, 0.2), wave=(0.10, 0.22), freq=(1.6, 3.0), bumps=(0.06, 0.13), tip=(-0.4, 0.3), tries=18, width=(0.85, 1.1))
    pl.extra.append(roots(r, creeping(r, 0.012, start=(-0.006, 0, 0), z=0.002), 0.004, 14, (0.02, 0.04), 0.0004, at.cells["root"]))
    return pl


def banana_plant(at, r, k):
    pl = Plant(at, r, (13, 11, 8, 5, 0.0), (6, 5, 3, 3, 0))
    n = (13, 11, 14)[k]
    az0 = r.uniform(0, 6.28)
    for i in range(n):
        a = i / (n - 1)
        az = az0 + i * GOLD
        rr = 0.0025 + 0.0035 * a
        pl.extra.append(tuber(r, (math.cos(az) * rr, math.sin(az) * rr, 0.015 - 0.005 * a), az, lerp(-0.55, 0.15, r.uniform(0, 1)) - 0.25 * (1 - a),
                              r.uniform(0.024, 0.036), r.uniform(0.0030, 0.0040), at.cells["tuber"], r.uniform(-1.3, -0.5)))
    rosette(pl, (13, 11, 14)[k], (0.040, 0.062), (0.055, 0.125), el=(1.50, 0.75), crown=0.004, sink=-0.015, young=0.55, old=0.95, pet_r=(0.0006, 0.0008),
            pet_bend=(-0.2, 0.3), pet_side=(-0.5, 0.5), hinge=lambda q, a: -lerp(0.75, 0.75, a) + q.normal(0, 0.2), bend=(-0.35, 0.25), back_bend=(-0.4, 0.3), roll=(-0.3, 0.3),
            fold=(0.0, 0.14), cup=(-0.2, 0.25), wave=(0.03, 0.08), freq=(1.2, 2.2), tries=26, flat=1.0, inset=1.0)
    return pl


BUILD = {
    "anubias-barteri": anubias_barteri, "anubias-nana-petite": anubias_petite, "java-fern": java_fern, "java-fern-narrow": java_fern_narrow,
    "amazon-sword": amazon_sword, "crypt-wendtii-green": crypt_green, "crypt-wendtii-brown": crypt_brown, "crypt-parva": crypt_parva,
    "vallisneria": vallisneria, "dwarf-sagittaria": dwarf_sagittaria, "bucephalandra": bucephalandra, "red-tiger-lotus": red_tiger_lotus,
    "aponogeton-crispus": aponogeton, "bolbitis": bolbitis, "water-sprite": water_sprite, "banana-plant": banana_plant,
}
