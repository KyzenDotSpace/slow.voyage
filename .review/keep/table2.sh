c(){ echo "--- $1 to $2"; bun .review/keep/cmp.ts .review/p$1 .review/p$2 | awk '{printf "%-16s %s %s %s   ", $1,$3,$5,$7; if (NR%3==0) print ""}'; }
for x in "$@"; do c ${x%:*} ${x#*:}; done
