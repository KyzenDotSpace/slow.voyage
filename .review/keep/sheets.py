import sys,os,glob
import numpy as np
from PIL import Image,ImageDraw,ImageFont
S='.review/shots/stills/'
font=ImageFont.load_default(size=15)
os.makedirs('report',exist_ok=True)
def sheet(names,out,folder=S):
    names=[n for n in names if os.path.exists(f'{folder}{n}-24.png') and os.path.exists(f'{folder}{n}-28.png')]
    if not names: return
    w,h=640,360
    im=Image.new('RGB',(w*3,(h+20)*len(names)),(24,24,24));d=ImageDraw.Draw(im)
    for i,n in enumerate(names):
        a,b=[Image.open(f'{folder}{n}-{k}.png').convert('RGB') for k in('24','28')]
        q=np.abs(np.asarray(a,np.int16)-np.asarray(b,np.int16))
        for j,(p,t) in enumerate(((a,f'{n}: land/24'),(b,'land/28'),(Image.fromarray(np.clip(q*6,0,255).astype(np.uint8)),f'difference times 6, mean {q.mean():.3f}'))):
            im.paste(p.resize((w,h),Image.LANCZOS),(j*w,i*(h+20)+20));d.text((j*w+6,i*(h+20)+2),t,fill=(230,230,230),font=font)
    im.save(out,quality=84);print(out,len(names))
for q in('high','ultra'):
    for land in('forest','jungle'):
        sheet([f'{land}-{l}-{c}-{q}' for l in('day','sunset','night','rain') for c in('chase','cockpit')],f'report/stills-{land}-{q}.jpg')
    sheet([f'{land}-day-{c}-{q}' for land in('alpine','fjord','highlands','canyon','desert') for c in('chase','cockpit')],f'report/stills-others-{q}.jpg')
sheet([f'{land}-{l}-{c}-high' for land in('forest','jungle') for l in('day','sunset','rain') for c in('chase','cockpit')],'report/stills-parked.jpg','.review/shots/parked/')
