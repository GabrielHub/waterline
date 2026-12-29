"""Independent check of the shipped GLBs (no Blender): structure, budgets, materials, textures, thumbnails, and that every port sits on its opening and looks out of it. python check.py [id ...] [--ports]"""
import io, json, os, struct, sys
import numpy as np
from PIL import Image
OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "public", "assets", "equipment"))
IDX = {e["id"]: e for e in json.load(open(os.path.join(OUT, "index.json"), encoding="utf8"))}
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
WANT = "hob-filter canister-intake-outflow-glass canister-intake-outflow-black internal-filter sponge-filter matten-filter-panel heater-rod heater-guarded air-stone air-bar co2-diffuser-glass drop-checker thermometer-glass led-bar-slim led-bar-wood-trim pendant-brass pendant-black glass-lid wave-pump feeding-ring algae-scraper net".split()


def rays(P, D, T):
    """Nearest hit distance of each ray with triangles T (n, 3, 3); inf where nothing is hit."""
    a, e1, e2 = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]; out = []
    for p, d in zip(P, D):
        h = np.cross(d, e2); det = (e1 * h).sum(1); ok = abs(det) > 1e-14; f = np.where(ok, 1 / np.where(ok, det, 1), 0); s = p - a
        u = f * (s * h).sum(1); q = np.cross(s, e1); v = f * (q @ d); t = f * (e2 * q).sum(1)
        t = t[ok & (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > 1e-5)]; out.append(t.min() if len(t) else np.inf)
    return np.array(out)


def surface_distance(p, T):
    """Distance from p to the closest point of any triangle (Ericson)."""
    a, b, c = T[:, 0], T[:, 1], T[:, 2]; n = np.cross(b - a, c - a); L = np.maximum((n * n).sum(1), 1e-30); best = np.full(len(T), np.inf)
    pr = p - n * (((p - a) * n).sum(1) / L)[:, None]; inside = np.ones(len(T), bool)
    for x, y in ((a, b), (b, c), (c, a)):
        inside &= (np.cross(y - x, pr - x) * n).sum(1) >= 0; e = y - x; t = np.clip(((p - x) * e).sum(1) / np.maximum((e * e).sum(1), 1e-30), 0, 1); best = np.minimum(best, np.linalg.norm(p - (x + e * t[:, None]), axis=1))
    return float(np.where(inside, np.linalg.norm(p - pr, axis=1), best).min())


def check_ports(e, T, err):
    """Every port must lie on the model, look out into free space along its direction and, when it is a flat opening, across its whole size."""
    rep = []
    for q in e["ports"]:
        P, D = np.array(q["position"], float), np.array(q["direction"], float); k = q["name"]; around = q.get("around")
        near = surface_distance(P, T); reach = q.get("radius", max(q.get("size", [0.0])) / 2); free = rays([P + D * 5e-4], [D], T)[0]
        if around:
            # openings on the side of a cylinder: most rays from just outside the surface leave freely
            a = np.linspace(0, 2 * np.pi, 24, endpoint=False); ax = 1 if abs(D[1]) > .9 else 2; o = np.zeros((24, 3)); o[:, (ax + 1) % 3], o[:, (ax + 2) % 3] = np.cos(a), np.sin(a)
            f = (rays(P + o * (reach + .003), o, T) > .03).mean(); rep.append(f"{k}: around r={reach:.3f} open {f:.0%}")
            if f < .7: err.append(f"port {k} is blocked at its sides ({f:.0%} open)")
            if surface_distance(P + np.eye(3)[(ax + 1) % 3] * reach, T) > .006: err.append(f"port {k}: no surface at its radius")
            continue
        rep.append(f"{k}: {near * 1000:.1f} mm from the model, free for {'inf' if np.isinf(free) else round(free * 1000)} mm")
        if k in ("heat", "propeller", "uplift", "indicator", "bubble-counter"): continue      # volumes, axes and parts inside the model
        if near > max(.006, reach * 1.15): err.append(f"port {k} floats {near * 1000:.0f} mm away from the model")
        if free < .05: err.append(f"port {k} looks at its own model after {free * 1000:.1f} mm")
        if k in ("outflow", "co2-out", "emitter") and "size" in q:
            u = np.array([1., 0, 0]); w = np.linspace(-.48, .48, 9) * q["size"][0]; f = rays([P + u * x + D * 1e-3 for x in w], [D] * 9, T)
            if f.min() < .05: err.append(f"port {k} is blocked across its width")
    return rep


