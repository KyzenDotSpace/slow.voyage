# Tunnel mouths: count and proof

This kit compares two versions of the game without a browser.

- before: the live version, commit 9fa662d9.
- after: the same commit plus `after.patch`. It closes the hill at tunnel mouths, makes the wall over the opening solid, and makes a car pay for a steep climb with its speed.

Both versions run here, on the same machine. Never compare a number from this machine with a number from another machine for the verdict.

## What is counted

- `mouths`: 1,080 starts per land at the tunnel mouths, from the road, from the hill and from the side.
- `depth`: how deep a car sinks into the ground over a canyon tunnel, three seeds.
- `across`: 2,592 drives over canyon tunnels, with the chase and the cockpit camera.
- `walls` and `walls-bus`: cars that land on the wall over the opening, and whether they can drive away.
- `open-starts` and `same-drives`: open ground in all seven lands, and 21 drives on the road.
- `drops`: vehicles dropped on slopes.
- `same-world`: the ground and every solid at the tunnel mouths, read in nine fresh worlds. They differ in picture quality, direction, reading order, start place and vehicle. All numbers must be exactly equal, because friends in one room each build the world themselves.

The game always computes in steps of 1/120 second. The scripts do the same. Do not change that.

## Commands, in this order

It needs Linux or a similar system with bash, git, bun and python3.

1. `./setup.sh` makes the two versions in `work/` and checks that they are the right ones.
2. `./check-known.sh` runs one small part that was already counted elsewhere, and says how far the numbers differ.
3. `./count.sh` runs all parts. It uses all cores. `JOBS=4 ./count.sh` uses four processes. If memory runs short, use fewer.
4. `./judge.sh` prints every figure and PASS or FAIL for each rule.

There is no time limit. If the count stops, start `./count.sh` again. Finished parts are skipped. To repeat a part, delete `out/<part>.done`.

If the known part does not agree, report the differences before you go on. Tiny differences in the last digits are fine, but report them too. A car that tumbles can end differently on another machine because of such a digit, so say which starts changed.

## Rules

- Mouths: not more cars thrown than before, and none through the wall.
- Depth: not more starts deeper than 0.2 m than before, the deepest not deeper than before, and none deeper than 0.3 m.
- Drives across: at most half as many bad drives, not more cars inside the ground for 10 frames, and at most 3 more drives with the camera in the ground, for each camera.
- Wall tops: no car inside the wall without a way out, and not more cars that cannot move than before. The aim is 0.
- Open starts: stuck, overturned, thrown and deep starts stay within chance.
- Road drives: identical, or first different where a wheel is off the road. Look at each one that differs. It is explained only if the car bottoms out off the road or on a bank.
- Open ground drives: differences are allowed. The height rules count there.
- Heights: not more starts over 3 m above the ground than before, and not more cars still in the air at the end.
- Single starts: no start rises more than 3 m above its own height at the start, or above the edge it falls from, unless the before side does the same at that start. The judge lists each one with its place.
- Same solids: every ground number and every solid number is exactly equal in all nine worlds.

Trees and fences on Low differ from Ultra on the live version too. That has its own repair and does not count here.

## On FAIL

1. Keep `out/` and copy the lines of the judge.
2. Take the worst starts from the list and trace them on both sides, for example `./trace.sh mouths_after_forest 443` and `./trace.sh mouths_before_forest 443`. The trace prints the path and marks each step in which the car gains energy.
3. Find the contact and the step that give the energy.
4. Propose a repair of the cause. No caps on speed or height, no softer rules, no fewer starts.
5. Report the figures, the cause and the proposal. Do not change a rule yourself.
