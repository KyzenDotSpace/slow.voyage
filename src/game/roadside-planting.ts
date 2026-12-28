import { farmClearing } from './farmsteads'
import { keptClear } from './garages'
import { groundLayout } from './ground-grid'
import { landscapeProfiles } from './landscapes'
import { palmLayout } from './palms'
import { roadPoint } from './road'
import { clearOfRoad, crownReach, roadClearance, roadsideNearest } from './road-clearance'
import { villageClearing } from './shores'
import { finished, type Steps } from './steps'
import { fallsBarPlants, inFallWater, waterfallLayout, waterfallsNear } from './waterfalls'
import { coniferBuild, onDryLand, roadsidePlantHeight, underLayout } from './woodland'
import { clamp, random, type World } from './world'

export const palmKinds = 3
export const fernKind = palmKinds

export const plantingBatch = { palms: 6, plants: 10, under: 2 } as const

export const palmReach = { crown: 6.1, frondLow: 5.6, fern: 1.3 } as const

export interface RoadsidePalm {
  kind: number
  x: number
  s: number
  ground: number
  size: number
  yaw: number
}

export interface RoadsidePlant {
  variant: number
  x: number
  s: number
  height: number
  width: number
  yaw: number
  tone: number
}

function underShrubs(
  world: World,
  tree: RoadsidePlant,
  count: number,
  rng: () => number,
): RoadsidePlant[] {
  const { height, spread, reach } = underLayout
  const shrubs: RoadsidePlant[] = []
  for (let index = 0; index < count; index++) {
    const turn = rng() * Math.PI * 2
    const away = tree.width * (reach[0] + rng() * (reach[1] - reach[0]))
    const x = tree.x + Math.cos(turn) * away
    const s = tree.s + Math.sin(turn) * away
    const tall = height[0] + rng() * (height[1] - height[0])
    const shrub = {
      variant: rng() < 0.5 ? 2 : 3,
      x,
      s,
      height: tall,
      width: tall * (spread[0] + rng() * (spread[1] - spread[0])),
      yaw: rng() * Math.PI,
      tone: 0.8 + rng() * 0.2,
    }
    if (roadsidePlantHeight(world, x, s) === null || keptClear(world, x, s)) continue
    if (clearOfRoad(world, x, s, plantReach(shrub)) && onDryLand(world, x, s, shrub.width / 2))
      shrubs.push(shrub)
  }
  return shrubs
}

export function isShrub(variant: number) {
  return variant >= 2 && variant < 4
}

function footing(plant: RoadsidePlant) {
  return isShrub(plant.variant) ? plant.width / 2 : waterfallLayout.splash.edge
}

export function plantReach(plant: RoadsidePlant) {
  return isShrub(plant.variant) ? plant.width / 2 : crownReach(plant.width, plant.height)
}

export function palmFootprint(palm: RoadsidePalm) {
  if (palm.kind === fernKind) return palmReach.fern * palm.size
  return palm.size * palmReach.frondLow >= roadClearance.headroom
    ? palmLayout.trunk * palm.size * 1.4
    : palmReach.crown * palm.size
}

export function roadsidePlanting(world: World, id: number, rng: () => number, low: boolean) {
  return finished(plantingSteps(world, id, rng, low))
}

