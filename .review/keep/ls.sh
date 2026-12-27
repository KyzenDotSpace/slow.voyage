cd /home/user/slow.voyage
b=$1; src=$2; shift 2
timeout 560 bun scripts/long-steps.ts --root=.review/$b/client --source=$src --out=.review/ls/$b "$@" > .review/ls-$b.log 2>&1
