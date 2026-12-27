import type { Trunk } from './collision'
import { crossingClearing } from './crossings'
import { smoothStep } from './field'
import { landscapeIds } from './landscapes'
import { guardrailAt, roadLayout, roadPoint, roadways } from './road'
import { remember, type Steps } from './steps'
import { asWaterfallsAsked, readyWaterfalls, waterfallClearing, waterfallsNear } from './waterfalls'
import { angleDifference, clamp, random, shoreHeight, type World } from './world'

export interface Garage {
  id: number
  s: number
  side: 1 | -1
  x: number
  floor: number
  pad: number
  yaw: number
}

export const garageLayout = {
  stretch: 3000,
  from: 0.2,
  span: 0.6,
  remembered: 256,
  attempts: 160,
  roadEdge: roadways.narrow.halfWidth + roadLayout.shoulder,
  front: 11.5,
  back: 20,
  half: 9,
  bay: { u: -4.5, v: 15.8 },
  door: { from: -7.5, to: -1.5, height: 4.2 },
  wall: 5.2,
  roof: 0.28,
  apron: { u: 15, v: 3.6 },
  clearing: 24,
  approach: 34,
  pullIn: 9,
  rise: 1,
  dip: 1.8,
  grade: 0.55,
  slab: 0.06,
  sunk: 0.04,
} as const

export const padLayout = {
  edge: roadways.narrow.halfWidth + roadLayout.verge,
  ramp: 4.4,
  side: 11,
  sideFade: 8,
  back: 21.5,
  backFade: 4,
  reach: 48,
} as const

export function garageSurface(garage: Pick<Garage, 'floor'>) {
  return garage.floor + garageLayout.slab
}

export function padWeight(u: number, v: number, distance: number) {
  if (v < 1) return 0
  const front = smoothStep(clamp((distance - padLayout.edge) / padLayout.ramp, 0, 1))
  if (front <= 0) return 0
  const side = 1 - smoothStep(clamp((Math.abs(u) - padLayout.side) / padLayout.sideFade, 0, 1))
  const back = 1 - smoothStep(clamp((v - padLayout.back) / padLayout.backFade, 0, 1))
  return front * side * back
}

export function mayHoldGarage(stretch: number, s: number, reach: number) {
  const { stretch: length, from, span } = garageLayout
  const start = (stretch + from) * length
  return s >= start - reach && s <= start + span * length + reach
}

export function garageAsked(s: number) {
  const stretch = Math.floor(s / garageLayout.stretch)
  return mayHoldGarage(stretch, s, padLayout.reach) ? stretch : null
}

export function garageBeside(world: World, s: number) {
  const stretch = garageAsked(s)
  if (stretch === null) return null
  const garage = stretchGarage(world, stretch)
  return garage && Math.abs(s - garage.s) <= padLayout.reach ? garage : null
}

export function levelled(
  world: World,
  garage: Garage,
  x: number,
  s: number,
  distance: number,
  natural: number,
) {
  const ds = s - garage.s
  const dx = x - garage.x
  const cos = Math.cos(garage.yaw)
  const sin = Math.sin(garage.yaw)
  const { widening } = world.roadway
  const weight = padWeight(
    cos * ds - sin * dx,
    garage.side * (cos * dx + sin * ds) - widening,
    distance - widening,
  )
  return weight > 0 ? natural + (garage.pad - natural) * weight : natural
}

export interface GarageFrame {
  x: number
  s: number
  y: number
  yaw: number
  side: 1 | -1
}

function kerbFrame(world: World, s: number, side: 1 | -1, y: number): GarageFrame {
  const road = world.road(s)
  const kerb = roadPoint(road, s, side * world.roadway.widening)
  return { x: kerb.x, s: kerb.s, y, yaw: road.yaw, side }
}

export function garageFrame(world: World, garage: Garage): GarageFrame {
  return kerbFrame(world, garage.s, garage.side, garage.floor)
}

export function garagePoint(frame: GarageFrame, u: number, v: number) {
  const along = frame.s + u * Math.cos(frame.yaw)
  const across = frame.side * v
  return {
    x: frame.x + Math.cos(frame.yaw) * across - Math.sin(frame.yaw) * u,
    s: along + Math.sin(frame.yaw) * across,
  }
}

