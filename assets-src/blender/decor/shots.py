"""Close-up renders of shipped GLBs for a last critical look: ... --python shots.py -- <id>=<az>:<el>:<zoom>[:x/y/z] ...   -> assets-src/renders/decor/<id>_close.jpg"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import preview, pipeline as pl

for a in sys.argv[sys.argv.index("--") + 1:]:
    ident, view = a.split("="); keep = f"{pl.WORK}/{ident}_v0.jpg"; b = open(keep, "rb").read() if os.path.exists(keep) else None
    preview.check(ident, view, "lod0", (1200, 960)); os.replace(keep, f"{pl.WORK}/{ident}_close.jpg")
    if b: open(keep, "wb").write(b)
