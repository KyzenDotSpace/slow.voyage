import { boulderMaterial, planBoulders, planFlora, plantSolids } from './boulders'
import { bodyFootprint } from './car-bodies'
import { type FenceSpan, fenceSamples, type Trunk, terrainBounds, trunkRadius } from './collision'
import { fenceSpans } from './fences'
import { garageFrame, garageSolids, garagesNear, keptClear } from './garages'
import { surfaceGrip } from './grip'
import { groundLayout } from './ground-grid'
import { landmarkSolids, landmarksBetween } from './landmarks'
import { type Landscape, landscapeIds } from './landscapes'
import { CarPhysics } from './physics'
import { fenceSolids, Pilot, roaming } from './pilot'
import { guardrailAt, roadCoordinates, roadPoint } from './road'
import { cragFootprint, waterfallClearing, waterfallsNear } from './waterfalls'
import { Wayfinder, wayfinding } from './wayfinder'
import {
  angleDifference,
  defaults,
  random,
  type Settings,
  type Vehicle,
  vehicles,
  World,
} from './world'

const step = 1 / 120

export function obstacleField(world: World) {
  const tiles = new Map<number, Trunk[]>()
  const build = (id: number) => {
    const start = id * groundLayout.tileLength
    const end = start + groundLayout.tileLength
    const seed = world.settings.seed
    const trunks: Trunk[] = []
    const falls = waterfallsNear(world, start + groundLayout.tileLength / 2)
    for (const fall of falls)
      if (fall.s >= start && fall.s < end && !fall.cliff) trunks.push(...cragFootprint(fall, world))
    for (const landmark of landmarksBetween(world, start, end))
      trunks.push(...landmarkSolids(landmark))
    const clear = (x: number, s: number) =>
      !waterfallClearing(falls, x, s) && !keptClear(world, x, s)
    const scattered = planBoulders(
      world,
      start,
      groundLayout.tileLength,
      random(Math.imul(id, 613) + seed * 211 + 5),
    ).filter((boulder) => clear(boulder.x, boulder.s))
    const standing = (solid: { x: number; s: number; rise: number }) => ({
      rise: solid.rise,
      top: world.height(solid.x, solid.s) + solid.rise,
    })
    for (const boulder of scattered)
      for (const solid of plantSolids(world.settings.landscape, boulder))
        trunks.push({
          ...solid,
          material: boulderMaterial(world.settings.landscape, boulder.kind),
          ...standing(boulder),
        })
    for (const plant of planFlora(world, start, groundLayout.tileLength, id))
      if (plant.radius > 0 && clear(plant.x, plant.s))
        for (const solid of plantSolids(world.settings.landscape, plant))
          trunks.push({
            ...solid,
            material: boulderMaterial(world.settings.landscape, plant.kind),
            ...standing(plant),
          })
    const rng = random(Math.imul(id, 7351) + seed * 977 + 11)
    for (let cluster = 0; cluster < 6; cluster++) {
      const centreS = start + rng() * groundLayout.tileLength
      const centreD = (rng() > 0.5 ? 1 : -1) * (12 + rng() ** 1.5 * 120)
      for (let tree = 0; tree < 5; tree++) {
        const s = centreS + (rng() - 0.5) * 38
        const d = centreD + (rng() - 0.5) * 35
        if (Math.abs(d) < 12 + world.roadway.widening) continue
        const x = world.road(s).x + d
        if (!clear(x, s)) continue
        const width = 5 + rng() * 6
        trunks.push({
          x,
          s,
          radius: trunkRadius(width),
          top: world.height(x, s) + width,
          material: 'tree',
        })
      }
    }
    for (const garage of garagesNear(world, start, groundLayout.tileLength))
      if (garage.s >= start && garage.s < end)
        trunks.push(...garageSolids(garageFrame(world, garage)))
    return trunks
  }
  return function* (s: number) {
    const tile = Math.floor(s / groundLayout.tileLength)
    for (let id = tile - 1; id <= tile + 1; id++) {
      let list = tiles.get(id)
      if (!list) {
        list = build(id)
        tiles.set(id, list)
      }
      yield* list
    }
  }
}

