| 19 | clean, but old browsers no longer start, see the first point below | 70 still pairs, 82 close-up pairs, 61 texture files, model places and shapes, letters of the fonts, 16 starts |
| 20 | clean | stills at night and in rain, high beam from outside and from the cockpit, day and night |
| 21 | clean | three rows of 60 frames, forest, jungle and fjord |
| 22 | clean | the level and the picture scale over 25 to 75 simulated seconds at six loads |
| 23 | clean, by pictures and by reading the code, the extension itself did not run here | cars and people close up by day and at night, every flat value in the code |

# Look at the stack of five steps

No picture and no drive shows a fault that comes from the stack. One point about old browsers needs a decision by the owner.

While this check ran, steps 19, 20, 21 and 23 landed on main as 31755cc, c91e7dc, 7f22d16 and e5decba. Step 22 had not landed at the end. The check compared step 18, 78095de, with land/23-corner, fbe1a7c. What else is on main now, such as 8d11639, was not looked at. The point about old browsers is therefore on main already.

## What was found

- Step 19, for the owner to decide: a browser that cannot read AVIF pictures no longer starts the game. The build before used WebP. A start was run in which every AVIF file was unreadable. The page stops at "The renderer could not prepare the road. Reload to try again.", and a reload cannot help. See no-avif.jpg. The commit of step 19 names this limit on purpose: Chrome 91, Firefox 89 and Safari 16.4 are the oldest that work. So it is a choice and not a slip, but the message on the page does not tell the player to update the browser. The files are `src/game/scenes/*.ts`, `src/game/foliage.ts`, `src/game/rock.ts` and `src/game/vehicle-finish.ts`. No real old browser was at hand.
- Step 19 moves three plants a little. `models/plants/bush.glb` in the fjord sits 8 to 11 cm lower. `models/plants/shrub-wide.glb` in the jungle sits 9 to 14 cm lower. `models/plants/stump.glb` in the forest moves by up to 5 cm. None of them floats. See bush-fjord.jpg and bush-jungle.jpg. This is a note, not a fault.
- Step 21 repairs a fault that is live now. At each move of the origin, every 1,024 m, the old build loses its motion blur for one frame. The new build does not. See row-forest.jpg, row-jungle.jpg and row-fjord.jpg, first row: before on the left, after on the right.
- An old fault, not from the stack: the fjord in rain, chase camera, shows a white glare with black specks on the far water. Both builds draw it, with 4,207 black pixels each. `src/game/water.ts` is the same in both. See fjord-rain-old-glare.jpg. Look at it on a real graphics card.

## The automatic level, step 22

The frame time was simulated, the level was not chosen by hand, forest on ultra. The first seconds are the same in both builds because the judge waits while files load ahead, about 10 seconds here.

| load | before | after |
| --- | --- | --- |
| steady 60 a second | stays at ultra, full size | same |
| 30 a second, battery | stays at ultra, full size | same |
| 26 ms at full size | 0.78 at 12 s, 0.88 at 39 s, 0.76 at 42 s, 18 to 22 ms | 0.70 at 12 s and then still, 16.8 ms |
| 45 ms at full size, begins only after the check at the start | 0.75, 0.70, then high at 18 s, 16.7 ms at 33 s | 0.70 at 12 s at 25.7 ms, high at 43 s, 16.7 ms at 56 s |
| 10 s of another program after 20 good seconds | drops to 0.75 for 3 s | does not change |
| 45 ms, seen by the check at the start | starts on high, 0.77 at 12 s, 0.71 at 15 s, 0.81 at 42 s, 17 to 20 ms | starts on high, 0.70 at 12 s and then still, 16.8 ms |

The new build settles once and does not go up and down in turns. On a very slow card whose load the start probe did not see, the new build stays at about 39 frames a second for 31 seconds before it takes high. The old build took 6 seconds. The code waits 30 seconds there on purpose. When the check at the start sees the load, as it should on a real machine, both builds begin on high and this wait does not happen.

