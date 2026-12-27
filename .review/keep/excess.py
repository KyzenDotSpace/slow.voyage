import sys,numpy as np
sys.argv=['x','forest-1000']+sys.argv[1:]
from PIL import Image,ImageDraw
def seq(f): return np.stack([np.asarray(Image.open(f'{f}/{i:02d}.png').convert('L')).astype(np.float32) for i in range(60)])
def blocks(d,n=16):
    h,w=d.shape[-2]//n,d.shape[-1]//n
    return d[...,:h*n,:w*n].reshape(*d.shape[:-2],h,n,w,n).mean(axis=(-3,-1))
def pulse(s): return np.maximum(0,np.minimum(np.abs(s[1:-1]-s[:-2]),np.abs(s[1:-1]-s[2:]))-np.abs(s[:-2]-s[2:]))
for name in('forest-1000','jungle-1000'):
    A,B=[seq(f'.review/shots/drive/{name}-{k}') for k in('24','28')]
    pa,pb=blocks(pulse(A)),blocks(pulse(B)); e=pb-pa
    print(name,'after minus before', [ (int(t)+1,round(float(e[t,y,x]),1),int(x*16),int(y*16)) for t,y,x in (np.unravel_index(i,e.shape) for i in np.argsort(-e.ravel())[:6])],'before minus after max',round(float(-e.min()),1))
    c=np.abs(np.diff(A,axis=0)).mean((1,2)),np.abs(np.diff(B,axis=0)).mean((1,2))
    print('  frame to frame change before',np.round([c[0].min(),c[0].max()],2),'after',np.round([c[1].min(),c[1].max()],2),'largest gap',round(float(np.abs(c[0]-c[1]).max()),3))
    im=Image.new('RGB',(480*4+0,270*2*5))
    d=ImageDraw.Draw(im)
    for i,f in enumerate(range(0,60,6)):
        for j,k in enumerate(('24','28')):
            r,cc=divmod(i,4)
    W=384;H=216
    im=Image.new('RGB',(W*5,H*4))
    for i,f in enumerate(range(0,60,6)):
        r,cc=divmod(i,5)
        for j,k in enumerate(('24','28')): im.paste(Image.open(f'.review/shots/drive/{name}-{k}/{f:02d}.png').convert('RGB').resize((W,H)),(cc*W,(r*2+j)*H))
    im.save(f'report/row-{name[:6]}.jpg',quality=84)
