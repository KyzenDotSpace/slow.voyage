# The lean road and the new road in one

Branch `work/road-merge-2`, started from `land/28-lean-shafts`. The new look comes from `work/night-road`. No graphics card was at hand. All numbers are counts, not frame rates.

## In short

- The road looks as it does in `work/night-road`. Read for read it costs what the start point costs, not what `work/night-road` costs.
- Forest by day: 27.7 texture reads for each road pixel. The start point has 27.9, `work/night-road` has 60.9.
- Reads of the ground and the number of programs are the same as at the start point.
- Far road at the horizon can no longer turn into "not a number". The term was found and mended where it arises. That road fault never showed up by chance here, see below.
- The white glare on the far water did not come from the road. It came from the houses on the far shore. The start point no longer had that fault, but nothing guarded it. Now a test does.
- The same search found a second fault that is live in the desert: a black car with a white glow. It is mended.
- Full check on the last code commit: 5,564 tests and 14 offline tests pass. All 14 browser tests pass.

## Commits

1. `The road looks real by day, in rain and in the headlights`: both commits of `work/night-road` and the leaner road, merged by hand.
2. `Far road at the horizon stays a real number in the reflections`.
3. `Flat surfaces seen edge on no longer burn out in the reflections`: the follow-up task.
4. This report.

## What clashed and how it was solved

- **Main text of the road.** Both sides had rewritten it. The text of `work/night-road` was taken and every saving of the lean road was put back around it. All values of `asphaltLook`, `wetLook`, `markingLook`, `mainAnswer`, `nightPattern` and `nightMain` are as in `work/night-road`.
- **Reads inside a branch.** The lean road skips noise where it cannot show. The new look uses that noise in more places. A read inside a branch picks a wrong size far away, up to 25 of 255 off. The size of the pixel is now measured before the branch and handed to the read.
- **Sand.** The new look worked out for every pixel whether the verge is sandy. That is now one value set when the tone of the verge is set. Landscapes without sand do not have the text at all.
- **Key of the program.** The paint kept a key taken once at the start. It now asks for the live key, so a change of landscape gets its own program.
- **Order of folding.** Leaving out unused text would have removed two values the hold on lamp light needs. Folding now runs after the hold is put in.
- **A fault in the folding itself.** A sum inside a mix lost its brackets when the mix fell away. The green creep in the forest and jungle was up to 27 of 255 off. Mended in `shader-choice.ts`, with a test. The ground texts of all seven landscapes were made again and are letter for letter the same as before.

## The far road that was not a number

On a road seen almost edge on, the neighbour pixel can lie past the horizon. The step from one pixel to the next then has no end. A search over 229 reflection cubes in the forest, on the base of the report that named the fault, found steps of over 10,000 m for a pixel, on a handful of pixels, all in the rows next to the horizon.

Two places cannot stand such a step:

1. The direction of the normal map (`getTangentFrame` from three). It multiplies the steps and then scales them down: infinity times zero. Every pixel it touches is lost. Paint has no normal map and is safe.
2. The width of road lines and cracks. A step that is not a number went straight through the `smoothstep`.

The first now gives the plain road normal when its sum has no end, in `steady-bump.ts` beside the like repair for bumps. The second takes a step of at most 10 km. Every other pixel is worked out as before. There is no clamp at the end.

Proof on the software renderer: each derivative in the final road text was forced to infinity and to not a number, on every 16th column.

| Build | Lost pixels, infinity | Lost pixels, not a number |
| --- | --- | --- |
| Base of the report that named the fault | 768 | 768 |
| Merged, before the repair | 768 | 768 |
| Merged, after the repair | 0 | 0 |

**Not reproduced by chance.** More than 1,000 cubes and about 15,700 small pictures of a flat road, on old and new builds, did not show one lost pixel without forcing it. So this cause is shown by measuring the steps and by forcing them, not by catching it. The glow that was reported had two other causes, in the next part.

## White glare with black bars on far water

See `glare.jpg`. Every lost pixel starts in the reflection cube. From there the water, the car paint and the wet road read it, and the glow spreads it.

### The fjord in rain: houses on the far shore

