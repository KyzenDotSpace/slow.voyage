cd /home/user/slow.voyage
until grep -q finished /tmp/claude-0/side.log; do sleep 5; done
for l in forest jungle fjord; do for p in "3071 sixty-before" "3072 sixty"; do set -- $p; timeout 1800 bun .review/keep/sixty.ts --url http://127.0.0.1:$1/ --port $1 --landscape $l --along 1500 --weather clear --out .review/$2/$l; done; done
rm -f .review/shaders/b/*.json
timeout 900 bun .review/keep/shaders.ts http://127.0.0.1:3072/ .review/shaders/b forest,jungle
timeout 900 bun .review/keep/shaders.ts http://127.0.0.1:3072/ .review/shaders/b fjord,alpine
timeout 900 bun .review/keep/shaders.ts http://127.0.0.1:3072/ .review/shaders/b highlands,desert
timeout 900 bun .review/keep/shaders.ts http://127.0.0.1:3072/ .review/shaders/b canyon
echo done
