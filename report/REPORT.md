# Long single steps on the processor

Branch `work/long-steps`, started from `origin/land/23-corner`. Three code commits and this report.
Three patch files lie beside this report. They touch `engine.ts`, `tree-pool.ts` and `terrain.ts` and are not part of the code commits.

## Result in short

- No drawn frame number here is from a graphics card. The goal of 0 frames over 50 ms and a 99th percentile of 20 ms is **not proven**. It needs the drives on the reference Mac.
- The first drawn frame does far less: 2 to 4 first draws in place of 9 to 12, and 0.6 to 4.5 MB sent in place of 17 to 19 MB. This needs `engine.patch`.
- The one step that was long in every drive, `readyPrograms` with 57 to 60 ms, is gone. This needs `engine.patch`.
- The fjord sends at most 0.74 MB in a frame. Before it was 1.14 MB.
- The 79 ms step and the 60 to 80 ms frames in the jungle did not appear on this machine. What I found about them is below.
- Not every step is below 1.5 ms. The list says which are left and why.

## What was wrong

1. The first drawn frame made textures, buffers and card pipelines that the load could have made.
2. After the start, `readyPrograms` asked every shader program for its uniforms in one go.
3. The mirror drew the whole scene in its first turn. That was up to 30 to 36 first draws in one frame.
4. The shore map read all heights of a new line in the frame in which it moved.
5. After an origin step the particles and tyre marks were sent whole, together with the shore map and the water film.
6. Garages, tunnel portals and far houses had long parts without a pause.
7. The first look at a whole grove for shadows ran inside a visible frame.
8. At an origin step all tree places were written anew, 16 numbers for each tree, though only 3 change.

## What changed

Commit 1, "Long single steps on the processor become short ones":

- The shore map reads two lines ahead, 128 heights a frame.
- Garages, tunnel portals, garage rigs and far houses pause more often. Merging pauses more often.
- The minimap picture is shown one frame after its last row is painted.
- Particles and tyre marks send only what lives.
- Far shadow casters go straight into an array of known size.
- New scripts `long-steps.ts` and `first-draws.ts`.

Commit 2, "First draws and uploads are spread over more frames":

- The mirror takes on two new kinds of drawing a frame before its first turn.
- Models of people, animals and cars are taken apart in slices.
- The shore map waits one frame when the origin steps. The water film sends two numbers for each corner in place of three.

Commit 3, "The step to a new origin costs less":

- Buffers that move as a whole are compared as whole words. 30,000 rows take 0.67 ms in place of 1.15 ms.
- The survey counts every turn of the mirror.

Patches, each can be dropped alone:

| patch | what it does | effect |
| --- | --- | --- |
| `engine.patch` | One step of the game runs before the load compiles. Hidden car parts, bikes, cabins, people and traffic are drawn once behind the start screen or two a frame after it. `readyPrograms` runs in slices. | First frame, see below. The 60 ms step is gone. |
| `tree-cells.patch` | The cells of a grove are read while its tile is built, with pauses. | The first survey is no longer in a visible frame. |
| `tree-slide.patch` | At an origin step only the three numbers that change are written. | Jungle: `foresee` 6 steps of 5.4 ms become 2 of 2.4 ms. `rebase` 2.2 ms becomes 0.4 ms at most. |

They apply together with `git apply report/engine.patch report/tree-cells.patch report/tree-slide.patch`., and each applies alone.

## The first drawn frame

Measured with the real clock and all frames counted. "Before" is the start branch.

| | first draws | sent | script |
| --- | --- | --- | --- |
| jungle before | 9 | 19.0 MB | 163 ms, machine busy |
| jungle after | 2 to 4 | 4.5 MB | 80 ms, same load |
| forest before | 12 | 17.0 MB | 160 ms |
| forest after | 2 to 4 | 2.9 MB | not compared alone |

After, sent in the other landscapes: alpine 1.0, canyon 0.6, desert 0.7, fjord 1.6, highlands 1.0 MB.

