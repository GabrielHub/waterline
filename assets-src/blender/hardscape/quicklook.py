"""Small CPU path tracer for look-dev of finished GLBs when the GPU is busy: same light rig and views as preview.py.

python quicklook.py <out.png> <id> [<id> ...] [--size 700] [--spp 24] [--lod 1]
Reads the shipped GLB itself (positions, tangents, WebP textures), so it also checks what three.js will see.
"""
import io, json, struct, sys
import numpy as np
from numba import njit, prange
from PIL import Image
from catalog import CATALOG
from core import ROOT, J
from shade import lin

VIEWS = [(-25, 12, 1.0, (0, 0, 0)), (50, 32, 1.0, (0, 0, 0)), (14, 10, 2.6, (0, 0, .12))]


def load(path, lod=0):
    b = path.read_bytes(); n = struct.unpack_from("<I", b, 12)[0]; d = json.loads(b[20:20 + n]); B = b[28 + n:]
    def acc(i):
        a = d["accessors"][i]; v = d["bufferViews"][a["bufferView"]]; k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]; t = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a["componentType"]]
        return np.frombuffer(B, t, a["count"] * k, v["byteOffset"]).reshape(-1, k)
    p = d["meshes"][lod]["primitives"][0]; at = {k: acc(i).astype(np.float64) for k, i in p["attributes"].items()}; f = acc(p["indices"]).reshape(-1, 3).astype(np.int64)
    def tex(i): v = d["bufferViews"][d["images"][d["textures"][i]["extensions"]["EXT_texture_webp"]["source"]]["bufferView"]]; return np.asarray(Image.open(io.BytesIO(B[v["byteOffset"]:v["byteOffset"] + v["byteLength"]])).convert("RGB")).astype(np.float32) / 255
    m = d["materials"][0]; z = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)                      # glTF to Z up
    return z(at["POSITION"]), z(at["NORMAL"]), np.c_[z(at["TANGENT"]), at["TANGENT"][:, 3]], at["TEXCOORD_0"], f, lin(tex(m["pbrMetallicRoughness"]["baseColorTexture"]["index"])), tex(m["normalTexture"]["index"]), tex(m["pbrMetallicRoughness"]["metallicRoughnessTexture"]["index"])


def bvh(v, f):
    """Median-split BVH in flat arrays."""
    lo, hi, c = v[f].min(1), v[f].max(1), v[f].mean(1); idx = np.arange(len(f)); nodes, stack = [], [(0, len(f), -1, 0)]
    while stack:
        a, b, parent, side = stack.pop(); me = len(nodes); s = idx[a:b]; nodes.append([*lo[s].min(0), *hi[s].max(0), a, b, -1, -1])
        if parent >= 0: nodes[parent][8 + side] = me
        if b - a > 4: k = np.argmax(np.ptp(c[s], axis=0)); m = (a + b) // 2; idx[a:b] = s[np.argpartition(c[s, k], m - a)]; stack += [(a, m, me, 0), (m, b, me, 1)]
    return np.array(nodes), idx


@njit(**J)
def hit(ox, oy, oz, dx, dy, dz, tmax, N, I, A, E1, E2, anyhit):
    st = np.empty(64, np.int64); n = 1; st[0] = 0; best = tmax; bf = -1; bu = bv = 0.0; ix, iy, iz = 1 / (dx + 1e-15), 1 / (dy + 1e-15), 1 / (dz + 1e-15)
    while n:
        n -= 1; q = N[st[n]]; a, b = (q[0] - ox) * ix, (q[3] - ox) * ix; t0, t1 = min(a, b), max(a, b); a, b = (q[1] - oy) * iy, (q[4] - oy) * iy; t0, t1 = max(t0, min(a, b)), min(t1, max(a, b)); a, b = (q[2] - oz) * iz, (q[5] - oz) * iz; t0, t1 = max(t0, min(a, b)), min(t1, max(a, b))
        if t1 < max(t0, 0.0) or t0 > best: continue
        if q[8] >= 0: st[n] = int(q[8]); st[n + 1] = int(q[9]); n += 2; continue
        for i in range(int(q[6]), int(q[7])):
            f = I[i]; e1, e2 = E1[f], E2[f]; px, py, pz = dy * e2[2] - dz * e2[1], dz * e2[0] - dx * e2[2], dx * e2[1] - dy * e2[0]; det = e1[0] * px + e1[1] * py + e1[2] * pz
            if abs(det) < 1e-16: continue
            w = 1 / det; tx, ty, tz = ox - A[f, 0], oy - A[f, 1], oz - A[f, 2]; u = (tx * px + ty * py + tz * pz) * w
            if u < 0 or u > 1: continue
            qx, qy, qz = ty * e1[2] - tz * e1[1], tz * e1[0] - tx * e1[2], tx * e1[1] - ty * e1[0]; v = (dx * qx + dy * qy + dz * qz) * w
            if v < 0 or u + v > 1: continue
            t = (e2[0] * qx + e2[1] * qy + e2[2] * qz) * w
            if 1e-7 < t < best:
                best = t; bf = f; bu = u; bv = v
                if anyhit: return best, bf, bu, bv
    return best, bf, bu, bv


