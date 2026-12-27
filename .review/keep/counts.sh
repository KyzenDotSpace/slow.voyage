cd /home/user/slow.voyage; P=/tmp/claude-0/s/576191503381/scratchpad
one(){ n=$1; r=$2; shift 2; timeout 300 bun .review/keep/count.ts --root=$r --warm=1000 --frames=300 --top=14 "$@" > $P/k-$n.txt 2>&1; }
export -f one; export P
B=/home/user/base/dist/client
{
for l in forest jungle; do for r in base:$B s1:.review/keep-s1 s2:.review/keep-s2 s3:.review/keep-b3; do echo "one $l-day-${r%%:*} ${r##*:} --landscape=$l"; done; done
for r in base:$B s2:.review/keep-s2 s3:.review/keep-b3; do echo "one forest-night-${r%%:*} ${r##*:} --landscape=forest --daylight=night --weather=rain"; done
} | xargs -P4 -I{} bash -c '{}'
echo done > $P/k-done
