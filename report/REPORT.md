# The moor of the highlands

Branch `work/highlands-real-3`. It began on `land/33-ground-corners`. That branch went live while I worked, so the two code commits now stand on main at 0ab9593. One small conflict in `far-shader.ts` was joined by hand.

## State

Finished. Both code commits are on this branch, on top of main at 0ab9593, and the full check passed on exactly that code. Nothing is half done. Open: a look on a real graphics card, the joining with the desert, and the small things at the end.

## What was wrong

- The hills were one smooth brown green skin.
- After the moor came over, three faults showed: a rust stripe across road banks, bright green moss and round dark blots of heather.
- With those gone, the largest fault left was the hills between about 60 and 500 m. They looked like velvet: no tussocks, and patches met in soft watercolour borders.

## What changed

1. **Moor on the new base.** Patches of grass, heather, bracken, moss and bare rock. The shares are worked out at the corners of the ground and sit in its colour attribute. `moor-surface.ts` turns them into colour. It rewrites the ground text of the highlands only, between the shared text and the choice of blocks, the same way in as the desert has. Winter keeps the shared text. None of the sunset light was taken over.
2. **Rust stripe.** The cause was not the bracken. The shared text lets green grow on steep rock at full strength as soon as a face starts to count as steep. That makes a hard line along one slope, and the line takes the colour of the patch. On the start build it is there too, in straw yellow. In the highlands the growth now comes in with the slope and is torn by the grain. Bracken on banks also breaks into tongues that follow the bank. The longest unbroken run along a bank fell from 51 m to under 28 m.
3. **Moss.** Darker and duller, with peat inside a patch. The extra gloss of the old branch is gone, so lamps do not make it glow.
4. **Heather.** On slopes it runs downhill in streaks. Under grey sky and in rain it stands out half as much.
5. **The largest fault: velvet hills.** The far grain was already read there but had almost no contrast. It now covers 77 m a repeat instead of 32 m, is 2.2 times as strong, tears the borders of the patches, and fades out where it ends. No new read.

## Cost

| | start | now |
|---|---|---|
| Weighted sums for a ground pixel, mean of 98 cases | 100 % | 95.2 % |
| Worst single case | 100 % | 99.1 % |
| Texture reads | | the same, or one fewer at 400 m |

The limit was 3 percent more. Cases are 7 surfaces at 7 distances in summer and autumn. This is a count, not a time on a graphics card.

Building steps, in ms. Each step was run on seven fresh worlds; the first two runs were left out and the best of the other five kept. The largest of all is shown, from two rounds:

| | start | now |
|---|---|---|
| Road ground | 0.62 and 0.80 | 0.68 and 0.86 |
| Plants | 0.08 and 0.08 | 0.08 and 0.08 |
| Near open ground | 0.09 and 0.10 | 0.10 and 0.10 |
| Far open ground | 0.07 and 0.07 | 0.24 and 0.23 |

The largest growth is 0.17 ms, so nothing was split. The total work did grow. Plants for 120 m of road take 6.3 ms instead of 2.2 ms, in about 1.8 times as many small steps. Road ground takes 13 to 20 percent more and far open ground about 70 percent more. This is spread over frames, but it makes streaming finish a little later.

No new shader programs: summer and autumn share one, winter keeps its own.

## Judgement as photographs, 1 to 10

Left is the start build, right is now. Judged by me, on my own work, from software rendered stills.

| View | start | now | why |
|---|---|---|---|
| 400 m noon | 4 | 6 | Heather, grass and rock read as a real hillside; the bank is still stretched and smooth. |
| 2600 m noon | 5 | 6 | The slope has colour and texture; the bushes are still flat cards. |
| 5600 m noon | 4 | 6 | The clay hill became rough moor; the trees are far too green. |
| 9800 m noon | 5 | 6 | Bank and headland look dry and broken; the moss in front is a bit flat. |
| 400 m dusk | 4 | 5 | More shape on the hill, but the lit bank is greenish. |
| 2600 m dusk | 4 | 4 | The overlit road decides the picture, and it is the same. |
| 5600 m dusk | 4 | 5 | Texture on the hill holds in low light. |
| 9800 m dusk | 4 | 5 | The yellow verge in the lamps became dull moss. |
| 400 m rain | 4 | 5 | The hill has structure; the moss in the lamps is still a little too green. |
| 2600 m rain | 5 | 5 | Little difference through the rain. |
| 5600 m rain | 4 | 5 | No blots, and the hill is rough instead of plain. |
| 9800 m rain | 4 | 5 | The bright yellow verge is gone; the puddle pattern on the road still looks painted. |
| 400, 2600, 5600 m night | 5 | 5 | Hardly any ground is seen. |
| 9800 m night and rain | 4 | 5 | The lamps light dull moss and not yellow sand. |
| 2600 and 5600 m fog | 6 | 6 | Fog hides most of it; heather by the road is a small gain. |
| 5600 m grey sky | 4 | 5 | The round blots are gone but one soft dark patch is left. |
| 2600 and 5600 m winter | 5 | 5 | The ground is the same; dark heather stems now stand out of the snow. |
| 2600 and 5600 m autumn | 4 | 6 | The clearest gain: rust, straw and dark heather in place of one grey brown. |

