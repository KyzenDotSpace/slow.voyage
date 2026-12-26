# Forest batch: seven finished savings in one branch

## Short answer

- Seven of the eight open members are in. Each is one commit. One member, hidden-cells, never had code online and is left out.
- leaf-order needed no copy, because main already has it.
- In the forest and the jungle the batch halves the triangles or nearly so (minus 38 to 46 percent), shades 20 to 50 percent fewer plant and ground pixels, and reads 38 to 49 percent fewer textures for them.
- The pictures stay the same to the eye. The forest and the jungle keep their dark, dense look.
- The price is 16 to 38 more draws a frame, one more shader program, 6 to 13 percent more uploaded bytes, and up to 0.3 ms more processor time a frame. That last number is smaller than the scatter of the measurement.
- No frame rate was measured. This machine has no graphics card. The first thing to test on a real one is crown-core.

## Start point

The branch stands on `land/21-blur` (63a883d), the newest step of the landing queue, and not on main. Main was still taking in the steps of that queue one by one while this work ended. Those steps change the same lines, so a branch on main alone would have clashed with them. Once main holds `land/21-blur`, the seven commits apply without a conflict: `git cherry-pick 63a883d..HEAD~1`.

While this was written, `land/22-tier` appeared. The seven commits also apply to it without a conflict, and types and format are clean there. The unit tests were not run on it.

## What was wrong

- Trees cast shadows into places that no picture shows.
- Every leaf, blade and fern pixel did sums and texture reads that the eye cannot see or that a corner can do.
- Far plants, ground and palms had triangles much smaller than a pixel.
- Near crowns ended in blocks and straight cuts.
- Grass and small plants were drawn in an order that shades hidden ground first.
- Near leaves were shaded several times on top of each other.

## Members

The own count is the change that each commit makes on top of the one before it, in the order of the branch. Chase view at 2000 m, 960 x 556, thousands of pixels and reads.

| Member | Verdict | What I changed | Own count, forest | Own count, jungle | Risk | Only a real card can answer |
|---|---|---|---|---|---|---|
| leaf-order | on main as #453 | copy dropped | none | none | none | nothing |
| shadow-lean | taken | `tree-pool.ts` merged by hand, one source for crowns and their shadows | reads 3498 to 3253, shaded pixels equal | reads 5528 to 4694 | low | time of the shadow pass |
| leaf-shade | taken | dropped its grass outline part, which main does not want | reads 3253 to 2410 | reads 4694 to 3384 | low | shimmer of far leaves while driving |
| triangle-lean | taken with repairs | see below | triangles 4.19 to 2.47 million, reads 2410 to 2293, 15 draws more | triangles 3.53 to 2.33 million, 14 draws more | medium | whether a change of shape can be seen while driving |
| crown-edges | taken, with its second commit | snow on leaves worked out before the split of leaf-shade, joined with the crown grain of the queue | a change of looks, no saving, reads plus 4 | no change in cost | low | edges in motion |
| plants-order | taken | rows go through the upload desk, a rebuild of the ground sorts again | pixels 124.9 to 120.0, reads 2297 to 2145, 3 draws more | pixels 132.2 to 113.5, reads 3330 to 3132, 4 draws more | low | gain on tile based phone chips |
| tree-cards | taken | adapted to the new crown source | pixels 120.0 to 118.1, triangles minus 0.04 million | nothing | low, small gain | the change from tree to card has no fade |
| crown-core | taken with a repair | see below | pixels 118.1 to 88.1, reads 2118 to 1874, 18 draws more | pixels 113.6 to 81.7, reads 3129 to 2979, 17 draws more | highest | whether the first pass pays for itself, flicker |
| hidden-cells | left out | nothing | none | none | none | nothing |

hidden-cells had no branch and no report online after more than five hours.

### Repairs

- triangle-lean: huts, barns, churches, stumps and log piles are made of loose boards. The thinning tore boards out of them. They now keep every board, and a test pins that.
- triangle-lean: the shadow copy of rocks was too coarse. Its limit went from 0.05 to 0.02.
- triangle-lean: the coarse ground triangles are uploaded together with the full ones, so they cause no late upload.
- crown-core: it built two extra programs, one of them only to be thrown away. It now knows the edge smoothing from the start and builds exactly one. A test pins that.
- crown-edges: its second commit had never passed a full check of its own. It has now, as part of the batch.

