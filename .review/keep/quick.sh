b=$1; shift
cd $(dirname $0)/..; bash keep/build.sh $b; bash keep/shots.sh $PWD/$b $PWD/s-$b "$@"; grep -hv "\[\]$" s-$b/log-* | cut -c1-1500 | head -20
args=""; for f in $(echo "$@" | tr ', ' '  '); do args="$args s0/$f-whole.png s-$b/$f-whole.png"; done
CROP=1 bun keep/sheet.ts s-$b/sheet.jpg 960 1 $args; ls s-$b/*whole* | wc -l
