cd /home/user/slow.voyage
while ps -eo args | grep -q "[k]eep/before.sh"; do sleep 5; done
timeout 1500 bun scripts/frame-cpu.ts --root=.review/roots/before,.review/roots/after --landscape=forest,desert,jungle --camera=chase --daylight=day --seconds=20 --rounds=4 --out=.review/frame-cpu/ab.json > .review/ab.log 2>&1
