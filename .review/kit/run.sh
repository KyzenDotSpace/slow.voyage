#!/usr/bin/env bash
kit=$(cd "$(dirname "$0")" && pwd)
results=${RESULTS:-$kit/results}
jobs=${JOBS:-$(getconf _NPROCESSORS_ONLN)}
mkdir -p "$results"
{
  for steep in 2 6 20; do
    for shape in face wall; do
      for vehicle in touring supercar bus pickup roadster hatchback; do
        for side in main walls; do echo "walls $side $steep $shape $vehicle"; done
      done
    done
  done
  for test in rollover suspension pilot; do echo "tests walls $test"; done
  for script in spots more power; do
    for side in main banks walls; do echo "feel $side $script"; done
  done
  for ground in road grass; do
    for vehicle in touring supercar bus pickup roadster hatchback; do
      for side in main walls; do echo "gentle $side $ground $vehicle"; done
    done
  done
  for land in alpine canyon desert fjord forest highlands jungle; do
    for seed in 1 7; do
      for vehicle in touring supercar bus motorcycle pickup roadster hatchback; do
        for side in main banks walls; do echo "starts $side $land $seed $vehicle"; done
      done
    done
  done
  for seed in 99 1; do
    for vehicle in supercar bus pickup; do
      for site in 0 1 2 3; do
        for side in tunnel tunnel-walls; do echo "mouths $side $seed $vehicle $site"; done
      done
    done
  done
} > "$results/parts.txt"
xargs -P "$jobs" -L 1 bash "$kit/part.sh" < "$results/parts.txt"
total=$(wc -l < "$results/parts.txt")
ready=$(find "$results" -maxdepth 1 -name '*.json' | wc -l)
echo "parts done: $((ready)) of $((total))"
[ "$ready" -eq "$total" ]
