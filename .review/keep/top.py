import json,glob,sys
from collections import defaultdict
d=sys.argv[1]; n=int(sys.argv[2]); key=sys.argv[3] if len(sys.argv)>3 else 'typical'
g=defaultdict(list)
for f in glob.glob(d+'/*-*.json'):
  for x in json.load(open(f)): g[x['name']].append(x)
rows=[]
for k,l in g.items():
  o=sum(x['over'] for x in l)
  if not o: continue
  rows.append((sum(x['typical']*x['over'] for x in l)/o,max(x['worst'] for x in l),o,sum(x['count'] for x in l),sorted(x['middle'] for x in l)[len(l)//2],k,len([x for x in l if x['over']])))
rows=[r for r in rows if r[2]>=5]
rows.sort(key=lambda r:-r[{'typical':0,'worst':1,'over':2}[key]] if key!='sum' else -r[0]*r[2])
for r in rows[:n]: print("%.2f worst %.1f over %d/%d mid %.2f %s [%d]"%r)