const garageWall = { radius: 0.35, pitch: 0.55, reach: 0.15 } as const

export function garageSolids(frame: GarageFrame): Trunk[] {
  const { front, back, half, apron } = garageLayout
  const { radius, pitch, reach } = garageWall
  const trunks: Trunk[] = []
  const top = frame.y + garageLayout.wall + garageLayout.roof
  const block = (u: number, v: number, size: number) => {
    const point = garagePoint(frame, u, v)
    trunks.push({ x: point.x, s: point.s, radius: size, top, material: 'masonry' })
  }
  const row = (fromU: number, fromV: number, toU: number, toV: number, size: number) => {
    const count = Math.max(1, Math.ceil(Math.hypot(toU - fromU, toV - fromV) / pitch))
    for (let step = 0; step <= count; step++) {
      const share = step / count
      block(fromU + (toU - fromU) * share, fromV + (toV - fromV) * share, size)
    }
  }
  const side = half + reach - radius
  const near = front - reach + radius
  const far = back - radius
  row(-side, near, side, near, radius)
  row(-side, far, side, far, radius)
  row(-side, near + pitch, -side, far - pitch, radius)
  row(side, near + pitch, side, far - pitch, radius)
  row(2.7, front - 1, 7.1, front - 1, 0.27)
  block(apron.u - 2.2, apron.v + 0.6, 0.2)
  return trunks
}

export function garageSpot(frame: GarageFrame, x: number, s: number) {
  const dx = x - frame.x
  const ds = s - frame.s
  const cos = Math.cos(frame.yaw)
  const sin = Math.sin(frame.yaw)
  return { u: cos * ds - sin * dx, v: frame.side * (cos * dx + sin * ds) }
}

const siteSpan = [-14, -9, -4.5, 0, 4.5, 9, 14] as const

function siteGrade(world: World, s: number) {
  const road = world.road(s)
  let grade = 0
  for (const u of siteSpan)
    grade = Math.max(grade, Math.abs(world.road(s + u * Math.cos(road.yaw)).y - road.y))
  return grade
}

function* siteHeightSteps(
  world: World,
  s: number,
  side: 1 | -1,
): Steps<{ pad: number; highest: number; lowest: number }> {
  const road = world.road(s)
  const frame = kerbFrame(world, s, side, road.y)
  const pad = world.road(s + garageLayout.bay.u * Math.cos(road.yaw)).y - roadLayout.surfaceRecess
  let highest = Number.NEGATIVE_INFINITY
  let lowest = Number.POSITIVE_INFINITY
  for (const u of siteSpan) {
    yield
    for (const v of [4, 7, 11, 14, 17, 20.5]) {
      const point = garagePoint(frame, u, v)
      const height = world.natural(point.x, point.s)
      highest = Math.max(highest, height)
      lowest = Math.min(lowest, height)
    }
  }
  return { pad, highest, lowest }
}

interface Remembered {
  key: string
  stretches: Map<number, Garage | null>
  searches: Map<number, Generator<undefined, Garage | null, undefined>>
  active: Set<number>
}

let cached: Remembered | null = null

function remembered(world: World) {
  const key = world.course
  if (cached?.key !== key)
    cached = { key, stretches: new Map(), searches: new Map(), active: new Set() }
  return cached
}

function advanceGarage(world: World, stretch: number, deadline: number) {
  const memory = remembered(world)
  const known = memory.stretches.get(stretch)
  if (known !== undefined) return known
  if (memory.active.has(stretch)) return null
  const search = memory.searches.get(stretch) ?? searchGarage(world, stretch)
  memory.searches.set(stretch, search)
  memory.active.add(stretch)
  const step = asWaterfallsAsked(world, stretch, () => {
    try {
      for (;;) {
        const next = search.next()
        if (next.done || performance.now() >= deadline) return next
      }
    } finally {
      memory.active.delete(stretch)
    }
  })
  if (!step.done) return undefined
  memory.searches.delete(stretch)
  return remember(memory.stretches, stretch, step.value, garageLayout.remembered)
}

export function garageResolved(world: World, stretch: number, deadline: number) {
  return advanceGarage(world, stretch, deadline) !== undefined
}

export function searchingGarage() {
  return (cached?.active.size ?? 0) > 0
}

