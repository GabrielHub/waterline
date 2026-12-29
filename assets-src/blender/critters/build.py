"""Builds any mix of critters in one Blender process.
blender --background --factory-startup --python build.py -- [ids]      (no ids = all twelve; CRITTER_SS=1 in the environment gives quick drafts)
"""
import os, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crustaceans, herps, shrimp, snails
from critlib import finish, reset

MAKE = {**{c: lambda c=c: finish(c, shrimp.build(c), body_double=True, ao_dist=0.12, ao_floor=0.3) for c in shrimp.SPECIES},
        **{c: lambda c=c: finish(c, snails.build(c), body_double=True, ao_dist=0.25, ao_floor=0.25) for c in snails.SPECIES},
        **{c: lambda c=c, f=f, kw=kw: finish(c, f(), body_double=True, ao_floor=0.25, **kw) for c, (f, kw) in crustaceans.BUILD.items()},
        **{c: lambda c=c, f=f, kw=kw: finish(c, f(), body_double=False, ao_floor=0.3, **kw) for c, (f, kw) in herps.BUILD.items()}}

if __name__ == "__main__":
    bad = []
    for cid in sys.argv[sys.argv.index("--") + 1:] or list(MAKE):
        reset()
        try: MAKE[cid]()
        except Exception: traceback.print_exc(); bad.append(cid)
    if bad: raise SystemExit("failed: " + ", ".join(bad))
