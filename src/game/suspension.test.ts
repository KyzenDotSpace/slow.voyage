import { expect, test } from 'bun:test'
import { terrainBounds } from './collision'
import { type ChassisPose, Suspension } from './suspension'
import { vehicleMetrics } from './vehicles'
import { defaults, type Vehicle, vehicles, World } from './world'

class TestWorld extends World {
  elevation = (_x: number, _s: number) => 0
  paved = true
  override surface(x: number, s: number) {
    return {
      height: this.elevation(x, s),
      onRoad: this.paved,
      sand: false,
      slopeX: (this.elevation(x + 0.2, s) - this.elevation(x - 0.2, s)) / 0.4,
      slopeS: (this.elevation(x, s + 0.2) - this.elevation(x, s - 0.2)) / 0.4,
    }
  }
}

function fixture(vehicle: Vehicle = 'touring') {
  const world = new TestWorld({ ...defaults, vehicle })
  const suspension = new Suspension(world)
  const pose: ChassisPose = {
    x: 0,
    s: 0,
    y: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    verticalSpeed: 0,
    pitchRate: 0,
    rollRate: 0,
    speed: 0,
    lateralSpeed: 0,
    yawRate: 0,
    steering: 0,
  }
  suspension.reset(pose)
  return { world, suspension, pose }
}

test.each(vehicles)('%s suspension supports its weight without resting drift', (vehicle) => {
  const { suspension, pose } = fixture(vehicle)
  for (let i = 0; i < 120 * 6; i++) suspension.update(1 / 120, pose, 0, 0, false)
  expect(Math.abs(pose.y) + Math.abs(pose.pitch) + Math.abs(pose.roll)).toBeLessThan(1e-8)
  expect(suspension.wheels.every((wheel) => wheel.contact)).toBe(true)
  const totalLoad = suspension.wheels.reduce((sum, wheel) => sum + wheel.load, 0)
  expect(totalLoad).toBeCloseTo(vehicleMetrics[vehicle].mass * 9.81, 4)
})

test('a bump under one front wheel compresses that corner and tilts the chassis', () => {
  const { world, suspension, pose } = fixture()
  world.elevation = (x, s) => (x > 0 && s > 0 ? 0.05 : 0)
  suspension.update(1 / 120, pose, 0, 0, false)
  const front = suspension.wheels.filter((wheel) => wheel.front)
  const left = front.find((wheel) => wheel.localX < 0)
  const right = front.find((wheel) => wheel.localX > 0)
  expect(right?.load).toBeGreaterThan(left?.load ?? Infinity)
  expect(right?.compression).toBeGreaterThan(left?.compression ?? Infinity)
  expect(pose.pitch).toBeGreaterThan(0)
  expect(pose.roll).toBeGreaterThan(0)
  expect(suspension.wheels.every((wheel) => Math.abs(wheel.offset) <= 0.07)).toBe(true)
})

test('airborne wheels lose load and the chassis falls, lands, and settles', () => {
  const { suspension, pose } = fixture()
  pose.y = 2
  for (let i = 0; i < 24; i++) suspension.update(1 / 120, pose, 0, 0, false)
  expect(suspension.wheels.every((wheel) => !wheel.contact && wheel.load === 0)).toBe(true)
  expect(pose.verticalSpeed).toBeCloseTo(-9.81 * 0.2, 5)
  expect(pose.y).toBeGreaterThan(1.79)
  expect(pose.y).toBeLessThan(1.81)
  for (let i = 0; i < 120 * 4; i++) suspension.update(1 / 120, pose, 0, 0, false)
  expect(suspension.wheels.every((wheel) => wheel.contact && wheel.load > 0)).toBe(true)
  expect(Math.abs(pose.y)).toBeLessThan(0.001)
  expect(Math.abs(pose.verticalSpeed)).toBeLessThan(0.001)
})

test('longitudinal acceleration transfers weight to the rear axle', () => {
  const { suspension, pose } = fixture()
  for (let i = 0; i < 120 * 4; i++) suspension.update(1 / 120, pose, 3, 0, false)
  const frontLoad = suspension.wheels
    .filter((wheel) => wheel.front)
    .reduce((sum, wheel) => sum + wheel.load, 0)
  const rearLoad = suspension.wheels
    .filter((wheel) => !wheel.front)
    .reduce((sum, wheel) => sum + wheel.load, 0)
  const metrics = vehicleMetrics.touring
  const transfer = (metrics.mass * 3 * metrics.centerOfMassHeight) / metrics.wheelbase
  expect(rearLoad - frontLoad).toBeCloseTo(transfer * 2, 0)
  expect(pose.pitch).toBeGreaterThan(0)
})

