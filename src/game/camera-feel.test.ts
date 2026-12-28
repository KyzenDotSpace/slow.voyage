import { expect, test } from 'bun:test'
import * as THREE from 'three'
import {
  cameraFeel,
  cameraReach,
  cameraRush,
  cameraSway,
  chaseDrop,
  chaseFraming,
  chaseStance,
  DrivingCamera,
  grainStrength,
  poise,
  RoadGrain,
  RoadShake,
  roadGrain,
  roadShake,
} from './camera'
import { neutralInput } from './controls'
import { crossingsIn, insideBore } from './crossings'
import { createVehicleModel } from './model'
import { CarPhysics } from './physics'
import type { RoadWear } from './road-condition'
import { type CameraMode, defaults, vehicles, World } from './world'

function roll(camera: THREE.PerspectiveCamera) {
  return new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').z
}

function drive(motion: number, turning: number, braking = 0) {
  const world = new World({ ...defaults })
  const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 3000)
  const view = new DrivingCamera(camera)
  view.motion = motion
  const road = world.road(200)
  const subject = { x: road.x, y: road.y, s: 200, yaw: road.yaw, speed: 30 }
  let steepest = 0
  let widest = 0
  for (let step = 0; step < 90; step++) {
    subject.yaw += (turning * 1) / 60
    subject.speed = Math.max(5, subject.speed - (braking * 1) / 60)
    subject.s += (subject.speed * Math.cos(subject.yaw)) / 60
    subject.x -= (subject.speed * Math.sin(subject.yaw)) / 60
    view.update(subject, world, 'cockpit', 1 / 60)
    steepest = Math.max(steepest, Math.abs(roll(camera)))
    widest = Math.max(widest, camera.fov)
  }
  return { steepest, widest }
}

test('the view leans in a bend and stays level on the straight', () => {
  expect(drive(1, 0.5).steepest).toBeGreaterThan(0.01)
  expect(drive(1, 0.5).steepest).toBeLessThanOrEqual(cameraFeel.leanLimit + 0.005)
  expect(drive(1, 0).steepest).toBeLessThan(0.003)
})

test('steady camera motion removes the lean and narrows the speed widening', () => {
  expect(drive(0, 0.5).steepest).toBeLessThan(1e-6)
  expect(drive(0, 0).widest).toBeLessThan(drive(1, 0).widest)
})

function tilt(camera: THREE.PerspectiveCamera) {
  return new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').x
}

function surge(speed: number, push: number, boosting = false) {
  const world = new World({ ...defaults, roadMode: 'straight' })
  const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 3000)
  const view = new DrivingCamera(camera)
  const road = world.road(200)
  const subject = { x: road.x, y: road.y, s: 200, yaw: road.yaw, speed, boosting }
  for (let step = 0; step < 120; step++) view.update(subject, world, 'chase', 1 / 60)
  const level = tilt(camera)
  let swing = 0
  let widest = camera.fov
  let narrowest = camera.fov
  for (let step = 0; step < 240; step++) {
    subject.speed += ((Math.floor(step / 30) % 2 ? -push : push) * 1) / 60
    view.update(subject, world, 'chase', 1 / 60)
    swing = Math.max(swing, Math.abs(tilt(camera) - level))
    widest = Math.max(widest, camera.fov)
    narrowest = Math.min(narrowest, camera.fov)
  }
  return {
    swing,
    pump: widest - narrowest,
    fov: camera.fov,
    back: camera.position.distanceTo(view.target),
  }
}

test('the view still tips under a hard push at town speed', () => {
  expect(surge(15, 10).swing).toBeGreaterThan(0.01)
  expect(surge(15, 10).swing).toBeLessThanOrEqual(cameraFeel.diveLimit + 0.005)
})

test('at speed the same pushes barely move the view', () => {
  expect(surge(110, 10).swing).toBeLessThan(0.006)
  expect(surge(110, 10).swing).toBeLessThan(surge(15, 10).swing / 3)
})

