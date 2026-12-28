import sys,glob,os,numpy as np
from PIL import Image
l=sys.argv[1];L=lambda k:np.asarray(Image.open(f'.review/shots/spot/{l}-{k}.png').convert('RGB')).astype(float)
r=L('25')
for k in('28','28-cast','28-fronds','28-lean','28-cores','28-cover','28-reach'):
    if not os.path.exists(f'.review/shots/spot/{l}-{k}.png'): continue
    d=np.abs(L(k)-r).mean(2);q=d.reshape(45,16,80,16).mean((1,3));o=np.argsort(-q.ravel())[:5]
    print(k,round(d.mean(),3),[(round(q.ravel()[i],1),int(i%80*16),int(i//80*16)) for i in o])
