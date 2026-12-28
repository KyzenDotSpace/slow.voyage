from PIL import Image,ImageDraw,ImageFont
F='.review/shots/rows/'; font=ImageFont.load_default(size=15); O='.review/hold/report/'
N=['alpine-day','fjord-day','highlands-day','canyon-day','desert-day','forest-night','forest-rain','jungle-night','jungle-rain']
w,h=640,360
o=Image.new('RGB',(w*3,(h+20)*9),(24,24,24));d=ImageDraw.Draw(o)
import numpy as np
for i,n in enumerate(N):
    a,b=[Image.open(f'{F}{n}-2032-{k}/30.png').convert('RGB') for k in('m24','m28')]
    q=np.abs(np.asarray(a,np.int16)-np.asarray(b,np.int16))
    for j,(p,t) in enumerate(((a,n+', frame 30: before the steps, 90d97a91'),(b,'after the steps, 3504d2b2'),(Image.fromarray(np.clip(q*4,0,255).astype(np.uint8)),'difference times 4'))):
        o.paste(p.resize((w,h),Image.LANCZOS),(j*w,i*(h+20)+20));d.text((j*w+6,i*(h+20)+2),t,fill=(230,230,230),font=font)
o.save(O+'moving-rows.jpg',quality=80)
c=[(n,Image.open(f'{F}crawl-{n}-2032.png').convert('RGB')) for n in N[:5]]
o=Image.new('RGB',(1810,sum(p.height+22 for _,p in c)),(24,24,24));d=ImageDraw.Draw(o);y=0
for n,p in c:
    d.text((6,y+2),f'{n}: far rock over the row. m24 is before the steps, m28 after',fill=(230,230,230),font=font);o.paste(p,(0,y+22));y+=p.height+22
o.save(O+'moving-far-rock.jpg',quality=80);print(o.size)
