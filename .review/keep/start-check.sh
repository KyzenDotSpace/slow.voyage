rm -rf /home/user/slow.voyage/.review/check
setsid nohup bash /home/user/keep/artifacts-all.sh 3 60 > /tmp/claude-0/all.log 2>&1 &
