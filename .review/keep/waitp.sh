for i in $(seq 1 52); do ps -eo args | grep -q "$1" || break; sleep 10; done; date
