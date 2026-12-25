import { fenceStretch, signSpots } from './fences'
import { latticeValue, smoothStep } from './field'
import { keptClear } from './garages'
import { parkedLayout, parkedStretch } from './parked'
import { roadCoordinates, roadPoint } from './road'
import { bushReach, clearOfRoad } from './road-clearance'
import { roadSigns } from './road-signs'
import { chevronSpots } from './roadside'
import { shrubFormAt } from './shrub-forms'
import { finished, type Steps, sift } from './steps'
import { utilityPoles } from './utility'
import { besideSheer } from './woodland'
import { random, type World } from './world'

export const thicketLayout = {
  cell: 7,
  spill: 3.5,
  front: 1.5,
  ragged: 1.2,
  cover: 1.1,
  depth: [2.5, 7.5],
  fade: 0.55,
  plants: 16,
  covers: 10,
  run: 46,
  dropout: 0.05,
  clearance: 0.5,
  post: 0.4,
  pole: 0.6,
  parked: 3.2,
  fence: 0.6,
  underFence: 0.8,
  sightline: 10,
  below: 0.8,
  steep: 1.25,
} as const

export interface VergeShrub {
  variant: 2 | 3
  x: number
  s: number
  ground: number
  height: number
  width: number
  yaw: number
  shade: number
  cover: boolean
  dust?: boolean
}

export interface Keepout {
  x: number
  s: number
  radius: number
  sight?: { s: number; distance: number }
}

type Plant = Omit<VergeShrub, 'x' | 's' | 'ground'>

export function presence(
  world: World,
  s: number,
  side: number,
  run: number = thicketLayout.run,
  salt = 6151,
) {
  const along = s / run
  const cell = Math.floor(along)
  const blend = smoothStep(along - cell)
  const seed = world.shapeSeed + salt
  const value =
    latticeValue(cell, side, seed) * (1 - blend) + latticeValue(cell + 1, side, seed) * blend
  return (value + 1) / 2
}

export function thicketKeepouts(world: World, from: number, to: number) {
  return finished(keepoutSteps(world, from, to))
}

export function* keepoutSteps(world: World, from: number, to: number): Steps<Keepout[]> {
  const length = to - from
  const keepouts: Keepout[] = []
  const sign = (x: number, s: number) => {
    const { s: along, distance } = roadCoordinates(world, x, s)
    keepouts.push({
      x,
      s,
      radius: thicketLayout.post,
      sight: { s: along, distance: Math.abs(distance) + thicketLayout.clearance },
    })
  }
  for (const spot of chevronSpots(world, from, length)) sign(spot.x, spot.s)
  yield
  for (const spot of signSpots(world, from, length)) sign(spot.x, spot.s)
  yield
  for (const board of roadSigns(world, from, length)) sign(board.x, board.s)
  yield
  for (const pole of utilityPoles(world, from, length))
    keepouts.push({ x: pole.x, s: pole.s, radius: thicketLayout.pole })
  const { stretch } = parkedLayout
  for (
    let index = Math.max(0, Math.floor(from / stretch));
    index <= Math.floor(to / stretch);
    index++
  ) {
    yield
    for (const car of parkedStretch(world, index).cars)
      if (car.s >= from - thicketLayout.parked && car.s < to + thicketLayout.parked)
        keepouts.push({ x: car.x, s: car.s, radius: thicketLayout.parked })
  }
  return keepouts
}

export function fenced(
  world: World,
  s: number,
  side: number,
  distance: number,
  width: number,
  height: number,
) {
  const stretch = fenceStretch(world, s, side)
  if (!stretch) return false
  const line = stretch.offset + world.roadway.widening + Math.sin(s * 0.013 + side) * 0.35
  if (Math.abs(distance - line) < width / 2 + thicketLayout.fence) return true
  return distance < line && height > thicketLayout.underFence
}

export function openBushes<T extends { x: number; s: number; width: number; length?: number }>(
  world: World,
  plants: readonly T[],
) {
  return sift(plants, (plant) => clearOfRoad(world, plant.x, plant.s, bushReach(plant)), 24)
}

export function vergeThicket(
  world: World,
  start: number,
  length: number,
  coverage: number,
  density = 1,
  extra: readonly Keepout[] = [],
) {
  return finished(thicketSteps(world, start, length, coverage, density, extra))
}

