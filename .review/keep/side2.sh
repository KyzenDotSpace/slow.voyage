cd /home/user/slow.voyage
until grep -q finished /tmp/claude-0/side.log; do sleep 5; done
for l in forest jungle fjord; do timeout 1800 bun .review/keep/sixty.ts --url http://127.0.0.1:3071/ --port 3071 --landscape $l --along 1500 --weather clear --out .review/sixty-before/$l; done
rm -f .review/shaders/b/*.json
timeout 900 bun .review/keep/shaders.ts http://127.0.0.1:3072/ .review/shaders/b forest,jungle,fjord,alpine
timeout 900 bun .review/keep/shaders.ts http://127.0.0.1:3072/ .review/shaders/b highlands,desert,canyon
echo done2
