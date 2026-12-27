cd /home/user/slow.voyage
busy(){ ps -eo args | grep -qE "^bun (scripts/artifacts.ts|.review/keep/pair.ts)|^xargs"; }
while busy; do sleep 3; done
sed -i '/^b fjord day/d' .review/check/all.txt; rm -rf .review/check/b/fjord-day
{ echo "b 3072 fjord day"; for l in alpine jungle forest highlands desert canyon; do for c in rain day; do echo "b 3072 $l $c"; done; done; } | xargs -P 3 -L 1 bash -c 'timeout 5400 bun scripts/artifacts.ts --url http://127.0.0.1:$1/ --landscape $2 --condition $3 --seconds 60 --frames no --software --out .review/check/$0 > .review/check/$0-$2-$3.log 2>&1; echo "$0 $2 $3 $(tail -1 .review/check/$0-$2-$3.log)" >> .review/check/all.txt'
echo finished
