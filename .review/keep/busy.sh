cd /home/user/slow.voyage
pids=""; for i in 1 2 3 4 5 6 7 8; do timeout 6000 bun -e 'const p=process.ppid; for(;;) if (process.ppid!==p) break' & pids="$pids $!"; done
NEW=$(cat .review/keep/clockfiles)
OTHER="src/game/first-draws.test.ts src/game/garage-prefetch.test.ts src/game/mirror-warmup.test.ts src/game/start-order.test.ts src/game/lod-field.test.ts src/game/ground-scout.test.ts src/game/arrivals.test.ts src/game/idle-steps.test.ts src/game/paced.test.ts src/game/ground-scatter.test.ts src/game/stream-slices.test.ts"
run() { ( name=$1; cd $2; shift 2; timeout 900 bun test --parallel=2 --max-concurrency=2 --timeout 60000 "$@" 2>&1 | grep -aE "\(fail\)| pass$| fail$" | tr '\n' ' ' | cut -c1-600 | sed "s/^/$name /" >> /home/user/slow.voyage/.review/busy.log; echo >> /home/user/slow.voyage/.review/busy.log ); }
: > .review/busy.log
stream() { for r in $(seq 1 20); do
  run new /home/user/slow.voyage $NEW
  [ $((r % 2)) = 0 ] && run old /home/user/base $NEW
  [ $((r % 2)) = 1 ] && run other /home/user/slow.voyage $OTHER
done; }
stream & A=$!; stream & B=$!; wait $A $B
kill $pids
