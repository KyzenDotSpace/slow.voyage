| join-3 | d615cb8f848f | 42e91e6456a3c8dba807f5d1f88f7514497c1f5b | 5577 passed, 0 failed | 14 passed, 0 failed |

# The finished work of six branches in one line

Start: `origin/land/29-fewer-passes` (9e8b047). Branch: `work/join-3`. No graphics card was at hand.

## Result

- All six pieces are in one line of commits, with everything the six branches had pushed when this report was written.
- The full check passes on the last code commit. The browser tests pass too: 15 passed, 0 failed.
- Each piece changes the picture as much in the line as it did alone.
- No program is built twice. During the drives no program is built inside a draw.
- **One wish is not met.** Every origin step, once each 120 m, still sends 1.2 to 1.9 MB in one frame. The start does the same, 1.2 to 1.8 MB in the four landscapes compared. No other frame of the drives is over 1 MB.

## The pieces

The first six commits are the pieces in the asked order. The seven after them are work that the branches pushed later.

| Piece | Commit | Tree | Taken from | What clashed | How it was solved |
| --- | --- | --- | --- | --- | --- |
| 1 Car | ff2aa73 | 6b7c21474eca | f5a8fb9 | nothing | |
| 2 Traffic, people, animals | 1dcf019 | e8d13d27ccb0 | 9b116ab, ee92d54, fdb46f2 | `long-drive.test.ts` | The test of the start stays |
| 3 Long steps | d47b6d2 | 0e90efde5dfa | 47dfdcb | `cast.ts`, `traffic.ts`, `roaming-meadow.test.ts` | Lean bodies of 2 are made in the slices of 3. Hidden clash: see 1 below |
| 4 Ground and road | 3b2cbb3 | eb6cb9089d48 | fcb8877, aa210ac | nothing | |
| 5 New look of the road | b13d924 | ae3e24932357 | bba21d4, 653a92f | `road-surface.ts`, `ground-blocks.ts`, `road-reads.test.ts`, `long-drive.test.ts` | Text of 5, with the savings of 4 put back around it. Snow is in the text only in winter. A name used by both, `roadDamp`, is now `roadSoaked` in the part of 4 |
| 6 Far detail | 8022242 | f83db31e0995 | 113ab02, f7718bc | `roaming-meadow.test.ts`, `foliage.test.ts` | Both sides kept. Hidden clash: see 2 below |
| 2, later | 6833a9c | 3151c816dfdb | ffcb064 | `cast.ts` | One draw for each kind, made in the slices of 3. Hidden clash: see 3 below |
| 4, later | 865ca52 | c3c614be7d0d | 1b3563a | nothing | |
| 6, later | 4e79665 | db4b9da32a99 | b83ac78 | `road-surface.ts` and its test | The new look had the same fault in its own words. It is mended there |
| 3, later | 44e3c35 | 5ff1dcc85654 | 74472e3 | `traffic.ts` | The far body of a car is one step of the single run that 3 now makes |
| 4, later | 90fd584 | 11b39f88495e | caec508 | nothing | |
| 6, later | 22104d7 | 4401caec8d93 | 9146b98 to c6fce61 | nothing | Only what is new against b83ac78 |
| 5, later | d615cb8 | 42e91e6456a3 | 0267924 | nothing | |

The branches as they are in the line: car f5a8fb9, `traffic-lean-2` ffcb064, `long-steps-2` 74472e3, `ground-3` caec508, `road-merge-2` 0267924, `artifacts-rest-3` c6fce61. `long-steps-2` and `artifacts-rest-3` had no report yet, so more may follow there.

## Faults that only the joining made

1. **Early first draw of traffic was empty.** The batch of piece 2 did not know the switch by which piece 3 draws a part once ahead. Its program would have been built late. Mended in `listed-batch.ts`, with a test.
2. **The ground text grew over its ceiling.** Pieces 4 and 6 together were up to 60 signs too long in four landscapes. The ceiling is unchanged. A few sums that the ground worked out twice are now worked out once.
3. **The game did not start.** Piece 3 draws the shadow of a crowd ahead, and the crowd of piece 2 has no bones to find its size from. All unit tests passed. Only the first pictures showed it. Mended in `shadow-twins.ts` and `first-draws.ts`, with a test that fails without it. Commit 6833a9c was replaced once for this.

## Pictures

Same place, seed and hour, 640 by 360, software renderer. Start on the left, end on the right: `day.jpg`, `rain.jpg`, `night.jpg`, `winter.jpg`. Rows: highlands, alpine, desert, forest, canyon, fjord, jungle.

Mean difference out of 255, without traffic, animals and rain drops:

| | Alone, against the start | In the line, against the piece before |
| --- | --- | --- |
| Road look, forest day, rain, night | 2.04, 3.52, 3.16 | 2.04, 3.52, 3.16 |
| Road look, jungle | 5.07, 3.25, 3.53 | 5.04, 3.24, 3.53 |
| Road look, fjord | 5.11, 3.42, 3.40 | 5.11, 3.42, 3.40 |
| Road look, highlands | 4.95, 3.58, 3.69 | 4.95, 3.58, 3.69 |
| Road look, alpine | 3.45, 2.92, 2.83 | 3.74, 2.92, 2.83 |
| Road look, canyon | 10.53, 4.47, 3.28 | 10.74, 4.26, 3.22 |
| Far detail, forest | 0.14, 0.11, 0.05 | 0.14, 0.11, 0.05 |
| Far detail, jungle | 0.66, 0.65, 0.18 | 0.64, 0.64, 0.17 |

