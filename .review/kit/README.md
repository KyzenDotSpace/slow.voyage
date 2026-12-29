# Thin walls

This kit tests one repair: a tipped car must not be pushed up through a thin wall.
Until now a corner that got behind a thin wall was pushed straight up to the top of the wall. A bus flew 233 m high.

It compares these versions of the game:

- `main`: the live version.
- `banks`: the live version plus the repair for steep banks. This is the base of the wall repair.
- `walls`: `banks` plus the wall repair.
- `tunnel`: the coming version with closed tunnel mouths, without the wall repair.
- `tunnel-walls`: the same with the wall repair.
- `old`: the live version from before the last release. It is only used to check the machine.

The wall repair does two things. A tipped car on its wheels is lifted straight up by the true depth of its wheel. A corner inside the ground is pushed out through the surface it came in by, if that way is shorter.

## What is counted

- **Walls and faces**, 2,592 starts on `main` and `walls`: six vehicles are thrown against an endless face and against a wall 8 m high, with slopes of 2, 6 and 20. Free energy is what a car has more than at its start, given as metres of height.
- **All starts**, 3,528 on `main`, `banks` and `walls`: 7 lands, 2 seeds, 7 vehicles, 36 places each. Every car starts beside the road, drives for 12 seconds and rolls out. A car that tips over is watched for 20 more seconds. If it is not at rest by then, it is followed until 120 seconds after the tip.
- **Gentle slope of 0.3**, 864 starts on `main` and `walls`, for information.
- **Driving feel**, three scripts on `main`, `banks` and `walls`.
- **Tests** for rollover, suspension and the pilot on `walls`.
- **Tunnel mouths** in the canyon, seeds 99 and 1, on `tunnel` and `tunnel-walls`, for information. Up to four mouths per seed, three vehicles.

Every step is 1/120 of a second, the same as in the game.
A hop is counted when a car is more than 0.3 m above the ground, later than 3 seconds after it tipped over.

## Commands, in this order

You need Linux or macOS with bash, git, python3 and bun 1.4.2.

1. `bash setup.sh` makes the six versions in `work/`.
2. `bash check-known.sh` runs a small part that was counted before. It takes about half a minute.
3. `bash run.sh` runs everything. It uses all cores. Use `JOBS=4 bash run.sh` for four at once.
4. `bash judge.sh` prints the figures and the verdict.

You can stop and start `run.sh` at any time. Parts that are done are skipped.
On four cores the whole count takes roughly 30 to 40 minutes.

## The known part

`check-known.sh` ends with AGREES or DIFFERS.
The same starts must tip over, and the counts must be the same.
Tiny differences in the last digits are fine. Report them.
A car that tumbles can end up in another place after a tiny difference, so look at the counts first.
If the result is DIFFERS, report it with the full output and do not trust the verdict yet.

Never compare numbers from this machine with numbers from another one. All versions always run here.

## The rules

1. No wall or face start gets more than 0.3 m of free energy. Each one that remains needs an explanation.
2. No car rolls on forever, at the wall or in the lands. It must be calm within 120 seconds.
3. In the lands `walls` is not worse than `main` in any figure: at rest or on wheels, hops, starts with a hop, highest hop, starts over 3 m, greatest height, cars in the air.
4. Cars that never tip over drive exactly the same on `walls` and `banks`, to the last digit.
5. The driving feel is exactly the same on `main`, `banks` and `walls`.
6. The tests pass. A failed test shows up as a missing part.

The verdict is PASS only if all rules hold. The gentle slope and the tunnel mouths do not decide, but report their figures.

## What to do on FAIL

1. Report the full output of `judge.sh`. It lists every single start that is worse.
2. Trace the worst starts in the lands on all three versions, for example `bash trace.sh walls canyon 1 bus 9 5 10 0.25`. The last three numbers are: from second, to second, every how many seconds. A step that gains more than 0.3 m of energy is always printed.
3. For a wall start or a tunnel mouth, take its numbers from the list and follow it step by step in the same way. The start is built in `scripts/walls.ts` or `scripts/mouths.ts`.
4. Say for each start whether the place explains it, such as a fall from an edge, or whether the ground gave the car energy for free.
5. Propose a repair of the cause. Do not cap heights or speeds, and do not change the rules or the starts.
