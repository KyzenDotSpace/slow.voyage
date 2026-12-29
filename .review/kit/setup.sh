#!/usr/bin/env bash
set -euo pipefail
kit=$(cd "$(dirname "$0")" && pwd)
repo=$(git -C "$kit" rev-parse --show-toplevel)
work=${WORK:-$kit/work}
mkdir -p "$work"
[ -d "$repo/node_modules" ] || (cd "$repo" && bun install --frozen-lockfile --ignore-scripts)
while read -r name commit patch; do
  [ -e "$work/$name.ready" ] && continue
  git -C "$repo" cat-file -e "$commit^{commit}" 2>/dev/null || git -C "$repo" fetch --depth=1 origin "$commit"
  git -C "$repo" worktree remove --force "$work/$name" 2>/dev/null || true
  git -C "$repo" worktree add --quiet --force --detach "$work/$name" "$commit"
  [ -z "$patch" ] || git -C "$work/$name" apply "$kit/patches/$patch"
  ln -sfn "$repo/node_modules" "$work/$name/node_modules"
  touch "$work/$name.ready"
  echo "$name is ready"
done < "$kit/versions.txt"