The work did not vanish. The load now draws 128 kinds in place of 116 and makes 119 MB in place of 103 MB in the jungle, so it takes a little longer.
Later first draws: before up to 30 to 36 in one frame, some as late as 3,772 m. Now at most 2 new kinds in a frame of the drive, the last between 427 m and 1,037 m.

## The jungle at 200 km/h

I counted what each frame sends, makes and draws for the first time. Near 345 m, 2,600 to 2,760 m and 3,040 to 3,150 m, neither build draws anything for the first time, makes a program or makes a texture.
The longest script frames there were 34.8, 28.3 and 30.5 ms before and 20.5, 23.0 and 17.8 ms after, with three processes at once.
The most sent in one of these frames was 0.76 MB before and 0.66 MB after.
So the 60 to 80 ms frames are not caused by first draws or by uploads in these places. I could not reproduce them without a card and do not know their cause.
A likely part is the mirror. It refreshes its smaller pictures there, but it does so everywhere else too.

## The fjord

115 s at 200 km/h, without the first 5 s.

| | largest frame | frames over 1 MB | frames over 0.9 MB |
| --- | --- | --- | --- |
| before | 1.14 MB | 2 | 6 |
| after | 0.74 MB | 0 | 0 |

## The thirty longest repeat offenders

Seven landscapes, summer and winter, 180 s at 130 and at 250 km/h, three rounds: 28 drives for each build.
A step counts with the median of the same step in three rounds. "ms" is the mean of the long ones, each drive counting with its own median. "Over" is how many of all runs were over 1.5 ms.
The list has first the 18 steps that were over the limit in at least 1 % of their runs, then the 12 longest below that share.
"After" is commits 1 and 2 with `engine.patch` and `tree-cells.patch`. Commit 3 and `tree-slide.patch` came later and are in the last column where they matter.

