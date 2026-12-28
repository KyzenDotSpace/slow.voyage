cd /home/user/slow.voyage
while ! grep -q "fix counts done" .review/logs/counts-fix.log; do sleep 3; done
W=/tmp/claude-0/s/382470775476/scratchpad/wt
R=$W/25/dist/client,$W/26/dist/client,$W/28/dist/client,$W/fix/dist/client
mkdir -p .review/stream
timeout 2400 bun scripts/stream-steps.ts --root=$R --landscape=forest,jungle --rounds=3 --seconds=30 --warm=5 --speed=200 --lanes=1 --out=.review/stream/long.json > .review/logs/long.log 2>&1
echo long done >> .review/logs/long.log
