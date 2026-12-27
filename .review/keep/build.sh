#!/bin/bash
# build.sh tree site
cd $1 && VITE_EXPOSE_VOYAGE=yes timeout 280 bun run build >/tmp/claude-0/build-$2.log 2>&1 || tail -5 /tmp/claude-0/build-$2.log
rm -rf /tmp/claude-0/site-$2; cp -r $1/dist/client /tmp/claude-0/site-$2
