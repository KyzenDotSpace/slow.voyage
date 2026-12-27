for i in $(seq 1 52); do ps -eo args | grep -q "[l]efthook run pre-commit" || break; sleep 10; done
date; cd /home/user/slow.voyage; git log --oneline -2; grep -aE "\(fail\)| pass$| fail$|Ran " .review/commit$1.log
