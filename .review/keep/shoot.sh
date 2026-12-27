cd /home/user/slow.voyage; P=/tmp/claude-0/s/576191503381/scratchpad; rm -f $P/shots.log
B=/home/user/base/dist/client; N=.review/keep-s3
{
echo "$N .review/b --landscape=jungle --want=far,mid,near,close --frames=2400"
echo "$B .review/a --landscape=jungle --want=far,mid,near,close --frames=2400"
echo "$N .review/b --landscape=forest --want=far,mid,near,close --frames=2400"
echo "$B .review/a --landscape=forest --want=far,mid,near,close --frames=2400"
echo "$N .review/b --landscape=forest --daylight=night --weather=rain --want=close,near,far --slam --frames=2400"
echo "$N .review/b --landscape=jungle --daylight=night --want=close,near,mid --slam --frames=2400"
for r in "$B .review/a" "$N .review/b"; do echo "$r --landscape=alpine --weather=snow --want=near,mid,far --slam --frames=1800"; echo "$r --landscape=highlands --want=close,near,mid --frames=1800"; done
echo ".review/keep-b3 .review/old/c --landscape=jungle --want=far --frames=2400"
} | xargs -P4 -L1 bash -c 'timeout 540 bun .review/keep/shots.ts --root=$0 --out=$1 "${@:2}" >> /tmp/claude-0/s/576191503381/scratchpad/shots.log 2>&1'
echo done >> $P/shots.log
