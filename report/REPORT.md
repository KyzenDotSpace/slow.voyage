# Ground and road, second round

Start: `origin/land/28-lean-shafts` (4d5dab7). Branch: `work/ground-3`.

## Result

- Forest: the ground and road cost 22 percent less by count, 1551 to 1216 per picture pixel.
- Jungle: 14 percent less, 1416 to 1213.
- The picture is the same. The largest mean difference in twelve scenes is 0.0074 out of 255.
- This is not a second saving of 1.4 ms. If time follows the count, and ground and road now take about 1.3 ms in the forest (2.7 minus the 1.4 of the first round), it is about 0.3 ms. That is an estimate. Nothing was timed on a graphics card.
- 16.7 ms needs more than this. The road is now 76 percent of the count in the forest and 94 percent in the jungle, so the next large step has to come from the road.

## What was wrong

- The open ground was drawn before the trees. Most of it was shaded and then covered.
- The soft shadow worked out a sine and a cosine for each of its five reads, always of the same angle.
- The sky was read with directions that were brought to length one for nothing, and turned twice.
- The light of the land was looked up from the view position turned back into the world, although ground and road already know their place. It was looked up in every pixel, although it changes over 16 metres.
- Forest, alpine, highlands and fjord carried the snow text all year.
- The road worked out a bump, a middle joint and the mirror of a low sun in pixels where they add nothing.

## What changed

Counts are weighted: a texture read 16, a sum or product 1, a division 6, a root 8, a sine 14, a branch 2. They are for high quality, chase view, km 2, seed 42, a clear summer day, scaled to 2937 pixels wide. "Per picture pixel" is the cost of all shaded pixels divided by all pixels of the picture.

| Forest                                   | start | commit 1 | commits 2 and 3 |
| ---------------------------------------- | ----- | -------- | --------------- |
| Road, per road pixel                     | 2511  | 2348     | 2113            |
| Road, reads per road pixel               | 27.2  | 27.2     | 25.2            |
| Ground beside the road, per its pixel    | 1961  | 1807     | 1732            |
| Open ground, share of the picture shaded | 7.4 % | 1.9 %    | 1.9 %           |
| All, per picture pixel                   | 1551  | 1331     | 1216            |

| Jungle                                   | start | commits 1 to 3 |
| ---------------------------------------- | ----- | -------------- |
| Road, per road pixel                     | 2944  | 2573           |
| Road, reads per road pixel               | 28.0  | 26.0           |
| Ground beside the road, per its pixel    | 1955  | 1760           |
| Open ground, share of the picture shaded | 1.5 % | 0.1 %          |
| All, per picture pixel                   | 1416  | 1213           |

### Commit 1: fewer sums, and hidden ground is not shaded

- Draw order: open ground comes after trees and trunks and before the blades of grass. Forest: 5.5 percent of the picture is no longer shaded as ground, but 2.2 percent more is shaded as trunk. The table does not contain the trunks. This saves about 127 per picture pixel of ground. To leave it out alone: `without-draw-order.patch`.
- Shadow, sky, light of the land, powers written as products and a shorter footprint: together about 94 per picture pixel in the forest (road 72, ground beside it 22, with small changes in the open ground). These give the same numbers as before apart from rounding.
- Snow is in the text of ground and road only in a season that has it. It costs nothing in the count, because a uniform already skipped it. It makes the summer text more than 1000 characters shorter. To leave it out alone: `without-season-text.patch`; the tests for it in `ground-blocks`, `ground-lean`, `shore`, `ground-reads` and `season-change` then have to go too.

### Commit 2: the road

- About 103 per picture pixel in the forest.
- The broad half of the patch noise and the light of the land are worked out at the corners of the mesh.
- A bump is left out when it tilts the surface by less than a thousandth.
- The middle joint is worked out only near the middle of the road.
- The mirror of a low sun is worked out only on wet or sunlit road.

### Commit 3: the ground beside the road

- About 10 per picture pixel in the forest.
- The light of the land comes from the corners of the mesh, and slight bumps are left out.
- The open ground keeps its look-up in each pixel, because its mesh is too coarse.

Commit 3 needs commit 2, because it uses the same helpers. Commit 2 can stay without commit 3. Nothing measures the two apart; the split is by the road and ground rows of the table.

### Commit 4: a change of season

