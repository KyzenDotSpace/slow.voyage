# Older attempts

Patches of work that never went live. Each one applies to the commit it names, not to today's main. Nothing here has been tested again.

Take a patch over with `git apply --exclude="*.webp" --exclude="*.glb" <patch>` on its start commit. Without the excludes env-trees, stand, tonetrees, showroom, grass-overdraw and feature-supercar-garage-exhaust stop at their pictures.

The pictures and models that no other branch holds lie in `files/`, under the path they had in the game: `files/env-trees` also serves stand and tonetrees, `files/showroom` holds two pictures of the bus. Those of grass-overdraw and the supercar garage are in the history of main.

| Patch | Start | Date | What it is |
| --- | --- | --- | --- |
| env-batchfreeze.patch | 585a52a8 | 2026-12-23 | A road section that stays put is placed only once |
| env-crowns.patch | c8ecec38 | 2026-12-22 | Tree crowns near the road keep their leaves |
| env-patches.patch | 4861428a | 2026-12-23 | Trees on patches share one pool |
| env-trees.patch | 6aefe5d3 | 2026-12-24 | Modelled forest trees, ferns and leaf litter with cards made from the same trees. Parked: today's forest is liked as it is |
| env-under.patch | 81259829 | 2026-12-22 | The underside of a crown takes light from the ground |
| grass-overdraw.patch | 80707aa5 | 2026-12-25 | Grass cards follow the outline of their blades. Dropped: gain within noise |
| ground-distant.patch | 6096f6fc | 2026-12-24 | Distant ground skips detail smaller than a pixel. Dropped: solved another way in #416 |
| road-wave.patch | 95256be4 | 2026-12-24 | Hills read the shape of the road without allocating. Dropped: covered by a later change |
| calmdials.patch | e92d017c | 2026-12-23 | The rev needle moves without a new page layout |
| carbatch.patch | 585a52a8 | 2026-12-23 | Traffic sends its colours and draw list only when they change |
| flow.patch | 1af3d53b | 2026-12-22 | Close passes, clean bends, drifts and slipstream refill the boost faster |
| fresh3.patch | 1da774b2 | 2026-12-23 | An open tab moves to a new version by itself |
| hills.patch | e92d017c | 2026-12-23 | Plants behind a hill are not drawn |
| landsky.patch | 1da774b2 | 2026-12-23 | Mountains behind the car do not stand in the sky as pale cut-outs |
| load2.patch | 585a52a8 | 2026-12-23 | The lamp pattern is painted in a worker |
| load3.patch | 920db203 | 2026-12-24 | Ground for the first tiles is built in a worker. Unfinished |
| mirror.patch | 81259829 | 2026-12-22 | The reflection leaves out small plants |
| padwords.patch | f1aba29f | 2026-12-23 | With a controller, messages name its buttons |
| parity.patch | 5ae6c553 | 2026-12-20 | Trials for calmer motorcycle steering, with switches read from the environment |
| patrol2.patch | 81259829 | 2026-12-22 | Automatic search for picture faults while driving |
| picker.patch | 44ca74d1 | 2026-12-22 | New garage picker. Not wanted: the layout stays as it is |
| pools.patch | 585a52a8 | 2026-12-23 | Roadside plants are drawn with fewer calls |
| quiet-top.patch | 64070c50 | 2026-12-22 | The tools at the top fade when idle and the place name stays |
| showroom.patch | 64070c50 | 2026-12-22 | Showroom screen for cars. Not wanted: the layout stays as it is |
| shrubs.patch | 78df1031 | 2026-12-22 | Shrubs with stems stop a car |
| stand.patch | 64070c50 | 2026-12-22 | Forest trees from modelled stands, an earlier form of env-trees |
| tonetrees.patch | 64070c50 | 2026-12-22 | Forest trees with matched colours, an earlier form of env-trees |
| touch.patch | c824521c | 2026-12-24 | Sorting the plant lists again sends only what came or went. Unfinished |
| wipers.patch | f415803f | 2026-12-23 | Wipers clear rain and dirt from the windscreen. Unfinished |
| bike-sound.patch | 9079888b | 2026-12-01 | Older engine data for motorcycles |
| feature-supercar-garage-exhaust.patch | 08795a8d | 2026-11-28 | Older plan for driving into the garage |
| paint-reflection.patch | 238f262b | 2026-12-22 | Car paint fades from one reflection picture to the next instead of jumping. Parked: it has to move onto the newer reflection and its second lookup has to be measured |