export function* plantingSteps(
  world: World,
  id: number,
  rng: () => number,
  low: boolean,
): Steps<{ palms: RoadsidePalm[]; plants: RoadsidePlant[] }> {
  const start = id * groundLayout.tileLength
  const length = groundLayout.tileLength
  const profile = landscapeProfiles[world.settings.landscape]
  const { widening } = world.roadway
  const treeCount =
    low && profile.roadside.trees > 8
      ? Math.round((profile.roadside.trees * 4) / 7)
      : profile.roadside.trees
  const shrubCount =
    low && profile.roadside.shrubs > 20
      ? Math.round((profile.roadside.shrubs * 7) / 18)
      : profile.roadside.shrubs
  const clusters = Array.from({ length: 6 }, () => ({
    s: start + rng() * length,
    d: (rng() > 0.5 ? 1 : -1) * (12 + rng() ** 1.5 * 250),
  }))
  const falls = waterfallsNear(world, start + length / 2)
  const palms: RoadsidePalm[] = []
  if (profile.palms) {
    const palmCount = low ? Math.round(profile.palms / 2) : profile.palms
    const counts = [
      ...Array.from(
        { length: palmKinds },
        (_, kind) => Math.ceil(palmCount / palmKinds) + (kind ? 0 : 1),
      ),
      Math.round(palmCount * palmLayout.ferns),
    ]
    for (const [kind, count] of counts.entries()) {
      const palm = kind !== fernKind
      for (let index = 0; index < count; index++) {
        if (index % plantingBatch.palms === 0) yield
        const s = start + rng() * length
        const side = rng() > 0.5 ? 1 : -1
        const reach =
          widening + palmLayout.nearest + rng() ** 1.4 * (palmLayout.farthest - palmLayout.nearest)
        const size = palm ? 0.8 + rng() * 0.5 : 0.7 + rng() * 0.7
        const yaw = rng() * Math.PI * 2
        const offset = palm
          ? reach
          : Math.max(reach * 0.6, roadsideNearest(world.roadway, palmReach.fern * size))
        const point = roadPoint(world.road(s), s, side * offset)
        const ground = roadsidePlantHeight(world, point.x, point.s)
        if (
          ground === null ||
          fallsBarPlants(falls, point.x, point.s) ||
          keptClear(world, point.x, point.s)
        )
          continue
        const placed = { kind, x: point.x, s: point.s, ground, size, yaw }
        if (clearOfRoad(world, placed.x, placed.s, palmFootprint(placed))) palms.push(placed)
      }
    }
  }
  const under = low ? Math.floor((profile.roadside.under ?? 0) / 2) : (profile.roadside.under ?? 0)
  const underRng = random(Math.imul(id, 48271) ^ (world.settings.seed + 7349))
  const crowns = profile.roadside.crowns ?? [0.9, 1.1]
  const conifers = Math.round(treeCount * profile.roadside.conifers)
  const stature = profile.roadside.stature ?? 1
  const narrow = Math.round(treeCount * profile.roadside.narrow)
  const broadleaf = treeCount - conifers - narrow
  const counts = [
    Math.ceil(broadleaf / 2),
    Math.floor(broadleaf / 2),
    Math.ceil(shrubCount / 2),
    Math.floor(shrubCount / 2),
    conifers,
    narrow,
  ]
  const plants: RoadsidePlant[] = []
  for (const [variant, count] of counts.entries()) {
    const shrub = isShrub(variant)
    for (let i = 0; i < count; i++) {
      if (i % (under && !shrub ? plantingBatch.under : plantingBatch.plants) === 0) yield
      const cluster = clusters[Math.floor(rng() * clusters.length)]
      if (!cluster) continue
      const clustered = rng() < 0.8
      const s = clustered
        ? clamp(cluster.s + (rng() - 0.5) * 38, start, start + length)
        : start + rng() * length
      const d = clustered
        ? cluster.d + (rng() - 0.5) * 35
        : (rng() > 0.5 ? 1 : -1) * (8 + rng() ** 1.6 * 350)
      if (Math.abs(d) < (shrub ? 7 : (profile.roadside.reach ?? 12)) + widening) continue
      const x = world.road(s).x + d
      if (keptClear(world, x, s) || farmClearing(world, x, s) || villageClearing(world, x, s))
        continue
      if (roadsidePlantHeight(world, x, s) === null) continue
      const height =
        (shrub ? 2 + rng() * 4 : variant >= 4 ? 6 + rng() * 6 : 5 + rng() * 4) *
        (shrub ? 1 : stature)
      const yaw = rng() * Math.PI
      const width =
        height *
        (shrub
          ? 0.85 + rng() * 0.35
          : variant === 4
            ? coniferBuild.slim + rng() * coniferBuild.spread
            : variant === 5
              ? 0.42 + rng() * 0.13
              : crowns[0] + rng() * (crowns[1] - crowns[0]))
      const tone = 0.88 + rng() * 0.24
      rng()
      rng()
      const plant = { variant, x, s, height, width, yaw, tone }
      if (!clearOfRoad(world, x, s, plantReach(plant)) || !onDryLand(world, x, s, plant.width / 2))
        continue
      const grown = [plant]
      if (!shrub && under) grown.push(...underShrubs(world, plant, under, underRng))
      for (const each of grown)
        if (!inFallWater(falls, each.x, each.s, footing(each))) plants.push(each)
    }
  }
  return { palms, plants }
}
export const treeVariants = 6
