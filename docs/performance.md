# Performance

How fast slow.voyage loads and runs, measured the same way each time so changes can be
compared. The numbers here were measured on GitHub Pages, which served production until the move to
Cloudflare Workers: every file came with `cache-control: max-age=600`, HTML, JS, CSS and GLB are gzipped, AVIF, WebP and WOFF2 are not, and there is no brotli.

## Measure

```sh
bun run build
bun scripts/load-profile.ts --network=none,fast4g,slow4g --out=.review/perf/load.json
bun scripts/load-profile.ts --network=slow4g --visits=cold --spot=highlands-42@0.0 --filmstrip=.review/perf/film
bun run --bun vite --host 127.0.0.1 --port 3061 --strictPort
FRAME_URL=http://127.0.0.1:3061/ bun scripts/drive-profile.ts --seconds=60
FRAME_URL=http://127.0.0.1:3061/ bun scripts/drive-profile.ts --seconds=300 --device=low --landscape=forest --video=.review/perf/clip --clip=30
```

`load-profile` serves `dist/client` like GitHub Pages (`PROFILE_ROOT` serves another build) and loads it, on `--spot` when given, cold, then warm (service worker
and HTTP cache), with Chrome's Fast 4G (9 Mbps, 165 ms) and Slow 4G (1.6 Mbps, 563 ms) presets.
`drive-profile` drives a pinned course with autodrive and records frame times, draw calls,
triangles, textures, heap, long tasks and every change of quality, shadow or terrain detail.
Devices: `gpu` (1600x900), `mid` (3x CPU throttle, 1280x720, reporting an Iris Xe laptop GPU),
`low` (6x CPU throttle, 960x540, pixel ratio 1) and `software` (SwiftShader, 1280x720). Frames
run with vsync off, so frame times are not rounded to the 16.7 ms grid of a headless display;
the stability tables below were taken with vsync on and read higher. A fresh browser profile
is used per device, so each run is a first visit and picks its own tier. The machine used for these numbers is shared with other jobs, so
absolute frame times are noisy; compare runs taken back to back.

Pop-in is counted with `scripts/pop-count.ts`. It needs the engine on `window.voyage`, which the
dev server has and a production build gets with `VITE_EXPOSE_VOYAGE=yes`:

```sh
VITE_EXPOSE_VOYAGE=yes bun run build
bun scripts/pop-count.ts --root=dist/client --network=slow4g --seconds=60 --shots=.review/pops
bun scripts/pop-count.ts --url=http://127.0.0.1:3061/ --spot=forest-42@0.0 --seconds=30
```

It loads a pinned spot cold, saves the start screen, presses Start, turns on autodrive and checks
every frame for scenery within 150 m and in view. An object that appears where nothing stood a
frame before is a pop, one that disappears with nothing left in its place is a vanish. Cross-fades,
moving things (the car, traffic, animals, particles) and hand-overs where a new copy replaces the
old one are not counted. It also lists downloads that were requested before Start and finished
after it, and every quality change during the run.

Sudden changes in the picture are found with `scripts/artifacts.ts`. It drives on autodrive, saves
the chase view every 0.25 s and the cockpit every second, and once a second draws the same camera
twice, a second apart, so that whatever differs is a change in the world and not the car moving.
Each second that shows a difference is driven again and compared every 0.25 s, which tells a change
that happens at once from a slow fade. Every 5 s it also moves the camera by half a pixel and lists
detail that appears or vanishes between pixels, and counts stray pixels, which are negative, not a
number or far too bright before grading:

```sh
bun scripts/artifacts.ts --url http://127.0.0.1:3002/ --landscape alpine --condition rain --seconds 90 --out .review/artifacts
```

## Baseline, 19 December 2026

### What loads before the first frame

| File or kind        | Transfer                       | Parsed  | Before first frame |
| ------------------- | ------------------------------ | ------- | ------------------ |
| index.html          | 12 KB                          | 31 KB   | yes                |
| routes.js           | 550 KB                         | 1523 KB | yes                |
| three.js            | 185 KB                         | 722 KB  | yes                |
| ultra.js            | 172 KB                         | 345 KB  | yes                |
| index.js            | 109 KB                         | 336 KB  | yes                |
| styles.css          | 9 KB                           | 39 KB   | yes                |
| sound-worklet.js    | 35 KB                          | 114 KB  | no                 |
| sw.js               | 7 KB                           | 26 KB   | no                 |
| Models              | 195 files, 41.8 MB             |         | 28 files, 2.5 MB   |
| Textures and images | 281 files, 10.4 MB             |         | 13 files, 1.7 MB   |
| Fonts               | 12 files, 191 KB               |         | 4 files, 55 KB     |
| Audio               | none, all sound is synthesised |         |                    |

### Loading

