"""Blender drops itself to below-normal priority in background mode; on a busy machine it then gets no time at all."""
import builtins, functools, sys
print = builtins.print = functools.partial(builtins.print, flush=True)
if sys.platform == "win32":
    import ctypes
    k = ctypes.windll.kernel32; k.GetCurrentProcess.restype = ctypes.c_void_p; k.SetPriorityClass.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
    k.SetPriorityClass(k.GetCurrentProcess(), 0x20)            # NORMAL_PRIORITY_CLASS, for this process only
