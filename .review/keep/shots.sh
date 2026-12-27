cd /home/user/slow.voyage
S() { SEASON=$2 timeout 1500 bun .review/keep/proof.ts --root=.review/roots/before,.review/roots/after --landscape=$1 --camera=$3 --daylight=$4 --weather=$5 --seconds=$6 --rounds=1 --shots=.review/shots/$2 --out=.review/frame-cpu/shots-$1.json; }
if [ $1 = a ]; then S jungle summer chase day clear 10; S forest summer chase day clear 10; S fjord summer chase day clear 10; S desert summer chase day clear 25; else S alpine winter chase day clear 10; S canyon summer chase day clear 25; S highlands autumn chase day rain 10; S jungle summer chase night rain 10; fi
