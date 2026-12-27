import re,glob
for f in sorted(glob.glob('/tmp/se-*.log'),key=lambda f:(f.split('-',2)[2],f)):
    t=[l for l in open(f) if 'pid=' not in l]; ex=t[-1].strip()
    if ex!='exit 0': print(f,ex)
    blocks=re.split(r'\n(?=before |three |two )','\n'+''.join(t))
    for b in blocks:
        m=re.match(r'(\w+ \w+ \w+ (?:to|start in) \w+), (\d+) km/h',b.strip())
        if not m: continue
        land=sum(int(n) for k,n in re.findall(r'(corridor|road|marking|open ground|far ground) (\d+) \(',b)); oth=int((re.findall(r'other (\d+)',b) or [0])[0])
        dr=sum(int(n) for k,n in re.findall(r'(corridor|road|marking|open ground|far ground) \d+ \(finished while drawing (\d+)',b)); drm=sum(int(n) for n in re.findall(r'(?:corridor|road|marking|open ground|far ground) \d+ \(finished while drawing \d+, (\d+)',b)); od=(re.findall(r'other \d+ \(finished while drawing (\d+, \d+)',b) or ['0'])[0]
        lf=re.findall(r'longest frame (\d+) ms \(frame \d+, (\d+)',b)[0]; h=re.findall(r'held (\d+)',b)[0]; g=re.findall(r'gap (\d+)',b)[0]; ti=re.findall(r'uncovered (\S+)',b)[0]; bu=re.findall(r'change: (.*?);',b)[0]
        print(f"{m[1]:40} land {land:2} other {oth:3} built {bu:16} drawing {dr} {drm}ms other {od:7} | longest {lf[0]:>5} blocked {lf[1]:>4} held {h:>5} gap {g:>5} tiles {ti}")
