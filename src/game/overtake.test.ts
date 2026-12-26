import { beforeAll, describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bodyFootprint } from './car-bodies'
import { Director } from './director'
import { landscapeIds } from './landscapes'
import { Corridor, overtaking } from './overtake'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { roadCoordinates } from './road'
import { Traffic, type TrafficCar, type TrafficDriver } from './traffic'
import { trafficModels } from './traffic-fleet'
import {
  defaults,
  type Landscape,
  type RoadMode,
  type Settings,
  type Vehicle,
  World,
} from './world'

const scenes = new Map<string, THREE.Object3D>()

async function readFile(id: string) {
  const known = scenes.get(id)
  if (known) return known.clone()
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const file = Bun.file(new URL(`../assets/models/cars/traffic/${id}.glb`, import.meta.url))
  const { scene } = await loader.parseAsync(await file.arrayBuffer(), '')
  scene.userData = { ...scene.userData }
  scenes.set(id, scene)
  return scene
}

beforeAll(async () => {
  for (const model of trafficModels) await readFile(model.id)
})

class Flat extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
}

class Crest extends World {
  override road(s: number) {
    const along = (s - 900) / 70
    const hump = 7 * Math.exp(-along * along)
    return { x: 0, y: hump, dx: 0, dy: (-2 * along * hump) / 70, yaw: 0, bank: 0 }
  }
}

class Bend extends World {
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

type Make = new (settings: Settings) => World

interface Run {
  world: World
  traffic: Traffic
  car: CarPhysics
  pilot: Pilot
  footprint: ReturnType<typeof bodyFootprint>
  clock: number
}

const dt = 1 / 60

async function prepare(
  settings: Partial<Settings>,
  start: number,
  speed: number,
  make: Make = World,
  quiet = false,
): Promise<Run> {
  const world = new make({ ...defaults, ...settings })
  const traffic = new Traffic(world)
  await traffic.load(readFile)
  traffic.reveal()
  const footprint = bodyFootprint(world.settings)
  const car = new CarPhysics(world)
  car.reset(start, car.lane)
  car.speed = speed
  car.leader = () => traffic.leaderFor(car, footprint)
  car.traffic = () => traffic.nearby()
  if (quiet) {
    Reflect.set(traffic, 'stream', () => {})
    Reflect.set(traffic, 'populate', () => {})
  }
  const run = { world, traffic, car, pilot: new Pilot(3), footprint, clock: 0 }
  advance(run, 0)
  return run
}

function view(run: Run, step: number) {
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
    dt: step,
    clock: run.clock,
    player,
    eye: new THREE.Vector3(car.x, world.road(car.s).y + 2, -car.s + 6),
    wall: car.s - 250,
    dim: 0,
    forced: false,
    haze: 0,
    fog: 0.001,
    height: 720,
    wet: false,
  }
}

function advance(run: Run, step: number) {
  const { car, pilot, traffic, world, footprint } = run
  if (step > 0) {
    car.update(step, pilot.drive(car, step), world.settings)
    traffic.collide(car, footprint)
  }
  run.clock += step
  traffic.update(view(run, step), true)
}

function place(run: Run, ahead: number, direction: 1 | -1, speed: number) {
  const car = run.traffic.spawn(run.car.s + ahead, direction, speed, false)
  if (!car) throw new Error('no room for a car')
  car.cruise = speed
  car.speed = speed
  return car
}

