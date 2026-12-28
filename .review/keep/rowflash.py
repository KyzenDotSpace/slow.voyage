import sys,json,numpy as np
exec(open('.review/keep/flash.py').read().split("name=sys.argv[1]")[0])
from PIL import Image,ImageDraw
name=sys.argv[1]; F='.review/shots/rows/'
A,B=[seq(f'{F}{name}-{k}') for k in('m24','m28')]
pa,pb=[json.load(open(f'{F}{name}-{k}/places.json')) for k in('m24','m28')]
print('##',name,'same places',all(abs(u['s']-v['s'])<1e-6 and u['seed']==v['seed'] for u,v in zip(pa,pb)),'s',round(pa[0]['s'],1),round(pa[-1]['s'],1),'kmh',round(pa[0]['speed']*3.6,1))
d=blocks(np.abs(A-B)); m=d.mean(axis=(1,2)); print('diff median',round(float(np.median(m)),3),'largest block',round(float(d.max()),1),'step of mean diff',round(float(np.abs(np.diff(m)).max()),3))
P=[blocks(pulse(s)) for s in(A,B)]
T=[blocks(np.abs(np.diff(s,axis=0))) for s in(A,B)]
for n,p,t in zip(('before','after'),P,T): print(n,'flash',round(float(p.mean()),3),'max',round(float(p.max()),1),'move',round(float(t.mean()),3),'top band',round(float(t[:,:17].mean()),3),'flash top band',round(float(p[:,:17].mean()),3))
e=P[1]-P[0]; q=e.reshape(58,-1); tops=[]
for t in np.argsort(-q.max(axis=1))[:6]:
    y,x=np.unravel_index(q[t].argmax(),e[t].shape); tops.append((int(t)+1,int(x)*16,int(y)*16)); print('  extra flash',round(float(q[t].max()),1),'frame',t+1,'at',x*16,y*16)
avg=e.mean(axis=0); y,x=np.unravel_index(avg.argmax(),avg.shape); print('  steady extra flash',round(float(avg.max()),2),'at',x*16,y*16)
tops=tops[:2]+[(30,int(x)*16,int(y)*16)]
im=Image.new('RGB',(5*240,6*182)); D=ImageDraw.Draw(im)
for r,(t,x,y) in enumerate(tops):
    cx=min(max(x-32,0),960-80); cy=min(max(y-22,0),540-60)
    for j,k in enumerate(('m24','m28')):
        for c in range(5):
            f=min(max(t-2+c,0),59)
            im.paste(Image.open(f'{F}{name}-{k}/{f:02d}.png').convert('RGB').crop((cx,cy,cx+80,cy+60)).resize((240,180),Image.LANCZOS),(c*240,(r*2+j)*182))
            D.text((c*240+3,(r*2+j)*182+2),f'{k} f{f}',fill=(255,255,0))
im.save(f'.review/shots/rows/top-{name}.png')
im=Image.new('RGB',(1920,1080))
for j,k in enumerate(('m24','m28')):
    for i,f in enumerate((5,50)): im.paste(Image.open(f'{F}{name}-{k}/{f:02d}.png').convert('RGB'),(j*960,i*540))
im.save(f'.review/shots/rows/pair-{name}.png')
