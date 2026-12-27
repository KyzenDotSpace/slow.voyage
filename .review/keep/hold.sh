walk() { echo $1; for c in $(ps -o pid= --ppid $1); do walk $c; done; }
for p in $(walk $2); do kill -$1 $p 2>/dev/null; done