What was wrong: commit 1 writes snow into the text only in winter, so summer to winter in Settings asks for new programs of ground, verge, road and paint. Four of them were finished in the middle of drawing. The first frame then took 1.1 to 1.2 seconds here, and about 0.8 seconds of it was waiting for programs. The start branch did not have this.

What changed: the land now says whether its ground or road needs new programs. If so, they are built and finished in the background and the old picture stays until then, for at most 8 seconds instead of 1.5. A change of landscape waits the same way. A season without new programs, such as summer to autumn, or any season in jungle, desert or canyon, waits for nothing.

Checked with the software renderer while driving, in forest, alpine, highlands and fjord, by day and by night. "Ground and road programs" counts verge, road, paint and open ground, with all their variants.

| Change                                     | ground and road programs built | finished while drawing | old picture held | longest frame   |
| ------------------------------------------ | ------------------------------ | ---------------------- | ---------------- | --------------- |
| To winter, start branch, 8 drives          | 0 to 1                         | 0                      | 0 ms             | 310 to 428 ms   |
| To winter, commit 1, forest, day and night | 4                              | 4                      | 0 ms             | 1121 to 1208 ms |
| To winter, now, 8 drives                   | 14 to 15                       | 0                      | 590 to 1073 ms   | 353 to 540 ms   |
| To summer, start branch, 8 drives          | 6 to 8                         | 0                      | 0 ms             | 269 to 398 ms   |
| To summer, now, 8 drives                   | 8 to 9                         | 0                      | 244 to 443 ms    | 242 to 414 ms   |

- When they are built: to winter, the first ones 32 to 131 ms after the change, before the new picture shows. The rest are variants for the mirror and lower quality, built behind the running picture until about 14 seconds after the change.
- More programs are built than commit 1 needed at once, because the variants that come up later in a drive are made ready too.
- Two other programs, not of ground or road, are still finished while drawing on a change to winter. They cost 23 to 62 ms together and do so on the start branch too.
- Start in winter, forest by day and fjord by night: 9 ground and road programs on both sides, none finished while drawing.
- Change of landscape, start branch and now: alpine to jungle finished 5 ground and road programs while drawing (356 ms), now 0. Forest to alpine and fjord to highlands: 0 on both sides. Alpine from winter to summer after such a change: one is still finished while drawing, 62 ms.
- In the 48 pictures of the two sheets, taken from right after a change until it has settled, no ground is black or missing. Sheets: `season-by-day.jpg`, `season-by-night.jpg`.

One pause is left. After the new programs are ready, the first draws with them block the page here for 3.5 and then 2.2 seconds, under the blend from the old picture. Over the eight drives the longest pause between two frames is 3.9 to 7.0 seconds to winter; on the start branch it is 1.2 to 1.5. It comes from the winter text of commit 1, not from commit 4: commit 1 alone has pauses of 4.0 and 2.1 seconds. The likely reason is that the software renderer translates each program at its first draw. That was not proven, and a graphics card may be much quicker. If the pause can be seen there, `without-season-text.patch` takes the cause away.

## Cost

- No new pass, texture, target or draw. The same 220 programs are linked on the measured drive.
- Processor time a frame, forest, three rounds each: 14.8 ms before and 15.2 ms after. Single rounds of the same build are up to 1.8 ms apart, so this shows no change. No work was added per frame.
- Each corner of the road costs three more reads, each corner of the ground beside it one more.
- A change of season into or out of winter now links new programs for ground and road in the four landscapes with snow. Before, only a change of landscape did. See commit 4. It adds no work to a frame.

## How it was tested

- The full check of commit 1: 5492 unit tests and 14 offline tests, all passed. Commits 2 and 3 went through the same check: 5494 unit tests and 14 offline tests each, all passed. Commit 4: 5496 unit tests and 14 offline tests, all passed.
- Stills of the start branch and the end of the work, same frame, seed and hour, 734 by 425 pixels, software renderer:

| Scene                       | mean difference | largest | pixels over 8 |
| --------------------------- | --------------- | ------- | ------------- |
| Forest, day, km 2           | 0.0016          | 11      | 0.0006 %      |
| Jungle, day, km 2           | 0.0017          | 34      | 0.0003 %      |
| Forest, cockpit, km 4       | 0.0009          | 5       | 0             |
| Forest, winter, km 3        | 0.0037          | 7       | 0             |
| Forest, rain, km 5          | 0.0010          | 1       | 0             |
| Forest, night, km 6         | 0.0002          | 1       | 0             |
| Jungle, rain at night, km 3 | 0.0003          | 1       | 0             |
| Alpine, winter, km 2        | 0.0074          | 11      | 0.0006 %      |
| Highlands, sunset, km 2     | 0.0051          | 16      | 0.0003 %      |
| Desert, day, km 2           | 0.0040          | 1       | 0             |
| Canyon, dawn, km 2          | 0.0019          | 1       | 0             |
| Fjord, day, km 2            | 0.0021          | 9       | 0             |

- After these stills one gate of the middle joint was written more simply. The forest and jungle rows and the counts were taken again with the final code. The other ten rows were not; the gate is wider than the line it guards, so the line is zero wherever it is skipped.
- The first check of commit 2 failed in one test, `road-lean`, because the line helper had been split. The helper is back as it was and the test is unchanged.
- The film grain and the mirror were held at the same step for every still. Without that, two runs of the very same build differ by 1.75. With it they differ by 0.
- Sheets: `forest-and-jungle.jpg`, `weather-and-night.jpg`, `other-landscapes.jpg`. The third column is the difference times 16.
- New tests: `shadow-turn`, `known-place`, `slight-tilt`, the change of season in `ground-blocks`, and `season-change` (which changes ask for new programs, and that they are made ready first).

## Not tested

- The browser tests. They need a graphics card.
- Real frame times on any graphics card.
- Motion. The stills are single frames; no film was compared.
- Low and ultra quality, and full size stills.
- The change of season on a graphics card. All its times are from the software renderer on two cores, so only the counts can be carried over.

## Choices

- Tried and left out: the grain of the road at the corners. It changed the colour by up to 0.65 out of 255 on average in the road test, against a limit of 0.15.
- Tried and left out: the ground beside the road after the trees. It saved 0.9 percent of the picture and cost 1.9 percent more rocks and plants.
- Not done: slow tints of the ground at the corners. It would pass the fifteen interpolated rows that every device has.
- Not done: a baked texture around the car. The slow noise was already at the corners, and most of what is left is light, shadow and detail that cannot be baked.
- The count charges about 80 a pixel for lamps that are off. That is too much, but it is the same on both sides.

- Commit 4 was asked for after the first report. The first report was taken out of the branch and replaced by this one, because its tables were not in the format of the project and stopped the check. The branch was force-pushed for that. Commits 1 to 3 are the same.
- The wait is limited to 8 seconds. After that the new picture is drawn even if a program is not ready.

## Tests whose expectation changed

- `draw-order`: open ground now comes after the plants.
- `shore`: the key of the summer ground contains `bare-`. Two tests about snow now read the winter text, because summer has none. Their checks are the same.
- `far-shader`: the far text is compared with the winter text, which is the text it was compared with before.
- `ground-reads`, `ground-lean`, `ground-blocks`: they ask for the text of the season they test.
- `road-reads`: it cuts the text at a new line. The limits are the same.
- `long-drive`: the test of the tunnel meadow already failed on the start branch. The file is now the one of `origin/land/29-glow`, unchanged.

No limit was raised.

## Files outside the list

The list was `ground.ts` and the road part of `road-surface.ts`.

- `shadow-receiver.ts`: one call to turn the pattern once.
- `terrain.ts`: hands the season to the road, says when ground or road need new programs, and lists them.
- `engine.ts`: makes these programs ready before the picture changes.
- `draw-order.ts`: one new rank for the open ground.
- `plain-light.ts`: the sky and the place of the land light.
- `ground-blocks.ts`: which season has snow.
- `steady-bump.ts`: exports its text.
- `ground-probe.ts`, `far-probe.ts`: test helpers that must know the new parts.
- `docs/performance.md`: the new rules.
- The tests named above.
- New: `shadow-turn.ts`, `known-place.ts`, `slight-tilt.ts` and their tests, and `season-change.test.ts`.

## Worth a look on a real graphics card

- The frame time of the forest with and without `without-draw-order.patch`. Leaves with holes behave differently there, and the trunks give part of the gain back.
- The road in low sun while driving, at the edge between shadow and light.
- The first seconds after a change into winter: is there a pause while the old picture blends into the new one?