### The competing ideas

Counted on the combined branch in the forest, 480 x 278, thousands of lit leaf pixels.

| Place | Without both | tree-cards alone | crown-core alone | Both |
|---|---|---|---|---|
| 2000 m, chase | 68.1 | 65.8 | 40.3 | 38.7 |
| 2000 m, cockpit | 43.7 | 42.0 | 26.3 | 25.2 |
| 3500 m, chase | 59.5 | 58.0 | 36.5 | 35.4 |
| 3500 m, cockpit | 36.6 | 35.5 | 21.8 | 21.0 |

- crown-core saves about 40 percent of the lit leaf pixels. It pays with a first pass that writes only depth. In the forest at 2000 m that pass tests 296 thousand pixels with one read each, and 65 thousand of them stay.
- tree-cards saves 2 to 4 percent alone and still 3 to 4 percent on top of crown-core. In the jungle it saves nothing that counts. It is small but costs one draw.

## Counts, before against after

Before is the queue without the batch, at `land/20-beams`. After is the batch on the same base. `land/21-blur` changes only the motion blur and tests. The chase view at 2000 m in forest and jungle was counted again on `land/21-blur`, and draws, triangles and programs came out equal.
Shaded pixels are plants, rock and ground, in thousands. Reads are the texture reads of those, also in thousands, with thrown away pixels included. The last column is the pixels tested by the first pass of crown-core, which are not part of the shaded pixels. Its reads are part of the reads.

| Place | Draws | Triangles, million | Shaded pixels | Texture reads | Programs | First pass |
|---|---|---|---|---|---|---|
| forest, 2000 m, chase | 234 to 271 | 4.19 to 2.43 | 125.1 to 88.0 | 3504 to 1875 | 153 to 154 | 296.5 |
| forest, 2000 m, cockpit | 251 to 289 | 4.20 to 2.34 | 68.6 to 46.2 | 1888 to 957 | 153 to 154 | 178.3 |
| forest, 3500 m, chase | 269 to 305 | 4.78 to 2.71 | 157.5 to 125.6 | 3281 to 2048 | 178 to 179 | 165.2 |
| forest, 3500 m, cockpit | 295 to 331 | 4.83 to 2.64 | 84.8 to 66.1 | 1722 to 1056 | 216 to 217 | 95.1 |
| jungle, 2000 m, chase | 252 to 288 | 3.53 to 2.20 | 132.8 to 81.9 | 5531 to 2977 | 153 to 154 | 232.1 |
| jungle, 2000 m, cockpit | 264 to 298 | 3.55 to 2.13 | 69.7 to 43.5 | 3447 to 1831 | 153 to 154 | 136.9 |
| jungle, 3500 m, chase | 247 to 281 | 3.43 to 1.86 | 144.6 to 79.8 | 7102 to 3817 | 178 to 179 | 211.0 |
| jungle, 3500 m, cockpit | 261 to 296 | 3.21 to 1.80 | 79.0 to 39.6 | 3613 to 1875 | 216 to 217 | 155.3 |
| alpine, 2000 m, chase | 190 to 214 | 1.79 to 1.18 | 110.0 to 82.1 | 5974 to 3186 | 154 to 155 | 22.6 |
| alpine, 2000 m, cockpit | 206 to 228 | 1.78 to 1.12 | 59.0 to 43.8 | 3445 to 1820 | 154 to 155 | 17.1 |
| alpine, 3500 m, chase | 244 to 272 | 1.98 to 1.23 | 130.4 to 94.7 | 6575 to 3461 | 179 to 180 | 90.2 |
| alpine, 3500 m, cockpit | 257 to 285 | 1.97 to 1.15 | 61.5 to 43.6 | 3315 to 1650 | 217 to 218 | 55.3 |
| fjord, 2000 m, chase | 187 to 203 | 2.18 to 1.35 | 97.7 to 90.0 | 3603 to 2464 | 154 to 155 | 0.0 |
| fjord, 2000 m, cockpit | 202 to 218 | 2.17 to 1.30 | 56.7 to 53.6 | 2143 to 1445 | 154 to 155 | 0.0 |
| fjord, 3500 m, chase | 237 to 268 | 1.90 to 1.17 | 78.3 to 65.5 | 4653 to 2638 | 179 to 180 | 9.6 |
| fjord, 3500 m, cockpit | 253 to 281 | 1.88 to 1.11 | 38.4 to 32.2 | 2495 to 1372 | 217 to 218 | 7.7 |
| canyon, 2000 m, chase | 161 to 182 | 1.50 to 0.99 | 55.6 to 50.3 | 2190 to 1504 | 153 to 154 | 10.1 |
| canyon, 3500 m, chase | 213 to 233 | 1.55 to 1.04 | 69.6 to 59.4 | 2777 to 1670 | 153 to 154 | 6.0 |
| desert, 2000 m, chase | 153 to 177 | 1.15 to 0.68 | 55.2 to 50.4 | 1928 to 1224 | 153 to 154 | 5.7 |
| desert, 3500 m, chase | 157 to 179 | 1.16 to 0.68 | 52.4 to 49.2 | 1916 to 1352 | 153 to 154 | 4.6 |

