import json,sys
p=json.load(open(sys.argv[1])); n={x['id']:x for x in p['nodes']}
root=sys.argv[2]; least=float(sys.argv[3]); 
own={}
for s,d in zip(p['samples'],p['timeDeltas']): own[s]=own.get(s,0)+d/1000
sys.setrecursionlimit(9999)
T={}
def tot(i):
  if i not in T: T[i]=own.get(i,0)+sum(tot(c) for c in n[i].get('children',[]))
  return T[i]
def show(i,d):
  if tot(i)<least: return
  f=n[i]['callFrame']; print('  '*d+f"{tot(i):.1f} ({own.get(i,0):.1f}) {f['functionName'] or '(anon)'} {f['url'].split('/')[-1][:8]}:{f['lineNumber']+1}")
  if d<int(sys.argv[4]) :
    for c in sorted(n[i].get('children',[]),key=lambda c:-tot(c)): show(c,d+1)
for i,x in n.items():
  if x['callFrame']['functionName']==root and tot(i)>=least and 'routes' in x['callFrame']['url']: show(i,0)
