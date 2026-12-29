#!/bin/bash
cd "$(dirname "$0")" || exit 1
jobs=${JOBS:-$(getconf _NPROCESSORS_ONLN)}
[ -e work/after/lift.js ] || { echo "run ./setup.sh first"; exit 1; }
echo "$(bash list.sh | wc -l | tr -d ' ') parts, $jobs at a time"
bash list.sh | xargs -P "$jobs" -n 1 bash part.sh
left=$(bash list.sh | while read -r name; do [ -e "out/$name.done" ] || echo "$name"; done)
[ -z "$left" ] && echo "all parts are done, run ./judge.sh" || { echo "not done:"; echo "$left"; exit 1; }
