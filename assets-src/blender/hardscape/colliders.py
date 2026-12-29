"""Fit the 4 to 14 spheres that stand in for each piece (fish avoidance and water flow).

python colliders.py [<id> ...]      refits shipped GLBs and updates public/assets/hardscape/index.json
Pits and pores are closed first, so spongy stone counts as solid. The spheres then move until they cover the piece
without filling the gaps between branches: uncovered solid costs its distance to the nearest sphere, and empty water
inside a sphere costs its depth.
"""
import json, struct, sys
import numpy as np
from pathlib import Path
from scipy import ndimage as ndi
from scipy.cluster.vq import kmeans2
OUT = Path(__file__).resolve().parents[3] / "public" / "assets" / "hardscape"


def surface(v, f, n, seed=0):
    t = v[f]; a = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1); r = np.random.default_rng(seed); q = r.choice(len(f), n, p=a / a.sum()); return (t[q] * r.dirichlet((1, 1, 1), n)[:, :, None]).sum(1)


def depth(p, c):
    """Signed distance to the union of spheres, and the sphere that gives it."""
    d = np.linalg.norm(p[:, None] - c[None, :, :3], axis=2) - c[None, :, 3]; k = d.argmin(1); return d[np.arange(len(p)), k], k


def fit(v, f, n=14, pore=.009, water=.55, steps=600):
    v = np.asarray(v, float); size = np.ptp(v, axis=0); h = float(np.clip(size.max() / 90, .0008, .004)); pad = int(np.ceil(.024 / h)); lo = v.min(0) - pad * h; g = np.zeros(np.ceil(size / h).astype(int) + 2 * pad + 1, bool)
    i = np.round((surface(v, f, 400000) - lo) / h).astype(int); g[tuple(i.T)] = True; pore = min(pore, size.max() * .05)
    g = ndi.distance_transform_edt(~g) <= pore / h; g = ndi.binary_fill_holes(g); g = ndi.distance_transform_edt(g) > pore / h                                     # close pores, fill, back to size
    g[tuple(i.T)] = True; rng = np.random.default_rng(1); S, E = np.argwhere(g) * h + lo, np.argwhere(~g) * h + lo; w = water * len(E) / len(S)
    s = np.r_[S[rng.choice(len(S), min(len(S), 5000), replace=False)], v[rng.choice(len(v), min(len(v), 1500), replace=False)]]; e = E[rng.choice(len(E), min(len(E), 9000), replace=False)]; best = (np.inf, None); box = v.min(0) - .010, v.max(0) + .010
    for seed in range(3):
        m, k = kmeans2(s, n, minit="++", seed=seed); r = np.array([np.quantile(np.linalg.norm(s[k == j] - m[j], axis=1), .7) if (k == j).any() else .006 for j in range(n)]); c = np.c_[m, r]; a = np.zeros_like(c); b = np.zeros_like(c)
        for t in range(1, steps + 1):
            G = np.zeros_like(c)
            for p, sign, weight in ((s, 1, 1 / len(s)), (e, -1, w / len(e))):
                d, k = depth(p, c); x = (d > 0) if sign > 0 else (d < -.002); q = p[x]; k = k[x]; u = c[k, :3] - q; u /= np.linalg.norm(u, axis=1)[:, None] + 1e-9; np.add.at(G, k, sign * weight * np.c_[u, -np.ones(len(q))])
            a = .9 * a + .1 * G; b = .99 * b + .01 * G * G; c -= .0012 * min(1, 2.2 * (1 - t / steps) + .02) * (a / (1 - .9 ** t)) / (np.sqrt(b / (1 - .99 ** t)) + 1e-6)
            c[:, 3] = np.clip(c[:, 3], .004, None); c[:, 3] = np.minimum(c[:, 3], np.minimum(c[:, :3] - box[0], box[1] - c[:, :3]).min(1).clip(.004))
        L = np.maximum(depth(s, c)[0], 0).mean() + w * np.maximum(-depth(e, c)[0] - .002, 0).mean()
        if L < best[0]: best = L, c
    c = best[1]; return c[np.argsort(-c[:, 3])]


def quality(v, f, c):
    """Share of the surface more than 15 mm outside the spheres, the worst distance, and the 95th percentile of overshoot."""
    d = depth(surface(np.asarray(v, float), f, 6000, 3), np.asarray(c, float))[0]; return np.mean(d > .015), d.max(), np.quantile(-d, .95)


def lod0(path):
    b = path.read_bytes(); n = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + n]); B = b[28 + n:]; p = next(m for m in j["meshes"] if m["name"] == "lod0")["primitives"][0]
    def acc(i): a = j["accessors"][i]; o = j["bufferViews"][a["bufferView"]].get("byteOffset", 0) + a.get("byteOffset", 0); t, k = {5126: "<f4", 5123: "<u2", 5125: "<u4"}[a["componentType"]], {"SCALAR": 1, "VEC3": 3}[a["type"]]; return np.frombuffer(B, t, k * a["count"], o).reshape(-1, k)
    return acc(p["attributes"]["POSITION"]).astype(float), acc(p["indices"]).reshape(-1, 3).astype(int)


if __name__ == "__main__":
    dry = "--dry" in sys.argv; ids = [a for a in sys.argv[1:] if a != "--dry"]; new = {}
    for e in json.loads((OUT / "index.json").read_text("utf8")):
        if ids and e["id"] not in ids: continue
        v, f = lod0(OUT / f"{e['id']}.glb"); c = fit(v, f); new[e["id"]] = [[round(float(x), 4) for x in s] for s in c]; a, b = quality(v, f, e["colliders"]), quality(v, f, c)
        print(f"{e['id']:24s} uncovered {a[0]:4.0%} -> {b[0]:4.0%}   worst {a[1] * 1000:4.0f} -> {b[1] * 1000:4.0f} mm   overshoot {a[2] * 1000:3.0f} -> {b[2] * 1000:3.0f} mm   radii {c[-1, 3] * 1000:.0f} to {c[0, 3] * 1000:.0f} mm", flush=True)
    if not dry:
        p = OUT / "index.json"; old = json.loads(p.read_text("utf8"))
        for e in old: e["colliders"] = new.get(e["id"], e["colliders"])
        p.write_text("[\n" + ",\n".join("  " + json.dumps(o, ensure_ascii=False) for o in old) + "\n]\n", "utf8")
