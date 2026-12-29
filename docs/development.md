# Development

## Run

Requires Bun 1.4.2 or newer.

```sh
bun install
bun run dev
```

The live development server uses port 3002 with hot updates. The port is strict,
so a conflicting process causes an explicit failure.

```sh
bun run validate
bun run test:browser
bun run build
bun run preview
```

Stop the development server before starting the production preview on port 3002.
The production build is a static site in `dist/client` and can be served over
HTTPS or localhost. Driving alone needs no application server.

Development and verification stay local. Checkpoint commits are published to
GitHub through Pukbot. The `Deploy` GitHub Actions workflow builds every push to
main with Bun. `wrangler deploy` publishes the room server as the Cloudflare Worker
`slow-voyage`, then `wrangler pages deploy` publishes `dist/client` and the entrance to the
rooms in `pages/functions` to the Cloudflare Pages project `slow-voyage`, which serves
<https://slow.voyage>. Its DNS record is `DNS only`: measured from India, Pages answers in
Delhi and a proxied record in Marseille. The workflow needs the repository secrets
`CLOUDFLARE_API_TOKEN`, with the right to edit Workers and Pages, and `CLOUDFLARE_ACCOUNT_ID`.
Local pre-commit checks remain mandatory.

## Rooms

Friends drive together in a room. `Drive with friends` on the start screen starts a drive,
opens a room and copies its link, `#room-` and an eight character code. While driving, the
friends button at the top and the Friends tab in the settings lead there too. Whoever opens
the link, or types the code in the Friends tab, joins.

```sh
bun run rooms
bun run test:rooms
```

`bun run rooms` serves the last production build and the rooms on port 8787. The
development server on port 3002 forwards `/rooms` there, so run both to work on rooms.

- `server/room.ts` is one Durable Object per room. It keeps the world and the rules the room
  shares and passes messages on. It hibernates while nobody sends, and forgets everything an
  hour after the last driver left.
- `src/rooms/protocol.ts` holds the messages, rules and limits both sides use.
- `src/rooms/car-frame.ts` packs a moving car into 36 bytes. The server adds one byte for the
  seat and passes the frame on without reading it. Rare messages, such as a new driver or a
  change of weather, are JSON text.
- `src/rooms/room-session.ts` links the page to the room. It is only loaded for a room, so a
  solo drive opens no socket and works offline.
- `src/game/friends.ts` draws the other cars, and `src/game/friend-motion.ts` predicts them
  between frames. Each browser drives its own car and sends it thirty times a second while a
  friend is within 40 metres, twenty times within 200 metres and five times otherwise, only
  while something changes and only when somebody else is there. Lights, horn, boost and
  skids travel with the car, so a friend sees and hears them.
- `src/rooms/room-clock.ts` gives every driver the same clock. A friend's car is carried
  forward to the present, so both screens show the two cars the same distance apart.
- `src/game/friend-crash.ts` works out a crash from both masses, speeds and angles. The
  driver who feels it first tells the other in a 7 byte message (`src/rooms/hit-frame.ts`),
  and a hit both of them noticed counts once.

The room shares landscape, seed, road, season, time of day, weather and road surface.
Traffic starts switched off in a room because every browser drives its own, and people and
animals differ between drivers. Changes made in a room do not replace the journey a driver
had saved.

Whoever opens a room is its host. The host sets how many drivers fit (two to eight, six at
first), who picks the journey, whether new drivers can join, whether cars can crash into each
other and whether drivers can use autodrive (off at first), and can remove a driver. The server checks all of it. While the host is away the
driver who has been there longest is the host.

## Controls