export function* thicketSteps(
  world: World,
  start: number,
  length: number,
  coverage: number,
  density = 1,
  extra: readonly Keepout[] = [],
): Steps<VergeShrub[]> {
  const shrubs: VergeShrub[] = []
  if (coverage <= 0) return shrubs
  const { cell, spill, front, ragged, cover, depth, fade, plants, covers, dropout, clearance } =
    thicketLayout
  const { halfWidth } = world.roadway
  const reach = spill + 2
  const keepouts = [
    ...(yield* keepoutSteps(world, start - reach, start + length + reach)),
    ...extra,
  ]
  const blocked = (x: number, s: number, along: number, distance: number, plant: Plant) =>
    keepouts.some(
      ({ sight, ...keepout }) =>
        Math.hypot(x - keepout.x, s - keepout.s) < plant.width / 2 + keepout.radius + clearance ||
        (sight !== undefined &&
          plant.height > thicketLayout.below &&
          Math.abs(along - sight.s) < thicketLayout.sightline &&
          distance - plant.width / 2 < sight.distance),
    )
  const place = (s: number, side: number, distance: number, plant: Plant) => {
    if (s < start || s >= start + length) return
    const point = roadPoint(world.road(s), s, side * distance)
    if (keptClear(world, point.x, point.s)) return
    if (fenced(world, s, side, distance, plant.width, plant.height)) return
    if (blocked(point.x, point.s, s, distance, plant)) return
    const surface = world.surface(point.x, point.s)
    if (surface.height < 0.5 || Math.hypot(surface.slopeX, surface.slopeS) > thicketLayout.steep)
      return
    const ground = surface.height
    if (besideSheer(world, point.x, point.s, ground)) return
    shrubs.push({ ...plant, x: point.x, s: point.s, ground })
  }
  const first = Math.floor((start - reach) / cell)
  const last = Math.floor((start + length + reach) / cell)
  for (let index = first; index <= last; index++)
    for (const side of [-1, 1]) {
      const rng = random(
        Math.imul(index, 92821) ^
          Math.imul(side + 3, 68917) ^
          Math.imul(world.settings.seed, 40503),
      )
      if (rng() < dropout) continue
      const centre = (index + rng()) * cell
      if (presence(world, centre, side) > coverage) continue
      const half = cell / 2 + rng() * spill
      const near = halfWidth + front + rng() * ragged
      const deep = depth[0] + rng() * (depth[1] - depth[0])
      const count = Math.round(plants * density)
      for (let plant = 0; plant < count; plant++) {
        if (plant % 6 === 0) yield
        const along = rng() * 2 - 1
        const back = rng() ** 1.6
        const thin = rng()
        const size = rng()
        const grow = rng()
        const spread = rng()
        const variant = rng() < 0.5 ? 2 : 3
        const yaw = rng() * Math.PI
        const form = shrubFormAt(along, yaw)
        const shade = (0.82 + rng() * 0.3) * form.shade
        if (thin < back * fade) continue
        const base =
          size < 0.25 ? 0.9 + grow * 0.6 : size < 0.75 ? 1.5 + grow * 1.1 : 2.6 + grow * 1.4
        const height = base * (0.7 + 0.5 * (1 - Math.abs(along))) * (1 - back * 0.3) * form.tall
        const width = height * (form.spread[0] + spread * (form.spread[1] - form.spread[0]))
        const distance = near + width * 0.45 + back * deep
        place(centre + along * half, side, distance, {
          variant,
          height,
          width,
          yaw,
          shade,
          cover: false,
        })
      }
      const mats = Math.round(covers * density)
      for (let mat = 0; mat < mats; mat++) {
        if (mat % 6 === 0) yield
        const along = rng() * 2 - 1
        const back = rng() ** 1.2
        const low = rng()
        const spread = rng()
        const variant = rng() < 0.5 ? 2 : 3
        const yaw = rng() * Math.PI
        const shade = 0.74 + rng() * 0.22
        const height = 0.5 + low * 0.25
        const width = height * (1.5 + spread * 0.5)
        const distance = halfWidth + cover + width / 2 + back * (front - cover + deep * 0.6)
        place(centre + along * (half + 1.5), side, distance, {
          variant,
          height,
          width,
          yaw,
          shade,
          cover: true,
        })
      }
    }
  yield
  return yield* openBushes(world, shrubs)
}
