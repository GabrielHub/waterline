#!/bin/sh
# Runs a stage of the oak house through the shared queue:  sh rooms/oak-house.sh <limit seconds> --stage preview --rig day ...
cd "$(dirname "$0")/.." || exit 1
limit=$1; shift
exec node slot.mjs --limit "$limit" -- "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" --background --factory-startup --python rooms/oak-house.py -- "$@"
