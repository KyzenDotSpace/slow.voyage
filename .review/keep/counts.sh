cd /home/user/slow.voyage
K=.review/keep; S=/tmp/claude-0/s/382470775476/scratchpad
for n in 24 25 26 27 28; do bun $K/static.ts $S/wt/$n/dist/client 41$n & echo $! >> $S/static.pids; done
sleep 1
for land in forest jungle alpine fjord; do for n in 24 25 26 27 28; do echo "$land $n"; done; done | xargs -P 4 -L 1 bash -c 'timeout 1500 bun .review/keep/probe.ts --base=http://127.0.0.1:41$1/ --label=s$1 --landscape=$0 --width=960 --height=540 --at=2000,3500 --cameras=chase,cockpit --still=no --cards=no > .review/logs/count-$0-$1.log 2>&1; echo $0 $1 $?'
kill $(cat $S/static.pids); rm $S/static.pids
