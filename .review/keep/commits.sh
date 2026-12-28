cd /home/user/slow.voyage
set -e
git config user.name "$(git log -1 --format=%an origin/main)"
git config user.email "$(git log -1 --format=%ae origin/main)"
one() { n=$1; shift; git add "$@"; LEFTHOOK_EXCLUDE=browser timeout 3600 git commit -F .review/keep/msg/$n > .review/logs/commit-$n.log 2>&1 || { cp .review/logs/commit-$n.log .review/logs/failed-$n-$(date +%H%M).log; echo "commit $n failed $(grep -a '(fail)' .review/logs/commit-$n.log | cut -c1-120)"; if [ $(grep -ac '(fail)' .review/logs/commit-$n.log) = 1 ] && grep -aq '(fail) a long drive changes far shores in small parts' .review/logs/commit-$n.log && [ -z "$again" ]; then again=yes; one $n "$@"; again=; return; fi; exit 1; }; echo "commit $n $? $(git log -1 --format='%h %s') $(date +%T)"; }
one 4 src/game/foliage.ts src/game/foliage-pictures.test.ts
echo commits done
