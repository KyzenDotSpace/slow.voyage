p=$1; shift
timeout 100 bun .review/keep/ask.ts $p pixels '{}' > .review/dump/r0-$p.txt
for a in "$@"; do timeout 100 bun .review/keep/ask.ts $p pixels "{\"ranks\":$a}" > .review/dump/r1-$p.txt
python3 - "$p" "$a" <<'P'
import sys,re
def load(f):
    d={}
    for l in open(f):
        m=re.match(r'(\S+ .*?): ([\d.]+)% (\d+) draws',l)
        if m: k=re.sub(r'^[\d.]+ (mesh|sections-ground)',r'G \1',m[1]) if re.match(r'^(8|7|1\d\.?\d*|9\.?\d*) (mesh |sections-ground)',m[1]+' ') and not re.match(r'^1[56] ',m[1]) else m[1]; d[k]=d.get(k,0)+float(m[2])
    return d
p,a=sys.argv[1:]; x=load(f'.review/dump/r0-{p}.txt'); y=load(f'.review/dump/r1-{p}.txt')
print(p,a,' '.join(f'{k.strip()} {y.get(k,0)-x.get(k,0):+.2f};' for k in sorted(set(x)|set(y)) if abs(y.get(k,0)-x.get(k,0))>.04))
P
done
