# The endless world

This note records how the world is laid out and which features it offers.

## Shape

The world has no edges and never repeats. Positions are measured in road
coordinates: `s` runs along the road and `x` across it, and the road is a single
line `x = f(s)` that keeps going.

- Road curves, terrain, woodland, meadow grass, roadside life, landmarks and
  waterfalls are all read from lattices indexed by position. No index wraps, so
  no stretch of road or countryside comes round again, along the road or away
  from it.
- Every drive opens on a fresh random seed unless a shared link names one, and
  New journey draws another. The road line, its hills and the land beside it
  are shaped from that seed mixed with the landscape (`courseSeed` in
  `src/game/landscapes.ts`), so one seed lays a different road and different
  country in each landscape.
- Landmarks are placed one per 1.5 km of road and waterfalls per 12 km stretch,
  each generated when that part of the road is first reached.
- The patches of dry and lush ground, the gravel edge, the oil, seals and
  cracks on the asphalt and the streaks on the guardrails are read from one
  small noise picture painted from the world seed (`src/game/field-noise.ts`).
  It is laid over the country turned by the golden-ratio angle, so its rows
  never line up with the road and no patch pattern returns along the drive,
  however far it goes.

## Forward only

The drive only goes forward. The game remembers the furthest point the car has
reached along the road and keeps a closure 250 m behind it
(`src/game/frontier.ts`). On the road and its verges the closure is a row of
red and white striped barriers with amber lamps that blink at night. To both
sides a line of striped posts with reflectors, 10 m apart and joined by a
sagging red and white tape, runs on across the country for 200 m either side of
the car; each post stands on the ground it is planted in and none is set in
water. Behind the line lies a wall of mist that crosses the whole country
(`src/game/road-closure.ts`). The mist begins 45 m ahead of the closure: from
there every fogged surface, ground, grass, trees and rails alike, takes the
colour of the mist a little more with each metre until it is all mist 60 m
behind the closure. Things within a few metres of the camera stay clear, and
the barriers, posts and tape are never veiled.
Only there do the sheets of mist that hide the empty country begin, so no sheet
is ever seen against grass. Nothing passes
the closure: not in reverse, not after a U-turn at full speed, and not far off
the road. The first time the car is stopped by it, a short message says that
the road only goes forward.

- The closure moves up whenever the car sets a new furthest point and never
  moves back. Opening a shared link or changing the landscape, seed or road
  shape starts it 250 m behind the new spot. Resetting to the road leaves it
  where it is.
- The minimap draws it as a red and white line with mist behind it.
- A garage closer than 26 m to the closure stays shut, and one closer than 60 m
  always sends the car out facing forward, so the drive out never reaches the
  barriers.
- Walkers and herds stay on the near side of it.
- The landscape capture tool (`scripts/scenes.ts`) lengthens the trail without
  end before each jump, so its views show whole country in every direction and
  never the closure or its mist.
- `bun scripts/barrier-drive.ts` reverses into the closure, charges it after a
  U-turn, tries to go round it off the road and slides along it, and fails if
  the car ever gets past. Set `FRAME_URL` for another server.

## What is drawn

Three layers follow the car. Because the drive only goes forward, nothing is
kept behind the mist: every layer ends 160 m behind the closure, just past the
last sheet of mist, so the look-behind view still shows whole country up to the
barriers and fog beyond them.

- The road corridor is built in 120 m sections that reach 26 m to either side
  of the centre line: 14 ahead of the car, and behind it only as far as the end
  of the mist, which is three or four sections while the car keeps moving
  forward and fewer once it backs up toward the closure. Each holds the
  fitted ground, the asphalt, markings, rails, posts, signs, roadside trees,
  rocks, plants and grass. Sections that fall out of range are removed and
  their buffers freed.
- Open ground beyond the corridor is a quadtree of square chunks around the
  car, out to 3.2 km ahead and to both sides and back to the end of the mist
  (`src/game/open-grid.ts`, `src/game/open-ground.ts`). Ground the car has
  already passed is drawn one step coarser than ground the same distance ahead,
  and chunks ahead are built before chunks behind. Chunks are 64 m across with 2 m cells under the
  car and double in size four times with distance, up to 1 km across with 32 m
  cells. A chunk is replaced by finer or coarser ones only once those are
  built, and finer ground that is already showing stays until the coarser chunk
  replacing it is ready. Wherever nothing has been built yet, the 1 km chunk
  over that spot is built before anything else, so when the car outruns the
  builder, at 600 km/h or right after a jump down the road, the ground is
  coarser for a moment but never has a hole, and nothing stands over empty
  sky. Chunks that are no longer wanted are dropped after a moment.
  Every chunk hangs a 100 m skirt from its edges and the corridor hangs one from
  both of its outer edges, and a coarse chunk is lowered wherever it would
  otherwise rise over the corridor's banks, so a coarse chunk beside a fine one
  or beside the road never leaves a gap to see the sky through.
- Woodland uses the same scheme with 256 m chunks out to 1.5 km ahead and to
  the sides (`src/game/open-scenery.ts`), so forests cover every hillside and
  not only the roadside. Near chunks carry every tree, the next ring a third and the
  outer ring a ninth, always the same trees. Within 150 m trees are full crowns
  that cast shadows and can be hit; further out each chunk is one draw of flat
  tree cards. Between the groves the same chunks scatter lone trees and, close
  to the car, shrubs, in the proportions each landscape uses beside its road.
  Woodland is built while the ground has nothing left to build, and once it
  has waited about 45 frames for that, as it does at 600 km/h, it takes about a
  third of each frame's streaming time whenever the ground has no hole left to
  cover, so far forests keep up with a fast car.
- Roadside trees and bushes are pooled across the corridor
  (`src/game/tree-pool.ts`). From 300 m along the view, further when the lens is
  zoomed in, trees are drawn as three upright cards without their inner leaf
  clusters and bushes with five of their eight cards. Where the haze covers at
  least nine tenths of what lies far off, bushes it has swallowed are left out.

Garages behind the mist are taken down, walkers and herds are only placed ahead
of the closure, and a modelled walker or animal that nobody has needed for a
minute is released. Road sections that fall out of range are freed within a few
frames even while new ones are still being built, and the lists of landmarks,
garages and waterfalls already worked out are capped, so a drive of any length
holds a steady amount of memory. `bun scripts/long-drive.ts` proves it: it
drives 60 km on autodrive at a simulated 30 frames a second and prints the
geometries, textures, draw calls, triangles, road sections, ground and woodland
chunks, scene objects and script memory every 5 km for Easy on the engine and
Ultra. `--runs=low:60,ultra:20:unbounded` chooses the drives, and `unbounded`
switches the forward-only trimming off for comparison.

On a software renderer open ground reaches 1.7 km with less detail in the
middle distance and woodland reaches 600 m. On Easy on the engine open ground
reaches 1.3 km and woodland 900 m, and the haze never thins below 2 / 1300
per metre, so their edges fade about as much as the full world's do.

Both lighter worlds lean harder on the forward-only drive. Only the road
section under the car and the next one cast tree shadows, shade pools and
boulders are dropped as soon as their section is behind the car's, woodland the
car has passed keeps full tree crowns out to 75 m instead of 150 m, and ground
already passed is drawn coarser still. A software renderer builds 7 road
sections ahead instead of 8.

Before the first frame only the corridor from two sections behind the car to
three ahead is built, in 30 ms tasks run back to back so the page keeps
answering. The rest of the corridor, open ground and woodland stream in while
the intro shows. A software renderer still builds the whole corridor at once.

While driving, road sections are built a few milliseconds at a time in each
frame (`src/game/stream-pace.ts`). The game learns how long a section takes on
this machine and how fast the car is going, and when the sections ahead would
not be finished before the car comes within three sections of them it gives
them more of each frame, up to 26 ms, so a fast car or a slow machine costs
evenly longer frames instead of building a whole section in one. Only a section
still missing at that point is built at once. Garages and waterfalls are worked
out 6 km ahead of the car in 1.5 ms slices, so ground that is reaching a new
stretch reads them without stopping to search for them.

Before the first frame every material the road, its furniture, roadside
models, trees, grass, landmarks and garages can use is compiled, along with
its shadow pass, on a hidden specimen (`src/game/specimens.ts`), so the first
landmark, garage or shaded grove down the road does not stop the drive to
compile its shader.

