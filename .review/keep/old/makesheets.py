import sys,glob,os
sys.path.insert(0,'.review/keep')
from sheet import sheet,heat
from PIL import Image
S='.review/shots/stills/'
for land in ('forest','jungle','alpine','fjord','others'):
    pats=['highlands','desert','canyon'] if land=='others' else [land]
    for q in ('high','low','ultra'):
        n=[p[:-7] for L in pats for p in sorted(glob.glob(f'{S}{L}-*-{q}-18.png')) if os.path.exists(p[:-6]+'23.png')]
        if n: sheet([[f'{p}-18.png',f'{p}-23.png',heat(f'{p}-18.png',f'{p}-23.png')] for p in n],f'report/stills-{land}-{q}.jpg',0.375,[[os.path.basename(p)+' before','after','difference x6'] for p in n])