| Key              | Action                                                           |
| ---------------- | ---------------------------------------------------------------- |
| W / Up           | Accelerate                                                       |
| Shift            | Boost while charged                                              |
| S / Down         | Brake, then reverse                                              |
| A D / Left Right | Steer                                                            |
| Space            | Handbrake                                                        |
| F                | Autodrive                                                        |
| G                | Assistance mode                                                  |
| + / -            | Cruise speed                                                     |
| C                | Cycle camera, or leave the cinematic camera for the next one     |
| J                | Cinematic camera during autodrive                                |
| X                | Look behind                                                      |
| T                | Photo mode                                                       |
| B                | Horn                                                             |
| Q / E            | Previous / next scenery; shift down / up with the manual gearbox |
| V / Shift V      | Random vehicle / back to the previous one                        |
| O                | Pull into a roadside garage when one is beside you               |
| M                | Mute / unmute sound                                              |
| U                | Toggle mouse driving                                             |
| R                | Reset to the road                                                |
| P / Escape       | Pause                                                            |
| H                | Help                                                             |

The drive pauses itself, with the same screen as the pause key, when the tab is
hidden or the window loses focus, and when nothing has been pressed for 45
seconds outside full autodrive, the garage and the settings, whether the car is
parked or still rolling. It waits there until you choose to keep going.

Touch devices have steering and pedal buttons, and holding Boost there also
accelerates.

Settings include seven vehicles
with front, rear, or four-wheel drive, twenty-four engines and the 87 real cars
they went into, switchable antilock brakes, brake force distribution, and
traction control, seven landscapes, three seasons, six skies including a live day cycle, five kinds
of weather, paint, camera, grip, power, sound, detail, and units. Preferences are
stored on the device. Detail has three levels: Easy on the engine, Full beauty,
and Ultra. Ultra is the default on hardware that can hold it at 60 frames a
second, and it lowers its own resolution and effects, or steps back to Full
beauty, when frames run slow. Tyre smoke, dust, rain spray, sparks, and visible headlight
beams follow the detail level: Ultra shows them in full, Full beauty with fewer
particles and simpler beams, and Easy on the engine keeps only the lamp glow.

The Journey tab also chooses the road itself. Winding Roads is the full road
with every bend. Endless Straight holds one heading for the whole drive while the
hills, lakes and forests keep changing around it. Calm Drive keeps only long,
wide curves and halves the walkers on the verge. Links to a spot carry the road
mode.

The road can be Narrow, Normal or Wide. Narrow is a country lane three metres a
side. Normal, the default, is four metres a side, so a bus or a supercar has
room around it in its lane. Wide is a highway eleven metres across with a paved
shoulder outside each edge line. Rails, verges, marker posts, garages, walkers
and road wear all move with the edge, and the world is rebuilt when the width
changes. A link to a spot does not carry the width: the road runs through the
same places at any width.

Roadside rocks are on by default. Turning them off in the same place removes
every stone and boulder beside the road, so nothing solid lies in the grass but
trees, stumps and signs. Shrubs and plants stay.

Every road rolls. In all seven landscapes and all three road shapes it climbs
and descends in turn at about 3 to 5 percent, never more than 7 percent, or 8
in the Alps, with each climb or descent about 400 to 800 m long and the crests
and dips rounded over 200 m so a fast car stays planted.

The car list's easy picks include four supercars: the mid-engine Corsa V12, the
front-engine Aurelia GT with a twin-turbo six, the Strale Longtail with a
flat-plane V8 and the winged Furia R with a V10. Each has its own generated body,
gearing and synthesized engine.

