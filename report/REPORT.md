# Canyon and desert on the newest version: state at the pause

Branch `work/dry-lands`, started from `origin/land/40-road-look` at `9746339`. The owner asked for a pause before the task was finished. This report says what is proven and what is not.

**Short answer.** The canyon could go live alone. The desert should not go live yet: its code is in and passes every check, but nobody has looked at a picture of it on this start, and its motion was not checked.

## State

| Part | State |
| --- | --- |
| 1. Canyon on the new start | Done, one commit, full check passed, six stills compared |
| 2. Desert, code | Done, one commit, full check passed |
| 2. Desert, 48 stills and judgement | **Not done** |
| 2. Size of the download | **Not measured** |
| 3. Motion check, canyon and desert | **Not started** |

## What changed

**Commit 1, canyon.** Both commits of `work/canyon-real` as one. All pieces it replaces in the ground text were found again in the new text. The canyon text had become 69 characters longer than its ceiling allows, so names in the written text are shorter now. The ceiling was not raised. Two stored checksums in `scripts/stream-proof.json` are new: bridge tile 79 (`8e87038d`) and tunnel tile 229 (`8c082414`).

**Commit 2, desert.** `05edf468` and the later snapshot `9c0ee778` as one: sand sheets, wind bands on the windward side, a paler slip side, gravel plains, pale crust, and tongues of sand over the road gravel. Changed while bringing it over:

- One place it looked for, `float fieldTuft = fieldVariation;`, no longer exists in the new ground text. It now looks for `float fieldScrub =`.
- The width of the wind bands (`fwidth`) was worked out inside a branch, where a graphics card may give a wrong value. It is now worked out before the branch.
- The test for texture reads named every season but compiled only the summer text. It now compiles all three.

**Do the two landscapes disturb each other?** No. Each one is written only into its own text, so the two never cut into the same copy.

## Cost

My own count over the shader text, not a time on a graphics card. Summer; autumn is the same.

| | Start | Now | Limit |
| --- | --- | --- | --- |
| Canyon, near: sums per pixel | 3,298 | 3,222 (-2.3 %) | +3 % |
| Canyon, near: texture reads | 100 | 96 | no more |
| Canyon, far: sums per pixel | 1,950 | 1,959 (+0.5 %) | +3 % |
| Canyon, far: texture reads | 31 | 30 | no more |
| Desert, near: sums per pixel | 3,209 | 3,139 (-2.2 %) | +3 % |
| Desert, near: texture reads | 99 | 95 | no more |
| Desert, far: sums per pixel | 1,957 | 1,949 (-0.4 %) | +3 % |
| Desert, far: texture reads | 31 | 31 | no more |

Winter: canyon near 3,507 to 3,431 sums and 103 to 99 reads, far 2,241 to 2,250 and 33 to 32. Desert near as in summer, far 2,248 to 2,240 and 33 to 33.

**The other five landscapes** keep every letter of their near, open and far shader text, vertex and pixel, in all three seasons. The near and open text was compared with and without the software renderer. I compared fingerprints of both builds: only canyon and desert differ. Tests in the project pin most of this too.

Not measured on this start: triangles, draws, number of programs, building steps, download. On its old start the canyon alone added 0 to 4.5 % triangles, no program, 0.03 ms as the longest new step, and 2.1 kB of script. The desert adds no triangles by design (it changes only stone sizes and colours), but that was not measured.

## Canyon pictures

`canyon-noon-three.jpg`: noon at 7750, 8050 and 14700 m. Left the new start, middle the accepted canyon on its old start, right this branch.

| Place | Matches the accepted picture? |
| --- | --- |
| 7750 m | Yes: same layers on both walls, same blocks at the foot |
| 8050 m | Yes: same ledges, same rubble. The dune on the right has fewer green specks, as on the new start |
| 14700 m | Yes: same layered hill, no red dome |

The road and the vegetation differ from the accepted pictures because the start differs. The full table of 48 canyon judgements is in the report of `work/canyon-real` and was not repeated here.

## Desert pictures

There is no table. No still of the desert was taken on this branch. The notes of the session that wrote it say its pictures of four hours matched, on its own older start. I did not check that.

## How it was tested

| Commit | Full check |
| --- | --- |
| Canyon | 5,606 tests and 14 offline tests passed, 0 failed |
| Desert | 5,616 tests and 14 offline tests passed, 0 failed |

The full check covers formatting, strict YAML, types and tests, and ran in the commit hook. The browser part was left out, as in the task.

Not run: the browser tests, on either commit. The artifact check, on either landscape.

## Known faults and open doubts

- The desert's look is unjudged. Wind bands, gravel and crust are new detail and may shimmer in motion.
- Nine tests in `ground-reads.test.ts` compare today's ground with a stored copy of the old look. The desert leaves that look on purpose, so for the desert these tests now look at the shared text, not at the desert's own. The desert's own text is covered for reads and look by `desert-surface.test.ts` only.
- `canyon-rock.test.ts` now leaves the desert out of its letter for letter comparison, since the desert has its own text. `desert-surface.test.ts` leaves out both.
- From the accepted canyon: hills are still round where real walls are broken, and beds have strong contrast at dusk in the cockpit.

## Tried and dropped

- Running `ground-reads.test.ts` on the desert's own text: nine tests fail for the reason above.
- No third commit was made, since no judgement of the desert exists.

## Next steps

1. Build the start (`9746339`) and this branch, both with `VITE_EXPOSE_VOYAGE=yes bun run build`.
2. Take 48 desert stills: seed 42, noon, sunset, dusk and rain, outside and cockpit, at six places. Places not yet seen in pictures, but chosen by the shape of the ground: 1300 m (flat), 5150 m (high dune), 7600 m (steep), 9350 m (high), 11100 m (highest), 14600 m (steep).
3. Judge old beside new, 1 to 10. If an average lies under 6, repair the largest fault as a third commit. The numbers to turn are `duneLook` and `plainLook` in `desert-surface.ts`.
4. Run `scripts/artifacts.ts` for canyon and desert, 60 s each by day, at low sun and in rain, start against this branch. Repair by fading detail finer than a pixel.
5. Measure download, triangles, programs and building steps, and run the browser tests. In a deep folder they fail with "Socket path too long", so use a checkout with a short path.

If the desert has to wait, take only commit 1. It does not need commit 2.

## Choices and housekeeping

- Files outside the two landscapes' own: `ground.ts` (one call each), `far-shader.ts` and `far-tiles.ts` (call sites), `ground-probe.ts`, `ground-blocks.test.ts`, `ground-reads.test.ts`, `boulders.ts` (stone tint), `cuttings.ts`, `scenes/scene.ts`, `scripts/stream-proof.json`.
- The pause note was already on this branch on GitHub when I first pushed. I merged it in instead of overwriting it, so the branch has one merge commit. `WRAP-UP.md` stays beside this report.
- The safety copy `work/dry-lands-save` still exists, since no branch was to be deleted. It holds nothing that is not here.

## Worth a look on a real graphics card

Wind bands on far dunes at low sun, gravel and crust while driving, thin canyon layers in the distance, and the frame time of both landscapes.
