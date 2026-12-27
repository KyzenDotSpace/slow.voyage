for i in $(seq 1 52); do ps -eo args | grep -q "[t]imeout 14000 bun scripts/long-steps" || break; sleep 10; done
date; for b in base survey-after; do grep -c "kinds of step" /home/user/slow.voyage/.review/full-$b.log; done