| Network | Visit | First paint | Start screen ready | Start to driving frame | Sent before ready | Long tasks before ready |
| ------- | ----- | ----------- | ------------------ | ---------------------- | ----------------- | ----------------------- |
| none    | cold  | 0.20 s      | 10.9 s             | 0.56 s                 | 5.3 MB            | 27, longest 2.0 s       |
| none    | warm  | 0.21 s      | 6.2 s              | 0.34 s                 | 0                 | 8, longest 1.1 s        |
| Fast 4G | cold  | 0.62 s      | 5.4 s              | 0.28 s                 | 5.3 MB            | 7, longest 0.6 s        |
| Fast 4G | warm  | 0.10 s      | 3.5 s              | 0.13 s                 | 0                 | 7, longest 0.6 s        |
| Slow 4G | cold  | 1.5 s       | 22.1 s             | 0.18 s                 | 5.2 MB            | 4, longest 0.4 s        |
| Slow 4G | warm  | 0.09 s      | 2.2 s              | 0.18 s                 | 0                 | 3, longest 0.4 s        |

### Driving, 60 s of autodrive

| Device   | Landscape | Median / p95 frame | Draw calls | Triangles | Heap   | Quality changes |
| -------- | --------- | ------------------ | ---------- | --------- | ------ | --------------- |
| gpu      | forest    | 67 / 133 ms        | 380        | 1.74 M    | 215 MB | 4, ends on low  |
| gpu      | alpine    | 50 / 133 ms        | 506        | 1.18 M    | 165 MB | 4, ends on low  |
| gpu      | jungle    | 67 / 150 ms        | 462        | 2.09 M    | 178 MB | 4, ends on low  |
| low      | forest    | 67 / 150 ms        | 353        | 1.64 M    | 207 MB | 5, ends on low  |
| low      | alpine    | 83 / 150 ms        | 331        | 1.08 M    | 163 MB | 3, ends on low  |
| low      | jungle    | 83 / 133 ms        | 368        | 1.61 M    | 196 MB | 3, ends on low  |
| software | forest    | 217 / 333 ms       | 187        | 0.30 M    | 124 MB | 2               |
| software | jungle    | 283 / 733 ms       | 226        | 0.55 M    | 126 MB | 3               |

Every gpu and low run stepped ultra 1.0, 0.8, 0.6, then ambient occlusion off, then dropped to
low, which halves the shadow span (150 m to 57 m), shrinks the shadow map (4096 to 1024) and
swaps terrain detail from high to low. The frames stayed just as slow, because the processor
was the bottleneck.

## Quality stability

The level is chosen before the drive and stays for the whole drive, unless the machine really is
too slow for it. The levels are ultra, high, high without the cinema effects ("plain") and low.
Only the render scale moves in between, and only when it has to (`src/game/quality-hold.ts`):

- **Too slow.** Two seconds after the start are not judged. After that, at any time in the drive,
  three seconds of slow frames bring a step, which goes straight to the scale that fits. A hitch of
  up to two seconds changes nothing. Good seconds take back half of what slow seconds add, so a drive
  that is slow for almost half of the time is helped as well.
- **Useless steps.** A step has to bring two fifths of what fewer pixels promise, or it is taken back,
  also when it only spares the card while the processor holds the frames back. The next one needs ten
  good seconds first. Known limit: when frames jump between 17 and 100 ms and there is no graphics
  timer, most of the simulated drives (34 of 40) still end at a small size that does not help.
- **Graphics timer.** Some timers count overlapping work more than once. On an M4 Pro the reading was
  1.4 to 2.6 times the real card time. A card cannot work longer than the frames last, so a timer
  that reads over 1.1 times the frame in two half seconds in a row is not used again in that visit.
- **Sharper again.** After 25 calm seconds the scale rises by 0.05, and by another 0.05 every
  12 seconds while that goes well. A sound graphics timer or a display faster than 60 Hz can show
  that more fits at once, or that nothing does. Only the last 25 calm seconds count for that. A
  size that failed is tried again only after 50 calm seconds, then after 100, 200 and 400 each time.
  A new landscape, season, weather, time of day or view starts this afresh.
- **Smooth before sharp.** A larger size is on trial for its first minute, against the size before it.
  Only the frame time lost to late frames counts. When it loses clearly more than one frame a second
  and also more than twice what the smaller size lost, it goes back. So hitches that come at every
  size never keep the picture small. When it loses more than one frame in four seconds, the next step
  waits until the minute is over. So a card at the edge of 60 frames a second that was lowered once,
  by a burst or because it was slow, stays smaller for as long as that loses fewer frames.
- **Just over the limit.** At full size, one step is taken when more than one frame a second was lost
  over a minute in which the graphics timer shows the card busy for more than 98 percent of the
  time. Hitches make the frames longer than the card needs, so they do not cause this step. If the
  next minute still loses more than half as much, the full size comes back and is left alone for 400
  seconds. Without a graphics timer this step is never taken.
