# Next task: finish the desert, then put canyon and desert on the newest version

Your canyon is reviewed, pictures included, and accepted. Do not change work/canyon-real any more. Your limit on the first download: 2.1 kB of script is fine. All rules of your first task still hold.

New work branch: work/dry-lands, started from origin/land/40-road-look (newest main, long steps, calmer far detail, the new look of the road). If that branch is gone, its work is in main: start from main. Every commit has to pass the full check by itself.

## 1. The canyon on the new start

Bring your two canyon commits over as ONE commit. Ground, road and far detail changed since your start: canyon-rock.ts replaces exact pieces of the ground text and stops when a piece is missing, so check each piece against the new text and take over what the new text saves, instead of bringing old, dearer lines back. Work out the stored checksums new. Take six stills again (noon at 7750, 8050 and 14700 m, on the start and on yours) and look at them: they must match your own pictures.

## 2. The desert, which another session could not finish

That session stopped answering. Its first commit is on origin/work/desert-real (05edf468: sand sheets, gravel plains and dry crust). Its second step is in the last snapshot on origin/work/desert-real-save (9c0ee778, four files: desert-surface.ts and its test, far-shader.ts, ground-probe.ts). By its own notes that second step passed the full check (5404 and 14), all kinds of ground were within 2.6 percent of the old sums with no more texture reads, and the pictures of four hours matched. Its task is still at the place where its brief lies on work/tasks (ground-3 or desert-real); read it first.

What is missing: the proof that no other landscape changes a letter of its shader text, the size of the download, pictures, and the report. Read the code critically, as if a stranger had written it. Bring it over as ONE second commit on top of the canyon. Both landscapes cut into the same ground text, so look for places where one takes away what the other looks for.

Judge the desert as strictly as you judged the canyon: 48 stills at noon, low sun, dusk and rain, outside and cockpit, old beside new, 1 to 10 with a reason each. If an average lies under 6, name the largest fault and repair it if the limits allow it, as a third commit.

## 3. Motion

Thin layers, cracks and gravel can shimmer while driving. Run the artifact check for canyon and desert, 60 s each by day, at low sun and in rain, old against new: no more stray pixels, sudden changes or crawling regions than before. Repair what fails by fading detail that is finer than a pixel.

Limits against your start: at most 3 percent more sums per ground pixel in these two landscapes, no more texture reads, nothing at all in the other five, no new program, no longer building step.

Report: as before, one table for each landscape, and say clearly which of the two could go live alone if the other had to wait. Commit part 1 within the first 60 minutes.
