import json,sys
p=json.load(open(sys.argv[1])); n={x['id']:x for x in p['nodes']}
par={}
for x in p['nodes']:
  for c in x.get('children',[]): par[c]=x['id']
self={}
for s,d in zip(p['samples'],p['timeDeltas']): self[s]=self.get(s,0)+d/1000
tot={};own={}
def nm(i):
  f=n[i]['callFrame'];return f"{f['functionName'] or '(anon)'} {f['url'].split('/')[-1][:14]}:{f['lineNumber']+1}"
for i,t in self.items():
  own[nm(i)]=own.get(nm(i),0)+t
  seen=set();j=i
  while j is not None:
    k=nm(j)
    if k not in seen: seen.add(k);tot[k]=tot.get(k,0)+t
    j=par.get(j)
N=int(sys.argv[2]) if len(sys.argv)>2 else 40
print('TOTAL');[print(f"{v:8.1f} {k}") for k,v in sorted(tot.items(),key=lambda a:-a[1])[:N]]
print('SELF');[print(f"{v:8.1f} {k}") for k,v in sorted(own.items(),key=lambda a:-a[1])[:N//2]]