- Pieces 1 to 4 change forest, jungle and fjord by less than 0.01, by day, in rain and at night.
- Desert is harder to compare. Its road is lit by an oncoming car, and that car stands elsewhere when traffic comes earlier or later. Desert at night differs by 7.2 after piece 3 for this reason alone. I looked at these stills side by side.
- Alpine and canyon by day move by about 0.5 between some builds in the exposure of the whole picture.
- The start drawn twice gives the same picture in every bit, except canyon at night with 0.28 and desert with 0.75, 0.49 and 0.16 by day, in rain and at night.
- The canyon road changes most. The new look lays sand on it and shows the shadows of trees clearly.

## Programs and uploads

Counted with a stand-in for the graphics card: 30 s at 200 km/h in each of the seven landscapes, summer, High. The start was counted in forest, jungle, alpine and desert only.

| | Start | End |
| --- | --- | --- |
| Programs built after loading | 92 to 95 | 89 to 92 |
| Programs built inside a draw | 3 | 1, in the first frame, behind the loading screen |
| Programs built twice | 0 | 0 |
| Traffic is there, frames after the opening | 9 | 3 |
| Kinds drawn for the first time in the drive | 9 to 18 | 29 to 34 |
| Of these with a new program | 2 to 6 | 11 |

- More kinds are drawn for the first time during the drive. That is how piece 3 works: two kinds a frame instead of many at once.
- 52 to 55 programs for lower quality are still linked in one go after about 80 m, as at the start. They are not used for drawing then.

## Cost

- The savings and costs of each piece are in the report of its branch. They were not measured again. Whether they add up in full is not known.
- What the joining itself added runs while loading. The ground is slightly cheaper through fewer sums. Nothing was timed.

## How it was tested

| Full check on | Unit tests | Offline tests |
| --- | --- | --- |
| d47b6d2, piece 3 | 5455 passed, 0 failed | 14 passed, 0 failed |
| 4e79665 | 5567 passed, 0 failed | 14 passed, 0 failed |
| 44e3c35 | 5569 passed, 0 failed | 14 passed, 0 failed |
| 90fd584 | 5571 passed, 0 failed | 14 passed, 0 failed |
| d615cb8, the last | 5577 passed, 0 failed | 14 passed, 0 failed |

- The other commits had the tests of their files, types and lint.
- Browser tests with the software renderer on d615cb8: 15 passed, 0 failed.
- 21 stills of the start, of the pieces 1 to 6, of four later states, of the end, and of the pieces 5 and 6 alone. 7 stills in winter of the start and the end. No shader error in any of them.

## Taking a piece out

Each patch takes out one piece alone, with its later commits, on top of d615cb8: `git apply report/<name>`.

| Patch | Tests of the files it touches |
| --- | --- |
| `without-1-car.patch` | 44 passed, 0 failed |
| `without-2-traffic.patch` | 107 passed, 0 failed |
| `without-3-long-steps.patch` | 227 passed, 0 failed |
| `without-4-ground-and-road.patch` | 184 passed, 0 failed |
| `without-5-road-look.patch` | 220 passed, 0 failed |
| `without-6-far-detail.patch` | 165 passed, 0 failed |

- With each patch the types and lint pass and the game starts and gets its traffic. The full check was not run on them.
- The patches are for one piece at a time. Two together will clash where the pieces touch the same lines.
- `without-5` keeps the wet road mended, in the words of the old road. `without-6` leaves that repair in, since it now belongs to the new look.

## Not tested

- Frame times, and anything on a real graphics card.
- Motion. All pictures are single frames, so the slow change of far detail and the change of season were checked by tests only.
- Low and Ultra, other cars, other browsers.
- Animals and people close by. They were not placed on purpose in any still.
- Programs and uploads in winter and in rain.

## Choices made

- Thirteen commits instead of four, because the task asks for one for each piece and the branches went on working. The later commits stand at the end, so that the full check of piece 3 still counts.
- Commits without a full check of their own skipped that part of the hook. The task asks for it after piece 3 and at the end.
- The check of 90fd584 began while pictures were still being drawn. It took longer and passed.
- One sentence was left out of the message of piece 2. It spoke of a test that is not part of the piece.
- The test of `covered-colour` now reads the winter text, because summer has no snow text any more. Its limit is the same.

## Files the joining itself changed

`listed-batch.ts`, `shadow-twins.ts`, `first-draws.ts`, `far-body.ts`, `cast.ts`, `traffic.ts`, `ground.ts`, `ground-blocks.ts`, `road-surface.ts`, and the tests `listed-batch`, `first-draws`, `covered-colour`, `road-surface`, `road-reads`. All in `src/game`.

## Worth a look on a real graphics card

- The frame time in the forest and the jungle, start against end.
- The frame of an origin step, each 120 m, with its 1.2 to 1.9 MB.
- The first ten seconds after the start, with traffic, animals and the mirror coming in.
- A change into winter and out of it.
- A herd close by in low sun, and people as they pass 60 m and 120 m.
- The canyon road by day, which changed most.
