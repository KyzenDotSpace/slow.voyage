#!/usr/bin/env bash
kit=$(cd "$(dirname "$0")" && pwd)
work=${WORK:-$kit/work}
results=${RESULTS:-$kit/results}
kind=$1 side=$2
shift 2
name=$kind-$side-$(IFS=-; echo "$*")
[ -e "$results/$name.json" ] && exit 0
mkdir -p "$results"
measure() {
  case $kind in
    feel) bun "$kit/scripts/feel-$1.ts" "$work/$side" same > "$results/$name.part" ;;
    tests) (cd "$work/$side" && bun test --timeout 120000 "src/game/$1.test.ts") && echo '[]' > "$results/$name.part" ;;
    *) GAME=$work/$side bun "$kit/scripts/$kind.ts" "$@" "$results/$name.part" ;;
  esac
}
if measure "$@" > "$results/$name.log" 2>&1; then
  mv "$results/$name.part" "$results/$name.json"
  echo "done $name"
else
  echo "FAILED $name, see $results/$name.log"
  exit 1
fi
