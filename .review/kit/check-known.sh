#!/usr/bin/env bash
kit=$(cd "$(dirname "$0")" && pwd)
export RESULTS=$kit/known/results
bash "$kit/part.sh" starts old alpine 1 bus && bash "$kit/part.sh" starts main alpine 1 bus &&
  bash "$kit/part.sh" walls main 20 wall bus || exit 1
python3 "$kit/scripts/known.py" "$kit/known" "$RESULTS"
