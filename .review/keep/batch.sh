A=$1; B=$2; shift 2
i=0
while [ $# -gt 0 ]; do
  set2=""; pairs=""; names=""
  for k in 1 2; do [ $# -gt 0 ] || break; s=$1; shift; IFS=, read name land cam km extra <<< "$s"; p=$((4300+i)); i=$((i+2))
    rm -f /tmp/hold-$p.log /tmp/hold-$((p+1)).log
    set2="$set2 $p:$A:$land:$cam:$km:$extra $((p+1)):$B:$land:$cam:$km:$extra"; pairs="$pairs $name:$p"; done
  bash .review/keep/start.sh $set2 > /dev/null
  for c in $(seq 1 60); do n=0; w=0; for a in $set2; do w=$((w+1)); grep -q ready /tmp/hold-${a%%:*}.log && n=$((n+1)); done; [ $n = $w ] && break; sleep 4; done
  mkdir -p .review/shots
  for q in $pairs; do n=${q%%:*}; p=${q##*:}
    timeout 200 bun .review/keep/ask.ts $p shot "{\"save\":\".review/shots/$n-a.png\"}" >/dev/null & timeout 200 bun .review/keep/ask.ts $((p+1)) shot "{\"save\":\".review/shots/$n-b.png\"}" > /dev/null; wait
    python3 .review/keep/diff.py .review/shots/$n-a.png .review/shots/$n-b.png .review/shots/$n-d.png
    if [ -n "$COUNT" ]; then for o in $p $((p+1)); do timeout 300 bun .review/keep/ask.ts $o count > /tmp/count-$n-$((o-p)).txt; done; echo "$n counts: $(tail -qn1 /tmp/count-$n-0.txt /tmp/count-$n-1.txt | tr '\n' ' ')"; fi
  done
  bash .review/keep/stop.sh
done
echo done
