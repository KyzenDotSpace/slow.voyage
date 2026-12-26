# Generated assets

Every bundled model and texture in `src/assets/` is original work produced by the
scripts in `tools/assets/`. Nothing is downloaded or derived from outside models,
scans, or photographs. Each group regenerates into its existing paths with one
command run from the repository root.

Requirements: Blender 4.5 on `PATH`, at `~/.local/bin/blender`, or named by
`BLENDER`; Bun for the glTF Transform weld, quantize, and meshopt steps; and, for
textures, Python with numpy and Pillow.

| Group            | Outputs                                                           | Command                                                                                               |
| ---------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Cars             | `src/assets/models/cars/*.glb`                                    | `python3 tools/assets/cars/generate.py`                                                               |
| Car bodies       | `src/assets/models/cars/bodies/*.glb`                             | `python3 tools/assets/cars/bodies/generate.py`                                                        |
| Car pictures     | `src/assets/models/cars/thumbs/*.webp`                            | `python3 tools/assets/cars/thumbs.py`                                                                 |
| People           | `src/assets/models/man.glb`, `woman.glb`                          | `python3 tools/assets/people/generate.py`                                                             |
| Animals          | `src/assets/models/{sheep,horse,deer,cattle,bull,elephant}.glb`   | `python3 tools/assets/animals/generate.py`                                                            |
| Rocks and plants | `src/assets/models/rocks/*.glb`, `src/assets/models/plants/*.glb` | `python3 tools/assets/vegetation/build.py`                                                            |
| Landscape plants | `src/assets/scenes/<landscape>/*.glb`                             | `python3 tools/assets/vegetation/build.py --scene <landscape>`                                        |
| Landscape trees  | `src/assets/scenes/<landscape>/*.avif`                            | `python3 tools/assets/trees/generate.py --scene <landscape>`                                          |
| Trees            | `src/assets/trees/*.avif`                                         | `python3 tools/assets/trees/generate.py`                                                              |
| Textures         | `src/assets/rock-*`, `asphalt-*`, `ground-detail.avif`            | `uv run --with-requirements tools/assets/textures/requirements.txt tools/assets/textures/generate.py` |
| Fonts            | `src/assets/fonts/*.woff2`                                        | `uv run --with-requirements tools/assets/fonts/requirements.txt tools/assets/fonts/generate.py`       |

Most generators accept `--previews <dir>` to render preview images.

## Pack

Run the pack step after generating trees, textures, rocks, plants, people or the
touring car:

```sh
bun tools/assets/pack.ts --surfaces=.review/surfaces
```

It turns tree pictures into AVIF, and with `--surfaces` the lossless rock, asphalt,
ground and lamp maps too. Each picture is encoded, compared with its source and encoded
again so that its average colour stays that of the picture it replaces: a quarter of a
level is enough to change the light on a whole road. In the models the first drive needs
it writes the pictures as AVIF, snaps car points to a grid no wider than 0.5 mm and
roadside points to one no wider than 1.5 mm at their largest size in the game, leaves
the outermost points of every part where they are (the size of a plant picks its tint),
levels the stored normals of plants, which the game works out again, stores the turns of
the people's clips in 16 bits, and writes the meshes with the first revision of the
meshopt codec (`KHR_meshopt_compression`). A finished rock keeps every point where it
is, because a small move can turn a sharp edge into a round one, and its normals are
stored in 8 bits. A packed model is marked and is skipped by the next run, so a model is
never packed twice.
`scripts/first-files.test.ts` holds the size of what each landscape fetches first.
After packing new tree pictures run `bun tools/assets/vegetation/outlines.ts`, which reads
the outline of every tree from its AVIF picture.

The game draws tree pictures through a canvas, which rounds the colour of almost
transparent pixels down and turns fully transparent ones black. AVIF transparency is not
exact right beside a leaf, so the pack step clears transparency below 22 and stores the
rest of the rim as the canvas would hold it. Without this, distant trees get a rim up to
18 levels too bright.

## Cars

The roadster, hatchback, pickup, and the four supercars (`supercar`,
`supercar-grand`, `supercar-longtail`, and `supercar-track`) are lofted bodies,
subdivided and shaded like the catalog bodies below, with cut
wheel arches, glass, lamps, interiors, and separate wheels named `Wheel_FL`,
`Wheel_FR`, `Wheel_RL`, and `Wheel_RR`. The paint material is `body`, and the lamp
meshes are `Headlights` and `Taillights`. The game scales each body to its
vehicle's wheelbase and drives the wheels from the simulated suspension. The
coach and motorcycle are built in code, as is every vehicle on software
rendering, in the bonnet view, or if a model fails to load.

The touring car is an original grand tourer built by `tools/assets/cars/tourer.py`.
Its skin is one continuous spline surface (`skin.py`). Seams, wheel arches, lamps and
glass are curves drawn on that surface; each region between them becomes a panel with
rolled edges and a real gap. The export then drops triangles on flat areas and keeps
the smooth normals. `Caliper_FL`, `Caliper_FR`, `Caliper_RL`, and `Caliper_RR`
steer with their wheels without spinning, and tailpipe bores use the `seam` material so
the game can find the outlets.

## Car bodies

Each of the 87 real cars in the engine catalog has its own body in
`src/assets/models/cars/bodies/`, named by the car's id (its name in lowercase words,
such as `ferrari-f8-tributo`). `src/game/car-sheets.json` is the one table of real
dimensions behind them: generation, length, width, height, wheelbase, front overhang,
front and rear track, tyre sizes, ground clearance, chassis class and factory paint,
along with its brakes, the wheels it drives (`front`, `rear` or `all`), the share of
its weight over the front wheels in percent, and `slicks` for the race cars. Each row
lists under `estimated` the figures that are estimates instead of published ones;
front overhang, ground clearance and the front weight share are estimates for most
cars.
The generator and the game both read it, so a body's wheels sit exactly where the
physics puts them.

