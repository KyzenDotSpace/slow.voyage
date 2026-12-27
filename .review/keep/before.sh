cd /home/user/slow.voyage
for season in summer winter; do for l in alpine canyon desert fjord forest highlands jungle; do
  [ -f .review/ls/full-before/$l-$season-$1.json ] && continue
  timeout 500 bun scripts/long-steps.ts --root=.review/base/client --out=.review/ls/full-before --landscape=$l --season=$season --speed=$1 --seconds=180 --rounds=1 --lanes=1 2>&1 | grep "kinds of step\|collections\|rror" >> .review/full-before.log
done; done
