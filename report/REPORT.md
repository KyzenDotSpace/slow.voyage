# Fewer shader programs at the first start

Branch work/program-share-2, from main 3504d2b. It takes over the saved branch work/program-share-save.

## Result

| Ultra, noon | main | now |
| --- | --- | --- |
| programs before the first frame | 139 to 141 | 137 to 139 |
| of these, programs the first frame waits for | all | 107 to 109 |
| of these, built one after the other inside the first draw | 30 | 5 |
| programs built in the first ten seconds of the drive | 98 or 99 | 0 |
| all programs of a run | 250 to 253 | 209 to 212 |
| shader text of a run | 23.3 to 23.7 MB | 19.2 to 19.6 MB |

- At most 150 before the drive: met in all 24 cases. The highest count is 139. Main was already below 150 when this work started.
- None in the first ten seconds: met in all 24 cases. See "Not solved" for people and animals.
- Programs after the first drawn frame: 111 before, 72 now on Ultra. 94 before, 72 now on High. It does not rise.
- Picture: 54 pairs, all the same in every bit.
- From the click to driving in 2.0 s: not proven. A model of a driver on this slow machine gives 0.7 s and 1.2 s less, see "Time". It needs a real machine.

The total before the first frame hardly falls on Ultra. In rain it is one higher than on main. About 40 programs are gone, but about 30 that main built during the drive are now asked for before it. The drive does not wait for those 30.

## What was wrong

- Many programs were built twice for the same picture: tinted and plain shadows, the back and the front of flat things, road sections alone and in their batch, traffic for the wrong picture.
- The drive waited for programs that the first picture does not show, such as the hidden cabin.
- The passes of the picture were built one after the other inside the first draw. Each one held up the page.
- 80 to 99 programs were built while the player was already driving.

## What changed

1. Commit "Share shader programs that draw the same thing" (1-share.patch)
   - Shadows are drawn without the colours of the mesh. A shadow never reads them.
   - Rain, skid marks and the brake glow are drawn in one pass, not two. This also saves draw calls.
   - Road sections ask only for the program of the batch that draws them.
   - Traffic asks for its programs for the picture it is drawn into.
   - The brake calipers are asked for ahead. Main built them inside a draw.
2. Commit "Ask early for what the drive needs and later for the rest" (2-order.patch)
   - The first frame no longer waits for the cabin, the paint of the live mirror and the traffic. They are asked for just before the drive opens.
   - Bikes, other cabins and the plain picture for Low wait until ten seconds into the drive. On the start screen they do not wait.
   - A drive that stays slower than 40 frames a second for 1.5 s stops waiting, because it may soon fall to Low and need those programs.
3. Commit "Ask for the passes of the picture with everything else" (3-passes.patch)
   - The passes of Ultra and High are asked for together with the scene. They link side by side.

No shader text changed. No define was added. Two programs were joined only where the text for each pixel was already the same or the difference was never read.

Patch 3 needs patch 2. Patch 2 needs patch 1. To drop one, drop those after it too, or revert it by hand.

## What was taken from the saved branch, and what was not

- Its step about the glow is not here. The clash in cinema.ts is solved on the form that main has.
- The sharing is taken over nearly as it was.
- Its order of the start was replaced. The review found three faults:
  - It asked for the hidden cabin and the High passes in idle time after the first frame. That is inside the first ten seconds when the player clicks at once.
  - Before the click the view is always the cinematic one. A player who keeps the cockpit view would have had the cabin programs built inside the first drawn frame of the drive.
  - A change of view, or a fall to High, in the first seconds would have met programs that were not there yet.

## Counts

Columns: before the first frame, built inside the first draw, after the first frame but before the click, in the first ten seconds, later, all, MB before, MB all, MB in the first ten seconds. "Later" was followed to 660 frames on main and 800 frames now, because the late ones now start after 600.

