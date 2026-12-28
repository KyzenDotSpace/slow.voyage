| 25 | clean, with a wanted new look outside the woods | stills of all seven landscapes, rows, counts, programs, patch |
| 26 | two faults in the picture and one failing test, all repaired and now live | stills, parked stills, rows of 60 frames, both hand merges, counts, programs, long steps, patch |
| 27 | clean | stills, rows, counts, programs, patch |
| 28 | clean | stills, rows, counts, programs, patch |

# A look at four savings on land/24

Before is `land/24-long-drive` (9a19ea7). After is `land/28-lean-shafts` (4d5dab7). All pictures come from the software renderer at 1280 by 720. They show the same frame, seed and time of day. Differences are on a scale of 0 to 255.

@STATE@

## What was wrong

All of it belongs to step 26 (`land/26-lean-forest`).

1. **Round black stubs under near crowns.** The step gives near crown layers a leafy rim. The picture of a layer also holds dark bark, and that was cut on a plain circle with it. Below many crowns hung a smooth, black, rounded stub. Before, the bark reached lower and frayed. It shows when you flip, most of all in the cockpit: one block differed by 93. See `bark-repair.jpg`.
2. **Dark fronds on plants beside the road.** The step draws a thinned copy of each small plant into the shadow map. The copy has fewer, larger, moved leaves, and they shaded the lit leaves of the plant itself. One fern beside the road lost half a bright frond, with a block of 35. The message of the step says that every plant keeps its shape and colour. See `fern-repair.jpg`.
3. **A test of land/24 failed.** `long-drive.test.ts` looks at the meadow of a tunnel tile. Step 26 builds that meadow from rows, and the test still looked for one mesh. So `land/26-lean-forest` to `land/28-lean-shafts` cannot pass the full check. The game itself does the right thing.

**State now.** All three repairs are part of the forest step on main (698d8f79), letter for letter as I wrote them. So this branch holds no code, only this report. My commits are not needed any more. The live steps have the same code as the ones I looked at, apart from these repairs. Only the picture quality control of land/24 is not on main. So the results below hold for main as well.

## What changed

1. `src/game/foliage.ts`: the leafy rim now counts for leaves only. Bark has the ragged rim of land/24 again. No new program, setting or texture read.
2. `src/game/boulders.ts`, `src/game/lean-plants.ts`: plants cast the light shape they cast in land/24. Rocks have no light shape and keep the coarse copy of the step.
3. `src/game/roaming-meadow.test.ts`: the test for the hand merges. `src/game/long-drive.test.ts`: the same text as on `land/26-forest`.

All of this is on main now. Nothing else in the steps was touched.

## Cost

- Repair 1: the ragged rim is worked out only on rim pixels that are not leaves. That is a few sums on very few pixels.
- Repair 2: triangles in the shadow copies of all plants that stand around the car, seen or not: forest 3.86 to 4.38 million, jungle 0.38 to 0.36 million. land/24 had the same 4.38 and 0.36. Only the part near the car is drawn: about 0.1 million triangles more in a forest frame of 3.3 to 3.7 million, and none in the jungle. The step still saves about 38 percent of the triangles in the forest. A finer copy was tried at half and a quarter of the size. It did not help, because the copy is cut from another shape than the light one.
- Neither repair costs time on the processor. Repair 2 builds fewer shapes at the start.

## Pictures

### Forest and jungle, land/24 against land/28

Look: at normal size the pairs look the same when flipped, except for the two faults. The woods are as dark and as dense as before.

@STILLS1@

What the largest blocks are:

- Forest day chase, 1216,528: the dark frond, fault 2.
- Forest rain chase, 832,16 and jungle rain chase, 368,64: loose leaves beside a trunk are gone or stand elsewhere. That is the closed leafy rim that step 26 wants. It does not catch the eye at normal size.
- Forest sunset cockpit, 112,160: the bark stub, fault 1.
- A walking person is at another point of the stride. That comes from the moment the model is loaded, not from a step.

### Parked cars, land/24 against the repaired land/28

The car stands still, so there is no motion blur to hide anything. `stills-parked.jpg`.

