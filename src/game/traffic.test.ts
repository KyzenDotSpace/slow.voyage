import { beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bodyFootprint } from './car-bodies'
import { reachableSpeed } from './engines'
import { followLimit } from './following'
import { parkedCars, parkedLayout } from './parked'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { roadCoordinates } from './road'
import {
  blinkers,
  cornerLimit,
  cornerSpeed,
  followAcceleration,
  freshDetail,
  laneOffset,
  lodFor,
  readBody,
  signedCurvature,
  stepDetail,
  Traffic,
  type TrafficBody,
  type TrafficDriver,
  trafficLayout,
  trafficPose,
  trafficSpot,
  wheelBlur,
} from './traffic'
import { pickModel, pickPaint, trafficModels, trafficRates } from './traffic-fleet'
import { trafficLoudness, trafficTone } from './traffic-sound'
import { angleDifference, defaults, type Settings, World } from './world'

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

async function running(settings: Partial<Settings> = {}) {
  const world = new World({ ...defaults, seed: 7, ...settings })
  const traffic = new Traffic(world)
  await traffic.load(readFile)
  traffic.reveal()
  return { world, traffic }
}

function driver(world: World, s: number, speed: number): TrafficDriver {
  const road = world.road(s)
  const lane = laneOffset(world.roadway.lane, world.settings.rightHandDrive, 1)
  const pose = trafficPose(world, s, lane, 1)
  return {
    x: pose.x,
    s: pose.s,
    yaw: road.yaw,
    speed,
    halfWidth: 0.85,
    front: 2.1,
    rear: 2,
  }
}

function view(world: World, player: TrafficDriver, dt: number, clock = 0) {
  return {
    dt,
    clock,
    player,
    eye: new THREE.Vector3(player.x, world.road(player.s).y + 2, -player.s + 6),
    wall: player.s - 250,
    dim: 0,
    forced: false,
    haze: 0,
    fog: 0.001,
    height: 720,
    wet: false,
  }
}

test('every traffic body is baked to sit on its wheels facing forward', async () => {
  for (const model of trafficModels) {
    const body = readBody(await readFile(model.id))
    expect(body.geometries).toHaveLength(5)
    expect(Math.abs(body.ground)).toBeLessThan(0.03)
    expect(body.hubs[0]?.[1]).toBeCloseTo(body.radius, 3)
    expect(body.hubs[1]?.[1]).toBeCloseTo(body.radius, 2)
    for (const hub of body.hubs) expect(Math.abs(hub[1] / body.radius - 1)).toBeLessThan(0.1)
    for (const wheel of [body.geometries[1], body.geometries[3]]) {
      wheel?.computeBoundingBox()
      expect(Math.abs(body.radius + (wheel?.boundingBox?.min.y ?? 1))).toBeLessThan(0.03)
    }
    const [left, right] = body.hubs
    expect(left?.[0] ?? 0).toBeLessThan(0)
    expect(right?.[0] ?? 0).toBeGreaterThan(0)
    for (const head of body.heads) expect(head[2]).toBeLessThan(-1)
    for (const tail of body.tails) expect(tail[2]).toBeGreaterThan(1)
    expect(body.halfWidth).toBeGreaterThan(0.75)
    expect(body.halfWidth).toBeLessThan(1.3)
    expect(body.halfLength).toBeGreaterThan(1.8)
    expect(body.halfLength).toBeLessThan(3.1)
    for (const geometry of body.geometries) {
      expect(geometry.getAttribute('_surface').itemSize).toBe(4)
      expect(geometry.getAttribute('color').normalized).toBe(true)
    }
  }
})

test('traffic keeps to its own side of the road', () => {
  for (const rightHandDrive of [false, true]) {
    const world = new World({ ...defaults, rightHandDrive })
    const kerb = rightHandDrive ? -1 : 1
    expect(Math.sign(laneOffset(world.roadway.lane, rightHandDrive, 1))).toBe(kerb)
    expect(Math.sign(laneOffset(world.roadway.lane, rightHandDrive, -1))).toBe(-kerb)
  }
})