```
case | before | in first draw | after frame 1 before click | in first 10 s | later | all | MB before | MB all | MB 10 s
high-alpine-day-clear        main   | 128 | 17 | 13 | 82 | 0 | 223 | 10.91 | 21.43 | 9.09
high-alpine-day-clear        now    | 109 | 5 | 13 | 0 | 60 | 182 | 9.03 | 17.37 | 0.00
high-alpine-day-rain         main   | 119 | 8 | 13 | 81 | 0 | 213 | 10.70 | 21.19 | 9.06
high-alpine-day-rain         now    | 104 | 0 | 13 | 0 | 60 | 177 | 8.89 | 17.22 | 0.00
high-alpine-night-clear      main   | 128 | 17 | 13 | 82 | 0 | 223 | 10.91 | 21.43 | 9.09
high-alpine-night-clear      now    | 109 | 5 | 13 | 0 | 60 | 182 | 9.03 | 17.37 | 0.00
high-fjord-day-clear         main   | 127 | 17 | 13 | 81 | 0 | 221 | 10.80 | 21.21 | 8.97
high-fjord-day-clear         now    | 108 | 5 | 13 | 0 | 59 | 180 | 8.92 | 17.13 | 0.00
high-fjord-day-rain          main   | 118 | 8 | 13 | 80 | 0 | 211 | 10.59 | 20.97 | 8.94
high-fjord-day-rain          now    | 103 | 0 | 13 | 0 | 59 | 175 | 8.77 | 16.98 | 0.00
high-fjord-night-clear       main   | 127 | 17 | 13 | 81 | 0 | 221 | 10.80 | 21.21 | 8.97
high-fjord-night-clear       now    | 108 | 5 | 13 | 0 | 59 | 180 | 8.92 | 17.13 | 0.00
high-forest-day-clear        main   | 126 | 17 | 13 | 81 | 0 | 220 | 10.66 | 21.04 | 8.95
high-forest-day-clear        now    | 107 | 5 | 13 | 0 | 59 | 179 | 8.79 | 16.98 | 0.00
high-forest-day-rain         main   | 117 | 8 | 13 | 80 | 0 | 210 | 10.45 | 20.80 | 8.92
high-forest-day-rain         now    | 102 | 0 | 13 | 0 | 59 | 174 | 8.64 | 16.84 | 0.00
high-forest-night-clear      main   | 125 | 16 | 13 | 81 | 0 | 219 | 10.66 | 21.04 | 8.95
high-forest-night-clear      now    | 107 | 5 | 13 | 0 | 59 | 179 | 8.79 | 16.98 | 0.00
high-jungle-day-clear        main   | 126 | 17 | 13 | 81 | 0 | 220 | 10.64 | 20.99 | 8.92
high-jungle-day-clear        now    | 107 | 5 | 13 | 0 | 59 | 179 | 8.77 | 16.95 | 0.00
high-jungle-day-rain         main   | 117 | 8 | 13 | 80 | 0 | 210 | 10.42 | 20.75 | 8.89
high-jungle-day-rain         now    | 102 | 0 | 13 | 0 | 59 | 174 | 8.63 | 16.80 | 0.00
high-jungle-night-clear      main   | 126 | 17 | 13 | 81 | 0 | 220 | 10.64 | 20.99 | 8.92
high-jungle-night-clear      now    | 107 | 5 | 13 | 0 | 59 | 179 | 8.77 | 16.95 | 0.00
ultra-alpine-day-clear       main   | 141 | 30 | 13 | 99 | 0 | 253 | 11.08 | 23.70 | 11.19
ultra-alpine-day-clear       now    | 139 | 5 | 13 | 0 | 60 | 212 | 11.31 | 19.64 | 0.00
ultra-alpine-day-rain        main   | 133 | 22 | 13 | 98 | 0 | 244 | 10.87 | 23.47 | 11.16
ultra-alpine-day-rain        now    | 134 | 0 | 13 | 0 | 60 | 207 | 11.16 | 19.50 | 0.00
ultra-alpine-night-clear     main   | 141 | 30 | 13 | 99 | 0 | 253 | 11.08 | 23.70 | 11.19
ultra-alpine-night-clear     now    | 139 | 5 | 13 | 0 | 60 | 212 | 11.31 | 19.64 | 0.00
ultra-fjord-day-clear        main   | 140 | 30 | 13 | 98 | 0 | 251 | 10.97 | 23.48 | 11.08
ultra-fjord-day-clear        now    | 138 | 5 | 13 | 0 | 59 | 210 | 11.19 | 19.40 | 0.00
ultra-fjord-day-rain         main   | 132 | 22 | 13 | 97 | 0 | 242 | 10.76 | 23.25 | 11.05
ultra-fjord-day-rain         now    | 133 | 0 | 13 | 0 | 59 | 205 | 11.05 | 19.26 | 0.00
ultra-fjord-night-clear      main   | 140 | 30 | 13 | 98 | 0 | 251 | 10.97 | 23.48 | 11.08
ultra-fjord-night-clear      now    | 138 | 5 | 13 | 0 | 59 | 210 | 11.19 | 19.40 | 0.00
ultra-forest-day-clear       main   | 139 | 30 | 13 | 98 | 0 | 250 | 10.83 | 23.31 | 11.05
ultra-forest-day-clear       now    | 137 | 5 | 13 | 0 | 59 | 209 | 11.06 | 19.25 | 0.00
ultra-forest-day-rain        main   | 131 | 22 | 13 | 97 | 0 | 241 | 10.62 | 23.08 | 11.02
ultra-forest-day-rain        now    | 132 | 0 | 13 | 0 | 59 | 204 | 10.92 | 19.11 | 0.00
ultra-forest-night-clear     main   | 139 | 30 | 13 | 98 | 0 | 250 | 10.83 | 23.31 | 11.05
ultra-forest-night-clear     now    | 137 | 5 | 13 | 0 | 59 | 209 | 11.06 | 19.25 | 0.00
ultra-jungle-day-clear       main   | 139 | 30 | 13 | 98 | 0 | 250 | 10.80 | 23.26 | 11.03
ultra-jungle-day-clear       now    | 137 | 5 | 13 | 0 | 59 | 209 | 11.04 | 19.22 | 0.00
ultra-jungle-day-rain        main   | 131 | 22 | 13 | 97 | 0 | 241 | 10.60 | 23.03 | 11.00
ultra-jungle-day-rain        now    | 132 | 0 | 13 | 0 | 59 | 204 | 10.90 | 19.08 | 0.00
ultra-jungle-night-clear     main   | 139 | 30 | 13 | 98 | 0 | 250 | 10.80 | 23.26 | 11.03
ultra-jungle-night-clear     now    | 137 | 5 | 13 | 0 | 59 | 209 | 11.04 | 19.22 | 0.00
```

