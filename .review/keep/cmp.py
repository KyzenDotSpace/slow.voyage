import json,sys,glob,os
a,b=sys.argv[1:3]; least=float(sys.argv[3]) if len(sys.argv)>3 else 1.5
for f in sorted(glob.glob(a+'/*-*.json')):
  g=b+'/'+os.path.basename(f)
  if not os.path.exists(g): continue
  A={x['name']:x for x in json.load(open(f))}; B={x['name']:x for x in json.load(open(g))}
  print(os.path.basename(f), 'steps over: %d -> %d'%(sum(x['over'] for x in A.values()),sum(x['over'] for x in B.values())))
  rows=[]
  for k in set(A)|set(B):
    if 'draw.' in k: continue
    z={'worst':0,'over':0,'middle':0,'count':0,'at':[]}
    x=A.get(k,z);y=B.get(k,z)
    if max(x['worst'],y['worst'])>=least: rows.append((y['worst']-x['worst'],k,x,y))
  rows.sort(key=lambda r:-r[0])
  for d,k,x,y in rows: 
    if abs(d)>.5 or y['worst']>=least*2: print('  %+.1f %s worst %.1f->%.1f over %d->%d count %d->%d at %s'%(d,k,x['worst'],y['worst'],x['over'],y['over'],x['count'],y['count'],y['at'][:6]))
