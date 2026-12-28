import re,json,sys,os
rows={}
for land in('forest','jungle','alpine','fjord'):
  for b in('24','25','26','27','28','fix'):
    p=f'.review/logs/count-{land}-{b}.log'
    if not os.path.exists(p): continue
    key=None
    for l in open(p):
        if l.startswith('passes '):
            j=json.loads(l[7:]);cur={'draws':j['draws'],'tris':j['triangles'],'prog':j['programs'],'passes':len(j['list']),'mb':sum(w*h*by*max(1,1) for w,h,by,sm,d,t in j['list'])/1e6,'sh':0,'rd':0,'shadow':j['shadow']}
        m=re.match(r'== (\w+) (\d+) (\w+)',l)
        if m: key=(land,m[2],m[3],b);rows[key]=cur
        m=re.match(r'  (.{14}) shaded +([\d.]+) .*?\| +([\d.]+) +([\d.]+) +([\d.]+) +([\d.]+)',l)
        if m and key: rows[key]['sh']+=float(m[2]);rows[key]['rd']+=float(m[4])
views=sorted({k[:3] for k in rows},key=lambda k:(('forest','jungle','alpine','fjord').index(k[0]),k[1],k[2]))
print('| Place | Step | Draws | Triangles, millions | Shaded pixels, thousands | Texture reads, thousands | Programs | Passes | Bytes written, MB |\n|---|---|---|---|---|---|---|---|---|')
for v in views:
    for b in('24','25','26','27','28','fix'):
        r=rows.get((*v,b))
        if r: print(f"| {v[0]} {v[1]} m {v[2]} | {b if b!='fix' else '28 repaired'} | {r['draws']} | {r['tris']/1e6:.2f} | {r['sh']:.0f} | {r['rd']:.0f} | {r['prog']} | {r['passes']} | {r['mb']:.1f} |")
