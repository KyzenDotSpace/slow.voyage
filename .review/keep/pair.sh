mkdir -p .review/shots; for p in "$@"; do timeout 200 bun .review/keep/ask.ts $p shot "{\"save\":\".review/shots/$p.png\"}" >/dev/null & done; wait
while [ $# -gt 1 ]; do python3 .review/keep/diff.py .review/shots/$1.png .review/shots/$2.png .review/shots/d-$1.png; shift 2; done