The tyres read the same triangles that are drawn: the fitted grid inside the
corridor and the 2 m grid outside it.

The pavement is not flat. On straights it is crowned: each half falls 2.5
percent from a rounded centre line to its edge. In bends the outer half turns
up and the whole section banks into the curve in proportion to its curvature,
up to 6.5 percent, and the bank is eased in and out over about 30 m of road
(`roadProfile` in `src/game/road.ts`). The verge carries the cross slope on to
the terrain bank, the ground beyond eases back to its own level over 4 m, and
the rails and their collision faces stand on the verge. The
drawn pavement has a row every 1.25 m and extra columns around the centre line,
so it follows the profile the tyres feel to within a few millimetres, and the
car rolls into a banked bend and a slow car on a crowned or banked road feels
the pull toward the low side. Each tyre keeps back the grip that pull needs
before it puts down drive, so a car crawling up an icy banked climb does not
slide off.

## Far along the road

A drive of hundreds of kilometres looks and handles as it does at the start.
Graphics cards work in single precision, which 600 km out can only place a
point to about 6 cm, so the world is drawn around an origin that moves with the
car (`src/game/origin.ts`).

- The scene is shifted back by an origin that is a whole number of 1024 m steps
  along the road and moves to the nearest step once the car is more than a step
  away from it. Every matrix, shadow lookup and world position the graphics card
  sees is then a small number. Physics, the road, terrain and collisions stay in
  double precision in road coordinates and never move.
- Road sections, open ground, woodland chunks and roadside models store their
  vertices and instance matrices relative to the start of their own stretch and
  are placed by their group, so their buffers are as fine 600 km out as at the
  start. Boulder pools and the roaming meadow step their own anchor along with
  the car and shift what they hold.
- Particles, skid marks, rain and garage spray keep world positions that a
  rebase shifts in place. Walkers, the closure and the contact shadow are
  written relative to a point beside them every frame. The garage session works
  in the shifted world and converts the car, camera and ground at its edges.
- Ground, road, marking, rail, grass and water patterns read the shifted
  position and add back the exact fraction of each pattern cycle that the
  origin removed, so asphalt grain, markings, cracks, gravel and ripples neither
  move nor change when the origin steps. Grass and plant variation hash each
  instance's turn, and cell hashes wrap at 1024 cells so their inputs stay as
  small as near the start.

`bun scripts/far-drive.ts --url http://localhost:3002/` drives on autodrive at
0, 200 and 600 km (`--km 0,200,600`) and reports how far single precision moves
the vertices near the camera, in pixels, and the shadow lookups, in shadow
texels, the largest stored coordinate, how smoothly the car and camera move,
the car's line and any lost wheel contact. Captures and numbers go to
`.review/far-drive/<label>/`. `--probe` drives across a rebase and records how
much each frame changed, then forces two rebases on a frozen frame and
compares the pictures. `--pose` parks at a fixed spot 400 m past each distance
for side-by-side captures of two builds.

Before the moving origin, vertices near the camera were off by 4 px on average
at 200 km and 15 px at 600 km, shadow lookups by up to two texels, and lane
markings and fine asphalt broke into blotches by 200 km. Now all three
distances measure under a hundredth of a pixel and a thousandth of a texel,
and a forced rebase changes the average pixel of a frame by about a hundredth
of a level. Physics was never affected.

## Leaving the road

The car can be driven off the road to either side and onward for as long as the
driver likes; only the closure behind stops it. Three rules keep the country
open:

- Water is shallow everywhere. Terrain eases onto a bed 0.3 m under the surface,
  so lakes and bays can be forded slowly instead of acting as walls.
- Alpine and canyon landscapes open a gentle pass about every 6 km along the
  road, because their mountains and mesas otherwise wall the road in.
- Tests flood the height field for every landscape from the road outwards and
  plan a route that leaves an open stretch of verge, never climbs more than
  20 percent and reaches 600 m from the road. A simulated pickup then drives
  that route out and back with simple pursuit steering and must end on the
  pavement without touching a barrier.

The minimap looks 1.6 km ahead and shows the terrain, the road, landmarks, and
an arrow with the distance back to the road whenever the car has left it. Past
120 m from the road a pointer at the top of the screen turns toward the road
and counts the distance back.
Its terrain picture is redrawn a few rows a frame, centred ahead of the car by
the distance the car covers while it is drawn, and with more rows a frame the
more ground the car covers in one, so even at 600 km/h and 5 frames a second
the map ahead is never dark.

Grass and sand slow a car less than they used to until it nears the calm speed
that rough ground allows, about 70 to 95 km/h on grass depending on the
vehicle, and then resist steeply. The drag on each wheel tops out at 2 g and
fades on a wheel that only grazes the ground, so a car running onto the verge
at 600 km/h scrubs speed and shakes instead of digging in and flipping.
Climbing a slope settles the car's weight onto its rear wheels and a descent
moves it forward. Off the road at walking pace, crawl control steps in on
slopes: the driven wheels may pull up to 0.72 g between them whatever the
drivetrain, so every vehicle keeps crawling up grass, sand or dirt at about 8
to 11 km/h on slopes up to 60 percent. The help is full below 7 km/h, gone by
18 km/h, scales with the slope up to 35 percent and never acts on the road or
on flat ground. Near 70 percent a car stops climbing, and the same control holds
every wheel against rolling back, with up to 1.2 g of grip on steep loose
ground, so a stalled car stays where it is until the driver reverses or turns
away. Ground steeper than 95 percent is a rock face that pushes the car back.

## Features

- The gearbox is automatic by default. The manual setting puts the gears on E
  (up) and Q (down), or the scenery buttons on a controller. Each gear pulls
  hardest in the upper half of its revs and stops at a rev limiter, so first
  tops out near its own speed until the driver shifts. Second can pull away from
  rest, but a taller gear lugs: the revs sag below idle, the car shudders, third
  barely crawls and top gear will not move the car. Lifting off slows the car on
  the engine, more in low gears. Off the throttle every shift is accepted, even
  in quick succession; under power a downshift that would over-rev is refused.
  Reverse sits one click below first and engages while rolling below about
  25 km/h off the throttle. It is its own gear, with its own ratio: a car tops
  out between 25 and 40 km/h backwards, well below what first will do, and the
  dial and the cockpit both read R, at a standstill too. Backing at speed the
  steering keys stop at what the front tyres can hold and the wheel centres
  sooner, the engine slows the car off the pedals, and the chase camera follows
  the turn gently instead of whipping round with it. Holding the brake through a
  stop drops into reverse
  and holding the throttle at a standstill in reverse selects first, so S always
  brakes then reverses and W always brakes then drives, as in automatic. Shifts cut
  drive for a moment and make a clunk, with exhaust pops on hard upshifts and a
  stutter on the limiter. The gear readout turns amber near the redline and red
  on the limiter. Autodrive always shifts for itself. The automatic picks its
  upshift point from a throttle demand that rises at once and falls over about a
  second, so a brief lift mid-pull does not run it up through the gears only to
  kick back down when the throttle returns.
- A car that comes to a near stop with no pedal pressed is held on its brakes,
  on any grade the tyres can hold, so it never creeps downhill or rolls back
  into a reverse readout. W or S releases the hold at once, and a car that is
  still rolling coasts as before.
- Full autodrive is a driver, not a lane follower. Ten times a second it plans
  a racing line up to 700 m ahead, the curve of least bending that stays inside
  the road edges, so it turns in from the outside, clips the apex and runs out
  wide again. A speed plan along that line takes the grip of the tyres, road and
  weather, brakes earlier on downhill stretches, lifts over
  blind crests and spends spare grip on throttle and nitro on the exits and
  straights. The driver is human: each one has its own taste in lines and
  margins, reacts a little later at some braking points than others, and
  misjudges about one corner in twenty slightly too fast. Confidence wanders,
  drops after a hit or a wheel off the road and returns over the next minute. If
  the car ends up facing the wrong way or stuck, it backs up and turns around.
