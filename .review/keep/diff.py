import sys; from PIL import Image, ImageChops, ImageStat
a,b=[Image.open(x).convert('RGB') for x in sys.argv[1:3]]
d=ImageChops.difference(a,b); m=ImageStat.Stat(d).mean; h=d.convert('L').histogram(); n=sum(h)
print(sys.argv[1],sys.argv[2],a.size,'mean %.4f'%(sum(m)/3),'max',max(x[1] for x in d.getextrema()),'over8 %.4f%%'%(100*sum(h[9:])/n))
if len(sys.argv)>3: d.point(lambda v:min(255,v*16)).save(sys.argv[3])
