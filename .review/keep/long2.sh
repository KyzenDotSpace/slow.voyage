cd /home/user/slow.voyage
while ! grep -q "long done" .review/logs/long.log; do sleep 2; done
W=/tmp/claude-0/s/382470775476/scratchpad/wt
R=$W/25/dist/client,$W/26/dist/client,$W/fix/dist/client
timeout 1500 bun scripts/stream-steps.ts --root=$R --landscape=forest,jungle --rounds=3 --seconds=10 --warm=0 --speed=200 --lanes=1 --out=.review/stream/long0.json > .review/logs/long0.log 2>&1
echo long done >> .review/logs/long0.log
