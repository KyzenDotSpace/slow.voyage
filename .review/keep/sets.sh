cd "$(dirname "$0")/.."
for n in "$@"; do rm -rf p$n; bash keep/set.sh "$PWD/b$n" "$PWD/p$n"; done