- **Level.** It falls by one after 45 slow seconds at the lowest scale. A drive that the processor
  holds back below 32 frames a second moves one tier down after the same time. From plain it goes to
  low only below 40 frames a second. A level that fell does not rise again in that visit.
- **Displays at 30 Hz.** Steady frames of 33 ms with no quicker or uneven frame among them are taken
  for the pace of the display. They never cost a level.
- **Not judged.** The garage and the three seconds after it, two seconds after a hidden tab, a
  pause, photo mode, and frames in which the world is rebuilt or fades.

Scale steps ease in, about 0.3 a second; level changes cross-fade. Shadows stay as they were at the
start of the visit until a quality is picked in Settings.

`bun scripts/quality-series.ts` drives the real controller through simulated machines, loads and
displays and prints one line for each drive. The machines are models, so it shows how the
controller reacts, not how fast a real card is.

The tables below were measured with an earlier version of these rules.

| Run                              | Quality changes                                    | Shadow and terrain changes |
| -------------------------------- | -------------------------------------------------- | -------------------------- |
| low, forest, 5 min, before       | 3: ultra to low at 6.7 s, then two resolution cuts | 1                          |
| low, forest, 5 min, after        | 0                                                  | 0                          |
| gpu, 60 s each landscape, before | 4 per run, ending on low                           | 1 per run                  |
| gpu, 60 s each landscape, after  | 1 per run: render scale 1.0 to 0.85, eased         | 0                          |

Paired runs on the same pinned forest course, taken back to back:

| Device   | Before: frame median / p95, changes         | After: frame median / p95, changes         |
| -------- | ------------------------------------------- | ------------------------------------------ |
| gpu      | 50 / 117 ms, 15 changes ending on low       | 33 / 83 ms, one eased step to 0.85 scale   |
| low      | 117 / 283 ms, 5 changes ending on low       | 100 / 150 ms, no changes                   |
| software | 300 / 867 ms, 3 resolution cuts within 15 s | 333 / 633 ms, 3 resolution cuts 25 s apart |

A frame parked at the same spot on ultra is unchanged: SSIM 0.9998, PSNR 61.8 dB.

## Device tiers

Every visit used to start on ultra unless the browser reported 4 GB or less or 4 cores or less.
Now the starting tier is picked before the first frame and stored per device in
`slow-voyage-device`:

1. A ceiling from the device: software renderers, known weak GPUs (older Mali, Adreno 5xx and
   earlier, PowerVR, Intel HD and UHD) and 2 GB or 2 cores start on low; phones, 4 GB or 4
   cores and very large screens without a strong GPU stop at high.
2. A processor warm-up during the loading screen, capped at 250 ms and about 12 ms on a fast
   desktop. A score of 9 or more allows ultra, 4.5 or more allows high; a strong desktop GPU
   reaches ultra from 4.5.
3. A probe at the end of loading, for ultra and high. It draws the scene at the lowest scale, one
   frame if that is quick and up to three if not, and the quickest one counts. After 100 ms the third
   is drawn only when the best so far took less than 25 ms, so a busy start does not decide alone.
   Ultra needs a frame of 16.4 ms or less, high needs 22.5 ms or less or starts as plain, and a
   processor that alone needs more than 22.5 ms starts on low, or on high with a strong desktop GPU.
   A level that the last visit had may take a tenth more: 18.2 and 25 ms. So a machine at the edge
   mostly starts on the same level instead of changing with the noise of the probe.
4. Every visit runs the warm-up and the probe again, and a remembered drop only caps what they
   allow. A visit that was held back lowers the start of later visits only when the next visit is
   held back too. A visit with 25 calm seconds and no strain in between clears it. The memory lasts
   12 hours from the first of the two. A slow processor counts only when it was seen while driving,
   never when only the probe saw it.
5. A quality picked in Settings always wins: it is stored as the player's choice and its level is
   never lowered. Only its render scale may drop.

Warm-up scores from fresh pages: 13 at 1x CPU, 5.2 at 3x, 4 at 4x and 2.6 at 6x.

| Profile  | Before: starts on, median / p95 | After: starts on, median / p95 |
| -------- | ------------------------------- | ------------------------------ |
| gpu      | ultra                           | ultra, 15.8 / 29 ms            |
| mid      | ultra, 20.6 / 41.5 ms           | high, 17.6 / 29.8 ms           |
| low      | ultra, 55.8 / 97.5 ms           | low, 29.8 / 48.1 ms            |
| software | software renderer path          | low, 291 / 992 ms              |

The low tier also redraws the minimap every third frame instead of every second, which is worth
about 1 ms a frame at 6x.

## First frame