export function fenceField(world: World) {
  const tiles = new Map<number, FenceSpan[]>()
  return (s: number, out: FenceSpan[], reach = 12) => {
    const tile = Math.floor(s / groundLayout.tileLength)
    for (let id = tile - 1; id <= tile + 1; id++) {
      let list = tiles.get(id)
      if (!list) {
        const start = id * groundLayout.tileLength
        const falls = waterfallsNear(world, start + groundLayout.tileLength / 2)
        list = fenceSpans(world, start, groundLayout.tileLength, (x, at) =>
          waterfallClearing(falls, x, at),
        ).spans
        tiles.set(id, list)
      }
      for (const span of list)
        if (Math.min(span.as, span.bs) - reach < s && Math.max(span.as, span.bs) + reach > s)
          out.push(span)
    }
  }
}

export interface Placement {
  x: number
  s: number
  yaw: number
  speed?: number
}

export interface Trial {
  name: string
  settings?: Partial<Settings>
  seconds?: number
  extra?: Trunk[]
  fences?: boolean
  wall?: number
  place(world: World): Placement
}

export interface Outcome {
  name: string
  rejoined: number
  deadline: number
  advanced: number
  longestStall: number
  hits: number
  rescues: number
  leaned: number
  finalOffset: number
  finalHeading: number
  passed: boolean
  trace: {
    t: number
    x: number
    s: number
    offset: number
    speed: number
    yaw: number
    mode: string
    grade: number
    throttle: number
    brake: number
  }[]
}

export const verdict = {
  rejoinBy: 30,
  perMetre: 0.5,
  slowVehicle: { bus: 20 } as Partial<Record<Vehicle, number>>,
  advance: 120,
  stall: 6,
  stallDistance: 2,
  joinTail: 24,
}

export function place(car: CarPhysics, spot: Placement) {
  car.reset(spot.s)
  car.x = spot.x
  car.s = spot.s
  car.yaw = spot.yaw
  car.suspension.reset(car)
  car.speed = spot.speed ?? 0
}

export function sideSpot(world: World, s: number, across: number, facing: number): Placement {
  const road = world.road(s)
  const point = roadPoint(road, s, across)
  return { x: point.x, s: point.s, yaw: road.yaw + facing }
}

function routeLength(car: CarPhysics) {
  const settings = car.world.settings
  const finder = new Wayfinder()
  const solids = [
    ...car.trunks(car.s - 200, car.x),
    ...car.trunks(car.s + 200, car.x),
    ...fenceSolids(car, car.s - 200, car.s + 200),
  ]
  for (const span of wayfinding.spans) {
    const way = finder.find({
      world: car.world,
      x: car.x,
      s: car.s,
      footprint: bodyFootprint(settings),
      wheelRadius: car.suspension.metrics.wheelRadius,
      solids,
      wall: car.wall,
      climb: surfaceGrip(settings, false) * roaming.climb,
      marks: [],
      span,
    })
    if (way) return (way.left[0] as number) - verdict.joinTail
  }
  return 0
}

