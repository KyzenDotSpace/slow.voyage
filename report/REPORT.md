# Traffic, animals and people: fewer uploads, triangles and draws

Start: `land/29-lean-glow` (d1523ee). Branch: `work/traffic-lean-2`. Four code commits, then this report.

## What was wrong

- 22 to 37 uploads a frame went out in the middle of a pass. On the reference Mac each one can split the pass.
- The lists of cars, birds, animals and shadows were sent whole, although only the first part was in use.
- The batches of the traffic and of the ground sorted and culled anew for every draw.
- Cars, animals and people far away used nearly the same bodies as close by.
- The halos and contact shadows of the cars were drawn with no car in view.
- Every animal and every person was a draw of its own with a texture of its own, and one more draw in the shadow map.

## What changed

1. **Cars, people and animals no longer need a flat value.** Commit ea6905e7 of the earlier session, brought over.
2. **Send only what changed and send it before the scene pass.** The open work of the earlier session, brought over. The batch that sorts and culls once a frame is part of it, because the two share the same lists.
3. **Far cars, animals and people take far fewer triangles.** Cars get a fourth body beyond 240 m. Animals and people get leaner bodies from 60 m and from 120 m. Cars, halos and contact shadows are not drawn while no car touches the view.
4. **Animals and people of one kind are one draw.** Poses and clothing tones of a kind are rows of one texture. A kind takes one draw for each detail step in the picture and one for each step in the shadow map.

## Counts

Mean of 900 frames, seed 42, after 600 frames of driving, Ultra, 1600x900. The same drive in every build. Graphics calls were counted, not timed.

| Scene | Build | Uploads inside a pass | KB sent | Draws | Triangles of all passes |
|---|---|---|---|---|---|
| Forest, day | start | 34.53 | 160.0 | 495.9 | 3,667,556 |
| | 1 | 34.53 | 160.0 | 495.9 | 3,667,556 |
| | 1 and 2 | 0.08 | 139.9 | 495.9 | 3,667,553 |
| | 1 to 3 | 0.08 | 140.0 | 495.1 | 3,643,844 |
| | 1 to 4 | 0.08 | 131.8 | 483.3 | 3,643,844 |
| Forest, night, rain | start | 21.87 | 207.8 | 463.6 | 3,080,392 |
| | 1 to 4 | 0.08 | 191.4 | 459.0 | 3,067,048 |
| Jungle, day | start | 32.76 | 191.0 | 490.2 | 2,960,474 |
| | 1 to 4 | 0.07 | 157.4 | 479.0 | 2,939,193 |
| Alpine, snow, day | start | 36.99 | 213.6 | 399.3 | 1,845,751 |
| | 1 to 4 | 0.05 | 181.3 | 385.2 | 1,822,900 |

The passes stay the same (36.1 a frame, 32.1 at night in rain). The programs stay the same (251, 242, 251), and alpine has 253 instead of 254.

Each single saving, start against end:

| Saving | Forest, day | Forest, night, rain | Jungle, day | Alpine, snow |
|---|---|---|---|---|
| Triangles of cars in the picture | 4,381 to 2,987 | 3,312 to 1,605 | 4,025 to 2,798 | 3,361 to 1,537 |
| Triangles of animals and people in the picture | 26,915 to 7,097 | 14,890 to 3,334 | 31,677 to 13,678 | 30,055 to 10,132 |
| The same in the shadow map | 9,229 to 6,796 | none | 9,447 to 7,451 | 4,419 to 3,418 |
| Halo draws in the mirror (shadow draws the same) | 0.50 to 0.08 | 0.50 to 0.08 | 0.50 to 0.12 | 0.50 to 0.08 |
| Draws of animals and people in the picture | 12.18 to 3.10 | 5.09 to 1.35 | 11.32 to 3.37 | 15.05 to 3.44 |
| The same in the shadow map | 4.00 to 1.33 | none | 4.23 to 1.74 | 2.61 to 0.89 |

In these drives a car, driving or parked, always touched the main view. So the saving of an empty view shows only in the mirror here.

The far car body has 5,924 triangles over all ten models, against 12,880 before.

Two late changes to commit 2 came after the first count: the fix named below and the kept spheres. The end build was counted again with them in all four scenes. The numbers are the same.

## Cost

