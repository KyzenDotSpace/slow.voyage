#!/bin/bash
set -euo pipefail
kit=$(cd "$(dirname "$0")" && pwd -P)
root=$(cd "$kit/../.." && pwd -P)
for path in src scripts public; do
  (cd "$root" && tar cf - --exclude routeTree.gen.ts "$path") | tar xf - -C "$kit/work/${1:-after}"
done
cd "$kit/work/${1:-after}"
VITE_EXPOSE_VOYAGE=yes timeout 540 bun run --bun vite build
timeout 300 bun scripts/preload-scene.ts
echo "${1:-after} matches the branch"
