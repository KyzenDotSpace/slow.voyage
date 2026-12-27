cd /home/user/slow.voyage
while ps -eo args | grep -q "[k]eep/ab.sh"; do sleep 3; done
P() { timeout 900 bun .review/keep/proof.ts --root=.review/roots/before,.review/roots/after --landscape=$1 --camera=chase --daylight=day --seconds=20 --warm=0 --rounds=1 --out=.review/frame-cpu/p20-$2.json > .review/p20-$2.log 2>&1; }
P forest,desert,fjord a & P jungle,alpine,canyon,highlands b & wait
