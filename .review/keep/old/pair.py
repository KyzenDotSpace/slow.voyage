import sys,os
from PIL import Image
out,folder=sys.argv[1:3]; names=sys.argv[3:]
im=None
for i,n in enumerate(names):
    a,b=[Image.open(f'.review/shots/{folder}/{n}-{k}.png').convert('RGB') for k in('18','23')]
    w,h=a.size
    if im is None: im=Image.new('RGB',(w*2+4,(h+4)*len(names)))
    im.paste(a,(0,i*(h+4)));im.paste(b,(w+4,i*(h+4)))
im.save(out)
