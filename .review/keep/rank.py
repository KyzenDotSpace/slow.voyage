import json,sys,glob
from collections import defaultdict
d=sys.argv[1]; n=int(sys.argv[2]); least=int(sys.argv[3]) if len(sys.argv)>3 else 3
g=defaultdict(list)
for f in glob.glob(d+'/*-*.json'):
  for x in json.load(open(f)): g[x['name']].append(x)
rows=[]
for k,l in g.items():
  o=sum(x['over'] for x in l); c=sum(x['count'] for x in l)
  if o<least: continue
  rows.append((o/c,sum(x['typical']*x['over'] for x in l)/o,max(x['worst'] for x in l),o,c,k,[(x['drive'],x['at'][:3]) for x in sorted(l,key=lambda x:-x['over']) if x['over']][:2]))
rows.sort(key=lambda r:-r[0]*r[1])
print(len(glob.glob(d+'/*-*.json')),'drives')
for r in rows[:n]: print("%5.1f%% typ %.2f worst %.1f over %d/%d %s %s"%((r[0]*100,)+r[1:]))