- The road has three shapes, chosen in the Journey settings. Winding Roads adds
  broad sweeps, medium curves and tight bends. Endless Straight removes all
  three, so the road keeps one heading while terrain, woodland, water and
  landmarks still vary along the way. Calm Drive keeps a gentler broad sweep
  with a touch of the medium curve, for bends no tighter than about 600 m, and
  halves the walkers. Rails, delineators, landmarks, waterfalls, the minimap
  and autodrive all follow whichever road is chosen, and the
  world is rebuilt when the mode changes.
- The road has three widths, also in the Journey settings: Narrow at 3 m a side,
  Normal at 4 m (the default) and Wide at 5.5 m with its edge lines set in to
  leave a paved shoulder. The pavement, markings, verge, rails and their
  collision faces, the terrain bank, marker posts, chevrons, walkers, rocks,
  plants, garages and the wear map all take their place from the chosen edge
  (`roadways` in `src/game/road.ts`). A garage is laid out against the narrow
  kerb and stands back by the extra width. Links do not carry the width.
- The road height is a slow swell plus hills (`roadHills` in
  `src/game/field.ts`). The hills are straight grades between alternating dips
  and crests about 600 m apart, joined by 200 m parabolic curves, so the grade
  is mostly 3 to 5 percent, bounded at 7 percent (8 in the Alps), and the
  vertical acceleration over a crest at 250 km/h stays near 2.5 m/s². All of
  the terrain rises and falls with the road. Garages look for the level ground
  at a crest or a dip.
- When autodrive is switched off and nobody is driving, it keeps the car in
  its lane while it coasts. Once the driver takes a pedal the wheel is held
  for half a second and eased back to centre over about a second more. Any
  steering input, a reset or coming to a stop ends the handover at once.
  Without it a car leaving autodrive on a bend was off the tarmac within two
  seconds.
- Keyboard steering is free by default. A key asks for one and a half times the
  grip angle straight away (three times on the motorcycle) and the rack moves as
  quickly at top speed as at a crawl, so cornering builds as fast on the
  motorway as it does in town while a quick tap still stays in its lane. Past
  about 160 km/h a held key winds the wheel on more slowly, up to two and a
  half times as slowly by 450 km/h, and asks for no more than the grip angle,
  so at 450 to 600 km/h a short press is a lane change and a held key a steady
  sweep that builds to about 1.3 g over a second and a half. Light
  and strong steering assists are options: above town speeds a key first asks
  for a small share of the grip angle and the share grows over about a second of
  holding, so a 0.15 s tap moves the car a quarter metre.
- Each vehicle drives the wheels its real counterpart would. Every real car
  carries its own layout, so a Ferrari F8 drives the rear, a Golf GTI the front
  and a Skyline GT-R all four. The generic grand tourer, roadster, motorcycle
  and bus drive the rear, the city hatchback the front, and the supercar and
  trail pickup all four. Power reaches only the driven wheels, and how much they
  can put down follows the real car's weight over them, its wider rear tyres
  and racing slicks, so a mid-engined car launches harder than a front-heavy
  muscle car. A two-wheel-drive car still runs out of traction sooner on a wet
  launch, in sand or on an icy climb, where it can stall on a pass a
  four-wheel-drive climbs. The soft ground's own drag stays well inside what two
  driven wheels can put down, so every car pulls away and keeps moving on flat
  sand, climbs a 10 percent dune and a 20 percent grassy bank and reverses out of
  both; only steep ground, from about 30 percent on grass, stops a two-wheel-drive
  car. At speed the driven tyres only carry the push beyond
  the air's drag, so every car still reaches its real top speed.
- Driver aids sit in the Controls settings and all start on. Antilock brakes keep
  every wheel just short of locking, so a full stop still steers. Brake force
  distribution shares the braking between the wheels by the weight each one
  carries. Traction control eases the power when a driven wheel starts to spin
  and holds it just under its grip, so the tyres keep some sideways grip and a
  launch stays straight, even through standing water.
  The service brakes are stronger than the tyres, so without antilock a firm
  stop locks the wheels: the car slides straight on, leaves black marks and
  needs about a quarter more road when dry and half as much again in the rain,
  and stability control cannot help while a wheel is locked. Without brake force
  distribution the brakes split at a fixed ratio with a valve that holds the
  rear well back, so stops take about a tenth longer and the fronts lock first.
  Without traction control the driven wheels spin up, smoke and lose their
  sideways grip: stability control then lets a rear drive car swing its tail
  about 20 to 25 degrees before catching it, and a front drive car runs wide.
  Autodrive feathers the throttle when a wheel spins. Stability control always
  stays on. Amber lamps above the speed flash ABS, TCS or ESC while an aid works
  and show OFF for an aid that is switched off.
- A tyre builds grip with slip angle, tops out and then gives some of it back as
  it slides. `tyreCurves` in `src/game/tires.ts` sets where the peak sits and how
  much is left for dry, wet and snowy road, gravel, grass and sand: loose ground
  peaks later and falls away less, so a car leans further into a slide there and
  takes longer to come back. A share of the grip is there from the first
  fraction of a degree, which keeps a straight line straight, and a crawling tyre
  holds like a parked one. A tyre carrying more than its share of the weight
  grips a little less per kilogram on tarmac.
- A handbrake tug or enough power starts a drift, and `src/game/drift.ts` holds
  it: throttle keeps the angle, steering in deepens it, counter-steer shallows it
  and lifting straightens the car in about half a second. Rear drive holds the
  widest angle, four driven wheels a smaller one, and front drive pulls the car
  straight. A long wheelbase drifts less, and loose ground adds angle.
- Stability control asks for no more sideways force than the ground can give,
  and allows more slip in the wet, on snow and off the road.
- `src/game/body-lean.ts` turns the forces on the car into extra nose dive, squat
  and roll on top of what the wheels already do. Its size and rhythm come from
  each car's own spring travel, damping, centre of mass, wheelbase and track.
- `bun scripts/autodrive-laps.ts` drives five simulated minutes of every
  landscape on autodrive without a browser and prints the average speed, hits,
  rescues and trips off the road. `--seeds=5,6`, `--only=alpine,fjord`,
  `--seconds=60` and `--set-weather=rain` narrow or change the run.
- The speed readout shows how fast the car travels over the ground, sideways
  slides included, so it holds or falls while the car spins in the air instead
  of climbing as the nose swings round.
- The distance driven adds up across visits in the browser's local storage and
  shows under the trip distance as an all-time total.
- Boost draws from a charge that burns for 7 seconds and refills in 22. While it
  fires it adds drive past the nominal top speed, widens the view, and streaks
  the edges of the frame.
- Good driving refills boost faster. A hidden flow score rises through corners
  taken near the speed the road allows and holds on the straights. Crashes, rail
  contact, wheels off the road, hard braking and crawling bring it down. The
  refill runs from its normal rate without flow to 2.5 times that at full flow.
  Automatic steering, full autodrive included, clears the score and earns none.
- Rendering on capable hardware goes through an HDR pipeline with bloom, ambient
  occlusion, distance haze, and grading. Slow frames step the resolution down
  before any effect is dropped, and a display that is steadily capped at 30 Hz is
  not treated as slow. Stalls while scenery, season, light or vehicle change are
  not counted, one long stall counts as a single short frame, and a lowered
  resolution steps back up after a long run of smooth frames.
- Detail has three levels. Ultra, the default where the hardware allows it,
  renders the same scene through `src/game/ultra.ts`: an HDR target, half
  resolution ambient occlusion, bloom from highlights brighter than the scene
  white, the film curve from `src/game/film.ts` that every quality level shares,
  a soft vignette, and morphological antialiasing on top of two samples a pixel. The
  sky is drawn in scene light and developed on the same film, so the sun rolls
  off to white and distance fog meets the horizon exactly. The speed streaks, lens drops, wet road mirror, and
  distance haze are kept. A device gets Ultra when it supports float colour
  buffers, four sample multisampling, and 8192 pixel textures, and when a few
  timed frames at load finish inside the budget.
- Ultra is held to 60 frames a second by `src/game/governor.ts`. Where the
  browser offers timer queries it reads the time the graphics card spends on
  each frame, so stalls on the processor are never blamed on the picture.
  Elsewhere it watches the rolling median and the slowest tenth of the last 30
  frame intervals. When a frame costs more than four fifths of the budget it
  lowers the 3D resolution in steps down to 0.6 of the display, then drops
  ambient occlusion, then bloom, and finally moves the preference to Full
  beauty with a short crossfade. Headroom wins everything back in the reverse
  order, and a raise that brings the strain back doubles the wait before the
  next try. Without timer queries a display capped at 30 Hz is tested once at
  the lowest cost and then left at full quality. When the graphics card has
  room but frames still stay under 24 a second, the processor is the limit,
  so the resolution is kept and the preference moves one level down for that
  visit. Only a second strained visit makes the next one start lower.
