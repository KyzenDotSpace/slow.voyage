# Leaner reflections

Branch `work/mirror-lean`, started from `land/20-beams`. All measuring was done without a graphics card. The numbers are counts, not frame rates.

## In short

- The reflection pass sends 55 percent fewer vertices in the forest, 60 in the jungle, 45 in the alps and 36 in the fjord, with 13 to 21 fewer draws a frame.
- The heavy frame that came once in every 24 frames is gone. Its 38 million texture reads are now spread over four frames of 9.6 million. On Ultra, 142 million become four times 35.5 million.
- Far shadows that cannot be seen no longer cover pixels. By day that is 310,000 to 490,000 blended pixels a frame in the forest and the jungle.
- The pictures stay the same. The largest mean difference in the stills is 0.04 of 255. In moving pictures it is 0.46, for three frames in every 24.
- This alone will not bring the forest from 19.7 to 16.7 ms. The reflections cost 0.6 to 0.8 ms on average, so they can only give back part of that.

## What was wrong

Only one pass draws the world a second time: a cube picture around the car, 256 pixels a side (512 on Ultra). It feeds the car paint, the glass, the lamps, the door and rear mirrors, the water and the puddles. The mirrors have no pass of their own. The wet film on the road is traced in the finished picture and draws nothing again. The far shadow map is not a map either. It is a set of soft discs laid on the ground in the main pass.

- The cube is drawn as twelve half faces, one every second frame. Every tree, palm and stone in range was sent to all twelve. In the forest only about a fifth of those vertices were inside the half face.
- When the cube was complete, all its blurred levels were made in one frame.
- Far shadows close to the car, where the near shadow map takes over, were drawn at full size and multiplied by nothing. So were those beyond their reach of 800 m.

## The counts

Per frame, seed 42, near 3.0 km, summer, High. Vertices are index counts times copies, in thousands. The reflection runs in every case, on every second frame. Its counts do not depend on the camera.

| Case | Draws before | after | Vertices before | after | KB sent before | after |
| --- | --- | --- | --- | --- | --- | --- |
| Forest, day, dry, chase and cockpit | 76.1 | 59.3 | 1522 | 683 | 14.5 | 18.1 |
| Forest, day, rain, chase | 77.8 | 60.8 | 1625 | 780 | 22.9 | 25.9 |
| Forest, night, rain, cockpit | 77.8 | 60.8 | 1625 | 780 | 8.5 | 11.5 |
| Jungle, day, dry, chase and cockpit | 63.8 | 43.3 | 1916 | 774 | 20.5 | 27.0 |
| Jungle, day, rain, chase | 65.7 | 45.2 | 2014 | 876 | 18.6 | 26.2 |
| Jungle, night, rain, cockpit | 65.7 | 45.2 | 2014 | 876 | 24.2 | 31.4 |
| Fjord, day, dry, chase and cockpit | 56.5 | 43.0 | 655 | 419 | 2.4 | 3.5 |
| Fjord, day, rain and night, rain | 58.0 | 44.7 | 751 | 518 | 8.0 | 8.8 |
| Alpine, day, dry, chase and cockpit | 60.7 | 45.5 | 873 | 481 | 10.9 | 12.4 |
| Alpine, day, rain and night, rain | 62.8 | 48.1 | 980 | 591 | 11.5 | 12.6 |

For scale, the main pass sends 13.2 million vertices in the forest, 10.5 in the jungle and about 6 in the fjord and the alps. Ultra has the same reflection counts as High within 1 percent.

Pixels and reads:

- One half face is 256 by 128, so 32,768 pixels before overdraw, or 131,072 on Ultra. That is under 1 percent of a 2937 by 1700 picture, so the pass is mostly vertex work. Overdraw and the texture reads of its scene shaders were not counted.
- Blurring the cube reads 38.5 million texels a turn on High, 1.6 million a frame on average. The average is unchanged. Only the peak is lower.
- Far shadows cover this many pixels a frame at 2937 by 1700, before anything hides them:

| Case | All | Close, now gone | Too far, now gone |
| --- | --- | --- | --- |
| Forest, chase | 1,854,000 | 212,000 | 98,000 |
| Forest, cockpit | 1,931,000 | 313,000 | 73,000 |
| Jungle, chase | 1,638,000 | 364,000 | 128,000 |
| Alpine, chase | 1,071,000 | 2,000 | 154,000 |
| Fjord, chase | 526,000 | 3,000 | 5,000 |

They read two textures a pixel. They are not drawn in rain or at night.

- How much of the final picture shows the cube, found by painting the cube white and counting changed pixels, glow included: about 2 percent in the forest in chase, 9 to 11 percent in the jungle on a rainy night in chase, and 25 to 42 percent in the cockpit. It was used in all three, so the pass was not switched off anywhere.

