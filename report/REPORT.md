Steering, grip, braking and the chase camera on the road are not touched. All three feel scripts give the same numbers as main.

# Thin walls

## What was wrong

- A car lying on its side at a steep wall was pushed up and out over the top. Worst case on main: a bus, 233 m high, 285 m of free energy.
- A car below a bridge was read as standing on the deck and jumped onto it. On main a roadster jumps from 20.9 m to 49.6 m in a tenth of a second. The first version of the repair, as given, reached 159 m at this place, and the steep bank half alone 77 km.
- The piers and arches of bridges were drawn but not solid.
- A car rolling over in the air read the ground along its own up direction. That line could meet a wall 47 m to the side. The car then jumped there, 50 m up in one step. Main does this too. In the new test main jumps from 30 m to 186 m. In one start moved by 1 cm it reached 9,552 m in seven jumps.

![Heights over time](heights.png)

![Under the bridge](bridge.jpg)

## What changed

- A tipped car leaves a wall by the side it came in. The wheels of a tipped car read the ground straight below.
- A wheel that is lifted by the ground pays for the climb with speed. If the difference in speed is below 0.5 m/s it acts exactly as on main.
- A car more than 1 m under a deck stays under it, until it is less than 0.3 m under it.
- Piers, columns and arches are solid for a car under a bridge. They come from the same layout as the drawing. The drawing is the same as on main: 101 pieces, 2,484,480 numbers, same check sum.
- A wheel that seems buried by more than 0.5 m must have a part of its tread under the ground. If not, it reads the ground straight below.
- No caps on height or speed.

Everything comes from the seed and the place. There is no randomness and nothing depends on picture quality, frame rate or loading order. So a bridge is solid in the same places in every browser.

## The count

Every figure was counted on this one machine, with bun 1.4.2. "Banks" is main with the steep bank half only.

| 3,528 real starts | main | banks | repaired |
| --- | --- | --- | --- |
| tipped over | 253 | 283 | 272 |
| at rest or on wheels at the end | 3525 | 3525 | 3525 |
| the same, without those still turning | 3525 | 3525 | 3524 |
| on wheels after tipping | 64 | 66 | 66 |
| hops over 0.3 m | 58 | 55 | 55 |
| starts with a hop | 27 | 32 | 34 |
| highest hop, m | 17.13 | 77513.69 | 9.97 |
| starts over 3 m | 227 | 213 | 206 |
| greatest height, m | 30.54 | 77513.69 | 28.79 |
| in the air at 20 s | 3 | 7 | 5 |
| in the air at the end | 3 | 6 | 3 |

| 2,592 wall and face starts | main | repaired |
| --- | --- | --- |
| over 0.3 m of free energy | 146 | 24 |
| most free energy, m | 285.03 | 0.46 |
| highest, m | 233.2 | 2.4 |
| not at rest after 20 s | 6 | 0 |

| Gentle slope and canyon mouths, for information | without | with |
| --- | --- | --- |
| gentle slope, 864 starts, never at rest in 20 s | 17 | 24 |
| mouths, 2,592 starts, tipped over | 1067 | 1059 |
| mouths, over 0.3 m of energy in one step | 35 | 25 |
| mouths, over 1 m of energy in one step | 5 | 2 |
| mouths, most energy in one step, m | 3.43 | 1.41 |
| mouths, over 3 m high | 807 | 800 |
| mouths, greatest height, m | 20.32 | 20.72 |
| mouths, rolls on forever | 0 | 0 |

The mouths ran on the tunnel version, with the same changes put into it.

### Earlier counts

| Real starts, repaired side | patch as given | with the bridge | final |
| --- | --- | --- | --- |
| tipped over | 283 | 283 | 272 |
| at rest or on wheels | 3523 | 3524 | 3525 |
| hops | 60 | 46 | 55 |
| starts with a hop | 31 | 29 | 34 |
| highest hop, m | 159.35 | 10.02 | 9.97 |
| starts over 3 m | 211 | 208 | 206 |
| greatest height, m | 159.35 | 31.38 | 28.79 |
| in the air at 20 s | 8 | 6 | 5 |
| in the air at the end | 6 | 5 | 3 |

A count between the last two, before the reading in the air was repaired, had one hatchback at 66.41 m. That start led to the fourth fault above. The repair of it changed 3 of the 3,528 starts.

### The 24 wall and face starts that remain

All are a bus on the endless face, speed 2, nose up by 0.4. Energy rises by 0.37 to 0.46 m, 0.2 to 0.4 s after the start, and only after the last corner has left the ground. It comes from the levelling that the game gives every car in the air. The wall gives none of it.

### Cars that never tip over

The kit compares with banks: 2,038 of 3,245 are the same. The others differ on purpose, because a soft touch now acts as on main and not as on banks. Without that, a self driving test in the snow failed: one wheel touch took 0.125 m/s and the car ended elsewhere.

To test the repair itself I compared with the same code without the two wall parts and without the check in the air. There all 3,256 starts that never tip are the same in every number.

Against main, driving off the road over steep banks does change. A bank now costs speed. 1,194 of 3,217 starts that never tip on either side are the same as on main to the last digit.

## Is the rest chance?

I counted all starts of the six vehicles that can tip once more, moved by 1 cm, on both sides.

