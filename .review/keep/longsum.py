import json,sys
import numpy as np
d=json.load(open(sys.argv[1]))
R={}
for r in d:
    b=r['root'].split('/')[-3]
    R.setdefault((r['landscape'],b),[]).append(np.array(r['result']['frames']))
for (l,b),fs in R.items():
    n=min(map(len,fs)); a=np.stack([f[:n] for f in fs]); m=np.median(a,axis=0); lo=a.min(axis=0)
    t=np.argsort(-lo)[:6]
    print(l,b,'mean of rounds',[round(float(x.mean()),2) for x in a],'longest of rounds',[round(float(x.max()),1) for x in a],'longest of frame medians',round(float(m.max()),1),'at',int(m.argmax()),'least-of-rounds top',[(int(i),round(float(lo[i]),1)) for i in t])
