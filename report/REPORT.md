# Calm detail, clean edges, whole crowns, on the faster start

Branch `work/artifacts-rest-3`, from `land/29-glow`. Three code commits and this report.

## What was wrong

- Far cliffs and woodland changed their detail in one step.
- Sky showed through a hill while it changed detail, when its ground was built late.
- Open country grass arrived by the square.
- Far poles broke into floating pieces.
- Grass tips finer than a pixel sparkled.
- Colours at the edge of a shape were read outside the shape. That gave single black or glowing pixels.
- The crowns of the monsoon jungle had curly holes against the sky, by day and in rain (seed 42, near metre 4,892).
- On the wet road a very weak reflection was mistaken for the mark that switches the ambient shade off on glass. That drew light strips from the rear tyres under the bumper and a ragged patch that travelled with the car.

## What changed

Commit 1, "Far detail stays calm and ground edges stay clean":

- Far cliffs and woodland change detail over 2.4 s, near ones over 0.4 s.
- A swap never shows the sky. Only a square with enough distance left gets the slow swap. When a square is taken away near the car, what replaces it is whole at once. A square that has to leave halfway through its arrival counts as whole first.
- Open country grass grows in.
- Far poles stay whole.
- Grass tips finer than a pixel are left out.
- Colours are read inside the covered part of a pixel, also in the short shader of the far mountains.
- Impossible light is written as black. The small addition to `covered-colour.ts` and its test is in this commit.
- The artifact check counts stray pixels. It also runs again: on the start it still asked for a part of the picture chain that has been renamed.

Commit 2, "Crowns against the sky end in leaves instead of curly holes":

- The cut of a crown rim follows the line from the heart of the crown outwards. It can shorten a rim but never opens a hole behind it.
- The rim follows the leaves of the picture.
- The text is shorter than the prepared one, because that one cost 4.2 percent in the depth pass. A test compares both forms at 4,000 places.
- The cut reads only the picture of the leaves. A first version read the tinted colour. Rain changes that tint in one of the two passes over a crown and not in the other, and that gave black specks in the rain. A test now forbids it.

Commit 3, "Wet road keeps its shade behind the wheels":

- A reflection weaker than one percent is written as none, so it can no longer be mistaken for the mark of glass.

## Left out, because the newer steps already solve it

- Whole snow lines on far fjord mountains. The ground shader draws these lines from 620 m, and the far shader has taken over fully at 640 m. They no longer show, so the change would only cost time.
- The helpers that restated materials and prepared ground programs early. The newer program key and the warm-up of the landscape do that work.
- The own program keys for lamps, shadow receivers and fading copies. The newer start solves them in one place.
- The tests that went with these three.

## A fault found on the way

The artifact check in the fjord in rain showed 3 sudden changes in my first merge. Sky showed through a hill in a dot pattern (`hill-first-merge.jpg`). The start has the same fault when ground is built late: in a simulated drive with late builds it had up to 8,707 open places of 518,400, my first merge up to 46,942, and the final code 0 at every speed and pause I tried. A new test drives at 28, 45 and 60 m/s with late builds. It fails on the first merge with 0.92 of a square missing. The final check of the fjord in rain has 0 sudden changes.

## Artifact check, 60 s each, old against new

Stray pixels are the single black or glowing ones.

| Landscape | Stray before | Stray after | Slow seconds before | Slow seconds after |
|---|---|---|---|---|
| Forest day | 1 | 0 | 0 | 0 |
| Forest rain | 0 | 0 | 0 | 0 |
| Jungle day | 2 | 0 | 1 | 0 |
| Jungle rain | 1 | 0 | 0 | 0 |
| Fjord day | 12 | 0 | 3 | 2 |
| Fjord rain | 3 | 0 | 0 | 0 |
| Alpine day | 6 | 0 | 6 | 3 |
| Alpine rain | 23 | 0 | 2 | 0 |
| Highlands day | 3 | 0 | 4 | 0 |
| Highlands rain | 2 | 0 | 0 | 0 |
| Desert day | 4 | 0 | 0 | 0 |
| Desert rain | 8 | 0 | 0 | 0 |
| Canyon day | 7 | 0 | 6 | 0 |
| Canyon rain | 19 | 0 | 0 | 0 |
| All | 91 | 0 | 22 | 5 |

Sudden changes: 0 before and 0 after. Crawling regions: 1 before (alpine day), 0 after.

## Sixty frames in a row at 100 km/h

Nothing pops in forest, jungle or fjord, before or after. I also counted small squares of the picture that jump by more than 20 of 255 for one frame and back. Before and after: forest 205 and 205, jungle 550 and 515, fjord 374 and 454. In the fjord the two drives began 1.8 m apart. Over the same stretch of road it is 342 and 360, and away from the picture edge 32 and 31. These squares lie mostly at the right edge, where posts and bushes rush past.

## Stills

The shot after reuses the saved place of car and camera, the lens, the wind and the sky clock of the shot before. The place used is off by 0 in all of them.