@njit(**J)
def tx(T, u, v):
    H, W = T.shape[0], T.shape[1]; x = min(max(u, 0.), 1.) * W - .5; y = min(max(v, 0.), 1.) * H - .5; i, j = int(np.floor(x)), int(np.floor(y)); a, b = x - i, y - j; i0, i1, j0, j1 = max(i, 0), min(i + 1, W - 1), max(j, 0), min(j + 1, H - 1); o = np.empty(3)
    for c in range(3): o[c] = (T[j0, i0, c] * (1 - a) + T[j0, i1, c] * a) * (1 - b) + (T[j1, i0, c] * (1 - a) + T[j1, i1, c] * a) * b
    return o


@njit(**J)
def unit3(a): return a / np.sqrt(a[0] ** 2 + a[1] ** 2 + a[2] ** 2 + 1e-30)


@njit(**J)
def surface(o, d, V, NN, TT, UV, Fc, N, I, A, E1, E2, Tb, Tn, To, far):
    """Closest surface: position, shading normal, albedo, roughness, kind (0 sky, 1 asset, 2 floor)."""
    t, f, u, v = hit(o[0], o[1], o[2], d[0], d[1], d[2], far, N, I, A, E1, E2, False); tf = -o[2] / d[2] if d[2] < -1e-9 else far
    if tf < t:
        p = o + d * tf; q = np.sin(p[0] * 5100 + 3 * np.sin(p[1] * 3300)) * np.sin(p[1] * 4700 + 2 * np.sin(p[0] * 2900)); return p, np.array([0., 0., 1.]), np.array([.29, .235, .17]) * (1 + .25 * q), .9, 2, np.array([0., 0., 1.])
    if f < 0: return o, d, d, 0., 0, d
    a, b, c = Fc[f]; w = 1 - u - v; p = o + d * t; n = unit3(NN[a] * w + NN[b] * u + NN[c] * v); ta = TT[a] * w + TT[b] * u + TT[c] * v; tn = unit3(ta[:3]); bt = np.cross(n, tn) * TT[a, 3]; uv = UV[a] * w + UV[b] * u + UV[c] * v
    m = tx(Tn, uv[0], uv[1]) * 2 - 1; g = unit3(np.cross(E1[f], E2[f])); s = unit3(tn * m[0] + bt * m[1] + n * m[2])
    if g[0] * d[0] + g[1] * d[1] + g[2] * d[2] > 0: g = -g
    return p, s, tx(Tb, uv[0], uv[1]), tx(To, uv[0], uv[1])[1], 1, g


@njit(**J)
def shade(p, s, g, alb, ro, view, L, sky, geo, rng_u):
    """One sample of the lamps and one of the surroundings, with shadow rays. Returns light and an indirect direction."""
    out = np.zeros(3); far = 1e3; N, I, A, E1, E2 = geo; o = p + g * 2e-5
    for k in range(len(L)):
        l = L[k]; q = l[:3] + l[3:6] * (rng_u[0 + 2 * k] - .5) + l[6:9] * (rng_u[1 + 2 * k] - .5); w = q - o; r2 = (w ** 2).sum(); r = np.sqrt(r2); w /= r; c = (s * w).sum(); cl = -(w * l[9:12]).sum()
        if c <= 0 or cl <= 0 or (g * w).sum() <= 0: continue
        if hit(o[0], o[1], o[2], w[0], w[1], w[2], r - 1e-4, N, I, A, E1, E2, True)[1] >= 0: continue
        h = unit3(w + view); a2 = max(ro, .06) ** 4; nh = max((s * h).sum(), 0.); D = a2 / (np.pi * (nh * nh * (a2 - 1) + 1) ** 2); fr = .04 + .96 * (1 - max((h * view).sum(), 0.)) ** 5; nv = max((s * view).sum(), .05); kk = (ro + 1) ** 2 / 8; G = 1 / ((c * (1 - kk) + kk) * (nv * (1 - kk) + kk) * 4)
        e = l[12:15] * cl * c / r2; out += e * (alb / np.pi * (1 - fr) + fr * D * G)
    ph = 2 * np.pi * rng_u[4]; z = np.sqrt(rng_u[5]); q = np.sqrt(1 - z * z); t = unit3(np.cross(s, np.array([.36, .48, .8]) if abs(s[0]) < .9 else np.array([0., 1., 0.]))); b = np.cross(s, t); return out, unit3(t * q * np.cos(ph) + b * q * np.sin(ph) + s * z)


