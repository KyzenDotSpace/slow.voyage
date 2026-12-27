cd /home/user/slow.voyage
while kill -0 $1 2>/dev/null; do sleep 2; done
bun .review/keep/drive.ts 24,28 forest,jungle 4 > .review/logs/drive.log 2>&1
bun .review/keep/parked.ts 24,28 . 4 > .review/logs/parked.log 2>&1
bun .review/keep/programs.ts 24,25,26,27,28 forest,jungle,alpine,fjord jungle+alpine+forest 20 > .review/logs/programs.log 2>&1
bash .review/keep/counts.sh > .review/logs/counts.log 2>&1
echo chain done