## What changed

1. **Plant lists.** Each half face keeps its own list of the plants it can see that are at least one of its pixels wide. Only what changes is sent. Glass cubes from a crash are left out. Commits `Leave plants a reflection cannot show out of its pass` and `Skip whole stands of plants a half face cannot see`.
2. **Blur over four frames.** The same passes with the same shaders are drawn into a second image, and the two are exchanged when all is done. Water and puddles read the cube directly and are not delayed. `filter.patch`.
3. **Idle far shadows.** The vertex shader folds a disc away when all of it is faded out. `discs.patch`.

The last two share one commit. To drop one alone, run `git apply -R report/filter.patch` or `git apply -R report/discs.patch`. Both were checked to apply on the last code commit.

## Cost

- **Processor:** the reflection and the tree pool together took 2.5 ms a frame before and 2.4 to 2.5 ms after, on the slow machine used here. The reflection alone rose by about 0.1 ms and the tree pool fell by as much.
- **Data sent:** 1 to 8 KB more a frame.
- **Memory:** about 4 MB more for the second blurred image on High and about 17 MB on Ultra. The plant lists take about 2 to 3 MB in place of 0.7 MB. These are worked out from sizes, not measured.
- **Programs:** none added. The forest has 214 before and after. The far shadow shader has a few more lines per vertex, the same in every landscape.
- **Age:** the car paint and the mirrors take over a new cube three frames later, 50 ms at 60 frames a second. The cube was already 24 frames or more old. It is fixed to the world, so its directions stay right in a turn.

## How it was tested

- `bun run validate` passed on each of the three code commits. On the last: 5126 tests and 14 offline tests, no failures.
- Eleven new tests:
  - plant lists: every plant that shows is drawn once, in its place and colour, and a drive ends with the same lists as a fresh start
  - blur: the split draws exactly the passes of the whole, no frame carries more than its share, and a shown image is never drawn on
  - far shadows: the shader text is run on 1500 random shadows, and none is folded that still had any shade
- Stills of the same frame, seed and time against the start branch, 960 by 540, mean difference of 255:

| Picture | Mean |
| --- | --- |
| Forest, day, chase | 0.001 |
| Forest, day, chase, Ultra | 0.001 |
| Forest, night, rain, chase | 0.001 |
| Jungle, day, rain, cockpit | 0.011 |
| Fjord, day, chase | 0.023 |
| Fjord, day, cockpit | 0.043 |
| Alpine, night, rain, cockpit | 0.006 |
| Fjord water near the camera | 0.001 |

- Thirty frames in a row in the forest cockpit: no difference except in the three frames after each new cube, where it is 0.36 to 0.46. The largest step in the mirrors from one frame to the next is not larger than before.
- `scenes.jpg` and `crops.jpg` show before and after. The mirrors, the wet road at night, the paint and the water were looked at enlarged.
- After the last code commit, which only makes the lists faster, two scenes and the forest counts were taken again and matched. The other pictures are from the commit before it.

## Not tested

- Frame time on a real graphics card. The gain there is not known.
- The browser tests. They were left out of the commits as asked.
- A sharp turn. The thirty frames follow the road under automatic driving.
- Other seasons, sunset, snow and fog in pictures, and the other landscapes.
- A lost graphics context during the blur.

## Choices made

- The tests take about 25 minutes here, so savings 2 and 3 share a commit and have patch files.
- One pixel of the half face is the limit for a plant. Larger limits save more but thin the far woods in the mirrors.
- Lists are kept per half face. One list for a whole face changed too much and sent five times the data.
- Four frames for the blur, on Ultra too. More frames would make the mirrors older.
- Palms and stones are gathered into shared draws in the reflection, so their sway and grain there can differ slightly from the main picture.
- The round discs are still drawn as squares. Cutting the corners would save about a sixth of their pixels but changes the far ones slightly.

## Files outside the list

- `src/game/tree-pool.ts`: a switch and a small function, so the pool can hand its plants over.
- `src/game/render-garbage.test.ts`: its stand-in renderer got the two functions the blur now calls. The limits are unchanged.
- `src/game/far-shadows.test.ts`: one test added.
- New: `src/game/mirror-trees.ts`, `src/game/mirror-filter.ts` and their tests.

## Worth a look on a real graphics card

- Frame time in the forest by day, in chase and in the cockpit, with each patch in and out.
- Whether the regular slow frame, about every 0.4 seconds, is gone.
- The mirrors in a fast bend.
- An older fault, on the start branch too: a few pixels of far road at the horizon come out as not a number in the cube, and the blur can spread them over the whole car as a glow. The software renderer shows this. All stills here were taken with a guard, on both sides, that turns such pixels black. If the car ever flashes white, this is the place to look. It was not changed, because the road shader is not in this part.
