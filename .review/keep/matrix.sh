cd "$1"; mkdir -p .review/counts
for scene in "forest day clear" "forest night rain" "jungle day clear" "alpine day clear winter"; do
for v in base one two three four; do
set -- $scene
echo "timeout 1500 bun .review/keep/count.ts --root=.review/out/$v --landscape=$1 --daylight=$2 --weather=$3 --season=$4 --warm=600 --frames=900 --top=25 > .review/counts/$1-$2-$v.txt 2>&1"
done; done | xargs -P 3 -I{} sh -c '{}'
echo done > .review/counts/done