Shaders that the drive needs later used to compile in the middle of a frame, so the first seconds
after Start and the first faded tree, open field or shore stalled for 100 to 240 ms. Every program
is now compiled while the start screen waits: faded copies of scenery that can cross-fade, and the
open ground and shore materials. The live reflections come after the first frames (`src/game/mirror-
warmup.ts`): the drive opens on the plain sky reflection, then the probe fills one band at a time,
the live car shaders and the direct-to-screen scenery shaders are built in short idle slices, and
once all the car shaders have linked the reflections ease over in about a second and a half with
uniforms only. The sound graph is built during idle time on the start screen, so Start only resumes
it. Cabin textures upload in short idle slices, and spare vehicles for the garage are built only
while the car is stopped or the drive is paused, never on a moving frame.

Production builds, pinned course, 20 s of autodrive after Start, vsync off, back to back:

| Profile         | Click frame, before / after | Longest frame, before / after | Shaders linked while driving |
| --------------- | --------------------------- | ----------------------------- | ---------------------------- |
| gpu, forest     | 214 to 231 ms / under 50 ms | 205 to 244 ms / 61 to 105 ms  | 3 to 14 / 0                  |
| gpu, highlands  | 184 ms / under 50 ms        | 173 ms / 62 ms                | 16 / 2                       |
| low, 6x, forest | 676 ms / 167 ms             | 666 ms / 118 ms               | 2 / 0                        |

On Slow 4G the start screen is ready at the same time (about 22 s, bandwidth bound) and Start
to driving drops from 258 ms to 144 ms.

The garages near the start are built while the start screen loads, not on the first frame after
it is ready. At 6x CPU slowdown the first frames after ready took 280 and 209 ms, 53 to 64 ms of
it raising the garage and sampling its apron; they now take 164 and 131 ms, the same as any
throttled frame, which is spent streaming terrain. The two highland shaders still linked while
driving belong to traffic models, compiled with `compileAsync` before the traffic is revealed, so
they never stall a frame.

```sh
bun scripts/load-profile.ts --network=slow4g --visits=cold --filmstrip=.review/film
bun scripts/filmstrip.ts ".review/film/slow4g=Slow 4G cold load" --out=.review/filmstrip.jpg
```

## First scene

The start screen opens only once everything in view from the start pose is dressed: the road,
ground and rock surfaces, the car body and its lamp lenses, the season's roadside models and the
tree pictures. Before, a slow link could still be fetching the asphalt or the car when Start
appeared, and they changed in front of the player. Roadside models are fetched only for the looks
the current season can show.

The build lists those files for every landscape and season (`src/game/first-scene.ts`), and
`scripts/preload-scene.ts` writes a small script into the page head that picks the visitor's
landscape and season from the link or their saved settings and preloads that list with the car and
models first (`scripts/start-script.ts`). The code gets the link first because the engine cannot
start without it. On a fast link the whole list is asked for at once when less than 120 kB of code
is still on its way. A slow or light link takes four files at a time, once at most one code file is
missing, and so does a browser that cannot follow a download as it streams. The same script adds up the bytes of
finished downloads, and the cover's trace, bar and percentage show that share together with the
engine's own building progress. The ultra effects code is preloaded when the remembered tier is
ultra, or on a first visit when the device can reach ultra (not mobile, more than four cores and
more than 4 GB).

On Slow 4G the first scene for highlands in summer is about 3.6 MB, so Start opens near 23 s:
the download is bound by bandwidth, and the order of requests no longer leaves the link idle.

Where the trunk ends in each tree picture is measured from its pixels once and kept in
`slow-voyage-boles`, under the picture's URL, tile size, season and browser version
(`src/game/bole-memory.ts`), so later visits skip the canvas read-back. Development servers do not
keep it, because their picture URLs do not change with the content.

## From the page to the drive

On a fast link the first frame waits for the processor, not for bytes, so the work before it is
spread out:

- The page head starts a ground worker (`src/game/ground-scout-worker.ts`) as soon as the `ground`
  and `three` chunks are in, on devices with four or more cores. The engine sends it the road and
  the start position, and it shapes the near ground tiles and the far ground with the same functions
  the page uses, while the page plants trees and builds the car. A test checks that both give the
  same numbers. If the worker sends nothing for 0.7 s, or is missing, the page shapes the ground
  itself. The worker ends before Start opens, so it costs nothing during the drive.
- Shaders start linking once the scene's materials are ready (`warmAhead`), while the ground is still
  being laid, and the engine polls them instead of blocking on the first one.
- WebGL extensions are asked for right after the renderer is made. Asking for one while programs
  compile makes the page wait for all of them.
- After the near tiles the worker sows the first groves (`grove-sowing.ts`), shapes the far ground, bakes
  the hillside light on landscapes that shade themselves, measures the shore, paints the puddle and
  dirt map of the road and surveys the ground for the first minimap. The page takes each over as it is, in the order it needs them. Tests compare every
  one with what the page would have made.
- The stand-in car shell is built only when the car's model file does not come.
- The ground is laid while pictures and models still arrive. Planting waits only for the models.
- The tree pictures are painted into their atlas once, when the last one is in.
- Fabric patterns of cabins that are not on the road yet are painted after Start opens, in steps of
  2 ms of idle time, and the programs of motorcycles and other cabins link in slices of 4 ms.
