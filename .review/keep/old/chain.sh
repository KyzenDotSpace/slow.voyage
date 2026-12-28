while kill -0 18499 2>/dev/null; do sleep 2; done
bun .review/keep/drive.ts 18,23 forest,jungle,fjord 4 > .review/drive.log 2>&1
bun .review/keep/close.ts 18,23 . 4 > .review/close.log 2>&1
bun .review/keep/drives.ts 18,23 . 4 > .review/drives.log 2>&1