| | step | file and line, start branch | before: ms, over | after: ms, over | verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | `voyage.readyPrograms` | `engine.ts:1118` | 58.3, 28/28 | gone | repaired, `engine.patch` |
| 2 | `meadow.ahead.swap` | `buffer-swap.ts:48` | 3.4, 26/252 | 3.6, 25/252 | only the first call of a drive. Commit 3: 1.2 at most in one drive |
| 3 | draw of the main picture | renderer | 3.4, all | 3.5, all | a whole picture, not a step |
| 4 | end of a list in `mergeSteps` | `steps.ts:131` | 3.1, 88/340 | 2.8, 88/4260 | once for each garage, see below |
| 5 | `settledSteps` to `placeSteps` | `landmarks.ts:379` | 2.9, 20/168 | 2.8, 18/168 | see below |
| 6 | `apronSteps` to `normalSteps` | `garage-building.ts:97` | 2.8, 10/88 | gone | repaired |
| 7 | search for a crossing | `terrain.ts:842` | 2.7, 15/64 | 2.5, 15/64 | see below |
| 8 | first part of a landmark | `terrain.ts:977` | 2.7, 12/168 | 2.6, 12/168 | code thrown away by the browser, see below |
| 9 | `trees.rebase` | `tree-pool.ts:640` | 2.7, 40/548 | 7.5, 37/548 | one pause of 96 ms lifts the mean. `tree-slide.patch`: 0.4 at most |
| 10 | `discGlow.fit` | `disc-glow.ts:163` | 2.6, 8/176 | 2.2, 5/172 | rare, left |
| 11 | start of a waterfall | `terrain.ts` | 2.6, 8/62 | 2.5, 5/62 | see below |
| 12 | `garageSteps` 6 to 7 | `garage-building.ts:437` | 2.5, 87/88 | 0/88 | repaired |
| 13 | `scenery.shadows.lay` | `far-shadows.ts:431` | 2.4, 104/6434 | 2.3, 93/6434 | commit 3: only the first of a drive |
| 14 | draw of the mirror | renderer | 2.3, most | 2.2, most | a part of a picture, not a step |
| 15 | `garageSteps` 10 to end | `garage-building.ts:506` | 2.2, 14/88 | gone | repaired |
| 16 | `garageSteps` 7 to `mergeSteps` | `garage-building.ts:441` | 2.0, 47/88 | gone | repaired |
| 17 | start of a garage | `garage-building.ts:296` | 2.0, 12/88 | 0/88 | repaired |
| 18 | far houses, last step | `far-shores.ts:234` | 2.0, 74/5278 | gone | split, see below |
| 19 | `pilot.plan` | `pilot.ts:1018` | 4.8, 194/46630 | 7.4, 75/46631 | median 0.46 |
| 20 | `scenery.field.work` | `lod-field.ts:236` | 4.5, 1671/302400 | 4.3, 1582/302400 | time budget, see below |
| 21 | `trees.foresee` | `tree-pool.ts:598` | 3.7, 102/17292 | 3.7, 89/17292 | real. `tree-slide.patch` halves it |
| 22 | `sections.place` | `section-batch.ts:413` | 3.3, 21/23100 | 2.3, 8/23100 | below 0.1 % |
| 23 | `placeSteps` | `section-batch.ts:271` | 2.9, 33/20888 | 2.3, 21/20888 | the same step as 22 |
| 24 | `open.field.work` | `lod-field.ts:236` | 2.7, 268/302400 | 3.1, 129/302400 | time budget |
| 25 | `shoreSteps` | `shores.ts:612` | 2.5, 22/5052 | 2.1, 8/5052 | below 0.5 % |
| 26 | `scenery.field.remove` | `lod-field.ts:342` | 2.5, 29/11844 | 2.6, 13/11844 | below 0.3 % |
| 27 | `prepareSteps` | `boulders.ts:1627` | 2.4, 22/18285 | 5.9, 13/18285 | pauses, one of 49 ms |
| 28 | `minimap.advanceRaster` | `minimap.ts:252` | 2.4, 477/302400 | 2.4, 120/302400 | repaired in part |
| 29 | `overtake.corridor.build` | `overtake.ts:165` | 2.4, 25/24192 | 2.2, 8/24192 | below 0.1 % |
| 30 | `terrain.stream` | `terrain.ts:1761` | 2.4, 163/302400 | 2.5, 69/302400 | time budget |

Further down but large in number: `water.shore.update` (`shore-depth.ts`) was over the limit 2,107 times in 302,400 and is now 85 times.
`draw of the mirror` has fewer runs after. The survey draws only every fourth frame, and the mirror now starts 35 frames later, so its turns fell between them. I checked the mirror itself: it goes live and draws just as often. Commit 3 corrects the count.

## Why some steps stay above 1.5 ms

- **Pauses of the browser.** I recorded the work of the browser itself beside the steps. In two drives of 25 s, 95 of 267 long steps were mostly a pause of the memory collector. This was one round each and not the median of three.
- **Code thrown away.** The landmark step (8) holds 2.4 ms of the browser discarding faster code, out of 2.5 ms. Steps 5, 7 and 11 look the same: once in a drive, always about 2.6 ms, on places with almost no work. For these three I did not see the cause directly.
- **The merge of a garage (4).** It comes at every garage. No single copy, allocation or join in it takes over 0.3 ms, and alone outside the browser each part takes 0.01 to 0.1 ms. So more pauses would not help. I suspect the browser prepares the loop anew, but have not proven it.
- **Time budgets (20, 24, 30).** The survey stops the clock inside a frame so that every round does the same work. Loops that stop by time then run on. In the game they are bounded by their budget and one step.
- **`farm windows` (`farmsteads.ts:1082`)** take 3.3 ms once in a drive in the alpine, the canyon and the desert. Left, because it is one frame in 180 s.

## Known points from the task