- Both headlight patterns come from one sweep, and the garage search is skipped where no garage can
  reach.

`load-profile --network=cable` loads at 20 Mbps with 40 ms latency.

`scripts/start-line.ts` prints the time line of a start: every request with its size, start and end,
module evaluation, long tasks, pictures, ground, trees, the car, the programs linked before Start opens
and how long the page waits on them. It serves a build over HTTP/2 with 20 Mbps and 40 ms delay, opens
it with an empty profile, waits for the offline worker to keep what was loaded, closes the browser and
opens it again for the warm visit. It presses Start the moment it can be pressed.

```sh
VITE_EXPOSE_VOYAGE=yes bun run build
cp -r dist/client .review/start-before
bun scripts/start-line.ts --root=.review/start-before,dist/client --rounds=3
bun scripts/start-line.ts --root=dist/client --landscape=forest --rounds=1 --profile=.review/start
bun scripts/start-line.ts --root=dist/client --landscape=forest --rounds=1 --gl=software
```

By default WebGL is the silent stand-in of `frame-cpu`, on the real clock and with the real ground
worker, so the numbers are the page's own processor time on the path a graphics card takes. The first
run learns the shaders and is slower, so throw it away. `--link=30` makes every program take 30 ms to
link on `--link-lanes=4` threads. Each run ends with the processor score of `device-tier.ts`, taken on
an empty page, so that times from two machines can be compared. `--drive=10` stays for ten seconds
after the first driving frame and counts the long tasks of the page in that time, idle work included. `--gl=software` uses the software renderer, for the time of picture
decoding inside uploads.

## First files

What a first visit fetches before the car can drive, compressed as on GitHub Pages:

| Landscape | Before  | After   |
| --------- | ------- | ------- |
| alpine    | 4.08 MB | 2.86 MB |
| canyon    | 3.89 MB | 2.72 MB |
| desert    | 3.95 MB | 2.79 MB |
| fjord     | 4.16 MB | 2.89 MB |
| forest    | 3.88 MB | 2.73 MB |
| highlands | 4.03 MB | 2.83 MB |
| jungle    | 3.95 MB | 2.79 MB |

Pictures and models go through `tools/assets/pack.ts` (see [assets.md](assets.md)).
`scripts/lean-ultra.ts` leaves unused data out of three libraries at build time: the weights
of a denoiser that stays off, the sections of the edge smoothing table that only temporal
modes read, and the mesh decoder for browsers without wide instructions. All browsers the
build targets have those instructions (Chrome 91, Firefox 89, Safari 16.4); older ones can no
longer load the models. None of it changes a pixel.

Cloudflare Pages compresses the code but sends `.glb` files as they are. `scripts/packed-models.ts`
therefore packs every model with gzip while building, before its
address is made, so a packed file never carries the address of a plain one. `steady-load.ts`
recognises a packed file by its first two bytes and unpacks it in one go with the unpacker that
comes with three.js, about 10 ms for a car. The `DecompressionStream` of the browser was slower:
it needs many turns of a main thread that is busy while the game starts. All models together
went from 42.8 to 20.2 MB, the first car from 406 to 207 KB. The local servers
of `scripts/` leave models as they are too, so local numbers match the live site.

On a first visit Start waits only for half-size copies of the road, ground, rock and tree
pictures (`?first` in `scripts/light-textures.ts`). The full pictures load once the car can
drive. Each is sent to the graphics card once, limited to the detail of its half-size copy, and
`first-look.ts` lifts that limit over 1.2 s, so nothing jumps. A visitor whose page is held by
the service worker has the full pictures already and starts with them.

## Slow links

A visitor on a slow link gets lighter road, ground, rock and tree pictures for the whole session:
Save-Data, a `slow-2g`, `2g` or `3g` effective connection, or a device that starts on the low tier.
The choice is made once when the drive starts and never swaps textures mid-drive; everyone else
keeps the full textures. The build makes the light copies with sharp (`?light` imports through
`scripts/light-textures.ts`, WebP quality 80: half size for the road, which fills the view up
close, and quarter size for ground detail, rock and trees), the game maps each full picture to its
light copy (`src/game/slow-link.ts`), and the page head preloads the light list on the same rule.
Light copies are part of the offline world fill, so a device that drops to the low tier between
visits still reloads offline, and on a slow link the offline world fill and the garage prefetch
wait instead of competing with the drive.

On Slow 4G, which Chrome reports as `3g`, the highland first scene drops from 3.6 MB to 2.2 MB and
Start opens at 15.3 s instead of 23.0 s locally. Fast 4G downloads no light copies.

Production takes about 3 s longer than a local run for the same bytes: under the emulated 563 ms
latency the DNS, TCP and TLS set-up of a fresh HTTPS visit puts the first byte of the page at
about 3.1 s, against 0.6 s from a local server. Count bytes before ready with `transferSize` of
the entries that finished before `.intro.is-ready`; totals taken later include traffic models and
everything fetched after Start.