export function stretchGarage(world: World, stretch: number): Garage | null {
  const memory = remembered(world)
  const known = memory.stretches.get(stretch)
  if (known !== undefined) return known
  return advanceGarage(world, stretch, Number.POSITIVE_INFINITY) ?? null
}

export function prepareGarages(world: World, from: number, to: number, deadline: number) {
  const first = Math.floor(from / garageLayout.stretch)
  const last = Math.floor(to / garageLayout.stretch)
  for (let stretch = first; stretch <= last; stretch++)
    if (advanceGarage(world, stretch, deadline) === undefined) return false
  return true
}

function* searchGarage(
  world: World,
  stretch: number,
): Generator<undefined, Garage | null, undefined> {
  const { landscape, seed } = world.settings
  const { stretch: length } = garageLayout
  const rng = random(
    seed * 6151 + Math.imul(stretch, 92821) + landscapeIds.indexOf(landscape) * 17 + 3,
  )
  let best: { garage: Garage; score: number } | null = null
  for (let attempt = 0; attempt < garageLayout.attempts; attempt++) {
    if (attempt) yield
    const s = (stretch + garageLayout.from + rng() * garageLayout.span) * length
    const side: 1 | -1 = rng() > 0.5 ? 1 : -1
    const turn = Math.abs(angleDifference(world.road(s + 25).yaw, world.road(s - 25).yaw))
    if (turn > 0.16) continue
    yield
    const grade = siteGrade(world, s)
    if (grade > garageLayout.grade) continue
    let railed = false
    for (let along = -30; along <= 30; along += 5) {
      yield
      if (guardrailAt(world, s + along, side)) railed = true
    }
    if (railed) continue
    const heights = yield* siteHeightSteps(world, s, side)
    if (heights.lowest < shoreHeight + 0.6 || heights.pad < shoreHeight + 0.6) continue
    const rise = heights.highest - heights.pad
    const dip = heights.pad - heights.lowest
    if (rise > garageLayout.rise || dip > garageLayout.dip) continue
    const centre = roadPoint(world.road(s), s, side * (15 + world.roadway.widening))
    yield* readyWaterfalls(world, s)
    yield
    if (waterfallClearing(waterfallsNear(world, s), centre.x, centre.s)) continue
    const score = turn * 20 + Math.max(0, rise) + Math.max(0, dip) * 0.5 + grade
    if (!best || score < best.score) {
      const road = world.road(s)
      best = {
        garage: {
          id: stretch,
          s,
          side,
          x: road.x,
          floor: heights.pad - garageLayout.sunk,
          pad: heights.pad,
          yaw: road.yaw,
        },
        score,
      }
    }
    if (score < 0.4) break
  }
  return best?.garage ?? null
}

export function garagesNear(
  world: World,
  s: number,
  reach: number = garageLayout.stretch,
): Garage[] {
  const first = Math.floor((s - reach) / garageLayout.stretch)
  const last = Math.floor((s + reach) / garageLayout.stretch)
  const list: Garage[] = []
  for (let stretch = first; stretch <= last; stretch++) {
    const garage = stretchGarage(world, stretch)
    if (garage) list.push(garage)
  }
  return list
}

export function nearestGarage(world: World, x: number, s: number) {
  let found: { garage: Garage; along: number; across: number } | null = null
  const road = world.road(s)
  for (const garage of garagesNear(world, s)) {
    const along = garage.s - s
    const across = (x - road.x) * garage.side
    if (!found || Math.abs(along) < Math.abs(found.along)) found = { garage, along, across }
  }
  return found
}

export function keptClear(world: World, x: number, s: number) {
  return garageClearing(world, x, s) || crossingClearing(world, x, s)
}

export function garageClearing(world: World, x: number, s: number) {
  const { clearing, stretch: length } = garageLayout
  const last = Math.floor((s + clearing) / length)
  for (let stretch = Math.floor((s - clearing) / length); stretch <= last; stretch++) {
    const garage = stretchGarage(world, stretch)
    if (!garage || Math.abs(garage.s - s) > clearing) continue
    const across = (x - world.lateral(s).x) * garage.side - world.roadway.widening
    if (across > garageLayout.roadEdge - 0.4 && across < garageLayout.back + 4) return true
  }
  return false
}
