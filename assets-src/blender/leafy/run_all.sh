#!/bin/sh
# Whole leafy-plant pipeline: plates -> atlases -> GLBs + index.json -> re-import check.
cd "$(dirname "$0")"
sh run_atlas.sh && sh blp.sh && sh bl.sh check.py all
