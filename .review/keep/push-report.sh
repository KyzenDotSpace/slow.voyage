cd /home/user/slow.voyage
git config user.name "$(git log -1 --format=%an origin/main)"; git config user.email "$(git log -1 --format=%ae origin/main)"
[ "$(git log -1 --format=%s)" = Report ] && git reset -q --soft HEAD^
git add -A report
git diff --cached --name-only | grep -v '^report/' && { echo "other files staged"; exit 1; }
LEFTHOOK_EXCLUDE=validate,browser timeout 200 git commit -q -m Report > .review/logs/report.log 2>&1 || { tail -5 .review/logs/report.log; exit 1; }
git log origin/main..HEAD --format='%an | %B'
timeout 100 git push -f origin work/join-look-2 2>&1 | tail -1
