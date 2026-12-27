cd $(dirname $0)/../..; mkdir -p .review/$1; VITE_EXPOSE_VOYAGE=yes timeout 300 bun run build > .review/$1.log 2>&1 || tail -5 .review/$1.log; rm -rf .review/$1/dist; cp -r dist .review/$1/
