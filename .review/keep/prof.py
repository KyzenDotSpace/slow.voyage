import json,sys
from collections import defaultdict
def load(p):
    d=json.load(open(p));n={x['id']:x for x in d['nodes']};par={c:x['id'] for x in d['nodes'] for c in x.get('children',[])}
    s=defaultdict(float);inc=defaultdict(float)
    for i,dt in zip(d['samples'],d['timeDeltas']):
        s[n[i]['callFrame']['functionName'] or 'anon']+=dt/1000
        seen=set();k=i
        while k is not None:
            f=n[k]['callFrame']['functionName'] or 'anon'
            if f not in seen: inc[f]+=dt/1000;seen.add(f)
            k=par.get(k)
    return s,inc
A=[load(p) for p in sys.argv[1].split(',')];B=[load(p) for p in sys.argv[2].split(',')]
for w,t in((0,'self'),(1,'with calls')):
    keys=set().union(*[x[w] for x in A+B]);m=lambda X,k:sum(x[w][k] for x in X)/len(X)
    print(t)
    for k in sorted(keys,key=lambda k:-(m(B,k)-m(A,k)))[:22]: print(f'  {k:34s} {m(A,k):8.1f} {m(B,k):8.1f}')