export function runTrial(trial: Trial, pilot = new Pilot(5)): Outcome {
  const settings: Settings = { ...defaults, ...trial.settings }
  const world = new World(settings)
  const car = new CarPhysics(world)
  const field = obstacleField(world)
  const extra = trial.extra ?? []
  car.trunks = function* (s) {
    yield* field(s)
    yield* extra
  }
  if (trial.fences !== false) car.fences = fenceField(world)
  const spot = trial.place(world)
  place(car, spot)
  car.wall = trial.wall ?? spot.s - 250
  const seconds = trial.seconds ?? 100
  const startOffset = Math.abs(roadCoordinates(world, car.x, car.s).distance)
  const deadline =
    verdict.rejoinBy +
    verdict.perMetre * Math.max(startOffset - world.roadway.halfWidth, routeLength(car)) +
    (verdict.slowVehicle[settings.vehicle] ?? 0)
  let rejoined = Number.NaN
  let rejoinS = 0
  let longestStall = 0
  const window: { t: number; x: number; s: number }[] = []
  const trace: Outcome['trace'] = []
  const startHits = car.hits
  let leaned = 0
  for (let i = 0; i < seconds / step; i++) {
    const t = i * step
    const input = pilot.drive(car, step)
    car.update(step, input, settings)
    leaned = Math.max(leaned, Math.abs(car.roll))
    const frame = roadCoordinates(world, car.x, car.s)
    const aligned = Math.abs(angleDifference(car.yaw, frame.road.yaw)) < 0.5
    if (
      Number.isNaN(rejoined) &&
      Math.abs(frame.distance) < world.roadway.halfWidth &&
      aligned &&
      car.speed > 3
    ) {
      rejoined = t
      rejoinS = frame.s
    }
    if (!Number.isNaN(rejoined) && i % 12 === 0) {
      window.push({ t, x: car.x, s: frame.s })
      while (window.length > 1 && t - (window[0] as { t: number }).t > verdict.stall) window.shift()
      const first = window[0] as { t: number; x: number; s: number }
      if (t - first.t >= verdict.stall - 0.2 && frame.s - first.s < verdict.stallDistance)
        longestStall = Math.max(longestStall, t - first.t)
    }
    if (i % 30 === 0)
      trace.push({
        t: Math.round(t * 10) / 10,
        x: Math.round(car.x * 10) / 10,
        s: Math.round(car.s * 10) / 10,
        offset: Math.round(frame.distance * 10) / 10,
        speed: Math.round(car.speed * 10) / 10,
        yaw: Math.round(angleDifference(car.yaw, frame.road.yaw) * 100) / 100,
        mode: pilot.mode,
        grade:
          Math.round(
            (-Math.sin(car.yaw) * world.surface(car.x, car.s).slopeX +
              Math.cos(car.yaw) * world.surface(car.x, car.s).slopeS) *
              100,
          ) / 100,
        throttle: Math.round(input.throttle * 100) / 100,
        brake: Math.round(input.brake * 100) / 100,
      })
  }
  const frame = roadCoordinates(world, car.x, car.s)
  const advanced = Number.isNaN(rejoined) ? 0 : frame.s - rejoinS
  const passed =
    !Number.isNaN(rejoined) &&
    rejoined < deadline &&
    advanced > verdict.advance &&
    longestStall === 0 &&
    pilot.rescues === 0 &&
    Number.isFinite(car.x + car.s)
  return {
    name: trial.name,
    rejoined,
    deadline,
    advanced,
    longestStall,
    hits: car.hits - startHits,
    rescues: pilot.rescues,
    leaned,
    finalOffset: frame.distance,
    finalHeading: angleDifference(car.yaw, frame.road.yaw),
    passed,
    trace,
  }
}

function grade(world: World, x: number, s: number) {
  const ground = world.surface(x, s)
  return { ...ground, steepness: Math.hypot(ground.slopeX, ground.slopeS) }
}

export function findGarage(world: World, from: number) {
  const garage = garagesNear(world, from, 6000)
    .filter((candidate) => candidate.s > from)
    .sort((a, b) => a.s - b.s)[0]
  if (!garage) throw new Error('no garage')
  return garage
}

export function findRail(world: World, from: number, length = 60) {
  for (let s = from; s < from + 20000; s += 10)
    for (const side of [-1, 1]) {
      let run = 0
      while (run < length && guardrailAt(world, s + run, side)) run += 5
      if (run >= length) return { s, side, end: s + length }
    }
  throw new Error('no rail')
}

export function findSlope(world: World, from: number, steepness: number, across = 25) {
  for (let s = from; s < from + 20000; s += 7)
    for (const side of [-1, 1]) {
      const road = world.road(s)
      const point = roadPoint(road, s, side * (world.roadway.halfWidth + across))
      const ground = grade(world, point.x, point.s)
      if (ground.steepness > steepness && ground.steepness < 0.9 && ground.height > 1)
        return { s, side, across: side * (world.roadway.halfWidth + across), ground }
    }
  throw new Error('no slope')
}