Every car gathers dirt the way a real one does. Dry tarmac leaves only a slow,
light road film, while driving off the road builds dust many times faster, more
so at speed and when the wheels slip: half a minute across the desert at 50 km/h
coats the lower body, the wheel arches and the whole tail in a clear layer of
dust. Dust takes the colour of the ground: sand in the desert, red earth in the
canyon, dark soil in the forest and jungle, and lush grass gives up little of it.
The jungle, highland, forest and fjord floors are damp, so part of what they
throw up sticks as mud even on a dry day, most of all in the jungle, while the
desert and canyon stay dry dust. Rain and storms wet the body and rinse loose dust away, faster at speed,
and the body dries again in the airflow and under clear skies. While the body is
wet, from rain, puddles or wading, dirt sticks several times faster and cakes on
as dark mud. Falling rain keeps rinsing, so mud thrown up while it rains stays a
low band near the wheels, but the still wet body that drives into dust after the
rain cakes on thickly, right up the tail. Mud dries into a paler crust that
slowly sheds at speed on dry tarmac, and rain softens and removes it more slowly
than dust. Wading washes the body but leaves it wet, so the far bank makes mud
quickly. Spinning the wheels off the road throws flecks and streaks of dirt low
on the body behind them. Winter roads leave a pale salt film. Dirt sits where it
does on a real car: on the sills and lower doors, around the wheel arches, in a
fan behind each wheel and across the tail, while the bonnet and roof take only a
light, patchy settling of dust once the car is properly dusty. It covers every
outside surface, not just the paint: bumpers, trim, carbon and black cladding,
plates, lamps, wheels and tyres all gather it, so dark and two-tone cars and the
supercar bodies show it too, while the cabin stays clean. Dust is a matte coat
that hides the paint's metallic shine and reflections, lighter than dark paint
and darker than white, and wet paint looks deeper rather than brighter. Wet mud is dark and glossy, dried crust is pale, matte
and cracked, and the glass gathers a light film that the wipers keep clear in
two arcs on the windscreen. Dirt dulls the clear coat. Every visit starts with a
clean car, and brisk driving on a dry road blows dust, spatter and dried mud off
within about a minute; rain, water and the garage wash clean it faster.

Off the road the wheels raise a low plume of dust in the colour of the ground,
denser when they spin, which thins around the car so the body stays readable.
Wet ground throws muddy spray instead, lush grass raises very little, and dirty
tyres trail a thin wisp for a second or two after they rejoin the tarmac.

A roadside garage sits on a flat, unrailed spot of roughly every 3 km of road.
Slow down beside one and press O, or the on-screen prompt, to roll into the
service bay. Two mechanics can foam, scrub and rinse the car, respray it in a
new colour, swap the wheels for one of four alloy designs in four finishes, or
fit a stock or sport valved exhaust and rev it to test. Escape or Drive out
reverses back onto the road.

Lifting off the throttle from high revs crackles and pops through the exhaust,
and loaded upshifts bark. The sport valved exhaust, the default, makes the runs
longer and louder; at night a short flame flickers at the supercar tailpipes on
the biggest pops.

The minimap shows the next 1.6 km of road, the terrain, landmarks to find, and an
arrow back to the road when off it. Far from the road a pointer on screen shows
the way back. The Journey
tab copies a link that reopens the same road at the same spot.

The road only leads forward. A row of striped barriers, a taped line of posts
across the country and a wall of mist follow 250 m behind the furthest point
reached, and the minimap marks them with a red and white line. The car can back
up or turn round as far as that line and no further, and the game says so once,
the first time the car is stopped there.

The Controls tab selects full autodrive, steering assistance, or speed assistance.
Steering input releases steering assistance; pedal input releases speed
assistance. Full autodrive picks its own pace going forward; the cruise speed
governs Autospeed and Autosteer's pedals, and Stop and reverse cruise still
apply to every mode. One-pedal driving gently brakes on accelerator release without
selecting reverse. Cruise speed follows the selected display units.

Keyboard steering is free by default: a key turns the car as hard as the tyres
allow at any speed, with the same response on a fast road as on a slow one. The
steering setting can add a light or strong assist, where a tap at highway speed
only nudges the car within its lane and holding a key builds to full grip.

With no steering key, stick or touch input the car holds the heading it was left
on. Small steering corrections cancel the pull of puddles, potholes, slopes and
landings, so a straight road stays straight until you steer, and a tap sets a new
heading that is then held. Mouse steering and autodrive steer for themselves.

Rocks stand as tall as they look. A rock lower than about four fifths of the
wheel radius is driven over: the wheels climb it, the car bucks, loses some
speed and carries on, and a rock that passes between the wheels is not felt. A
taller rock is still a wall, so the pickup with its big wheels crosses slabs
that stop a low car. The straight-line hold also lines the car up with a road
it is nearly parallel to, so a lane change on a straight ends pointing along
the road instead of creeping across it. Above about 160 km/h it lines up from
a wider angle, any heading that would drift sideways slower than 6 m/s by
450 km/h, so a lane change at very high speed settles parallel to the road.

