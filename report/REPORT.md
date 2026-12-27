# Traffic, animals and people: nothing sent in the middle of a pass

Start: `land/23-corner` (fbe1a7c). Branch: `work/traffic-lean`. Three code commits, then this report.

## What was wrong

- 22 to 42 small uploads a frame went out in the middle of a pass. On a card that draws in tiles each one probably ends the pass and starts it again, with the whole target stored and loaded. That is inferred, not measured.
- Only 1.3 of them came from the car bodies. The ground and roadside batches made 19.9 and the bones of people and animals 12.9 (forest by day).
- The batches sorted, culled and wrote their list anew for every draw: shadow, mirror and picture.
- Cars and clothing used a value that is flat across a triangle. Browsers without the new setting write the whole index list anew for it.
- Lamp glows with no light were laid out and drawn by day.
- Shades, animals and birds sent whole buffers, also when little or nothing in them was in use.

## What changed

1. **No flat value** (ea6905e). Paint, lamp and dirt values travel as whole numbers in plain varyings and are rounded once per pixel. The tone of each clothing part is the same at all three corners, so it needs no flat value.
2. **Only the used part of a buffer is sent** (3381141). Glows, shades, people, animals and birds. Glows without light are left out.
3. **All lists go out before the first pass** (855cf2c). A batch sorts and culls once a frame. The mirror and the shadows use the same list and give a count of zero to what they do not see. Places, colours and lists are sent only when they changed. Bones and the shadow buffers of trees and rocks go ahead too.

## Counts

Mean of 300 frames after 1,000 frames of driving, seed 42, Ultra, 1600x900. The drive is the same in every build. Graphics calls were counted, not timed.

| Scene | Build | Uploads inside a pass | Shadow | Picture | Mirror | KB sent |
|---|---|---|---|---|---|---|
| Forest, day | start | 35.78 | 7.24 | 23.87 | 4.68 | 127.2 |
| | 1 | 35.78 | 7.24 | 23.87 | 4.68 | 127.2 |
| | 1 and 2 | 35.78 | 7.24 | 23.87 | 4.68 | 114.0 |
| | 1 to 3 | 0.11 | 0.01 | 0.10 | 0.00 | 107.0 |
| Jungle, day | start | 34.84 | 7.98 | 22.52 | 4.34 | 192.3 |
| | 1 | 34.84 | 7.98 | 22.52 | 4.34 | 192.3 |
| | 1 and 2 | 34.84 | 7.98 | 22.52 | 4.34 | 178.7 |
| | 1 to 3 | 0.10 | 0.00 | 0.07 | 0.02 | 171.4 |
| Forest, night, rain | start | 21.85 | 0.00 | 17.30 | 4.55 | 186.6 |
| | 1 and 2 | 21.85 | 0.00 | 17.30 | 4.55 | 173.6 |
| | 1 to 3 | 0.11 | 0.00 | 0.08 | 0.03 | 171.7 |
| Alpine, summer, day | start | 42.21 | 8.88 | 28.17 | 5.16 | 186.1 |
| | 1 to 3 | 0.05 | 0.00 | 0.01 | 0.04 | 165.8 |
| Alpine, winter, snowfall | start | 35.25 | 0.00 | 30.20 | 5.05 | 200.8 |
| | 1 to 3 | 0.03 | 0.00 | 0.00 | 0.03 | 182.5 |

Draws, parts, passes, triangles and programs are the same in every build. Forest by day has 469.5 draws, 37.1 passes and 245 programs.

What commit 3 moves out of the passes, forest by day, uploads a frame:

| Source | Start |
|---|---|
| Ground and roadside batches | 19.88 |
| Bones of people and animals | 12.86 |
| Shadow buffers of trees and rocks | 1.46 |
| Car bodies | 1.26 |
| Others | 0.30 |

What commit 2 saves, forest by day: 12.3 KB a frame on the shades of cars, people and animals, 0.8 KB on birds, 0.2 KB on glows.

Commit 1 does not show in these counts, because the counting browser has the new setting. In a browser without it the index list of 393,891 entries (1.5 MB) is no longer written anew. I could not measure that here.

## Cost

- Processor, mean of a frame, four runs a build, in both orders. Forest 8.13 to 7.97 ms, jungle 8.16 to 7.69 ms. Runs of one build differ by up to 1.2 ms, so read it as not slower. High quality was used, and uploads cost nothing in this measure.
- Graphics card, an estimate: commit 1 adds a rounding and a few sums to each pixel of a car. The gain should come from the passes that are no longer split.
- No new shader program.

## A fault found and fixed

My first version of commit 3 could lose a car. A list that held only the first part was all zeros, looked unchanged and was never sent. In the jungle a car at 200 m was missing. The branch `work/traffic-lean-2` found it. I took its fix, its kept spheres and its tests into `listed-batch.ts` and `listed-batch.test.ts`. The new test fails on the old version. All pictures and counts here were made after the fix.

## How it was tested

- The full check passed on each commit. On the last one 5,229 unit tests and 14 offline tests passed, none failed.
- 21 pairs of stills, same frame, seed and hour: forest and jungle by day and at night, forest at night in rain, alpine in summer and in snowfall, highlands. Cars at 13, 28, 70 and 200 m. All pairs are the same in every bit, so the mean difference is 0.
- 63,834 batch draws of real drives in forest and jungle were compared with a plain batch. None differed.
- New tests: packing and reading of 4,000 random looks is exact. Each clothing triangle has one tone. No glow by day, every lit lamp has one at night. A still road sends no list. Bones go out once and before the picture. The batch draws the same as a plain one for picture, mirror and shadow.
- Collision was not touched. Its tests pass.

`forest.jpg`, `jungle.jpg`, `alpine-highlands.jpg` and `alpine-winter.jpg` show start (left) and end (right).

## What was not tested

- No real graphics card and no frame rate. The browser tests did not run here.
- Safari and Firefox.
- Stills in quality levels other than Ultra.
- A close car seen from behind while it brakes at night was checked by the tests only.

## Choices made

- Far cars keep their triangles. The bodies draw 3,800 to 7,200 triangles here, and leaner ones would change the picture.
- People and animals stay one draw each, about 12 to 19 a frame.
- With no car in view the batch draws nothing already. It needed no change.
- The wheel tracks in snow still send their texture when they change. It now goes ahead of the passes.
- The roaming meadow, precipitation, particles and far shadows already send only what changed.
- Three code commits instead of one for each saving, because of the limit of four commits.
- `work/traffic-lean-2` has the same three savings on a newer start, and leaner far bodies and joined people as well. It was not made here and I did not change it. **Land one of the two branches, not both.** If its start is the one in use, it is the better one to land.

## Leaving one out

- Commits 1 and 3 revert cleanly, each alone.
- Commit 2 meets a neighbour in one test file. `git apply report/without-commit-2.patch` takes it out. Types and the touched tests pass after that.

## Files outside the traffic and cast files

- `src/game/engine.ts`: one call before the mirror is drawn, and the object it needs.
- `src/game/section-batch.ts`: the batch builds on the new list class.
- `src/game/life.ts` and `src/game/birds.ts`: how the buffers are sent.
- `src/game/life.test.ts` and `src/game/birds.test.ts`: checks for that.
- New: `listed-batch.ts`, `send-ahead.ts`, `send-first.ts` and tests, all in `src/game`.

## Worth a look on a real graphics card

- Frame time in the forest with commit 3 against commit 2. That shows what the split passes cost.
- Brake, turn and head lamps of a close car at night, with multisampling.
- Safari, for commit 1.
