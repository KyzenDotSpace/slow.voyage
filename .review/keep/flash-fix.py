import sys,json,numpy as np
from PIL import Image
def seq(f): return np.stack([np.asarray(Image.open(f'{f}/{i:02d}.png').convert('L')).astype(np.float32) for i in range(60)])
def blocks(d,n=16):
    h,w=d.shape[-2]//n,d.shape[-1]//n
    return d[...,:h*n,:w*n].reshape(*d.shape[:-2],h,n,w,n).mean(axis=(-3,-1))
def pulse(s):
    a,b,c=s[:-2],s[1:-1],s[2:]
    return np.maximum(0,np.minimum(np.abs(b-a),np.abs(b-c))-np.abs(a-c))
name=sys.argv[1]
A,B=[seq(f'.review/shots/drive/{name}-{k}') for k in('24','fix')]
pa,pb=[json.load(open(f'.review/shots/drive/{name}-{k}/places.json')) for k in('24','fix')]
print(name,'same places',all(abs(u['s']-v['s'])<1e-6 and u['seed']==v['seed'] for u,v in zip(pa,pb)),'s',round(pa[0]['s'],1),round(pa[-1]['s'],1),'speed',round(pa[0]['speed']*3.6,1))
d=blocks(np.abs(A-B)); m=d.mean(axis=(1,2)); k=d.reshape(60,-1)
print('mean diff per frame min/median/max',*(round(float(v),3) for v in(m.min(),np.median(m),m.max())),'frame',int(m.argmax()))
for t in np.argsort(-k.max(axis=1))[:5]:
    y,x=np.unravel_index(k[t].argmax(),d[t].shape); print('  frame',t,'block',round(float(k[t].max()),1),'at',x*16,y*16)
for n,s in(('before',A),('after',B)):
    p=blocks(pulse(s)); q=p.reshape(58,-1)
    top=np.argsort(-q.max(axis=1))[:4]
    print(n,'flash mean',round(float(p.mean()),3),'top',[(int(t)+1,round(float(q[t].max()),1),*(int(v)*16 for v in np.unravel_index(q[t].argmax(),p[t].shape)[::-1])) for t in top])
e=blocks(np.abs(pulse(A)-pulse(B))); 
sharp=[np.abs(np.diff(s,axis=2)).mean(axis=(1,2)) for s in(A,B)]
for n,s in zip(('before','after'),sharp): print(n,'sharpness jump',round(float(np.abs(np.diff(s)).max()),3),'at',int(np.abs(np.diff(s)).argmax())+1)
