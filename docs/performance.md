# Performance

How fast slow.voyage loads and runs, measured the same way each time so changes can be
compared. Production is GitHub Pages: every file is served with `cache-control: max-age=600`,
HTML, JS, CSS and GLB are gzipped, WebP is not, and there is no brotli.

## Measure

```sh
bun run build
bun scripts/load-profile.ts --network=none,fast4g,slow4g --out=.review/perf/load.json
bun run --bun vite --host 127.0.0.1 --port 3061 --strictPort
FRAME_URL=http://127.0.0.1:3061/ bun scripts/drive-profile.ts --seconds=60
FRAME_URL=http://127.0.0.1:3061/ bun scripts/drive-profile.ts --seconds=300 --device=low --landscape=forest --video=.review/perf/clip --clip=30
```

`load-profile` serves `dist/client` like GitHub Pages and loads it cold, then warm (service worker
and HTTP cache), with Chrome's Fast 4G (9 Mbps, 165 ms) and Slow 4G (1.6 Mbps, 563 ms) presets.
`drive-profile` drives a pinned course with autodrive and records frame times, draw calls,
triangles, textures, heap, long tasks and every change of quality, shadow or terrain detail.
Devices: `gpu` (1600x900), `low` (6x CPU throttle, 960x540, pixel ratio 1) and `software`
(SwiftShader, 1280x720). The machine used for these numbers is shared with other jobs, so
absolute frame times are noisy; compare runs taken back to back.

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

Quality is now judged once, in the first seconds of a drive, and then held. Later steps need
ten seconds of sustained slow frames, stay twenty seconds apart, never go back up, and stop for
good when a step did not help or the processor is the bottleneck. Resolution steps ease over a
second and a half; pipeline steps cross-fade. Shadows are chosen once per session, terrain
detail never changes on its own, and fog, the grade, bloom, ambient occlusion and motion blur no
longer follow frame strain.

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
