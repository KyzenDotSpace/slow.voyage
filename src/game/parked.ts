import type { Trunk } from './collision'
import {
  farmClutter,
  farmClutterSteps,
  farmLayout,
  farmstead,
  framePoint,
  type Machine,
  machinePose,
  machineSize,
  machineTones,
  pickTone,
} from './farmsteads'
import { fenceLayout, fencePost, fenceStretch, clutterHash as hash, signLayout } from './fences'
import { keptClear } from './garages'
import type { Landscape } from './landscapes'
import { guardrailAt, roadPoint } from './road'
import { clearOfRoad, roadsideNearest } from './road-clearance'
import { roadCurvature, roadsideLayout } from './roadside'
import type { Detail } from './traffic'
import {
  type PaintFinish,
  pickModel,
  pickPaint,
  type TrafficKind,
  trafficModels,
  weightedPick,
} from './traffic-fleet'
import type { CarDress } from './traffic-look'
import { utilityLayout, utilityPole } from './utility'
import { shoreHeight, type World } from './world'

export const parkedLayout = {
  stretch: 640,
  kerbJitter: 0.3,
  flat: 0.35,
  straight: 1 / 320,
  gate: 0.22,
  gateTrailer: 0.3,
  nose: 2.75,
  wheelbase: 2.7,
  track: 1.56,
  capacity: 8,
  behind: 220,
  ahead: 950,
  refresh: 40,
  tilt: 0.12,
} as const

export const laybyShare: Record<Landscape, number> = {
  highlands: 0.35,
  alpine: 0.45,
  desert: 0.2,
  forest: 0.3,
  canyon: 0.35,
  fjord: 0.45,
  jungle: 0.2,
}

const yardKinds: Partial<Record<TrafficKind, number>> = {
  pickup: 3,
  estate: 1.6,
  suv: 1.6,
  van: 1.8,
  sport: 0,
}

export type ParkedKind = 'layby' | 'gate' | 'yard'

export interface ParkedCar {
  id: number
  kind: ParkedKind
  x: number
  y: number
  s: number
  yaw: number
  pitch: number
  roll: number
  model: number
  color: string
  finish: PaintFinish
  solids?: Trunk[]
  detail?: Detail
  dress?: CarDress
}

interface ParkedStretch {
  cars: ParkedCar[]
  trailers: Machine[]
}

export function carPose(world: World, x: number, s: number, yaw: number) {
  const { wheelbase, track } = parkedLayout
  const at = (along: number, across: number) => {
    const point = framePoint(x, s, yaw, across, -along)
    return world.surface(point.x, point.s).height
  }
  const frontLeft = at(wheelbase / 2, -track / 2)
  const frontRight = at(wheelbase / 2, track / 2)
  const backLeft = at(-wheelbase / 2, -track / 2)
  const backRight = at(-wheelbase / 2, track / 2)
  const front = (frontLeft + frontRight) / 2
  const back = (backLeft + backRight) / 2
  const left = (frontLeft + backLeft) / 2
  const right = (frontRight + backRight) / 2
  return {
    y: (front + back) / 2,
    pitch: Math.atan2(front - back, wheelbase),
    roll: Math.atan2(right - left, track),
  }
}

function yardModel(roll: number) {
  return trafficModels.indexOf(
    weightedPick(trafficModels, (item) => item.weight * (yardKinds[item.kind] ?? 0.6), roll),
  )
}

function parkCar(
  world: World,
  id: number,
  kind: ParkedKind,
  x: number,
  s: number,
  yaw: number,
  roll: (salt: number) => number,
): ParkedCar | null {
  const pose = carPose(world, x, s, yaw)
  if (Math.abs(pose.pitch) > parkedLayout.tilt || Math.abs(pose.roll) > parkedLayout.tilt)
    return null
  if (pose.y < shoreHeight + 0.2) return null
  const paint = pickPaint(roll(401), roll(403))
  return {
    id,
    kind,
    x,
    s,
    yaw,
    ...pose,
    model: kind === 'yard' ? yardModel(roll(405)) : pickModel(world.settings.landscape, roll(405)),
    color: paint.color,
    finish: paint.finish,
  }
}

export const parkedBody = { halfWidth: 1, halfLength: 2.6, yawJitter: 0.08 } as const

