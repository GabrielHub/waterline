"""Small numeric helpers that do not need SciPy inside Blender."""
import numpy as np


def smooth3(R, i0, n=2):
    """Light smoothing of a radius profile from index i0 on; ends stay fixed."""
    R = np.array(R, float)
    for _ in range(n):
        S = R.copy(); S[max(1, i0 - 1):-1] = (R[max(1, i0 - 1) - 1:-2] + 2 * R[max(1, i0 - 1):-1] + R[max(1, i0 - 1) + 1:]) / 4; R = S
    return R
