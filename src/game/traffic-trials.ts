import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bodyFootprint } from './car-bodies'
import type { ObstacleMaterial, Trunk } from './collision'
import { crossingSolids } from './crossing-build'
import { crossingsIn } from './crossings'
import { roadsideClutter } from './fences'
import { groundLayout } from './ground-grid'
import { landscapeIds } from './landscapes'
import { homesteads } from './parked'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { fenceField, obstacleField } from './pilot-trials'
import { roadCoordinates } from './road'
import { chevrons } from './roadside'
import { Traffic, type TrafficCar, type TrafficDriver } from './traffic'
import { trafficModels } from './traffic-fleet'
import { poleSolid, utilityLine } from './utility'
import { waterfallClearing, waterfallsNear } from './waterfalls'
import { angleDifference, defaults, random, type Settings, vehicles, World } from './world'

const scenes = new Map<string, THREE.Object3D>()

export async function readModel(id: string) {
  const known = scenes.get(id)
  if (known) return known.clone()
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const file = Bun.file(new URL(`../assets/models/cars/traffic/${id}.glb`, import.meta.url))
  const { scene } = await loader.parseAsync(await file.arrayBuffer(), '')
  scene.userData = { ...scene.userData }
  scenes.set(id, scene)
  return scene
}

export async function loadModels() {
  for (const model of trafficModels) await readModel(model.id)
}

export class Flat extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
}

export class Crest extends World {
  override road(s: number) {
    const along = (s - 900) / 70
    const hump = 7 * Math.exp(-along * along)
    return { x: 0, y: hump, dx: 0, dy: (-2 * along * hump) / 70, yaw: 0, bank: 0 }
  }
}

export class Bend extends World {
  override road(s: number) {
    const radius = 150
    const turn = (50 * Math.PI) / 180
    const reach = radius * Math.sin(turn)
    const along = Math.max(0, Math.min(s - 900, reach))
    const beyond = Math.max(0, s - 900 - reach)
    const dx = along / Math.sqrt(radius * radius - along * along) || 0
    const x = radius - Math.sqrt(radius * radius - along * along) + beyond * Math.tan(turn)
    return { x, y: 0, dx, dy: 0, yaw: Math.atan2(-dx, 1), bank: 0 }
  }
}