Ready on Slow 4G is bound by bytes, not by order: the link stays full from the first request to
ready, so it only moves when fewer bytes are sent. Fetching the game code ahead of the scenery
finished the code about 4 s sooner but the scenery about 4 s later, and ready stayed at 15.2 s.
Lazily loading boulder kinds the first view might not place was also dropped: stone collision
comes from the planned list, so a model that arrives after its tile is built leaves an obstacle
that is not drawn yet.

## JavaScript

GitHub Pages serves every chunk gzip-compressed (`content-encoding: gzip`, no brotli) and minified.
Before Start the page loads React and the router (`index`, 112 KB gzipped), three.js (`three`,
189 KB: core, WebGL renderer and shaders, glTF loader, meshopt decoder), the world and its ground
(`ground`, 98 KB, shared with the ground worker) and the game (`routes`, about 515 KB). Ultra devices also load `ultra` (177 KB), mostly the ambient occlusion noise and
SMAA lookup textures.

Almost everything in `routes` is used by the first frame: the world, terrain, physics, the car,
roadside scenery and the HUD. Loading the drive audio and the settings, garage and help panels
after the first frame was tried: it took 30 KB off the start bundle but Start did not move
(16.1 s against 16.2 s on Slow 4G), because Start waits for the first scene's textures, not the
code, and V8 parses function bodies lazily, so fewer bytes barely change the parse and compile
time (53 ms against 54 ms at a 6x CPU throttle). `load-profile --cpu=6` loads with a throttled
CPU for low-end checks.

## Steady frame cost

`scripts/frame-cpu.ts` measures the JavaScript of one frame without a graphics card. It opens a
build in headless Chromium, replaces WebGL with a silent stand-in that still answers for shaders
and their uniforms, and runs the page on its own clock at 60 frames a second, so every run drives
the same road and draws the same frames. Loads and messages between tasks are handed over in the
order they were asked for.

```sh
VITE_EXPOSE_VOYAGE=yes bun run --bun vite build --minify false
cp -r dist/client .review/frame-cpu/before
bun scripts/frame-cpu.ts --root=.review/frame-cpu/before,dist/client --rounds=3
bun scripts/frame-cpu.ts --root=dist/client --garbage --rounds=1
bun scripts/frame-cpu.ts --root=.review/frame-cpu/before,dist/client --compare --proof=30 --rounds=1 --lanes=4 --warm=5 --seconds=30
bun scripts/frame-cpu.ts --root=.review/frame-cpu/before,dist/client --compare --proof=1 --rounds=20 --lanes=4 --warm=0 --seconds=0.1 --busy=10 --landscape=desert --camera=cockpit --daylight=day
bun scripts/frame-cpu.ts --root=dist/client --landscape=forest --rounds=1 --profile=.review/frame-cpu/forest
```

By default it drives 60 seconds in every landscape, chase and cockpit, day and night, each in a
new browser. Every part of the frame is timed without the parts it calls. Terrain streaming has no
time limit on this clock, so it is listed on its own. `--proof=30` hashes what every draw of each
thirtieth frame would show (program, uniforms, textures, buffers and state) with the page's own
dials, and the car and camera at every frame. `--garbage` counts memory made per part, and
`--profile` writes a CPU profile. What the graphics driver costs is not measured, only how many
calls reach it.

`--compare` checks every run against the first run of the first build, scene by scene, and ends with
an error when one differs. The draws of a frame are compared as a bag of hashes, so their order does
not matter. The clock at the opening, the path and the page with its minimap must match exactly. The
only draws that may be missing are those of people and animals, whose labels end in an asterisk, and
only between two builds. Each one left out is also posed by the script, which checks that none of its
points lies in the view or in the shadow box. `--busy=10` keeps ten extra processes spinning, to show
that a slow machine changes nothing.

`--shots=.review/frame-cpu/shots` draws one still per scene and build at the end of `--seconds`, with
the software renderer in place of the stand-in. Clock, seed and road are the same, so two builds that
draw the same give the same file.

React announces the start screen through a message channel. While that channel ran in real time, a
busy machine could see the start screen one frame late, and the whole drive then ran 16.7 ms later on
the script's clock: the same draw count and distance, but another path hash and most draws different.
The script now delivers those messages itself.

The frame loop keeps to a few rules that this script guards:

- Lights are read once per pass, and each shader is sent only the lamp fields it does not hold yet
  (`light-uniforms.ts`).
- Ground and road leave out work that ends up weighed with zero, and take slow noise and near cloud
  shade from the corners of the mesh (`slow-clouds.ts`, `plain-light.ts`). Ground tiles beyond 256 m
  use a shorter shader of their own (`far-shader.ts`), and a test keeps the near one from growing.