What each step gives alone, forest, noon, Ultra, before the first frame and in the first second:

| Build | before | inside the first draw | after, 60 frames |
| --- | --- | --- | --- |
| main | 139 | 30 | 57 |
| 1 | 118 | 28 | 53 |
| 1 and 2 | 137 | 19 | 13 |
| 1, 2 and 3 | 137 | 5 | 13 |

The 13 are ten for bikes, and three for people and deer. In this test all of them come before the click.

## Time

scripts/start-line.ts, warm visit, middle of 3 rounds, builds taken in turn. No real driver: each program costs 25 ms of link time on 4 lanes. The processor scores 4.4, a fast desktop scores 9 or more.

| From load to the first driving frame | main | 1 | 1 and 2 | all |
| --- | --- | --- | --- | --- |
| forest | 5125 ms | 5347 ms | 5010 ms | 4425 ms |
| alpine | 5309 ms | 4770 ms | 4708 ms | 4141 ms |
| page held up by programs, forest | 855 ms | 462 ms | 461 ms | 203 ms |
| page held up by programs, alpine | 532 ms | 454 ms | 455 ms | 203 ms |

Rounds differ by up to 1.5 s, so small steps between neighbours are noise. The full set was the fastest build in all six rounds.

## Cost

- Processor time per frame: two property writes for each tinted shadow draw, and one draw call fewer for each of rain, skid marks and brake glow in view. It was not timed alone.
- Graphics card: nothing added per frame.
- Just before the drive opens: about 30 programs are asked for in one go. Nobody waits for them, but the page spends time on their text. That time is inside the numbers above.

## How it was tested

- The full check ran before each commit: lint, yaml, types, unit tests and offline tests. Unit tests passed: 5401, 5407 and 5408. Offline tests passed: 14 each time. None failed.
- New tests count the programs of the ground in four landscapes, prove that the early mirror paint is the paint of the live mirror at both sizes, and prove that Ultra builds nothing new when it draws after asking. They also pin the ten second wait and its early end.
- 48 counts: High and Ultra, noon, night and rain, alpine, forest, fjord and jungle, on main and now.
- 54 picture pairs at frames 2, 60 and 130, 960 by 540, software renderer: Ultra in all 12 cases, the cockpit in jungle, winter in alpine, and one case for each landscape on High. All the same in every bit. A first set of pairs was thrown away because its frames were black.
- Low, forest, noon: 117 programs before the first frame on main, 96 now. In the first ten seconds 13 on main, none now.
- A change to the cockpit five frames after the click, Ultra, forest: nothing is built.
- A trial merge with main at ecf8fc3: types are clean, 77 tests in the nine files closest to both sides pass, and the counts of Ultra in alpine and High in jungle rain are the same as on the branch. The full check was not run on the merge.

## Not tested

- A real graphics card. No frame rate was measured.
- The browser tests. They cannot finish here.
- A fall to High or Low in the first ten seconds, in the browser.
- Low as pictures.
- High in the other eight cases as pictures.

## Not solved

- People, deer and other animals bring their own materials. Their three programs are built when the models arrive after the first frame. When the click comes before that, they fall into the drive. They are asked for aside and are not built inside a draw.
- Vehicles for the garage are still prepared when the car stands still, as on main. That can fall into the first ten seconds when the player does not drive off.
- Five small shadow programs are still built inside the first draw.

## Choices

- The cabin stays among the programs asked for early. Leaving it out would save 10 programs, but the first change to the cockpit would then stop the picture.
- Main gained two commits (7bef4e5, ecf8fc3) during the work. The branch was not moved onto them, so that the numbers fit the code. It merges without a clash.
- While testing, one of my own runs was once stopped by a name pattern instead of its number. Nothing else was hit.

## Files

The task named no list of files. Changed: ask-passes.ts (new), cinema.ts, disc-glow.ts, draw-variants.ts, engine.ts, precipitation.ts, reflection-probe.ts, shadow-twins.ts, shafts.ts, sky.ts, specimens.ts, start-order.ts, terrain.ts, traffic.ts, tyre-trail.ts, ultra.ts, all in src/game. Tests: draw-variants, last-pass, program-count (new), start-order.

## Worth a look on a real graphics card

- The time from the click to driving on a warm start.
- The first second of the drive: the 30 programs asked for last still link then.
- The first change to the cockpit right after the click.
- Rain, skid marks and brake glow, now in one pass.

## Pictures

Left is main, right is now. sheet-day.jpg: noon in alpine, forest, fjord, jungle. sheet-night-rain.jpg: night in alpine and forest, rain in fjord and jungle. sheet-other.jpg: cockpit, winter, High in jungle, High in fjord rain.
