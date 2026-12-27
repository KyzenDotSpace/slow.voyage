cd "$1/base" || exit 1
keep=$1/keep; out=$1/out; mkdir -p $out
for name in ${2:-base one two three four}; do
  git checkout -qf origin/land/29-lean-glow; git clean -fdq src
  case $name in base) ;; one) git apply $keep/upto1.patch;; two) git apply $keep/upto2.patch;; three) git apply $keep/upto3.patch;; four) git apply $keep/upto4.patch;; esac || exit 1
  rm -rf dist; VITE_EXPOSE_VOYAGE=yes timeout 900 bun run build > $out/$name.log 2>&1 || { echo "$name failed"; tail -20 $out/$name.log; continue; }
  rm -rf $out/$name; cp -r dist/client $out/$name; echo "$name built"
done
