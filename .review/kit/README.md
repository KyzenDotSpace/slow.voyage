# Tyre tracks and dust

## What the step does

Beside the road the tyres now leave earth tracks on bare ground: canyon, desert, old forest, wet earth and snow. Until now there were none further than 0.8 m beside the road in the canyon and the forest. Dust behind the car rolls, hangs in the air, settles again and throws small stones. Two lines in the picture code make sure that mist against the open sky no longer covers the dust.

`tyre-tracks.patch` is the whole finished step with its repairs, 10 files. It fits on commit 9fa662d9.

## What is already checked

- The patch goes onto a clean copy of 9fa662d9, and all 10 files are then exactly the intended ones.
- None of the 92 files that decide how the car drives and what is solid is changed. `untouched.py` shows it again.
- Types, lint and the closest tests (63) passed, on an older version of the game.
- Pictures of tracks in canyon, desert, forest and snow by day were looked at and accepted, on an older version of the game. In the forest the tracks are only visible in the light, in the shade hardly at all.

## What was open when the kit was packed

`report/REPORT.md` on the branch says what became of each point.

1. The whole test set was never run with this step.
2. Processor time per frame was never measured.
3. Flicker was never checked in motion.
4. A long drive was never checked for memory.
5. Dust was not compared in all lands, times of day and weathers. Rain, night, fog and dawn are new here.
6. Low and ultra were never looked at.
7. The far end of a track. There is room for 2,400 pieces, about 144 m for four wheels. Above 12 m/s the oldest pieces are used again before they start to fade, so the track may end with a hard edge far behind the car. The code for that is old, but it can now be seen in more lands.
8. Time on the graphics card. It is measured elsewhere, not here.

## Commands, in this order

You need Linux with bash, git, bun and python3. Run them from this folder, only one at a time. Start the long ones in the background with a log and look at the log in short calls.

```
mkdir -p out
bash setup.sh > out/setup.log 2>&1
bash tests.sh > out/tests.log 2>&1
bun cost.ts > out/cost.log 2>&1
bun long.ts canyon 6 > out/long-canyon.log 2>&1
bun long.ts forest 6 > out/long-forest.log 2>&1
bun long.ts jungle 3 > out/long-jungle.log 2>&1
bun pictures.ts > out/pictures.log 2>&1
bun compare.ts > out/compare.log 2>&1
bun flicker.ts > out/flicker.log 2>&1
bun pictures.ts canyon-day,desert-day,forest-day,jungle-day ultra > out/pictures-ultra.log 2>&1
bun compare.ts ultra >> out/compare.log 2>&1
bun pictures.ts canyon-day,desert-day,forest-day,jungle-day low > out/pictures-low.log 2>&1
bun compare.ts low >> out/compare.log 2>&1
```

The scripts that open the game are new and had not driven once when this kit was packed. So make a short trial after `setup.sh`, and repair the script if it stops or if a picture shows the wrong place:

```
bun cost.ts canyon high 1
bun pictures.ts canyon-day
bun compare.ts
```

In the trial `before` must lay no earth tracks at 9 m beside the road in the canyon, and `after` must lay more than 2,000 per drive. If both show the same, the script measures nothing.

Added while the step was finished:

```
bash sync.sh > out/sync.log 2>&1
bun ends.ts canyon-day > out/ends.log 2>&1
bun matrix.ts canyon,desert,forest,jungle,highlands > out/matrix.log 2>&1
bash pair.sh canyon-day-clear-fast-side
bun long.ts canyon 18 before > out/long-before.log 2>&1
bun long.ts canyon 18 after > out/long-after.log 2>&1
bun long.ts canyon 18
```

- `sync.sh` copies the working tree into `work/after` and builds it, or into another copy that is named. Do not run it while a drive of that copy is going on.
- `ends.ts` drives at 20 and 40 m/s, stops and looks at the far end of the track, at its middle and back from the car.
- `matrix.ts` takes the picture from the chase camera, from beside the car and back along the track, at 8 and at 30 m/s, for each land by day and at dusk, dry and in rain. It writes the counts beside the pictures.
- `pair.sh` puts one picture before and after side by side.
- `long.ts` takes one side as its third word, so both sides can run at the same time. 18 km are ten minutes of game time.
- A car that gets stuck on a stone or in a hollow is moved on along the way and counted as `nudged`. The number is the same kind of help on both sides.