test('front wheels steer independently and the outside wheel travels farther', () => {
  const { suspension, pose } = fixture()
  pose.speed = 5
  pose.steering = 0.4
  pose.yawRate = (pose.speed / vehicleMetrics.touring.wheelbase) * Math.tan(pose.steering)
  suspension.update(1 / 120, pose, 0, 0, false)
  const left = suspension.wheels.find((wheel) => wheel.front && wheel.localX < 0)
  const right = suspension.wheels.find((wheel) => wheel.front && wheel.localX > 0)
  expect(left?.steering).toBeGreaterThan(right?.steering ?? Infinity)
  expect(Math.abs(right?.rotation ?? 0)).toBeGreaterThan(Math.abs(left?.rotation ?? 0))
})

test('a tilted car beside a cliff never takes ground above its wheels for its support', () => {
  const { world, suspension, pose } = fixture('supercar')
  world.paved = false
  world.elevation = (_x, s) => 95 + 27 * Math.min(1, Math.max(0, (-6 - s) / 3))
  pose.y = 107
  pose.yaw = Math.PI / 2
  for (let roll = -1.4; roll <= 1.4; roll += 0.02) {
    pose.roll = roll
    suspension.sample(pose, 1 / 60)
    for (const wheel of suspension.wheels)
      expect(wheel.ground).toBeLessThan(suspension.mountHeight(pose, wheel) + 0.5)
  }
})

test('a wheel sunk in a slope along its own axis is lifted out, not carried up the slope', () => {
  const { world, suspension, pose } = fixture()
  world.paved = false
  world.elevation = (x) => 2 * x
  for (let roll = -1.2; roll <= 1.2; roll += 0.02) {
    pose.roll = roll
    suspension.sample(pose, 1 / 60)
    for (const wheel of suspension.wheels)
      expect(wheel.ground).toBeLessThan(suspension.mountHeight(pose, wheel) + 3)
  }
})

test('a wheel at the foot of a cliff is not thrown up by the wall beside it', () => {
  const { world, suspension, pose } = fixture()
  world.elevation = (x) => (x > 0.98 ? 9 : 0)
  pose.yaw = -0.3
  pose.speed = 12
  suspension.update(1 / 60, pose, 0, 0, false)
  expect(pose.verticalSpeed).toBeLessThan(terrainBounds.steep * pose.speed)
})

test('a car that meets a steep bank pays for the climb with its speed', () => {
  for (const yaw of [0, 0.6]) {
    const { world, suspension, pose } = fixture()
    world.paved = false
    world.elevation = (_x, s) => 0.7 * Math.max(0, s - 3)
    suspension.reset(pose)
    pose.yaw = yaw
    pose.speed = 20
    let climbed = 0
    for (let step = 0; step < 120; step++) {
      suspension.update(1 / 120, pose, 0, 0, false)
      pose.x += (Math.cos(yaw) * pose.lateralSpeed - Math.sin(yaw) * pose.speed) / 120
      pose.s += (Math.sin(yaw) * pose.lateralSpeed + Math.cos(yaw) * pose.speed) / 120
      climbed = Math.max(climbed, pose.verticalSpeed)
      expect(Math.hypot(pose.speed, pose.lateralSpeed, pose.verticalSpeed)).toBeLessThan(20.1)
    }
    expect(climbed).toBeGreaterThan(3)
  }
})

test('on the road a car that bottoms out keeps its speed and its line', () => {
  const { world, suspension, pose } = fixture()
  world.elevation = (_x, s) => 0.12 * Math.max(0, s - 3)
  suspension.reset(pose)
  pose.yaw = 0.3
  pose.speed = 40
  let climbed = 0
  for (let step = 0; step < 120; step++) {
    suspension.update(1 / 120, pose, 0, 0, false)
    pose.x -= (Math.sin(pose.yaw) * pose.speed) / 120
    pose.s += (Math.cos(pose.yaw) * pose.speed) / 120
    climbed = Math.max(climbed, pose.verticalSpeed)
    expect(pose.speed).toBe(40)
    expect(pose.lateralSpeed).toBe(0)
  }
  expect(climbed).toBeGreaterThan(3)
})

test('off the road a car pays only for the lift its springs cannot take up', () => {
  const climbAt = (speed: number) => {
    const { world, suspension, pose } = fixture()
    world.paved = false
    world.elevation = (_x, s) => 0.7 * Math.max(0, s - 3)
    suspension.reset(pose)
    pose.speed = speed
    let slowest = speed
    for (let step = 0; step < 240; step++) {
      suspension.update(1 / 120, pose, 0, 0, false)
      pose.s += pose.speed / 120
      slowest = Math.min(slowest, pose.speed)
    }
    expect(pose.s).toBeGreaterThan(3)
    return slowest
  }
  expect(climbAt(1.6)).toBe(1.6)
  expect(climbAt(12)).toBeLessThan(11)
})
