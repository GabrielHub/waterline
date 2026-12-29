"""Bitmap atlas packer: every chart is tried at several rotations and dropped at the lowest free spot."""
import time
import numpy as np
from numba import njit
from core import J


@njit(**J)
def _stamp(q, w, h, pad):
    m = np.zeros((h, w), np.uint8)
    for t in range(len(q)):
        x0, y0, x1, y1, x2, y2 = q[t, 0, 0], q[t, 0, 1], q[t, 1, 0], q[t, 1, 1], q[t, 2, 0], q[t, 2, 1]
        k = int(max(abs(x0 - x1), abs(y0 - y1), abs(x1 - x2), abs(y1 - y2), abs(x2 - x0), abs(y2 - y0)) * 1.6) + 1
        for i in range(k + 1):
            for j in range(k + 1 - i):
                a, b = i / k, j / k; c = 1 - a - b; m[int(y0 * a + y1 * b + y2 * c), int(x0 * a + x1 * b + x2 * c)] = 1
    for _ in range(pad):
        g = m.copy()
        for y in range(h):
            for x in range(w):
                if not m[y, x] and ((y and m[y - 1, x]) or (y < h - 1 and m[y + 1, x]) or (x and m[y, x - 1]) or (x < w - 1 and m[y, x + 1])): g[y, x] = 1
        m = g
    # Spans per row; close holes narrower than a chart could use, so the test stays short.
    s = []
    for y in range(h):
        a = -1
        for x in range(w):
            if m[y, x] and a < 0: a = x
            if a >= 0 and (not m[y, x] or x == w - 1): s.append((y, a, x if not m[y, x] else x + 1)); a = -1
    o = np.empty((len(s), 3), np.int64)
    for i in range(len(s)): o[i] = s[i]
    return o


@njit(**J)
def _find(cum, sp, w, h, n, ymax):
    """Lowest, then leftmost position without overlap. cum = per-row prefix sums of the occupancy."""
    order = np.argsort(-(sp[:, 2] - sp[:, 1]))
    for y in range(min(n - h, ymax) + 1):
        x = 0
        while x <= n - w:
            hit = False
            for i in order:
                r = y + sp[i, 0]
                if cum[r, x + sp[i, 2]] != cum[r, x + sp[i, 1]]: hit = True; break
            if not hit: return y, x
            x += 1
    return -1, -1


@njit(**J)
def _put(cum, sp, x, y, n):
    for i in range(len(sp)):
        r = y + sp[i, 0]; a, b = x + sp[i, 1], x + sp[i, 2]
        for k in range(a + 1, n + 1): cum[r, k] += min(k, b) - a


def rot(t): return np.array([[np.cos(t), np.sin(t)], [-np.sin(t), np.cos(t)]])


def pack(uv, lab, tex, gap_px=8, n=512, angles=8, fill=.78):
    """uv (faces, 3, 2) with equalised density, lab = chart per face. Returns uv inside 0..1."""
    t0 = time.time(); uv = uv.astype(float); lab = np.unique(lab, return_inverse=True)[1]; m = lab.max() + 1; ch = [np.flatnonzero(lab == i) for i in range(m)]
    a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]; ar = np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2; pts = []
    for c in ch:                                              # turned to the tightest box first
        q = uv[c].reshape(-1, 2); q = q - q.mean(0); u = np.unique(np.round(q, 5), axis=0)
        best = min(np.linspace(0, np.pi / 2, 31)[:-1], key=lambda t: np.prod(np.ptp(u @ rot(t), axis=0))); pts.append((q @ rot(best)).reshape(-1, 3, 2))
    order = np.argsort([-ar[c].sum() for c in ch]); pad = max(1, int(round(gap_px / 2 / (tex / n)))); steps = np.arange(angles) * 2 * np.pi / angles
    while True:
        s = np.sqrt(fill / ar.sum()) * n; cum = np.zeros((n, n + 1), np.int32); place = {}
        for i in order:
            best = None
            for t in steps:
                q = pts[i] @ rot(t) * s; q = q - q.reshape(-1, 2).min(0) + pad; w, h = (np.ceil(q.reshape(-1, 2).max(0)).astype(int) + pad + 1)
                if h > n or w > n: continue
                sp = _stamp(q, w, h, pad); y, x = _find(cum, sp, w, h, n, n if best is None else int(best[0] - h * .5))
                if y >= 0 and (best is None or y + h * .5 + x * .01 < best[0]): best = (y + h * .5 + x * .01, x, y, q, sp)
            if best is None: break
            _, x, y, q, sp = best; _put(cum, sp, x, y, n); place[i] = (q + [x, y]) / n
        if len(place) == m: break
        fill *= .97
    out = np.empty_like(uv)
    for i in range(m): out[ch[i]] = place[i]
    print(f"  packed {m} charts, fill {fill:.2f}, {time.time()-t0:.0f}s"); return out