test('the view keeps its full feel through town speeds and a fifth of it when fast', () => {
  expect(poise(0)).toBe(1)
  expect(poise(cameraFeel.poiseFrom)).toBe(1)
  expect(poise(cameraFeel.poiseFrom + cameraFeel.poiseSpan)).toBeCloseTo(cameraFeel.poiseShare, 10)
  expect(poise(-200)).toBeCloseTo(cameraFeel.poiseShare, 10)
  expect(poise(45)).toBeLessThan(poise(35))
})

test('boost opens the view gently, less so when fast, and lets it close slowly', () => {
  const opened = (speed: number) => surge(speed, 0, true).fov - surge(speed, 0).fov
  expect(cameraRush.fall).toBeLessThan(cameraRush.rise)
  expect(opened(15)).toBeGreaterThan(2)
  expect(opened(15)).toBeLessThanOrEqual(cameraRush.fov + 0.01)
  expect(opened(110)).toBeLessThan(opened(15) * 0.6)
  expect(opened(110)).toBeGreaterThan(1)
})

test('the chase camera stops falling back once the car is very fast', () => {
  expect(surge(cameraReach.fastest * 2, 0).back).toBeCloseTo(surge(cameraReach.fastest, 0).back, 6)
  expect(surge(cameraReach.fastest, 0).back).toBeGreaterThan(surge(20, 0).back)
})

function jolted(wear: number, offroad = false, motion = 1) {
  const shake = new RoadShake()
  let peak = 0
  let total = 0
  for (let step = 0; step < 240; step++) {
    const time = step / 60
    shake.update(
      {
        x: 0,
        y: 0,
        s: 0,
        yaw: 0,
        speed: 25,
        verticalSpeed: Math.sin(time * 70) * 0.12 + time * 0.3,
        pitchRate: Math.sin(time * 55 + 1) * 0.2,
        rollRate: Math.sin(time * 61 + 2) * 0.15,
        offroad,
      },
      1 / 60,
      wear * motion,
    )
    if (step > 60) {
      peak = Math.max(peak, Math.abs(shake.pitch), Math.abs(shake.roll))
      total += Math.abs(shake.pitch)
    }
  }
  return { peak, total }
}

test('the road shakes the view a few milliradians, more on broken tarmac and off the road', () => {
  const worn = jolted(roadShake.wear.worn)
  expect(worn.peak).toBeGreaterThan(0.0015)
  expect(worn.peak).toBeLessThanOrEqual(roadShake.limit + 1e-9)
  expect(jolted(roadShake.wear.broken).total).toBeGreaterThan(worn.total)
  expect(jolted(roadShake.wear.fresh).total).toBeLessThan(worn.total)
  expect(jolted(roadShake.wear.worn, true).total).toBeGreaterThan(worn.total)
  expect(jolted(roadShake.wear.worn, false, 0).peak).toBe(0)
})

test('a smooth climb or steady roll leaves no shake behind', () => {
  const shake = new RoadShake()
  for (let step = 0; step < 240; step++)
    shake.update(
      { x: 0, y: 0, s: 0, yaw: 0, speed: 25, verticalSpeed: 1.2, pitchRate: 0.05, rollRate: 0.02 },
      1 / 60,
      1,
    )
  expect(Math.abs(shake.pitch)).toBeLessThan(1e-5)
  expect(Math.abs(shake.roll)).toBeLessThan(1e-5)
})

const kmh = (value: number) => value / 3.6
const milliradian = 0.001

function level() {
  const world = new World({ ...defaults })
  world.road = () => ({ x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 })
  world.surface = () => ({ height: 0, slopeX: 0, slopeS: 0, onRoad: true, sand: false })
  return world
}

function buzz(speed: number, ground: 'tarmac' | 'dirt', wear: RoadWear = 'fresh', rate = 60) {
  const grain = new RoadGrain()
  const subject = { x: 0, y: 0, s: 0, yaw: 0, speed, offroad: ground === 'dirt' }
  let peak = 0
  let beats = 0
  let last = 0
  for (let step = 0; step < rate * 4; step++) {
    grain.update(subject, 1 / rate, roadShake.wear[wear])
    peak = Math.max(peak, Math.abs(grain.pitch), Math.abs(grain.roll))
    if (Math.sign(grain.pitch) !== Math.sign(last)) beats++
    last = grain.pitch
  }
  return { peak, beats: beats / 8 }
}

