| fjord-real | 89089c034a26 | 34827d299cb79d41bac263ee02584da7890e55b9 | 5462 passed, 0 failed | 14 passed, 0 failed |

# The fjord as a photograph

Start: 91ab893. Code commits: b361e86 (slopes), 536ad81 (water, shore, mountains), 89089c0 (winter and grass repaired).
The full check ran on 66277bb. That is the same code as 89089c0. Only report/WRAP-UP.md was added below it when the owner's commit went in between.
The work was closed on the owner's request to wrap up. The three repairs are finished. What is open is listed below.

## What was wrong

The three largest things over the whole set, the largest first:

1. The slopes: smooth like clay, in two flat tones, grey-brown and green.
2. The water: a pale sheet in the tone of the sky, without a colour of its own and without a shore.
3. The mountains and the far shore: one bare blue-grey from the waterline to the snow.

## What changed

1. Slopes, near and far: grass, straw, fern and heath with ragged edges, small tussocks that catch the sun between 22 and 420 m, bare rock slabs where it is steep, and turf that climbs higher into steep rock. In winter the ground between the snow is dead heath and the turf yields to the frost.
2. Water: a deeper blue-green body, less of the bright sky in it, calm lanes that stay visible far out, and a dark weedy and stony band on the ground at the waterline.
3. Mountains: grass and woods on the lower part, up to about 110 to 420 m with a ragged edge, and warmer, darker rock above.

## Judged as photographs, 1 to 10

| View | Start | Now | Reason |
| --- | --- | --- | --- |
| 400 noon | 4 | 5 | The hill on the right has real ground cover now, the dome across the water is still bare grey. |
| 1100 noon | 4 | 5 | Heath, grass and stone show in bands, but the edge between green and brown is still a little too plain. |
| 2400 noon | 4 | 6 | The mountain is green at the foot and the near hill has slabs, the left hill is still rather even. |
| 5600 noon | 4 | 6 | The hill reads as heath and rock and the water has a colour, the far wall is still mostly blue-grey. |
| 8000 noon | 4 | 5 | Lanes and a shore line show on the water, the steep face by the road is still smeared grey. |
| 14800 noon | 4 | 5 | The field is less flat, the pointed hill on the right with its striped face remains. |
| 19900 noon | 3 | 3 | The cut faces and the wall by the tunnel are as grey and plain as before. |
| 400, 2400, 5600 rain | 5 | 5 | Darker and more even, the hills lose most of the new detail in the grey light. |
| 1100, 5600 dusk | 5 | 6 | The low sun shows the plants on the hill, the far shore drowns in one orange haze. |
| 19900 dusk | 4 | 4 | No visible change. |
| 400, 5600 night | 5 | 5 | No visible change beyond the lamps. |
| Seat, noon, 4 places | 4 | 5 | The same gains through a smaller window. |
| Seat, rain, dusk, night | 5 | 5 | Hardly any change. |
| Seat, winter 400 | 5 | 5 | Hardly any change. |
| 2400 winter | 4 | 5 | The water and the mountain gain, the snow still lies in soft smears. |
| 8000, 14800 winter | 4 | 4 | Bluer water, but the snow and the striped face remain. |
| 1100, 19900 fog | 6 | 6 | Fog hides nearly all of it, no visible change. |

These are the scores of the one who did the work. An outside eye should judge again. The gain is real but modest: the fjord does not yet pass as a photograph.

Contact sheets, start on the left, now on the right: noon.jpg, rain-dusk-night.jpg, seat.jpg, winter-fog.jpg.
Trees differ between some pairs because they were still loading when the picture was taken. That is not part of the change.

## Cost

Counted from the shader text, weighted sums and texture reads:

| Text | Start | Now | Change |
| --- | --- | --- | --- |
| Near ground, summer and autumn | 4811 sums, 133 reads | 4788 sums, 132 reads | -0.5 percent |
| Near ground, winter | 4928 sums, 134 reads | 4905 sums, 133 reads | -0.5 percent |
| Far ground, summer and autumn | 2875 sums, 48 reads | 2907 sums, 48 reads | +1.1 percent |
| Far ground, winter | 2871 sums, 48 reads | 2940 sums, 48 reads | +2.4 percent |
| Water | 2417 sums, 7 reads | 2420 sums, 7 reads | +0.1 percent |