Sheets: `noon.jpg`, `dusk.jpg`, `rain.jpg`, `night.jpg`, `fog.jpg` (its last row is the grey sky), `seasons.jpg`. `bank.jpg` and `hill.jpg` are enlarged and compare commit 1 with now, to show the faults and their repair.

## How it was tested

- Full check on the live main with both code commits: passed, 5488 tests and 14 offline tests, none failed.
- The same check passed before each commit on the old base.
- New tests pin: the ground text of the six other landscapes letter for letter, the far text, at most 3 percent more sums, no more reads, tongues on banks, streaks down the slope, dull moss, growth without a hard edge, the fade of the tussocks, plants in their own patch.
- The five tests for the repairs were run against commit 1 and all five failed there.
- The stored proof of the finished world (`stream-proof.json`) was renewed for the highlands only, since it holds ground colours and plants. The other landscapes still match the old one. Shape of the ground is pinned by its own test.

## Not tested

- No real graphics card. Nothing here is a frame rate.
- Pictures were taken standing still and before the move to the live main. I did not watch the hills in motion, so shimmer of the tussocks is not ruled out.
- 9800 m at night was taken in rain only. No browser tests were run.
- Pictures are at high quality in 960 by 540. Low and Ultra were not looked at.

## Choices made

- The two repairs of steps 2 and 3 are one commit, to stay within four commits.
- The hard green line on steep rock was repaired for the highlands only. The same shared rule serves every landscape with sheer rock, so it may show there too. I did not check them.
- `fieldPatchwork` stays in the highlands field but its block is cut from the moor text.
- Test subjects that used the highlands as an example of plain ground now use the alpine valley or the fjord.

## Files outside the list

The list named moor.ts, moor.test.ts, scenes/highlands.ts, scenes/scene.ts, ground.ts, terrain.ts and roaming-meadow.ts. Also touched:

- `far-shader.ts`: the far tiles have their own text and need the moor too.
- `crag-surface.ts`: one line, so waterfall rock keeps plain colours.
- `boulders.ts`: two lines, so plants stand in their patch.
- `ground-probe.ts`, `far-probe.ts`, `shader-probe.ts`: test tools, for vertex colour and weighted sums.
- `ground-blocks.test.ts`, `ground-lean.test.ts`, `shore.test.ts`, `scripts/stream-proof.json`, `docs/world.md`.
- New: `moor-surface.ts`, `moor-surface.test.ts`.

## Joining with the desert

`work/desert-real` conflicts with this branch in `ground.ts`, `far-shader.ts`, `ground-probe.ts` and `ground-blocks.test.ts`. Both put their text in at the same place, so both calls have to stay, one after the other. Each acts on its own landscape only.

## Worth a look on a real graphics card

- Shimmer on the hills between 100 and 500 m while driving.
- The bank at 400 m and the hill at 5600 m under a grey sky.
- Streaming at high speed, because plants take more total time.

## Small things left

- Trees and the round bush at 5600 m are far too bright a green.
- One soft dark patch on the 5600 m hill under a grey sky.
- Rock on road banks is stretched along the slope.
- Moss in the lamps at 400 m in rain could be browner.
- Shrubs in the near meadow are flat and dark at 2600 m.
- In dusk at 2600 m the lit road is almost white.
- The puddle pattern on the wet road looks painted.
- Patches at 400 m still have wide soft bands near the crest of the bank.

## Tried and dropped

- Hiding the open ground under the road ground against the stripe. The stripe stayed, so that mesh was not the cause.
- Tearing the green in the bedding joints of the rock. It did not remove the stripe either and was taken out again.
- A finer far grain for the tussocks, 21 m a repeat. It averaged away at that distance. 77 m a repeat worked.
- Gloss on wet moss from the old branch. It made the moss shine in the lamps.

## Next steps

1. Drive the highlands on a real graphics card at 400, 2600, 5600 and 9800 m. Watch the hills between 100 and 500 m for shimmer. If they shimmer, lower `tussock.gain` in `src/game/moor.ts` from 2.2 towards 1.5.
2. Time a frame there with this branch and with main. The count says it should not be slower.
3. Join with main: `git rebase origin/main`, then `bun run validate`. If a change moves the highlands ground on purpose, the entry `highlands` in `scripts/stream-proof.json` has to be renewed with `streamProof('highlands')` from `scripts/stream-proof.ts`.
4. When the desert joins, keep both calls between the shared ground text and `chooseBlocks` in `ground.ts`, and both branches in `far-shader.ts`. Then run `moor-surface.test.ts` and the test of the desert text. Each compares the other landscapes with the shared text, so each has to leave the other landscape out.
5. For the last dark patch at 5600 m, raise `veiled` in `moor.ts` or lower the share of the broad noise in `MoorField.at`.
6. To see whether the hard green line shows elsewhere, look at road banks in the other landscapes with `sheer` rock. The line comes from `sheerGreen` in `ground.ts`, which is not scaled by `sheerFace`.

The safety branch `work/highlands-real-3-save` holds nothing that is missing here.