test.each([
  ['tarmac', 'fresh', 60, 0, 0.1],
  ['tarmac', 'fresh', 130, 0, 0.1],
  ['tarmac', 'fresh', 200, 0, 0.1],
  ['tarmac', 'worn', 200, 0.12, 0.25],
  ['tarmac', 'broken', 60, 0.2, 0.5],
  ['tarmac', 'broken', 200, 0.45, 0.65],
  ['dirt', 'worn', 60, 0.45, 0.8],
  ['dirt', 'worn', 130, 0.8, 1.1],
  ['dirt', 'worn', 200, 1, 1.2],
] as const)(
  '%s, %s, at %i km/h shakes the view by a set amount',
  (ground, wear, speed, least, most) => {
    const { peak } = buzz(kmh(speed), ground, wear)
    expect(peak).toBeGreaterThan(least * milliradian)
    expect(peak).toBeLessThan(most * milliradian)
  },
)

test('road shake grows with speed, never passes its ceiling and rises from fresh tarmac to dirt', () => {
  let last = 0
  for (let speed = 0; speed <= 600; speed += 10) {
    const fresh = grainStrength(kmh(speed), 1, 0, roadShake.wear.fresh)
    const worn = grainStrength(kmh(speed), 1, 0, roadShake.wear.worn)
    const broken = grainStrength(kmh(speed), 1, 0, roadShake.wear.broken)
    const dirt = grainStrength(kmh(speed), 0, 1, roadShake.wear.worn)
    expect(dirt).toBeGreaterThanOrEqual(last)
    expect(dirt).toBeLessThanOrEqual(roadGrain.dirt)
    expect(grainStrength(-kmh(speed), 0, 1, 1)).toBe(dirt)
    if (speed) {
      expect(fresh).toBeLessThan(worn * 0.5)
      expect(worn).toBeLessThan(broken * 0.5)
      expect(broken).toBeLessThan(dirt * 0.6)
      expect(fresh).toBeLessThan(dirt * 0.06)
    }
    last = dirt
  }
})

test('the shake seen at sixty frames a second keeps growing from 60 to 130 to 200 km/h', () => {
  for (const [ground, wear] of [
    ['tarmac', 'fresh'],
    ['tarmac', 'worn'],
    ['tarmac', 'broken'],
    ['dirt', 'worn'],
  ] as const) {
    const [slow = 0, quick = 0, fast = 0] = [60, 130, 200].map(
      (speed) => buzz(kmh(speed), ground, wear).peak,
    )
    expect(quick).toBeGreaterThan(slow * 1.2)
    expect(fast).toBeGreaterThan(quick * 1.05)
  }
})

test('the road shake is quick, stays under what a sixty hertz picture can show and is alike at any frame rate', () => {
  for (const speed of [60, 130, 200, 400]) {
    const { beats } = buzz(kmh(speed), 'dirt')
    expect(beats).toBeGreaterThan(6)
    expect(beats).toBeLessThan(24)
  }
  expect(roadGrain.fastest * roadGrain.second).toBeLessThan(24)
  expect(buzz(kmh(130), 'dirt', 'worn', 144).peak).toBeCloseTo(
    buzz(kmh(130), 'dirt', 'worn', 60).peak,
    4,
  )
})

test('wheels in the air feel no road and two wheels on the verge feel half of it', () => {
  const settle = (wheels: { contact: boolean; onRoad: boolean }[]) => {
    const grain = new RoadGrain()
    let peak = 0
    for (let step = 0; step < 240; step++) {
      grain.update(
        { x: 0, y: 0, s: 0, yaw: 0, speed: 40, offroad: true, suspension: { wheels } },
        1 / 60,
        roadShake.wear.fresh,
      )
      peak = Math.max(peak, Math.abs(grain.pitch))
    }
    return peak
  }
  const dirt = { contact: true, onRoad: false }
  const road = { contact: true, onRoad: true }
  const air = { contact: false, onRoad: false }
  expect(settle([air, air, air, air])).toBe(0)
  const all = settle([dirt, dirt, dirt, dirt])
  expect(settle([dirt, dirt, road, road]) / all).toBeGreaterThan(0.45)
  expect(settle([dirt, dirt, road, road]) / all).toBeLessThan(0.6)
})