Solid things have a height. A car in the air passes over the guard rails, rocks,
stumps, marker posts, bushes, walkers and animals it clears, and steep banks and
deep water only stop a car that is down on them. Trees, buildings and landmarks
are solid at any height.

Above 250 km/h a car gains downforce with the square of its speed. The fastest
cars at raised power pass 600 km/h and stay planted over every crest, with more
grip the faster they go; the seven game vehicles never reach that speed and
drive as before.

Drag the scenery to orbit in chase view or look around in bonnet view. Scroll to
zoom in chase view and double-click to reset the camera. When mouse driving is
enabled, use the middle mouse button for camera movement. Bonnet look-around
returns smoothly to the road after release. The field of view widens subtly at
speed, and portrait framing gives the vehicle more room. The view tips a
little with hard acceleration and braking at town speeds and holds almost still
when the car is fast; boost opens it gently and lets it close slowly, and the
chase camera stops falling back beyond about 320 km/h. Standing water drags a
car only up to the speed where its tyres start to plane, so fast cars no longer
lurch through puddles.

Standard controllers use the left stick to steer, right trigger to accelerate,
and left trigger to brake. A starts, B is the handbrake, X toggles assistance,
Y changes camera, Start pauses, and Back resets to the road. The left bumper
cycles assistance modes; D-pad up/down adjusts cruise speed. Controls settings
include an enable switch and stick deadzone. Button labels refer to Xbox positions;
PlayStation controllers use the corresponding positions.

Mouse driving uses horizontal cursor position for steering. Hold left click to
accelerate or right click to brake and reverse. Enable it with M or in Controls
settings, where sensitivity is adjustable. Keyboard and touch remain available;
mouse driving takes priority over controller pedals and steering.

The Vehicle tab has one searchable car list, shown as a grid of car pictures in
the chosen paint. Easy picks are the seven game vehicles, each with a one-line
description; below them are the 87 real cars by maker. Picking a real car switches to the chassis that suits it, puts that car's
own body on it in a factory paint, and fits its engine. The car keeps the
chassis's handling; its wheelbase, track and wheel sizes are the real car's. A
second list optionally swaps in any of the twenty-four engines, keeping the
chosen car's body; Its own engine restores the original. The motorcycle keeps
its own engine.

Each real car reaches its own published top speed and accelerates by its own
power to weight; a swapped engine moves both from there. Boost is stronger but
shorter on light, powerful cars and gentler but longer on everyday ones. Each car
also carries its own kind of brakes: front discs with rear drums, discs,
ventilated discs, large multi-piston discs, carbon-ceramics or carbon racing
brakes. Stronger brakes bite harder and let antilock hold more of the tyre
grip, so they stop shorter even at the grip limit. Brakes heat up under repeated
hard stops and fade as they do, ceramics barely fade, and carbon racing brakes
need some heat before they bite fully. The settings show each car's top speed and brakes.

Car paint is a metallic clearcoat. On Full beauty and Ultra a reflection probe
renders the surroundings around the car into a cube map, one face a frame, and the
paint, glass, chrome and lamp lenses mirror it; Easy on the engine and software
rendering keep the painted sky reflection. Door mirror glass is slightly convex, takes
no road dirt and skips ambient occlusion, so it shows the road behind at every detail
level. Car bodies are not part of the offline
install: each is cached the first time it is driven and works offline afterwards.

Q and E move through scenery, seasonal weather, and time-of-day presets. V jumps to a
random vehicle from every car, supercar, bike and bus, skipping the last dozen
driven; Shift V steps back through the vehicles driven this session, and V then
walks forward again before picking new ones. Branding and decorative status messages disappear
once driving starts. Weather settings include clear skies, overcast, rain, and fog.
Rain becomes snow in winter. Wet road traction also informs assisted corner speeds.

## Offline behavior

