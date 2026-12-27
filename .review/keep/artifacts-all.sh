#!/bin/bash
# artifacts-all.sh parallel seconds ; jobs in lines "side port landscape condition"
cd /home/user/slow.voyage; O=/home/user/slow.voyage/.review/check; mkdir -p $O
for l in forest jungle fjord alpine highlands desert canyon; do for c in day rain; do echo "a 3071 $l $c"; echo "b 3072 $l $c"; done; done | xargs -P $1 -L 1 bash -c 'timeout 5400 bun /home/user/slow.voyage/scripts/artifacts.ts --url http://127.0.0.1:$1/ --landscape $2 --condition $3 --seconds '$2' --frames no --software --out .review/check/$0 > .review/check/$0-$2-$3.log 2>&1; echo "$0 $2 $3 $(tail -1 .review/check/$0-$2-$3.log)" >> .review/check/all.txt'
