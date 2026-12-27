cd /home/user/slow.voyage
pair(){ for s in $6; do p=3071; [ $s = after ] && p=3072; timeout 1500 bun .review/keep/pair.ts --url http://127.0.0.1:$p/ --port $p --landscape $2 --along $3 --weather clear --side $s --name $1 --steps $4 --speed $5 --out .review/pair; done; }
for l in forest jungle fjord; do timeout 1800 bun .review/keep/sixty.ts --url http://127.0.0.1:3072/ --port 3072 --landscape $l --along 1500 --weather clear --out .review/sixty/$l; done
pair jungle-day jungle 4892 30,90 0 after
pair forest-day forest 1500 90,150 27.8 after
pair fjord-day fjord 2500 90,150 27.8 after
for l in alpine highlands desert canyon; do pair $l-day $l 1500 90,150 27.8 "before after"; done
echo finished