| 3,023 starts moved by 1 cm | main | repaired |
| --- | --- | --- |
| tipped over | 260 | 277 |
| at rest or on wheels at the end | 3018 | 3021 |
| the same, without those still turning | 3015 | 3020 |
| hops over 0.3 m | 65 | 66 |
| starts with a hop | 28 | 34 |
| highest hop, m | 489.29 | 10.07 |
| starts over 3 m | 195 | 176 |
| greatest height, m | 489.29 | 28.79 |
| in the air at 20 s | 5 | 3 |
| in the air at the end | 4 | 2 |

One start is left out of this table. A touring car in the snow (alpine, seed 7, start 11) jumps seven times on main, up to 9,552 m, and then the count hangs. I traced the jumps to the reading in the air but did not trace the hang. With the repair the same start is calm. Two further sets were planned and stopped to save time.

- At rest and in the air at 20 s: chance. In this set the repaired side is better in both. The one car that misses in the main count, a pickup in the fjord land, comes to rest at 36.5 s.
- Starts with a hop: above main in both sets, so I do not call it chance. More cars tip over, because a steep bank now costs speed and cars take other ways. Of the cars that tip, 12.5 % hop against 10.7 % on main. The number of hops is not higher in the main count and one higher here.
- The hops are not thrown by free energy. After tipping, main has 14 starts with a step over 0.3 m, at most 4.75 m. The repaired side has 5, at most 0.50 m, and only 2 of its 34 starts with a hop are among them.

## The known part

Main agrees with the kit in every count: 12 tipped, 36 at rest, 6 hops. The bus at the wall agrees too: 10 starts over 0.3 m, 285.03 m at most. Old has 32 cars at rest here and 33 in the kit, and 183 hops against 180. The last digits differ between machines and tumbling makes that grow. A shift of 1 to 5 billionths of a metre gives 31 to 35 at rest and 158 to 183 hops on old.

## Cost

- On the road: 62 to 110 millionths of a second a step with the repair, 72 to 125 on main. No difference beyond the noise.
- Under a bridge: about 150 to 200 millionths a step, so about 0.3 ms a frame with two steps. Only while a car is down there.
- Graphics card: nothing. No shader and no drawn shape changed.

## How it was tested

- The full check passes: 6,200 unit tests, 14 offline tests, 12 room tests. No time limit was raised.
- New tests: a tipped car at a wall, the price of a climb, no jump to a far wall in the air, a car on the deck stays there, a car under a bridge is never lifted, piers stop a car in the gorge and never one on the deck. The two on lifting and the one on the far wall fail on main.
- Three known faults left the list of solid misses, because they no longer happen. That makes the test stricter.
- Browser tests: all 15 passed here, but not in one run. The first full run reached its limit of 360 s after 12 passes. The other three ran alone: two passed, and "reloads and drives from the offline cache after the origin shuts down" ran into its limit of 90 s. Alone once more it passed in 82.2 s. The base commit of this branch needs 82.8 s for it here.
- Before that, two runs could not start the browser at all because of the setup of this machine. That was not the code.

## Not tested

- A real graphics card and real frame rates.
- Two browsers in one room at the same time.
- The newest main. Three commits landed there during this work. They join without a conflict, but the joined code was not checked.

## Choices

- The full check ran with bun 1.4.5. With 1.4.2 two tests on new objects per frame fail on main as well.
- Near bridges the patch alone threw cars higher than main does, so the bridge fix is part of the same commit.
- The older first note in this folder is replaced by this report.
- The safety branch work/thin-walls-save could not be deleted: the server refuses it from this session. It holds the same code as the commit and can go.

## Files beyond the patch

crossings.ts, crossing-build.ts, world.ts, collision.ts, physics.ts, solid-misses.ts and crossings.test.ts, all in src/game. The patch itself touched suspension.ts, suspension.test.ts and rollover.test.ts.

The tunnel version changes collision.ts, physics.ts and the wheel reading in suspension.ts in the same places. It will need care when both come together.

## Known limits

- There is no ceiling under a deck. A car thrown up from below can pass through it.
- Where the bank meets the deck a step of up to 0.3 m remains.
- For a car 1 to 2 m under a deck, the camera and the shadow still see the deck.

## Worth a look on a real machine

- Drive off the road beside the first forest bridge of seed 1 and fall into the gorge.
- Drive fast at a steep bank. It now takes speed.
- The trees in the pictures still arrive between the frames. That is loading, not a change.

## Rules

- PASS: the known part, direction and counts explained.
- PASS: wall and face starts over 0.3 m of free energy, down from 146 to 24, and the 24 are explained.
- PASS: no car at the wall or in the lands rolls on forever.
- PASS: at rest or on wheels at the end, 3525 and 3525.
- FAIL: the same without those still turning, 3525 and 3524. Chance, better than main in the shifted set.
- PASS: hops over 0.3 m, 58 and 55.
- FAIL: starts with a hop, 27 and 34. Not chance, see above.
- PASS: highest hop, 17.13 m and 9.97 m.
- PASS: starts over 3 m, 227 and 206.
- PASS: greatest height, 30.54 m and 28.79 m.
- FAIL: in the air at 20 s, 3 and 5. Chance, better than main in the shifted set.
- PASS: in the air at the end, 3 and 3.
- FAIL: starts that never tip the same as on banks, 2,038 of 3,245. The soft touch differs on purpose. Against the same code without the wall parts all 3,256 are the same.
- PASS: the three feel scripts are the same in every number on main, banks and repaired.
- PASS: rollover, suspension and pilot tests.
- PASS: the full check.
- PASS: browser tests, all 15, over several runs.
- PASS: no caps on height or speed, no rule softened.
- PASS: the same solid things in every browser, by construction. Not tried with two browsers.
