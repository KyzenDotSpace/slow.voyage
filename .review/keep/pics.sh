cd "$1"; builds=${2:-base four}; rm -f .review/pics-done
for scene in "forest night rain" "jungle day clear" "jungle night rain" "alpine day clear winter"; do
for v in $builds; do
set -- $scene
echo "timeout 2400 bun .review/keep/shots.ts --root=.review/out/$v --out=.review/pics/$v --landscape=$1 --daylight=$2 --weather=$3 --season=$4 --frames=6000 --want=near,mid,far,distant,folknear,folkmid,folkfar > .review/pics-$1-$2-$v.txt 2>&1"
done; done | xargs -P 4 -I{} sh -c '{}'
echo done > .review/pics-done
