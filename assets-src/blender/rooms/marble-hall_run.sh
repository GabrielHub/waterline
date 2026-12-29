#!/bin/sh
# Runs marble-hall.py through the shared Blender queue:  sh run.sh <limit> --stage preview --views main
# (only a shortcut; other rooms can use ROOM=<script>)
D=$(cd "$(dirname "$0")" && pwd -W)
L=$1; shift
exec node "$D/../slot.mjs" --limit "$L" -- "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" --background --factory-startup --python "$D/${ROOM:-marble-hall}.py" -- "$@"
