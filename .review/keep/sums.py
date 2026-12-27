import json,re,subprocess,sys,collections
def pre(t):
    t='\n'.join('' if re.match(r'\s*#\s*(version|extension|pragma)',l) else l for l in t.split('\n'))
    t=re.sub(r'//.*','',t)
    r=subprocess.run(['cpp','-P','-undef','-w','-D__VERSION__=300','-DGL_ES=1'],input=t,capture_output=True,text=True)
    return r.stdout
def cost(t):
    t=pre(t); f={}; i=0
    for m in re.finditer(r'\b(\w+)\s+(\w+)\s*\(([^(){};]*)\)\s*\{',t):
        if m.start()<i: continue
        d=1;j=m.end()
        while d and j<len(t): d+= (t[j]=='{')-(t[j]=='}'); j+=1
        f.setdefault(m[2],[]).append(t[m.end():j]); i=j
    memo={}
    B=set('sin cos exp exp2 log log2 pow sqrt inversesqrt abs sign floor fract mod min max clamp mix step smoothstep length distance dot cross normalize reflect refract dFdx dFdy fwidth texture texture2D textureLod atan acos asin tan'.split())
    def c(n,seen=()):
        if n in memo: return memo[n]
        if n in seen: return 0
        b=max(f[n],key=len)
        b2=re.sub(r'(\d)e[-+]\d',r'\1',b); b2=re.sub(r'\bfor\s*\([^)]*\)','',b2)
        k=len(re.findall(r'[-+*/]=?|[<>]=?|\?',b2))
        for w in re.findall(r'\b(\w+)\s*\(',b2):
            if w in f: k+=c(w,seen+(n,))
            elif w in B: k+=1
        memo[n]=k; return k
    return c('main') if 'main' in f else 0
if __name__=='__main__':
    for land in sys.argv[3].split(','):
        r=[]
        for d in sys.argv[1:3]:
            ps=json.load(open(f'{d}/{land}.json')); q=collections.defaultdict(list)
            for p in ps: q[p['name']].append((cost(p['f']),cost(p['v']),len(p['f']),p['f'],p['v']))
            r.append((ps,{k:sorted(v,key=lambda x:x[:3]) for k,v in q.items()}))
        (a,A),(b,B)=r
        print(land,'programs',len(a),len(b))
        for k in sorted(set(A)|set(B)):
            x=A.get(k,[]);y=B.get(k,[])
            if [z[3:] for z in x]!=[z[3:] for z in y]:
                if len(x)!=len(y): print('  ',k,'count',len(x),len(y))
                for p,q in zip(x,y):
                    if p[3:]!=q[3:]: print('  ',k,'fragment',p[0],q[0],f'{100*(q[0]/max(p[0],1)-1):+.2f}%','vertex',p[1],q[1],f'{100*(q[1]/max(p[1],1)-1):+.2f}%')
