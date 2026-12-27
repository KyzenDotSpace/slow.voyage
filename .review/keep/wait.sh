for i in $(seq 51); do kill -0 $1 2>/dev/null || { echo ended; exit; }; sleep 10; done; echo still running
