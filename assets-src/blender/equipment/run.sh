#!/usr/bin/env bash
# Usage: [LIMIT=480] run.sh build|preview|tank_preview <args>. Runs Blender through the shared queue and hides its noise.
#        [LIMIT=1500] run.sh batch <file>: takes one place in the queue for a list of such lines, run one after the other.
B="C:/Program Files/Blender Foundation/Blender 5.2/blender.exe"; D="$(cd "$(dirname "$0")" && pwd -W 2>/dev/null || pwd)"; S=$1; shift
Q=(node "$D/../slot.mjs" --limit "${LIMIT:-480}" --)
if [ "$S" = batch ]; then exec "${Q[@]}" bash "$D/run.sh" lines "$1"; fi
if [ "$S" = lines ]; then while read -r line; do [ -n "$line" ] && IN_SLOT=1 bash "$D/run.sh" $line < /dev/null; done < "$1"; echo "BATCH DONE"; exit; fi
[ -n "$IN_SLOT" ] && Q=()
"${Q[@]}" "$B" --background --factory-startup --python "$D/$S.py" -- "$@" 2>&1 | grep --line-buffered -v -E "^$|Fra:|INFO|^Saved:| Saved: |^Time:|Blender quit|^Blender 5|Info: |WARNING: More than one shader"