test.each(['chase', 'cockpit', 'bonnet', 'door', 'cinematic'] as const)(
  'the %s view is perfectly still when the car stands on dirt, even after a fast run',
  (mode) => {
    const world = level()
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
    const view = new DrivingCamera(camera)
    const subject = { x: 0, y: 0, s: 0, yaw: 0, speed: 0, offroad: true }
    for (let step = 0; step < 5; step++) view.update(subject, world, mode, 1 / 60)
    const parked = camera.quaternion.clone()
    for (let step = 0; step < 60; step++) {
      view.update(subject, world, mode, 1 / 60)
      expect(camera.quaternion.angleTo(parked)).toBeLessThan(1e-7)
    }
    subject.speed = kmh(200)
    for (let step = 0; step < 120; step++) view.update(subject, world, mode, 1 / 60)
    subject.speed = 0
    for (let step = 0; step < 360; step++) view.update(subject, world, mode, 1 / 60)
    const held = camera.quaternion.clone()
    const spot = camera.position.clone()
    for (let step = 0; step < 60; step++) {
      view.update(subject, world, mode, 1 / 60)
      expect(camera.quaternion.angleTo(held)).toBeLessThan(1e-7)
      expect(camera.position.distanceTo(spot)).toBeLessThan(1e-5)
    }
  },
)

test.each(['desert', 'highlands'] as const)(
  'on real %s ground the whole shake stays inside its ceiling on tarmac and dirt',
  (landscape) => {
    for (const [offset, most] of [
      [0, roadShake.limit * 0.25],
      [13, roadShake.limit * roadShake.offroad],
    ] as const)
      for (const speed of [60, 130, 200]) {
        const world = new World({ ...defaults, landscape, roadMode: 'calm' })
        const car = new CarPhysics(world)
        const view = new DrivingCamera(new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600))
        car.reset(600, offset)
        for (let step = 0; step < 240; step++) {
          const road = world.road(car.s)
          const across = (car.x - road.x) * Math.cos(road.yaw) - offset
          car.speed = kmh(speed)
          car.yaw += (road.yaw + across * 0.02 - car.yaw) * 0.05
          car.update(
            1 / 60,
            {
              throttle: 0.3,
              brake: 0,
              steer: 0,
              handbrake: false,
              boost: false,
              steeringSource: 'analog',
              regenBrake: 0,
            },
            world.settings,
          )
          view.update(car, world, 'chase', 1 / 60)
          if (step < 60) continue
          expect(Math.abs(view.shake.pitch) + Math.abs(view.grain.pitch)).toBeLessThan(
            most + roadGrain.dirt * (offset ? 1 : 0),
          )
        }
      }
  },
)

test('keeping the camera steady leaves no shake, sway, drop or lag in the chase view', () => {
  const run = (offroad: boolean, turning: number) => {
    const world = level()
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
    const view = new DrivingCamera(camera)
    view.motion = 0
    const subject = { x: 0, y: 0, s: 0, yaw: 0, speed: kmh(200), offroad }
    let least = Number.POSITIVE_INFINITY
    let most = Number.NEGATIVE_INFINITY
    for (let step = 0; step < 120; step++) {
      subject.yaw += turning / 60
      view.update(subject, world, 'chase', 1 / 60)
      least = Math.min(least, tilt(camera))
      most = Math.max(most, tilt(camera))
      expect(Math.abs(roll(camera))).toBeLessThan(1e-9)
      expect(camera.position.y).toBeCloseTo(2 * chaseStance.touring.low, 9)
    }
    return most - least
  }
  expect(run(true, 0)).toBeLessThan(1e-9)
  expect(run(true, 0.2)).toBeLessThan(0.002)
})

function chased(speed: number, vehicle = defaults.vehicle) {
  const world = level()
  world.settings.vehicle = vehicle
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
  const view = new DrivingCamera(camera)
  const subject = { x: 0, y: 0, s: 0, yaw: 0, speed }
  for (let step = 0; step < 300; step++) view.update(subject, world, 'chase', 1 / 60)
  return { height: camera.position.y, back: camera.position.z, fov: camera.fov }
}