## Two drives with everything on

Forest by day and jungle at night in rain, 1280 by 720, the same clock and seed in both builds. Another car from the front, from the rear and with brake and turn lamps, a person close up, high beam from outside and from the cockpit, and a crash. See drives.jpg.

- Lamps, glow, reflections on the wet road, paint, glass, number plates and people look the same.
- The crash is the same to the last digit. Forest: one hit on a tree, one dent, right head lamp broken, left at 0.12, windscreen 0.79, engine 0.61, steam, dirt and cracked glass in both. Jungle: one light hit on a rock, no damage in both. The severe crash is therefore only seen by day.
- No page error in any of the four drives.
- Step 23 asks the browser for the WEBGL_provoking_vertex extension. The software renderer does not offer it, so that call did nothing in these pictures. The code was read instead. The game has two flat values. `trafficTone` in `src/game/traffic-look.ts` comes from the draw number, so it is one value for a whole car. `vCastTone` in `src/game/cast.ts` comes from the part number: 3,400 triangles of the people were counted and none has two part numbers. A flat value that is equal in all three corners cannot change with the choice of corner. The gain in time needs a real card.

| picture | mean | largest block | at |
| --- | --- | --- | --- |
| forest-day-car-brake-turn | 0.271 | 3.09 | 1024,352 |
| forest-day-car-brake-turn-2 | 0.267 | 4.49 | 1232,512 |
| forest-day-car-front | 0.336 | 3.92 | 112,400 |
| forest-day-car-rear | 0.253 | 4.49 | 288,48 |
| forest-day-crash-debris | 0.330 | 3.73 | 912,0 |
| forest-day-crash-front | 0.403 | 9.92 | 784,224 |
| forest-day-crash-hit | 0.298 | 5.66 | 624,384 |
| forest-day-high-beam | 0.242 | 3.48 | 608,368 |
| forest-day-high-beam-cockpit | 0.080 | 2.94 | 752,304 |
| forest-day-person | 0.255 | 3.33 | 96,16 |
| forest-day-road | 0.290 | 2.82 | 0,656 |
| jungle-night-rain-car-brake-turn | 0.013 | 0.36 | 64,64 |
| jungle-night-rain-car-brake-turn-2 | 0.014 | 0.22 | 528,80 |
| jungle-night-rain-car-front | 0.016 | 0.45 | 656,624 |
| jungle-night-rain-car-rear | 0.014 | 0.34 | 288,0 |
| jungle-night-rain-crash-debris | 0.038 | 2.71 | 720,432 |
| jungle-night-rain-crash-front | 0.021 | 1.51 | 768,32 |
| jungle-night-rain-crash-hit | 0.040 | 2.51 | 752,432 |
| jungle-night-rain-high-beam | 0.035 | 2.26 | 704,240 |
| jungle-night-rain-high-beam-cockpit | 0.027 | 4.18 | 736,304 |
| jungle-night-rain-person | 0.031 | 1.18 | 560,224 |
| jungle-night-rain-road | 0.033 | 2.33 | 560,208 |

## Close-ups

82 pairs, 960 by 540, a free camera beside road, rock, bark, leaves, crown, car paint, lamp, sign, person and other cars. All seven landscapes in summer, and forest, alpine and fjord in winter for four subjects. See the close sheets. Every pair was looked at and the largest blocks were enlarged. They are soft edges of shadows and leaves. There are no blocks, bands, wrong colours or hard edges.
In alpine, fjord, highlands and canyon the pictures named bark, and outside the forest and jungle those named crown, show mostly ground or sky. Bark near the camera is well seen in the forest, the jungle and the desert. Leaves are well seen in all seven.

