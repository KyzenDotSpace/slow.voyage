cd /home/user/slow.voyage
K=.review/keep; S=/tmp/claude-0/s/382470775476/scratchpad
while kill -0 $1 2>/dev/null; do sleep 3; done
bun $K/static.ts $S/wt/fix/dist/client 4199 & srv=$!
sleep 1
for land in forest jungle; do timeout 1500 bun $K/probe.ts --base=http://127.0.0.1:4199/ --label=sfix --landscape=$land --width=960 --height=540 --at=2000,3500 --cameras=chase,cockpit --still=no --cards=no > .review/logs/count-$land-fix.log 2>&1 & pids="$pids $!"; done
wait $pids; kill $srv; echo fix counts done
