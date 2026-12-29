#!/bin/bash
cd "$(dirname "$0")" || exit 1
side=${1:-hill}
mkdir -p out
cd "work/$side" || exit 1
bun run --bun tsr generate
bun run --bun tsc --noEmit || exit 1
bun test --timeout 600000 src/game/tunnel-hill.test.ts src/game/tunnel-rock.test.ts src/game/cut-face.test.ts src/game/crossings.test.ts src/game/desert-surface.test.ts src/game/woodland.test.ts src/game/open-ground.test.ts src/game/shelter.test.ts src/game/suspension.test.ts 2>&1
code=$?
echo "tests $side: exit $code"
exit "$code"
