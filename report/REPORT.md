# Calm and cheap: where it stands at the pause

Branch work/calm-cheap, started from origin/land/40-road-look. The work was
paused by report/WRAP-UP.md. All code is written and checked by the tests. The
last round of whole-drive checks on the finished code was not run. The list is
under "What was not tested".

## Commits

1. "Leave out squares of land that no camera sees": part 1. Full check passed.
2. "Hold the sun's glint on wet rock to a soft sheen": white specks. Full check
   passed.
3. "Four repairs": plants in water, mist, bark, pachira leaves. Full check passed.

You asked for one commit for each repair. The pause left no time for four more
checks of 15 minutes, so the last four are in one commit. Each is also a patch
file in patches/. Each patch was tried alone on top of commit 2 and applies
without the others. Only the four together went through the full check.

The mist and the water change the stored hashes in scripts/stream-proof.json, so
that file is in the commit but not in the patches. After taking single patches,
write it again with scripts/stream-proof.ts.

There is also one merge commit. It only brings in your note about the pause.

## 1. Draw calls

Cause: step 39 keeps two squares alive for 2.4 s. The added draws are in the
picture and in the mirror. The shadow map did not change at all. Many of the
squares drawn were outside the view: a square was tested with a ball around it,
and the ball of a flat square is much larger than the square.

Change: before each camera draws, every square is tested with its box
(src/game/square-sight.ts). A square that the box test rules out is left out for
that camera only. The fade itself is as it was.

Draws a frame, 30 s at 100 km/h, clear day, High. The three numbers are step 38,
step 40, now.

| | picture | mirror | shadow | all |
|---|---|---|---|---|
| forest | 348.2 / 351.1 / 347.5 | 81.9 / 83.7 / 74.4 | 43.5, same | 490.4 / 495.0 / 482.2 |
| jungle | 342.4 / 344.1 / 339.2 | 73.1 / 74.2 / 64.7 | 57.5, same | 489.8 / 492.6 / 478.2 |
| fjord | 300.0 / 302.5 / 299.6 | 56.9 / 57.8 / 48.0 | 49.0, same | 422.6 / 426.1 / 413.3 |
| alpine | 323.7 / 326.5 / 319.2 | 69.1 / 70.4 / 60.1 | 48.1, same | 457.6 / 461.7 / 444.0 |
| highlands | 295.2 / 297.3 / 292.9 | 57.7 / 58.6 / 49.1 | 48.5, same | 418.2 / 421.1 / 407.3 |
| desert | 242.5 / 244.0 / 241.4 | 42.1 / 42.7 / 39.4 | 44.4, same | 345.7 / 347.8 / 341.9 |
| canyon | 264.1 / 266.1 / 260.8 | 50.1 / 51.0 / 44.2 | 40.6, same | 371.5 / 374.3 / 362.4 |

So every landscape now has fewer draws than before step 39, in the picture and
in the mirror. This was counted on commit 1, before the repairs. The repairs add
no draw calls by design, but they were not counted again.

Same picture: 392 views (7 landscapes, 8 places, 7 cameras) were drawn with and
without the test. No pixel differs. The test left out 4,504 draws in them.

Processor cost of the test: 0.05 ms for each camera with 300 squares, 0.03 ms
with 150, 0.10 ms with 600. This is a small bench outside the game, on a busy
machine. How many squares the game really has at once was not read out. Whether
the saved draws win back your 0.3 ms must be timed on a real card.

## 2. The five faults

Pictures before and after from the same places are beside this file.

### White specks, jungle, near metre 7,095 (specks.jpg)

Cause: direct sunlight shining back from the fine relief of the wet rock behind
the water. With that light switched off the specks were gone. It now has a soft
upper limit (cragLook.glint, 0.05), so a quiet sheen stays. The same specks were
seen in alpine and the same line covers them.

### Mist like flat cards (mist.jpg)

Cause: the mist is four flat sheets. Seen almost from the side they became thin
bright sticks, clearest in the fjord at metre 4,194. They also ended in hard
lines on rock and ground. Now each sheet has more corners and thins out at its
edges and where it meets rock or ground. It fades when seen from the side and
between 14 and 3 m from the camera. This fault is
better, not gone: in the fjord faint streaks can still be found at 15 and 22 m.
In jungle and alpine the difference is small, because the fault was weak at the
places I looked at.

### Plants in water (water.jpg)

The rule: verge trees, bushes and undergrowth never asked about waterfalls. The
other plants asked only about a cleared wedge, and some streams bend out of it.
Now all of them ask the same question (inFallWater in waterfalls.ts).

Plants in the water of falls over 20 km, for seeds 42 / 7 / 1234:

| | before | after |
|---|---|---|
| forest | 9 / 0 / 1 | 0 / 0 / 0 |
| jungle | 16 / 27 / 23 | 0 / 0 / 0 |
| fjord | 7 / 1 / 22 | 0 / 0 / 0 |
| alpine | 1 / 1 / 1 | 0 / 0 / 0 |
| highlands, desert, canyon | 0 | 0 |
| all | 109 | 0 |

### Black trunks (bark.jpg)

Only in forest and jungle, sky and ground now light the shaded side of bark. The
lift is strongest on the ridges of dark bark, so the furrows stay, and it falls
off on pale trunks. Palm trunks have their own small line, and the broken snags
of the forest are painted a little brighter. No texture read was added. A test
shows that the leaf shader text of the other five landscapes is letter for
letter as before.

