import sys,os,glob,json
import numpy as np
from PIL import Image
def load(p): return np.asarray(Image.open(p).convert('RGB')).astype(np.int16)
def diff(a,b):
    d=np.abs(load(a)-load(b)).mean(axis=2)
    h,w=d.shape; H,W=h//16,w//16
    b16=d[:H*16,:W*16].reshape(H,16,W,16).mean(axis=(1,3))
    y,x=np.unravel_index(b16.argmax(),b16.shape)
    return d,d.mean(),b16.max(),x*16,y*16,(d>8).mean()*100
if __name__=='__main__':
    folder,a,b=sys.argv[1:4]
    for p in sorted(glob.glob(f'{folder}/*-{a}.png')):
        q=p[:-len(f'{a}.png')]+f'{b}.png'
        if not os.path.exists(q): continue
        d,m,mx,x,y,s=diff(p,q)
        note=''
        try:
            u,v=json.load(open(p[:-3]+'json')),json.load(open(q[:-3]+'json'))
            note='same place' if all(abs(u[k]-v[k])<1e-6 for k in('s','x','speed')) and u['seed']==v['seed'] and u['clock']==v['clock'] else f"PLACE {u['s']:.3f}/{v['s']:.3f} seed {u['seed']==v['seed']} clock {u['clock']:.0f}/{v['clock']:.0f}"
            note+=f" progs {u['programs']}/{v['programs']}"
        except FileNotFoundError: pass
        print(f"{os.path.basename(p)[:-len(a)-5]:36s} mean {m:6.3f} block {mx:6.2f} at {x},{y} over8 {s:5.2f}% {note}")
