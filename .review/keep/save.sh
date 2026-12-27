cd /home/user/slow.voyage
from=$(git rev-parse HEAD)
tmp=$(mktemp -u); GIT_INDEX_FILE=$tmp git read-tree $from
GIT_INDEX_FILE=$tmp git add -A src scripts docs
GIT_INDEX_FILE=$tmp git add -f .review/keep
tree=$(GIT_INDEX_FILE=$tmp git write-tree); rm -f $tmp
id=$(git commit-tree $tree -p $from -m snapshot)
timeout 120 git push -q -f origin "$id:refs/heads/work/join-look-2-save" 2>/dev/null && echo saved $id