- Full beauty lowers its resolution to 0.82 and 0.68 and then drops its HDR
  pipeline. Frames under 24 a second move it straight to Easy on the engine,
  which has the shorter view and fewer grass tufts. Both Ultra and
  Full beauty are governed while the intro shows, since a slow machine sits
  there first. Easy on the engine does not redraw the paint reflection, and
  the reflection never draws grass, walkers or herds.
- `bun scripts/frame-times.ts 20 --angle=vulkan` drives on autodrive at
  1600 by 900 and prints the median and 95th percentile frame time for Full
  beauty and Ultra. Add `--uncapped` to lift the display pacing and see the
  real cost of a frame, `--quality=low` to time Easy on the engine, and
  `--software` to time the software renderer. It keeps each run on the level it asked for, so a slow
  headless browser lowers the resolution and effects but never the level. In development `voyage.frameBudget()` in the console
  returns the current level, render scale, shed effects, frame times, and
  graphics card time.
- Each landscape is one scene file in `src/game/scenes/`, collected by
  `src/game/landscapes.ts`; see Designing a landscape below. Forest, canyon, and
  northern lakes were added to highlands, alpine, and desert.
- Skies include dawn, dusk, and a live cycle through a full day every twelve
  minutes. Weather includes a storm with lightning and thunder.
- A pickup, hatchback, and supercar are built from a lofted body generator.
- A link encodes landscape, seed, and distance along the road.
  Photo mode freezes the drive and hides the interface.
- The road carries delineator posts and bend chevrons. A landmark stands
  about every 1.5 km and is counted when the car comes close.
- Everything planted or placed reaches the ground it is drawn on.
  `src/game/standing.ts` holds how far each kind of model may sit into the
  ground, and rocks and plants are lowered until their lowest corners touch it.
  Trees go deeper on steep ground (`rootLevel` in `src/game/foliage.ts`), power
  poles run 0.7 m below the surface, and a landmark is built down to the lowest
  ground under it, on a site that falls no more than 1.2 m where one can be found.
  `src/game/footing.test.ts` fails when anything stands more than 5 cm clear.
- Power lines and fence wires share one material that never draws a wire thinner
  than about a pixel. It fades the wire instead, so distant lines stay whole
  rather than breaking into dashes. Wires leave the depth of what is behind
  them, so the haze of a far mountain also covers the wire in front of it.
- Shadows fade out over the outer three fifths of the shadow map, and the soft far shadows
  take over exactly what it lets go of, on hillsides too, where the edge of the map
  meets the ground sooner.
- Squares of ground and woodland more than about 300 m away swap detail over 2.4 s, nearer ones
  over 0.4 s, so a distant cliff never changes shape at once. Ground that is built
  late and is already near swaps quickly, and no swap ever shows the sky through.
- Every camera leaves out the squares whose box lies outside its view (`src/game/square-sight.ts`),
  which saves more draw calls than the slow swap adds.
- Power poles more than about 100 m away swell to one and a half pixels, so they stay whole
  (`src/game/slender.ts`). Grass away from the road shrinks to nothing 48 m from the car,
  inside the squares it is laid in, and grass tips finer than a pixel are left out.
- Colours that a surface blends by are read inside the covered part of a pixel, and light that
  is negative, endless or not a number is written as black (`src/game/covered-colour.ts`).
- Ground near the end of the view is lowered toward eye level, with the trees on
  it, so a distant peak rises over about 600 m of driving instead of appearing
  whole. `src/game/far-ground.ts` holds the distances.
- Tyres raise dust, smoke, and spray, and leave skid marks when they slide.
  `src/game/particles.ts` is one pooled, instanced particle draw whose motion,
  drag, wind drift, gravity, and bounce run in the vertex shader, so the
  processor only writes new particles. `src/game/effects.ts` decides what each
  wheel throws: lit, billowing smoke from wheelspin, handbrake slides and
  lock-ups on dry asphalt; dust tinted by the landscape and the gravel verge,
  growing with speed, thin on grass and absent on wet ground; all of it thicker
  and thrown sideways under a wheel that is being dragged across; rain spray on
  wet roads; and spark streaks that bounce off the road when the body scrapes
  or hits a guardrail or rock face. Spray starts at the back of each contact
  patch, heavier from the rear tyres than the front, with nothing at walking
  pace and the most at highway speed. Fine mist is kicked up and back, drawn
  smeared along its own motion while young, then slows, widens, thins, drifts
  with the wind, and is gone within a second and a half. It takes the colour
  of the horizon haze, so it is pale by day and dim at night. Droplets are
  thin short streaks that fly only at speed and stay near the tyre. Standing
  water throws more of both and fans the droplets out sideways.
  Ultra keeps 4096 particles, Full beauty 1536 at a lower emission rate, and
  Easy on the engine and software rendering none.
- Headlights come on at night, at dusk, and in fog, rain, or snow.
  `src/game/lamps.ts` adds glowing head and tail lamp halos at every detail
  level, with brighter brake lights. Both higher tiers add
  the light the beams leave in the air (`beamGlow`), thickened by fog and rain.
  It is brightest at the lamp, thins with distance, keeps under the dipped
  cutoff and ends at whatever the scene depth shows, so it has no outline. Smoke,
  dust, and spray are lit by the low beams, and tinted red by the tail lamps
  only within about a metre of them.
  The dipped beam has one hot spot about 24 metres ahead, falls away beyond
  it and stops at the cutoff; main beam carries on for well over twice as far.
- After dark `nightTone` in `src/game/grade.ts` cools and calms the unlit
  world and deepens its blacks without clipping them, while lamp light keeps
  its warmth. Wet asphalt mirrors lamps more strongly at night (`nightFilm`),
  the tail lamps light the road from the bumper back, and the cockpit view
  gets a faint glow from the instruments (`cabinLight`).
- The dark patch under each vehicle is draped over the ground it stands on,
  sampled from the same surface the tyres touch, so it follows banks and bumps
  off the road instead of tilting with the body, and it fades when the car
  leaves the ground.
- The road wears. Puddle basins, dirt, pothole damage, and repair patches are
  worked out from the world seed for every 0.6 m of road and never come round
  again (`src/game/road-condition.ts`). The asphalt shader reads a 2.4 km
  window of them that slides along with the car, and the pavement height reads
  the same rows, so a pothole that shows is one the suspension drops into. The road surface setting chooses freshly laid, well
  travelled (the default), or potholed. Only the potholed road changes the
  pavement height.
- Rain falls as streaks that lean with the car's speed. On capable hardware the
  wet road mirrors the scene in screen space, puddles reflect the sky and carry
  rain rings, and drops gather on the lens.
- Walkers follow the verge by day, alone or in groups of up to seven, and step
  aside for a passing car. Herds chosen for each landscape graze in the fields:
  cows, sheep, horses, deer, goats, camels, and elephants. None are placed on the
  carriageway. People and every grazing animal except goats and camels are
  rigged models generated by `tools/assets/`, with walk, run, idle, eating, and
  falling cycles. Goats and camels are generated in code. Only the people and
  herds of the chosen landscape are loaded, and none when roadside life is
  empty.
- Anyone in the path of a moving car bolts after a short reaction time, so a slow
  car is dodged and a fast one is not. The horn sends everyone within earshot
  running with a shout. A car above walking pace knocks down whoever it reaches
  instead of bouncing off them: they are thrown ahead, stay where they land, and
  bleed, the car loses speed in proportion to their weight, and everyone nearby
  screams and flees before wandering back. Elephants, and anything met at a
  crawl, stay solid.
- Roadside marker posts fold flat and bushes are squashed when the car runs over
  them, each with a small loss of speed and its own sound. Trees, sign posts,
  rails, rock outcrops and landmarks are solid. A struck walker or animal is
  swept clear of the bodywork to the nearer side instead of passing through it.
