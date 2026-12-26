cd /home/user/slow.voyage
k=.review/keep; tag=$1; base=$2; label=$3; land=$4; query=$5; shift 5
port=$((20000 + RANDOM % 20000))
mkdir -p .review/logs
timeout 1700 bun $k/probe.ts --port=$port --base=http://127.0.0.1:$base/ --label=$label --landscape=$land --width=960 --height=556 "$@" > .review/logs/$label-$tag.log 2>&1 &
pid=$!
for i in $(seq 200); do grep -q ready .review/logs/$label-$tag.log && break; kill -0 $pid 2>/dev/null || break; sleep 2; done
IFS='|' read -ra list <<< "$query"
for q in "${list[@]}"; do timeout 1200 curl -s "http://localhost:$port/?$q" >> .review/logs/$label-$tag.txt; done
kill $pid
echo "done $label $tag"