The production service worker installs only the application shell: the page,
scripts, styles, fonts, and icons. Once the first frame is up, the page asks it to
keep every asset the current road already loaded, and the interface then displays
"Offline ready": reloading and driving that road work with the origin unavailable.
Assets requested later are cached the first time they are used. Twenty seconds
after that, unless the browser asks to save data, the worker fills in the scenery
of every other landscape one file at a time, light copies included, and then every
car body, motorcycle, and car picture, so traffic and the garage work offline too.
The vehicles, about 39 MB, wait while the connection is cellular, Save-Data, or 2g
or 3g, and fill once the browser reports a connection without those limits.
Development mode uses live source updates and leaves
service worker registration disabled.

A new deploy installs a new cache, named after the build's content hash. Files under `/assets/`
have content-hashed names, so the new worker moves every one it still lists over from the previous
cache instead of downloading it again, and fetches only new or changed files. The page,
manifest and icons are fetched fresh with `cache: 'reload'` so a stale HTTP copy never mixes
versions. The previous cache is kept for one more deploy, holding only files the new build
dropped, and hashed files are served from any game cache, so a tab still running the previous
build keeps loading its own scripts after the update. Pages, the manifest and icons are only ever
served from the current cache.

The browser suite uses an isolated Chrome profile and verifies renderer errors,
bonnet visibility, keyboard button activation, seasonal vehicle changes, and
reloading with its test origin shut down. Chrome is discovered automatically
through PATH lookup and installed-browser discovery. Set `BROWSER_EXECUTABLE` to an
executable command name or path to override discovery. Relative paths resolve
from the project directory, so local wrappers can move with the project.
Local environment files stay untracked; `.env.example` lists the optional settings.

Held-key flows also use Playwright with the same browser discovery and isolated
production fixture. They verify braking from powered motion, switching from
accelerating reverse into forward travel, and steering with held, released, and
opposing keys through the rendered dashboard and steering telemetry.
Captures and readout traces remain in the ignored `.review/held-driving/` folder.

The worker has its own TypeScript configuration. Local checks build the worker and test
installation, application reloads with the origin unavailable, cached scripts,
cache upgrades, and isolation from unrelated requests and storage.

## Quality gates

`bun install` installs the Lefthook pre-commit hook. Every commit runs
`bun run validate`: formatting and lint checks, strict YAML 1.2 validation, YAML
formatting, route generation, application and worker type checks, every unit test
under `src/` and `scripts/`, and a production build checked by the offline worker
tests in `tests/offline.test.ts`. YAML must contain one document with unique keys,
without anchors or aliases. The hook uses the project runner through Bun and
rejects commits when that runner is unavailable.

When a commit stages anything under `src/`, `public/`, `worker/` or
`tests/browser/`, or the build configuration (`package.json`, `bun.lock`,
`vite.config.ts`, the TypeScript configs or the build scripts), the hook then runs
`bun run test:browser`. It builds with the dev-only `window.voyage` handle and runs
`tests/browser/` in headless Chromium, two tests at a time: keyboard driving and
autodrive, every landscape, season, light and weather without page or shader
errors, a roadside garage visit, a standard controller, a reload with the origin
shut down, and the terrain image start gate and its recoverable error. Docs-only
and `.review/`-only commits skip it. The step takes the shared browser lock named
by `BROWSER_LOCK`, or `browser.lock` in the repository's common git directory,
gives up with a message after waiting 10 minutes for it, and stops the run after
270 seconds. `scripts/suites.test.ts` fails when a test file exists that the hook
never runs.

Use `bun run format` to apply formatting.

## Launch media

With the development server running on port 3002, `bun run media:video` renders
the launch video and `bun run media:frames` renders the launch frames and the
three-panel carousel. Both write to the ignored `.review/launch/` folder and run
in headless Chrome on the GPU.

