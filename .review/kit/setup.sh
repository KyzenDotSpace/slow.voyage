#!/bin/bash
set -euo pipefail
kit=$(cd "$(dirname "$0")" && pwd -P)
base=9fa662d97a853387d1f99e1d8bf0ecc2c43513f6
cd "$kit"
mkdir -p work out
git cat-file -e "$base^{commit}" 2>/dev/null || timeout 300 git fetch origin "$base" || timeout 300 git fetch --unshallow origin
sides="mouths hill no-shadow five-leaves short-hill simple-hill all-cheaper"
[ $# -gt 0 ] && sides="mouths $*"

for side in $sides; do
  [ -e "work/$side/patched" ] && continue
  if [ -e "work/$side/package.json" ]; then git worktree remove --force "work/$side"; fi
  git worktree prune
  git worktree add --detach "$kit/work/$side" "$base"
  git -C "work/$side" apply --index "$kit/patches/closed-mouths.patch"
  if [ "$side" != mouths ]; then git -C "work/$side" apply --index "$kit/patches/$side.patch"; fi
  touch "work/$side/patched"
done

[ -e work/mouths/node_modules/three ] || (cd work/mouths && timeout 540 bun install --frozen-lockfile)
ln -sfn work/mouths/node_modules node_modules
for side in $sides; do
  [ -e "work/$side/node_modules" ] || ln -s ../mouths/node_modules "work/$side/node_modules"
done

bun browser.ts || timeout 540 bun node_modules/playwright-core/cli.js install --with-deps chromium
bun browser.ts

for side in $sides; do
  [ -e "work/$side/built" ] && continue
  (cd "work/$side" && VITE_EXPOSE_VOYAGE=yes timeout 900 bun run --bun vite build && timeout 300 bun scripts/preload-scene.ts && touch built)
done
echo "ready: $sides"
