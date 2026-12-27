dir=$1; out=$2; looks=${3:-day,rain,night}
here=$(cd "$(dirname "$0")" && pwd)
cd "$dir"
mkdir -p "$out"
for part in alpine,jungle forest,canyon highlands,fjord,desert; do
  timeout 1500 bun "$here/stills.ts" "$out" $part $looks > "$out/log-$part" 2>&1 &
done
wait
echo done > "$out/done"
