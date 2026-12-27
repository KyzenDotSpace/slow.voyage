import sys,re
p=sys.argv[1]; mode=sys.argv[2]; sep=sys.argv[3].encode().decode('unicode_escape') if len(sys.argv)>3 else ''
t=open(p).read()
def f(m):
    a,b=m.group(1),m.group(2)
    return {'ours':a,'theirs':b,'both':a+sep+b}[mode]
t=re.sub(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',f,t,flags=re.S)
open(p,'w').write(t)
