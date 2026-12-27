walk() { for c in $(ps -o pid= --ppid $1); do walk $c; done; echo $1; }
for r in "$@"; do for p in $(walk $r); do kill -9 $p 2>/dev/null; done; done