test.each(vehicles)('the chase camera drops and widens a little behind a fast %s', (vehicle) => {
  const parked = chased(0, vehicle)
  let last = parked
  for (const speed of [60, 130, 200]) {
    const now = chased(kmh(speed), vehicle)
    expect(now.height).toBeLessThan(last.height)
    expect(now.fov).toBeGreaterThan(last.fov - 1e-6)
    last = now
  }
  expect(last.height / parked.height).toBeGreaterThan(0.85)
  expect(last.height / parked.height).toBeLessThan(0.97)
  expect(last.fov - parked.fov).toBeGreaterThan(6)
  expect(last.fov - parked.fov).toBeLessThan(chaseFraming.widening + 1e-3)
  expect(chaseDrop(kmh(20), vehicle)).toBe(0)
  expect(chaseDrop(1000, vehicle)).toBe(chaseStance[vehicle].drop)
})

test.each(vehicles)('the road ahead shows over the roof of the %s at every speed', (vehicle) => {
  const settings = { ...defaults, vehicle }
  const model = createVehicleModel(settings)
  const roof = new THREE.Box3().setFromObject(model.exterior ?? model.group).max.y
  model.dispose()
  const world = level()
  world.settings.vehicle = vehicle
  for (const speed of [0, 60, 130, 200, 300]) {
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
    const view = new DrivingCamera(camera)
    const subject = { x: 0, y: 0, s: 0, yaw: 0, speed: kmh(speed) }
    for (let step = 0; step < 240; step++) view.update(subject, world, 'chase', 1 / 60)
    camera.updateMatrixWorld()
    const top = new THREE.Vector3(0, roof, 0).project(camera).y
    expect(new THREE.Vector3(0, 0, -40).project(camera).y).toBeGreaterThan(top + 0.03)
  }
})

test('the chase camera stays close to a fast car instead of falling far behind', () => {
  expect(chased(kmh(200)).back / chased(0).back).toBeLessThan(1.12)
  expect(chased(kmh(200)).back).toBeGreaterThan(chased(0).back)
})

function lagged(bend: number, crest: number, mode: CameraMode = 'chase') {
  const world = level()
  world.surface = (_x, s) => ({
    height: crest * Math.sin(s / 60),
    slopeX: 0,
    slopeS: 0,
    onRoad: true,
    sand: false,
  })
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
  const view = new DrivingCamera(camera)
  const subject = { x: 0, y: 0, s: 0, yaw: 0, speed: 36 }
  let aside = 0
  let above = Number.NEGATIVE_INFINITY
  let below = Number.POSITIVE_INFINITY
  let quickest = 0
  const before = new THREE.Vector3()
  const offset = new THREE.Vector3()
  for (let step = 0; step < 720; step++) {
    subject.yaw += bend / 60
    subject.x -= (Math.sin(subject.yaw) * subject.speed) / 60
    subject.s += (Math.cos(subject.yaw) * subject.speed) / 60
    subject.y = crest * Math.sin(subject.s / 60)
    view.update(subject, world, mode, 1 / 60)
    camera.updateMatrixWorld()
    offset.set(subject.x, subject.y, -subject.s)
    aside = offset.clone().project(camera).x
    offset.subVectors(camera.position, offset)
    if (step > 120) {
      above = Math.max(above, offset.y)
      below = Math.min(below, offset.y)
      quickest = Math.max(quickest, offset.distanceTo(before))
    }
    before.copy(offset)
  }
  return { aside, above, below, quickest }
}

test('in a bend the car drifts gently toward the inside of the picture and centres again on the straight', () => {
  expect(Math.abs(lagged(0, 0).aside)).toBeLessThan(0.002)
  const left = lagged(0.2, 0).aside
  const right = lagged(-0.2, 0).aside
  expect(left).toBeLessThan(-0.03)
  expect(left).toBeGreaterThan(-0.12)
  expect(right).toBeCloseTo(-left, 2)
})