export function findWater(world: World, from: number) {
  for (let s = from; s < from + 40000; s += 9)
    for (const side of [-1, 1])
      for (let across = 12; across < 70; across += 3) {
        const road = world.road(s)
        const point = roadPoint(road, s, side * (world.roadway.halfWidth + across))
        const height = world.surface(point.x, point.s).height
        if (height < -0.15 && height > -0.5)
          return { s, side, across: side * (world.roadway.halfWidth + across) }
      }
  throw new Error('no water')
}

function downhillYaw(world: World, x: number, s: number) {
  const ground = world.surface(x, s)
  return Math.atan2(ground.slopeX, -ground.slopeS)
}

function towardRoadYaw(world: World, x: number, s: number) {
  const frame = roadCoordinates(world, x, s)
  return frame.road.yaw - (Math.sign(frame.distance) * Math.PI) / 2
}

const ring = (
  x: number,
  s: number,
  top: number,
  radius: number,
  gapYaw: number,
  count = 14,
): Trunk[] =>
  Array.from({ length: count }, (_, index) => (index / count) * Math.PI * 2)
    .filter((angle) => Math.abs(angleDifference(angle, gapYaw)) > 0.5)
    .map((angle) => ({
      x: x - Math.sin(angle) * radius,
      s: s + Math.cos(angle) * radius,
      radius: 1.1,
      top,
      material: 'rock' as const,
    }))

export const trials: Trial[] = [
  {
    name: 'behind a garage, facing the road',
    place(world) {
      const garage = findGarage(world, 300)
      const spot = sideSpot(world, garage.s + 2, garage.side * 30, 0)
      return { ...spot, yaw: towardRoadYaw(world, spot.x, spot.s) }
    },
  },
  {
    name: 'behind a garage, facing away',
    place(world) {
      const garage = findGarage(world, 300)
      const spot = sideSpot(world, garage.s - 3, garage.side * 27, 0)
      return { ...spot, yaw: towardRoadYaw(world, spot.x, spot.s) + Math.PI }
    },
  },
  {
    name: 'beside a garage wall, facing back',
    place(world) {
      const garage = findGarage(world, 300)
      return sideSpot(world, garage.s + 13, garage.side * 17, Math.PI)
    },
  },
  {
    name: 'on a slope, facing downhill away from the road',
    place(world) {
      const slope = findSlope(world, 400, 0.35)
      const spot = sideSpot(world, slope.s, slope.across, 0)
      return { ...spot, yaw: downhillYaw(world, spot.x, spot.s) }
    },
  },
  {
    name: 'on a steep slope, facing uphill',
    place(world) {
      const slope = findSlope(world, 900, 0.55)
      const spot = sideSpot(world, slope.s, slope.across, 0)
      return { ...spot, yaw: downhillYaw(world, spot.x, spot.s) + Math.PI }
    },
  },
  {
    name: 'across a steep slope',
    place(world) {
      const slope = findSlope(world, 1600, 0.5, 15)
      const spot = sideSpot(world, slope.s, slope.across, 0)
      return { ...spot, yaw: downhillYaw(world, spot.x, spot.s) + Math.PI / 2 }
    },
  },
  {
    name: 'outside a guardrail',
    place(world) {
      const rail = findRail(world, 300, 80)
      return sideSpot(world, rail.s + 40, rail.side * (world.roadway.railOffset + 3), 0)
    },
  },
  {
    name: 'outside a guardrail, facing it',
    place(world) {
      const rail = findRail(world, 2000, 120)
      const spot = sideSpot(world, rail.s + 60, rail.side * (world.roadway.railOffset + 2.6), 0)
      return { ...spot, yaw: towardRoadYaw(world, spot.x, spot.s) }
    },
  },
  {
    name: 'ringed by rocks with one gap behind',
    extra: [],
    place(world) {
      return sideSpot(world, 700, 22, 0)
    },
  },
  {
    name: 'nose into a tree',
    place(world) {
      const spot = sideSpot(world, 1100, -16, 0)
      return { ...spot, yaw: towardRoadYaw(world, spot.x, spot.s) }
    },
  },
  {
    name: 'spun round on the road at speed',
    place(world) {
      const spot = sideSpot(world, 1300, 1, Math.PI)
      return { ...spot, speed: 8 }
    },
  },
  {
    name: 'across the road on the verge',
    place(world) {
      return sideSpot(world, 1500, 4.5, Math.PI / 2)
    },
  },
  {
    name: 'far out in a field',
    place(world) {
      const spot = sideSpot(world, 1800, 70, 0)
      return { ...spot, yaw: towardRoadYaw(world, spot.x, spot.s) + 2.4 }
    },
  },
  {
    name: 'facing the closure wall behind',
    wall: 1950,
    place(world) {
      return sideSpot(world, 1956, 0, Math.PI)
    },
  },
  {
    name: 'in shallow water by the shore',
    settings: { landscape: 'fjord' },
    place(world) {
      const water = findWater(world, 300)
      const spot = sideSpot(world, water.s, water.across, 0)
      return { ...spot, yaw: towardRoadYaw(world, spot.x, spot.s) + Math.PI }
    },
  },
  {
    name: 'rolling away from the road toward a canyon drop',
    settings: { landscape: 'canyon', seed: 290 },
    place() {
      return { x: -66.714, s: 4023.206, yaw: 2.2507, speed: 6.645 }
    },
  },
]