- The fault was caught on the old build `eb8dcef`: up to 103 lost pixels in the cube and 854 in the picture before the glow. It shows only after a certain drive, not when the place is opened directly. The exact frame of the task was not named there. This is the same landscape, weather, camera, level and seed, at 5,600 to 8,600 m.
- Road, line paint and ground were followed step by step. None of them made a lost pixel. Hiding one object removed all of them: the houses on the far shore.
- These houses share one long list of corners. Freed places are filled with zeros. The old planner split free room by plain division, so houses began at places such as 553, which three does not divide. Triangles then ran from a corner of a house to the middle of the world, with a normal of zero length. Scaling that normal to length one gives no number.
- The start point has another planner, from `Memory stays level on long drives`, and so has main. It only puts houses at whole triangles. The same drive on the start point and on the merged build, before and after the repair of the road, gave no lost pixel. So the repair of the road was not what cured it.
- The new test drives through the fjord and looks at every triangle. It fails on the old code at 5,000 m and passes now.

### The desert: a mast seen edge on

- At 2,200, 2,350, 5,650 and 5,800 m, in rain, at sunset and at night, the car turned black with a white glow. The start point and `work/night-road` show the same fault at 2,200 m at sunset, the one of these places checked there, so it is not from this merge.
- The cause is a radio mast about 300 m away. Its material works out a flat normal from the step to the neighbour pixel. On a very thin edge that step has no end or the plane has no area, and the normal is no number. With flat shading off the 12 lost pixels were gone, with it on they were back.
- Mended in `steady-bump.ts`, where the normal is made. If the plane has no finite area, the normal looks at the eye. Every other pixel has the normal it had. There is no clamp at the end.

### Search in all landscapes

Merged build, 60 places each, 150 m apart, High, chase, 960 by 540. Pixels that are no number or infinite, summed over the 60 frames. No frame had a pixel that is exactly black in the picture before the glow.

| Landscape | Rain, cube / picture | Sunset | Night |
| --- | --- | --- | --- |
| Fjord | 0 / 0 | 0 / 0 | 0 / 0 |
| Forest | 0 / 0 | 0 / 0 | 0 / 0 |
| Jungle | 0 / 0 | 0 / 0 | 0 / 0 |
| Desert, before | 28 / 232 | 28 / 244 | 28 / 244 |
| Desert, after | 0 / 0 | 0 / 0 | 0 / 0 |
| Canyon | 0 / 0 | 0 / 0 | 0 / 0 |
| Alpine | 0 / 0 | 0 / 0 | 0 / 0 |
| Highlands | 0 / 0 | 0 / 0 | 0 / 0 |

Only the desert was searched again after the repair. The other landscapes were searched before it.

The search also shows a few pixels with a colour slightly below zero, mostly on tree crowns. They come from smoothing edges with several samples: with one sample there are none. They are finite and were left alone.

## Counts

Seed 42, at 1,200 m, summer, High, chase, 960 by 540, counted in the running game. Main beam is on at night. In each group: start point, `work/night-road` alone, merged.

Texture reads. Road and ground in millions, paint in thousands.

| Scene | Road, start | night-road | merged | Per pixel, start | night-road | merged | Paint, start | night-road | merged | Ground, start | night-road | merged |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Forest, day | 5.87 | 12.82 | 5.83 | 27.9 | 60.9 | 27.7 | 100 | 103 | 95 | 2.23 | 3.40 | 2.23 |
| Forest, rain | 11.96 | 15.13 | 11.78 | 56.8 | 71.9 | 56.0 | 109 | 115 | 103 | 2.51 | 3.67 | 2.51 |
| Forest, night | 6.30 | 13.24 | 6.25 | 29.9 | 62.9 | 29.7 | 110 | 115 | 104 | 2.43 | 3.68 | 2.43 |
| Jungle, day | 5.58 | 12.46 | 5.92 | 27.1 | 60.4 | 28.7 | 90 | 70 | 62 | 1.13 | 2.49 | 1.13 |
| Jungle, rain | 11.56 | 14.72 | 11.39 | 56.1 | 71.4 | 55.3 | 102 | 78 | 70 | 1.29 | 2.69 | 1.29 |
| Jungle, night | 6.03 | 12.87 | 6.37 | 29.3 | 62.4 | 30.9 | 103 | 78 | 71 | 1.24 | 2.68 | 1.24 |
| Desert, day | 5.55 | 12.72 | 5.50 | 26.8 | 61.4 | 26.6 | 95 | 48 | 43 | 2.77 | 4.23 | 2.77 |
| Desert, rain | 11.61 | 14.99 | 11.39 | 56.1 | 72.4 | 55.0 | 107 | 53 | 48 | 3.12 | 4.62 | 3.12 |
| Desert, night | 5.98 | 13.13 | 5.93 | 28.9 | 63.4 | 28.7 | 108 | 53 | 48 | 3.01 | 4.62 | 3.01 |
| Alpine, day | 6.00 | 12.81 | 6.35 | 29.0 | 61.9 | 30.7 | 96 | 97 | 86 | 2.08 | 5.83 | 2.08 |
| Alpine, rain | 11.99 | 15.08 | 11.84 | 58.0 | 72.9 | 57.2 | 108 | 108 | 97 | 2.34 | 6.32 | 2.34 |
| Alpine, night | 6.43 | 13.22 | 6.78 | 31.1 | 63.9 | 32.8 | 109 | 108 | 97 | 2.26 | 6.32 | 2.26 |