- The road, and the ground beside it, read the baked light of the land at the corners of the mesh
  (`known-place.ts`) and leave a bump alone when it would tilt the surface by less than a thousandth
  (`slight-tilt.ts`).
- The text of ground, road and paint is folded for the loaded landscape (`shader-choice.ts`,
  `ground-blocks.ts`): what no season, weather or hour of it can show is left out. Snow is in the
  text of ground and road only in a season that has it, so a change into or out of winter links new
  programs. `warmLand` makes them ready first, and the old picture stays until then, for at most 8
  seconds.
- Open ground is drawn after the trees and before the blades of grass (`draw-order.ts`), so ground
  behind trunks and leaves is not shaded.
- Two-sided and shadow materials keep one settled copy per use, so no shader is looked up again
  between draws (`draw-variants.ts`).
- People and animals that neither the camera nor the shadow box can see are not posed or drawn
  (`cast.ts`).
- Trunks near a wheel or an animal come from a small index, not from a walk over the whole tile
  (`trunk-index.ts`).
- The parts of the car are placed once per frame, just before drawing.

### Memory left behind

The browser stops the page to clear memory that is no longer used. `scripts/drive-garbage.ts` drives
with the same stand-in and clock, lists how many KB a frame each function leaves behind, by file and
line, and then counts every clean-up of a longer drive with its length. The build needs source maps:

```sh
VITE_EXPOSE_VOYAGE=yes bun run --bun vite build --sourcemap
bun scripts/drive-garbage.ts --root=dist/client --landscape=forest,jungle --warm=20 --seconds=30 --drive=180
```

`--whole` adds everything a function calls to its own share, and `--arrays` lists the typed arrays and
where they are made. New land is built without a time limit here, so all of it is counted.

## Streaming while driving

`scripts/stream-steps.ts` drives at 200 km/h with the same stand-in for WebGL and records every single
step of streaming work: the name of the generator, the pause it started and ended at, and its time.
Here the real clock limits the streaming, as in the game. It also counts long frames, frames that met
missing ground, new uploads and the distance at which each tile, stone field and garage appeared.

```sh
bun scripts/stream-steps.ts --root=.review/stream/before,dist/client --seconds=120 --rounds=2
bun scripts/stream-steps.ts --root=dist/client --clock=still --hashes --seconds=30
bun scripts/stream-proof.ts forest jungle
```

Run it with nothing else busy. Streaming keeps to these rules:

- A step stays under 2 ms on a laptop. Loops over ground reads, corners or instances pause every few
  rounds, and the pause never changes the order of the work or of the random numbers.
- A search that needs another search waits for it with a pause. `prepareCrossings`,
  `prepareWaterfalls`, `prepareGarages` and `prepareFarmsteads` run ahead of the road, so the ground
  is known before a tile asks for it.
- All streaming in one frame shares one purse (`StreamPurse` in `stream-pace.ts`). Field updates and
  far shores come out of it too. Frames that draw the reflections take less. What a frame leaves over
  is owed (`purse.owed`) and later frames pay it back in full, so nothing is built later than before.
- What a search found is kept with `remember`, which forgets only the oldest entry of a full memory.
  Forgetting everything at once makes half built groves search it all again in one step.
- Stones are placed while their tile is built. When a tile comes into reach, its matrices are only
  copied (`Boulders.prepareSteps` and `Boulders.show`).
- The roadside garage is built in slices from 300 m before it may appear and still appears at 650 m.
- `scripts/stream-proof.test.ts` compares hashes of finished tiles, open ground, groves, garages and
  waterfalls with those in `stream-proof.json`. After a wanted change to the world, write that file
  again from the output of `scripts/stream-proof.ts`.

## Sending to the graphics card while driving

`scripts/upload-log.ts` drives at 200 km/h with the stand-in for WebGL and logs for every frame the
bytes of each kind of upload, the owner of each large one, mipmaps, new programs, and buffers and
textures made and thrown away. `--check=60` also keeps its own copy of every buffer from the first
byte on and compares, in every sixtieth frame, all values that a draw reads with those in memory. A
buffer that was sent too late or in part is reported as stale, and the script then ends with an error.

```sh
bun scripts/upload-log.ts --root=.review/uploads/before,dist/client --seconds=120
bun scripts/upload-log.ts --landscape=jungle --seconds=30 --check=60 --least=1000
```

Use one lane for times and at most two for bytes. No frame of a drive should send more than 1 MB, and
no program should be made after the first 5 s. These rules keep it so:

- What is built ahead of the car goes through the desk in `upload-desk.ts`. `uploads.deliver(object)`
  queues its buffers, and `uploads.flush` sends up to `uploadPace.driving` bytes a frame, more when
  the queue is long. This byte budget works beside the time budget in `stream-pace.ts`.
- Nothing waits for the desk. When an object is shown, the rest of its buffers go in that same frame.
- What others send in the same frame is taken off the budget with `uploads.spend`. In the frame of an
  origin step the queue waits, because tyre marks and particles are sent whole there.
