cd /home/user/slow.voyage
until grep -q "^done" /tmp/claude-0/sixty.log; do sleep 5; done
for j in "highlands 1500 clear" "canyon 1500 clear" "desert 1500 clear" "forest 1500 clear" "jungle 4892 clear" "fjord 2500 clear" "alpine 1500 clear" "forest 2500 rain" "jungle 4892 rain"; do set -- $j
 for p in "before 3071" "after 3072"; do set -- $j $p; v=27.8; [ $1 = jungle ] && v=0; timeout 1500 bun .review/keep/pair3.ts --url http://127.0.0.1:$5/ --port $5 --landscape $1 --along $2 --weather $3 --side $4 --name $1-$3 --steps 90,150 --speed $v --out .review/pair3; done; done
echo finished
