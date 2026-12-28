stills=[l.split() for l in open('.review/stills.txt') if l.strip()]
rows=[]
for s in stills: rows.append((s[0],s[2],s[4],s[6]))
def tab(rows,lands):
    out='| Place | High: mean | High: largest block | Ultra: mean | Ultra: largest block |\n|---|---|---|---|---|\n'
    d={r[0]:r for r in rows}
    for r in rows:
        n=r[0]
        if not n.endswith('-high') or n.split('-')[0] not in lands: continue
        u=d.get(n[:-4]+'ultra')
        out+=f"| {n[:-5].replace('-',', ')} | {r[1]} | {r[2]} at {r[3]} | {u[1]} | {u[2]} at {u[3]} |\n"
    return out
t=open('.review/keep/REPORT.src.md').read()
t=t.replace('@STILLS1@',tab(rows,('forest','jungle')).strip()).replace('@STILLS2@',tab(rows,('alpine','fjord','highlands','canyon','desert')).strip()).replace('@COUNTS@',open('.review/table.md').read().strip())
import json
for k,v in json.load(open('.review/keep/fill.json')).items(): t=t.replace(k,v)
assert '@S' not in t and '@T' not in t and '@P' not in t and '—' not in t and '–' not in t
open('report/REPORT.md','w').write(t)
