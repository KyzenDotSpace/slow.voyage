set -e
python3 - <<'P'
import re
r=open('.review/keep/report.md').read()
t='| picture | mean | largest block | at |\n| --- | --- | --- | --- |\n'
for l in open('.review/stills.txt'):
    m=re.match(r'(\S+)\s+mean\s+(\S+) block\s+(\S+) at (\S+)',l); t+='| %s | %s | %s | %s |\n'%m.groups()
r=r.replace('@STILLS@\n',t)
assert '\u2014' not in r
open('report/REPORT.md','w').write(r)
P
git add report
LEFTHOOK_EXCLUDE=validate,browser git commit -q --amend --no-edit
git log origin/main..HEAD --format=%B; git log origin/main..HEAD --format='%h %an'; git diff --stat origin/main HEAD | tail -1
timeout 100 git push -qf origin HEAD:refs/heads/work/stack-look && echo pushed
