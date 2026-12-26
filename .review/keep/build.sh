cd $1 && VITE_EXPOSE_VOYAGE=yes timeout 300 nice bun run --bun vite build --minify false > /tmp/claude-0/s/320334227022/scratchpad/build-$(basename $1).log 2>&1; echo "$1 $?"
