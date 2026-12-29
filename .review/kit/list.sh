#!/bin/bash
for land in alpine canyon fjord jungle forest; do
  echo "mouths_before_$land"
  echo "mouths_after_$land"
  echo "same-world_after_${land}_3"
  echo "same-world_before_${land}_1"
done
for place in canyon_42 canyon_7 canyon_99 jungle_42 alpine_42; do
  for side in before after; do
    echo "walls_${side}_$place"
    echo "walls-bus_${side}_$place"
  done
done
for shift in 0 0.1 -0.2 0.3; do
  echo "across_before_$shift"
  echo "across_after_$shift"
done
for seed in 7 42 99; do
  echo "depth_before_$seed"
  echo "depth_after_$seed"
done
for land in alpine canyon desert fjord forest highlands jungle; do
  for side in before after; do
    echo "open-starts_${side}_$land"
    echo "same-drives_${side}_$land"
  done
done
echo drops_before_all
echo drops_after_all
