#!/usr/bin/env bash
kit=$(cd "$(dirname "$0")" && pwd)
python3 "$kit/scripts/judge.py" "${RESULTS:-$kit/results}"