verbose = "--ports" in sys.argv; bad = 0
for id in [x for x in sys.argv[1:] if x[0] != "-"] or WANT:
    p = os.path.join(OUT, id + ".glb"); err = []
    if not os.path.exists(p) or id not in IDX: print("MISSING", id); bad += 1; continue
    b = open(p, "rb").read(); n = struct.unpack_from("<I", b, 12)[0]; j = json.loads(b[20:20 + n]); bin_ = b[28 + n:]
    e = IDX[id]
    def acc(i):
        a = j["accessors"][i]; v = j["bufferViews"][a["bufferView"]]; c = NC[a["type"]]
        return np.frombuffer(bin_, CT[a["componentType"]], a["count"] * c, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, c)
    names = {q["name"]: q for q in j["nodes"]}; info = []; j_tris = {}
    for k, q in names.items():
        if any(t in q for t in ("rotation", "scale", "translation", "matrix")): err.append(f"{k} has a transform")
        m = j["meshes"][q["mesh"]]; tri = 0; soup = []; lo, hi = np.full(3, 9.), np.full(3, -9.); mats = []
        for pr in m["primitives"]:
            tri += j["accessors"][pr["indices"]]["count"] // 3; v = acc(pr["attributes"]["POSITION"]); lo, hi = np.minimum(lo, v.min(0)), np.maximum(hi, v.max(0)); mt = j["materials"][pr["material"]]["name"]; mats.append(mt)
            soup.append(v[acc(pr["indices"]).astype(np.int64).reshape(-1, 3)].astype(float))
            nn = np.linalg.norm(acc(pr["attributes"]["NORMAL"]), axis=1)
            if abs(nn - 1).max() > .02: err.append(f"{k}/{mt} bad normals")
            if "COLOR_0" in pr["attributes"]: err.append(f"{k} carries COLOR_0")
            if mt == "body":
                uv = acc(pr["attributes"]["TEXCOORD_0"])
                if uv.min() < -.001 or uv.max() > 1.001: err.append(f"{k} UV outside 0..1")
        if k == "lod0" and tri > 14000: err.append(f"lod0 over budget {tri}")
        if k == "lod1" and tri > 2500: err.append(f"lod1 over budget {tri}")
        if k == "lod0" and not (-.06 < lo[1] < .004): err.append(f"base at y={lo[1]:.3f}")
        j_tris[k] = tri; info.append(f"{k}:{tri} y[{lo[1]:.3f},{hi[1]:.3f}] x[{lo[0]:.3f},{hi[0]:.3f}] z[{lo[2]:.3f},{hi[2]:.3f}] {','.join(mats)}")
        if k == "lod0": l0, h0 = lo, hi; T0 = np.concatenate(soup)
    if not {"lod0", "lod1"} <= set(names): err.append("lod0/lod1 missing")
    im = []
    for i in j.get("images", []):
        v = j["bufferViews"][i["bufferView"]]; I = Image.open(io.BytesIO(bin_[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]])); im.append(f"{i.get('name')} {I.format} {I.size[0]}x{I.size[1]} {v['byteLength'] // 1024}k")
    bodym = next((m for m in j["materials"] if m["name"] == "body"), None)
    if bodym and not all(k in bodym for k in ("normalTexture", "occlusionTexture")): err.append("body maps incomplete")
    for q in e["ports"]:
        P = np.array(q["position"]); D = np.array(q["direction"])
        if abs(np.linalg.norm(D) - 1) > .01: err.append(f"port {q['name']} direction not unit")
        if (P < l0 - .02).any() or (P > h0 + .02).any(): err.append(f"port {q['name']} outside bounds {P}")
    rep = check_ports(e, T0, err)
    for k in ("lod0", "lod1"):
        if e["triangles"].get(k) != j_tris.get(k): err.append(f"index lists {e['triangles'].get(k)} triangles for {k}, the file has {j_tris.get(k)}")
    if np.abs(np.array(e["size"]) - (h0 - l0)).max() > .0006: err.append(f"index size {e['size']} but the mesh is {np.round(h0 - l0, 4)}")
    if not 4 <= len(e["colliders"]) <= 14: err.append(f"{len(e['colliders'])} colliders")
    if not os.path.exists(os.path.join(OUT, e["thumb"])): err.append("no thumb")
    print(f"{'FAIL' if err else 'ok  '} {id} {len(b) // 1024} kB | " + " | ".join(info) + f" | {'; '.join(im)} | ports {[q['name'] for q in e['ports']]} | ext {j.get('extensionsUsed')}" + (f"\n      -> {err}" if err else "") + ("".join(f"\n      {r}" for r in rep) if verbose else "")); bad += bool(err)
print("problems:", bad)
