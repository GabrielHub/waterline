#!/bin/bash
# usage: [LIMIT=seconds] run.sh <build|preview> <args...>
# Runs Blender through the shared job queue (../slot.mjs) and prints only the useful lines.
cd "$(dirname "$0")"; s=$1; shift
node ../slot.mjs --limit "${LIMIT:-900}" -- "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" --background --factory-startup --python "$s.py" -- "$@" 2>&1 | grep --line-buffered -E "^\[|^slot|Error|error|Traceback|  File|^    |PROBLEM| Time:" | grep --line-buffered -v "register_class"
