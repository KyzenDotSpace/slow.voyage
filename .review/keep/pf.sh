cd /home/user/slow.voyage
timeout 520 bun .review/keep/proof.ts --root=.review/base/client,.review/$3/client --landscape=$1 --camera=chase --daylight=day --seconds=${2:-20} --warm=0 --rounds=1 --proof=10 --compare --out=.review/frame-cpu/proof-$1-$3.json > .review/proof-$1.log 2>&1; grep -A6 "same\|DIFFERS" .review/proof-$1.log | cut -c1-300