test('spawned cars sit on the asphalt in the correct lane and face their way', async () => {
  for (const roadWidth of ['narrow', 'normal', 'wide'] as const)
    for (const rightHandDrive of [false, true]) {
      const { world, traffic } = await running({ roadWidth, rightHandDrive })
      const kerb = rightHandDrive ? -1 : 1
      for (let s = 400; s < 4000; s += 173)
        for (const direction of [1, -1] as const) {
          const car = traffic.spawn(s, direction, 22, false)
          if (!car) throw new Error('no room for a car')
          const frame = roadCoordinates(world, car.x, car.along)
          expect(frame.s).toBeCloseTo(s, 1)
          expect(Math.sign(frame.distance)).toBe(direction * kerb)
          expect(Math.abs(frame.distance) + car.halfWidth).toBeLessThan(world.roadway.halfWidth)
          const surface = world.surface(car.x, car.along)
          expect(surface.onRoad).toBe(true)
          expect(Math.abs(car.y - surface.height)).toBeLessThan(0.08)
          const heading = angleDifference(car.yaw, frame.road.yaw)
          expect(Math.abs(heading)).toBeCloseTo(direction > 0 ? 0 : Math.PI, 2)
          traffic.reset()
        }
    }
})

test('corner speed follows the lateral grip limit and brakes before bends', () => {
  const world = new World({ ...defaults, seed: 11, roadMode: 'winding' })
  const curvature = (s: number) => Math.abs(signedCurvature(world, s))
  let tight = 0
  for (let s = 0; s < 6000; s += 7) {
    const bend = curvature(s)
    const limit = cornerLimit(curvature, s, 1, 30, 2.8)
    expect(limit).toBeLessThanOrEqual(cornerSpeed(bend, 2.8) + 1e-6)
    expect(limit * limit * bend).toBeLessThanOrEqual(2.8 + 1e-6)
    if (cornerSpeed(bend, 2.8) < 20) tight++
  }
  expect(tight).toBeGreaterThan(0)
  expect(cornerSpeed(1 / 50, 2.8)).toBeCloseTo(Math.sqrt(2.8 * 50), 5)
  const sharp = (s: number) => (s > 100 ? 1 / 40 : 0)
  const early = cornerLimit(sharp, 0, 1, 25, 2.8)
  expect(early).toBeLessThan(25)
  expect(early).toBeGreaterThan(cornerSpeed(1 / 40, 2.8))
  expect(cornerLimit(sharp, 0, -1, 25, 2.8)).toBeGreaterThan(100)
})

test('following keeps a gap and closes it gently', () => {
  expect(followAcceleration(15, 25, Number.POSITIVE_INFINITY, 0)).toBeGreaterThan(0)
  expect(followAcceleration(25, 25, Number.POSITIVE_INFINITY, 0)).toBeCloseTo(0, 5)
  expect(followAcceleration(20, 25, 15, 0)).toBeLessThan(-5)
  expect(followAcceleration(20, 25, 60, 20)).toBeGreaterThan(-0.5)
  expect(followLimit({ gap: 6, speed: 0 })).toBe(0)
  expect(followLimit({ gap: 6 + 1.5 * 20, speed: 20 })).toBeCloseTo(20, 5)
  expect(followLimit({ gap: 200, speed: 10 })).toBeGreaterThan(20)
})

test('level of detail switches at range with a margin against flicker', () => {
  expect(lodFor(5)).toBe(0)
  expect(lodFor(60)).toBe(1)
  expect(lodFor(200)).toBe(2)
  expect(lodFor(400)).toBe(3)
  const { near, mid, far, hysteresis } = trafficLayout
  expect(lodFor(near + hysteresis / 2, 0)).toBe(0)
  expect(lodFor(near + hysteresis + 1, 0)).toBe(1)
  expect(lodFor(near - hysteresis / 2, 1)).toBe(1)
  expect(lodFor(near - hysteresis - 1, 1)).toBe(0)
  expect(lodFor(mid + hysteresis + 1, 0)).toBe(2)
  expect(lodFor(near - hysteresis - 1, 2)).toBe(0)
  expect(lodFor(far + hysteresis / 2, 2)).toBe(2)
  expect(lodFor(far + hysteresis + 1, 0)).toBe(3)
  expect(lodFor(far - hysteresis / 2, 3)).toBe(3)
  expect(lodFor(far - hysteresis - 1, 3)).toBe(2)
})

