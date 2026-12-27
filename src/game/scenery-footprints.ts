import { type Boulder, planBoulders, planFarFlora, planFlora } from './boulders'
import type { Trunk } from './collision'
import { planCuttings } from './cuttings'
import { fenceLine, signFace, signSpots } from './fences'
import { groundLayout } from './ground-grid'
import { landmarkSolids, landmarksBetween } from './landmarks'
import { landscapeProfiles } from './landscapes'
import { homesteads, parkedBody, parkedCars, parkedSolids } from './parked'
import { crownReach, roadGap } from './road-clearance'
import { roadSigns } from './road-signs'
import { chevronSpots, delineators } from './roadside'
import { palmFootprint, plantReach, roadsidePlanting } from './roadside-planting'
import type { RoadsideKind } from './scenes/scene'
import { dryScrub, vergeRubble } from './scrub'
import { screeApron } from './talus'
import { vergeThicket } from './thicket'
import { poleSolid, utilityPoles } from './utility'
import { hedgerowPlants, scatteredPlants, woodlandTrees, woodlandUnderstory } from './woodland'
import { random, type World } from './world'

export interface SceneryFootprint {
  kind: string
  x: number
  s: number
  reach: number
  rise?: number
  top?: number
}

export const footprintLayout = { corridor: 45, probe: 10, sign: 0.6, chevron: 0.3 } as const

const stone = (kind: string, boulder: Boulder): SceneryFootprint => ({
  kind,
  x: boulder.x,
  s: boulder.s,
  reach: Math.max(boulder.size / 2, boulder.radius),
  rise: boulder.rise,
})

const flora = (plant: Boulder, kinds: Record<string, RoadsideKind>): SceneryFootprint => ({
  ...stone('flora', plant),
  rise: kinds[plant.kind]?.stemmed ? 0 : plant.rise,
})

const solid = (kind: string, trunk: Trunk): SceneryFootprint => ({
  kind,
  x: trunk.x,
  s: trunk.s,
  reach: trunk.radius,
  top: trunk.top,
})

const crown = (
  kind: string,
  plant: { x: number; s: number; width: number; height: number },
): SceneryFootprint => ({
  kind,
  x: plant.x,
  s: plant.s,
  reach: crownReach(plant.width, plant.height),
  rise: plant.height,
})

const bush = (
  kind: string,
  plant: { x: number; s: number; width: number; length?: number },
): SceneryFootprint => ({
  kind,
  x: plant.x,
  s: plant.s,
  reach: Math.max(plant.width, plant.length ?? 0) / 2,
})

export function tileFootprints(world: World, id: number): SceneryFootprint[] {
  const { seed, landscape } = world.settings
  const profile = landscapeProfiles[landscape]
  const length = groundLayout.tileLength
  const start = id * length
  const out: SceneryFootprint[] = []
  const planting = roadsidePlanting(world, id, random(Math.imul(id, 967) + seed * 137), false)
  for (const palm of planting.palms)
    out.push({ kind: 'palm', x: palm.x, s: palm.s, reach: palmFootprint(palm) })
  for (const plant of planting.plants)
    out.push({ kind: 'roadside plant', x: plant.x, s: plant.s, reach: plantReach(plant) })
  for (const shrub of vergeThicket(world, start, length, profile.roadside.thicket ?? 0, 1))
    out.push(bush('verge thicket', shrub))
  for (const shrub of dryScrub(world, start, length, profile.roadside.scrub ?? 0, 1))
    out.push(bush('dry scrub', shrub))
  for (const boulder of planBoulders(
    world,
    start,
    length,
    random(Math.imul(id, 613) + seed * 211 + 5),
  ))
    out.push(stone('boulder', boulder))
  for (const boulder of vergeRubble(world, start, length, profile.roadside.rubble ?? 0))
    out.push(stone('rubble', boulder))
  for (const boulder of planCuttings(
    world,
    start,
    length,
    random(Math.imul(id, 743) + seed * 307 + 13),
  ))
    out.push(stone('cutting', boulder))
  for (const boulder of screeApron(world, start, length, profile.roadside.scree ?? 0))
    out.push(stone('scree', boulder))
  for (const plant of planFlora(world, start, length, id)) out.push(flora(plant, profile.kinds))
  let lowest = Number.POSITIVE_INFINITY
  let highest = Number.NEGATIVE_INFINITY
  for (let s = start; s <= start + length; s += footprintLayout.probe) {
    const x = world.road(s).x
    lowest = Math.min(lowest, x)
    highest = Math.max(highest, x)
  }
  const left = lowest - footprintLayout.corridor
  const width = highest - lowest + footprintLayout.corridor * 2
  for (const tree of woodlandTrees(world, left, start, width, length))
    out.push(crown('woodland tree', tree))
  const scattered = scatteredPlants(world, left, start, width, length, 1)
  for (const tree of scattered.trees) out.push(crown('scattered tree', tree))
  for (const shrub of scattered.shrubs) out.push(bush('scattered shrub', shrub))
  const hedges = hedgerowPlants(world, left, start, width, length, 1)
  for (const tree of hedges.trees) out.push(crown('hedgerow tree', tree))
  for (const shrub of hedges.shrubs) out.push(bush('hedgerow shrub', shrub))
  for (const shrub of woodlandUnderstory(world, left, start, width, length))
    out.push(bush('understory', shrub))
  for (const plant of planFarFlora(world, left, start, width, length, 0))
    out.push(stone('far flora', plant))
  for (const spot of delineators(world, start, length).spots)
    out.push({ kind: 'delineator', x: spot.x, s: spot.s, reach: 0.08 })
  for (const spot of chevronSpots(world, start, length))
    out.push({ kind: 'chevron', x: spot.x, s: spot.s, reach: footprintLayout.chevron })
  for (const sign of roadSigns(world, start, length))
    out.push({ kind: 'road sign', x: sign.x, s: sign.s, reach: footprintLayout.sign })
  for (const spot of signSpots(world, start, length))
    out.push({ kind: 'field sign', x: spot.x, s: spot.s, reach: signFace.size / 2 })
  const fences = fenceLine(null, world, start, length)
  for (const span of fences.spans) {
    out.push({ kind: 'fence', x: span.ax, s: span.as, reach: 0.1 })
    out.push({ kind: 'fence', x: span.bx, s: span.bs, reach: 0.1 })
  }
  for (const post of fences.lone) out.push(solid('fence post', post))
  for (const pole of utilityPoles(world, start, length))
    out.push(solid('utility pole', poleSolid(pole)))
  for (const landmark of landmarksBetween(world, start, start + length))
    for (const part of landmarkSolids(landmark)) out.push(solid('landmark', part))
  for (const car of parkedCars(world, start, start + length))
    for (const part of parkedSolids(car, parkedBody.halfWidth, parkedBody.halfLength))
      out.push(solid(`parked ${car.kind}`, part))
  for (const part of homesteads(world, start, length).solids) out.push(solid('homestead', part))
  return out
}

export function roadIntrusions(world: World, from: number, to: number) {
  const first = Math.floor(from / groundLayout.tileLength)
  const last = Math.floor(to / groundLayout.tileLength)
  const found: (SceneryFootprint & { gap: number })[] = []
  for (let id = first; id < last; id++)
    for (const footprint of tileFootprints(world, id)) {
      const gap = roadGap(world, footprint.x, footprint.s, footprint.reach)
      if (gap < 0) found.push({ ...footprint, gap })
    }
  return found
}