- Processor, forest by day, mean of a frame on this slow machine, both builds in both orders. Start against all four: 8.02 to 7.49 and 7.56 to 7.36 ms. Start against 1 and 2: 8.19 to 7.89 and 8.34 to 7.85 ms. In this measure uploads cost nothing, so the real gain may be larger.
- My first version of commit 2 was about 0.4 ms slower than the start, not a tie. The batch now keeps the sphere of each part and works it out again only when the part moved or changed its shape.
- Graphics card, an estimate: the triangles are under one percent of the frame. The main gain should be the passes that are no longer split. Only the reference Mac can show it.
- Each corner of an animal or a person reads its tone from the texture once more than before.
- The far car bodies add 5,384 corners to the one buffer of the traffic.
- The lean bodies are made while loading, by the simplifier that the game already ships.

## A fault found on the way

The change of the earlier session lost cars. When the only visible part of a batch was its first one, the list was all zeros, looked unchanged and was never sent. The browser then refused the draw. In the jungle a car at 200 m was missing for many frames. The pictures showed it and the tests did not. It is fixed, and a test pins it.

## How it was tested

- The full check passed on each of the four commits: format, YAML, types, unit tests, offline tests. On the last one 5,521 unit tests and 14 offline tests passed, none failed.
- 33 pairs of stills, same frame, seed and hour: forest and jungle by day and at night in rain, alpine in snow by day. Cars at 28, 70, 200 and 330 m, animals and people at 25, 75 to 110 and 130 to 220 m.
- Commits 1 and 2 against the start: all 33 pairs are the same in every bit.
- All four against the start: the largest mean difference is 0.005 out of 255. The limit was 0.5. The differences are single pixels at far people, animals and cars. See `closeups.jpg`.
- New tests: only the used part of a list is sent. No list is touched by a second camera. The batch draws the same parts as a plain one in 174 random views. No visible car is missed by the view test. The far bodies keep glass, lamps and outline. Every row of a crowd holds the pose of this very frame, also after an origin step. Shade reaches one animal alone. A growing crowd keeps its rows.
- Collision was not touched. Its tests pass.

- Four more pairs with a car that is made to stop, at 13 and 28 m, forest by day and jungle at night in rain: three the same in every bit, the fourth with a mean of 0.0006.

`day.jpg`, `night-rain.jpg`, `close-cars.jpg` and `closeups.jpg` show start (left) and end (right).

## What was not tested

- No real graphics card, and no frame rate. The browser tests did not run here.
- Safari and Firefox.
- Quality levels other than Ultra in the stills, and High in the processor measure.
- Brake lamps and turn signals were checked by the tests only. The stills of close cars show them from the front.

## The first corner setting (`takeFlatFromFirstCorner`)

Cars, clothing and animals no longer have flat values. One flat value is left: `level` in `src/game/glow.ts`. All three corners of each of its triangles carry the same level and it is drawn without an index list. The choice of the corner does not matter there. So the setting can go. I left it in.

## Choices made

- The batch that sorts and culls once a frame is in commit 2, not a commit of its own, because of the limit of four commits.
- The three savings of commit 3 share a commit. Each can be taken out alone, with the matching patch, on top of commit 4: `without-far-cars.patch`, `without-view-test.patch`, `without-lean-animals.patch`. Each was checked with types, format and the tests of its files. The first two touch the same test, so taking out both needs a small merge by hand.
- Glass and lamps of the far car stay exact. The first try lost them.
- Animals beyond 90 m still cast no shadow, as before.

## Files outside my part

- `src/game/engine.ts`: one call before the first pass, and the object that carries the shadow lists.
- `src/game/section-batch.ts`: the ground batch now extends the batch that sorts once. Without it about ten uploads a frame stay inside the scene pass.
- `src/game/shadow-twins.ts`: one line, so that the shadow program of the crowd is made while loading.
- `src/game/long-drive.test.ts`: the test of the meadow in a tunnel already failed on the start branch, because the meadow has rows now. I took the stricter version from `work/join-look-save`.
- New files: `send-first`, `send-ahead`, `listed-batch`, `far-body`, `far-cast`, `crowd`, each with tests.

## Worth a look on a real graphics card

- The frame time in the old forest before and after commit 2.
- People and animals while they pass 60 m and 120 m, at full size.
- Cars while they pass 240 m.
- A herd close by, with shadows, in low sun.
