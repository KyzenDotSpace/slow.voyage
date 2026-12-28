import sys
from PIL import Image
import numpy as np
sys.path.insert(0,'.review/keep')
from diff import diff
S='.review/shots/parked/'
out,n,*rest=sys.argv[1:]
a,b=[Image.open(f'{S}{n}-{k}.png').convert('RGB') for k in('24','28')]
if rest: x,y=map(int,rest[0].split(','))
else: _,_,_,x,y,_=diff(f'{S}{n}-24.png',f'{S}{n}-28.png')
w,h=240,160; x0=min(max(0,x+8-w//2),1280-w); y0=min(max(0,y+8-h//2),720-h)
im=Image.new('RGB',(w*4+8,h*4*1))
box=(x0,y0,x0+w,y0+h)
im=Image.new('RGB',(w*6+6,h*3))
for i,p in enumerate((a,b)): im.paste(p.crop(box).resize((w*3,h*3),Image.LANCZOS),(i*(w*3+6),0))
im.save(out)
