import sys
from PIL import Image
n,x,y=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]);F='.review/shots/snow/';W,H=200,130
x=min(max(x-W//2,0),1280-W);y=min(max(y-H//2,0),720-H)
o=Image.new('RGB',(1604,520))
for j,k in enumerate(('m24','m28')): o.paste(Image.open(f'{F}{n}-{k}.png').convert('RGB').crop((x,y,x+W,y+H)).resize((800,520),Image.LANCZOS),(j*804,0))
o.save(sys.argv[4])
