#!/bin/bash
cd "$(dirname "$0")" || exit 1
kit=$PWD
side=${1:-after}
mkdir -p out
code=0
step() {
  local name=$1
  shift
  (cd "$kit/work/$side" && timeout 10800 "$@") > "$kit/out/$side-$name.log" 2>&1
  local result=$?
  echo "$side $name: exit $result"
  [ "$result" = 0 ] || code=1
}
[ "$side" = after ] && { python3 untouched.py || code=1; }
step types bun run check
step lint bun run lint
step closest bun test --timeout 60000 src/game/effects.test.ts src/game/particles.test.ts src/game/photo-look.test.ts src/game/tyre-trail.test.ts
step whole bun run test
grep -hE "^\(fail\)|timed out" "out/$side-closest.log" "out/$side-whole.log" | sort -u
exit "$code"