Mean light of the picture, four places each: forest +1.6, +1.3, +1.8, +1.5
percent. Jungle +0.5, +0.3, +0.4, +0.3 percent. The limit was 2 percent. These
numbers hold all five repairs together, by clear day only.

The thin trunk of the pachira itself is still nearly black.

### Flickering pachira leaves

Cause: the crown is made of small leaf cards with gaps, only a few pixels wide.
Their shrunken picture sits right at the limit from which a leaf is drawn, so
leaves blink on and off. Not the cause: change of detail, shine, shadow, light
from behind, leaf colour. Each was switched off in turn and it flickered nearly as
much as before.

Now leaves are drawn from a lower share of cover (0.2 instead of 0.5), and the
cards of one crown share the light of the whole crown. The crown looks a little
fuller and brighter.

Sixty frames in a row, jungle, from metre 3,000:

| | before | after | calathea after | fern after |
|---|---|---|---|---|
| jumps in how much a plant covers | 58 | 12 | 153 | 144 |
| jumps in the light of a plant | 2 | 0 | 29 | 105 |
| pixels that blink on and off, in 1,000 | 364 | 254 | 363 | 310 |
| leaf pixels that flash, in 1,000 | 18.7 | 21.5 | 3.1 | 12.6 |

So the blinking of whole crowns is mostly gone and single pixels blink 30 percent
less. The fine flashes inside the crown did not get better: they rose a little.
Whether the eye still sees flicker must be judged on a real screen.

## Cost of the repairs

Specks: one line of sums on the rock of falls. Mist: a few more sums, and 252
instead of 16 corners for each fall. Bark: three lines in the leaf shader of
forest and jungle, one line on palms. Plants and pachira: none in a frame. No
pass, no texture read and no new kind of program was added. The sums were NOT
counted, so the limit of 1 percent a pixel and a corner is not proven.

## Tests

The full check (lint, yaml, types, unit and offline tests) passed on the final
code: 5,606 passed, 0 failed, and 14 passed, 0 failed in the second part. The
browser tests were skipped.

The first full check of the four repairs failed in 7 of 5,606 tests. Two causes,
both followed to the end:

- 4 were the stored hashes of the finished world. Each patch was tried alone.
  Water changes only the lists of falls, and one tile with a fall each in forest
  and jungle. Mist changes only tiles that hold a fall. Bark and pachira change
  nothing. The hashes were written again.
- 3 looked at the last four corners of the mist, and there are more corners now.
  The test now checks the foot of all four sheets.

One test in crag-surface.test.ts ("water darkens the rock through the shader
alone") fails when it shares one process with other test files. It does the same
on the start branch. The project's own test command does not run it that way.

New tests: square-sight, fall-water, plant-crown, and new cases in open-scenery,
crag-surface, waterfalls, dry-leaves and palms.

## What was not tested

- Shader sums against the limit of 1 percent, for each landscape.
- Stray pixels, sudden changes and open places in whole drives on the finished
  code. For part 1 the 392 equal views stand in for this. For the repairs
  nothing does.
- Whether a program is built late during a drive.
- Draw calls after the repairs.
- Dusk, night, rain, snow and autumn for all five repairs. Pictures were made by
  clear day only.
- Mist from the driving camera at speed. Pictures were stills.
- The browser tests, and anything on a real graphics card.

## Tried and dropped

- Bark: an even lift for all bark. Pale trunks glowed and the forest got 4
  percent brighter. A lift with a sharp limit washed the furrows out.
- Mist: a fade that began at 30 m left almost no mist close by.
- Pachira: a limit of 0.1 instead of 0.2 was only a little better. Lighter bark
  behind the leaves did not lower the blinking.

## Next steps

1. Count shader sums before and after for the seven landscapes. Look first at
   the leaf shader in forest and jungle and at the mist.
2. Run scripts/artifacts.ts for the seven landscapes, day and rain, 60 s each.
   Stray and sudden must be 0. Check for open places.
3. Run scripts/upload-log.ts and look for a program built during the drive.
4. Look at forest and jungle at dusk and in rain: does the bark glow?
5. Time forest and jungle on a real card against origin/land/38-long-steps.
6. Fjord, metre 4,194: if the last streaks of mist disturb, raise
   waterfallLook.mist.facing or give each sheet a cloud pattern of its own.
7. Watch the pachira on a real screen near metre 3,000. If it still flickers,
   fewer and larger leaf cards from a shorter distance is the next idea.

## Choices and notes

- One commit for four repairs, for the reason above.
- Rocks, farms and garages keep the old rule about falls, so none of them moves.
- The rock of the fjord has small glints of its own, from the ground shader. They
  were not part of the task and are still there.
- Files touched for part 1 and the repairs, beyond the falls themselves:
  terrain, open-scenery, steps, grove-sowing, roadside-planting, boulders,
  dry-leaves, palms, crag, crag-surface, scenes/scene, scenes/forest,
  scenes/jungle and docs/world.md.
- In the forest pool at metre 5,128 the sun makes one more bright spot on the
  water, where the bush stood before.
- The safety branches work/calm-cheap-save and work/artifacts-rest-3-save are
  still there.