The designs live in `tools/assets/cars/bodies/makers/`, one file per maker. Each is a
short function on the `Coach` kit in `tools/assets/cars/bodies/kit.py`: a lower body
lofted through six lines and subdivided into rounded surfaces with creased feature
lines, a glasshouse, cut wheel arches and recesses, headlamps recessed into cavities
under a clear cover, and tail lamps, grilles and trims projected onto the surface.
Each cut is checked on its own, so a recess that fails is left out and reported.
Ambient occlusion is baked into vertex colours, and number plates carry texture
coordinates so the game can print characters on them. Trim variants share one base function. The three
Formula One cars use the open-wheel builder in `formula.py`. Shapes are drawn from
the sheet's dimensions and from memory of the cars, with no reference meshes, scans or
photographs, and carry no badges or lettering.

`python3 tools/assets/cars/bodies/generate.py --only <id> --previews <dir>` rebuilds
chosen bodies and writes a six-view contact sheet for each. The build prints each
body's length, width and height beside the real figures, and
`src/game/car-bodies.test.ts` holds every model to its sheet: wheel positions and
sizes, overall length and height, the paint material, and the lamp meshes the game
lights. The generator also writes each design's factory paint back into the sheet. Pass
`--flat` to the Blender build to skip the shading bake while iterating.

`tools/assets/cars/thumbs.py` renders every class car and catalog car once as a
small studio picture with neutral paint, plus a mask of its painted panels. The
car picker tints the mask with the chosen paint, so the pictures follow the
paint without rendering anything in the game.

In the game a car's body appears when that car is chosen on its own chassis class.
Its wheelbase, track and wheel sizes replace the class's own; handling stays with the
class. As built, the bonnet view and software rendering keep the class's own body.

## People and animals

Walkers are skinned meshes on a 19-bone skeleton with `Idle`, `Walk`, `Run`, and
`Death` clips. `Shirt`, `Pants`, and `Skin` are recoloured per walker. Every animal
comes from one parametric quadruped with per-species proportions and features,
one vertex-coloured `Coat` material, and `Walk`, `Run`, `Idle`, `Eating`, and
`Death` clips. Goats and camels, and every figure on software rendering, are
built in code.

## Rocks and plants

Rocks and the stump are sculpted, decimated to about 1,500 to 2,000 triangles,
and baked to a 512 pixel albedo and normal map. Plants are grown from tubes and
leaf cards with painted 512 pixel leaf atlases. Wood and leaves use separate
materials so only leaves turn in autumn and leafy plants are left out in winter.
Software rendering leaves them out.

The last step of the build, `tools/assets/vegetation/rocks.ts`, cuts each rock by
flat planes, fills deep dents, turns folded faces back out and writes one normal
per smooth face. The game loads the finished shape and never cuts a rock itself.
The file keeps the size of the uncut rock, which sets how big it stands and its
collision circle, and the build stops if a cut falls inside that circle. A
finished rock is left alone when the step runs again, so rebuild the rock to
change its cut.

Models that belong to one landscape are kept apart from the shared ones. Their
builders are in `tools/assets/scenes/<landscape>/flora.py`, on the same kit, with
the names to build listed in `assets.json` beside it, and `--scene <landscape>`
writes them to `src/assets/scenes/<landscape>/`. The jungle's pachira and
calathea are built this way. A landscape's own tree pictures come from a
`SPECIES` table in `tools/assets/scenes/<landscape>/trees.py` in the same way.

## Trees

The woodland tree cards are orthographic renders of procedurally grown trees,
768 pixels square, with leafless variants for winter. Each tree is lit from
straight overhead by a broad zenith light under a white sky, so a picture holds
leaf colour and the shade inside the crown but no sun direction; the game adds
the sun, the shaded side, and the hue of each tree. Leaf and bark colours are
real surface colours, dark and olive rather than bright. Trunks grow straight so
the crossed cards share one stem. Edge colour is bled under the transparent
pixels, each leafed picture is levelled to a common brightness, and its bare
variant takes the same gain so bark matches between seasons. Bare winter
broadleaf trees and every tree on a failed load are painted in code.

## Textures

Rock, asphalt, and ground detail maps are built from periodic noise, Worley cells,
and Poisson-disk aggregate so they tile without seams. Normals come from height by
wrapped finite differences. The rock albedo mean matches the colour divisor in
`src/game/ground.ts`, and asphalt and ground detail keep the brightness the
shaders expect. The rock maps are 1024 pixels square, written as AVIF
(qualities in `tools/assets/pack.ts`). Over the bedding and the broad joints
they carry a finer fractured scale: Worley blocks that each sit at their own
height and bulge a little, split by ragged cracks that break off in places
instead of closing into a mesh, with a soft occlusion halo darkening the stone
around every crack so the 3.6 metre tile reads as broken rock rather than
smooth strata.

Asphalt also has a 256 pixel surface map, `asphalt-orm.webp`, at quality 70 and
tiled over the same 1.2 m as the albedo. Red holds the cavities between the
aggregate and green the exposed stone tops; blue is left empty, because a
binder film field tiled into large pale blotches under a low sun. The road
shader turns green into roughness (binder 1.0, stone tops 0.82) and darkens the
cavities by up to 12%, so the grain reads up close while the lane keeps one
even matte tone. Wear is drawn by the shader instead: two continuous wheel
path bands per lane 5% lighter and 20% smoother, a faint darker centre stripe,
thin dark crack seal lines, and rare rectangular repair patches (5% of 23 m
cells per lane on worn roads, 17% on broken ones, none on fresh roads).
