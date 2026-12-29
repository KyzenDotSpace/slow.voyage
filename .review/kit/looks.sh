#!/bin/bash
cd "$(dirname "$0")" || exit 1
all="mouths hill no-shadow five-leaves short-hill simple-hill all-cheaper"
failed=0
for scene in day sunset night second third normal-1 normal-2 normal-3; do
  case $scene in normal-*) sides="mouths hill all-cheaper" ;; *) sides=$all ;; esac
  for side in $sides; do
    timeout 3600 bun look.ts "$side" "$scene" || failed=1
  done
done
bun table.ts
exit "$failed"