One pair, jungle-summer-rock, has a block of 57.85. The free camera stood beside a plant that the game had sorted as far away. Such plants use a simplified copy made at run time, and the copy keeps other leaves than before: 529 triangles before, 519 after, 85.8 and 84.7 percent of the leaf area. The game draws these copies only beyond 45 m. A player never sees one from this near.

| picture | mean | largest block | at |
| --- | --- | --- | --- |
| alpine-summer-bark | 0.194 | 3.50 | 128,80 |
| alpine-summer-crown | 0.061 | 2.27 | 144,480 |
| alpine-summer-lamp | 0.532 | 4.33 | 352,128 |
| alpine-summer-leaves | 0.660 | 8.42 | 640,432 |
| alpine-summer-metal | 0.170 | 1.86 | 112,320 |
| alpine-summer-paint | 0.357 | 3.83 | 368,176 |
| alpine-summer-person | 0.253 | 4.12 | 736,64 |
| alpine-summer-road | 0.416 | 3.76 | 720,512 |
| alpine-summer-rock | 0.373 | 5.45 | 576,384 |
| alpine-summer-traffic | 0.241 | 1.95 | 176,80 |
| alpine-winter-bark | 0.159 | 2.92 | 368,480 |
| alpine-winter-crown | 0.149 | 1.70 | 64,512 |
| alpine-winter-leaves | 0.667 | 7.55 | 640,432 |
| alpine-winter-rock | 0.247 | 11.60 | 576,384 |
| canyon-summer-bark | 0.204 | 2.29 | 576,224 |
| canyon-summer-crown | 0.025 | 0.06 | 432,128 |
| canyon-summer-lamp | 0.422 | 6.03 | 160,272 |
| canyon-summer-leaves | 0.298 | 4.71 | 48,256 |
| canyon-summer-metal | 0.131 | 1.47 | 672,320 |
| canyon-summer-paint | 0.321 | 7.35 | 368,336 |
| canyon-summer-person | 0.312 | 4.17 | 560,320 |
| canyon-summer-road | 0.413 | 2.12 | 752,192 |
| canyon-summer-rock | 0.411 | 4.44 | 384,304 |
| canyon-summer-traffic | 0.249 | 4.28 | 768,368 |
| desert-summer-bark | 0.512 | 14.75 | 928,432 |
| desert-summer-crown | 0.000 | 0.00 | 0,0 |
| desert-summer-lamp | 0.374 | 6.85 | 144,384 |
| desert-summer-leaves | 0.117 | 4.45 | 688,512 |
| desert-summer-metal | 0.292 | 5.17 | 864,240 |
| desert-summer-paint | 0.299 | 4.62 | 256,416 |
| desert-summer-person | 0.351 | 5.03 | 512,384 |
| desert-summer-road | 0.547 | 2.58 | 144,80 |
| desert-summer-rock | 0.694 | 6.72 | 816,480 |
| desert-summer-traffic | 0.297 | 3.18 | 832,208 |
| fjord-summer-bark | 0.039 | 8.17 | 96,304 |
| fjord-summer-crown | 0.001 | 0.05 | 576,400 |
| fjord-summer-lamp | 0.383 | 3.90 | 768,240 |
| fjord-summer-leaves | 0.235 | 6.37 | 224,416 |
| fjord-summer-metal | 0.179 | 2.75 | 896,352 |
| fjord-summer-paint | 0.239 | 3.78 | 192,80 |
| fjord-summer-person | 0.553 | 3.30 | 640,96 |
| fjord-summer-road | 0.537 | 2.76 | 112,96 |
| fjord-summer-rock | 0.776 | 8.01 | 704,320 |
| fjord-summer-traffic | 0.267 | 10.24 | 880,208 |
| fjord-winter-bark | 0.038 | 2.87 | 160,512 |
| fjord-winter-crown | 0.016 | 0.04 | 176,432 |
| fjord-winter-leaves | 0.308 | 3.07 | 512,176 |
| fjord-winter-rock | 0.622 | 14.31 | 880,320 |
| forest-summer-bark | 0.507 | 6.27 | 224,208 |
| forest-summer-crown | 0.500 | 4.10 | 848,400 |
| forest-summer-lamp | 0.326 | 3.47 | 400,256 |
| forest-summer-leaves | 0.626 | 7.42 | 288,32 |
| forest-summer-metal | 0.513 | 3.96 | 576,144 |
| forest-summer-paint | 0.315 | 4.91 | 528,320 |
| forest-summer-person | 0.701 | 7.55 | 528,400 |
| forest-summer-road | 0.487 | 4.69 | 224,448 |
| forest-summer-rock | 0.743 | 6.01 | 432,272 |
| forest-summer-traffic | 0.445 | 12.31 | 160,512 |
| forest-winter-bark | 0.498 | 8.29 | 192,496 |
| forest-winter-crown | 1.971 | 8.77 | 752,480 |
| forest-winter-leaves | 1.061 | 8.39 | 672,160 |
| forest-winter-rock | 0.277 | 6.31 | 416,336 |
| highlands-summer-bark | 0.107 | 2.89 | 560,176 |
| highlands-summer-crown | 0.000 | 0.02 | 64,496 |
| highlands-summer-lamp | 0.374 | 6.97 | 352,288 |
| highlands-summer-leaves | 0.248 | 3.11 | 432,0 |
| highlands-summer-metal | 0.047 | 3.02 | 704,224 |
| highlands-summer-paint | 0.257 | 3.99 | 496,336 |
| highlands-summer-person | 0.066 | 0.43 | 448,384 |
| highlands-summer-road | 0.420 | 1.69 | 400,496 |
| highlands-summer-rock | 0.213 | 3.38 | 544,352 |
| highlands-summer-traffic | 0.132 | 4.45 | 80,352 |
| jungle-summer-bark | 0.335 | 3.85 | 864,448 |
| jungle-summer-crown | 0.047 | 2.08 | 736,464 |
| jungle-summer-lamp | 0.642 | 4.50 | 320,112 |
| jungle-summer-leaves | 0.457 | 3.34 | 608,64 |
| jungle-summer-metal | 0.515 | 8.80 | 160,256 |
| jungle-summer-paint | 0.545 | 4.00 | 416,160 |
| jungle-summer-person | 0.552 | 6.90 | 576,448 |
| jungle-summer-road | 0.537 | 5.35 | 768,176 |
| jungle-summer-rock | 1.717 | 57.85 | 624,0 |
| jungle-summer-traffic | 0.492 | 16.62 | 432,160 |