- A car that brushes a guardrail, rock wall or deep water edge at a shallow
  angle is turned along it and slightly away, keeping most of its speed, so it
  never rides the rail. The sloping end piece of each rail run is solid as well,
  so a car sliding off the last segment is caught instead of passing through.
  Every impact takes speed in proportion to how squarely it is met: a brush
  keeps nearly all of it, a quarter radian strike loses a fifth or more.
  never rides the rail.
- Every sound is synthesised in code, with no recordings. Each engine is
  modelled from its layout: a cross-plane V8 in the tourer, a straight-six in
  the roadster, a turbocharged four in the hatchback, a V12 in the supercar, a
  pushrod V8 in the pickup, a 270 degree twin in the motorcycle and a
  turbo-diesel six in the coach. Every cylinder fires its own exhaust pulse in
  firing order, shaped by throttle and load and varying a little from cycle to
  cycle, into tuned exhaust pipes, a muffler and body resonances, so the firing
  frequency always equals the cylinder count times half the crank speed. Intake
  roar, valve gear, diesel clatter, driveline whine and turbo whistle are a
  separate engine-bay voice: the chase camera hears mostly exhaust, the bonnet
  camera mostly intake and machinery through a muffling cabin. The limiter
  cuts the engine in bursts, sporty engines crackle and pop on the overrun, and
  boosted engines vent when the driver lifts.
- Tyres roll with a spectrum set by speed and surface (dry or wet tarmac,
  gravel, grass, sand), scrub before they squeal, squeal on the side that
  slides with a pitch that wanders and roughens as the slide deepens, and skid
  lower when a wheel locks. Gravel throws grains and pinging stones, the
  suspension thumps over bumps and landings, and road joints tick at a fixed
  spacing under the front then the rear axle.
- Wind is turbulent and gusts, and stays well under the engine. Open vehicles
  hear the most of it: the motorcycle and roadster roar and buffet, the pickup
  whistles round its mirrors, and saloons, supercars and the bus only hush.
  Rain hisses outside and drums on glass and roof, and the land answers
  through three generated impulse responses, open ground, rock cutting and
  forest, mixed by what surrounds the car. Birds sing by day,
  insects chirp at dusk, cicadas buzz in hot country, water laps or breaks on
  nearby shores and waterfalls rush as they pass. Voices of walkers shift in
  pitch as the car passes them, and the horn returns as a shifted echo.
- The continuous voices run in an audio worklet off the main thread, with a
  main thread fallback where worklets are unavailable, and a compressor and
  limiter keep the mix from clipping.
- Each walker shouts and screams in their own voice: men lower, rougher and
  with darker vowels, women higher and brighter.
- Off the road, slopes steeper than about 45 degrees act as walls instead of
  ramps, and a tree or bush whose crown the camera is inside or about to enter
  is hidden whole, so the view never fills with leaves or dissolves into dots.
  The roadside life setting chooses empty, quiet, or lively (the default).
- Grass tufts growing under a tree crown are darkened with the pool of shade
  drawn on the ground there, a little more than the ground itself.
- Grass tufts take the shade they stand in: the extra glow that keeps blades
  bright in sunlight is held back under trees and in the shadow of hills.
- Hills and mountains shade the valleys, the road and everything on it in the
  alps, fjords, canyon, highlands and desert. `src/game/terrain-light.ts` bakes
  how much sky and how much sun each 16 m of ground sees, 3 km around the car,
  into one small texture that every lit material reads. Forest and jungle do not
  bake and are lit as before.
- Soft shadows follow the slope of whatever they fall on, and the offset that
  keeps a surface from shading itself grows with the size of a shadow texel, so
  bodywork, rocks and trunks stay clean instead of showing a stippled hatch.
- Grazing animals walk real curved paths between resting spots at a walking
  pace, turning as they go, and stand still in between. The legs of every
  modelled walker and animal turn over at the rate the ground actually passes,
  measured from each model's own walk and run cycles, so nobody steps on the
  spot or slides. Cattle hurry away from a horn at a fast walk instead of a
  gallop their models cannot show. Anyone running from the car is paced and
  turned by the ground they actually covered since the last frame.
- Walkers turn round at the end of their stretch on a small walked arc and come
  back a step further from the road, instead of flipping on the spot.
- Modelled walkers and animals darken with the canopy shade they stand in, by
  the same pools of shade that are drawn on the ground under each tree, so an
  elephant under the trees no longer looks lit from within.
- The pool of shade drawn on the ground under each tree fades out smoothly
  from its middle, the same way the shade on animals and grass does. It used
  to end in a hard straight edge.
- The soft shade under every walker and animal lies along the slope they stand
  on, so it no longer floats off a bank on one side and sinks into it on the
  other.
- Open ground is not one green: broad patches run from dry and warm to lush and
  cool, worn spots show bare earth on gentle slopes, and the colour is a little
  less saturated than before.
- Woodland trees wear pictures of generated firs, broadleaf trees and
  bushes on their crossed cards instead of painted shapes. Leaves turn from
  yellow to rust in autumn and conifers carry snow in winter. Bare winter
  trees and bushes are pictures of the same trees with their leaves taken
  off, so they keep the real trunk and twig structure and line up with their
  summer shape, with a light dusting of snow along the top of each branch.
  They load only when the season is winter.
- Each tree crown also holds six to ten smaller leaf clusters cut from the
  same picture, set inside the crown and facing outward all round, so a tree
  seen up close has depth and shifts as the car passes instead of reading as
  two flat sheets. A card that is seen edge on is hidden, which removes the
  thin vertical sliver that used to run through every tree. The clusters cast
  no shadow of their own and are left out on a software renderer and on bare
  winter trees.
- Low shrubs and bushes stand on six short dark stems that meet the soil and
  run up into the leaves (`src/game/shrub-stems.ts`). They are part of the
  shrub's own instanced geometry and are coloured by one uniform. Bushes follow
  the slope they grow on, and each lays a tight pool of contact shade in the
  draw that already shades the ground under trees. Far shrubs, mirrors and
  shadow passes draw the leaves only.
- Bodywork reflects a sky with drifting cloud shapes and a ragged line of
  distant hills instead of a plain gradient, so paint shows moving highlights
  as the car turns. Window glass takes the same reflection much more strongly
  and stays see-through, and lamp lenses keep a faint glow by day.
- Roadside trees, and trees, tall plants and buildings on open ground, beyond the
  sun's shadow map each lay one soft ellipse on the ground, pointing away from the sun and
  longer as the sun sinks (`src/game/far-shadows.ts`). They fade in over the
  outer three fifths of the shadow map, 30 to 74 m from its centre, and out again by
  800 m, and are one draw for the whole landscape. They share a shader program
  with the canopy shade, are laid again only when the sun has moved or the
  chunks change, and rest at night and in rain, storm and fog. A software
  renderer has none.
- On a software renderer the picture gives way before the simulation does:
  textures skip anisotropic filtering, the ground drops its bump and close
  detail lookups, and the render resolution steps down whenever frames take
  longer than a quarter of a second, the point past which the simulation would
  fall behind real time. It steps back up only when there is headroom.
- The gravel verge has a ragged, mottled edge that fades into soil, and the
  first line of grass beside the road wanders in and out instead of running
  ruler straight.
- While the settings or help panel is open and nothing in the scene is
  changing, a software renderer redraws only every 0.4 s, and at once after a
  resize or a settings change, so clicks in the panel register in a fraction
  of a second instead of about two. A vehicle arriving still draws every
  frame and its arrival runs in real time however slow the frames are, and a
  world rebuild gets a larger share of each paced frame so it finishes in a
  few seconds.
- The printed speedometer face on a software renderer is drawn from the first
  frame after a vehicle arrives instead of waiting until the camera settles
  on it, so its texture never loads late.
- Changing the journey no longer freezes a software renderer. There the tree
  atlas is a ninth of the pixels, the sky reflection map is built once and only
  scaled in brightness afterwards, rebuilt ground tiles stream in under the veil
  instead of all in one frame, and the veil starts to lift after one drawn
  frame and a short wait instead of three slow frames.
- Rock on banks and cliffs is drawn from the one facing that suits each slope
  instead of two blended together, so road cuts show strata and cracks rather
  than a smear.
- Rock layers on roadside cuttings show only on bare rock. Where moss, earth or
  grass covers the bank there are no layer lines and no colour bands.
