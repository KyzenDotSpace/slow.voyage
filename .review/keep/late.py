import json,re
from collections import Counter
for line in open('.review/logs/programs.log'):
    m=re.match(r'(\w+) (\d+) (.+?) built (\d+) live (\d+) twice (\[.*?\]) ?(\[.*)?$',line.strip())
    if not m: continue
    land,b,stage,built,live,tw,ls=m.groups()
    ls=ls.split('] [')[0] if ls else '[]'
    ls=ls if ls.endswith(']') else ls+']'
    try: ls=json.loads(ls)
    except Exception: ls=[]
    late=[x for x in ls if int(x.split('@')[1])>30]
    print(land,b,stage,'built',built,'live',live,'twice',tw,'late',dict(Counter(late)))