## Starts at 20 Mbps

Delay 40 ms, real clock, first with an empty cache and then again with a full one, forest and jungle, clear and in rain, both builds, 16 starts. The time to the first picture is not given, because the software renderer needs over a minute for it.

The table is for clear weather. In rain the same number of files and the same kB come.

| start | files from the network | kB before the first drive | last file of the first scene |
| --- | --- | --- | --- |
| forest, before | 46 | 3711 | 1717 ms |
| forest, after | 46 | 2624 | 1352 ms |
| jungle, before | 47 | 3776 | 1713 ms |
| jungle, after | 47 | 2679 | 1270 ms |

- No file fails, none is missing and none comes over the network twice. The page asks for the pictures a second time, and the browser answers from its cache, in both builds.
- With a full cache every file comes from the stored copy, 0 kB from the network, in both builds.
- The page comes first, then style, code and letters, then the car, stones, plants and textures of the first scene all at once. Other cars, people and animals follow about 17 seconds later here, after the first picture.
- The first picture has the road, trees, shadows, hill light and car. In rain the puddles are there too. The map with its shore is there as soon as the dials are. The map and the dials look the same in both builds. See starts.jpg.
- The page fonts are cut down to 139 letters from about 220. Every letter in the source texts that the old fonts had was looked up. The only one missing is a combining accent in DM Sans. No text on the page shows it.

