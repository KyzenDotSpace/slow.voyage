# The canyon should look like a photograph

Branch `work/canyon-real`, started from `origin/main` at `7bef4e5`. Two code commits and this report.

## What gave the canyon away

I took 48 stills of the start build (noon, low sun, dusk, rain; six places; outside and cockpit) and looked for the three largest faults.

1. The walls were smooth clay. No layer stood out, there were no ledges, cracks or dark streaks.
2. Rock, soil and far mesas shared one saturated red, with pink stripes in the distance.
3. The foot of a wall was empty. It ran out in a soft gradient, with no rubble and no fallen blocks.

These three are repaired. Everything smaller is in the list at the end.

## What changed

**Commit 1, walls and colour.** The rock text of the canyon is replaced by its own (`canyon-rock.ts`). Hard layers lean out and catch light, soft ones fall back into shade. Cracks break the hard layers into blocks, dark streaks run down from ledges, broken faces are paler. Colours go from rust to cream. Far walls use the same layers, so they do not change when the car comes near. Rock and soil base colours are less red.

**Commit 2, the foot of the walls.** `canyon-talus.ts` finds where a wall begins and drops a heap of sandstone blocks and slabs there: 13 stones per 120 m section on average, 101 at most. None on steep rock, none near the road. The slope below carries more rubble. All canyon stones take a paler tone that fits the walls. A bright dashed line under some ledges, which commit 1 had brought in, is gone.

## Pictures, judged as photographs

Start build on the left, new build on the right, same place, seed and time. Scale 1 to 10, strict.
Average over all 48 pictures: 4.8 before, 6.1 now. Over the four places with a wall close by: 4.4 before, 6.3 now.
`walls-noon.jpg` and `walls-low.jpg` show the walls enlarged, `seasons.jpg` shows autumn (upper two rows) and winter (lower two).

### Noon, outside (`noon-chase.jpg`)

| Place | Start | Now | Reason |
| --- | --- | --- | --- |
| 2000 m | 5 | 5.5 | The rock tower is less pink, but it stands far away and the smooth sand on the left is unchanged. |
| 4850 m | 5 | 5.5 | The red is gone from hills and soil, the far towers still look like flat cut-outs in the haze. |
| 7750 m | 4 | 6.5 | The wall now has layers, streaks and blocks at its foot; the hoodoo on the right is still a little too orange. |
| 8050 m | 4 | 7 | The best noon view: ledges catch the light and rubble lies on the slope, only the dune on the right stays airbrushed. |
| 9850 m | 4 | 6.5 | Layered rock and a broken bank replace two flat red shapes, but the pale slope under the wall is still too smooth. |
| 14700 m | 3 | 6 | The glowing red hill became sandstone; it is still a round hill, not a broken cliff. |

### Noon, cockpit (`noon-cockpit.jpg`)

| Place | Start | Now | Reason |
| --- | --- | --- | --- |
| 2000 m | 5 | 5.5 | Little rock in view, and what there is lost its pink tone. |
| 4850 m | 4.5 | 5.5 | The striped hill on the right is calmer, the layers there are still very regular. |
| 7750 m | 4 | 6.5 | The wall in the side window reads as real rock with stones at its foot. |
| 8050 m | 4 | 6.5 | Same gain as from outside; the wall turns rather grey in the shade. |
| 9850 m | 4 | 6.5 | Cracks and layers fill the side window where there was one brown surface. |
| 14700 m | 3 | 6 | The red hill is gone, both sides now show layered rock and stones. |

### Low sun, outside (`low-chase.jpg`)

| Place | Start | Now | Reason |
| --- | --- | --- | --- |
| 2000 m | 6.5 | 6.5 | The sun hides the rock, no real difference. |
| 4850 m | 6 | 6 | Haze and warm light already carried this view, the change is small. |
| 7750 m | 5.5 | 6.5 | Soft layers appear in the shaded wall, the blocks are hard to see in this light. |
| 8050 m | 5.5 | 6.5 | The layers follow the wall into the haze and give it scale. |
| 9850 m | 5 | 6 | The wall is better, but it is dark and the foot is still soft. |
| 14700 m | 4.5 | 6.5 | Ledges and shaded beds replace a smooth dark red hill. |

