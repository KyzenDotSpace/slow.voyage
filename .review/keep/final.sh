cd /home/user/slow.voyage
for season in summer winter; do for l in alpine canyon desert fjord forest highlands jungle; do
  [ -f .review/ls/full-after/$l-$season-$1.json ] && continue
  timeout 500 bun scripts/long-steps.ts --root=.review/final/client --out=.review/ls/full-after --landscape=$l --season=$season --speed=$1 --seconds=180 --rounds=1 --lanes=1 2>&1 | grep "kinds of step\|collections\|rror" >> .review/full-final.log
done; done