- Three.js forgets to clear the ranges of a buffer when it creates it, so the next small change sends
  everything again. Use `streamed` or clear them in `onUpload`.
- `uploads.reserve` makes a buffer by its size alone. Then only the used part is sent.
- A list that must keep its order gives each tile a place of its own (`shadow-places.ts`).
- Buffers that move as a whole at an origin step have a twin (`buffer-swap.ts`). The twin is filled a
  few metres ahead, and at the step only the rows that changed since then are sent.
- Kinds whose size varies with the land get their full room at the start
  (`sectionBatching.varied`), so that no second batch is needed while driving. A kind that first
  appears while driving gets room for `sectionBatching.late` tiles.
- The log counts buffers made by size alone as `reserved`, apart from the bytes sent. A browser may
  still clear them, so keep them small while driving.

## Other parts at 200 km/h

`--parts` makes `scripts/stream-steps.ts` keep the time of every named part in every frame.
`scripts/drive-parts.ts` reads those files and lists the middle of the rounds for each frame, and how
often a part passed 4 ms in every round. A frame that is slow in one round only is a pause of the
machine. `scripts/drive-paths.ts` lets the self-driving car steer by itself in two builds and tells
the first frame in which the two paths differ, with distance, hits, rescues, time off the road and
the largest sideways acceleration.

```sh
bun scripts/stream-steps.ts --root=.review/drive/before,dist/client --rounds=3 --parts --out=.review/drive/runs.json
bun scripts/drive-parts.ts --runs=.review/drive/runs.json --least=2
bun scripts/drive-paths.ts --root=.review/drive/before,dist/client --speeds=100,200 --lanes=4
```

- The self-driving car plans every 0.1 s. It reads each list of trunks once per search, and what it
  has worked out about the sight along the road is kept until the corridor is built again.
- People and animals are planned two slots ahead in slices, and at most one model is copied a frame.
- The minimap reads three rows of heights a frame.
- One pool of trees moves its anchor per frame, unless a pool is twice as far away as allowed.
- Each group of stones and small plants keeps an anchor of its own. At an origin step one group
  follows per frame and swaps to its twin, and the twins are filled one group a frame before it.

## Long single steps

`scripts/long-steps.ts` drives every landscape in summer and winter and keeps the time of every step
of the game loop, of streaming and of building, with the function it belongs to. Every drive runs
several times. A step counts with the middle of its rounds, so a pause of the machine in one round
does not make a step slow. The table is ranked by the share of calls that run long, or by their middle
time with `--by=typical`. The build needs its names, so it is made without minifying.

```sh
VITE_EXPOSE_VOYAGE=yes bun run --bun vite build --minify false
bun scripts/long-steps.ts --seconds=180 --speed=130,250 --rounds=3 --out=.review/long-steps
bun scripts/first-draws.ts --clock=real --landscape=jungle --speed=200
```

The browser cleans up memory after a set amount of garbage. The page makes the same garbage in every
round, so such a pause falls on the same small call each time and looks like slow code. The script
gives the browser a large young heap, listens for its collections and takes each off the innermost
step it fell into. It prints how many it left out. Read the rest of the table with these in mind:

- `field.work` and `field.update` have no time limit on the still clock and hold thousands of steps.
- A single long call in one drive is often the compiler, which sets aside a function after its first
  thousands of calls. Trust a step that is long in several drives.

`scripts/first-draws.ts` tells for every frame what is drawn for the first time, which programs and
textures are made and how many bytes are sent. The card makes a pipeline at the first draw of a
program with its layout of corners, so a frame can take 60 ms with little script.

- The shore map reads two lines ahead of the car, 128 heights a frame, and is only moved when it steps.
- The shore map waits one frame when the origin steps, so that it does not meet the tyre marks.
- The mirror takes on everything it will show in the last frame behind the loading screen, so its first
  picture brings nothing new and it is live on the same frame as before. A mirror made later takes on two
  new kinds a frame.
- Interior pictures are sent by bytes as well as by time, at most about half a megabyte a turn.
- Models of people, animals and cars are taken apart in slices after the first frames.
- What is drawn for the first time after the start is spread over frames, two kinds a frame. All callers
  share one line, and it rests in a frame in which the mirror takes on something new.
- Traffic goes to the head of that line, the mirror waits for it, and its models are fetched and taken
  apart while the programs link, so the first cars come no later for being spread.
- After an origin step only living particles and visible tyre marks are sent again.
- The trees of the reflection are laid around their next anchor 1024 a frame, long before it is needed,
  so moving the anchor only changes two buffers over.
- The grass around the car keeps its twin up to date with every cell it fills, so an origin step only
  changes the two over and neither moves nor compares a blade.
- The trees of a tile are sorted into their cells while the tile is built, for the picture and for the
  shadow, not in the frame that shows them.
- Garages, tunnel portals and the far houses are built in steps that pause.