### Low sun, cockpit (`low-cockpit.jpg`)

| Place | Start | Now | Reason |
| --- | --- | --- | --- |
| 2000 m | 6 | 6 | Sun and haze decide this picture, the rock hardly shows. |
| 4850 m | 6 | 6 | Nearly the same picture, with a little less red. |
| 7750 m | 5 | 6 | Fine layers in the side window, still low in contrast. |
| 8050 m | 5 | 6 | The wall has structure now, but it looks a little flat against the sun. |
| 9850 m | 5 | 6 | As before: layers instead of clay, with little contrast. |
| 14700 m | 4.5 | 6 | The hill on the right is clearly layered rock. |

### Dusk, outside (`dusk-chase.jpg`)

| Place | Start | Now | Reason |
| --- | --- | --- | --- |
| 2000 m | 6 | 6 | The rock is a silhouette, no real difference. |
| 4850 m | 5.5 | 5.5 | Slightly calmer colours, nothing more. |
| 7750 m | 4.5 | 6.5 | Dark beds and pale ledges give the wall depth at dusk. |
| 8050 m | 4.5 | 6.5 | Strong layers on the left; some blocks are a little paler than the slope they lie on. |
| 9850 m | 4.5 | 6.5 | The wall and the bank on the right have real structure. |
| 14700 m | 4 | 6.5 | The dark red dome became a layered hill. |

### Dusk, cockpit (`dusk-cockpit.jpg`)

| Place | Start | Now | Reason |
| --- | --- | --- | --- |
| 2000 m | 6 | 6 | Hardly any rock in view. |
| 4850 m | 5.5 | 5.5 | Hardly any rock in view. |
| 7750 m | 4.5 | 6.5 | The side window shows layers and stones instead of a red surface. |
| 8050 m | 4.5 | 6 | Good layers, but the contrast between dark and pale beds is at its limit here. |
| 9850 m | 4.5 | 6 | The same: convincing rock, slightly too contrasty. |
| 14700 m | 4.5 | 6 | Layered hill on the right, quieter colours on the left. |

### Rain, outside (`rain-chase.jpg`)

| Place | Start | Now | Reason |
| --- | --- | --- | --- |
| 2000 m | 6 | 6 | Fog hides the rock, no real difference. |
| 4850 m | 5.5 | 5.5 | Fog hides the rock, no real difference. |
| 7750 m | 4.5 | 6.5 | Wet rust-coloured layers look right, the hoodoo is still too orange for this light. |
| 8050 m | 4.5 | 6.5 | The wall is the most photographic part of the picture now. |
| 9850 m | 4 | 6.5 | Layers on the wall and a broken bank on the right, still rather orange. |
| 14700 m | 4 | 6.5 | A dull red dome became wet layered rock. |

### Rain, cockpit (`rain-cockpit.jpg`)

| Place | Start | Now | Reason |
| --- | --- | --- | --- |
| 2000 m | 6 | 6 | Drops and fog fill the view, no real difference. |
| 4850 m | 5.5 | 5.5 | Drops and fog fill the view, no real difference. |
| 7750 m | 4.5 | 6.5 | The wall in the side window has depth and wear. |
| 8050 m | 4.5 | 6 | Good layers, a little strong in contrast. |
| 9850 m | 4.5 | 6 | Good layers, still more orange than wet rock would be. |
| 14700 m | 4.5 | 6 | Dark layered rock on both sides instead of plain red. |

It is clearly better, but it is not a photograph yet. The shape of the hills is the main limit: they are round, and real walls are broken. The shape was not allowed to change, because the driven ground stays the same.

## Cost

| | Start | Now | Limit |
| --- | --- | --- | --- |
| Weighted sums per near ground pixel | 3,499 | 3,423 (-2.2 %) | +3 % |
| Texture reads per near ground pixel | 103 | 99 | no more |
| Weighted sums per far ground pixel | 1,950 | 1,959 (+0.5 %) | +3 % |
| Texture reads per far ground pixel | 31 | 30 | no more |
| Shader programs | 131 | 131 | no new one |
| Draws per frame, six places | 248 to 385 | the same, one more at 2000 m | |
| Planning time per road section | | +0.13 to 0.23 ms, spread over many steps | |
| Longest new single step | | 0.03 ms | +0.2 ms |
| Scripts, compressed | 1,196.5 kB | 1,198.6 kB (+2.1 kB) | no larger |
| Models and pictures | | none added | |