Forest, every file in the order it was asked for:

| file, after | asked at, before and after, ms | kB before | kB after |
| --- | --- | --- | --- |
| page | 0, 0 | 19 | 19 |
| styles.css | 60, 55 | 10 | 10 |
| index.js | 60, 55 | 112 | 112 |
| routes.js | 60, 55 | 553 | 555 |
| ground.js | 60, 56 | 147 | 147 |
| three.js | 60, 56 | 189 | 187 |
| manrope-300.woff2 | 136, 168 | 14 | 11 |
| dm-sans-600.woff2 | 137, 170 | 14 | 11 |
| dm-sans-500.woff2 | 138, 170 | 14 | 11 |
| manifest.webmanifest | 196, 207 | 0 | 0 |
| icon.svg | 382, 348 | 0 | 0 |
| touring.glb | 565, 536 | 225 | 207 |
| rock-a.glb | 565, 536 | 75 | 47 |
| rock-b.glb | 565, 536 | 73 | 47 |
| rock-c.glb | 565, 536 | 73 | 47 |
| stump.glb | 565, 536 | 65 | 35 |
| bush-small.glb | 565, 536 | 47 | 27 |
| sword-fern.glb | 565, 537 | 39 | 24 |
| nurse-log.glb | 565, 537 | 33 | 20 |
| snag.glb | 565, 537 | 19 | 10 |
| asphalt-albedo.avif | 566, 537 | 316 | 202 |
| asphalt-normal.avif | 566, 537 | 300 | 129 |
| asphalt-orm.webp | 566, 542 | 31 | 31 |
| ground-detail.avif | 566, 544 | 269 | 192 |
| rock-albedo.avif | 566, 544 | 79 | 52 |
| rock-normal.avif | 566, 544 | 267 | 115 |
| lamp-lens.avif | 566, 545 | 13 | 6 |
| hemlock.avif | 566, 545 | 127 | 67 |
| maple-tall.avif | 566, 545 | 104 | 51 |
| maple.avif | 567, 545 | 121 | 62 |
| alder.avif | 567, 545 | 73 | 40 |
| salal.avif | 567, 545 | 113 | 58 |
| salmonberry.avif | 567, 545 | 132 | 65 |
| man.glb | 1416, 1288 | 42 | 28 |
| deer.glb | 18357, 17930 | 35 | 35 |
| woman.glb | 18369, 17948 | 42 | 28 |
| ford-fiesta-ecoboost.glb | 19456, 18883 | 69 | 69 |
| volkswagen-golf-gti.glb | 19457, 18883 | 76 | 76 |
| ford-focus-tdci.glb | 19457, 18883 | 71 | 71 |
| skoda-octavia-rs.glb | 19457, 18883 | 78 | 78 |
| ford-mondeo-tdci.glb | 19457, 18884 | 73 | 73 |
| audi-a6-3-0-tdi.glb | 19457, 18884 | 83 | 83 |
| volkswagen-tiguan-2-0-tsi.glb | 19457, 18884 | 80 | 80 |
| ford-transit-connect.glb | 19457, 18884 | 68 | 68 |
| ford-f-150-5-0.glb | 19458, 18884 | 83 | 83 |
| porsche-911-gt3.glb | 19458, 18884 | 69 | 69 |

Jungle, every file in the order it was asked for:

| file, after | asked at, before and after, ms | kB before | kB after |
| --- | --- | --- | --- |
| page | 0, 0 | 19 | 19 |
| styles.css | 56, 53 | 10 | 10 |
| index.js | 56, 53 | 112 | 112 |
| routes.js | 56, 53 | 553 | 555 |
| ground.js | 56, 53 | 146 | 147 |
| three.js | 56, 53 | 189 | 187 |
| manrope-300.woff2 | 158, 124 | 14 | 11 |
| dm-sans-600.woff2 | 158, 124 | 14 | 11 |
| dm-sans-500.woff2 | 158, 124 | 14 | 11 |
| manifest.webmanifest | 184, 161 | 0 | 0 |
| icon.svg | 344, 339 | 0 | 0 |
| touring.glb | 536, 528 | 225 | 207 |
| rock-a.glb | 536, 529 | 75 | 47 |
| rock-b.glb | 537, 529 | 73 | 47 |
| rock-c.glb | 539, 529 | 73 | 47 |
| stump.glb | 539, 529 | 65 | 35 |
| fern.glb | 539, 529 | 49 | 28 |
| shrub-wide.glb | 539, 529 | 56 | 31 |
| pachira.glb | 540, 529 | 48 | 25 |
| calathea.glb | 540, 529 | 27 | 14 |
| asphalt-albedo.avif | 540, 529 | 316 | 202 |
| asphalt-normal.avif | 540, 533 | 300 | 129 |
| asphalt-orm.webp | 541, 534 | 31 | 31 |
| ground-detail.avif | 541, 535 | 270 | 192 |
| rock-albedo.avif | 541, 535 | 79 | 52 |
| rock-normal.avif | 541, 535 | 267 | 115 |
| lamp-lens.avif | 541, 535 | 13 | 6 |
| broadleaf-a.avif | 541, 535 | 103 | 56 |
| broadleaf-b.avif | 541, 535 | 136 | 74 |
| bush-a.avif | 541, 535 | 119 | 64 |
| bush-b.avif | 541, 540 | 134 | 73 |
| conifer.avif | 542, 540 | 132 | 76 |
| slender.avif | 542, 540 | 70 | 39 |
| man.glb | 1128, 1100 | 42 | 28 |
| woman.glb | 16517, 16870 | 42 | 28 |
| elephant.glb | 16522, 16872 | 41 | 41 |
| deer.glb | 17281, 17736 | 35 | 35 |
| ford-fiesta-ecoboost.glb | 17282, 17738 | 69 | 69 |
| volkswagen-golf-gti.glb | 17282, 17738 | 76 | 76 |
| ford-focus-tdci.glb | 17282, 17740 | 71 | 71 |
| skoda-octavia-rs.glb | 17282, 17741 | 78 | 78 |
| ford-mondeo-tdci.glb | 17283, 17741 | 73 | 73 |
| audi-a6-3-0-tdi.glb | 17283, 17741 | 83 | 83 |
| volkswagen-tiguan-2-0-tsi.glb | 17283, 17741 | 80 | 80 |
| ford-transit-connect.glb | 17283, 17741 | 68 | 68 |
| ford-f-150-5-0.glb | 17283, 17741 | 83 | 83 |
| porsche-911-gt3.glb | 17283, 17741 | 69 | 69 |

## Frame rows

Sixty frames in a row at 100 km/h across the origin move, 960 by 540, simulated clock.

| landscape | mean, middle frame | mean, worst frame | largest block outside that frame |
| --- | --- | --- | --- |
| forest | 0.388 | 3.876, frame 40, the origin move | 7.8 at 896,192, frame 23 |
| jungle | 0.287 | 6.385, frame 37, the origin move | 8.4 at 592,160, frame 46 |
| fjord | 0.114 | 4.534, frame 40, the origin move | 4.9 at 480,400, frame 3 |

The largest change of sharpness from one frame to the next fell from 2.13 to 0.07 in the forest, from 4.49 to 0.06 in the jungle and from 2.77 to 0.04 in the fjord.
Every block of 16 by 16 pixels was checked for a flash, which is a value that jumps and comes back in the next frame. The new build has none that the old build lacks. The strongest ones are leaves, posts and wires passing by, the same in both.
Nothing appears, flashes or changes shape. All 360 frames are on row-forest-all.jpg, row-jungle-all.jpg and row-fjord-all.jpg, before above and after below.