test('density follows the landscape, hour, weather and setting', () => {
  const day = trafficRates({ ...defaults, daylight: 'day' })
  const night = trafficRates({ ...defaults, daylight: 'night' })
  const storm = trafficRates({ ...defaults, weather: 'storm' })
  const light = trafficRates({ ...defaults, traffic: 'light' })
  const off = trafficRates({ ...defaults, traffic: 'off' })
  expect(day.oncoming).toBeGreaterThan(night.oncoming)
  expect(day.oncoming).toBeGreaterThan(storm.oncoming)
  expect(storm.speed).toBeLessThan(day.speed)
  expect(light.oncoming).toBeLessThan(day.oncoming)
  expect(off.oncoming + off.same).toBe(0)
  expect(trafficRates({ ...defaults, landscape: 'desert' }).oncoming).toBeLessThan(day.oncoming)
  for (let roll = 0; roll < 1; roll += 0.013) {
    expect(pickModel('highlands', roll)).toBeGreaterThanOrEqual(0)
    expect(pickPaint(roll, 1 - roll).color).toMatch(/^#[0-9a-f]{6}$/)
  }
})

test('a drive meets traffic that stays in lane, under the bend limit and apart', async () => {
  const { world, traffic } = await running()
  const half = world.roadway.halfWidth
  let s = 300
  const met = { oncoming: 0, same: 0 }
  let seen = 0
  const dt = 1 / 30
  for (let step = 0; step < 30 * 120; step++) {
    s += 20 * dt
    const player = driver(world, s, 20)
    traffic.update(view(world, player, dt), true)
    seen = Math.max(seen, traffic.cars.length)
    for (const car of traffic.cars) {
      const frame = roadCoordinates(world, car.x, car.along)
      expect(Math.abs(frame.distance) + car.halfWidth).toBeLessThan(half + 0.05)
      const bend = Math.abs(signedCurvature(world, car.s))
      expect(car.speed * car.speed * bend).toBeLessThan(trafficLayout.cornering * 1.25)
      for (const other of traffic.cars) {
        if (other === car || other.direction !== car.direction) continue
        expect(Math.abs(other.s - car.s)).toBeGreaterThan(car.halfLength + other.halfLength)
      }
      if (Math.abs(car.along - player.s) < 8) {
        if (car.direction < 0) met.oncoming++
        else met.same++
      }
    }
  }
  expect(seen).toBeGreaterThan(3)
  expect(seen).toBeLessThanOrEqual(trafficLayout.capacity)
  expect(met.oncoming).toBeGreaterThan(0)
  expect(traffic.voices.length).toBeLessThanOrEqual(trafficLayout.voices)
})

test('a fresh drive meets no oncoming car on its first stretch, then traffic comes both ways', async () => {
  const { world, traffic } = await running()
  traffic.holdOncoming()
  const dt = 1 / 30
  let s = 300
  for (let step = 0; step < 30 * 20; step++)
    traffic.update(view(world, driver(world, s, 0), dt), true)
  traffic.holdOncoming(trafficLayout.quietStart)
  const from = s
  let speed = 0
  let firstMeeting = Number.POSITIVE_INFINITY
  let same = 0
  for (let step = 0; step < 30 * 90; step++) {
    speed = Math.min(28, speed + 3 * dt)
    s += speed * dt
    traffic.update(view(world, driver(world, s, speed), dt), true)
    for (const car of traffic.cars)
      if (car.direction < 0 && car.along - s < 30) firstMeeting = Math.min(firstMeeting, step * dt)
      else if (car.direction > 0) same++
  }
  expect(firstMeeting).toBeGreaterThan(trafficLayout.quietStart)
  expect(firstMeeting).toBeLessThan(90)
  expect(same).toBeGreaterThan(0)
  expect(s - from).toBeGreaterThan(300)
}, 60000)

test('oncoming traffic stops for a car parked in its lane', async () => {
  const { world, traffic } = await running({ traffic: 'normal' })
  const lane = laneOffset(world.roadway.lane, false, -1)
  const s = 500
  const pose = trafficPose(world, s, lane, 1)
  const player: TrafficDriver = {
    x: pose.x,
    s: pose.s,
    yaw: world.road(s).yaw,
    speed: 0,
    halfWidth: 0.85,
    front: 2.1,
    rear: 2,
  }
  traffic.update(view(world, player, 0), true)
  traffic.reset()
  traffic.update(view(world, player, 0), true)
  for (const car of [...traffic.cars]) car.s = -1e6
  traffic.update(view(world, player, 1 / 30), true)
  const car = traffic.spawn(s + 90, -1, 20, false)
  if (!car) throw new Error('no room for a car')
  for (let step = 0; step < 30 * 20; step++) traffic.update(view(world, player, 1 / 30), true)
  const gap = (car.s - s) * Math.hypot(1, world.road(s).dx) - car.halfLength - player.front
  expect(gap).toBeGreaterThan(1)
  expect(car.speed).toBeLessThan(0.5)
})

test('the player rams a car ahead and both lose speed', async () => {
  const { world, traffic } = await running()
  const s = 900
  traffic.update(view(world, driver(world, s, 0), 0), true)
  for (const car of [...traffic.cars]) car.s = -1e6
  traffic.update(view(world, driver(world, s, 0), 1 / 30), true)
  const car = traffic.spawn(s + 3.6, 1, 10, false)
  if (!car) throw new Error('no room for a car')
  car.speed = 10
  const start = driver(world, s, 25)
  const body: TrafficBody = {
    x: start.x,
    s: start.s,
    yaw: start.yaw,
    speed: 25,
    lateralSpeed: 0,
    impact: 0,
    hits: 0,
    hitStrength: 0,
    hitMaterial: 'tree',
    hitMass: 0,
    hitBroke: false,
  }
  traffic.collide(body, { front: 2.1, rear: 2, halfWidth: 0.85 })
  expect(body.hits).toBe(1)
  expect(body.speed).toBeLessThan(25)
  expect(body.speed).toBeGreaterThan(10)
  expect(body.s).toBeLessThan(start.s)
  expect(body.hitMaterial).toBe('car')
  expect(body.hitMass).toBe(1400)
  expect(car.stall).toBeGreaterThan(0)
  expect(car.speed).toBeGreaterThan(10)
  const leader = traffic.leaderFor({ ...body, speed: 20 }, { front: 2.1, rear: 2, halfWidth: 0.85 })
  expect(leader?.speed).toBeCloseTo(car.speed, 5)
})

test('passing cars rise in pitch and fade with distance', () => {
  const base = { id: 0, distance: 30, pan: 0, speed: 25, pitch: 1, load: 0 }
  const coming = trafficTone({ ...base, closing: 45 })
  const going = trafficTone({ ...base, closing: -45 })
  expect(coming.firing).toBeGreaterThan(going.firing)
  expect(trafficLoudness(5, 25).tyres).toBeGreaterThan(trafficLoudness(80, 25).tyres)
  expect(trafficLoudness(5, 0).tyres).toBe(0)
  expect(trafficTone({ ...base, closing: 0, distance: 400 }).air).toBeLessThan(
    trafficTone({ ...base, closing: 0, distance: 10 }).air,
  )
})

test.each([true, false])(
  'autodrive keeps its own half outside overtakes and its pace past oncoming traffic, left side %p',
  async (rightHandDrive) => {
    const { world, traffic } = await running({ rightHandDrive, traffic: 'normal' })
    const settings = world.settings
    const footprint = bodyFootprint(settings)
    const car = new CarPhysics(world)
    car.reset(300, car.lane)
    car.speed = 20
    car.leader = () => traffic.leaderFor(car, footprint)
    car.traffic = () => traffic.nearby()
    const pilot = new Pilot(3)
    const side = Math.sign(car.lane)
    const overtaking = new Set(['out', 'pass', 'back', 'abort'])
    let soonest = Number.POSITIVE_INFINITY
    const top = reachableSpeed(settings)
    const dt = 1 / 60
    const player: TrafficDriver = { x: 0, s: 0, yaw: 0, speed: 0, ...footprint }
    let held = 0
    let longest = 0
    let passed = 0
    let nearest = Number.POSITIVE_INFINITY
    const counted = new Set<object>()
    for (let step = 0; step < 90 / dt; step++) {
      car.update(dt, pilot.drive(car, dt), settings)
      traffic.collide(car, footprint)
      player.x = car.x
      player.s = car.s
      player.yaw = car.yaw
      player.speed = car.speed
      traffic.update(view(world, player, dt, step * dt), true)
      if (step * dt < 5) continue
      const frame = roadCoordinates(world, car.x, car.s)
      if (!overtaking.has(pilot.overtake.phase)) nearest = Math.min(nearest, side * frame.distance)
      const limit = Math.min(
        top,
        cornerLimit((at) => Math.abs(signedCurvature(world, at)), frame.s, 1, car.speed, 7),
      )
      let oncoming = false
      let following = false
      for (const other of traffic.cars) {
        const lead = other.s - frame.s
        if (other.direction < 0 && lead > -5 && lead < 80) oncoming = true
        if (other.direction > 0 && lead > 0 && lead < 120) following = true
        const reach = other.halfWidth + footprint.halfWidth + 0.3
        if (other.direction < 0 && lead > 0 && Math.abs(other.offset - frame.distance) < reach)
          soonest = Math.min(soonest, lead / Math.max(0.1, car.speed + other.speed))
        if (other.direction < 0 && Math.abs(lead) < 5 && !counted.has(other)) {
          counted.add(other)
          passed++
        }
      }
      held = oncoming && !following && car.speed < limit * 0.4 ? held + dt : 0
      longest = Math.max(longest, held)
    }
    expect(passed).toBeGreaterThan(3)
    expect(longest).toBeLessThan(2)
    expect(nearest).toBeGreaterThan(footprint.halfWidth - 0.2)
    expect(soonest).toBeGreaterThan(1.5)
    expect(car.hits).toBe(0)
  },
)

test('parked cars share the traffic batch and stay put with moving traffic off', async () => {
  const { world, traffic } = await running({ traffic: 'off' })
  const car = parkedCars(world, 0, 30_000).find((spot) => spot.kind === 'layby')
  if (!car) throw new Error('No car was parked')
  const player = driver(world, car.s - 60, 0)
  traffic.update(view(world, player, 1 / 30), true)
  expect(traffic.group.visible).toBe(true)
  expect(traffic.cars.length).toBe(0)
  expect(traffic.parked).toContain(car)
  const batch = traffic.batch
  if (!batch) throw new Error('Traffic did not load')
  const first = (trafficLayout.capacity + traffic.parked.indexOf(car)) * trafficLayout.parts
  expect(batch.getVisibleAt(first)).toBe(true)
  const matrix = new THREE.Matrix4()
  batch.getMatrixAt(first, matrix)
  expect(matrix.elements[12]).toBeCloseTo(car.x, 3)
  expect(Math.round(player.s) - matrix.elements[14]).toBeCloseTo(car.s, 2)
  expect([...traffic.parkedNear(car.s)].length).toBe(3)
  const quiet = await running({ traffic: 'off', life: 'none' })
  quiet.traffic.update(view(quiet.world, player, 1 / 30), true)
  expect(quiet.traffic.group.visible).toBe(false)
})

test('an oncoming car at night casts its low beams ahead of it, down its own lane', async () => {
  const { world, traffic } = await running()
  const s = 900
  const player = driver(world, s, 0)
  const night = { ...view(world, player, 0), dim: 1, forced: true }
  traffic.update(night, true)
  for (const car of [...traffic.cars]) car.s = -1e6
  traffic.update({ ...night, dt: 1 / 30 }, true)
  const car = traffic.spawn(s + 60, -1, 0, false)
  if (!car) throw new Error('no room for a car')
  traffic.update({ ...night, dt: 1 / 30 }, true)
  const [beam] = traffic.beams
  if (!beam) throw new Error('no beam')
  expect(beam.level).toBeGreaterThan(0.9)
  traffic.group.updateMatrixWorld(true)
  const place = beam.position.clone().applyMatrix4(traffic.group.matrixWorld)
  const aim = beam.aim.clone().transformDirection(traffic.group.matrixWorld)
  expect(Math.abs(-place.z - (s + 60))).toBeLessThan(4)
  expect(aim.z).toBeGreaterThan(0.8)
  traffic.update({ ...night, dim: 0, forced: false, dt: 1 / 30 }, true)
  expect(traffic.beams[0]?.level ?? 0).toBeGreaterThan(0.5)
  for (let frame = 0; frame < 8; frame++)
    traffic.update({ ...night, dim: 0, forced: false, dt: 1 / 30 }, true)
  expect(traffic.beams.every((each) => each.level === 0)).toBe(true)
})

test('as light falls the oncoming drivers switch on one by one, some late and a few only at full dark', async () => {
  const { traffic } = await running()
  const thresholds: number[] = []
  for (let index = 0; index < 24; index++) {
    const car = traffic.spawn(1200 + index * 40, index % 2 ? 1 : -1, 0, false)
    if (car) thresholds.push(car.lampAt)
  }
  expect(thresholds.length).toBeGreaterThan(12)
  expect(new Set(thresholds.map((value) => value.toFixed(2))).size).toBeGreaterThan(
    thresholds.length / 2,
  )
  expect(Math.min(...thresholds)).toBeLessThan(0.45)
  expect(Math.max(...thresholds)).toBeGreaterThan(0.6)
})

test('a change of detail blends in, even while time stands still, and never starts with a blend', () => {
  const detail = freshDetail()
  stepDetail(detail, 60, 1 / 60)
  expect(detail).toEqual({ level: 1, from: -1, blend: 1 })
  stepDetail(detail, 20, 1 / 60)
  expect(detail).toEqual({ level: 0, from: 1, blend: 0 })
  let frames = 0
  let last = 0
  while (detail.blend < 1 && frames < 200) {
    stepDetail(detail, 20, frames < 5 ? 0 : 1 / 60)
    expect(detail.blend).toBeGreaterThan(last)
    expect(detail.blend - last).toBeLessThan(0.06)
    last = detail.blend
    frames++
  }
  expect(frames).toBeGreaterThan(15)
  expect(frames).toBeLessThan(30)
})

test('a blending car draws both bodies inside the one batch, then hides the old one', async () => {
  const { world, traffic } = await running({ life: 'none' })
  const s = 900
  const player = driver(world, s, 0)
  traffic.update(view(world, player, 0), true)
  for (const car of [...traffic.cars]) car.s = -1e6
  traffic.update(view(world, player, 1 / 60), true)
  const car = traffic.spawn(s + 60, 1, 0, false)
  const batch = traffic.batch
  if (!car || !batch) throw new Error('no room for a car')
  Reflect.set(traffic, 'stream', () => {})
  Reflect.set(traffic, 'drive', () => {})
  Reflect.set(traffic, 'retire', () => {})
  const { parts, capacity } = trafficLayout
  const ghost = (capacity + parkedLayout.capacity) * parts
  traffic.update(view(world, player, 1 / 60), true)
  expect(batch.getVisibleAt(ghost)).toBe(false)
  const near = driver(world, s + 45, 0)
  traffic.update(view(world, near, 1 / 60), true)
  expect(car.detail.blend).toBe(0)
  expect(batch.getVisibleAt(ghost)).toBe(true)
  expect(batch.getGeometryIdAt(ghost)).not.toBe(batch.getGeometryIdAt(car.slot * parts))
  const meshes = traffic.group.children.length
  for (let frame = 0; frame < 30; frame++) traffic.update(view(world, near, 1 / 60), true)
  expect(car.detail.blend).toBe(1)
  for (let item = 0; item < parts; item++) expect(batch.getVisibleAt(ghost + item)).toBe(false)
  expect(traffic.group.children.length).toBe(meshes)
  expect(meshes).toBe(3)
})

test('hazards flash both sides after a crash and a signal flashes one side', () => {
  const seen = { hazard: new Set<string>(), right: new Set<string>(), none: new Set<string>() }
  for (let clock = 0; clock < 2; clock += 0.05) {
    const sides = (car: { stall: number; signal: number }) => {
      const { left, right } = blinkers(car, clock)
      return `${left}${right}`
    }
    seen.hazard.add(sides({ stall: 2, signal: 0 }))
    seen.right.add(sides({ stall: 0, signal: 1 }))
    seen.none.add(sides({ stall: 0, signal: 0 }))
  }
  expect([...seen.hazard].sort()).toEqual(['00', '11'])
  expect([...seen.right].sort()).toEqual(['00', '01'])
  expect([...seen.none]).toEqual(['00'])
  expect(wheelBlur(0)).toBe(0)
  expect(wheelBlur(30)).toBe(1)
})

test.each([true, false])(
  'a car that pulls over for a follower signals toward its own kerb, left side %p',
  async (rightHandDrive) => {
    const { world, traffic } = await running({ life: 'none', rightHandDrive })
    Reflect.set(traffic, 'stream', () => {})
    const s = 900
    traffic.update(view(world, driver(world, s, 0), 0), true)
    for (const car of [...traffic.cars]) car.s = -1e6
    traffic.update(view(world, driver(world, s, 0), 1 / 30), true)
    const car = traffic.spawn(s + 20, 1, 15, false)
    if (!car) throw new Error('no room for a car')
    const signals = new Set<number>()
    for (let step = 0; step < 30 * 14; step++) {
      const player = driver(world, car.s - 14, car.speed)
      traffic.update(view(world, player, 1 / 30, step / 30), true)
      if (car.tailing <= trafficLayout.courtesy.follow) expect(car.signal).toBe(0)
      signals.add(car.signal)
    }
    expect([...signals].filter((side) => side !== 0)).toEqual([rightHandDrive ? -1 : 1])
    expect(car.signal).toBe(0)
  },
)

test('braking lights the brake lamps and dips the nose, bends lean the body outward', async () => {
  const { world, traffic } = await running({ life: 'none', roadMode: 'winding' })
  Reflect.set(traffic, 'stream', () => {})
  const s = 900
  const player = driver(world, s, 0)
  traffic.update(view(world, player, 0), true)
  for (const car of [...traffic.cars]) car.s = -1e6
  traffic.update(view(world, player, 1 / 30), true)
  const car = traffic.spawn(s + 60, 1, 18, false)
  if (!car) throw new Error('no room for a car')
  car.stall = 2
  for (let step = 0; step < 15; step++) traffic.update(view(world, player, 1 / 30), true)
  expect(car.brake).toBeGreaterThan(0.9)
  expect(car.pitch).toBeLessThan(-0.02)
  car.stall = 0
  let bends = 0
  for (let step = 0; step < 30 * 40; step++) {
    traffic.update(view(world, driver(world, car.s - 80, 0), 1 / 30), true)
    const bend = signedCurvature(world, car.s)
    if (car.speed * car.speed * Math.abs(bend) < 1.2) continue
    const steady = [-8, -4].every(
      (back) => Math.abs(signedCurvature(world, car.s + back) - bend) < Math.abs(bend) * 0.2,
    )
    if (!steady) continue
    bends++
    expect(Math.sign(car.roll)).toBe(-Math.sign(bend))
    expect(Math.sign(car.steer)).toBe(Math.sign(bend))
  }
  expect(bends).toBeGreaterThan(5)
})

test('by day no lamp glow is drawn or sent, at night every lit lamp has one', async () => {
  const { world, traffic } = await running()
  const player = driver(world, 900, 0)
  const day = { ...view(world, player, 0), dim: 0, forced: false }
  traffic.update(day, true)
  for (const car of traffic.cars) car.brake = 0
  traffic.update(day, true)
  const points = traffic.group.children.find((child) => child instanceof THREE.Points)
  if (!(points instanceof THREE.Points)) throw new Error('Traffic did not load')
  const { geometry } = points
  expect(traffic.cars.length).toBeGreaterThan(0)
  expect(geometry.drawRange.count).toBe(0)
  const glow = geometry.getAttribute('position') as THREE.BufferAttribute
  const sent = glow.version
  traffic.update(day, true)
  expect(glow.version).toBe(sent)
  const night = { ...day, dim: 1, forced: true, dt: 1 }
  for (let step = 0; step < 4; step++) traffic.update(night, true)
  expect(geometry.drawRange.count).toBeGreaterThanOrEqual(traffic.cars.length * 4)
  const level = geometry.getAttribute('level')
  for (let index = 0; index < geometry.drawRange.count; index++)
    expect(level.getX(index)).toBeGreaterThan(0)
})

test('a still road sends none of the lists of the traffic bodies again', async () => {
  const { world, traffic } = await running()
  const day = { ...view(world, driver(world, 900, 0), 0), dim: 0, forced: false }
  traffic.update(day, true)
  for (const car of traffic.cars) car.brake = 0
  traffic.update(day, true)
  const { batch } = traffic
  if (!batch) throw new Error('Traffic did not load')
  const versions = () => batch.lists.map((list) => list?.version)
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 2000)
  batch.arrange(camera)
  const held = versions()
  traffic.update(day, true)
  batch.arrange(camera)
  expect(versions()).toEqual(held)
})

