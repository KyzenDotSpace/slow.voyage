cd /home/user/slow.voyage
while [ -d /proc/9065 ]; do sleep 3; done
for l in highlands desert canyon; do for c in day rain; do echo "a 3071 $l $c"; done; done | xargs -P 2 -L 1 bash -c 'timeout 5400 bun scripts/artifacts.ts --url http://127.0.0.1:$1/ --landscape $2 --condition $3 --seconds 60 --frames no --software --out .review/check/$0 > .review/check/$0-$2-$3.log 2>&1; echo "$0 $2 $3 $(tail -1 .review/check/$0-$2-$3.log)" >> .review/check/all.txt'
