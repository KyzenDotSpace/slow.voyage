#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
kit=$PWD
base=9fa662d97a853387d1f99e1d8bf0ecc2c43513f6
after_tree=3852a8785b7532743cab9c1293c9259735cc5638
root=$(git rev-parse --show-toplevel)
git cat-file -e "$base^{commit}" 2>/dev/null || git fetch origin "$base"
mkdir -p work
for side in before after; do
  [ -e "work/$side/.git" ] || git worktree add --detach "$kit/work/$side" "$base"
done
git -C work/after diff --cached --quiet "$base" && git -C work/after apply --index "$kit/after.patch"
[ "$(git -C work/before write-tree)" = "$(git rev-parse "$base^{tree}")" ] || { echo "before is not the live version"; exit 1; }
[ "$(git -C work/after write-tree)" = "$after_tree" ] || { echo "after is not the tunnel version"; exit 1; }
modules=$root/node_modules
if [ ! -d "$modules" ] || ! git diff --quiet "$base" -- "$root/package.json" "$root/bun.lock"; then
  modules=$kit/work/before/node_modules
  [ -d "$modules" ] || (cd work/before && bun install --frozen-lockfile --ignore-scripts)
fi
for side in before after; do
  [ -e "work/$side/node_modules" ] || ln -s "$modules" "work/$side/node_modules"
  cp parts/*.js "work/$side/"
done
echo "ready: before $(git -C work/before write-tree), after $(git -C work/after write-tree), bun $(bun --version)"