test('nothing of the traffic is drawn while no car is in view, and no visible car is missed', async () => {
  const { world, traffic } = await running()
  const player = driver(world, 900, 0)
  const day = view(world, player, 0)
  traffic.update({ ...day, dim: 1, forced: true }, true)
  const { batch, group } = traffic
  if (!batch) throw new Error('Traffic did not load')
  group.updateMatrixWorld(true)
  const looks = group.children.filter((child) => child !== batch)
  const camera = new THREE.PerspectiveCamera(40, 1.7, 0.1, 2000)
  const lens = new THREE.Matrix4()
  const frustum = new THREE.Frustum()
  const box = new THREE.Box3()
  const pose = new THREE.Matrix4()
  for (const { parts } of traffic.shapes)
    for (const part of [parts[0], parts[2], parts[4], parts[5]]) {
      batch.getBoundingBoxAt(part, box)
      const corner = box.max.max(box.min.negate())
      expect(corner.length()).toBeLessThan(trafficSpot.reach)
    }
  const tally = { seen: 0, empty: 0 }
  for (let turn = 0; turn < 72; turn++) {
    camera.position.copy(day.eye)
    camera.rotation.set(0, (turn / 36) * Math.PI, 0)
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    let bodies = 0
    for (let id = 0; id < batch.instanceCount; id++) {
      if (!batch.getVisibleAt(id)) continue
      batch.getBoundingBoxAt(batch.getGeometryIdAt(id), box)
      box.applyMatrix4(batch.getMatrixAt(id, pose)).applyMatrix4(batch.matrixWorld)
      if (frustum.intersectsBox(box)) bodies++
    }
    if (bodies) tally.seen++
    for (const object of [batch, ...looks]) {
      const drawn = object.intersectsFrustum(frustum)
      if (bodies) expect(drawn).toBe(true)
      else if (!drawn) tally.empty++
    }
  }
  expect(tally.seen).toBeGreaterThan(5)
  expect(tally.empty).toBeGreaterThan(20)
})
