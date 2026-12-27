cd /home/user/slow.voyage
for k in race still; do ODD_CLOCK=$k timeout 2700 bun test --preload ./.review/keep/odd-clock.ts --parallel=2 --max-concurrency=2 --timeout 60000 src > .review/odd-$k.log 2>&1 & done; wait