The number of programs grows by one in every landscape.

### Uploads

200 km/h for 60 seconds, without the first 5 seconds. Measured on the queue at `land/16-smooth-uploads`.

| Landscape | Largest frame, MB | Total, MB |
|---|---|---|
| forest | 0.82 to 1.00 | 560 to 633 |
| jungle | 0.93 to 0.92 | 590 to 639 |
| alpine | 0.81 to 0.86 | 693 to 761 |
| fjord | 1.15 to 1.29 | 799 to 846 |

Fjord had three frames over 1 MB before and has two now. The number of upload calls also grows, in the forest by about 28 a frame. No ground was missing and no program was built after the start.

### Processor

Mean time of a step over 30 seconds of driving, two rounds, in ms. The longest step is given for both rounds. Same base as the uploads.

| Landscape | Mean before | Mean after | Longest before | Longest after |
|---|---|---|---|---|
| forest | 10.23 | 10.44 | 188, 148 | 199, 159 |
| jungle | 9.50 | 9.80 | 174, 168 | 188, 182 |
| alpine | 8.19 | 8.47 | 124, 128 | 129, 128 |
| fjord | 8.87 | 8.91 | 123, 127 | 132, 127 |

Two runs of the same build differ by up to 1.1 ms, so the mean is inside the scatter. All four means and most longest steps are a little higher after, so a real cost of 0.1 to 0.3 ms is likely. The longest steps in forest and jungle grew by 11 to 14 ms in both rounds. That is worth a look.

These two tables were measured before tree-cards and crown-core had their last form and before the last move of the base. They were not repeated.

### Cost on the graphics card

This is an estimate from the counts, not a measurement. Shading should fall most in the jungle and the forest. The extra cost is the first pass of crown-core and the additional draws.

## Pictures

Same frame, seed and time of day. Mean difference of 255. The third column of each sheet shows the difference times 8.

| Scene | 2000 m chase | 2000 m cockpit | 3500 m chase | 3500 m cockpit |
|---|---|---|---|---|
| forest | 0.160 | 0.090 | 0.133 | 0.058 |
| jungle | 0.097 | 0.051 | 0.201 | 0.043 |
| alpine | 0.072 | 0.042 | 0.070 | 0.031 |
| fjord | 0.014 | 0.015 | 0.034 | 0.019 |
| canyon | 1.055 | | 0.926 | |
| desert | 0.402 | | 0.393 | |
| highlands | 0.030 | | 0.022 | |
| forest, winter | 0.151 | | 0.088 | |
| forest, autumn | 0.175 | | 0.137 | |
| jungle, night and rain | 0.024 | | 0.041 | |
| forest, ultra | 0.190 | | 0.144 | |
| forest, low | 0.212 | | 0.076 | |
| jungle, low | 0.044 | | | |
| alpine, winter | 2.668 | | | |

