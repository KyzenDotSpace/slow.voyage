cd /home/user/slow.voyage
while ps -eo args | grep -q "[k]eep/final.sh $1"; do sleep 5; done
bash .review/keep/before.sh $1
