ps aux | grep -E "keep/hold.ts|chrom" | grep -v grep | awk '{print $2}' | xargs -r kill -9
