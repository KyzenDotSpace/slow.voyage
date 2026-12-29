#!/bin/bash
cd "$(dirname "$0")" || exit 1
[ $# = 2 ] || { echo "usage: ./trace.sh <part> <start>, for example ./trace.sh mouths_after_forest 443"; exit 1; }
rm -rf work/trace
OUT_DIR=$PWD/work/trace TRACE=$2 exec bash part.sh "$1"