- `landscapes.jpg`: all seven landscapes, forest and jungle also in rain.
- `crowns.jpg`: the crowns near metre 4,892, enlarged.
- `far-detail.jpg`: far poles, slopes and cliffs, enlarged.
- `wet-road.jpg`: the road behind the rear wheels, enlarged.
- `sixty-frames.jpg`: frames 0, 20, 40 and 59 of the drives.
- `hill-first-merge.jpg`: the fault described above, from my first merge. It is not in the final code.

The dark, dense look stays. In the upper half of the jungle pictures at most 0.16 percent of the pixels turn from leaf to sky on balance, and the mean light rises by at most 0.6 percent. The forest changes by at most 0.1 percent in light.

## Cost

- Shader sums of a pixel: at most 0.77 percent more in every landscape. Most of the picture is at 0.3 percent.
- Shader sums of a corner: leaves 0.5 percent more, grass 0.9 percent more.
- One case is over the limit of 1 percent: the corner of far poles and signs, 18 to 30, 31 to 44 and 15 to 27 sums. These texts are tiny, so 12 or 13 sums are a large share. Few corners use them.
- No program is built late: 0 after the first 5 s in all seven landscapes, before and after, in 40 s at 200 km/h.
- No line for one landscape stands in the text of another. The tests for this pass.
- Draw calls: 1.1 to 2.1 percent more, because far squares overlap for 2.4 s instead of 0.4 s.
- CPU for a frame in the software stand-in, mean of the quieter of two rounds, before and after in ms: forest 10.95 and 10.96, jungle 10.35 and 10.78, fjord 10.94 and 11.00, alpine 10.01 and 10.40, highlands 9.32 and 9.69, desert 8.47 and 8.56, canyon 10.17 and 10.28. So expect up to 0.4 ms more a frame. Most of it is in the draw calls. This is above noise in jungle, alpine and highlands.
- Loading: the longest frame is not longer in any of the seven landscapes. In the jungle a first run showed one road step of 79 ms against 60. In three more rounds it took 52 to 59 ms with both builds, and the longest frame was 156.3 and 156.7 ms, so that was noise. These times are of a still clock that loads everything at once, not of the real game.
- The step that swaps woodland squares takes 0.004 to 0.014 ms more a frame on average. Its worst case rose from 2.5 to 2.6 ms in the forest, and by at most 0.23 ms anywhere.
- `stream-steps --bare` shows a larger rise for this step, 19 to 24 ms at worst in the forest. That mode does not draw, so uploads are never sent, the waiting list grows, and taking a square away walks through it. With drawing on this does not happen. Read the numbers with drawing on.

## Tests

- Full check of the last code commit `c6fce61`: 5,516 tests and 14 offline tests pass, 0 fail.
- Commit 1 went through the hook with 5,511 and 14. Commits 2 and 3 were put on top again unchanged after commit 1 was amended with the repair of the hill. That step does not run the hook, so I ran the full check by hand on the result.

## Choices made

- The repair of the hill went into commit 1, to stay within four commits.
- The branch was force-pushed for this. It holds only my own work.
- Old and new were measured from separate builds on the same machine.
- One of my picture scripts left the contact shadow of the car behind. It looked like a dark patch on the road. The script was corrected and the stills were taken again.

## Files outside the ones named in the task

The task named ground, grass, foliage, terrain, roaming-meadow, road-surface and covered-colour. These others changed too, most of them already in the commit I took over:

- `src/game/lod-field.ts` and test: slow swaps and the repair of the hill.
- `src/game/slender.ts` and test: new, whole poles and fine grass tips.
- `src/game/far-shader.ts` and test, `far-probe.ts`, `far-ground.test.ts`: colours inside the covered part, in the short far shader.
- `src/game/utility.ts`, `boulders.ts`, `draw-order.ts` and test, `shader-choice.ts`, `shader-probe.ts`: small call sites.
- `src/game/engine.ts`: small call sites.
- `scripts/artifacts.ts`, `artifact-regions.ts` and test, `dark-patches.ts`, `triangle-count.ts`: the checks.
- `scripts/stream-proof.json`: new marks, because roadside poles carry one more value.
- `docs/performance.md`, `docs/world.md`.

## Not tested

- The browser tests, which need a graphics card.
- Real frame times. This machine has none to give.
- Dusk, night, snow and the other seasons in the artifact check.

## Worth a look on a real graphics card

- In the jungle in rain, on the left near metre 4,920, one gap between two crowns is larger than before (`crowns.jpg`, last row). Its edge is now made of leaves.
- Far poles look thicker and darker than before. They are kept at one and a half pixels.
- Tyre tracks and reflections on the wet road, on Ultra.
- The artifact check does not notice black specks inside crowns. I found those by eye.
- The frame time at a moment when many far squares change detail.

## The old branch `work/no-artifacts-2`

Only one whole change of it is missing on purpose: whole snow lines on far mountains (426c798), for the reason above. Everything else is here or was replaced by something newer:

- The older forms of the haze on wires (62b1ec6, 03f3a66). The later form is in.
- The older grain of the crowns (707b188, 2476808). The newer one is in.
- Older numbers for the start and reach of the far ground and the edge of the shadows. The newer steps set their own.
- Older lines of the artifact check, replaced by later ones.

So the branch can be deleted.
