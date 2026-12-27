# Next task: the highlands must look like a photograph

Your three commits are reviewed and good. They are joined with newer work and go live once a real graphics card has timed the start. Do not change work/program-share-2 any more. New work branch: work/highlands-real-3, started from origin/land/33-ground-corners (or from origin/main if that branch is gone, then it is live), with its own report. All rules of your first task still hold.

The branch origin/work/highlands-real holds approved work on an old base: patches of moor on the hills (moor.ts, moor.test.ts, the moor parts of scenes/highlands.ts, scene.ts, ground.ts, terrain.ts, roaming-meadow.ts). It also holds changes of the light at sunset (sky.ts, lens.ts, grass.ts, leafage.ts, golden hour). Leave all of those out.

1. Bring the moor over to the new base by hand. The ground text has changed a lot since. The text of the moor goes into the ground shader of the highlands only, never behind a switch that others compile too. A test proves that the ground text of the six other landscapes is letter for letter the same as before. Another session puts the text of the desert in the same way in its own file (see desert-surface.ts on origin/work/desert-real): use the same way in, so both can stand side by side.
2. Then the faults that were seen:
   - On road cuttings bracken shows as a clean rust coloured stripe between two bands of soil, for example at 400 m on the bank about 10 m ahead. Break it into tongues and single plants that thin out, and let it follow the bank.
   - Moss beside the road is a flat bright yellow green, most of all in the headlamps in rain at 9800 m. Make it deeper and duller, with darker and browner parts inside a patch, and no glow under lamps.
   - Under a grey sky and in rain the heather on the hill at 5600 m shows as a few round dark blots. Give those patches torn, streaky borders along the slope and less contrast in flat light.
3. Then look at the whole picture with strict eyes, name the largest thing that still gives the highlands away, repair that one, and stop there. Small things go into a list at the end of the report.

Limits: at most 3 percent more weighted sums for each ground pixel of the highlands than the start point, by count, and no more texture reads. Put slow changes on the corners of the mesh. Other landscapes, driven ground and collisions unchanged. Measure the largest single building step of ground and plants with and without the moor, and split it if it grew by more than 0.3 ms.

Pictures: the same view of the start build beside each one, at 400, 2600, 5600 and 9800 m, noon, dusk, rain and night, and a few in fog and winter. Judge both on a scale of 1 to 10 as photographs, with one sentence of reason, and be strict.

Two others work on the desert (work/desert-real) and the canyon (work/canyon-real). Keep to the highlands. Commit 1 with the moor on the new base within the first 90 minutes.
