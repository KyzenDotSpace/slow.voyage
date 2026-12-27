run() { timeout 420 bun .review/keep/season.ts $1 $2 $3 $4 $5 $6 > /tmp/se-$6.log 2>&1; echo "exit $?" >> /tmp/se-$6.log; }
lane() { while read a; do run $a; done; }
rm -f /tmp/se-*.log
awk 'NR%2' /tmp/se-list | lane & awk 'NR%2==0' /tmp/se-list | lane & wait; echo done > /tmp/se-done