@njit(parallel=True, **J)
def render(W, spp, eye, R, U, D, fov, V, NN, TT, UV, Fc, N, I, A, E1, E2, Tb, Tn, To, L, sky):
    img = np.zeros((W, W, 3), np.float32); geo = (N, I, A, E1, E2)
    for j in prange(W):
        np.random.seed(j * 7919 + 13)
        for i in range(W):
            acc = np.zeros(3)
            for k in range(spp):
                d = unit3(D + R * ((i + np.random.random()) / W * 2 - 1) * fov + U * (1 - (j + np.random.random()) / W * 2) * fov); o = eye.copy(); th = np.ones(3); c = np.zeros(3)
                for bounce in range(2):
                    p, s, alb, ro, kind, g = surface(o, d, V, NN, TT, UV, Fc, N, I, A, E1, E2, Tb, Tn, To, 1e3)
                    if kind == 0: c += th * sky; break
                    e, nd = shade(p, s, g, alb, ro, -d, L, sky, geo, np.random.random(6)); c += th * e; th = th * alb
                    if (nd * g).sum() <= 0: break
                    o = p + g * 2e-5; d = nd
                acc += np.minimum(c, 6.0)
            img[j, i] = acc / spp
    return img


def tone(x):
    """AgX-like curve (Troy Sobotka's transform, polynomial fit), slightly punchy."""
    M = np.array([[.842479062253094, .0784335999999992, .0792237451477643], [.0423282422610123, .878468636469772, .0791661274605434], [.0423756549057051, .0784336, .879142973793104]]); Mi = np.linalg.inv(M)
    v = np.clip((np.log2(np.maximum(x @ M.T, 1e-10)) + 12.47393) / 16.5, 0, 1); v = 15.5 * v ** 6 - 40.14 * v ** 5 + 31.96 * v ** 4 - 6.868 * v ** 3 + .4298 * v ** 2 + .1191 * v - .00232
    l = (v @ [.2126, .7152, .0722])[..., None]; v = l + 1.12 * (np.maximum(v, 0) ** 1.18 - l); return np.clip(v @ Mi.T, 0, 1)


def run(id, size, spp, lod):
    v, n, t, uv, f, Tb, Tn, To = load(ROOT / "public/assets/hardscape" / f"{id}.glb", lod); vol = (np.cross(v[f[:, 0]], v[f[:, 1]]) * v[f[:, 2]]).sum() / 6; print(f"  {id}: {len(f)} tris, solid {vol*1e3:.2f} l{'  INSIDE OUT' if vol < 0 else ''}, normals agree {np.mean((np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]) * n[f].sum(1)).sum(1) > 0)*100:.1f}%", flush=True); N, I = bvh(v, f); lo, hi = v.min(0), v.max(0); lo[2] = max(lo[2], 0); c = (lo + hi) / 2; r = max(np.linalg.norm(hi - lo) / 2, .03); L = []; out = []
    for p, (sx, sy), e, col in (((-.7, -.9, 3.0), (2.2, .9), 105, (.95, 1, .98)), ((3, -2.4, .8), (2, 2), 11, (.7, .9, 1))):
        q = c + np.array(p) * r; d = (c - q) / np.linalg.norm(c - q); x = np.cross(d, [0, 1, 0]); x /= np.linalg.norm(x); y = np.cross(x, d); L.append([*q, *(x * sx * r), *(y * sy * r), *d, *(np.array(col) * e * r * r / np.pi)])
    for az, el, zoom, tg in CATALOG[id].get("views", VIEWS):
        a, e = np.radians(az), np.radians(el); d = np.array([np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)]); eye = c + np.array(tg) * r + d * r * 3 / zoom; D = -d; R = np.cross(D, [0, 0, 1.]); R /= np.linalg.norm(R); U = np.cross(R, D)
        out.append(tone(render(size, spp, eye, R, U, D, .3, v, n, t, uv, f, N, I, v[f[:, 0]], v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]], Tb, Tn, To, np.array(L), np.array([.16, .26, .3]) * .8)))
    return np.concatenate(out, 1)


if __name__ == "__main__":
    a = sys.argv[1:]; opt = lambda k, d: int(a[a.index(k) + 1]) if k in a else d; vals = {i + 1 for i, x in enumerate(a) if x.startswith("--")}; ids = [x for i, x in enumerate(a[1:], 1) if not x.startswith("--") and i not in vals]
    Image.fromarray((np.concatenate([run(i, opt("--size", 600), opt("--spp", 12), opt("--lod", 0)) for i in ids]) * 255 + .5).astype(np.uint8)).save(a[0])
