#!/bin/sh
# Headless Blender with quiet output: sh bl.sh <script.py> <args...>
s=$1; shift
"/c/Program Files/Blender Foundation/Blender 5.2/blender.exe" --background --factory-startup --python "$(dirname "$0")/$s" -- "$@" 2>&1 | grep -E "Error|Traceback|line [0-9]|BUILT|CHECK|^   |  v[0-9]|DONE"