- Sunlight that shines back from the wet rock around falling water is held to a
  soft sheen (`cragLook.glint`), so its fine relief never breaks up into white
  specks.
- Water far from the car mirrors sky from a little above the horizon and keeps
  part of its own colour, so distant lakes read as blue water instead of a
  white sheet.
- Palm trunks are round columns with ring scars and a flared foot instead of
  flat facets, and the tint that colours a landscape's leaves leaves bark its
  own brown, so jungle trunks no longer turn leaf green. In the forest and the
  jungle sky and ground light the shaded side of dark bark (`barkSwaps` in
  `dry-leaves.ts`), so trunks in the shade keep their colour and furrows. The
  other landscapes do not have this sum in their shader text.
- Firs stand at the proportions of the photographed tree instead of being
  squeezed into narrow cones, and they keep their own dark green in landscapes
  that warm the colour of their leaves.
- Generated shrubs, bushes, desert scrub and jungle plants grow beside the
  road in the landscapes they belong to, close to their real size. They can be
  driven through, leafy ones turn in autumn and are left out in winter.
- No tree, bush, palm or undergrowth stands in the pool or the stream of a
  waterfall: every kind of planting asks `inFallWater`
  (`src/game/waterfalls.ts`) before it takes a spot.
- Generated boulders are scattered beside the road in every landscape, most
  thickly in the canyon, alpine and fjord country. They are solid. The
  Roadside rocks setting, on by default, removes them all when switched off.
- Waterfalls pour over rock ledges set into steep hillsides that face the road.
  Where the hillside is already a sheer face they pour down the rock itself with
  no ledge added, over a short brink at the lip at the top of the face, into a
  frothing plunge pool that lies flat on any water below, and run off from the
  pool as a calm stream down the ground in front. The mist at the foot thins out
  towards the edges of its sheets and where they meet rock or ground, and a sheet
  seen from the side or right in front of the camera fades away, so no flat card
  shows when the car passes close by.
  Monsoon Jungle is a seventh landscape of dense broadleaf canopy, leaning palms,
  and ferns.
- Switching vehicle keeps the current one on screen until the next is loaded
  and its shaders are compiled, still in its own paint, then sets the next one
  down in its place while the camera glides to the new distance, with no
  snapshot of the old view laid over the moving scene.
- Pausing or opening the photo view freezes the camera: crash and speed shake
  stop instead of vibrating behind the menu.
- The touring car, hatchback, supercar, and pickup wear modelled bodies over the
  generated ones, with the same suspension, steering, and wheel spin driving the
  modelled wheels. See `assets.md`.
- The camera leans into bends, dips under braking, and trembles at speed. The
  camera motion setting turns that off together with speed blur and lens drops.
- On ground steeper than any road grade the chase and cinematic views lie
  along the slope, so they keep their level framing behind and above the car
  and look past it up or down the hill (`cameraSlope` in `src/game/camera.ts`).
  Up to a 10 percent grade, and so everywhere on the road, they are unchanged.

## Designing a landscape

Each landscape is one file, `src/game/scenes/<name>.ts`, that exports a `Scene`
(the type is in `src/game/scenes/scene.ts`). `src/game/landscapes.ts` is the
registry: it imports the seven scenes into `landscapeProfiles`, and their order
there seeds landmarks, herds, garages and waterfalls, so new landscapes go at
the end. Everything that makes a landscape what it is sits in its scene file:
its name, subtitle and settings swatch, the road and relief numbers, coast,
snow and tree lines, woodland, roadside tree and shrub counts, grass, ground and
field palette, minimap tones, leaf tint, reflection tone, waterfalls, palms,
roadside models, herds, landmark pool, the dirt colours (`dust` for the plume,
`grime` for the film on the body, `mud` for wet mud, and `damp`, the share of
off-road dirt that sticks as mud in dry weather) and sound character.
The lake bed colour follows from the field soil and the ground tones.

Work on one landscape should touch only three places: its scene file, its models
and pictures in `src/assets/scenes/<name>/`, and its generators in
`tools/assets/scenes/<name>/`. `src/game/scenes/stock.ts` holds the rocks,
stump, shrubs, bushes, ferns, scrub and quiver tree that several landscapes
share; import from it, and do not edit it for one landscape's sake. Monsoon
Jungle is the worked example: its pachira and calathea are defined in
`jungle.ts`, live in `src/assets/scenes/jungle/` and are generated by
`tools/assets/scenes/jungle/flora.py`.

Every extension point below is an optional field. Leaving it out keeps the
stock behaviour.

### Roadside models, by name

`kinds` names every model the landscape can place. A kind owns its file, an
optional named part inside the file, its size range in metres, and its look:

```ts
import saguaroUrl from '../../assets/scenes/desert/saguaro.glb?url'

const saguaro: RoadsideKind = { url: saguaroUrl, size: [3, 6], solid: 0.12, glow: 1.6 }

kinds: { ...stockRocks, stump, scrub, saguaro },
```

`solid` is the collision radius as a share of the size, and 0 lets the car
drive through. `rise` is how tall the solid part stands above the ground, also as
a share of the size. The physics reads it: a car in the air passes over what it
clears, and anything that stands no more than 1.6 wheel radii is driven over as a
mound instead of stopping the car, so the pickup crosses slabs that halt a low
car. Measure `rise` from the model for every rock, log, kerb or low wall (the
stock rocks are 0.53, 0.23 and 0.58, the stump 0.55), and leave it out only for
things as tall as a tree, which are then solid at any height. `rock: true` gives the shared stone look, tinted by the field
rock tone and sunk a little into the ground. `glow` scales the painted
brightness of a plant. `leafy: true` turns the leaves in autumn and leaves the
plant out in winter. A modelled bush is seated by the foot of its stems, and
`drooping: true` seats a plant whose stems are part of its leaf cards by its
own ground line instead of its lowest hanging leaf. `crown` is for a plant whose
crown is many small leaf cards that would flicker while driving: `cut` is the
share of cover from which a leaf is drawn, `heart` the height of the middle of
the crown, and `own` how much of its own direction each leaf keeps; the rest
points out from that middle, so neighbours catch the same light. The optional `stem` tone of a
landscape's foliage colours the stems of its drawn shrubs. `looks` names another kind to draw in its place for a
season, such as `{ winter: 'snowyBarn' }`: the swap keeps the spot, turn and size
and takes the solid share and `rise` of the kind it shows. Only the kinds of the
landscape being driven are loaded.

`weathering` ages the rocks and is optional. Moss and dark wet streaks follow
`damp`, while dry streaks and a cap in the `dust` colour appear only where `damp`
is under 0.1. Any of `moss`, `streaks`, `wet` and `dust` can be set from 0 to 1,
and `lichen` adds spots in two tones: `{ tones: [warm, pale], cover }`. These are
shader uniforms set when the landscape changes, so they never add a program.

`rocks` scatters boulders in clusters: `{ count, large, small: [a, b] }`, each a
kind name, `count` per 120 m of road. `flora` is a list of groups, each planted
on its own:

```ts
flora: [
  { kinds: ['scrub', 'scrub', 'stump'], count: 7 },
  {
    kinds: ['scrub'],
    count: 3,
    band: [14, 44],
    bias: 1,
    slope: 0.3,
    altitude: [5, 60],
    seasons: ['summer', 'autumn'],
  },
],
```

`kinds` is a weighted pick, so a name listed twice is twice as likely. `count`
is plants per 120 m of road. `band` is the nearest and farthest distance from
the centre line (6 to 40 m when left out) and `bias` pulls plants toward the
near edge (2.6 when left out, 1 spreads them evenly). `slope` is the steepest
ground gradient, `altitude` the lowest and highest ground height, and `seasons`
the seasons the group grows in. The first group reproduces what the landscape
planted before; add groups after it.

Every spot, turn and size is drawn the same way in every season, and only then
does the season hide a plant (a group outside its `seasons`, a leafy kind in
winter) or swap its `looks`. So nothing moves when the season changes. Only soft
kinds (`solid: 0`) may come and go: a group with `seasons` or a `leafy` kind holds
nothing solid, and anything solid that should look different in one season, such
as a snowy roof, uses `looks` instead of a second group.

### Tree pictures

