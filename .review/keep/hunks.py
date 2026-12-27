import sys,re
p=sys.argv[1]; modes=sys.argv[2].split(',')
t=open(p).read(); i=iter(modes)
def f(m):
    a,b=m.group(1),m.group(2); k=next(i)
    return {'o':a,'t':b,'ot':a+b,'x':m.group(0)}[k]
t=re.sub(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',f,t,flags=re.S)
rest=list(i); assert not rest,rest
open(p,'w').write(t)
