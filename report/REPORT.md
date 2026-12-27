| car-lean-3 | f5a8fb90d637 | 52329e5e84ddfeac9616491d3f7bc08122a0e89f | 5498 passed, 0 failed | 14 passed, 0 failed |

# The car of the player costs less to draw

Start: land/29-glow. One code commit with five savings. The goal was half the cost. That is not proven. On the software renderer a clean car takes 25 to 45 percent less time from outside, a dirty car 0 to 25 percent less, and the cockpit view shows no clear gain. The reference Mac has to say what this is worth in milliseconds.

## What was wrong

- The dirt shader ran in full on every pixel of a clean car.
- The painted sky was worked out even at zero strength.
- The dirt noise worked out all eight corners of its cell from nothing.
- Splashes and mud were worked out on panels where they come out as zero, such as the roof.
- Two draws with the crumbs of a broken window ran in every frame, also with whole windows. The one in the cabin alone has 5,040 triangles, all of size zero.

## What changed

Each saving has a patch beside this file. To drop one: git apply -R report/<name>.patch. Each was dropped in a copy and the five test files it touches still passed.

| Patch | What it does | Count before and after |
| --- | --- | --- |
| dirt-and-flakes | Dirt, coats and paint flakes that are zero are stepped over. This is the change saved earlier, checked line by line. Drop dry-panels first. | Clean car: about 20 noise lookups a pixel in the dirt part, now 0 |
| sky | The painted sky is stepped over at zero strength | 5 flat noise lookups a pixel, now 0 while the live reflection shows |
| noise | The dirt noise and the ripple of the clear coat share the values along each axis | 24 fractions for the corners of a cell, now 6; the same results |
| dry-panels | Splashes and mud only where they land | Up to 3 noise lookups and 2 dot patterns a pixel for splashes, 14 noise lookups for mud, now 0 on dry panels |
| glass-cubes | Crumbs are drawn only once a window is broken | 34 draws and 69,264 triangles for the default car, now 32 and 64,224; with the crumbs on the road 80,064, now 64,224 |

The noise counts are read from the shader text, not measured.

## Times on the software renderer

Only the car is drawn, 1280 x 720, median of 11 draws, one page of each build side by side. They are good for ranking, not as real frame times. The renderer is noisy: single values move by 10 to 20 percent.

| Vehicle and state | Before | After |
| --- | --- | --- |
| Default, clean, sunset, close | 104 ms | 80 ms |
| Default, clean, sunset, side | 84 ms | 50 ms |
| Default, dusty, day, front | 120 ms | 99 ms |
| Default, muddy, day, behind | 118 ms | 99 ms |
| Default, washed, day, behind | 111 ms | 112 ms |
| Roadster, clean, side | 81 ms | 52 ms |
| Supercar in rain, clean, behind | 107 ms | 73 ms |
| Bus, clean, front | 58 ms | 37 ms |
| Motorcycle, clean, side | 62 ms | 34 ms |
| Default at night, cockpit | 261 ms | 252 ms |

The rows for the roadster, the supercar, the bus, the motorcycle and the cockpit were taken before the dry-panels saving. All rows are of clean cars there, which that saving does not touch.

## Cost

One more number is handed to the dirt shader. No work per frame on the processor was added, and no new shader program. The processor cost was not measured.

## Pictures

- 81 pairs of stills with car, camera and lights pinned: default car, roadster, supercar, bus and motorcycle; day, sunset, night and rain; clean, lightly dusty, dusty, muddy, wet, washed, half painted, and scratched with a broken window; from behind, close, front, side and cockpit.
- Largest mean difference on the car: 0.0008 of 255. The limit was 0.5. No picture has more than two pixels that differ by more than 4 steps.
- The stills of the roadster, supercar, bus, motorcycle, night and rain are from the build before the dry-panels saving. After it, the default car was compared again: dusty, muddy, washed by day, and clean, dusty and broken at sunset.
- The background of the stills is plain. The scene, film grain and exposure are left out.
- In the closest view the car fills about a fifth of the picture, not half as asked.
- Contact sheets, before on the left, after on the right: sunset-and-damage.jpg, dirt.jpg, night-and-rain.jpg.

## Tests

- Full check on the commit: 5498 unit tests and 14 offline tests passed. Five unit tests are new.
- Browser tests with the software renderer: 14 passed, 0 failed.

## Looked at and left alone

- Draw order. The solid parts shade 1.23 to 1.39 pixels for each covered one. Paint first gives the same count within one percent, the reverse order nearly doubles it.
- The ripple of the clear coat is about 3 to 10 percent of the paint. It stays.
- Sun shadow: 13 draws and 52,648 triangles of the default car for each time the map is drawn. The cabin (3,328 triangles) sits inside a closed shell and might be left out. Not tried, because open doors would need care.

## Not done

- The car's part in the mirrors and in the reflections on the road was not counted. The reflection probe was left alone, as asked.
- No draws were joined and no triangles were taken from the models.
- Not tried by hand: opening doors, wipers in motion, changing parts and washing in the garage. The unit and browser tests ran over them only as far as they cover them.
- The fully black car did not appear. No still held a value that is not a number, so there was nothing to repair.

## Files outside the list

The task named the files of the car. These are used by the car, and some also by traffic or the garage: grime.ts, paint.ts, skyline.ts, door-glass.ts, glass-cubes.ts and the tests grime.test.ts, skyline.test.ts, glass-cubes.test.ts. No other file was changed.

## Worth a look on a real graphics card

- The time of the car in the forest and the jungle, clean and after some minutes of driving. A dirty car gains less.
- The ripple of the clear coat on light paint close up. The sums are the same, but a graphics card may round them another way.
- The first broken window: the crumbs should appear without a hitch.
