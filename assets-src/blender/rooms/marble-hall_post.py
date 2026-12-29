"""Second light post for the marble hall (system Python). Replaces roompost.lightmaps for this room.

    python marble-hall_post.py '{"day": gain, "evening": gain, "glow": 1.0}'

roompost denoises the whole atlas in one picture. This room has over 3000 charts, most of them thin mouldings, and next to
such a crowd OIDN takes the noise of smooth marble for texture and keeps it. Here every chart is denoised by itself with
its own mirrored edge around it, so the denoiser sees one calm surface at a time. Encoding, padding and glow are those of
roompost."""
import ctypes, json, sys, time
from pathlib import Path
import numpy as np
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import roompost as P

ROOM = "marble-hall"
MARGIN = 32


class Denoiser:
    """One OIDN device for thousands of small pictures."""

    def __init__(s):
        import os
        os.add_dll_directory(str(P.SHARED))
        s.lib = lib = ctypes.CDLL(str(P.SHARED / "OpenImageDenoise.dll"))
        V, C, Z = ctypes.c_void_p, ctypes.c_char_p, ctypes.c_size_t
        lib.oidnNewDevice.restype = lib.oidnNewFilter.restype = V
        lib.oidnNewDevice.argtypes, lib.oidnCommitDevice.argtypes = [ctypes.c_int], [V]
        lib.oidnNewFilter.argtypes = [V, C]
        lib.oidnSetSharedFilterImage.argtypes = [V, C, V, ctypes.c_int, Z, Z, Z, Z, Z]
        lib.oidnSetFilterBool.argtypes = [V, C, ctypes.c_bool]
        for n in ("oidnCommitFilter", "oidnExecuteFilter", "oidnReleaseFilter", "oidnReleaseDevice"):
            getattr(lib, n).argtypes = [V]
        lib.oidnGetDeviceError.argtypes = [V, ctypes.POINTER(C)]
        s.dev = lib.oidnNewDevice(1)
        lib.oidnCommitDevice(s.dev)

    def __call__(s, img):
        src = np.ascontiguousarray(img, np.float32)
        dst = np.zeros_like(src)
        h, w = src.shape[:2]
        f = s.lib.oidnNewFilter(s.dev, b"RT")
        for name, a in ((b"color", src), (b"output", dst)):
            s.lib.oidnSetSharedFilterImage(f, name, a.ctypes.data, 3, w, h, 0, 0, 0)
        s.lib.oidnSetFilterBool(f, b"hdr", True)
        s.lib.oidnCommitFilter(f)
        s.lib.oidnExecuteFilter(f)
        msg = ctypes.c_char_p()
        if s.lib.oidnGetDeviceError(s.dev, ctypes.byref(msg)):
            raise RuntimeError(f"OIDN: {msg.value}")
        s.lib.oidnReleaseFilter(f)
        return dst


def surround(c, m):
    """Chart c with everything outside its mask m filled by a smooth continuation. Copies of single noisy edge texels
    would become streaks, which the denoiser keeps."""
    if m.all():
        return c
    w = m.astype(np.float32)
    k = dict(sigma=3.0, radius=9, mode="constant")
    n = ndi.gaussian_filter(w, **k)
    s = np.stack([ndi.gaussian_filter(c[..., i] * w, **k) for i in range(3)], -1) / np.maximum(n, 1e-6)[..., None]
    j = ndi.distance_transform_edt(n < .02, return_distances=False, return_indices=True)
    s = s[j[0], j[1]]
    s[m] = c[m]
    return s


def by_chart(rgb, mask):
    """Denoise every chart of a cleaned atlas alone."""
    dn = Denoiser()
    lab, n = ndi.label(mask)
    out = rgb.copy()
    for i, box in enumerate(ndi.find_objects(lab), 1):
        m = lab[box] == i
        c = rgb[box]
        if max(m.shape) <= 24:                            # buds, bar ends: too small for the network, a local mean is enough
            out[box][m] = P.island_mean(np.where(m[..., None], c, 0), m, 1.6, 1.6)[m]
            continue
        c = surround(c, m)
        py = px = MARGIN
        big = np.pad(c, ((py, py), (px, px), (0, 0)), mode="symmetric")
        d = dn(big)[py:py + m.shape[0], px:px + m.shape[1]]
        out[box][m] = d[m]
    dn.lib.oidnReleaseDevice(dn.dev)
    return out, n


def lightmaps(gains):
    cache, dst = P.ROOT / f"assets-src/renders/{ROOM}/cache", P.ROOT / f"public/assets/rooms/{ROOM}"
    for rig, gain in gains.items():
        t = time.time()
        a = np.load(cache / f"lm-{rig}.npy").astype(np.float32)
        mask = a[..., 3] > .5
        rgb, n = by_chart(P.clean(np.nan_to_num(a[..., :3]), mask), mask)
        rgb = rgb * gain
        add = cache / f"glow-{rig}.npz"
        if add.exists():
            z = np.load(add)
            v, on = z["value"].astype(np.float32), z["mask"]
            rgb[on] = v[on] + rgb[on] * ~z["replace"][on][:, None]
            mask = mask | on
        P.encode(np.maximum(P.pad(rgb, mask, 20), 0), dst / f"{rig}.webp")
        print(f"[post] {rig}: {n} charts, gain {gain}, {time.time() - t:.1f}s")


if __name__ == "__main__":
    lightmaps(json.loads(sys.argv[1]))
