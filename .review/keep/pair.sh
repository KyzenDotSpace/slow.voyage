#!/bin/bash
cd /home/user/slow.voyage
for r in /home/user/base/dist/client:.review/a ${NEW:-.review/keep-b3}:.review/b; do timeout 540 bun .review/keep/shots.ts --root=${r%%:*} --out=${r##*:} "$@" & done; wait
