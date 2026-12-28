cd /home/user/slow.voyage
rm -rf report; mkdir report; cp .review/hold/report/* report/; rm -f report/REPORT.md
python3 .review/keep/report.py && bunx biome check --write report/REPORT.md 2>&1 | tail -1
grep -nE "@[A-Z]" report/REPORT.md; grep -niE "claude|anthropic|—|–" report/REPORT.md
bash .review/keep/push-report.sh
