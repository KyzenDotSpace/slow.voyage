cd /home/user/slow.voyage
until grep -q "rows done" .review/logs/rows.log; do sleep 3; done
timeout 3000 bun .review/keep/snow.ts m24,m28 > .review/logs/snow.log 2>&1
echo snow done >> .review/logs/snow.log
