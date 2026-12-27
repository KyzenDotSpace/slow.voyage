cd /home/user/slow.voyage
for l in forest,fjord jungle,alpine highlands,desert canyon; do
 for p in "b 3072"; do set -- $p; timeout 900 bun .review/keep/shaders.ts http://127.0.0.1:$2/ .review/shaders/$1 $l; done; done > /tmp/claude-0/shade-all.log 2>&1
echo finished >> /tmp/claude-0/shade-all.log
