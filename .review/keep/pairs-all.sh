cd /home/user/slow.voyage
run(){ # name landscape along weather steps speed
 for p in "before 3071" "after 3072"; do set -- "$1" "$2" "$3" "$4" "$5" "$6" $p
  timeout 1500 bun .review/keep/pair.ts --url http://127.0.0.1:$8/ --port $8 --landscape $2 --along $3 --weather $4 --side $7 --name $1 --steps $5 --speed $6 --out .review/pair
 done; }
run jungle-day jungle 4892 clear 30,90 0
run jungle-rain jungle 4892 rain 60,120 0
run road-rain fjord 1500 rain 90,150 27.8
run forest-day forest 1500 clear 90,150 27.8
run forest-rain forest 2500 rain 90,150 27.8
run fjord-day fjord 2500 clear 90,150 27.8
run alpine-day alpine 1500 clear 90,150 27.8
run highlands-day highlands 1500 clear 90,150 27.8
run desert-day desert 1500 clear 90,150 27.8
run canyon-day canyon 1500 clear 90,150 27.8
echo finished
