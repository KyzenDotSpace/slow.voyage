cd /home/user/slow.voyage
kill -STOP $1
while ps -eo args | grep -qE "^bun (scripts/artifacts.ts.*(3071|--landscape fjord)|.review/keep/pair.ts)"; do sleep 3; done
kill -CONT $1
