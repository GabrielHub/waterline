#!/bin/sh
# Contact sheets of all plants with the light renderer: sh run_quick.sh <mesh> <az> <el> <px> <name>
cd "$(dirname "$0")"
tr ' ' '\n' < ids.txt | xargs -P 6 -I{} sh -c "python quick.py {} ${1:-v0} ${2:-0.4} ${3:-0.32} ${4:-640} 1 - q-{}.png"
cd ../../renders/plants-leafy
python ../../blender/leafy/sheet.py ${5:-qs}1.png 4 ${4:-640} $(head -8 ../../blender/leafy/ids.txt | sed 's/^/q-/;s/$/.png/')
python ../../blender/leafy/sheet.py ${5:-qs}2.png 4 ${4:-640} $(tail -8 ../../blender/leafy/ids.txt | sed 's/^/q-/;s/$/.png/')