function overlapping(run: Run, other: TrafficCar) {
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

interface Watch {
  contacts: number
  nearest: number
  crossings: number
  unsafe: number
  headway: number
  returns: number[]
  phases: Set<string>
}

const headOn = 1.5

function watch(run: Run, record: Watch) {
  const { car, traffic, world, footprint, pilot } = run
  const frame = roadCoordinates(world, car.x, car.s)
  const side = Math.sign(car.lane)
  const across = side * frame.distance < footprint.halfWidth - 0.2
  const stretch = Math.hypot(1, frame.road.dx)
  const phase = pilot.overtake.phase
  record.phases.add(phase)
  if (across) record.crossings++
  const settled = phase === 'cruise' || phase === 'follow' || phase === 'signal'
  for (const other of traffic.cars) {
    if (overlapping(run, other)) record.contacts++
    if (other.direction > 0) {
      const gap = (other.s - frame.s) * stretch - other.halfLength - footprint.front
      const lined = Math.abs(other.offset - frame.distance) < other.halfWidth + footprint.halfWidth
      if (settled && lined && gap > 0 && car.speed > 8)
        record.headway = Math.min(record.headway, gap / car.speed)
      continue
    }
    const gap = (other.s - frame.s) * stretch - other.halfLength - footprint.front
    if (gap < 0) continue
    if (Math.abs(other.offset - frame.distance) > other.halfWidth + footprint.halfWidth + 0.3)
      continue
    const closing = Math.max(0.1, car.speed + other.speed)
    record.nearest = Math.min(record.nearest, gap / closing)
  }
  if (across && pilot.overtake.phase !== 'out' && pilot.overtake.phase !== 'pass')
    if (pilot.overtake.phase !== 'back' && pilot.overtake.phase !== 'abort') record.unsafe++
}

function fresh(): Watch {
  return {
    contacts: 0,
    nearest: Number.POSITIVE_INFINITY,
    crossings: 0,
    unsafe: 0,
    headway: Number.POSITIVE_INFINITY,
    returns: [],
    phases: new Set(),
  }
}

function clear(run: Run) {
  for (const other of [...run.traffic.cars]) other.s = -1e6
  advance(run, 0)
}

function backGap(run: Run, other: TrafficCar) {
  const frame = roadCoordinates(run.world, run.car.x, run.car.s)
  const stretch = Math.hypot(1, frame.road.dx)
  return (frame.s - other.s) * stretch - other.halfLength - run.footprint.rear
}

function trace(run: Run, label: string, step: number, slow?: TrafficCar) {
  if (!process.env.TRACE) return
  const f = roadCoordinates(run.world, run.car.x, run.car.s)
  const o = run.pilot.overtake
  console.log(
    label,
    (step * dt).toFixed(2),
    o.phase,
    's',
    f.s.toFixed(0),
    'off',
    f.distance.toFixed(2),
    'v',
    run.car.speed.toFixed(1),
    'behind',
    slow ? backGap(run, slow).toFixed(1) : '',
    'sight',
    o.sight.toFixed(0),
    'passed',
    o.passed,
    'aborts',
    o.aborts,
  )
}

describe('overtaking', () => {
  test.each([false, true])(
    'passes a slow car on a clear straight and is a second clear when it crosses back, right hand drive %p',
    async (rightHandDrive) => {
      const run = await prepare({ rightHandDrive, seed: 5 }, 300, 22, Flat, true)
      clear(run)
      const slow = place(run, 70, 1, 15)
      const record = fresh()
      let gapAtReturn = Number.NaN
      let paceAtReturn = Number.NaN
      let last = run.pilot.overtake.phase
      for (let step = 0; step < 40 / dt; step++) {
        advance(run, dt)
        watch(run, record)
        const phase = run.pilot.overtake.phase
        const own =
          Math.sign(run.car.lane) * roadCoordinates(run.world, run.car.x, run.car.s).distance
        if (phase === 'back' && Number.isNaN(gapAtReturn) && own > 0) {
          gapAtReturn = backGap(run, slow)
          paceAtReturn = slow.speed
        }
        if (phase !== last || step % 60 === 0) trace(run, 'straight', step, slow)
        last = phase
      }
      const frame = roadCoordinates(run.world, run.car.x, run.car.s)
      expect(run.pilot.overtake.passed).toBe(1)
      expect(record.contacts).toBe(0)
      expect(run.car.hits).toBe(0)
      expect(gapAtReturn).toBeGreaterThan(paceAtReturn * overtaking.rear.time - 0.2)
      expect(Math.sign(frame.distance)).toBe(Math.sign(run.car.lane))
      expect(Math.abs(frame.distance - run.car.lane)).toBeLessThan(0.6)
      expect(backGap(run, slow)).toBeGreaterThan(100)
      expect(record.unsafe).toBe(0)
    },
  )
})

test('with a burst front tyre autodrive limps on, keeps to the road and gets round a stalled car', async () => {
  const run = await prepare({ seed: 5 }, 300, 40, Flat, true)
  clear(run)
  for (const wheel of run.car.suspension.wheels)
    if (wheel.front && wheel.localX > 0) wheel.grip = 0.24
  expect(run.car.tyreGrip).toBeCloseTo(0.62, 5)
  const stalled = place(run, 400, 1, 0)
  stalled.stall = 60
  const record = fresh()
  let fastest = 0
  let still = 0
  let wide = 0
  for (let step = 0; step < 40 / dt; step++) {
    advance(run, dt)
    watch(run, record)
    if (step * dt > 8) fastest = Math.max(fastest, run.car.speed)
    if (Math.abs(run.car.speed) < 0.5) still += dt
    const frame = roadCoordinates(run.world, run.car.x, run.car.s)
    wide = Math.max(wide, Math.abs(frame.distance))
  }
  expect(fastest).toBeLessThan(18)
  expect(fastest).toBeGreaterThan(14)
  expect(still).toBe(0)
  expect(run.car.s).toBeGreaterThan(stalled.s + 100)
  expect(wide).toBeLessThan(run.world.roadway.halfWidth)
  expect(record.contacts).toBe(0)
  expect(run.car.hits).toBe(0)
})

test.each([
  ['classic350', 15],
  ['classic350', 22],
  ['bear650', 22],
] as const)(
  'a %s passing a car at %p m/s on a straight leaves a metre and a half beside it, as a car does',
  async (bike, pace) => {
    const run = await prepare({ seed: 5, vehicle: 'motorcycle', bike }, 300, pace + 7, Flat, true)
    clear(run)
    const slow = place(run, 60, 1, pace)
    let beside = Number.POSITIVE_INFINITY
    for (let step = 0; step < 30 / dt; step++) {
      advance(run, dt)
      const frame = roadCoordinates(run.world, run.car.x, run.car.s)
      if (Math.abs(slow.s - frame.s) > slow.halfLength + run.footprint.front) continue
      const gap = Math.abs(slow.offset - frame.distance) - slow.halfWidth - run.footprint.halfWidth
      beside = Math.min(beside, gap)
    }
    expect(run.pilot.overtake.passed).toBe(1)
    expect(beside).toBeGreaterThan(1.5)
  },
)

test('passes a slow car through an open 150 m bend instead of trailing it to the straight', async () => {
  const run = await prepare({ seed: 5, landscape: 'highlands' }, 760, 22, Bend, true)
  clear(run)
  const slow = place(run, 60, 1, 15)
  const record = fresh()
  let outAt = Number.NaN
  for (let step = 0; step < 30 / dt; step++) {
    advance(run, dt)
    watch(run, record)
    if (Number.isNaN(outAt) && run.pilot.overtake.phase === 'out') outAt = run.car.s
  }
  expect(outAt).toBeLessThan(900)
  expect(run.pilot.overtake.passed).toBe(1)
  expect(run.car.s).toBeGreaterThan(slow.s)
  expect(record.contacts).toBe(0)
  expect(record.unsafe).toBe(0)
  expect(run.car.hits).toBe(0)
})

describe('overtaking decisions', () => {
  test.each([false, true])(
    'waits for oncoming traffic, then passes, right hand drive %p',
    async (rightHandDrive) => {
      const run = await prepare({ rightHandDrive, seed: 5 }, 300, 18, Flat, true)
      clear(run)
      const slow = place(run, 60, 1, 15)
      const oncoming = [place(run, 330, -1, 24), place(run, 620, -1, 24)]
      const record = fresh()
      let lastMet = Number.NaN
      let firstCross = Number.NaN
      let last = run.pilot.overtake.phase
      for (let step = 0; step < 50 / dt; step++) {
        advance(run, dt)
        watch(run, record)
        const phase = run.pilot.overtake.phase
        if (phase !== last || step % 60 === 0) trace(run, 'oncoming', step, slow)
        last = phase
        if (oncoming.some((other) => run.traffic.cars.includes(other) && other.s > run.car.s))
          lastMet = step * dt
        if (record.crossings > 0 && Number.isNaN(firstCross)) firstCross = step * dt
      }
      expect(firstCross).toBeGreaterThan(lastMet)
      expect(run.pilot.overtake.passed).toBe(1)
      expect(record.contacts).toBe(0)
      expect(record.unsafe).toBe(0)
      expect(record.nearest).toBeGreaterThan(headOn)
    },
  )

  test.each([
    ['crest', Crest],
    ['bend', Bend],
  ] as const)(
    'waits behind a slow car until a car hidden beyond a blind %s has gone by',
    async (_name, make) => {
      for (const rightHandDrive of [false, true]) {
        const run = await prepare(
          { rightHandDrive, seed: 5, landscape: 'forest' },
          760,
          18,
          make,
          true,
        )
        clear(run)
        place(run, 50, 1, 15)
        const hidden = place(run, 420, -1, 20)
        const record = fresh()
        let metAt = Number.NaN
        let firstOut = Number.NaN
        for (let step = 0; step < 60 / dt; step++) {
          advance(run, dt)
          watch(run, record)
          const here = roadCoordinates(run.world, run.car.x, run.car.s).s
          if (Number.isNaN(metAt) && hidden.s < here) metAt = here
          if (run.pilot.overtake.phase === 'out' && Number.isNaN(firstOut)) firstOut = here
        }
        expect(metAt).toBeLessThan(firstOut)
        expect(run.pilot.overtake.passed).toBe(1)
        expect(record.contacts).toBe(0)
        expect(record.unsafe).toBe(0)
      }
    },
  )

  test.each([false, true])(
    'tucks back in when an oncoming car appears early in the move, right hand drive %p',
    async (rightHandDrive) => {
      const run = await prepare({ rightHandDrive, seed: 5 }, 300, 22, Flat, true)
      clear(run)
      const slow = place(run, 70, 1, 15)
      const record = fresh()
      let injected: TrafficCar | null = null
      let last = run.pilot.overtake.phase
      let tucked = Number.NaN
      for (let step = 0; step < 40 / dt; step++) {
        advance(run, dt)
        watch(run, record)
        const phase = run.pilot.overtake.phase
        if (phase !== last || step % 60 === 0) trace(run, 'abort', step, slow)
        if (last === 'abort' && phase !== 'abort') tucked = backGap(run, slow)
        last = phase
        if (phase === 'out' && !injected) injected = place(run, 300, -1, 26)
      }
      expect(injected).not.toBeNull()
      expect(run.pilot.overtake.aborts).toBe(1)
      expect(tucked).toBeLessThan(-run.footprint.front - 2 * slow.halfLength)
      expect(record.contacts).toBe(0)
      expect(run.car.hits).toBe(0)
      expect(record.nearest).toBeGreaterThan(headOn)
    },
  )
})

const journeys: [Landscape, number, boolean, Vehicle, RoadMode, number][] = [
  ['highlands', 42, false, 'touring', 'winding', 2],
  ['highlands', 7, false, 'touring', 'winding', 2],
  ['desert', 3, true, 'supercar', 'winding', 3],
  ['forest', 11, true, 'motorcycle', 'winding', 2],
  ['canyon', 5, false, 'touring', 'calm', 3],
  ['fjord', 13, false, 'bus', 'calm', 0],
  ['jungle', 17, true, 'hatchback', 'winding', 3],
  ['alpine', 9, true, 'roadster', 'straight', 4],
  ['highlands', 21, true, 'pickup', 'calm', 3],
]

describe('long drives with live traffic', () => {
  test.each(journeys)(
    '%s seed %i right hand drive %p, %s on a %s road, passes at least %i without a scrape',
    async (landscape, seed, rightHandDrive, vehicle, roadMode, least) => {
      const run = await prepare(
        { landscape, seed, rightHandDrive, vehicle, roadMode, traffic: 'normal' },
        300,
        20,
      )
      const record = fresh()
      const seconds = 200
      for (let step = 0; step < seconds / dt; step++) {
        advance(run, dt)
        watch(run, record)
        if (step % 600 === 0) trace(run, landscape, step)
      }
      const overtake = run.pilot.overtake
      if (process.env.TRACE)
        console.log(landscape, seed, rightHandDrive, vehicle, roadMode, {
          passed: overtake.passed,
          attempts: overtake.attempts,
          aborts: overtake.aborts,
          contacts: record.contacts,
          hits: run.car.hits,
          nearest: record.nearest,
          crossings: record.crossings * dt,
          unsafe: record.unsafe,
          headway: record.headway,
          distance: run.car.distance,
        })
      expect(record.contacts).toBe(0)
      expect(run.car.hits).toBe(0)
      expect(record.nearest).toBeGreaterThan(headOn)
      expect(record.unsafe).toBe(0)
      expect(record.headway).toBeGreaterThan(0.6)
      expect(overtake.passed).toBeGreaterThanOrEqual(least)
    },
  )
})

test('sight reaches far on a flat straight and stops at a crest and inside a bend', () => {
  const settings = { ...defaults }
  const corridor = new Corridor()
  const flat = new Flat(settings)
  corridor.build(flat, 100, 7)
  expect(corridor.sight(2, 160, 1.15, -2, 2000, 7.3)).toBeGreaterThan(800)
  const crest = new Crest(settings)
  corridor.build(crest, 640, 7)
  expect(corridor.sight(2, 700, crest.road(700).y + 1.15, -2, 2000, 7.3)).toBeLessThan(260)
  const bend = new Bend(settings)
  corridor.build(bend, 800, 7)
  expect(corridor.sight(2, 860, 1.15, -2, 2000, 7.3)).toBeLessThan(220)
})

function pairwiseSight(
  corridor: Corridor,
  eyeX: number,
  eyeS: number,
  eyeY: number,
  lane: number,
  reach: number,
  half: number,
) {
  const { step, height } = overtaking
  const at = (list: Float64Array, index: number) => list[index] as number
  const first = Math.max(1, Math.ceil((eyeS - corridor.from) / step))
  const base = corridor.arcAt(eyeS)
  let seen = first
  for (let k = first + 1; k < corridor.count; k++) {
    const yaw = at(corridor.yaw, k)
    const targetX = at(corridor.x, k) + Math.cos(yaw) * lane - eyeX
    const targetS = at(corridor.s, k) + Math.sin(yaw) * lane - eyeS
    const targetY = at(corridor.y, k) + height - eyeY
    for (let j = first; j < k; j++) {
      const turn = at(corridor.yaw, j)
      const across = targetX * -Math.sin(turn) + targetS * Math.cos(turn)
      if (across <= 0.000001) continue
      const centreX = at(corridor.x, j) - eyeX
      const centreS = at(corridor.s, j) - eyeS
      const t = (centreX * -Math.sin(turn) + centreS * Math.cos(turn)) / across
      if (t <= 0 || t >= 1) continue
      const lateral =
        (targetX * t - centreX) * Math.cos(turn) + (targetS * t - centreS) * Math.sin(turn)
      if (Math.abs(lateral) > half || eyeY + targetY * t < at(corridor.y, j) + 0.1)
        return Math.min(reach, at(corridor.arc, seen) - base)
    }
    seen = k
    if (at(corridor.arc, k) - base >= reach) break
  }
  return Math.min(reach, at(corridor.arc, seen) - base)
}

test('stored angles and remembered views give exactly the sight worked out pair by pair', () => {
  const corridor = new Corridor()
  for (const landscape of landscapeIds)
    for (const roadMode of ['winding', 'straight'] as const) {
      const world = new World({ ...defaults, landscape, roadMode })
      for (let from = 100; from < 9000; from += 1711.3) {
        corridor.build(world, from, 7, 40)
        for (let sample = 3; sample < corridor.count; sample += 17)
          for (const lane of [2, -1.5]) {
            const yaw = corridor.yaw[sample] as number
            const eye = [
              (corridor.x[sample] as number) + Math.cos(yaw) * lane,
              (corridor.s[sample] as number) + Math.sin(yaw) * lane,
              (corridor.y[sample] as number) + 1.15,
            ] as const
            const truth = pairwiseSight(corridor, ...eye, -lane, 860, 12)
            expect(corridor.sight(...eye, -lane, 860, 12)).toBe(truth)
            if (sample > corridor.count - 2) continue
            expect(corridor.view(sample, lane, 1.15, 860, 12)).toBe(truth)
            expect(corridor.view(sample, lane, 1.15, 860, 12)).toBe(truth)
          }
      }
    }
})

test('a view is worked out once for each place until the road ahead is read again', () => {
  const corridor = new Corridor()
  const world = new World({ ...defaults, landscape: 'fjord' })
  let looks = 0
  const sight = corridor.sight.bind(corridor)
  corridor.sight = (...values) => {
    looks++
    return sight(...values)
  }
  corridor.build(world, 100, 7)
  for (let round = 0; round < 5; round++)
    for (let sample = 20; sample < 48; sample++) corridor.view(sample, 2, 1.15, 860, 12)
  expect(looks).toBe(28)
  corridor.view(20, -2, 1.15, 860, 12)
  expect(looks).toBe(29)
  corridor.build(world, 105, 7)
  corridor.view(20, -2, 1.15, 860, 12)
  expect(looks).toBe(30)
})

test('the cinematic autodrive camera cuts to live overtakes as they happen', async () => {
  const run = await prepare(
    {
      landscape: 'jungle',
      seed: 17,
      rightHandDrive: true,
      vehicle: 'hatchback',
      roadMode: 'winding',
      traffic: 'normal',
    },
    300,
    20,
  )
  const director = new Director(5)
  const set = { trunks: () => [], fences: () => {}, traffic: () => run.car.traffic() }
  let overtakes = 0
  for (let step = 0; step < 200 / dt; step++) {
    advance(run, dt)
    director.frame(run.car, run.world, set, run.pilot.overtake.phase, run.footprint, 16 / 9, dt)
    if (director.cut && director.shot?.moment === 'overtake') overtakes++
  }
  expect(run.pilot.overtake.passed).toBeGreaterThanOrEqual(3)
  expect(overtakes).toBeGreaterThanOrEqual(2)
}, 300000)
