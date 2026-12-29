#!/bin/bash
set -euo pipefail
kit=$(cd "$(dirname "$0")" && pwd -P)
base=9fa662d97a853387d1f99e1d8bf0ecc2c43513f6
cd "$kit"
mkdir -p work out
git cat-file -e "$base^{commit}" 2>/dev/null || timeout 300 git fetch origin "$base" || timeout 300 git fetch --unshallow origin

for side in before after; do
  [ -e "work/$side/package.json" ] && continue
  git worktree prune
  git worktree add --detach "$kit/work/$side" "$base"
  [ "$side" = before ] || git -C "work/$side" apply --index "$kit/tyre-tracks.patch"
done

[ -e work/before/node_modules/three ] || (cd work/before && timeout 540 bun install --frozen-lockfile)
ln -sfn work/before/node_modules node_modules
[ -e work/after/node_modules ] || ln -s ../before/node_modules work/after/node_modules

bun browser.ts || timeout 540 bun node_modules/playwright-core/cli.js install --with-deps chromium
bun browser.ts

for side in before after; do
  [ -e "work/$side/built" ] && continue
  (cd "work/$side" && VITE_EXPOSE_VOYAGE=yes timeout 900 bun run --bun vite build && timeout 300 bun scripts/preload-scene.ts && touch built)
done
git -C work/after diff --cached --stat
echo "ready: before after"
