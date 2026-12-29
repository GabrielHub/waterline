#!/bin/sh
# Builds all plants with three Blender processes side by side.
cd "$(dirname "$0")"
for g in "anubias-barteri,anubias-nana-petite,java-fern,java-fern-narrow,amazon-sword" "crypt-wendtii-green,crypt-wendtii-brown,crypt-parva,vallisneria,dwarf-sagittaria,bucephalandra" "red-tiger-lotus,aponogeton-crispus,bolbitis,water-sprite,banana-plant"; do
  sh bl.sh build.py $g &
done
wait