Capture is deterministic: the page clock advances in fixed steps and every
animation frame hands the game exactly one sixtieth of a second, so the video
plays at real speed with no dropped or doubled frames however long a frame takes
to render. The video is 50 seconds at 60 fps in 4K, with a 1080p copy sized for
social posts and silent versions of both. Its soundtrack is assembled from the
game's own synthesized engine, road and wind sound, rendered on demand with
`scripts/sound-render.ts`. Pass `--scale 1` for a quick 1080p preview, `--url` for
another server, and `--only 01,08` to render selected frames.

## Visual review

Run `bun run review:capture pass-name` while the local server is running to save
repeatable 1280 × 720 captures of the local build.
Each clean browser session enables autodrive and captures six and twelve seconds
of driving. The generated `.review/pass-name/index.html` shows the frames;
the manifest records the revision and browser errors. Capture files remain local
and are ignored by Git. Open `http://localhost:3002/__review/pass-name/` to view
the capture. This viewer is available only in development.
Review visual findings, change one related concern, and capture again with a new
label. Verify handling changes with measured input-response and simulation checks.

Run `bun run review:play --url http://localhost:3002/ --out .review/play` to have
the game played with real key presses through four drives: a wet straight with
the steering left alone, a supercar over an alpine pass, the fastest car past
600 km/h, and a pickup across rough ground. Each drive writes a video with the
pressed keys shown, a telemetry log, a summary of speed, time in the air, hits
and drift, and contact sheets. `--only wet-straight,off-road` picks drives.

## Autodrive trials

`bun run test:autodrive` drops each vehicle into the scenes where autodrive used
to get stuck: behind a garage, on steep slopes facing up or down, below a bank,
outside a guardrail, ringed by rocks, nose into a tree, spun on the road, against
the closure wall and in shallow water. It runs headless with the real physics and
obstacles and reports how long each car took to rejoin the road. Add `--fleet`
for every vehicle, `--random=100 --seed=3` for random drops across every
landscape, `--only=garage` to pick scenes and `--trace` for a timeline. The same
scenes run in `bun test` through `src/game/autodrive.test.ts`.

`bun run review:autodrive --base http://localhost:3002/` plays the same scenes
in the browser with autodrive on and writes screenshots to `.review/autodrive`.

## Scene review

`bun scripts/scenes.ts --url http://127.0.0.1:3002/ --landscape desert --out .review/scenes/desert`
captures one landscape for judging: eight vantage points chosen from the road
for the seed, each in the chase view and in a wide view across the country, in
summer daylight, autumn sunset, winter, night and rain, with a contact sheet, a
browsable page, a manifest, and frame times, draw calls, triangles and instances
for Easy on the engine and Ultra. Captures of the same code match pixel for
pixel. `--compare first --against second --out folder` writes one page with two
capture sets side by side and the share of pixels that differ. The flags and the
landscape designer guide are in `world.md`.

## Sound

Every sound is synthesised live, with no recordings. An audio worklet models
each engine from its cylinders, firing order and exhaust, and renders tyres,
road, wind, rain and ambience off the main thread; reverberation comes from
generated impulse responses. `bun scripts/sound-render.ts --out .review/sound`
checks firing frequencies, offsets, parameter steps and render cost. Add
`--url http://localhost:3002` with the development server running to render
every vehicle through the full mix into WAV files and spectrograms there.

## Structure

- `src/game`: world generation, geometry, dynamics, cameras, and audio.
- `scripts/sound-render.ts`: offline sound renders, spectrograms, and checks.
- `src/components`: dashboard controls, settings, and accessible native dialogs.
- `src/useDrive.ts`: browser lifecycle, preferences, and interface state.
- `worker/sw.ts`: the offline worker.
- `scripts/offline.ts`: content-addressed precache generation and worker bundling.
- `src/game/scenes`: one definition per landscape, the shared roadside models and the scene type.
- `scripts/frame-times.ts`: median and 95th percentile frame times per detail level.
- `scripts/scenes.ts`: repeatable landscape captures, frame costs and side by side comparison.
- `scripts/long-drive.ts`: scene size and memory every 5 km of a 60 km autodrive.
- `scripts/barrier-drive.ts`: drives at the closure behind the car from every side.
- `tests/offline.test.ts`: production worker tests against an unavailable origin.
