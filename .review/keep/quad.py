import sys
from PIL import Image,ImageDraw
F='.review/shots/snow/';names=sys.argv[2:]
o=Image.new('RGB',(1920,540*len(names)))
for i,n in enumerate(names):
    for j,k in enumerate(('m24','m28')):
        o.paste(Image.open(f'{F}{n}-{k}.png').convert('RGB').resize((960,540),Image.LANCZOS),(j*960,i*540))
        ImageDraw.Draw(o).text((j*960+5,i*540+4),f'{n} {k}',fill=(255,0,0))
o.save(sys.argv[1])