## Stills

Before is step 18, 78095de. After is land/23-corner, fbe1a7c. Differences are out of 255. The block is 16 by 16 pixels.

| picture | mean | largest block | at |
| --- | --- | --- | --- |
| alpine-day-chase-high | 0.124 | 6.87 | 560,528 |
| alpine-day-cockpit-high | 0.038 | 3.88 | 480,288 |
| alpine-night-chase-high | 0.036 | 1.76 | 688,320 |
| alpine-night-cockpit-high | 0.018 | 1.29 | 1072,320 |
| alpine-rain-chase-high | 0.082 | 2.20 | 688,320 |
| alpine-rain-cockpit-high | 0.052 | 1.45 | 144,224 |
| alpine-sunset-chase-high | 0.064 | 1.92 | 576,336 |
| alpine-sunset-cockpit-high | 0.029 | 0.61 | 448,272 |
| canyon-day-chase-high | 0.096 | 2.89 | 576,336 |
| canyon-day-cockpit-high | 0.028 | 1.33 | 1120,336 |
| desert-day-chase-high | 0.099 | 3.69 | 544,416 |
| desert-day-cockpit-high | 0.028 | 1.77 | 544,320 |
| fjord-day-chase-high | 0.097 | 10.01 | 720,240 |
| fjord-day-cockpit-high | 0.022 | 8.32 | 752,336 |
| fjord-night-chase-high | 0.055 | 3.31 | 448,272 |
| fjord-night-cockpit-high | 0.014 | 1.60 | 288,368 |
| fjord-rain-chase-high | 0.081 | 2.48 | 576,320 |
| fjord-rain-cockpit-high | 0.026 | 1.12 | 896,352 |
| fjord-sunset-chase-high | 0.125 | 2.39 | 688,336 |
| fjord-sunset-cockpit-high | 0.029 | 0.71 | 1136,208 |
| forest-day-chase-high | 0.270 | 3.50 | 640,352 |
| forest-day-chase-low | 0.765 | 5.14 | 0,32 |
| forest-day-chase-ultra | 0.245 | 3.83 | 640,352 |
| forest-day-cockpit-high | 0.096 | 2.53 | 256,288 |
| forest-day-cockpit-low | 0.267 | 4.42 | 128,240 |
| forest-day-cockpit-ultra | 0.089 | 2.34 | 256,288 |
| forest-night-chase-high | 0.049 | 1.51 | 688,320 |
| forest-night-chase-low | 0.131 | 2.08 | 528,256 |
| forest-night-chase-ultra | 0.051 | 1.71 | 576,320 |
| forest-night-cockpit-high | 0.033 | 2.03 | 720,320 |
| forest-night-cockpit-low | 0.056 | 1.89 | 496,320 |
| forest-night-cockpit-ultra | 0.036 | 2.16 | 720,320 |
| forest-rain-chase-high | 0.178 | 2.11 | 304,16 |
| forest-rain-chase-low | 0.549 | 4.00 | 1008,80 |
| forest-rain-chase-ultra | 0.184 | 2.42 | 1072,176 |
| forest-rain-cockpit-high | 0.056 | 3.49 | 16,160 |
| forest-rain-cockpit-low | 0.148 | 7.92 | 32,240 |
| forest-rain-cockpit-ultra | 0.061 | 3.46 | 16,144 |
| forest-sunset-chase-high | 0.230 | 4.43 | 1152,240 |
| forest-sunset-chase-low | 0.964 | 6.59 | 16,64 |
| forest-sunset-chase-ultra | 0.233 | 4.50 | 1152,240 |
| forest-sunset-cockpit-high | 0.094 | 1.99 | 1264,224 |
| forest-sunset-cockpit-low | 0.284 | 7.04 | 32,512 |
| forest-sunset-cockpit-ultra | 0.099 | 2.49 | 1264,224 |
| highlands-day-chase-high | 0.098 | 3.31 | 1136,256 |
| highlands-day-cockpit-high | 0.025 | 2.59 | 1232,336 |
| jungle-day-chase-high | 0.232 | 3.87 | 576,352 |
| jungle-day-chase-low | 0.776 | 6.65 | 528,208 |
| jungle-day-chase-ultra | 0.235 | 4.20 | 576,352 |
| jungle-day-cockpit-high | 0.091 | 4.08 | 512,304 |
| jungle-day-cockpit-low | 0.274 | 8.33 | 720,304 |
| jungle-day-cockpit-ultra | 0.094 | 3.81 | 512,304 |
| jungle-night-chase-high | 0.056 | 3.96 | 576,256 |
| jungle-night-chase-low | 0.176 | 5.03 | 576,256 |
| jungle-night-chase-ultra | 0.060 | 3.99 | 576,256 |
| jungle-night-cockpit-high | 0.030 | 3.95 | 560,320 |
| jungle-night-cockpit-low | 0.057 | 5.64 | 560,320 |
| jungle-night-cockpit-ultra | 0.033 | 5.63 | 560,320 |
| jungle-rain-chase-high | 0.127 | 2.59 | 736,272 |
| jungle-rain-chase-low | 0.410 | 2.99 | 1216,432 |
| jungle-rain-chase-ultra | 0.133 | 2.90 | 576,336 |
| jungle-rain-cockpit-high | 0.058 | 2.53 | 304,320 |
| jungle-rain-cockpit-low | 0.169 | 3.02 | 496,320 |
| jungle-rain-cockpit-ultra | 0.062 | 2.68 | 304,320 |
| jungle-sunset-chase-high | 0.141 | 2.12 | 576,336 |
| jungle-sunset-chase-low | 0.502 | 3.23 | 1104,304 |
| jungle-sunset-chase-ultra | 0.138 | 2.11 | 624,432 |
| jungle-sunset-cockpit-high | 0.062 | 2.46 | 688,304 |
| jungle-sunset-cockpit-low | 0.272 | 16.60 | 96,496 |
| jungle-sunset-cockpit-ultra | 0.060 | 2.72 | 688,304 |

