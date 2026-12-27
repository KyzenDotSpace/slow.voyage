import json,sys
sys.path.insert(0,'.review/keep')
from sums import cost
for land in sys.argv[3].split(','):
    a,b=[json.load(open(f'{d}/{land}.json')) for d in sys.argv[1:3]]
    k=lambda p:(p['v'],p['f']); A={k(p) for p in a};B={k(p) for p in b}
    ra=[p for p in a if k(p) not in B]; rb=[p for p in b if k(p) not in A]
    ls=lambda p:set((p['v']+'\n@@'+p['f']).split('\n'))
    sa=[ls(p) for p in ra]; sb=[ls(p) for p in rb]
    c=sorted((len(x^y),i,j) for i,x in enumerate(sa) for j,y in enumerate(sb))
    ua,ub,pairs=set(),set(),[]
    for d,i,j in c:
        if i in ua or j in ub or d>90: continue
        ua.add(i);ub.add(j);pairs.append((d,ra[i],rb[j]))
    print(land,'programs',len(a),len(b),'same text',len(A&B),'paired',len(pairs))
    for t,r,u in(('only before',ra,ua),('only after',rb,ub)):
        for n,p in enumerate(r):
            if n not in u: print('  ',t,p['name'],cost(p['f']),cost(p['v']))
    rows={}
    for d,p,q in pairs:
        x=(cost(p['f']),cost(q['f']),cost(p['v']),cost(q['v'])); rows.setdefault(x,[]).append(d)
    for x,ds in sorted(rows.items(),key=lambda r:-(r[0][1]/r[0][0]-1)):
        g=100*(x[1]/x[0]-1); h=100*(x[3]/max(1,x[2])-1)
        if g>0.35 or h>0.01 or g<0: print(f'   pixel {x[0]} {x[1]} {g:+.2f}%  corner {x[2]} {x[3]} {h:+.2f}%  x{len(ds)}')