These count the whole text, not the path of one pixel. For reads of the near ground a test also compares pixels, by the sum over the sampled spots of each kind of surface. Sums for each pixel were not counted apart.
No new pass, no new uniform and no new sampler. There is no added work on the processor in each frame. A change of landscape compares one text and, into or out of the fjord, builds the two water programs again.
Time on a real graphics card was not measured.

## How it was tested

- Full check through the commit hook on each of the three code commits: 5457, 5461 and 5462 unit tests passed, 14 offline tests passed each time, 0 failed.
- New tests in fjord-surface.test.ts and fjord-water.test.ts: the ground text of the six other landscapes, near and far, and the water text of the six others are letter for letter the same as the shared text. Sums stay within 3 percent and reads do not grow. A slope carries heath, fern and slabs. Turf climbs in summer and not in winter. A text that does not fit is refused.
- The existing test that near and far ground agree where a tile changes over passes with its old limits.
- 28 stills of the start and 28 of the last code, same places and looks, software renderer.

## What was not tested

- The browser tests did not run on this branch. They need a graphics card.
- Nothing was driven: no moving picture, so shimmer of the new detail is not judged.
- Autumn was tested by count, not by picture.
- No phone, no low quality setting. The software ground path is left as it was.

## Tried and dropped

- Turning near-vertical faces into plain rock by the slope on the screen, against the stripes at 14800. It did not remove the stripes and broke the test that near and far agree.
- A shore band up to 3 m above the water. It would have cost one more read on those pixels, so it ends at 1.4 m.
- Turf without regard to frost. It showed bright green in winter and was repaired in the third commit.

## Known faults and small things, not done

- 14800, right: a pointed hill with vertical stripes on its steep side, in the start build as well. In some other pictures of the same place the hill has a finer shape, so it may be a coarse tile that is slow to be replaced. This is not proven.
- 19900 and 8000: the cut faces by the road are smeared grey with vertical streaks.
- 400: the dome across the water is bare.
- 5600: the far wall shows little of the new green, because it is very steep and the haze lies over it.
- The mountains are hardly mirrored in the water.
- The grey gravel edge of the road is one tone. In rain the road shows blotches. The road was not touched.
- Houses on the far shore are plain blocks in white and pink.
- Snow lies in soft smears, and the foot of the mountains stays slightly green in winter.

## Choices

- Water and mountains went into one commit, to save a full check.
- The road, the gravel and the cut faces were left alone, because the task ends after three repairs and the road has its own work.
- docs/world.md was not changed, to stay out of the way of the other branches.
- The owner's file report/WRAP-UP.md was kept.

## Files

New: src/game/fjord-surface.ts, src/game/fjord-water.ts and their tests.
Shared files with a small call: src/game/ground.ts (one import, one call), src/game/far-shader.ts (one choice by landscape), src/game/water.ts (text by landscape).
Test helpers and tests: src/game/ground-probe.ts (shared text on request, whole text dressed for the fjord), src/game/ground-blocks.test.ts, src/game/ground-reads.test.ts (compares the shared ground with its old reference, as before). No limit was changed.

## Next steps

1. Merge the newest origin/main into the branch. A trial merge with 0ab9593 had no conflicts, but nothing was built or tested on the merged code.
2. The desert and canyon branches touch the same line of ground.ts and the same places in ground-probe.ts. Keep the call of each landscape side by side, before chooseBlocks.
3. Run bun install, bun run validate, and then bun run test:browser on a machine with a graphics card.
4. Measure the time of a frame in the fjord at 2400, 5600 and 8000 m, start against now. Look at the first drive into the fjord from another landscape for a pause while the water is built.
5. Drive at speed at noon and look at the slopes between 22 and 420 m for shimmer. If they shimmer, lower slopeCover.relief in fjord-surface.ts.
6. All tones are constants at the top of the two fjord files: slopeCover, fjordWall and fjordSea.
7. After that take the known faults, first the cut faces at 8000 and 19900 and the striped hill at 14800.
