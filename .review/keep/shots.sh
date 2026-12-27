b=$1; out=$2; shift 2
rm -rf $out; mkdir -p $out; cd $b
n=0; for list in "$@"; do n=$((n+1)); timeout 1500 bun ../keep/stills.ts $out $list > $out/log-$n 2>&1 & done; wait; touch $out/done