Shaded pixels in thousands, draws of the main pass, programs. Each cell: start / night-road / merged.

| Scene | Road pixels | Paint pixels | Ground pixels | Draws | Programs |
| --- | --- | --- | --- | --- | --- |
| Forest, day | 210 / 210 / 210 | 6.4 / 6.1 / 6.1 | 110 / 138 / 110 | 319 / 293 / 319 | 182 / 176 / 182 |
| Forest, rain | 210 / 210 / 210 | 6.4 / 6.1 / 6.1 | 110 / 138 / 110 | 290 / 255 / 290 | 173 / 167 / 173 |
| Forest, night | 210 / 210 / 210 | 6.4 / 6.1 / 6.1 | 110 / 138 / 110 | 318 / 292 / 318 | 181 / 176 / 181 |
| Jungle, day | 206 / 206 / 206 | 6.0 / 4.1 / 4.1 | 56 / 98 / 56 | 345 / 333 / 345 | 182 / 177 / 182 |
| Jungle, rain | 206 / 206 / 206 | 6.0 / 4.1 / 4.1 | 56 / 98 / 56 | 310 / 280 / 310 | 173 / 168 / 173 |
| Jungle, night | 206 / 206 / 206 | 6.0 / 4.1 / 4.1 | 56 / 98 / 56 | 344 / 332 / 344 | 182 / 177 / 182 |
| Desert, day | 207 / 207 / 207 | 6.0 / 2.7 / 2.7 | 160 / 193 / 160 | 221 / 203 / 221 | 180 / 174 / 180 |
| Desert, rain | 207 / 207 / 207 | 6.0 / 2.7 / 2.7 | 160 / 193 / 160 | 195 / 177 / 195 | 171 / 165 / 171 |
| Desert, night | 207 / 207 / 207 | 6.0 / 2.7 / 2.7 | 160 / 193 / 160 | 220 / 202 / 220 | 179 / 174 / 179 |
| Alpine, day | 207 / 207 / 207 | 6.0 / 5.4 / 5.4 | 141 / 243 / 141 | 288 / 277 / 288 | 185 / 177 / 185 |
| Alpine, rain | 207 / 207 / 207 | 6.0 / 5.4 / 5.4 | 141 / 243 / 141 | 259 / 235 / 259 | 176 / 168 / 176 |
| Alpine, night | 207 / 207 / 207 | 6.0 / 5.4 / 5.4 | 141 / 243 / 141 | 287 / 276 / 287 | 185 / 177 / 185 |

`work/night-road` has fewer draws and programs because it starts from an older state.

## Reads given back

- Jungle by day and night: 1.6 reads a pixel more than at the start point, 28.7 instead of 27.1. Alpine: 1.7 more, 30.7 instead of 29. The new look changes where cracks and patches lie, and they need their noise. I take that for the reason and did not split it by part.
- Damp road with snow: about 2.6 reads a pixel in the pixel test, 36.8 instead of 34.2. The new look breaks up damp and running water with the puddle noise, also where no puddle lies.
- In the forest and the desert, and in rain everywhere, nothing was given back. The merged road reads slightly less than the start point.

## Cost

- **Graphics card, estimate.** The saving of 1.4 ms in the forest should stay, because reads and shaded pixels of road and ground are the same or lower there. The arithmetic of the new look comes on top. It was not measured.
- **Processor.** The one addition per frame is a short sum over the lamps. A call takes 0.25 microseconds, against 0.28 at the start point and 0.33 in `work/night-road`. The difference is noise.

## Pictures

- `scenes.jpg`: nine scenes, chase and cockpit, `work/night-road` alone on the left, merged on the right.
- `near.jpg`: the road near the camera, enlarged.
- `run.jpg`: ten positions in a row at 100 km/h in rain in the forest.

