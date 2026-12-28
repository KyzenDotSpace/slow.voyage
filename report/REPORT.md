| 25 | one fault in winter, already repaired on main (#474); a wanted new look outside the woods | stills of all seven landscapes, moving rows, winter, counts, programs, patch |
| 26 | three faults in the picture and one failing test. Two faults and the test are repaired on main, the third is repaired in this branch | stills, parked stills, moving rows, winter and autumn, both hand merges, counts, programs, long steps, patch |
| 27 | clean | stills, moving rows, winter and autumn, counts, programs, patch |
| 28 | clean | stills, moving rows, winter and autumn, counts, programs, patch |

# A look at four savings, before and after they went live

**To take over: one commit, "Winter bushes reach the ground again".** It stands on main (215c90c). See fault 4.

Before is `land/24-long-drive` (9a19ea7). After is `land/28-lean-shafts` (4d5dab7). All pictures come from the software renderer at 1280 by 720. They show the same frame, seed and time of day. Differences are on a scale of 0 to 255.



## What was wrong

All four belong to step 26 (`land/26-lean-forest`). One more, in step 25, is repaired on main already: low hills in the highlands lost their brown patches in winter. See "Winter and autumn".

1. **Round black stubs under near crowns.** The step gives near crown layers a leafy rim. The picture of a layer also holds dark bark, and that was cut on a plain circle with it. Below many crowns hung a smooth, black, rounded stub. Before, the bark reached lower and frayed. It shows when you flip, most of all in the cockpit: one block differed by 93. See `bark-repair.jpg`.
2. **Dark fronds on plants beside the road.** The step draws a thinned copy of each small plant into the shadow map. The copy has fewer, larger, moved leaves, and they shaded the lit leaves of the plant itself. One fern beside the road lost half a bright frond, with a block of 35. The message of the step says that every plant keeps its shape and colour. See `fern-repair.jpg`.
3. **A test of land/24 failed.** `long-drive.test.ts` looks at the meadow of a tunnel tile. Step 26 builds that meadow from rows, and the test still looked for one mesh. So `land/26-lean-forest` to `land/28-lean-shafts` cannot pass the full check. The game itself does the right thing.
4. **A gap of snow under winter bushes. Still live.** The step cuts a ragged hem into the foot of one bush picture of the forest, so that short summer bushes do not end in a straight line. In winter the forest draws tall bushes from the same picture, whole and down to the ground. The hem took their lowest leaves away, and the snow behind shows through. It is there at high and at low, by day and at dusk. One block differed by 71. In summer and autumn nobody sees it, because those bushes have their own shapes. See `winter-bush-repair.jpg`.

**State now.** Repairs 1 to 3 are part of the forest step on main (698d8f79), letter for letter as I wrote them. Fault 4 was found later, in the live steps, and this branch holds its repair. The live steps have the same code as the ones I looked at, apart from these repairs. Only the picture quality control of land/24 is not on main. So the results below hold for main as well.

## What changed

1. `src/game/foliage.ts`: the leafy rim now counts for leaves only. Bark has the ragged rim of land/24 again. No new program, setting or texture read.
2. `src/game/boulders.ts`, `src/game/lean-plants.ts`: plants cast the light shape they cast in land/24. Rocks have no light shape and keep the coarse copy of the step.
3. `src/game/roaming-meadow.test.ts`: the test for the hand merges. `src/game/long-drive.test.ts`: the same text as on `land/26-forest`.
4. `src/game/foliage.ts`: no hem is painted in winter. Summer and autumn keep it. New test in `src/game/foliage-pictures.test.ts`: "a winter bush shows its whole picture down to the ground, and only summer and autumn cut a hem". It fails without the repair.

The first three are on main. The fourth is the commit of this branch. Nothing else in the steps was touched.

## Cost

- Repair 1: the ragged rim is worked out only on rim pixels that are not leaves. That is a few sums on very few pixels.
- Repair 2: triangles in the shadow copies of all plants that stand around the car, seen or not: forest 3.86 to 4.38 million, jungle 0.38 to 0.36 million. land/24 had the same 4.38 and 0.36. Only the part near the car is drawn: about 0.1 million triangles more in a forest frame of 3.3 to 3.7 million, and none in the jungle. The step still saves about 38 percent of the triangles in the forest. A finer copy was tried at half and a quarter of the size. It did not help, because the copy is cut from another shape than the light one.
- Repair 4: one comparison when the pictures of the trees are painted, nothing in a frame. No shader changed. Winter bushes shade the pixels at their foot again, as they did before step 26.
- None of the repairs costs time on the processor while driving. Repair 2 builds fewer shapes at the start.

## Pictures

### Forest and jungle, land/24 against land/28

Look: at normal size the pairs look the same when flipped, except for the two faults. The woods are as dark and as dense as before.

| Place                   | High: mean | High: largest block | Ultra: mean | Ultra: largest block |
| ----------------------- | ---------- | ------------------- | ----------- | -------------------- |
| forest, day, chase      | 1.072      | 32.50 at 1216,528   | 1.000       | 40.34 at 1216,528    |
| forest, day, cockpit    | 0.869      | 10.12 at 16,160     | 0.902       | 12.08 at 16,160      |
| forest, night, chase    | 0.273      | 5.22 at 912,48      | 0.240       | 4.97 at 912,48       |
| forest, night, cockpit  | 0.492      | 8.97 at 784,416     | 0.535       | 7.28 at 736,320      |
| forest, rain, chase     | 0.501      | 55.19 at 832,16     | 0.522       | 51.70 at 832,16      |
| forest, rain, cockpit   | 0.496      | 20.55 at 16,112     | 0.562       | 20.93 at 16,112      |
| forest, sunset, chase   | 0.522      | 22.40 at 224,272    | 0.523       | 23.47 at 224,272     |
| forest, sunset, cockpit | 0.608      | 31.32 at 112,160    | 0.667       | 31.89 at 112,160     |
| jungle, day, chase      | 0.935      | 20.70 at 1216,32    | 0.871       | 21.91 at 944,368     |
| jungle, day, cockpit    | 1.002      | 11.55 at 400,176    | 1.018       | 10.48 at 784,192     |
| jungle, night, chase    | 0.397      | 7.03 at 576,256     | 0.321       | 8.03 at 576,256      |
| jungle, night, cockpit  | 0.582      | 9.67 at 912,416     | 0.605       | 10.54 at 928,416     |
| jungle, rain, chase     | 0.504      | 30.68 at 368,64     | 0.480       | 29.62 at 368,64      |
| jungle, rain, cockpit   | 0.541      | 17.49 at 336,304    | 0.601       | 17.39 at 160,160     |
| jungle, sunset, chase   | 0.631      | 12.65 at 304,16     | 0.570       | 13.84 at 944,16      |
| jungle, sunset, cockpit | 0.465      | 9.76 at 448,192     | 0.503       | 11.04 at 448,192     |

What the largest blocks are:

- Forest day chase, 1216,528: the dark frond, fault 2.
- Forest rain chase, 832,16 and jungle rain chase, 368,64: loose leaves beside a trunk are gone or stand elsewhere. That is the closed leafy rim that step 26 wants. It does not catch the eye at normal size.
- Forest sunset cockpit, 112,160: the bark stub, fault 1.
- A walking person is at another point of the stride. That comes from the moment the model is loaded, not from a step.

### Parked cars, land/24 against the repaired land/28

The car stands still, so there is no motion blur to hide anything. `stills-parked.jpg`.

| Place                   | Mean  | Largest block, land/28 | Largest block, repaired |
| ----------------------- | ----- | ---------------------- | ----------------------- |
| forest, day, chase      | 0.494 | 29.5                   | 10.3                    |
| forest, day, cockpit    | 0.433 | 93.1                   | 25.8                    |
| forest, sunset, chase   | 0.206 | 9.5                    | 6.9                     |
| forest, sunset, cockpit | 0.153 | 9.1                    | 6.1                     |
| forest, rain, chase     | 0.178 | 4.1                    | 4.3                     |
| jungle, day, chase      | 0.414 | 11.6                   | 9.6                     |
| jungle, day, cockpit    | 0.282 | 12.6                   | 11.9                    |
| jungle, sunset, chase   | 0.280 | 15.0                   | 15.0                    |
| jungle, sunset, cockpit | 0.195 | 3.1                    | 3.1                     |
| jungle, rain, chase     | 0.590 | 37.0                   | 37.0                    |
| jungle, rain, cockpit   | 3.887 | 176.6                  | 176.6                   |

The last line is not a fault. The mirrors of the car still show the sunset of the still before. My stand draws only six frames for a still and the mirror needs 24 for a full round. Drawn for a full round, land/24 and land/28 have the same mirrors.

### The other five landscapes

| Place                   | High: mean | High: largest block | Ultra: mean | Ultra: largest block |
| ----------------------- | ---------- | ------------------- | ----------- | -------------------- |
| alpine, day, chase      | 1.101      | 37.21 at 576,160    | 1.103       | 34.85 at 320,128     |
| alpine, day, cockpit    | 1.060      | 30.67 at 464,240    | 1.106       | 29.77 at 464,240     |
| canyon, day, chase      | 1.213      | 77.40 at 288,240    | 1.168       | 68.96 at 1072,304    |
| canyon, day, cockpit    | 1.297      | 67.24 at 208,352    | 1.346       | 60.75 at 208,352     |
| desert, day, chase      | 1.861      | 70.51 at 512,240    | 1.718       | 62.11 at 64,272      |
| desert, day, cockpit    | 1.496      | 54.49 at 496,336    | 1.451       | 53.38 at 256,272     |
| fjord, day, chase       | 1.181      | 25.01 at 1104,192   | 1.150       | 26.33 at 1104,192    |
| fjord, day, cockpit     | 1.229      | 25.99 at 1264,208   | 1.262       | 27.10 at 1264,208    |
| highlands, day, chase   | 0.879      | 12.13 at 1168,96    | 0.859       | 11.66 at 1168,96     |
| highlands, day, cockpit | 0.956      | 16.04 at 0,320      | 1.002       | 15.62 at 0,320       |

These look different on purpose, and all of it comes from step 25. Far rock has ribs and ledges in alpine, fjord, highlands, canyon and desert, and dry plants in canyon and desert are pale at noon. **Please look at this yourself:** the message of the step names the rock behind falls and the pale plants, but for far mountains only a shorter shader. In alpine at high the random numbers stood elsewhere, so small moving things differ. The place is the same.

### Sixty frames in a row at 100 km/h

The row starts at 1,007 m and crosses the origin step at 1,024 m. Both builds stand at the same places. `row-forest.jpg`, `row-jungle.jpg`.

|                                       | Forest, land/28 | Forest, bark repaired | Jungle, land/28 | Jungle, bark repaired |
| ------------------------------------- | --------------- | --------------------- | --------------- | --------------------- |
| Mean difference, median of the frames | 0.578           | 0.560                 | 1.008           | 0.938                 |
| Largest block                         | 46.2            | 46.2                  | 56.8            | 54.2                  |
| Flashing, before and after            | 1.441, 1.442    | 1.441, 1.442          | 1.960, 1.957    | 1.960, 1.960          |

Flashing is the light that comes and goes within one frame. It did not grow. Nothing appears or jumps at the origin step, and the sharpness does not drop there. The largest blocks that are left are sky between leaves at the rim of a near crown. The rows were not drawn again after repair 2. Its own five frames at 500 m were: the fern went from 34.9 to less than 5, and the mean difference fell by 12 percent in the forest and 3 percent in the jungle.

## Moving pictures of the live steps

Sixty frames in a row at 100 km/h, 960 by 540, high, from 2,039 to 2,066 m. Before is main without the four steps (90d97a91), after is main with them (3504d2b2). Both stand at the same place in every frame. `moving-rows.jpg`, `moving-far-rock.jpg`.

| Row                      | Mean difference, median of the frames | Largest block | Flashing before | Flashing after |
| ------------------------ | ------------------------------------- | ------------- | --------------- | -------------- |
| alpine, day              | 2.496                                 | 56.4          | 1.298           | 1.351          |
| fjord, day               | 2.033                                 | 55.2          | 1.221           | 1.213          |
| highlands, day           | 0.920                                 | 32.9          | 1.041           | 1.048          |
| canyon, day              | 2.326                                 | 92.1          | 1.373           | 1.354          |
| desert, day              | 2.214                                 | 91.3          | 1.475           | 1.433          |
| forest, night, main beam | 0.195                                 | 8.6           | 0.318           | 0.316          |
| forest, rain             | 0.351                                 | 19.1          | 1.328           | 1.327          |
| jungle, night, main beam | 0.212                                 | 9.6           | 0.430           | 0.428          |
| jungle, rain             | 0.458                                 | 30.4          | 1.637           | 1.639          |

To find crawling lines I followed pieces of far rock through the row, took the motion of the camera out, and measured what still changes from one frame to the next, as a share of the contrast of the piece:

| Far rock              | Before | After |
| --------------------- | ------ | ----- |
| alpine, peak ahead    | 6.5%   | 7.3%  |
| alpine, left wall     | 5.6%   | 5.5%  |
| fjord, right mountain | 15.4%  | 10.2% |
| fjord, left mountain  | 20.7%  | 12.7% |
| highlands, right peak | 5.2%   | 5.7%  |
| highlands, left ridge | 5.9%   | 6.2%  |
| canyon, tower         | 5.4%   | 5.7%  |
| canyon, far mesa      | 11.5%  | 11.8% |
| desert, left rock     | 4.8%   | 5.0%  |

**No fault found.**

- **Flicker and crawling lines:** none. The fjord is much calmer than before: the thin white stripes and a checkerboard on the left mountain are gone. Elsewhere the rock has more detail and moves as calmly as before.
- **Detail that pops in:** none in any row. All added flashing sits at a pole, a bush or a tree that passes in front of something that is now lighter, or at a walker with another stride.
- **Seams between near and far rock, hard edge of the far shader:** none seen. The straight upright edges in the far mesa of the canyon are lit ribs beside shaded hollows, and they keep their place.
- **Forest and jungle:** the same picture at night and in rain, as dark and as dense as before. The bark under near crowns frays as before, so the repair works in the live step. The largest block in the jungle is the closed leafy rim of a near crown, which step 26 wants.

Small things, not repaired:

- Alpine: specks of snow one pixel wide on the steep left wall. They show only at five times the size.
- Canyon: warm orange patches on the shaded side of the big tower. They look like light where there is little. This is taste, please look.

## Winter and autumn

Stills by day and at dusk, chase and cockpit, high and low, 90d97a91 against 3504d2b2. `stills-snow.jpg`, `stills-forest-seasons.jpg`.

| Still                                  | Mean  | Largest block | Mean, repaired | Largest block, repaired |
| -------------------------------------- | ----- | ------------- | -------------- | ----------------------- |
| alpine, winter, day, chase, high       | 3.026 | 105.14        | not touched    | not touched             |
| alpine, winter, day, chase, low        | 3.218 | 106.14        | not touched    | not touched             |
| alpine, winter, day, cockpit, high     | 1.736 | 64.64         | not touched    | not touched             |
| alpine, winter, day, cockpit, low      | 1.727 | 57.89         | not touched    | not touched             |
| alpine, winter, dusk, chase, high      | 0.766 | 34.29         | not touched    | not touched             |
| alpine, winter, dusk, chase, low       | 0.527 | 38.88         | not touched    | not touched             |
| alpine, winter, dusk, cockpit, high    | 0.571 | 49.83         | not touched    | not touched             |
| alpine, winter, dusk, cockpit, low     | 0.284 | 55.47         | not touched    | not touched             |
| forest, autumn, day, chase, high       | 0.502 | 10.55         | 0.502          | 10.55                   |
| forest, autumn, day, chase, low        | 0.117 | 10.96         | 0.118          | 10.96                   |
| forest, autumn, day, cockpit, high     | 0.436 | 25.77         | 0.436          | 25.77                   |
| forest, autumn, day, cockpit, low      | 0.079 | 13.11         | 0.080          | 13.11                   |
| forest, autumn, dusk, chase, high      | 0.218 | 9.51          | 0.218          | 9.51                    |
| forest, autumn, dusk, chase, low       | 0.080 | 10.42         | 0.081          | 10.42                   |
| forest, autumn, dusk, cockpit, high    | 0.603 | 8.93          | 0.603          | 8.93                    |
| forest, autumn, dusk, cockpit, low     | 0.052 | 9.96          | 0.052          | 9.96                    |
| forest, winter, day, chase, high       | 0.602 | 26.59         | 0.449          | 11.48                   |
| forest, winter, day, chase, low        | 0.289 | 65.40         | 0.087          | 15.36                   |
| forest, winter, day, cockpit, high     | 0.488 | 32.38         | 0.379          | 21.13                   |
| forest, winter, day, cockpit, low      | 0.134 | 23.33         | 0.058          | 13.22                   |
| forest, winter, dusk, chase, high      | 0.421 | 38.23         | 0.259          | 11.73                   |
| forest, winter, dusk, chase, low       | 0.105 | 15.64         | 0.061          | 10.39                   |
| forest, winter, dusk, cockpit, high    | 1.816 | 70.81         | 1.710          | 9.51                    |
| forest, winter, dusk, cockpit, low     | 0.064 | 11.92         | 0.042          | 11.91                   |
| highlands, winter, day, chase, high    | 2.496 | 61.17         | not touched    | not touched             |
| highlands, winter, day, chase, low     | 0.857 | 67.58         | not touched    | not touched             |
| highlands, winter, day, cockpit, high  | 1.805 | 67.11         | not touched    | not touched             |
| highlands, winter, day, cockpit, low   | 0.518 | 56.19         | not touched    | not touched             |
| highlands, winter, dusk, chase, high   | 2.962 | 85.07         | not touched    | not touched             |
| highlands, winter, dusk, chase, low    | 0.869 | 78.71         | not touched    | not touched             |
| highlands, winter, dusk, cockpit, high | 3.373 | 80.67         | not touched    | not touched             |
| highlands, winter, dusk, cockpit, low  | 0.579 | 70.30         | not touched    | not touched             |

- **Alpine and highlands, winter:** clean near the car. The far mountains have real ledges and gullies of snow instead of smooth stripes and blots. This is the wanted new look, and it is good in dusk light too.
- **Low hills in the highlands:** the hills behind the road lose their brown patches after step 25 and turn evenly white. That was a fault of step 25. It is repaired on main already (#474, 91ab893): today's main shows the patches again. See `winter-hills.jpg`.
- **Forest, winter:** fault 4. With the repair the stills are as close as those of the other seasons.
- **Forest, autumn:** clean. The red and golden bushes and the crowns are the same.
- The dusk cockpit in the forest has a mean of 1.7 to 1.8 at high, because the whole picture is about 2 percent brighter. That is the light meter of the camera, which was still moving after the still before. From a fresh start at the same place the mean is 0.28 and the brightness differs by 0.1. Not a fault.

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

| Place                 | Step        | Draws | Triangles, millions | Shaded pixels, thousands | Texture reads, thousands | Programs | Passes | Bytes written, MB |
| --------------------- | ----------- | ----- | ------------------- | ------------------------ | ------------------------ | -------- | ------ | ----------------- |
| forest 2000 m chase   | 24          | 333   | 5.34                | 198                      | 5243                     | 153      | 15     | 9.2               |
| forest 2000 m chase   | 25          | 333   | 5.34                | 198                      | 2892                     | 154      | 15     | 9.2               |
| forest 2000 m chase   | 26          | 355   | 3.28                | 227                      | 2377                     | 155      | 15     | 9.2               |
| forest 2000 m chase   | 27          | 355   | 3.28                | 227                      | 2377                     | 157      | 15     | 9.2               |
| forest 2000 m chase   | 28          | 356   | 3.28                | 227                      | 2377                     | 158      | 16     | 9.3               |
| forest 2000 m chase   | 28 repaired | 356   | 3.37                | 227                      | 2377                     | 158      | 16     | 9.3               |
| forest 2000 m cockpit | 24          | 366   | 5.31                | 216                      | 2762                     | 153      | 15     | 9.2               |
| forest 2000 m cockpit | 25          | 366   | 5.31                | 216                      | 2311                     | 154      | 15     | 9.2               |
| forest 2000 m cockpit | 26          | 389   | 3.15                | 236                      | 1820                     | 155      | 15     | 9.2               |
| forest 2000 m cockpit | 27          | 389   | 3.15                | 236                      | 1820                     | 157      | 15     | 9.2               |
| forest 2000 m cockpit | 28          | 390   | 3.15                | 236                      | 1820                     | 158      | 16     | 9.3               |
| forest 2000 m cockpit | 28 repaired | 390   | 3.25                | 236                      | 1820                     | 158      | 16     | 9.3               |
| forest 3500 m chase   | 24          | 372   | 6.08                | 231                      | 5917                     | 178      | 15     | 9.2               |
| forest 3500 m chase   | 25          | 372   | 6.08                | 231                      | 3689                     | 179      | 15     | 9.2               |
| forest 3500 m chase   | 26          | 393   | 3.68                | 253                      | 3066                     | 180      | 15     | 9.2               |
| forest 3500 m chase   | 27          | 393   | 3.68                | 253                      | 3066                     | 182      | 15     | 9.2               |
| forest 3500 m chase   | 28          | 394   | 3.68                | 253                      | 3066                     | 183      | 16     | 9.3               |
| forest 3500 m chase   | 28 repaired | 394   | 3.79                | 253                      | 3066                     | 183      | 16     | 9.3               |
| forest 3500 m cockpit | 24          | 417   | 6.11                | 236                      | 3091                     | 216      | 15     | 9.2               |
| forest 3500 m cockpit | 25          | 417   | 6.11                | 235                      | 2625                     | 217      | 15     | 9.2               |
| forest 3500 m cockpit | 26          | 438   | 3.59                | 250                      | 2147                     | 218      | 15     | 9.2               |
| forest 3500 m cockpit | 27          | 438   | 3.59                | 250                      | 2147                     | 220      | 15     | 9.2               |
| forest 3500 m cockpit | 28          | 439   | 3.59                | 250                      | 2149                     | 221      | 16     | 9.3               |
| forest 3500 m cockpit | 28 repaired | 439   | 3.70                | 250                      | 2147                     | 221      | 16     | 9.3               |
| jungle 2000 m chase   | 24          | 363   | 4.20                | 210                      | 5128                     | 153      | 15     | 9.2               |
| jungle 2000 m chase   | 25          | 364   | 4.21                | 210                      | 2724                     | 154      | 15     | 9.2               |
| jungle 2000 m chase   | 26          | 386   | 2.63                | 230                      | 2047                     | 155      | 15     | 9.2               |
| jungle 2000 m chase   | 27          | 386   | 2.63                | 230                      | 2047                     | 157      | 15     | 9.2               |
| jungle 2000 m chase   | 28          | 387   | 2.63                | 230                      | 2047                     | 158      | 16     | 9.3               |
| jungle 2000 m chase   | 28 repaired | 387   | 2.63                | 230                      | 2047                     | 158      | 16     | 9.3               |
| jungle 2000 m cockpit | 24          | 390   | 4.20                | 218                      | 2665                     | 153      | 15     | 9.2               |
| jungle 2000 m cockpit | 25          | 391   | 4.20                | 218                      | 2222                     | 154      | 15     | 9.2               |
| jungle 2000 m cockpit | 26          | 411   | 2.54                | 233                      | 1753                     | 155      | 15     | 9.2               |
| jungle 2000 m cockpit | 27          | 411   | 2.54                | 233                      | 1753                     | 157      | 15     | 9.2               |
| jungle 2000 m cockpit | 28          | 412   | 2.54                | 233                      | 1753                     | 158      | 16     | 9.3               |
| jungle 2000 m cockpit | 28 repaired | 412   | 2.53                | 233                      | 1753                     | 158      | 16     | 9.3               |
| jungle 3500 m chase   | 24          | 358   | 3.88                | 222                      | 5345                     | 178      | 15     | 9.2               |
| jungle 3500 m chase   | 25          | 359   | 3.89                | 222                      | 2882                     | 179      | 15     | 9.2               |
| jungle 3500 m chase   | 26          | 383   | 2.23                | 231                      | 2056                     | 180      | 15     | 9.2               |
| jungle 3500 m chase   | 27          | 383   | 2.23                | 231                      | 2056                     | 182      | 15     | 9.2               |
| jungle 3500 m chase   | 28          | 384   | 2.23                | 231                      | 2056                     | 183      | 16     | 9.3               |
| jungle 3500 m chase   | 28 repaired | 384   | 2.23                | 231                      | 2056                     | 183      | 16     | 9.3               |
| jungle 3500 m cockpit | 24          | 384   | 3.63                | 228                      | 2748                     | 216      | 15     | 9.2               |
| jungle 3500 m cockpit | 25          | 385   | 3.64                | 228                      | 2283                     | 217      | 15     | 9.2               |
| jungle 3500 m cockpit | 26          | 410   | 2.14                | 240                      | 1718                     | 218      | 15     | 9.2               |
| jungle 3500 m cockpit | 27          | 410   | 2.14                | 240                      | 1718                     | 220      | 15     | 9.2               |
| jungle 3500 m cockpit | 28          | 411   | 2.14                | 240                      | 1718                     | 221      | 16     | 9.3               |
| jungle 3500 m cockpit | 28 repaired | 411   | 2.13                | 240                      | 1718                     | 221      | 16     | 9.3               |
| alpine 2000 m chase   | 24          | 287   | 2.14                | 194                      | 6159                     | 154      | 15     | 9.2               |
| alpine 2000 m chase   | 25          | 290   | 2.15                | 194                      | 3542                     | 156      | 15     | 9.2               |
| alpine 2000 m chase   | 26          | 302   | 1.42                | 174                      | 2733                     | 157      | 15     | 9.2               |
| alpine 2000 m chase   | 27          | 302   | 1.42                | 174                      | 2733                     | 159      | 15     | 9.2               |
| alpine 2000 m chase   | 28          | 303   | 1.42                | 174                      | 2733                     | 160      | 16     | 9.3               |
| alpine 2000 m cockpit | 24          | 317   | 2.13                | 211                      | 3169                     | 154      | 15     | 9.2               |
| alpine 2000 m cockpit | 25          | 320   | 2.14                | 210                      | 2661                     | 156      | 15     | 9.2               |
| alpine 2000 m cockpit | 26          | 330   | 1.34                | 202                      | 2093                     | 157      | 15     | 9.2               |
| alpine 2000 m cockpit | 27          | 330   | 1.34                | 202                      | 2093                     | 159      | 15     | 9.2               |
| alpine 2000 m cockpit | 28          | 331   | 1.34                | 202                      | 2093                     | 160      | 16     | 9.3               |
| alpine 3500 m chase   | 24          | 349   | 2.36                | 205                      | 5949                     | 179      | 15     | 9.2               |
| alpine 3500 m chase   | 25          | 354   | 2.38                | 202                      | 3580                     | 181      | 15     | 9.2               |
| alpine 3500 m chase   | 26          | 367   | 1.43                | 201                      | 2832                     | 182      | 15     | 9.2               |
| alpine 3500 m chase   | 27          | 367   | 1.43                | 201                      | 2832                     | 184      | 15     | 9.2               |
| alpine 3500 m chase   | 28          | 368   | 1.43                | 201                      | 2832                     | 185      | 16     | 9.3               |
| alpine 3500 m cockpit | 24          | 376   | 2.32                | 210                      | 3252                     | 217      | 15     | 9.2               |
| alpine 3500 m cockpit | 25          | 381   | 2.33                | 209                      | 2731                     | 219      | 15     | 9.2               |
| alpine 3500 m cockpit | 26          | 393   | 1.31                | 211                      | 2222                     | 220      | 15     | 9.2               |
| alpine 3500 m cockpit | 27          | 393   | 1.31                | 211                      | 2222                     | 222      | 15     | 9.2               |
| alpine 3500 m cockpit | 28          | 394   | 1.31                | 211                      | 2222                     | 223      | 16     | 9.3               |
| fjord 2000 m chase    | 24          | 275   | 2.68                | 187                      | 6264                     | 154      | 15     | 9.2               |
| fjord 2000 m chase    | 25          | 276   | 2.68                | 187                      | 3742                     | 155      | 15     | 9.2               |
| fjord 2000 m chase    | 26          | 287   | 1.76                | 179                      | 3211                     | 156      | 15     | 9.2               |
| fjord 2000 m chase    | 27          | 287   | 1.76                | 179                      | 3211                     | 158      | 15     | 9.2               |
| fjord 2000 m chase    | 28          | 288   | 1.76                | 179                      | 3211                     | 159      | 16     | 9.3               |
| fjord 2000 m cockpit  | 24          | 302   | 2.63                | 213                      | 3590                     | 154      | 15     | 9.2               |
| fjord 2000 m cockpit  | 25          | 303   | 2.64                | 213                      | 2966                     | 155      | 15     | 9.2               |
| fjord 2000 m cockpit  | 26          | 314   | 1.67                | 210                      | 2544                     | 156      | 15     | 9.2               |
| fjord 2000 m cockpit  | 27          | 314   | 1.67                | 210                      | 2544                     | 158      | 15     | 9.2               |
| fjord 2000 m cockpit  | 28          | 315   | 1.67                | 210                      | 2544                     | 159      | 16     | 9.3               |
| fjord 3500 m chase    | 24          | 336   | 2.18                | 177                      | 5624                     | 179      | 15     | 9.2               |
| fjord 3500 m chase    | 25          | 340   | 2.20                | 175                      | 3007                     | 180      | 15     | 9.2               |
| fjord 3500 m chase    | 26          | 364   | 1.42                | 165                      | 2563                     | 181      | 15     | 9.2               |
| fjord 3500 m chase    | 27          | 364   | 1.42                | 165                      | 2563                     | 183      | 15     | 9.2               |
| fjord 3500 m chase    | 28          | 365   | 1.42                | 165                      | 2563                     | 184      | 16     | 9.3               |
| fjord 3500 m cockpit  | 24          | 365   | 2.14                | 202                      | 3167                     | 217      | 15     | 9.2               |
| fjord 3500 m cockpit  | 25          | 369   | 2.15                | 201                      | 2460                     | 218      | 15     | 9.2               |
| fjord 3500 m cockpit  | 26          | 390   | 1.33                | 196                      | 2089                     | 219      | 15     | 9.2               |
| fjord 3500 m cockpit  | 27          | 390   | 1.33                | 196                      | 2089                     | 221      | 15     | 9.2               |
| fjord 3500 m cockpit  | 28          | 391   | 1.33                | 196                      | 2089                     | 222      | 16     | 9.3               |

## Programs

Forest, jungle, alpine and fjord, 20 seconds each, then night, rain and three changes of landscape.

- Each landscape has one program more with 25, one more with 26, two more with 27 and one more with 28. Forest goes from 214 to 220.
- No program is built twice, in any build.
- Nothing is built late while driving. The large batch two seconds after the start is the same in all builds. Night and rain build nothing.
- **A change of landscape builds programs since step 25.** land/24 builds 0 or 1, the later steps 10 to 27, all in the first two frames after the change. The text of a landscape leaves out what it cannot show, so another landscape needs its own programs. The number in memory grows with each landscape visited: fjord, jungle, alpine and forest in one visit go from 215 to 266. The old picture fades over it, but on a real card this moment is worth a look.

## Longest steps on the processor

The report of the old forest batch saw the longest step grow by 11 to 14 ms in forest and jungle. I measured the live ground step (6e0a0b6d) against the live forest step (698d8f79) with `scripts/stream-steps.ts`: 200 km/h, seven rounds, the two builds in turn, one run at a time. This machine was busy with nothing else.

Driving for 30 seconds after 5 seconds of warm-up:

|                     | Mean frame, median of seven rounds, ms | Longest frame, median of seven rounds, ms | Slowest frame that comes back in every round, ms |
| ------------------- | -------------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| forest, ground step | 13.71                                  | 28.3                                      | 22.1                                             |
| forest, forest step | 14.41                                  | 27.8                                      | 22.3                                             |
| jungle, ground step | 13.02                                  | 26.1                                      | 20.2                                             |
| jungle, forest step | 14.38                                  | 33.9                                      | 21.4                                             |

The first three seconds after the start, without a warm-up:

|                     | Longest frame, median of seven rounds, ms | Range of the rounds, ms |
| ------------------- | ----------------------------------------- | ----------------------- |
| forest, ground step | 78.7                                      | 71.7 to 92.2            |
| forest, forest step | 86.2                                      | 79.0 to 95.1            |
| jungle, ground step | 90.0                                      | 68.3 to 97.9            |
| jungle, forest step | 75.5                                      | 65.4 to 127.0           |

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

25, 27 and 28 also apply on top of the repairs. 26 does not, because the repairs change code of that step. Types and format are clean for each patched tree. The full unit tests were not run on the patched trees. The tests of the touched parts pass: `post-lean` without 27 (10), `stream-proof` without 25 and without 26 (8 each).

The patches do not fit the main of today (9fff690). Later work changed the same files. I tried to turn each of the four commits back there, and every one of them has conflicts.

## Tests

- Full check with repair 4 on main (215c90c): lint, yaml, types, 5,667 unit tests and both sets of offline tests (14 and 12) pass at the first try.
- Full check with the hand merge test and the mended tunnel test, on `land/28-lean-shafts`: lint, yaml, types, 5,488 unit tests and 14 offline tests pass.
- Full check with repair 1: 5,487 unit tests pass and one fails, `far-shores.test.ts`, "a long drive changes far shores in small parts, and a house that stays is always there once". This is not from the savings. The test fails now and then on `land/24` too: 9 of 48 runs there, and 11 of 52 with the repairs. The far shores work against a clock of 1.5 ms, so a slow machine changes what the test sees. **It can stop any full check by chance.** It was not changed here.
- Repair 2 never got its own full check here. Its tests and those of `boulders` pass (29), and it is part of the live step.
- Each new test fails when its repair is taken out.
- Browser tests with the software renderer, on main with repair 4, so with all four steps: 15 pass, 0 fail, 213 s. They were not run on the old land/28 alone, because my copy of it lies in a folder whose name is too long for the browser.

## Not tested

- No frame rate and no time on a graphics card. This machine has none.
- Shadow map reads of the light shafts and the cost of the last picture pass were not counted.
- Phones. The low level only in winter and autumn. Winter in the fjord, and the jungle has no winter leaves.
- The full check of land/25 to 28. Another session runs it.

## Choices

- The clocks of people, animals and the grain are set to the same value before each picture. Otherwise loading times decide where they stand.
- The repairs were taken over on main while they were still in their check. I stopped my commits then.
- Repair 4: I first let the hem hang only below the old edge. That helped only half, because the winter shapes use the lowest part of the picture too. No hem in winter gives the old picture back.
- Repair 2 goes back to the shape of land/24 instead of a finer copy, because only that gives the same picture.
- The closed leafy rim of near crowns was left as it is. It is what step 26 wants, and the crowns are as dense as before.

## Files

The task names no own files. Changed in this branch: `src/game/foliage.ts` and `src/game/foliage-pictures.test.ts`. Taken over on main before: `src/game/foliage.ts`, `src/game/boulders.ts`, `src/game/lean-plants.ts` and the tests `foliage.test.ts`, `lean-plants.test.ts`, `roaming-meadow.test.ts`, `long-drive.test.ts`.

## Worth a look on a real graphics card

1. The first second after a change of landscape, because of the new programs.
2. Near crowns in wind at 100 km/h: the bark edge and the leafy rim.
3. The time of the shadow pass in the forest, with and without repair 2.
4. Far mountains and dry plants of step 25: is the new look wanted?
5. The first depth pass of near leaves, in the forest and on a phone.
