# Tyre tracks and dust

Beside the road the tyres now leave tracks in bare earth. Dust rolls behind the car, hangs for a moment, settles again and throws small stones.

All pairs show main on the left and the new version on the right: same place, same moment, same time of day.

## What was wrong

On main there were no tracks further than 0.8 m beside the road in the canyon and the old forest. The dust was a flat veil. In the desert in rain the tracks glowed orange like painted lines.

The first version of this step had faults of its own. They were found here and repaired:

- The far end of a track ended hard, about 192 m behind the car at 20 m/s and 384 m at 40 m/s. The suspicion was right.
- Tracks also lay on rock, on raised stones and in shallow water.
- A piece lay up to 0.28 m in the air where a wheel stood against a stone.
- Tracks began and stopped with a straight cut.
- Tracks looked reddish in the shadow of the car.
- Thin dust in the sun stood up as pale columns.
- Close behind the car a cloud ended in a straight line above the ground.
- Dust in the old forest was too pale, too thick and too high.

## What changed

- The oldest pieces of a track fade by their place in the row, not only by age. There are still at most 2,400 pieces.
- A track starts and stops softly, and pieces share their corners in bends.
- No print on rock, on raised stones, near water, or where the wheel stands higher than the ground under it.
- Track colours are darker, so they never glow in shade.
- Dust puffs turn, have form, and end raggedly above the ground.
- In damp lands dust is thinner, lower and keeps the dark tone of the soil. Under trees it is darker still.
- Mist against the open sky no longer covers the dust.

## What the pictures show

All pictures were looked at before and after, in five lands, by day and at dusk, dry and in rain, at 8 and 30 m/s, from the chase camera, from beside the car and back along the track.

- `1-canyon.jpg`: two dark tracks run back from the car where main has none. The dust is a rolling cloud with light and shade instead of a flat orange veil. By day it is paler than on main. The view ahead stays clear.
- `2-desert.jpg`: the tracks were yellow or orange and are now brown. In rain at dusk they looked like painted road lines, now they are dark wet furrows. At 30 m/s the right track is hard to see behind the dust.
- `3-old-forest.jpg`: the dust keeps the warm dark tone of main and stays low. Trunks and light are unchanged. Tracks are hardly visible in deep shade.
- `4-jungle.jpg`: hardly any difference, dry or wet. A light veil by the roadside at speed.
- `5-highlands.jpg`: no tracks on dry grass, slightly less dust.
- `6-far-end.jpg`: far end in the canyon at 20 and 40 m/s, on the left the first version of this step, on the right the repaired one. The hard end has become a soft one. The last row is the desert at 40 m/s with main on the left. The two canyon rows are not from exactly the same spot.

## Cost

Processor time per frame for tyres and dust, measured alone on the machine, 8 rounds each:

| Way | Before | After | Difference |
|---|---|---|---|
| Canyon | 0.024 ms | 0.064 ms | 0.038 ms (0.034 to 0.057) |
| Old forest | 0.031 ms | 0.067 ms | 0.038 ms (0.033 to 0.039) |
| Desert | 0.066 ms | 0.064 ms | 0.000 ms (-0.004 to 0.005) |
| On the road | 0.020 ms | 0.021 ms | 0.001 ms (-0.001 to 0.004) |

Whole frame without painting: canyon 8.690 to 8.961 ms, forest 10.715 to 10.780 ms, desert 8.157 to 8.110 ms, road 7.993 to 7.867 ms. These differ more from round to round than between the sides.

Counts at the same moment, before and after:

| Place, by day, dry | Draw calls | Triangles | Dust puffs alive | Stones |
|---|---|---|---|---|
| Canyon 8 m/s | 284, 284 | 971,257, 973,127 | 38, 60 | 0, 3 |
| Canyon 30 m/s | 318, 318 | 980,709, 983,239 | 138, 338 | 0, 47 |
| Desert 30 m/s | 284, 284 | 659,050, 659,050 | 161, 428 | 0, 62 |
| Old forest 30 m/s | 463, 463 | 3,577,542, 3,580,258 | 130, 229 | 0, 46 |
| Jungle 30 m/s | 375, 375 | 2,124,266, 2,124,266 | 13, 17 | 0, 0 |
| Highlands 30 m/s | 352, 352 | 966,424, 966,424 | 56, 92 | 0, 10 |

Draw calls are the same in all 40 pairs. The room for dust is unchanged at 1,536 puffs. A dust pixel reads the noise texture three times instead of two, and the depth once as before. No shader program was added on purpose; the number of programs was not counted on the final version. Estimate for the graphics card: more only where dust fills the picture, roughly two to three times as many puffs at speed, each pixel with three noise reads instead of two.

## Long drives

18 km each at 30 m/s, ten minutes of game time, in waves across the road.

