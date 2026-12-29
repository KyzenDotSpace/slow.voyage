#!/bin/bash
name=$1
kit=$(cd "$(dirname "$0")" && pwd)
out=${OUT_DIR:-$kit/out}
IFS=_ read -r kind side first second <<< "$name"
[ -e "$out/$name.done" ] && exit 0
mkdir -p "$out" "$kit/work/tmp"
cd "$kit/work/$side" || exit 1
git diff --quiet || { echo "$name: files of the $side version were changed"; exit 1; }
git write-tree > "$out/$name.version"
export TMPDIR=$kit/work/tmp OUT=$out/$name.json LIFT=$out/$name.lift
case $kind in
  mouths) set -- mouths.js "$first" ;;
  depth) set -- depth.js "$first" 0,0.1,-0.2,0.3 ;;
  across) export SHIFT=$first; set -- across.js canyon ;;
  open-starts) export LANDS=$first; set -- open-starts.js ;;
  same-drives) export LANDS=$first; set -- same-drives.js ;;
  walls) set -- walls.js "$first" "$second" 1 ;;
  walls-bus) export VEHICLES=bus; set -- walls.js "$first" "$second" 1 ;;
  drops) set -- drops.js ;;
  same-world) set -- same-world.js "$first" "$second" ;;
  *) echo "unknown part $name"; exit 1 ;;
esac
if [ -n "${TRACE:-}" ]; then
  unset LIFT
  export OUT=$kit/work/tmp/trace.json
  exec bun "$@"
fi
began=$(date +%s)
if nice -n 10 bun "$@" > "$out/$name.log" 2>&1; then
  touch "$out/$name.done"
  echo "$name done in $(($(date +%s) - began)) s"
else
  echo "$name FAILED, see out/$name.log"
  exit 1
fi
