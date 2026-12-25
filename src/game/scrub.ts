import { type Boulder, openStones } from './boulders'
import { garageClearing } from './garages'
import { landscapeProfiles } from './landscapes'
import { roadPoint } from './road'
import { roadsideNearest } from './road-clearance'
import { finished, type Steps } from './steps'
import {
  fenced,
  type Keepout,
  keepoutSteps,
  openBushes,
  presence,
  thicketLayout,
  type VergeShrub,
} from './thicket'
import { besideSheer } from './woodland'
import { random, shoreHeight, type World } from './world'

export const scrubLayout = {
  cell: 9,
  run: 70,
  front: 1.3,
  reach: 15,
  plants: [3, 9],
  sprawl: 3.2,
  depth: 2.6,
  outlier: 0.3,
  outlierReach: [6, 22],
  clearance: 0.5,
  steep: 0.9,
} as const

export const rubbleLayout = {
  cell: 6,
  front: 0.7,
  spread: 2.6,
  stones: [2, 5],
  size: [0.4, 0.95],
  scatter: 1.4,
  clearance: 0.4,
} as const

type Plant = Omit<VergeShrub, 'x' | 's' | 'ground'>

function blocker(keepouts: readonly Keepout[], clearance: number) {
  return (x: number, s: number, along: number, distance: number, width: number, height: number) =>
    keepouts.some(
      ({ sight, ...keepout }) =>
        Math.hypot(x - keepout.x, s - keepout.s) < width / 2 + keepout.radius + clearance ||
        (sight !== undefined &&
          height > thicketLayout.below &&
          Math.abs(along - sight.s) < thicketLayout.sightline &&
          distance - width / 2 < sight.distance),
    )
}

function plant(rng: () => number): Plant {
  const size = rng()
  const grow = rng()
  const spread = rng()
  const height =
    size < 0.45 ? 0.35 + grow * 0.35 : size < 0.85 ? 0.7 + grow * 0.6 : 1.3 + grow * 0.7
  return {
    variant: rng() < 0.5 ? 2 : 3,
    height,
    width: height * (1.3 + spread * 0.6),
    yaw: rng() * Math.PI,
    shade: 0.85 + rng() * 0.3,
    cover: false,
    dust: true,
  }
}

export function dryScrub(
  world: World,
  start: number,
  length: number,
  coverage: number,
  density = 1,
  extra: readonly Keepout[] = [],
) {
  return finished(scrubSteps(world, start, length, coverage, density, extra))
}

export function* scrubSteps(
  world: World,
  start: number,
  length: number,
  coverage: number,
  density = 1,
  extra: readonly Keepout[] = [],
): Steps<VergeShrub[]> {
  const shrubs: VergeShrub[] = []
  if (coverage <= 0) return shrubs
  const { cell, run, front, reach, plants, sprawl, depth, outlier, outlierReach, clearance } =
    scrubLayout
  const { halfWidth } = world.roadway
  const margin = sprawl + 2
  const keepouts = [
    ...(yield* keepoutSteps(world, start - margin, start + length + margin)),
    ...extra,
  ]
  const blocked = blocker(keepouts, clearance)
  const place = (s: number, side: number, distance: number, shrub: Plant) => {
    if (s < start || s >= start + length) return
    if (distance < halfWidth + front) return
    const point = roadPoint(world.road(s), s, side * distance)
    if (garageClearing(world, point.x, point.s)) return
    if (fenced(world, s, side, distance, shrub.width, shrub.height)) return
    if (blocked(point.x, point.s, s, distance, shrub.width, shrub.height)) return
    const surface = world.surface(point.x, point.s)
    if (surface.onRoad || surface.height < shoreHeight + 0.3) return
    if (Math.hypot(surface.slopeX, surface.slopeS) > scrubLayout.steep) return
    if (besideSheer(world, point.x, point.s, surface.height)) return
    shrubs.push({ ...shrub, x: point.x, s: point.s, ground: surface.height })
  }
  const first = Math.floor((start - margin) / cell)
  const last = Math.floor((start + length + margin) / cell)
  for (let index = first; index <= last; index++)
    for (const side of [-1, 1]) {
      yield
      const rng = random(
        Math.imul(index, 50021) ^
          Math.imul(side + 5, 91183) ^
          Math.imul(world.settings.seed, 27449),
      )
      const centre = (index + rng()) * cell
      const patch = presence(world, centre, side, run, 8713) <= coverage
      const middle = halfWidth + front + rng() ** 1.5 * reach
      const count = Math.round((plants[0] + rng() * (plants[1] - plants[0])) * density)
      for (let index = 0; index < count; index++) {
        const along = (rng() * 2 - 1) * sprawl
        const across = (rng() * 2 - 1) * depth
        const shrub = plant(rng)
        if (patch) place(centre + along, side, middle + across + shrub.width * 0.3, shrub)
      }
      if (rng() < outlier * density) {
        const shrub = plant(rng)
        const distance = halfWidth + outlierReach[0] + rng() * (outlierReach[1] - outlierReach[0])
        place(centre + rng() * cell, side, distance, shrub)
      }
    }
  yield
  return yield* openBushes(world, shrubs)
}

export function vergeRubble(world: World, start: number, length: number, rate: number) {
  return finished(rubbleSteps(world, start, length, rate))
}

export function* rubbleSteps(
  world: World,
  start: number,
  length: number,
  rate: number,
): Steps<Boulder[]> {
  const stones: Boulder[] = []
  if (rate <= 0 || !world.settings.rocks) return stones
  const scene = landscapeProfiles[world.settings.landscape]
  const kinds = scene.rocks.small
  const { cell, front, spread, stones: span, size, scatter, clearance } = rubbleLayout
  const { halfWidth } = world.roadway
  const keepouts = yield* keepoutSteps(world, start - cell, start + length + cell)
  const blocked = blocker(keepouts, clearance)
  const first = Math.floor(start / cell)
  const last = Math.floor((start + length) / cell)
  for (let index = first; index <= last; index++)
    for (const side of [-1, 1]) {
      const rng = random(
        Math.imul(index, 72421) ^
          Math.imul(side + 7, 33961) ^
          Math.imul(world.settings.seed, 61051),
      )
      if (rng() >= rate) continue
      yield
      const centre = (index + rng()) * cell
      const middle = halfWidth + front + rng() ** 2 * spread
      const count = Math.round(span[0] + rng() * (span[1] - span[0]))
      for (let stone = 0; stone < count; stone++) {
        const kind = kinds[Math.floor(rng() * kinds.length)] ?? kinds[0]
        const spec = scene.kinds[kind]
        const girth = size[0] + rng() ** 1.8 * (size[1] - size[0])
        const s = centre + (rng() * 2 - 1) * scatter
        const distance = Math.max(
          middle + rng() * scatter * 0.6,
          roadsideNearest(world.roadway, girth / 2),
        )
        const yaw = rng() * Math.PI * 2
        if (s < start || s >= start + length) continue
        if (fenced(world, s, side, distance, girth, girth)) continue
        const point = roadPoint(world.road(s), s, side * distance)
        if (blocked(point.x, point.s, s, distance, girth, 0)) continue
        if (garageClearing(world, point.x, point.s)) continue
        const surface = world.surface(point.x, point.s)
        if (surface.onRoad || surface.height < shoreHeight + 0.3) continue
        stones.push({
          kind,
          x: point.x,
          s: point.s,
          yaw,
          size: girth,
          radius: girth * (spec?.solid ?? 0),
          rise: girth * (spec?.rise ?? 0),
        })
      }
    }
  yield
  return yield* openStones(world, stones)
}