## What changed

Nothing. No code was changed and no commit was added to the five branches. This branch holds only the folder report/.

## Cost

This work adds no cost to the game. The number of shader programs is the same in both builds in every picture. No frame rate or time per frame is given, because the software renderer cannot tell.

## How it was tested

- 70 still pairs, 82 close-up pairs and 21 pairs from the drives, each at the same frame, seed, place and time.
- 3 rows of 60 frames on both builds, 360 frames.
- 16 starts at 20 Mbps, and one start without AVIF.
- 6 simulated loads for step 22, on both builds, all in the table.
- No step had to be compared alone for a visible fault, since none was found. The changed files of each step were read to know which step a difference belongs to.

## Choices made

- Winter close-ups only in forest, alpine and fjord, to save time. Winter in the other four landscapes was not seen.
- The clock was simulated for stills, rows and drives, so that both builds show the same moment. The starts used the real clock, so the car stands a few metres apart in the two builds.
- The brake and turn lamps of the other car were switched on by hand.
- Two starts ran side by side, one of each build, so both had the same load.

## Not tested

- Real frame times, on any device.
- Step 23 with the extension switched on.
- A real Safari, Firefox or phone.
- Sunset, night and rain in highlands, desert and canyon.
- A severe crash at night. The night crash was a light one.

## Worth a look on a real graphics card

- Step 23: the gain, and the colours of other cars and people. They should be the same.
- Step 22: whether a slow laptop settles once and stays, and how a very slow one feels in its first minute.
- Step 21: the origin move at speed, every 1,024 m. The blur should not blink.
- Step 20: the edge of the high beam at night.
- The glare on the far water in the fjord in rain, which is old.

## Files outside the list

None.
