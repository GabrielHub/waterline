"""Triangle counts per plant without Blender. Uses the real atlas when present, otherwise a neutral stand-in."""
import json
import os
import sys
import numpy as np
import species
TEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "renders", "plants2", "tex")
p = (0.5*np.sin(np.linspace(0, np.pi, 64))**0.7).tolist()
fake = dict(uv=[0, 0, 1, 1], aspect=0.35, left=p, right=p, rad=[0.48]*72)


class Any(dict):
    def __missing__(self, k):
        return fake

    def __contains__(self, k):
        return True


for i in sys.argv[1:] or species.PLANTS:
    f = os.path.join(TEX, i + ".json")
    A = json.load(open(f)) if os.path.exists(f) else dict(reg=Any(), age={k: ["a"] for k in ("young", "mid", "old", "top", "under", "root")})
    out = []
    for v in range(3):
        for l in (0, 1):
            B = species.PLANTS[i]["gen"](v, l, A)
            V = B.arrays()[0]
            out.append(f"{B.tris}")
    print(f"{i:26s} {' '.join(out)}  size {np.ptp(V, axis=0).round(3)}")