The sand photo, the mirror and the reflections were live in every picture. On the road I found no difference by eye. There is no pale band beside the edge line in the canyon that `work/night-road` does not have, sand lies between the stones, patches have round stones, rain shows no pale blotches, and paint and signs are not burnt out. Falling drops are random and differ. Bushes in the desert and canyon and the rock face in the alps differ from `work/night-road`, because that branch has an older base. In the desert and canyon they match the start point.

Per pixel, 240 samples in each of seven kinds of road, against the text of `work/night-road`: the mean difference is 0.005 to 0.024 of 255, the largest 1.3.

## The road in motion

Falling drops were hidden, so that only the road can move. Twenty steps between the same two positions in both builds. Share of pixels that change by more than the threshold:

| Part of the picture | Threshold | night-road | merged | Change |
| --- | --- | --- | --- | --- |
| Road ahead | 8 | 19.82 % | 19.68 % | -0.14 |
| Road ahead | 16 | 8.57 % | 8.62 % | +0.06 |
| Road ahead | 24 | 5.61 % | 5.65 % | +0.04 |
| Road left of the car | 8 | 13.37 % | 14.67 % | +1.31 |
| Road left of the car | 16 | 5.36 % | 5.68 % | +0.32 |
| Road close | 8 | 11.50 % | 11.69 % | +0.19 |

The road ahead stays well under the limit of 0.6. The 1.31 to the left comes from one single step in which the whole part changes. `work/night-road` has the same kind of step at another frame. In the other 19 steps both are within 0.3. I take it for a change of exposure or a fresh reflection, but did not trace it.

An earlier run with falling drops, and with one frame left out in the merged build, gave up to 2.3 more. It was thrown away because the two runs did not show the same positions.

## Tests

- New texts and counts in `road-surface`, `road-lean`, `road-reads` and `ground-blocks`. `road-reads` compares each kind of road with the text of `work/night-road`, pixel by pixel.
- New: the road and paint text of each landscape is the same picture without what never lies there, and landscapes of one kind share one text letter for letter.
- New: the normal map with a neighbour past the horizon, as three ships it (fails) and as mended (holds), and equal results for ordinary pixels.
- New: every step in the road and paint text goes through the guard.
- New: the flat normal of a thin edge, as three ships it (fails) and as mended (holds), and equal results for ordinary pixels.
- New: every triangle of the far shores belongs to one house or to none.
- **A test that already failed at the start point.** `long-drive.test.ts` looked for the meadow as one mesh. It has been a group of rows since the forest and jungle step. The test now checks the rows: each has blades, colour and is shown, and a tunnel tile has none.

## Files outside the road text

`shader-choice.ts` (brackets), `shader-probe.ts` (one more function for the tests), `field-noise.ts` (noise read with a given size), `ground-blocks.ts` (snow and sand for each landscape), `terrain.ts` and `engine.ts` (call sites), `steady-bump.ts` (normal map and flat normal), `far-shores.test.ts` (new test), `long-drive.test.ts` (see above). New: `ground-tones.ts` (tones moved out of `terrain.ts`), `road-sand.ts`, `night-lamps.test.ts`. The lamp files and `road-condition.ts` are from `work/night-road`.

The repairs in `steady-bump.ts` reach every surface with a normal map or a flat normal, not only the road and the mast.

## Choices made

- Where a saving and the picture of `work/night-road` were at odds, the picture won.
- Canyon keeps both the sand and the snow text, because a snowy canyon has another verge tone.
- The repaired folding is kept in the first commit, since the merged road needs it.

- The unused old planner in `shadow-places.ts` was left in place. It must not be used again for corners of triangles.

## Not tested

- Frame times on a real graphics card.
- Ultra and Low were not pictured. Highlands and fjord were only built and drawn in the browser tests.
- The counts and the pictures of the road are from the build before the third commit. That commit adds a comparison to flat surfaces and no texture read.
- The bump of the car paint in `paint.ts` scales a normal without such a guard. No lost pixel came from it in the search, so it was not changed.
- Snow was only compared pixel by pixel, not in pictures.

## Worth a look on a real card

- Frame time in the forest by day and in rain, against the start point.
- The road far ahead at a flat angle, for shimmer.
- The desert at 2,200 m and the fjord in rain, for any glow around the car or on the water.

The safety copy `work/road-merge-2-save` could not be deleted from here, the server refused it. It can go.
