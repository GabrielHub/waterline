#!/bin/sh
# One Blender job of longfish.py through the shared queue:  sh longfish.sh render fire-eel --views side,head
cd "$(dirname "$0")/../../.." && node assets-src/blender/slot.mjs --limit "${LIMIT:-240}" --slots 4 -- "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" --background --factory-startup --python-exit-code 1 --python assets-src/blender/fish/longfish.py -- "$@" 2>&1 | grep -v "^Fra:\|^Saved\|^ Time\|^$\|INFO\|Blender quit\|^Info"