function bodyClear(
  world: World,
  x: number,
  s: number,
  yaw: number,
  halfWidth: number,
  halfLength: number,
) {
  const reach = Math.max(0, halfLength - halfWidth)
  return [-1, 0, 1].every((end) => {
    const point = framePoint(x, s, yaw, 0, end * reach)
    return clearOfRoad(world, point.x, point.s, halfWidth)
  })
}

function nearStation(s: number, spacing: number, room: number) {
  return Math.abs(s - Math.round(s / spacing) * spacing) < room
}

function laybyCar(world: World, index: number): ParkedCar | null {
  const { seed, landscape, rightHandDrive } = world.settings
  const roll = (salt: number) => hash(seed, index, 811, salt)
  if (roll(1) >= laybyShare[landscape]) return null
  const spacing = roadsideLayout.postSpacing
  const stations = Math.floor(parkedLayout.stretch / spacing)
  for (let attempt = 0; attempt < 4; attempt++) {
    const s =
      (Math.floor((index * parkedLayout.stretch) / spacing) +
        Math.floor(roll(10 + attempt) * stations)) *
        spacing +
      spacing / 2
    const side = roll(20 + attempt) < 0.5 ? -1 : 1
    if (Math.abs(roadCurvature(world, s)) > parkedLayout.straight) continue
    if (Math.abs(roadCurvature(world, s + 12)) > parkedLayout.straight) continue
    if (Math.abs(roadCurvature(world, s - 12)) > parkedLayout.straight) continue
    if ([-4, 0, 4].some((step) => guardrailAt(world, s + step, side))) continue
    const road = world.road(s)
    const offset =
      roadsideNearest(world.roadway, parkedBody.halfWidth) +
      roll(30 + attempt) * parkedLayout.kerbJitter
    const point = roadPoint(road, s, side * offset)
    if (keptClear(world, point.x, point.s)) continue
    let flat = true
    for (const along of [-2.6, 0, 2.6])
      for (const reach of [offset - 1, offset + 1]) {
        const spot = roadPoint(world.road(s + along), s + along, side * reach)
        if (Math.abs(world.height(spot.x, spot.s) - road.y) > parkedLayout.flat) flat = false
      }
    if (!flat) continue
    const facing = side * (rightHandDrive ? -1 : 1) > 0 ? 0 : Math.PI
    const yaw = road.yaw + facing + (roll(40 + attempt) - 0.5) * parkedBody.yawJitter
    if (!bodyClear(world, point.x, point.s, yaw, parkedBody.halfWidth, parkedBody.halfLength))
      continue
    const car = parkCar(world, index * 4, 'layby', point.x, point.s, yaw, roll)
    if (car) return car
  }
  return null
}

function gateStops(world: World, index: number, cars: ParkedCar[], trailers: Machine[]) {
  const { seed } = world.settings
  const from = index * parkedLayout.stretch
  const to = from + parkedLayout.stretch
  const { stretch } = fenceLayout
  for (let fence = Math.floor(from / stretch); fence <= Math.floor(to / stretch); fence++)
    for (const side of [-1, 1]) {
      const found = fenceStretch(world, fence * stretch + 1, side)
      if (!found || found.gate === null) continue
      const roll = (salt: number) => hash(seed, fence, side, 907, salt)
      if (roll(1) >= parkedLayout.gate) continue
      const hinge = fencePost(world, side, found.gate)
      const latch = fencePost(world, side, found.gate + 1)
      if (!hinge || !latch || !hinge.gate || !latch.gate) continue
      const middleS = (hinge.s + latch.s) / 2
      if (middleS < from || middleS >= to) continue
      const middleX = (hinge.x + latch.x) / 2
      const road = world.road(middleS)
      const out = { x: Math.cos(road.yaw), s: Math.sin(road.yaw) }
      const trailer = roll(3) < parkedLayout.gateTrailer
      const back = trailer ? 3.6 : parkedLayout.nose
      const x = middleX - side * out.x * back
      const s = middleS - side * out.s * back
      if (nearStation(s, roadsideLayout.postSpacing, 1.3)) continue
      if (nearStation(s, signLayout.station, 1.4)) continue
      const pole = utilityPole(world, Math.round(s / utilityLayout.span) * utilityLayout.span)
      if (pole && pole.side === side && Math.abs(pole.s - s) < 1.8) continue
      if (world.height(x, s) < road.y - 1) continue
      const yaw = road.yaw - (side * Math.PI) / 2 + (roll(5) - 0.5) * 0.45
      const body = trailer
        ? { halfWidth: machineSize.trailer.width / 2, halfLength: machineSize.trailer.length / 2 }
        : parkedBody
      if (!bodyClear(world, x, s, yaw, body.halfWidth, body.halfLength)) continue
      if (trailer) {
        const pose = machinePose(world, 'trailer', x, s, yaw + Math.PI)
        if (pose.spread > 0.8) continue
        trailers.push({
          kind: 'trailer',
          x,
          s,
          yaw: yaw + Math.PI,
          y: pose.y,
          pitch: pose.pitch,
          roll: pose.roll,
          tone: pickTone(machineTones.trailers, roll(7)),
          rim: pickTone(machineTones.rims, roll(9)),
          loaded: roll(11) < 0.4,
          hitched: false,
        })
        continue
      }
      const car = parkCar(world, index * 4 + 1 + (side > 0 ? 1 : 0), 'gate', x, s, yaw, roll)
      if (car) cars.push(car)
    }
}

