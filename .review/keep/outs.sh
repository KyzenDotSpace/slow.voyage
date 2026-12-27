O=/home/user/join/.review/out
cd /home/user/start
for p in $O/*.patch; do
  n=$(basename $p .patch); git checkout -q -f 90fd584; git clean -fdq src scripts; git apply --index $p || { echo "$n DOES NOT APPLY"; continue; }
  echo "== $n"; bash /home/user/join/.review/keep/verify.sh
  VITE_EXPOSE_VOYAGE=yes timeout 200 bun run build > /tmp/b.log 2>&1; timeout 150 bun /home/user/join/.review/keep/cars.ts /tmp/x forest rain 2>&1 | tail -1 | cut -c1-230
done
git checkout -q -f 90fd584; git clean -fdq src scripts; echo ALLDONE