- Canyon, desert and alpine in winter show an even, faint shift over the whole picture. The same build run twice in alpine winter differs by 0.57 to 2.8 in the same way, because the exposure settles differently. I take the shift in canyon and desert for the same thing, but did not run those twice.
- In the forest at 2000 m two far trunks differ clearly. They are now light cards. Side by side they look right.
- The other differences sit on the edges of near crowns. That is the wanted change of crown-edges.

Sheets: `forest.jpg`, `jungle.jpg`, `alpine.jpg`, `fjord.jpg`, `others.jpg` (canyon, desert, highlands), `seasons.jpg` (forest in winter and autumn, jungle at night in rain), `quality.jpg` (ultra, then low).

## Tests

- Full check on the last code commit: 5196 unit tests passed, 0 failed. 14 offline tests passed, 0 failed. Format, yaml and types are clean.
- Browser tests with the software renderer on the same code: 14 passed, 0 failed, none ran out of time.
- On the older base `land/20-beams` two browser tests failed, about a failed terrain image and about files fetched again. Their file patterns did not know the small pictures of slow links. `land/21-blur` repairs those patterns, and both pass there. This branch changes no browser test.
- Full checks also ran at earlier stages on older bases, after four, six and eight steps, all with 0 failures in the end. One failed on the way, because a test named a picture `.webp` that is now `.avif`. The name was corrected.
- Recorded picture hashes in `scripts/stream-proof.json` were taken again where the change is wanted: 6 for shadow flags, 7 for ground skirts, 34 for the order of the grass tufts. For the tufts I proved that the same tufts are there in another order.

## Not tested

- Real frame times, real phones, a real graphics card.
- The seven commits one by one with the full check on this last base. Only the last one had it.
- A lost graphics context and a hidden tab were only read in the code, not played.
- Movement. All pictures are stills.
- The patches in this folder with the full check, see below.

## Taking one member out

Each patch removes one member from the finished branch: `git apply report/take-out-NAME.patch`. Each applies cleanly alone to the last code commit. Each was checked for types, format and the unit tests of the touched files, on `land/20-beams`, not with the full check. Two patches together may clash, because members share lines.

If only one has to go, it will most likely be crown-core.

## Choices

- Took the landing queue as base instead of main, for the reason given above.
- Used one commit for each member, in the order shadow-lean, leaf-shade, triangle-lean, crown-edges, plants-order, tree-cards, crown-core. The order differs from the task because triangle-lean was ready before plants-order.
- Kept tree-cards, although its gain is small, because it still saves on top of crown-core.
- Kept crown-core off for software renderers, as its author had it.
- Closed the list after five hours without hidden-cells.

## Files outside the list

The list named `foliage.ts`, `grass.ts`, `tree-pool.ts` and `open-scenery.ts`. The members also touch these, all in `src/game` unless a path is given:

- Changed: `terrain.ts` (calls that connect the parts), `engine.ts` (a few lines), `boulders.ts`, `draw-order.ts`, `open-ground.ts`, `palms.ts`, `roaming-meadow.ts`, `section-batch.ts`, `shadow-receiver.ts`, `leaf-outline.ts`, `shadow-layer.ts`, `scripts/stream-proof.json`.
- New: `coarse-ground.ts`, `crown-core.ts`, `leaf-light.ts`, `lean-plants.ts`, `meadow-rows.ts`, `mesh-steps.ts`, `tree-cards.ts`, `scripts/triangle-count.ts`.
- Tests beside them: `coarse-ground`, `crown-core`, `draw-order`, `foliage-pictures`, `foliage`, `grass`, `leaf-light`, `leaf-outline`, `lean-plants`, `light-model`, `meadow-rows`, `mesh-steps`, `roaming-meadow`, `section-batch`, `shadow-layer`, `shadow-receiver`, `tree-cards`, `tree-pool`.

## Worth a look on a real graphics card

1. crown-core on and off: time of a frame in forest and jungle. Look for flicker on near leaves, because the second pass needs exactly the same depth. Try a phone too, where a first depth pass can cost more than it saves.
2. The longest step in forest and jungle while tiles load.
3. The change from tree to light card, and from full to thin shapes, while driving at normal speed.
4. Edges of near crowns in wind and rain.
5. Far leaves for shimmer.