Every script can be started again after a stop. Finished parts are kept in `out/` and not repeated. To repeat a part, delete its file first.

- `setup.sh` makes `work/before` and `work/after`, installs the packages once, links them, finds or installs a browser and builds both. If the patch did not go in, remove that copy with `git worktree remove --force work/after` and start again.
- `tests.sh` checks the untouched files, types, lint, the closest tests and the whole test set in `work/after`. If a test of the whole set fails, run `bash tests.sh before` too: a test that also fails there does not come from this step.
- `cost.ts` drives the same 175 m with both versions on this machine, in turns: before, after, after, before, and the other way round in the next round. Nothing is painted. It gives the time for tyres and dust and for the whole frame without painting.
- `long.ts` drives in waves from one side of the road to the other. It counts tracks on the road, measures the distance of every track piece to the ground and the memory every 500 m.
- `pictures.ts` first looks for a free way beside the road and keeps it in `out/routes.json`. Then both versions drive there in fixed steps of 16 ms, so a slow machine gives the same drive. Only the pictures that are kept are painted.
- `compare.ts` puts the pictures side by side in `out/pictures-high/sheet-*.jpg`, before on the left and after on the right.
- `flicker.ts` takes 24 pictures in a row of the tracks behind the car, once from a camera that stands still and once from one that moves back 6 cm per picture. It counts the pixels that jump back and forth.

The browser paints in software. `browser.ts` hides that from the game, otherwise it would leave out most effects.

## The rules

1. Earth tracks lie only on bare ground, never on the road. In jungle, highlands, alpine and fjord there are none on grass. Close to the road, up to 0.8 m, they were there before and stay.
2. No flicker, not when standing and not when moving.
3. No floating pieces: no track in the air, none across a ditch, none through a stone.
4. Memory stays bounded on a long drive: at most 2,400 track pieces, the same room for dust, at most 5 MB more heap than before.
5. The picture in the jungle and the old forest keeps its character. `road` and `road-moving` must look the same as before. Dust there must not turn into a cloud that hides the wood.
6. Driving and solids are unchanged.
7. Processor: tyres and dust take at most 0.1 ms more per frame on every way.
8. All tests, types and lint pass.

The numbers only show where to look. LOOK and LOOK CLOSELY are not a FAIL, and NOT MORE is not a PASS. Look at all sheets, at the dust pictures in full size, and at the flicker pictures one after the other. The verdict for rules 1, 2, 3 and 5 comes from your eyes together with the numbers.

Known and not from this step: a dark band beside one track in the desert is there on both sides. The camera view from above may show a pole or a bush in front of the track.

Do not report frame times from a machine without a graphics card.

## What to do on FAIL

First find out whether `work/before` shows the same. If it does, report it as old and go on. If not, repair it in `work/after`, as small as possible, and repeat the checks it touches.

- Tracks on the road or on grass: `trackSurface` in `src/game/tyre-trail.ts` and `bareGround` in `src/game/engine.ts`.
- Flicker or floating pieces: `trace` and the material in `src/game/tyre-trail.ts`. The height comes from the wheel plus 8 mm.
- A hard end of the track: let the oldest pieces fade by their place in the row, not only by their age. Do not make more than 2,400 pieces.
- Too much or too little dust: the values in `effectsLayout` in `src/game/effects.ts`.
- Processor time: record a profile of `cost.ts` on both sides and name the function before you change anything.
- Memory: give the numbers per 500 m on both sides and name what grows.
- A failed test: never change a test to make it pass.

Do not change physics, collision, steering, camera, autodrive or friends. Keep changes in `src/game/engine.ts` small. Write no comments in the code and no long dash anywhere. If a repair would need more than these files, stop and report.

## What to hand back

A short report with PASS or FAIL for each of the eight rules, the printed lines of all scripts, the machine (cores and memory), the sheets with the best and the worst moments, everything that was not checked, and, if something was repaired, a new patch against 9fa662d9 made with `git -C work/after diff --binary 9fa662d9`. When all is done, remove the copies with `git worktree remove --force work/before` and the same for `work/after`.
