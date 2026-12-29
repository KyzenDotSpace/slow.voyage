#!/bin/bash
cd "$(dirname "$0")" || exit 1
bash part.sh depth_before_42
exec python3 known.py depth_before_42