const caged = trials.find((trial) => trial.name.startsWith('ringed'))
if (caged) {
  const world = new World({ ...defaults })
  const spot = sideSpot(world, 700, 22, 0)
  caged.extra = ring(spot.x, spot.s, world.height(spot.x, spot.s) + 4, 9, spot.yaw + Math.PI)
}

export function randomTrials(count: number, seed = 1): Trial[] {
  const rng = random(seed * 7907 + 3)
  const list: Trial[] = []
  while (list.length < count) {
    const landscape = landscapeIds[Math.floor(rng() * landscapeIds.length)] as Landscape
    const vehicle = vehicles[Math.floor(rng() * vehicles.length)] as Vehicle
    const course = 1 + Math.floor(rng() * 5000)
    const along = 400 + rng() * 8000
    const side = rng() > 0.5 ? 1 : -1
    const reach = rng() ** 1.5 * 80
    const facing = rng() * Math.PI * 2
    const speed = rng() < 0.25 ? rng() * 8 : 0
    const settings: Partial<Settings> = { landscape, vehicle, seed: course }
    const world = new World({ ...defaults, ...settings })
    const across = side * (world.roadway.halfWidth + 1 + reach)
    const spot = sideSpot(world, along, across, facing)
    const ground = world.surface(spot.x, spot.s)
    if (Math.hypot(ground.slopeX, ground.slopeS) > terrainBounds.steep * 0.9) continue
    if (ground.height < terrainBounds.waterLevel - terrainBounds.wadeDepth) continue
    const footprint = bodyFootprint({ ...defaults, ...settings })
    const field = obstacleField(world)
    const reachOut = Math.max(footprint.front, footprint.rear) + 0.5
    let inside = false
    const spans: FenceSpan[] = []
    fenceField(world)(spot.s, spans)
    const fences = spans.flatMap((span) => fenceSamples(span, []))
    for (const solid of [...field(spot.s), ...fences])
      if (Math.hypot(solid.x - spot.x, solid.s - spot.s) < solid.radius + reachOut) inside = true
    if (inside) continue
    list.push({
      name: `random ${landscape} seed ${course} s ${along.toFixed(0)} across ${across.toFixed(1)} yaw ${facing.toFixed(2)} speed ${speed.toFixed(1)}`,
      settings,
      place: () => ({ ...spot, speed }),
    })
  }
  return list
}