let cached: { key: string; stretches: Map<number, ParkedStretch> } | null = null

export function parkedStretch(world: World, index: number): ParkedStretch {
  const key = `${world.course}/${world.settings.rightHandDrive ? 'left' : 'right'}`
  if (cached?.key !== key) cached = { key, stretches: new Map() }
  const known = cached.stretches.get(index)
  if (known) return known
  const cars: ParkedCar[] = []
  const trailers: Machine[] = []
  const layby = laybyCar(world, index)
  if (layby) cars.push(layby)
  gateStops(world, index, cars, trailers)
  const from = index * parkedLayout.stretch
  const to = from + parkedLayout.stretch
  for (
    let farmIndex = Math.floor(from / farmLayout.stretch);
    farmIndex <= Math.floor(to / farmLayout.stretch);
    farmIndex++
  ) {
    const farm = farmstead(world, farmIndex)
    if (!farm?.yard || farm.s < from || farm.s >= to) continue
    const yard = farm.yard
    const car = parkCar(world, index * 4 + 3, 'yard', yard.x, yard.s, yard.yaw, (salt) =>
      hash(world.settings.seed, farmIndex, 613, salt + Math.floor(yard.roll * 97)),
    )
    if (car) cars.push(car)
  }
  const found = { cars, trailers }
  if (cached.stretches.size > 256) cached.stretches.clear()
  cached.stretches.set(index, found)
  return found
}

export function parkedCars(world: World, from: number, to: number, out: ParkedCar[] = []) {
  out.length = 0
  if (world.settings.life === 'none') return out
  const { stretch } = parkedLayout
  for (let index = Math.floor(from / stretch); index <= Math.floor(to / stretch); index++) {
    if (index < 0) continue
    for (const car of parkedStretch(world, index).cars)
      if (car.s >= from && car.s < to) out.push(car)
  }
  return out
}

export function parkedTrailers(world: World, from: number, to: number) {
  const list: Machine[] = []
  const { stretch } = parkedLayout
  for (let index = Math.floor(from / stretch); index <= Math.floor(to / stretch); index++) {
    if (index < 0) continue
    for (const trailer of parkedStretch(world, index).trailers)
      if (trailer.s >= from && trailer.s < to) list.push(trailer)
  }
  return list
}

export function homesteads(world: World, start: number, length: number) {
  return farmClutter(world, start, length, parkedTrailers(world, start, start + length))
}

export function* homesteadSteps(world: World, start: number, length: number) {
  const trailers = parkedTrailers(world, start, start + length)
  yield
  return yield* farmClutterSteps(world, start, length, trailers)
}

export const parkedMass = 1300

export function parkedSolids(car: ParkedCar, halfWidth: number, halfLength: number): Trunk[] {
  const reach = Math.max(0, halfLength - halfWidth)
  return [-1, 0, 1].map((end) => {
    const point = framePoint(car.x, car.s, car.yaw, 0, end * reach)
    return {
      x: point.x,
      s: point.s,
      radius: halfWidth,
      top: car.y + 1.5,
      material: 'car' as const,
      mass: parkedMass,
    }
  })
}