Woodland, roadside trees and the far tree cards all draw six pictures: `broadleaf`,
`spreading`, `bush`, `leafyBush`, `conifer` and `slender`. A landscape can swap any
of them for its own:

```ts
import larchUrl from '../../assets/scenes/alpine/larch.avif'
import bareLarchUrl from '../../assets/scenes/alpine/larch-bare.avif'

trees: { slender: { leafed: larchUrl, bare: bareLarchUrl } },
```

Each slot keeps its crown shape, shading and share of the woodland, so a
replacement should have the same outline: a 768 pixel square, trunk centred at
the bottom. Without `bare` the tree keeps its leaves under snow in winter. The
`conifer` slot never turns in autumn.

In autumn a leafed picture turns from yellow to rust across its crown. `turn`
sets that range for one picture: 0 is yellow and 1 rust, the stock `[0, 1]`, and
values down to -1 turn it gold instead, as bigleaf maples do:

```ts
spreading: { leafed: mapleUrl, bare: bareMapleUrl, turn: [-1, -0.4] },
```

### Vegetation look

`leafage` gives a landscape its own look for tree pictures, desert scrub and
grass blades. Without it a landscape keeps the shared look, as the forest and
the jungle do. The values are uniforms and instance colours. Light from the
ground and the olive shift are in the leaf shader text only for the landscapes
that use them (`leafLooks` in `dry-leaves.ts`), so the others pay nothing and one
landscape still loads the same number of programs:

- `tone`, `keep` and `flatten` grade green leaves: `keep` is how much of the
  picture's colour stays, `tone` sets the hue it settles on, and `flatten` evens
  out dark and light pictures. `turned` replaces `tone` on dry and autumn leaves.
- `under` is the light left at the foot of a crown and `through` the light a low
  sun pushes through leaves and needles.
- `evergreen` and `shrub` multiply conifers and bushes. Conifers ease back
  toward their picture in winter so snow stays white.
- `kinds` multiplies one tree picture at a time, such as `leafyBush`. `olive`
  helps a dry landscape tell dull olive leaves from pale wood, so they are not
  darkened as bark, and lifts the wood too. `fill` is light thrown back up from
  bright ground onto the shaded side; it follows the ground colour of the sky
  light and is faded out by dusk (`Terrain.lightGround`), together with the tones
  that lift a dry landscape at noon, so pale plants do not glow beside dark sand.
  Noon and sunset are untouched. `kinds` and `olive` are off unless set. A landscape
  with its own `leafage` but no `fill` gets `openGroundLight`, so the middle of an
  open crown is not black at noon; the forest and the jungle get none.
- `calm` is the share of the hue between single plants that a tree picture keeps
  outside autumn. The leaf shader squares that hue on leaves it takes for turned
  ones, and dull olive leaves are among them, so without it one tree is yellow and
  the next one pink.
- `variety` spreads single plants from yellow olive to blue grey, with most near
  the middle. `crowded` darkens a crown by how closely its neighbours stand.
  Autumn leaves drop the blue side of the spread, so rust never turns mauve.
- `dust` tones the desert scrub, and `turf` the grass blades, with a `straw`
  colour for each season. Lying snow brings back the shared grass.

Plants in these landscapes are also up to a quarter shorter and an eighth
slimmer than planned, never larger, so clearances hold; those in a stand keep
more of their size, which makes it look denser.

A modelled plant takes a `grade: { tone, keep, cast, through, fill, dusk }` of its
own: hue, colour kept, difference between plants, backlight, light from the ground
and the share of the tone that is left at dusk. `stock.ts` has `hillBrush`,
`hillFern` and `dryPlant` ready to use.

### Ground and field palette per season

`ground` and `field` are the palette for summer and autumn; winter uses the
stock snow palette, except that a `sand` landscape keeps its ground. `seasons`
replaces either for one season, winter included:

```ts
seasons: {
  autumn: {
    ground: { base: '#9a8450', light: '#c4a968' },
    field: { ...field, dry: '#b89a55', dryness: 0.6 },
  },
},
```

`ground` colours the terrain and the grass tufts. `field` sets dry grass and how
much of it shows, the meadow shade, and the rock, soil and gravel tones, which
also tint the boulders, the road verge and the dust from the verge. The minimap
keeps the tones in `map`.

`asphalt` is the tone of the dry road under a high sun. It fades back to the
shared tone of `tarmacTone` in `src/game/road-surface.ts` as `noonWeight` falls,
so dawn, sunset and night keep their road. The alps, the fjord and the highlands
use a darker grey, about 5 percent of the light as on fresh asphalt. The canyon
and the desert use a pale grey of about 13 percent, as on old asphalt bleached by
the sun. The forest and the jungle leave it out and keep the shared tone.

`scatter` lays stones, twigs and cones of 3 to 20 cm on the ground within 24 m of
the car (`src/game/ground-scatter.ts`), or nothing when it is `null`. `near` and
`far` are the pieces in each square metre inside and beyond 10 m, at most 16 and
6. Each of up to three `pieces` has a shape, a share, a size range in metres, a
height factor and two tones, and `under` keeps it to the shade of trees. The
vertex shader places the pieces from a hash that `scatterPiece` repeats for the
tests, so change both together. Easy leaves the scatter out.

Lakes and the sea freeze over in winter. `ice: false` keeps the water open
instead, as on a salt fjord that the Gulf Stream keeps clear; the shores still
take the snow, and the open water turns a muted grey over a grey bed.

### Atmosphere

`air` is applied on top of whatever the weather and the time of day decide:

```ts
air: { fog: 1.4, haze: '#ffe2b8', sky: '#eaf0ff', sun: '#ffe9cc', sunlight: 1.05, ambient: 0.92 },
```

`fog` multiplies the haze density. `haze` is multiplied into the horizon colour,
which is also the fog colour; `sky` into the zenith; `sun` into the sunlight
colour. `sunlight` and `ambient` multiply the direct and the sky light. White
and 1 change nothing, and night, rain and fog keep their own character because
the treatment only scales them.

Clear noon is white balanced. `whitened` in `src/game/atmosphere.ts` works out
the colour of the sun from the sky light, so the two add up to neutral on level
ground at the same brightness, and `sun` has no effect on its hue there. The
warm tint of the grade is taken out of greys by the `white` uniform under that
same light. Both follow `white` on the atmosphere profile, which is 1 at clear
noon, fades through the day cycle and is 0 at every other hour and in every
other weather. `white-point.test.ts` pins the colour of a white card for each
landscape, hour and weather.

`low` replaces any of those fields while the sun is low, at dawn, sunset and
dusk, so a landscape with a cool daytime tint can keep a warm evening glow:

```ts
air: { fog: 0.36, haze: '#d3dde6', low: { fog: 0.6, haze: '#fff0e8', sun: '#fbe6d8' } },
```

### Moor

The bare highlands grow in patches of grass, heather, bracken, moss and bare
rock. `MoorField` in `src/game/moor.ts` works out the shares at each corner of
the ground and writes them into its colour attribute. `src/game/moor-surface.ts`
turns them into colour. It rewrites the ground text of the highlands only, so
no other landscape compiles any of it, and winter keeps the shared text. A
flora group with a `patch` plants only where the ground shows that patch.

### Flora beyond the road

Road sections plant their flora out to the far edge of each group's band.
Giving a group `far` continues it across open country in the woodland chunks:

```ts
{ kinds: ['saguaro'], count: 3, band: [14, 44], far: { share: 0.3, levels: 2 } },
```

`share` is the chance that a 32 m cell holds a plant. `levels` is how far out
they go: 1 keeps them in the nearest 256 m chunks, 2 adds the 512 m ring and 3
the 1 km ring out to 1.5 km. Each ring keeps a third of the plants of the one
before, always the same ones, so nothing pops when a chunk changes detail. Far
plants obey the group's slope, altitude and season rules, cast no shadows, and
are solid only in the nearest chunks. They are drawn as full models, so watch
the triangle count in the capture manifest.

### Landforms

`landform` reshapes the terrain beyond the road:

```ts
import { smoothStep, terrainField } from '../field'

const share = (value: number) => smoothStep(Math.min(1, Math.max(0, value)))

landform: (relief, x, s, distance, seed) => {
  const mesa = terrainField(x * 0.35 + 900, s * 0.35, seed + 77)
  return relief + share((Math.abs(distance) - 140) / 60) * share((mesa - 60) / 20) * 55
},
```

