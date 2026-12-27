for a in "$@"; do IFS=: read port root land cam km extra <<< "$a"; nohup bun .review/keep/hold.ts $port $root $land $cam $km "$extra" > /tmp/hold-$port.log 2>&1 & done
for i in $(seq 1 26); do n=0; for a in "$@"; do grep -q "ready\|rror" /tmp/hold-${a%%:*}.log && n=$((n+1)); done; [ $n = $# ] && break; sleep 4; done
for a in "$@"; do echo "${a%%:*} $(tail -c 200 /tmp/hold-${a%%:*}.log)"; done