export function roadsideField(world: World) {
  const tiles = new Map<number, Trunk[]>()
  const build = (id: number) => {
    const start = id * groundLayout.tileLength
    const length = groundLayout.tileLength
    const falls = waterfallsNear(world, start + length / 2)
    return [
      ...chevrons(world, start, length).feet,
      ...utilityLine(world, start, length).poles.map(poleSolid),
      ...roadsideClutter(world, start, length, (x, s) => waterfallClearing(falls, x, s)).feet,
      ...homesteads(world, start, length).solids,
      ...crossingsIn(world, start, length).flatMap((site) =>
        crossingSolids(world, site, start, length),
      ),
    ]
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

export type Make = new (settings: Settings) => World

export interface Run {
  world: World
  traffic: Traffic
  car: CarPhysics
  pilot: Pilot
  footprint: ReturnType<typeof bodyFootprint>
  clock: number
  wet: boolean
}

export interface Setup {
  start: number
  speed: number
  make?: Make
  quiet?: boolean
  scenery?: boolean
  across?: number
  heading?: number
  pilotSeed?: number
}

export const step = 1 / 60

export async function prepare(settings: Partial<Settings>, setup: Setup): Promise<Run> {
  const make = setup.make ?? World
  const world = new make({ ...defaults, ...settings })
  const traffic = new Traffic(world)
  await traffic.load(readModel)
  traffic.reveal()
  const footprint = bodyFootprint(world.settings)
  const car = new CarPhysics(world)
  car.reset(setup.start, car.lane)
  if (setup.across !== undefined || setup.heading !== undefined) {
    const road = world.road(setup.start)
    const across = setup.across ?? car.lane
    car.x = road.x + Math.cos(road.yaw) * across
    car.s = setup.start + Math.sin(road.yaw) * across
    car.yaw = road.yaw + (setup.heading ?? 0)
    car.suspension.reset(car)
  }
  car.speed = setup.speed
  car.leader = () => traffic.leaderFor(car, footprint)
  car.traffic = () => traffic.nearby()
  if (setup.scenery) {
    const field = obstacleField(world)
    const roadside = roadsideField(world)
    car.trunks = function* (s) {
      yield* field(s)
      yield* roadside(s)
      yield* traffic.parkedNear(s)
    }
    car.fences = fenceField(world)
  }
  if (setup.quiet) {
    Reflect.set(traffic, 'stream', () => {})
    Reflect.set(traffic, 'populate', () => {})
  }
  const wet = world.settings.weather === 'rain' || world.settings.weather === 'storm'
  const run = {
    world,
    traffic,
    car,
    pilot: new Pilot(setup.pilotSeed ?? 3),
    footprint,
    clock: 0,
    wet,
  }
  advance(run, 0)
  return run
}

function view(run: Run, dt: number) {
  const { car, world, footprint } = run
  const player: TrafficDriver = {
    x: car.x,
    s: car.s,
    yaw: car.yaw,
    speed: car.speed,
    halfWidth: footprint.halfWidth,
    front: footprint.front,
    rear: footprint.rear,
  }
  return {
    dt,
    clock: run.clock,
    player,
    eye: new THREE.Vector3(car.x, world.road(car.s).y + 2, -car.s + 6),
    wall: car.s - 250,
    dim: 0,
    forced: false,
    haze: 0,
    fog: 0.001,
    height: 720,
    wet: run.wet,
  }
}

export function advance(run: Run, dt: number) {
  const { car, pilot, traffic, world, footprint } = run
  if (dt > 0) {
    car.update(dt, pilot.drive(car, dt), world.settings)
    traffic.collide(car, footprint)
  }
  run.clock += dt
  traffic.update(view(run, dt), true)
}

export function place(run: Run, ahead: number, direction: 1 | -1, speed: number) {
  const other = run.traffic.spawn(run.car.s + ahead, direction, speed, run.wet)
  if (!other) throw new Error('no room for a car')
  other.cruise = speed
  other.speed = speed
  return other
}

export function clearRoad(run: Run) {
  for (const other of [...run.traffic.cars]) other.s = -1e6
  advance(run, 0)
}

export function overlapping(run: Run, other: TrafficCar) {
  const { car, footprint } = run
  const forward = [-Math.sin(car.yaw), Math.cos(car.yaw)] as const
  const side = [Math.cos(car.yaw), Math.sin(car.yaw)] as const
  const theirs = [-Math.sin(other.yaw), Math.cos(other.yaw)] as const
  const across = [Math.cos(other.yaw), Math.sin(other.yaw)] as const
  const length = (footprint.front + footprint.rear) / 2
  const centre = (footprint.front - footprint.rear) / 2
  const dx = car.x + forward[0] * centre - other.x
  const ds = car.s + forward[1] * centre - other.along
  for (const axis of [forward, side, theirs, across]) {
    const project = (direction: readonly [number, number], extent: number) =>
      Math.abs(direction[0] * axis[0] + direction[1] * axis[1]) * extent
    const mine = project(forward, length) + project(side, footprint.halfWidth)
    const them = project(theirs, other.halfLength) + project(across, other.halfWidth)
    if (mine + them <= Math.abs(dx * axis[0] + ds * axis[1])) return false
  }
  return true
}

export interface Log {
  seconds: number
  contacts: number
  hits: Partial<Record<ObstacleMaterial, number>>
  hitCount: number
  nearest: number
  headway: number
  crossing: number
  wrongLane: number
  offRoad: number
  roaming: number
  stall: number
  longestStall: number
  hugging: number
  passes: number
  aborts: number
  start: number
  distance: number
  topSpeed: number
  phases: Set<string>
  events: string[]
  lastHits: number
  touching: Set<TrafficCar>
  window: { t: number; s: number }[]
}

export function fresh(run: Run): Log {
  return {
    seconds: 0,
    contacts: 0,
    hits: {},
    hitCount: 0,
    nearest: Number.POSITIVE_INFINITY,
    headway: Number.POSITIVE_INFINITY,
    crossing: 0,
    wrongLane: 0,
    offRoad: 0,
    roaming: 0,
    stall: 0,
    longestStall: 0,
    hugging: 0,
    passes: run.pilot.overtake.passed,
    aborts: run.pilot.overtake.aborts,
    start: roadCoordinates(run.world, run.car.x, run.car.s).s,
    distance: 0,
    topSpeed: 0,
    phases: new Set(),
    events: [],
    lastHits: run.car.hits,
    touching: new Set(),
    window: [],
  }
}

const moving = new Set(['out', 'pass', 'back', 'abort'])
export const stallWindow = 6

export function observe(run: Run, log: Log, dt = step) {
  const { car, traffic, world, footprint, pilot } = run
  log.seconds += dt
  const frame = roadCoordinates(world, car.x, car.s)
  const half = world.roadway.halfWidth
  const side = Math.sign(car.lane) || 1
  const own = side * frame.distance
  const phase = pilot.overtake.phase
  log.phases.add(phase)
  const heading = Math.abs(angleDifference(car.yaw, frame.road.yaw))
  const onRoad = Math.abs(frame.distance) < half + 0.3 && heading < 1.2
  if (pilot.mode !== 'race') log.roaming += dt
  if (!onRoad) log.offRoad += dt
  const across = own < footprint.halfWidth - 0.2
  if (across && onRoad) {
    log.crossing += dt
    if (!moving.has(phase)) log.wrongLane += dt
  }
  if (onRoad && !across && own < footprint.halfWidth + 0.1 && car.speed > 15) log.hugging += dt
  if (car.hits !== log.lastHits) {
    const material = car.hitMaterial
    log.hits[material] = (log.hits[material] ?? 0) + (car.hits - log.lastHits)
    log.hitCount += car.hits - log.lastHits
    log.events.push(`${log.seconds.toFixed(1)}s hit ${material} at s ${frame.s.toFixed(0)}`)
    log.lastHits = car.hits
  }
  const stretch = Math.hypot(1, frame.road.dx)
  const settled = phase === 'cruise' || phase === 'follow' || phase === 'signal'
  const touching = new Set<TrafficCar>()
  for (const other of traffic.cars) {
    if (overlapping(run, other)) {
      touching.add(other)
      if (!log.touching.has(other)) {
        log.contacts++
        log.events.push(
          `${log.seconds.toFixed(1)}s contact with ${other.direction > 0 ? 'leading' : 'oncoming'} car at s ${frame.s.toFixed(0)}`,
        )
      }
    }
    const gap = (other.s - frame.s) * stretch - other.halfLength - footprint.front
    const lined = Math.abs(other.offset - frame.distance) < other.halfWidth + footprint.halfWidth
    if (other.direction > 0) {
      if (settled && lined && gap > 0 && car.speed > 8)
        log.headway = Math.min(log.headway, gap / car.speed)
      continue
    }
    if (gap < 0) continue
    if (Math.abs(other.offset - frame.distance) > other.halfWidth + footprint.halfWidth + 0.3)
      continue
    const closing = Math.max(0.1, car.speed + other.speed)
    log.nearest = Math.min(log.nearest, gap / closing)
  }
  log.touching = touching
  log.distance = frame.s - log.start
  log.topSpeed = Math.max(log.topSpeed, car.speed)
  log.window.push({ t: log.seconds, s: frame.s })
  while (log.window.length > 1 && log.seconds - (log.window[0] as { t: number }).t > stallWindow)
    log.window.shift()
  const first = log.window[0] as { t: number; s: number }
  if (log.seconds - first.t >= stallWindow - 0.05 && frame.s - first.s < 3) {
    log.stall += dt
    log.longestStall = Math.max(log.longestStall, log.stall + stallWindow)
  } else log.stall = 0
}

export function report(run: Run, log: Log) {
  return {
    seconds: Math.round(log.seconds),
    distance: Math.round(log.distance),
    average: Math.round((log.distance / Math.max(1, log.seconds)) * 3.6),
    top: Math.round(log.topSpeed * 3.6),
    passes: run.pilot.overtake.passed - log.passes,
    aborts: run.pilot.overtake.aborts - log.aborts,
    contacts: log.contacts,
    hits: log.hitCount,
    materials: Object.entries(log.hits)
      .map(([name, count]) => `${name}:${count}`)
      .join(' '),
    nearest: Number.isFinite(log.nearest) ? Math.round(log.nearest * 100) / 100 : null,
    headway: Number.isFinite(log.headway) ? Math.round(log.headway * 100) / 100 : null,
    crossing: Math.round(log.crossing * 10) / 10,
    wrongLane: Math.round(log.wrongLane * 10) / 10,
    offRoad: Math.round(log.offRoad * 10) / 10,
    roaming: Math.round(log.roaming * 10) / 10,
    hugging: Math.round(log.hugging * 10) / 10,
    longestStall: Math.round(log.longestStall * 10) / 10,
    rescues: run.pilot.rescues,
  }
}

export function drive(run: Run, seconds: number, log = fresh(run), each?: (time: number) => void) {
  for (let i = 0; i < seconds / step; i++) {
    advance(run, step)
    observe(run, log)
    each?.(log.seconds)
  }
  return log
}

export function ownOffset(run: Run) {
  const frame = roadCoordinates(run.world, run.car.x, run.car.s)
  return (Math.sign(run.car.lane) || 1) * frame.distance
}

export const scenarioKinds = ['queue', 'queue', 'queue', 'stream', 'mixed'] as const

export async function trafficScenario(seed: number) {
  const roll = random(seed * 7919 + 13)
  const pick = <T>(list: readonly T[]) => list[Math.floor(roll() * list.length)] as T
  const kind = pick(scenarioKinds)
  const flat = roll() < 0.35
  const settings: Partial<Settings> = {
    seed: 50 + Math.floor(roll() * 400),
    landscape: pick(landscapeIds),
    vehicle: pick(vehicles),
    rightHandDrive: roll() < 0.4,
    roadWidth: pick(['narrow', 'normal', 'wide'] as const),
    roadMode: pick(['straight', 'calm', 'winding'] as const),
    weather: pick(['clear', 'overcast', 'rain', 'storm', 'fog'] as const),
    traffic: kind === 'stream' ? pick(['light', 'normal'] as const) : 'normal',
  }
  const start = 300 + Math.floor(roll() * 2000)
  const run = await prepare(settings, {
    start,
    speed: 14 + roll() * 12,
    make: flat ? Flat : undefined,
    quiet: kind !== 'stream',
    scenery: !flat,
  })
  const placed: string[] = []
  if (kind !== 'stream') {
    clearRoad(run)
    const leaders = 1 + Math.floor(roll() * 4)
    let ahead = 40 + roll() * 80
    for (let car = 0; car < leaders; car++) {
      const speed = 7 + roll() * 15
      try {
        place(run, ahead, 1, speed)
        placed.push(`lead ${ahead.toFixed(0)}m ${(speed * 3.6).toFixed(0)}`)
      } catch {}
      ahead += 9 + roll() * (roll() < 0.5 ? 25 : 120)
    }
    const oncoming = kind === 'mixed' ? 2 + Math.floor(roll() * 5) : Math.floor(roll() * 3)
    let far = 200 + roll() * 300
    for (let car = 0; car < oncoming; car++) {
      const speed = 12 + roll() * 12
      try {
        place(run, far, -1, speed)
        placed.push(`oncoming ${far.toFixed(0)}m ${(speed * 3.6).toFixed(0)}`)
      } catch {}
      far += 60 + roll() * 400
    }
  }
  const name = `${kind} ${flat ? 'flat' : settings.landscape} ${settings.vehicle} ${settings.weather} ${settings.roadWidth} ${settings.roadMode} rhd ${settings.rightHandDrive ? 1 : 0}`
  return { run, kind, name, placed }
}
