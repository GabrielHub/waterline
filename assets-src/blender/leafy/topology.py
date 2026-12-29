"""Mesh sanity check read straight from the GLBs: long edges, degenerate or cross-leaf triangles.
python topology.py id id ..."""
import json
import struct
import sys
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parents[3] / 'public/assets/plants'
TYPE = {5126: ('<f4', 4), 5123: ('<u2', 2), 5125: ('<u4', 4), 5121: ('u1', 1)}
SIZE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

for name in sys.argv[1:]:
    raw = (OUT / f'{name}.glb').read_bytes()
    n = struct.unpack('<I', raw[12:16])[0]
    doc, data = json.loads(raw[20:20 + n]), raw[28 + n:]

    def acc(i):
        a = doc['accessors'][i]
        v = doc['bufferViews'][a['bufferView']]
        t, s = TYPE[a['componentType']]
        k = SIZE[a['type']]
        off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.ndarray((a['count'], k), t, data, off, (v.get('byteStride') or s * k, s)).copy()

    for m in doc['meshes']:
        q = m['primitives'][0]
        p, c = acc(q['attributes']['POSITION']), acc(q['attributes']['COLOR_0'])
        f = acc(q['indices']).reshape(-1, 3).astype(int)
        e = np.linalg.norm(np.concatenate([p[f[:, a]] - p[f[:, (a + 1) % 3]] for a in range(3)]), axis=1)
        area = np.linalg.norm(np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]), axis=1) / 2
        g = c[:, 1][f]
        mixed = int(((g[:, 0] != g[:, 1]) | (g[:, 0] != g[:, 2])).sum())
        print(f"{name:20s} {m['name']:8s} edge max {e.max():.4f} p99 {np.percentile(e, 99):.4f} degenerate {(area < 1e-10).sum()} cross-leaf {mixed}")
