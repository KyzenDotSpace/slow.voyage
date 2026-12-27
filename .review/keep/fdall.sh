cd /home/user/slow.voyage
b=$1; shift
exec timeout 3000 bun scripts/first-draws.ts --root=.review/$b/client --out=.review/fd/$b --seconds=20 "$@" > .review/fd-$b-all.log 2>&1
