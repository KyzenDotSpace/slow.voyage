#!/usr/bin/env bash
kit=$(cd "$(dirname "$0")" && pwd)
side=$1
shift
GAME=${WORK:-$kit/work}/$side bun "$kit/scripts/trace.ts" "$@"