It receives the height of the ground above the road at that point, after
relief, terraces, passes and the coast, with the position, the signed distance
from the centre line and the seed, and returns the height to use. The road, its
verge and the blend into the bank are applied afterwards, so the pavement never
moves. It must be a pure function of its arguments: the physics, the ground
mesh, the minimap and the tests all sample it, in any order. Keep the first
100 m or so from the road gentle, and run the tests: they still require a way
off the road that never climbs more than 20 percent and a pickup that can drive
out 600 m and back.

Cliffs narrower than the distant ground mesh break into a sawtooth: beyond the
nearest 64 m squares each square of open ground has 32 cells a side, so its
cells grow from 4 m to 32 m with distance. A landscape with sheer landforms can
set `groundDetail` to multiply the cells of every square but the nearest, so
`groundDetail: 2` halves the cell size from the second level outwards and
roughly doubles the distant ground's triangles without adding draw calls. The
nearest squares keep the cells the physics samples.

`sheer` is an angle in degrees. Ground steeper than it is bare rock whatever the
grass and snow patches say, so a cliff never shows triangles of meadow or snow,
and the edge of that rock is ragged. Open ground on such a landscape reads its
slope over two and a half cells, at most 6 m, rather than half a cell, so the
rock and snow edge along the lip and foot of a cliff follows the cliff instead
of single grid cells as a row of teeth. Its waterfalls pour only over cliffs,
drop direct sunlight when the sun stands behind their cliff, and land in a
wider pool with a ragged rim and froth only where the water falls. Far away the rock
counts somewhat gentler slopes as sheer, loses its fine grain and picks up long
vertical streaks, stains and broad changes of tone instead, so a wall a
kilometre off reads as weathered granite rather than a repeating texture; in
winter its high shoulders take snow. Woodland keeps off ground within 4 m of such a face, and
the foam line along a steep shore fades with how much of a pixel it covers
instead of breaking into dashes.

In winter a far hill below the snow line keeps the same patches of snow the ground
shows up close, so no hill loses its snow as the car comes nearer. Only faces
too steep for those patches, and high ground, carry the ledges and gullies of
snow that belong to a distant mountain.

### Known issue: tall roadside shrubs

The roadside shrubs drawn from the `bush` and `leafyBush` pictures are soft: a
car that brushes one flattens it at once to a sixth of its height. They stand 2
to 6 m tall, so for the tall ones that reads as a tree vanishing. Whoever
reworks roadside vegetation should let only genuinely low bushes flatten and
make the tall ones solid or leave them standing.

### Making a model

Plants are grown in `tools/assets/scenes/<name>/flora.py`, a file of builder
functions on the shared kit in `tools/assets/vegetation/` with a `BUILDERS`
table from name to function (and a `SCULPTS` table for sculpted rocks, which take
the output stem). List each name and its preview brightness in `assets.json`
beside it, then run

```sh
python3 tools/assets/vegetation/build.py --scene <name> --previews .review/<name>-models
```

which writes `src/assets/scenes/<name>/<model>.glb`, welded, with WebP textures
and meshopt compression, and a preview picture of each. Then run
`bun tools/assets/pack.ts`. Import the file with
`?url` in the scene and add it to `kinds`. Tree pictures work the same way: put
a `SPECIES` table in `tools/assets/scenes/<name>/trees.py` and run
`python3 tools/assets/trees/generate.py --scene <name> --previews .review/<name>-trees`.
See `assets.md` for what the kits do.

### Budget

Measured with the capture tool on an Apple M4 Pro through Metal at 1600 by 900,
over twelve seconds of autodrive from 400 m with the display pacing lifted.
Triangles and draw calls are per frame across every pass (shadows, the paint
reflection and the picture), instances are the instanced copies in view at the
end of the run, and the time is the median frame.

| Landscape      | Easy triangles | draws | instances | ms  | Ultra triangles | draws | instances | ms  |
| -------------- | -------------- | ----- | --------- | --- | --------------- | ----- | --------- | --- |
| Highlands      | 0.93 M         | 356   | 19.3 k    | 2.9 | 2.09 M          | 685   | 75.1 k    | 5.8 |
| Alpine         | 0.93 M         | 366   | 17.5 k    | 4.7 | 2.09 M          | 682   | 70.5 k    | 6.8 |
| Desert         | 1.02 M         | 358   | 7.6 k     | 5.3 | 1.84 M          | 606   | 16.3 k    | 5.0 |
| Forest         | 1.00 M         | 386   | 29.3 k    | 3.5 | 2.43 M          | 718   | 120.6 k   | 6.2 |
| Canyon         | 1.07 M         | 299   | 8.8 k     | 5.1 | 1.92 M          | 542   | 18.1 k    | 4.5 |
| Northern Lakes | 0.96 M         | 338   | 13.2 k    | 3.2 | 1.88 M          | 594   | 37.4 k    | 6.8 |
| Jungle         | 1.43 M         | 451   | 32.1 k    | 3.7 | 3.93 M          | 796   | 145.1 k   | 7.2 |

The jungle is the ceiling today: about 1.4 million triangles and 32 thousand
instances on Easy on the engine, and 3.9 million and 145 thousand on Ultra. Keep
a reworked landscape at or under the jungle on both levels, and judge a change
by capturing before and after in the same session, because frame times on a busy
machine move by a millisecond or two on their own.

Per 120 m of road the jungle places 14,000 grass tufts (2,800 at most on Easy),
400 shrubs and 56 trees (seven eighteenths and four sevenths of that on Easy),
34 palms with their ferns (half on Easy), 18 model plants and 5 rock clusters.
Easy also builds 8 sections ahead instead of 14 and thins the far woodland to a
third. A generated plant is 700 to 3,000 triangles and a rock 1,500 to 2,000,
and those within one section of the car are drawn again for their shadows.

Flora beyond the road is the costly hook, since every far plant is a full
model. In a trial the desert with quiver trees at a share of 0.5 on two rings
and 0.25 on three went from 1.84 to 8.86 million triangles on Ultra (5.2 to
8.7 ms) and from 1.02 to 3.83 million on Easy. Keep far shares around 0.05 to
0.15, prefer one ring and light models, and use the tree pictures for anything
shaped like a tree: those are one draw of flat cards per chunk.

### Looking at it

With a development server running, capture a landscape before and after a change:

```sh
bun scripts/scenes.ts --url http://127.0.0.1:3002/ --landscape desert --out .review/scenes/desert-before
bun scripts/scenes.ts --url http://127.0.0.1:3002/ --landscape desert --out .review/scenes/desert-after
bun scripts/scenes.ts --compare .review/scenes/desert-before --against .review/scenes/desert-after --out .review/scenes/desert-compare
```

A capture picks eight vantage points from the road itself for the given seed: a
fixed start, the straightest stretch, the tightest bend, the most prominent
crest, the deepest dip, the nearest water (or the widest outlook where there is
none), the first waterfall and the first landmark, with a fixed distance where
a landscape has no waterfall. At each it takes the chase view and a wide view
from beside the road looking across the country, or at the water, waterfall or
landmark, in five conditions: summer day, autumn sunset, winter, night and rain.
That is 80 pictures, a `contact.png` sheet of all of them, an `index.html` to
browse them and a `manifest.json` with the vantage points, settings, revision
and browser errors. The game clock is frozen while terrain and models load and
runs a fixed number of frames before each picture, so two captures of the same
code match pixel for pixel apart from a few stray pixels. The capture then drives
on autodrive for twelve seconds at Easy on the engine and at Ultra and records
the median and 95th percentile frame time, draw calls, triangles and instances
in the manifest.

`--seed`, `--reach` (metres of road searched, 12000), `--quality`, `--width`
and `--height` change the setup; `--only summer-day,rain` and
`--vantages start,crest` narrow it; `--frame-seconds 0` skips the timing. A
narrowed capture still drives to every vantage point so that the clock, and with
it the grass, clouds and water, matches the full set picture for picture. The
compare mode takes two capture folders, or two folders of capture folders, and
writes one page with each pair side by side, a difference picture, and the share
of pixels that moved, with a `compare.json` of the numbers.
