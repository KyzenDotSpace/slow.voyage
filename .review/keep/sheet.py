import sys,glob,os
from PIL import Image,ImageChops,ImageDraw
out=sys.argv[1]; os.makedirs(out,exist_ok=True)
for b in sorted(glob.glob('.review/shots/*/*-before.png')):
    a=b.replace('-before','-after')
    if not os.path.exists(a): continue
    B,A=Image.open(b).convert('RGB'),Image.open(a).convert('RGB')
    d=ImageChops.difference(A,B); px=list(d.convert('L').getdata()); n=len(px)
    print(b.split('/',2)[2],'mean diff %.3f of 255, over 8: %.2f %%, max %d'%(sum(px)/n,100*sum(p>8 for p in px)/n,max(px)))
    w,h=B.size; s=Image.new('RGB',(w*2+12,h+34),'#16181c'); s.paste(B,(0,34)); s.paste(A,(w+12,34))
    t=ImageDraw.Draw(s); season=b.split('/')[2]; name=os.path.basename(b)[:-11].replace('-chase','').replace('-',', ')
    t.text((10,8),f'{name}, {season}: before',fill='white',font_size=16); t.text((w+22,8),'after',fill='white',font_size=16)
    s.save(f"{out}/{season}-{os.path.basename(b)[:-11]}.jpg",quality=88)
    d.point(lambda v:min(255,v*6)).save(f"{out}/diff-{season}-{os.path.basename(b)[:-11]}.png")