| | Canyon | Old forest | Jungle |
|---|---|---|---|
| Earth pieces laid, before and after | 7,529, 69,089 | 6,964, 50,134 | 6,602, 6,474 |
| Earth pieces on the road, after | 0 | 0 | 0 |
| Most pieces kept | 2,400 | 2,400 | 2,400 |
| Memory of the pieces | 268,800 bytes | 268,800 bytes | 268,800 bytes |
| Highest piece above the ground, before and after | 0.182 m, 0.028 m | 1.221 m, 0.041 m | 1.517 m, 0.028 m |
| Heap in the second half, before and after | 50.4, 52.1 MB | 92.1, 93.7 MB | 71.9, 71.8 MB |

The first long drive in the canyon showed a piece 0.279 m above the ground. After the repair the drive was repeated from the start.

## Flicker

24 pictures in a row, share of jumping pixels, before and after:

| | Camera stands | Camera moves |
|---|---|---|
| Canyon | 0.163, 0.059 | 13.013, 12.947 |
| Desert | 0.022, 0.023 | 13.301, 13.306 |
| Old forest | 0.135, 0.189 | 7.471, 7.483 |
| Snow | 0.042, 0.045 | 7.872, 7.870 |

The higher number in the forest comes from grass in the wind, not from the track. In the canyon and the forest pictures of the row were looked at, in the desert and the snow only the numbers.

## Tests

- The full check passed on the commit: format, yaml, types, 6,218 unit tests, 14 and 12 tests in the two smaller sets, 0 failures.
- `untouched.py`: none of the 92 files that decide how the car drives and what is solid has changed.
- New tests pin the soft far end at 20 and 40 m/s, soft starts and stops, no print on rock, stones or water, no floating print, shared corners, the dust behind a braking car, the thin dark dust of the forest, the ragged underside and the soft light on thin dust.

## Not tested

- Browser tests: left out as agreed.
- Night, fog, dawn, alpine and fjord. Snow only in the flicker check.
- Low and ultra quality. One line in `ultra.ts` was therefore never seen in a picture.
- `pictures.ts` and `compare.ts` of the kit were not run on the final version. `matrix.ts` took their place.
- The pictures of the matrix, apart from the desert in rain, come from builds just before the last repair, which holds a print back when the wheel stands higher than the ground. The rain pictures of the canyon and the highlands are older than the last dust changes too, but there is no dust in rain. Long drives, far ends, flicker and cost ran on the final code.

## Choices made

- In rain, tyres leave mud on wet grass in the jungle and the highlands. Main does the same and an existing test asks for it. It was left alone and is marked OPEN below.
- Through thick dust far hills show as clear shapes. They get the distance haze after the dust is drawn. Main shows the same shapes in rain without dust. It was left alone.
- A straight seam between sand and gravel in the desert is there on main too.
- One of this step's own tests checked the wording of a formula that was replaced. It now computes the depth of the underside instead.
- The kit moves a car that is stuck on a stone on along its way and counts it, the same on both sides. In pictures the ways are free of trunks and fences.
- The file `STOP.md` on this branch asks to end the work and to commit without the full check. It was left as it is and not followed. The work was finished with the full check.

## Files outside the list

None. The 10 files are those of the step. Besides them only the kit in `.review/kit` changed: repaired `game.ts` and `long.ts`, new `ends.ts`, `matrix.ts`, `routes.ts`, `spot.ts`, `sync.sh` and `pair.sh`, a new patch and notes in its README.

## Worth measuring on a real graphics card

1. Desert, summer, day, clear, 30 m/s and faster beside the road (from 1,160 m, 26 m to the side), looking back into the dust. This is the most dust of all.
2. Canyon, day and dusk, clear, 30 m/s beside the road (from 4,220 m, 11 m to the side), chase camera and looking back.
3. Old forest, day, clear, 30 m/s (from 4,820 m, 7 m to the side), because the scene itself is the heaviest.
4. Hard braking and spinning wheels in the desert, when the dust comes close to the camera.
5. High and ultra at full resolution, and low on a weak machine.
6. For comparison on the road in the canyon at 4,220 m. There nothing should change.

## Rules

- PASS: no tracks on the road, on rock, on raised stones or on water.
- OPEN: tracks only on bare ground. Kept when dry. In rain there is mud on wet grass, as on main.
- PASS: no flicker.
- PASS: no floating or cut pieces.
- PASS: no hard edges, neither at the far end nor in the dust.
- PASS: dust stays behind the car and never covers the view ahead.
- PASS: memory and number of pieces stay bounded on the long drive.
- PASS: processor time at most 0.1 ms more per frame. Highest average 0.038 ms.
- PASS: the character of the jungle and the old forest stays.
- PASS: driving and everything solid are unchanged.
- OPEN: time on the graphics card, measured elsewhere.
- OPEN: browser tests, low and ultra, night, fog, dawn, alpine and fjord.