| Place | Mean | Largest block, land/28 | Largest block, repaired |
|---|---|---|---|
| forest, day, chase | 0.494 | 29.5 | 10.3 |
| forest, day, cockpit | 0.433 | 93.1 | 25.8 |
| forest, sunset, chase | 0.206 | 9.5 | 6.9 |
| forest, sunset, cockpit | 0.153 | 9.1 | 6.1 |
| forest, rain, chase | 0.178 | 4.1 | 4.3 |
| jungle, day, chase | 0.414 | 11.6 | 9.6 |
| jungle, day, cockpit | 0.282 | 12.6 | 11.9 |
| jungle, sunset, chase | 0.280 | 15.0 | 15.0 |
| jungle, sunset, cockpit | 0.195 | 3.1 | 3.1 |
| jungle, rain, chase | 0.590 | 37.0 | 37.0 |
| jungle, rain, cockpit | 3.887 | 176.6 | 176.6 |

The last line is not a fault. The mirrors of the car still show the sunset of the still before. My stand draws only six frames for a still and the mirror needs 24 for a full round. Drawn for a full round, land/24 and land/28 have the same mirrors.

### The other five landscapes

@STILLS2@

These look different on purpose, and all of it comes from step 25. Far rock has ribs and ledges in alpine, fjord, highlands, canyon and desert, and dry plants in canyon and desert are pale at noon. **Please look at this yourself:** the message of the step names the rock behind falls and the pale plants, but for far mountains only a shorter shader. In alpine at high the random numbers stood elsewhere, so small moving things differ. The place is the same.

### Sixty frames in a row at 100 km/h

The row starts at 1,007 m and crosses the origin step at 1,024 m. Both builds stand at the same places. `row-forest.jpg`, `row-jungle.jpg`.

| | Forest, land/28 | Forest, bark repaired | Jungle, land/28 | Jungle, bark repaired |
|---|---|---|---|---|
| Mean difference, median of the frames | 0.578 | 0.560 | 1.008 | 0.938 |
| Largest block | 46.2 | 46.2 | 56.8 | 54.2 |
| Flashing, before and after | 1.441, 1.442 | 1.441, 1.442 | 1.960, 1.957 | 1.960, 1.960 |

Flashing is the light that comes and goes within one frame. It did not grow. Nothing appears or jumps at the origin step, and the sharpness does not drop there. The largest blocks that are left are sky between leaves at the rim of a near crown. The rows were not drawn again after repair 2. Its own five frames at 500 m were: the fern went from 34.9 to less than 5, and the mean difference fell by 12 percent in the forest and 3 percent in the jungle.

## Moving pictures of the live steps

Sixty frames in a row at 100 km/h, 960 by 540, high, from 2,039 to 2,066 m. Before is main without the four steps (90d97a91), after is main with them (3504d2b2). Both stand at the same place in every frame. `moving-rows.jpg`, `moving-far-rock.jpg`.

| Row | Mean difference, median of the frames | Largest block | Flashing before | Flashing after |
|---|---|---|---|---|
| alpine, day | 2.496 | 56.4 | 1.298 | 1.351 |
| fjord, day | 2.033 | 55.2 | 1.221 | 1.213 |
| highlands, day | 0.920 | 32.9 | 1.041 | 1.048 |
| canyon, day | 2.326 | 92.1 | 1.373 | 1.354 |
| desert, day | 2.214 | 91.3 | 1.475 | 1.433 |
| forest, night, main beam | 0.195 | 8.6 | 0.318 | 0.316 |
| forest, rain | 0.351 | 19.1 | 1.328 | 1.327 |
| jungle, night, main beam | 0.212 | 9.6 | 0.430 | 0.428 |
| jungle, rain | 0.458 | 30.4 | 1.637 | 1.639 |

To find crawling lines I followed pieces of far rock through the row, took the motion of the camera out, and measured what still changes from one frame to the next, as a share of the contrast of the piece:

| Far rock | Before | After |
|---|---|---|
| alpine, peak ahead | 6.5% | 7.3% |
| alpine, left wall | 5.6% | 5.5% |
| fjord, right mountain | 15.4% | 10.2% |
| fjord, left mountain | 20.7% | 12.7% |
| highlands, right peak | 5.2% | 5.7% |
| highlands, left ridge | 5.9% | 6.2% |
| canyon, tower | 5.4% | 5.7% |
| canyon, far mesa | 11.5% | 11.8% |
| desert, left rock | 4.8% | 5.0% |

**No fault found.**

- **Flicker and crawling lines:** none. The fjord is much calmer than before: the thin white stripes and a checkerboard on the left mountain are gone. Elsewhere the rock has more detail and moves as calmly as before.
- **Detail that pops in:** none in any row. All added flashing sits at a pole, a bush or a tree that passes in front of something that is now lighter, or at a walker with another stride.
- **Seams between near and far rock, hard edge of the far shader:** none seen. The straight upright edges in the far mesa of the canyon are lit ribs beside shaded hollows, and they keep their place.
- **Forest and jungle:** the same picture at night and in rain, as dark and as dense as before. The bark under near crowns frays as before, so the repair works in the live step. The largest block in the jungle is the closed leafy rim of a near crown, which step 26 wants.

Small things, not repaired:

- Alpine: specks of snow one pixel wide on the steep left wall. They show only at five times the size.
- Canyon: warm orange patches on the shaded side of the big tower. They look like light where there is little. This is taste, please look.

## The two hand merges

- `roaming-meadow.ts` is right. A block that changes its place and a block that gets new blades are both told to the copy.
- `terrain.ts` is right. The empty meadow is switched off on the software renderer. Other renderers use the new rows, which are empty there.
- New test: "a block that changes its place or its blades in the last metres before an origin step is in the copy". It fails when either of the two calls in the swap is taken out. Before, no test failed then.
- If such a call were missing, the picture would still be right, because the block is sent late at the step. The price would be a larger upload in that one frame.

## Counts

960 by 540, high, day, two places, chase and cockpit. Draws and triangles hold all passes with shadows. Shaded pixels and texture reads are those of the scene. Full screen passes are not in the reads, so the savings of 27 and 28 do not show there. Bytes written are the size of every target times its bytes for a pixel.

What stands out:

- 25 takes most from the texture reads: 38 to 47 percent in the chase views and 15 to 22 percent in the cockpit.
- 26 takes 34 to 44 percent of the triangles and 14 to 29 percent of the reads that are left. It adds 10 to 25 draws and, in the woods, 4 to 15 percent more shaded pixels. Those are the first pass that only writes depth.
- 27 changes no draws, triangles or reads of the scene.
- 28 adds one small pass and 0.1 MB a frame.

@COUNTS@

## Programs

Forest, jungle, alpine and fjord, 20 seconds each, then night, rain and three changes of landscape.

- Each landscape has one program more with 25, one more with 26, two more with 27 and one more with 28. Forest goes from 214 to 220.
- No program is built twice, in any build.
- Nothing is built late while driving. The large batch two seconds after the start is the same in all builds. Night and rain build nothing.
- **A change of landscape builds programs since step 25.** land/24 builds 0 or 1, the later steps 10 to 27, all in the first two frames after the change. The text of a landscape leaves out what it cannot show, so another landscape needs its own programs. The number in memory grows with each landscape visited: fjord, jungle, alpine and forest in one visit go from 215 to 266. The old picture fades over it, but on a real card this moment is worth a look.

## Longest steps on the processor

The report of the old forest batch saw the longest step grow by 11 to 14 ms in forest and jungle. I measured the live ground step (6e0a0b6d) against the live forest step (698d8f79) with `scripts/stream-steps.ts`: 200 km/h, seven rounds, the two builds in turn, one run at a time. This machine was busy with nothing else.

Driving for 30 seconds after 5 seconds of warm-up:

| | Mean frame, median of seven rounds, ms | Longest frame, median of seven rounds, ms | Slowest frame that comes back in every round, ms |
|---|---|---|---|
| forest, ground step | 13.71 | 28.3 | 22.1 |
| forest, forest step | 14.41 | 27.8 | 22.3 |
| jungle, ground step | 13.02 | 26.1 | 20.2 |
| jungle, forest step | 14.38 | 33.9 | 21.4 |

