import json,sys,glob
from collections import defaultdict
p=json.load(open(sys.argv[1])); own=defaultdict(int); tot=defaultdict(int); via=defaultdict(int)
sys.setrecursionlimit(99999)
def nm(n): f=n['callFrame']; return f"{f['functionName'] or '(anon)'} {f['url'].split('/')[-1][:8]}:{f['lineNumber']+1}"
def walk(n,stack):
  k=nm(n); s=n['selfSize']; own[k]+=s
  if s: via[' < '.join([k]+[x for x in reversed(stack[-4:])])]+=s
  for x in set(stack+[k]): tot[x]+=s
  for c in n.get('children',[]): walk(c,stack+[k])
walk(p['head'],[])
T=sum(own.values()); print('MB',T/1e6)
N=int(sys.argv[2])
for t,d in(('SELF',own),('TOTAL',tot),('VIA',via)):
  print(t)
  for k,v in sorted(d.items(),key=lambda a:-a[1])[:N]: print("%5.1f%% %7.1f MB %s"%(v/T*100,v/1e6,k[:230]))
