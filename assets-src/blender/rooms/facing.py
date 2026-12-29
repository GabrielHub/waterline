"""Finds surfaces of a finished room that show their back to the viewer (they would be missing or black in the app).

    python facing.py <room> [rays per viewpoint]

Shoots rays from the corners of the orbit in docs/assets.md into public/assets/rooms/<room>/room.glb and reports, per
material, how many first hits are back faces."""
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from roomcheck import ROOT, read_glb

EYES = [(0, .45, 1.6), (-1.9, .55, 2.9), (1.9, .55, 2.9), (-1.9, .5, .8), (1.9, .5, .8), (0, 1.0, 2.8), (0, .1, 1.0)]


def main(room, rays=2500):
    P = read_glb(ROOT / f"public/assets/rooms/{room}/room.glb")
    tri = np.concatenate([p["v"][p["f"]] for p in P])
    mid = np.concatenate([np.full(len(p["f"]), i) for i, p in enumerate(P)])
    double = np.array([bool(p["mat"].get("doubleSided")) or p["mat"].get("alphaMode") == "BLEND" for p in P])
    e1, e2 = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    n = np.arange(rays) + .5
    y, ph = 1 - 2 * n / rays, n * np.pi * (1 + 5 ** .5)
    s = np.sqrt(1 - y * y)
    D = np.stack([s * np.cos(ph), y, s * np.sin(ph)], 1)
    bad = {}
    for eye in EYES:
        T = np.array(eye) - tri[:, 0]
        Q = np.cross(T, e1)
        e2Q = (e2 * Q).sum(1)
        for v in D:
            h = np.cross(v, e2)
            det = (e1 * h).sum(1)
            with np.errstate(divide="ignore", invalid="ignore"):
                u, w, t = (T * h).sum(1) / det, Q @ v / det, e2Q / det
            t = np.where((np.abs(det) > 1e-14) & (u >= 0) & (w >= 0) & (u + w <= 1) & (t > 1e-3) & ~(P_glass(P)[mid]), t, np.inf)
            i = int(np.argmin(t))
            name = P[mid[i]]["name"] if np.isfinite(t[i]) else "nothing (hole)"
            r = bad.setdefault(name, [0, 0, []])
            r[0] += 1
            if not np.isfinite(t[i]) or (det[i] < 0 and not double[mid[i]]):     # det > 0: seen from the front
                r[1] += 1
                r[2].append((np.array(eye) + v * (t[i] if np.isfinite(t[i]) else 5)).round(2).tolist())
    for k, (a, b, w) in sorted(bad.items()):
        print(f"  {k:28s} {a:6d} rays  {b:5d} back faces  {w[:4] if b else ''}")


_glass = {}


def P_glass(P):
    if id(P) not in _glass:
        _glass[id(P)] = np.array([p["mat"].get("alphaMode") == "BLEND" for p in P])
    return _glass[id(P)]


if __name__ == "__main__":
    main(sys.argv[1], *(int(x) for x in sys.argv[2:3]))
