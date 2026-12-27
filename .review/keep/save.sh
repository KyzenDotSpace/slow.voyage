cd /home/user/slow.voyage
export GIT_INDEX_FILE=$(mktemp -u)
cp .git/index $GIT_INDEX_FILE
git add -A src scripts docs
git add -f .review/keep/*.ts .review/keep/*.py .review/keep/*.sh .review/keep/*.patch .review/keep/*.md 2>/dev/null
id=$(git stash create snapshot)
[ -n "$id" ] && timeout 120 git push -q -f origin "$id:refs/heads/work/long-steps-2-save" && echo saved $id
rm -f $GIT_INDEX_FILE
