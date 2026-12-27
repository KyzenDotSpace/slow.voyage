cd "$1"; rm -f .review/cpu-done; o=.review/out
for l in forest; do
for r in base,four four,base two,base base,two four,base base,four; do
timeout 900 bun scripts/frame-cpu.ts --root=$(echo $r | sed "s#\([a-z]*\),\([a-z]*\)#$o/\1,$o/\2#") --landscape=$l --camera=chase --daylight=day --rounds=1 --seconds=20 --warm=10 --out=.review/cpu.json
done; done > .review/cpu.txt 2>&1
echo done > .review/cpu-done
