"""Turns the raw light data of a room into shipped files (system Python: numpy, scipy, Pillow, OIDN from Blender).

    python roompost.py <room> lightmaps '{"day": gain, ...}'     cache/lm-<rig>.npy  -> public/.../<rig>.webp
    python roompost.py <room> panoramas '{"day": gain, ...}'     cache/env-<rig>.npy -> public/.../env-<rig>.webp

Encoding (docs/assets.md): value = (x / 8) ^ (1 / 2.2), 8 bit. gain scales a whole light rig after the fact, which is
free because light is linear, and is applied to the lightmap and the panorama alike."""
import ctypes, json, os, sys, time
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[2]
SHARED = Path(os.environ.get("BLENDER_SHARED", "C:/Program Files/Blender Foundation/Blender 5.2/blender.shared"))


def oidn(img):
    """Intel Open Image Denoise on a linear HDR image (H, W, 3), on the CPU."""
    os.add_dll_directory(str(SHARED))
    lib = ctypes.CDLL(str(SHARED / "OpenImageDenoise.dll"))
    P, C, Z = ctypes.c_void_p, ctypes.c_char_p, ctypes.c_size_t
    lib.oidnNewDevice.restype = lib.oidnNewFilter.restype = P
    lib.oidnNewDevice.argtypes, lib.oidnCommitDevice.argtypes = [ctypes.c_int], [P]
    lib.oidnNewFilter.argtypes = [P, C]
    lib.oidnSetSharedFilterImage.argtypes = [P, C, P, ctypes.c_int, Z, Z, Z, Z, Z]
    lib.oidnSetFilterBool.argtypes = [P, C, ctypes.c_bool]
    for n in ("oidnCommitFilter", "oidnExecuteFilter", "oidnReleaseFilter", "oidnReleaseDevice"):
        getattr(lib, n).argtypes = [P]
    lib.oidnGetDeviceError.argtypes = [P, ctypes.POINTER(C)]
    dev = lib.oidnNewDevice(1)
    lib.oidnCommitDevice(dev)
    src = np.ascontiguousarray(img, np.float32)
    dst = np.zeros_like(src)
    h, w = src.shape[:2]
    f = lib.oidnNewFilter(dev, b"RT")
    for name, a in ((b"color", src), (b"output", dst)):
        lib.oidnSetSharedFilterImage(f, name, a.ctypes.data, 3, w, h, 0, 0, 0)
    lib.oidnSetFilterBool(f, b"hdr", True)
    lib.oidnCommitFilter(f)
    lib.oidnExecuteFilter(f)
    msg = C()
    if lib.oidnGetDeviceError(dev, ctypes.byref(msg)):
        raise RuntimeError(f"OIDN: {msg.value}")
    lib.oidnReleaseFilter(f)
    lib.oidnReleaseDevice(dev)
    return dst


def pad(img, mask, reach=None):
    """Fill everything outside the islands with the nearest island texel. Beyond `reach` texels nothing samples the
    atlas, so a flat tone goes there, which keeps the file small."""
    d, i = ndi.distance_transform_edt(~mask, return_indices=True)
    out = img[i[0], i[1]]
    if reach:
        out[d > reach] = np.median(img[mask][::97], 0)
    return out


def island_mean(img, mask, sy, sx):
    """Gaussian mean over island texels only. The radius stays below the gutter of 7 texels, so charts never mix."""
    w = mask.astype(np.float32)
    k = dict(sigma=(sy, sx), radius=6, mode="constant")
    n = np.maximum(ndi.gaussian_filter(w, **k), 1e-6)
    return np.stack([ndi.gaussian_filter(img[..., c] * w, **k) / n for c in range(3)], -1)


def clean(rgb, mask):
    """Prepare a noisy atlas for OIDN. Nearest padding alone would turn every noisy edge texel into a streak, which the
    denoiser then takes for detail. So: clamp fireflies, smooth strips a few texels wide along their length, and pad
    with local means."""
    lum = lambda x: x @ np.array([.2126, .7152, .0722], np.float32)
    for k in (6, 3):
        m = lum(island_mean(rgb, mask, 2, 2))
        rgb = rgb * np.minimum(1, k * m / np.maximum(lum(rgb), 1e-9))[..., None]
    lab, n = ndi.label(mask)
    box = ndi.find_objects(lab)
    h = np.array([0] + [b[0].stop - b[0].start for b in box])[lab]
    w = np.array([0] + [b[1].stop - b[1].start for b in box])[lab]
    for thin, sg in (((h <= 14) & (w >= h) & mask, (.7, 3)), ((w <= 14) & (w < h) & mask, (3, .7))):
        rgb[thin] = island_mean(rgb, mask, *sg)[thin]
    near = ndi.distance_transform_edt(~mask) <= 5
    out = pad(rgb, mask)
    ring = near & ~mask
    out[ring] = island_mean(rgb, mask, 2, 2)[ring]
    return pad(out, near)


def encode(x, path, quality=92, dither=True):
    v = np.clip(x / 8, 0, 1) ** (1 / 2.2) * 255
    if dither:
        r = np.random.default_rng(1)
        v = v + (r.random(v.shape[:2]) - r.random(v.shape[:2]))[..., None] * .5
    Image.fromarray(np.clip(v + .5, 0, 255).astype(np.uint8)).save(path, quality=quality, method=5, use_sharp_yuv=True)
    print(f"[post] {path.name} {path.stat().st_size / 1e6:.2f} MB, clipped {(x.max(-1) > 8).mean():.2%}")


def lightmaps(room, gains):
    cache, out = ROOT / f"assets-src/renders/{room}/cache", ROOT / f"public/assets/rooms/{room}"
    for rig, gain in gains.items():
        t = time.time()
        a = np.load(cache / f"lm-{rig}.npy").astype(np.float32)
        mask = a[..., 3] > .5
        rgb = np.nan_to_num(a[..., :3])
        rgb = oidn(clean(rgb, mask))
        add = cache / f"glow-{rig}.npz"                         # synthetic irradiance of shades, bulbs and the garden view
        if add.exists():
            z = np.load(add)
            v = z["value"].astype(np.float32)
            on = z["mask"]
            rgb = rgb * gain
            rgb[on] = v[on] + rgb[on] * ~z["replace"][on][:, None]          # glow is given as final irradiance
            mask = mask | on
        else:
            rgb = rgb * gain
        rgb = np.maximum(pad(rgb, mask, 20), 0)
        encode(rgb, out / f"{rig}.webp")
        print(f"[post] {rig}: gain {gain}, {time.time() - t:.1f}s")


def panoramas(room, gains):
    cache, out = ROOT / f"assets-src/renders/{room}/cache", ROOT / f"public/assets/rooms/{room}"
    for rig, gain in gains.items():
        if (cache / f"env-{rig}.npy").exists():
            encode(np.load(cache / f"env-{rig}.npy") * gain, out / f"env-{rig}.webp")


if __name__ == "__main__":
    globals()[sys.argv[2]](sys.argv[1], json.loads(sys.argv[3]))