The longest step of today's plant planning takes 0.8 ms in the same measurement, so the longest building step does not grow. Placing the extra stones in the scene comes on top and was not measured on its own.

Triangles per frame:

| Place | Start | Now | Change |
| --- | --- | --- | --- |
| 2000 m | 1,727,483 | 1,796,857 | +4.0 % |
| 4850 m | 1,166,349 | 1,166,349 | 0 |
| 7750 m | 1,628,927 | 1,702,432 | +4.5 % |
| 8050 m | 1,185,480 | 1,223,264 | +3.2 % |
| 9850 m | 1,623,984 | 1,663,628 | +2.4 % |
| 14700 m | 1,157,121 | 1,202,985 | +4.0 % |

**One limit is missed:** the first download grows by 2.1 kB of script (0.2 %). It is the new code itself. No file was added.

Sums and reads are my own count over the shader text, not a time on a graphics card.

## How it was tested

- Full check on the last code commit: 5,414 tests and 14 offline tests pass, 0 fail.
- Browser tests on the same commit: 15 pass, 0 fail.
- New tests, 15 in two files:
  - every other landscape keeps its near and far shader text letter for letter;
  - sums and reads stay inside the limits;
  - layers lean out and fall back, and the wall never turns its back to the viewer;
  - colours run from rust to cream with low saturation;
  - nothing divides by zero, and the joint between layers is kept from flashing;
  - stones lie at the foot of walls and not on steep faces, keep clear of the road at all three widths, and are the same on every visit;
  - every new stone is solid, and a car driven at one taller than 0.8 m loses more than half its speed. Lower stones follow the existing rules for low rocks.

## Not tested

- The autodrive tests know the stones on the verge but not those from cuttings, so they say nothing about the new stones. The new test shows that each keeps at least 3 m from the edge of the road.
- No real graphics card was available. Frame times are not measured.
- Only seed 42 was looked at in pictures. Autumn and winter only at noon, at two places.
- Stills only. Shimmer on the thin layers while driving was not watched.
- Low and medium quality were not looked at.

## Choices made

- A stored fingerprint of the finished canyon (`scripts/stream-proof.json`) had to change in two of its values, the tiles that now hold fallen blocks. The other canyon values and all other landscapes are untouched.
- The stones come in through the canyon branch of `cuttings.ts`, so they use the existing collisions and drawing.
- The canyon talus has a file of its own instead of sharing `talus.ts`, so it cannot collide with the desert work.
- Dust is slightly less red. A test asks that canyon dust stays the reddest of all, and it does.
- The safety copy `work/canyon-real-save` could not be deleted from this machine, the server refused it. It holds nothing that is not on this branch and can be deleted.

## Files outside the list

- `ground.ts`: two lines, the import and the call that puts the canyon text in.
- `far-tiles.ts`: the import and one condition, the same for the distance.
- `boulders.ts`, `scenes/scene.ts`: an optional tone per stone kind. Only the canyon sets it.
- `scripts/stream-proof.json`: two values, see above.
- `ground-probe.ts`, `ground-reads.test.ts`, `ground-blocks.test.ts`: they now know the canyon's own text. No limit was loosened.

## Worth a look on a real graphics card

- Thin layers and joints while driving at 7750 to 9850 m: do they shimmer?
- The blend from the near to the far wall between 280 and 640 m.
- Frame time at 7750 m, where the triangles grow most.

## Small things left

- The dunes and the pale slope under some walls are still smooth.
- Hoodoos and loose slabs are a little too orange at noon and in rain.
- Autumn and winter soil is still strongly orange; the seasons have their own soil colours.
- The far rim at 8050 m shows pale teeth, as it did before.
- Joints between layers show small steps at 14700 m when enlarged.
- At dusk some blocks are paler than the slope.
- 14700 m has few blocks, because its slope is too steep to hold them.
- Bushes are too bright and too clean for this light.
