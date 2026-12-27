cd /home/user/start
bun run check 2>&1 | grep error
bunx biome check src scripts 2>&1 | tail -4
files=$(git diff --name-only 90fd584 -- src scripts | sed -E 's/(\.test)?\.ts$/.test.ts/' | sort -u | while read f; do [ -e $f ] && echo $f; done)
timeout 500 bun test --timeout 60000 $files 2>&1 | grep -E "\(fail\)|pass$|fail$|error:"