test('the chase camera floats over a crest and settles into a dip by a bounded, unhurried amount', () => {
  const flat = lagged(0, 0)
  const hilly = lagged(0, 6)
  expect(hilly.above - flat.above).toBeGreaterThan(0.05)
  expect(hilly.above - flat.above).toBeLessThan(cameraSway.riseLimit + 0.05)
  expect(flat.below - hilly.below).toBeGreaterThan(0.03)
  expect(flat.below - hilly.below).toBeLessThan(cameraSway.sinkLimit + 0.05)
  expect(hilly.quickest).toBeLessThan(0.02)
})

function slowTilt(landscape: 'desert' | 'highlands', start: number, offset: number) {
  const settings = { ...defaults, landscape }
  const world = new World(settings)
  const car = new CarPhysics(world)
  car.reset(start)
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
  const view = new DrivingCamera(camera)
  const pitch: number[] = []
  for (let frame = 0; frame < 460; frame++) {
    for (let step = 0; step < 2; step++) {
      car.update(1 / 120, neutralInput, settings)
      const road = world.road(car.s)
      car.x = road.x + offset * Math.cos(road.yaw)
      car.yaw = road.yaw
      car.speed = 200 / 3.6
      car.lateralSpeed = car.yawRate = 0
    }
    view.update(car, world, 'chase', 1 / 60)
    if (frame >= 100)
      pitch.push(new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').x * 1000)
  }
  const mean = pitch.reduce((sum, value) => sum + value, 0) / pitch.length
  return Math.sqrt(pitch.reduce((sum, value) => sum + (value - mean) ** 2, 0) / pitch.length)
}

test.each([
  ['highlands', 3780, 45],
  ['highlands', 2300, -45],
  ['desert', 1300, -80],
] as const)(
  'at 200 km/h over open %s ground at %i the float lifts the view without tipping it more',
  (landscape, start, offset) => {
    const rise = cameraSway.rise
    const floating = slowTilt(landscape, start, offset)
    cameraSway.rise = 0
    const level = slowTilt(landscape, start, offset)
    cameraSway.rise = rise
    expect(floating).toBeLessThan(level * 1.02)
  },
)

function follow(world: World, offset: number, speed: number, from: number, to: number) {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
  const view = new DrivingCamera(camera)
  const { position } = camera
  let height = world.road(from).y
  const seen = { clear: Number.POSITIVE_INFINITY, outside: 0, bored: 0 }
  for (let s = from; s < to; s += speed / 60) {
    const road = world.road(s)
    const x = road.x + Math.cos(road.yaw) * offset
    const along = s + Math.sin(road.yaw) * offset
    height = world.surface(x, along, height).height
    const subject = { x, y: height, s: along, yaw: road.yaw, speed }
    view.update(subject, world, 'chase', 1 / 60)
    const ground = world.surface(position.x, -position.z, height).height
    seen.clear = Math.min(seen.clear, position.y - ground)
    const bore = insideBore(world, position.x, position.y, -position.z, subject)
    if (!bore) continue
    seen.bored++
    seen.outside = Math.max(
      seen.outside,
      Math.hypot(bore.x - position.x, bore.y - position.y, bore.s + position.z),
    )
  }
  return seen
}

test.each(['alpine', 'fjord', 'jungle', 'highlands'] as const)(
  'on real %s roads and verges the chase camera stays above the ground',
  (landscape) => {
    const world = new World({ ...defaults, landscape })
    expect(follow(world, -1.9, 50, 300, 5300).clear).toBeGreaterThan(0.3)
    expect(follow(world, 9, 24, 300, 5300).clear).toBeGreaterThan(0.3)
  },
)

test.each(['alpine', 'jungle'] as const)(
  'the chase camera never leaves a tunnel in the %s through its wall or roof',
  (landscape) => {
    const world = new World({ ...defaults, landscape })
    const tunnels = crossingsIn(world, 0, 60000).filter(({ kind }) => kind === 'tunnel')
    expect(tunnels.length).toBeGreaterThan(0)
    const side = world.roadway.halfWidth - 1
    for (const { start, end } of tunnels.slice(0, 3))
      for (const offset of [-side, side])
        for (const speed of [15, 55]) {
          const { bored, outside } = follow(world, offset, speed, start - 150, end + 20)
          expect(bored).toBeGreaterThan(10)
          expect(outside).toBeLessThan(0.02)
        }
  },
)
