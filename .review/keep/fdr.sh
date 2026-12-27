cd /home/user/slow.voyage
b=$1; l=$2; shift 2
timeout 560 bun scripts/first-draws.ts --root=.review/$b/client --out=.review/fdr/$b --landscape=$l "$@" > .review/fd-$b-$l.log 2>&1
grep "traffic from" .review/fd-$b-$l.log | sed "s/^/$b /"
