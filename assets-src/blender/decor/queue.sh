#!/bin/bash
# Builds, tests and previews assets in one Blender job: [Q=2] [LIMIT=900] queue.sh <id> ...   (log: assets-src/renders/decor/_logs/queue$Q.log)
cd "$(dirname "$0")"; L=../../renders/decor/_logs/queue${Q:-}.log
echo "== $* $(date +%H:%M:%S)" >> $L; ./run.sh build "$@" --check >> $L; echo "== done $(date +%H:%M:%S)" >> $L