The first three seconds after the start, without a warm-up:

| | Longest frame, median of seven rounds, ms | Range of the rounds, ms |
|---|---|---|
| forest, ground step | 78.7 | 71.7 to 92.2 |
| forest, forest step | 86.2 | 79.0 to 95.1 |
| jungle, ground step | 90.0 | 68.3 to 97.9 |
| jungle, forest step | 75.5 | 65.4 to 127.0 |

- While driving the growth of 11 to 14 ms is not there. The slowest frame that comes back is the same frame of the drive in both builds. It is 0.2 ms longer in the forest and 1.2 ms in the jungle.
- **What is real: every frame costs a little more on the processor.** The parts that grew in nearly every pair of rounds add up to about 0.5 ms a frame in the forest and 0.8 ms in the jungle on this slow machine. Drawing the main picture takes 0.3 ms more in the forest and 0.5 ms in the jungle: that is the 10 to 25 added draws, mostly the first pass that writes only depth. Updating the trees takes 0.1 to 0.15 ms more, sorting the plants in the forest 0.1 ms, and starting the scene 0.06 to 0.08 ms.
- Because each frame is a little longer, more of them pass a high mark: 26 frames over 25 ms against 11 in the jungle, 36 against 18 in the forest, of 12,600 each. They have no single cause. The heaviest ones hold the main picture, the mirror, traffic or tile building in turn.
- Not repaired. The added draws are the saving itself: they take 14 to 29 percent of the texture reads off the graphics card. A real card has to show that this is worth 0.5 to 0.8 ms on the processor.
- After the start the longest frame is always the very first one. It is 7.5 ms longer in the forest and 14.5 ms shorter in the jungle, with a spread of 20 to 60 ms between the rounds. That is no clear growth.
- **Where the old numbers come from:** the first drawn frames after the start button. A profile of the first six frames in the jungle has 188 ms with 25 and 200 ms with 26. The 12 ms are spread over many things that run for the first time: the plants in the mirror (4 ms), clearing memory (4), sorting the plants (3), reading in shader text (3). No single function stands out, and two runs of the same build differ by more.
- **Not repaired**, because it happens once, at the start, and is not a step of the streaming. The branch `work/long-steps` says that it spreads first draws over more frames (I did not test it); that is the right place for it.

## Taking a step out

One patch for each step, made against land/28. Use `git apply report/<name>`.

- `take-out-25-lean-ground.patch`
- `take-out-26-lean-forest.patch`
- `take-out-27-lean-picture.patch`
- `take-out-28-lean-shafts.patch`

25, 27 and 28 also apply on top of the repairs. 26 does not, because the repairs change code of that step. Types and format are clean for each patched tree. @PATCHTESTS@

The patches do not fit the main of today (9fff690). Later work changed the same files. I tried to turn each of the four commits back there, and every one of them has conflicts.

## Tests

@TESTS@

## Not tested

- No frame rate and no time on a graphics card. This machine has none.
- Shadow map reads of the light shafts and the cost of the last picture pass were not counted.
- Snow and autumn, phones, and the low level.
- The full check of land/25 to 28. Another session runs it.

## Choices

- The clocks of people, animals and the grain are set to the same value before each picture. Otherwise loading times decide where they stand.
- The repairs were taken over on main while they were still in their check. I stopped my commits then.
- Repair 2 goes back to the shape of land/24 instead of a finer copy, because only that gives the same picture.
- The closed leafy rim of near crowns was left as it is. It is what step 26 wants, and the crowns are as dense as before.

## Files

The task names no own files. Changed: `src/game/foliage.ts`, `src/game/boulders.ts`, `src/game/lean-plants.ts` and the tests `foliage.test.ts`, `lean-plants.test.ts`, `roaming-meadow.test.ts`, `long-drive.test.ts`.

## Worth a look on a real graphics card

1. The first second after a change of landscape, because of the new programs.
2. Near crowns in wind at 100 km/h: the bark edge and the leafy rim.
3. The time of the shadow pass in the forest, with and without repair 2.
4. Far mountains and dry plants of step 25: is the new look wanted?
5. The first depth pass of near leaves, in the forest and on a phone.