- Plants in the highlands: the loop over plants already pauses every 30 plants, with 0.18 ms for a step. It takes 37 ms in all for a tile, 61 in the alpine and 88 in the jungle. It is spread work, not a long step.
- First survey of a grove: `tree-cells.patch`.
- The click on start costs 21.6 ms of script in both builds. 8.9 ms of it is the layout of the minimap, which the browser must do anyway. Left.

## Cost

- Processor per frame over a whole drive is equal: 12.89 ms before and after in the jungle on this machine.
- Shore map, 95th percentile: fjord 2.60 to 0.25 ms, alpine 1.96 to 0.24, highlands 1.43 to 0.18. Reading ahead costs 0.16 to 0.20 ms.
- Graphics card: no new shader programs. 212 programs in the jungle, before 214. The film sends a third less. Two small draws a frame, one pixel wide, for about 35 frames after the start.

## The world is the same

- The stored fingerprints of roads, ground and plants did not change. Their test passes in every full check.
- I compared the draws of 924 pictures in all seven landscapes, 429,918 draws, with the parts put back that only shift the time of the mirror, of the models and of the film storage. All are identical but the page of 3 pictures, where the minimap shows its new picture one frame later.
- Commit 3 and `tree-slide.patch` came after that comparison. Tests show that they give the same numbers.

## Pictures

`before-after.jpg` shows canyon, fjord, jungle and alpine winter, the same place, seed and time, from the software renderer. No object is missing or moved.

Brightness is not the same in some pairs, most at canyon 3,300 m. I looked into it. The picture settles its brightness in the first seconds, starting from the first frame it sees. With `engine.patch` that start is a little different: -0.14 in place of 0.01. The stills stop after a few drawn frames, so they catch it on the way. After 90 more frames the pair at 3,300 m differs by 0.8 of 255 on average (`settled.jpg`). At 1,400 m, the first stop, it is 2.7. That is mostly the car, because its live reflection comes in later. Please look at the first two seconds on a real card.

## Tests

The full check is format, strict YAML, types, unit tests and offline tests. No test was weakened and no limit raised.

| state | unit tests | offline tests | failed |
| --- | --- | --- | --- |
| commit 1 | 5,232 | 14 | 0 |
| commit 2 | 5,236 | 14 | 0 |
| commit 3 | 5,237 | 14 | 0 |
| commit 3 with all three patches | 5,239 | 14 | 0 |

## Not tested

- Nothing on a graphics card. No frame times of real drives.
- The browser tests. They cannot finish here.
- The survey of all 28 drives was not repeated with commit 3 and `tree-slide.patch`. Their numbers are from one jungle drive of 100 s for each build, side by side.
- First draws in winter.
- The stills show the build without commit 3 and `tree-slide.patch`.

## Choices

- The minimap picture comes one frame later. The mirror starts about 35 frames later. The load is a little longer.
- The shore map waits one frame when the origin steps.
- I did not split the farm windows and the plant loop further.
- A branch `work/long-steps-2` exists online with the same subject. I did not make it and did not touch it.

## Files outside the list

The table names functions in most of these. These are the ones it does not name directly, or that I had to touch at a call:
`cast.ts`, `traffic.ts`, `specimens.ts`, `boulders.ts`, `reflection-probe.ts`, `shadow-twins.ts`, `particles.ts`, `tyre-trail.ts`, `water.ts`, `garage-rig.ts`, `crossing-build.ts`, `steps.ts`, `scripts/stream-steps.ts`, `scripts/stream-steps-page.ts`, `docs/performance.md`.
New: `first-draws.ts`, `paced.ts`, `live-spans.ts`, `scripts/long-steps.ts`, `scripts/first-draws.ts`, `scripts/first-draws-page.ts`, and tests.
`tree-cells.patch` also touches `terrain.ts` at two calls.

## Worth a look on a real card

1. The first drawn frame, with and without `engine.patch`.
2. The jungle at 200 km/h near 345 m, 2,640 to 2,710 m and after 3,072 m.
3. The brightness in the first two seconds.
4. The first second of reflections on the car.
