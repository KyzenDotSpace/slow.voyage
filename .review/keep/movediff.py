import numpy as np,os,sys
from PIL import Image
P=lambda l,k,i:np.asarray(Image.open(f'.review/shots/moving/{l}-{k}-{i}.png').convert('RGB')).astype(float)
for l in('forest','jungle'):
  for i in range(9):
    if not all(os.path.exists(f'.review/shots/moving/{l}-{k}-{i}.png') for k in('25','28','fix')): continue
    r=P(l,'25',i)
    for k in('28','fix'):
        d=np.abs(P(l,k,i)-r).mean(2);q=d.reshape(45,16,80,16).mean((1,3));o=np.argsort(-q.ravel())[:3]
        print(l,i,k,round(d.mean(),3),[(round(float(q.ravel()[j]),1),int(j%80*16),int(j//80*16)) for j in o],end=' | ')
    print()
