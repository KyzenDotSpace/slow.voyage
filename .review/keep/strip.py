import sys
from PIL import Image,ImageDraw
name,x,y,w,h=sys.argv[1],*map(int,sys.argv[2:6]); fs=list(map(int,sys.argv[6].split(','))); z=1800//(w*len(fs))
o=Image.new('RGB',(len(fs)*(w*z+2),2*(h*z+2)))
for r,k in enumerate(('m24','m28')):
    for c,f in enumerate(fs):
        o.paste(Image.open(f'.review/shots/rows/{name}-{k}/{f:02d}.png').convert('RGB').crop((x,y,x+w,y+h)).resize((w*z,h*z),Image.NEAREST),(c*(w*z+2),r*(h*z+2)))
        ImageDraw.Draw(o).text((c*(w*z+2)+3,r*(h*z+2)+3),f'{k} {f}',fill=(255,255,0))
o.save('.review/z.png'); print(o.size)
