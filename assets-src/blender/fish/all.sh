#!/bin/sh
# prep + quick preview for several fish, N at a time:  sh all.sh 4 id id id
N=$1; shift
printf '%s\n' "$@" | xargs -P "$N" -I{} sh -c 'python prep.py {} >/dev/null && python quick.py {}'
