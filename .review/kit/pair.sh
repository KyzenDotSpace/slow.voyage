#!/bin/bash
cd "$(dirname "$0")/out" || exit 1
mkdir -p look
for name in "$@"; do
  after="matrix/$name-after.png"
  [ -f "$after" ] || after="matrix/$name-trial.png"
  convert \( "matrix/$name-before.png" -resize 960x \) \( "$after" -resize 960x \) +append -quality 90 "look/$name.jpg"
done
