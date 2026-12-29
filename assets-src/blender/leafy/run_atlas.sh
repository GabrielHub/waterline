#!/bin/sh
# Builds all atlases, five at a time. Run from this folder.
tr ' ' '\n' < ids.txt | xargs -P 6 -I{} sh -c 'python atlas.py {} && python view_atlas.py {}'
