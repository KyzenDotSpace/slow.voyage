# The overgrown hill over a jungle tunnel

## What this is about

The hill over a tunnel in the jungle was bare. The accepted look covers it with shrubs, ferns, grass and green rock. It costs too much drawing time. This kit makes cheaper versions, compares pictures and counts work, up to the point where only the drawing time on a real graphics card is missing.

The base is commit 9fa662d9. The hill needs the closed tunnel mouths, so `patches/closed-mouths.patch` goes on first. Every other patch goes on top of the closed mouths, one at a time. They are not meant to be stacked.

| Side | What it is |
|---|---|
| `mouths` | closed mouths, bare hill, the side to compare with |
| `hill` | the accepted look |
| `no-shadow` | the large shrubs beside the mouth cast no shadow |
| `five-leaves` | the large shrubs beside the mouth have five leaf cards instead of eight, also close by |
| `short-hill` | no hill shrubs more than 40 m from both ends of the tunnel |
| `simple-hill` | the hill shrubs have five leaf cards instead of eight and no stems |
| `all-cheaper` | all four together |

Beside the mouth means up to 30 m before and behind the tunnel and up to 40 m from the road, see `hillLayout.mouth` in `src/game/tunnel-hill.ts`.

## What costs the time, as far as it is known

- The accepted look added about 1.3 ms a frame at the mouth of seed 226 on high, by day.
- A thinner version was measured later: 1.0 to 2.0 ms more by day, 0.7 to 0.9 ms more by night. The single readings scattered by up to 1 ms. It was rejected, because the right bank looked too empty.
- Most of it seems to go into the leaves of shrubs and trees, some perhaps into the grass. Shadows of the large shrubs are a suspect that was never measured alone.
- The colour of the hill, the ferns and the cut walls cost nothing that could be measured.
- No single part has a valid measurement yet, because other programs used the graphics card. So nobody knows which cheaper version saves enough.
- In one trial view of the accepted look, the grass on the left bank and the edges where ground is seen flat had the most layers over each other, more than the shrubs. That was one picture, not a proof.

## Limits

- At most 0.7 ms more than `mouths` at the mouth, by day and by night. The whole frame there must not take longer than on the cheaper of two normal jungle roads. This is measured later on a real graphics card. Do not report frame times from a machine without one.
- Processor time is measured here. There is no fixed limit for it. Report it if a side needs clearly more than `mouths`, or if a cheaper side needs more than `hill`.
- The look: `hill` is accepted by day and at sunset and must stay recognisable. Keep the overgrown cut walls on both sides of the mouth, the line of shrubs along the ridge, and the full right bank. Do not remove shrubs from the right bank.
- Shrubs do not stand on the road, in the arch or on the wall. Normal jungle roads and the forest look as before.
- Everything solid stays the same. No cheaper side may add, move or remove a trunk, a rock, a fence or a bush that slows a car compared with `hill`. The flat 9 m behind the wall stay free, so that a car or a bus can back away. Do not change physics files.

## Commands, in this order

Run them from this folder, only one at a time. Start the long ones in the background with a log and look at the log in short calls.

```
mkdir -p out
bash setup.sh > out/setup.log 2>&1
bun solids.ts > out/solids.log 2>&1
bash tests.sh hill > out/tests-hill.log 2>&1
bash tests.sh all-cheaper > out/tests-all.log 2>&1
bun look.ts hill sunset 20
bash looks.sh > out/looks.log 2>&1
bun processor.ts 6 > out/processor.log 2>&1
```

`setup.sh` makes one copy for each side in `work`, installs the packages once, finds or installs a browser and builds every copy. It can be started again after a stop. `bash setup.sh hill all-cheaper` makes only `mouths` and the sides that are named.

`solids.ts` builds the road around three jungle tunnels for every side and compares everything a car can touch. It prints PASS or FAIL.

`look.ts` is started once alone as a trial. Look at `out/look/sunset-road-hill.jpg`: a tunnel with a green hill, not black, not white, not empty. Then delete `out/look` and go on. Software drawing is slow, so one side and scene can take many minutes.

`looks.sh` makes the pictures of all sides from the same places: three tunnels, the first one by day, at sunset and at night, and three normal jungle roads. It stops the game at the same moment in fixed steps of 16 ms. A finished scene is not repeated. Then `table.ts` prints the counts and writes `out/look/sheet-*.jpg` with all sides next to each other.

- `scene`, `shadow`, `other` and `screen` are the passes of one frame, each with draw calls, triangles and instances. Compare `scene` and `shadow`. `other` holds reflections that take turns from frame to frame, so it differs by chance.
- `drawn` layers are the surfaces that were painted over each other in one pixel. `tried` layers also count the empty parts of leaf cards, which cost time and show nothing. `tried` is the best hint for drawing time that works without a graphics card. The sheets with `tried` in the name show where it is high, from blue to orange.
- `plants` lists instances and triangles by kind of plant.

`processor.ts` measures the processor time of a frame, standing before the mouth and driving through at 100 km/h. Nothing is painted there. All sides take turns, six rounds. A second start goes on where the first one stopped.

## What is open

1. Which cheaper side keeps the look and lowers the `tried` layers and the shadow triangles most. In an earlier trial by day the cheaper versions changed 1.8 to 6.0 percent of the pixels, and two pictures of the same version differed by 3.1 to 5.9 percent. By eye there was no difference. Sunset, night and the other two tunnels were never looked at. The cheaper sides here are new code for the same ideas and were never seen in a picture.
2. If the counts point at the grass or at something else, a further cheaper side is welcome. Make expensive parts cheaper, do not remove them. Write it as a patch on top of `mouths` like the others, add its name in `sides.ts`, `setup.sh` and `looks.sh`, and run all steps for it.
3. The accepted look itself moves solids near a tunnel. In a trial at seed 226, 33 trees went away and 31 stood in new places, all still drawn. The reason: shrubs are now allowed where they were refused before, and that changes the random numbers for the plants after them. The rock of the longer cut walls and the bushes beside the mouth are new on purpose. The moved trees are not. A repair would keep the random numbers of all later plants as they were, in `plantingSteps` in `src/game/roadside-planting.ts`. Decided: the trees stay where `mouths` has them. Make this repair first, put it into every hill side, and say whether the look stays.
4. `scripts/stream-proof.json` must be written again for the jungle when a side is chosen. Check that only the jungle changes.
5. The full test set of the project has not run with the hill on top of the closed mouths. `tests.sh` runs only the nearest tests.
6. The forest hill is not part of this.

## What to do on FAIL

- A patch does not go in: stop and report the file. Do not repair it by hand.
- Solids: name the side, the tunnel and the first solid that differs. That side is out until it is repaired. Do not change the comparison.
- Tests: run the same test in `work/mouths` first. If it fails there too, say so and go on. If not, report it. Never change a test or a time limit to make it pass.
- Look: name the picture and what is missing. A side that loses the ridge line, the cut walls or the full right bank is out, however cheap it is.
- Counts: if no side lowers `tried` or the shadow triangles, say so plainly and use the layer sheets to name the place that costs most.

## What to hand back

A short report with the sheets by day, at sunset and at night, the printed tables, the machine (cores and memory), one recommended side with a second choice, the patch of every new side, and everything that was not checked. When all is done, remove the copies with `git worktree remove --force work/<side>`.
