cd /home/user/slow.voyage
while kill -0 $1 2>/dev/null; do sleep 2; done
bun .review/keep/drive.ts fix forest,jungle 2 > .review/logs/drive-fix.log 2>&1 &
bun .review/keep/steps.ts 25,26,27,28,fix,24 forest 2 > .review/logs/steps.log 2>&1 &
wait
bun .review/keep/programs.ts 24,25,26,27,28 forest,jungle,alpine,fjord jungle+alpine+forest 20 > .review/logs/programs.log 2>&1
bash .review/keep/counts.sh > .review/logs/counts.log 2>&1
echo chain done
