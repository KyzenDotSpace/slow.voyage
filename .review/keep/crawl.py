import sys,numpy as np
from PIL import Image,ImageDraw
def shift(p,by,**_):
    o=p
    for axis,v in enumerate(by):
        if v: o=(1-abs(v))*o+abs(v)*np.roll(o,1 if v>0 else -1,axis)
    return o
name=sys.argv[1]; F='.review/shots/rows/'
boxes=[tuple(map(int,b.split(','))) for b in sys.argv[2:]]
def im(k,i): return Image.open(f'{F}{name}-{k}/{i:02d}.png').convert('RGB')
def track(k,box):
    x,y,w,h,f0,f1=box; r=[];g=[np.asarray(im(k,i).convert('L')).astype(np.float32) for i in range(f0,f1)]
    cx,cy=float(x),float(y); path=[(cx,cy)]
    for a,b in zip(g,g[1:]):
        X,Y=int(round(cx)),int(round(cy)); p=a[Y:Y+h,X:X+w]; best=None
        for dy in range(-4,5):
            for dx in range(-14,15):
                if Y+dy<0 or X+dx<0: continue
                q=b[Y+dy:Y+dy+h,X+dx:X+dx+w]
                if q.shape!=p.shape: continue
                e=np.abs(q-p).mean()
                if best is None or e<best[0]: best=(e,dx,dy)
        e,dx,dy=best; q=b[max(Y+dy-2,0):Y+dy+h+2,max(X+dx-2,0):X+dx+w+2]
        for sy in np.arange(-.5,.51,.25):
            for sx in np.arange(-.5,.51,.25):
                s=shift(p,(sy,sx),order=1,mode='nearest'); v=np.abs(s-b[Y+dy:Y+dy+h,X+dx:X+dx+w])[2:-2,2:-2]
                if v.mean()<e: e=v.mean()
        cx+=dx;cy+=dy;path.append((cx,cy));r.append((e,p.std()))
    return np.array(r),path
rows=[]
for n,box in enumerate(boxes):
    pa=None
    for k in('m24','m28'):
        r,path=track(k,box); pa=pa or path
        print(name,'box',box[:4],'frames',box[4:],k,'left over after motion',round(float(r[:,0].mean()),2),'max',round(float(r[:,0].max()),2),'contrast',round(float(r[:,1].mean()),1),'share',round(float((r[:,0]/r[:,1]).mean()),3))
        w,h=box[2:4]; c=[]
        for i in np.linspace(0,len(pa)-1,6).astype(int):
            X,Y=map(int,pa[i]); c.append(im(k,box[4]+int(i)).crop((X,Y,X+w,Y+h)).resize((300,int(300*h/w)),Image.LANCZOS))
        rows.append((k,c))
H=sum(c[0].height+2 for _,c in rows); o=Image.new('RGB',(1810,H)); y=0
for k,c in rows:
    for j,p in enumerate(c): o.paste(p,(j*302,y))
    ImageDraw.Draw(o).text((3,y+3),k,fill=(255,255,0)); y+=c[0].height+2
o.save(f'.review/shots/rows/crawl-{name}.png')
