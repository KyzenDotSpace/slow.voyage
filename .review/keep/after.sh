cd /home/user/slow.voyage
L=$PWD/.review/logs; W=/tmp/claude-0/s/382470775476/scratchpad/wt; T=$PWD/src/game/long-drive.test.ts
while pgrep -f "^bash .review/keep/commits.sh" > /dev/null; do sleep 3; done
grep -q "commits done" $L/commits.log || { echo stopped; exit 1; }
(cd $W/28 && BROWSER_LOCK=$W/28/browser.lock timeout 1500 bun run test:browser > $L/browser-28.log 2>&1; echo "browser $?")
for pair in "out25 out26" "out27 out28"; do
  for o in $pair; do
    [ $o = out26 ] || cp $T $W/$o/src/game/long-drive.test.ts
    (cd $W/$o && timeout 3000 bun run test > $L/unit-$o.log 2>&1; echo "$o $?") &
  done
  wait
done
echo after done
