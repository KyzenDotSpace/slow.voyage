import { expect, test } from 'bun:test'
import { hullOf } from './rollover'
import { type ChassisPose, Suspension } from './suspension'
import { vehicleMetrics } from './vehicles'
import { defaults, type Vehicle, vehicles, World } from './world'

class TestWorld extends World {
  elevation = (_x: number, _s: number) => 0
  paved = true
  verge = Number.POSITIVE_INFINITY
  override surface(x: number, s: number) {
    return {
      height: this.elevation(x, s),
      onRoad: this.paved && Math.abs(x) < this.verge,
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

test('a car that leans in the air above folded ground is not moved onto it', () => {
  for (const vehicle of ['pickup', 'supercar', 'hatchback'] as const)
    for (const [height, length] of [
      [1.5, 3],
      [3, 4],
      [6, 8],
    ] as const)
      for (const roll of [-1.09, -0.85, 0.85, 1.09])
        for (const pitch of [-0.5, 0, 0.5])
          for (let place = 0; place < 24; place++) {
            const { world, suspension, pose } = fixture(vehicle)
            world.paved = false
            world.elevation = (x) => height * Math.sin(x / length)
            const y = height + 3
            const yaw = (place % 12) / 2
            Object.assign(pose, { x: place / 2, y, roll, pitch, yaw, verticalSpeed: -1 })
            suspension.update(1 / 120, pose, 0, 0, false)
            expect(pose.y).toBeLessThan(y)
          }
})

test('a car that leans in the air above the road is not moved onto the hills beside it', () => {
  for (const vehicle of ['bus', 'pickup', 'supercar'] as const)
    for (const roll of [-1.2, -0.9, 0.9, 1.2])
      for (const pitch of [-0.4, -0.15, 0.15, 0.4])
        for (const height of [2, 4, 7, 10])
          for (let place = 0; place < 48; place++) {
            const { world, suspension, pose } = fixture(vehicle)
            world.verge = 5
            world.elevation = (x) => Math.min(14, 2 * Math.max(0, Math.abs(x) - 5))
            const yaw = (place % 12) / 2
            const x = Math.floor(place / 12) * 2.5 - 3.75
            const y = height + 8
            Object.assign(pose, { x, y, roll, pitch, yaw, verticalSpeed: -1 })
            suspension.update(1 / 120, pose, 0, 0, false)
            expect(pose.y).toBeLessThan(y)
          }
})

test('a hit on one axle turns the car as well as lifting it', () => {
  for (const side of [1, -1]) {
    const { world, suspension, pose } = fixture()
    world.paved = false
    world.elevation = (_x, s) => 0.6 * Math.max(0, side * s - 1)
    pose.y = 0.1
    pose.speed = side * 12
    suspension.update(1 / 120, pose, 0, 0, false)
    for (let step = 0; step < 6; step++) suspension.update(1 / 120, pose, 0, 0, false)
    expect(pose.verticalSpeed).toBeGreaterThan(0.5)
    expect(pose.verticalSpeed).toBeLessThan(5)
    expect(pose.pitchRate * side).toBeGreaterThan(0.5)
  }
})

test('a wheel that bottoms out on the road leaves the speed of the car alone', () => {
  const { world, suspension, pose } = fixture()
  world.elevation = (_x, s) => 0.2 * Math.max(0, s - 3)
  suspension.reset(pose)
  pose.speed = 30
  let climbed = 0
  for (let step = 0; step < 60; step++) {
    suspension.update(1 / 120, pose, 0, 0, false)
    pose.s += pose.speed / 120
    climbed = Math.max(climbed, pose.verticalSpeed)
    expect(pose.speed).toBe(30)
    expect(pose.lateralSpeed).toBe(0)
  }
  expect(climbed).toBeGreaterThan(5)
})

test('a car that rolls slowly up a bank keeps its speed', () => {
  const { world, suspension, pose } = fixture()
  world.paved = false
  world.elevation = (_x, s) => 0.7 * Math.max(0, s - 1.4)
  suspension.reset(pose)
  pose.speed = 1.2
  let climbed = 0
  for (let step = 0; step < 240; step++) {
    suspension.update(1 / 120, pose, 0, 0, false)
    pose.s += pose.speed / 120
    climbed = Math.max(climbed, pose.verticalSpeed)
    expect(pose.speed).toBe(1.2)
  }
  expect(climbed).toBeGreaterThan(0.3)
})

test('a car that settles while it slides down a bank keeps its speed', () => {
  const { world, suspension, pose } = fixture()
  world.paved = false
  world.elevation = (_x, s) => Math.max(-0.7 * s, -0.4 * s - 0.6)
  suspension.reset(pose)
  pose.speed = 6
  for (let step = 0; step < 90; step++) {
    suspension.update(1 / 120, pose, 0, 0, false)
    pose.s += pose.speed / 120
    expect(pose.speed).toBe(6)
  }
  expect(pose.s).toBeGreaterThan(4)
})

test('a tipped car that rocks back onto its wheels is carried by its body as well', () => {
  for (const vehicle of ['bus', 'roadster', 'pickup', 'touring'] as const)
    for (const side of [1, -1])
      for (const slope of [0.25, 0.35]) {
        const { world, suspension, pose } = fixture(vehicle)
        world.paved = false
        world.elevation = (x) => side * slope * x
        const hull = hullOf(vehicle, null)
        const lowest = () => {
          const across = Math.cos(pose.roll)
          const down = Math.sin(pose.roll)
          const heights = hull.map(
            ({ x, y }) =>
              pose.y + x * down + y * across - world.elevation(pose.x + x * across - y * down, 0),
          )
          return Math.min(...heights)
        }
        Object.assign(pose, { roll: -1.35, y: 0 })
        pose.y -= lowest()
        for (let step = 0; step < 600; step++) {
          if (step < 40) pose.rollRate = 0.4
          suspension.update(1 / 120, pose, 0, 0, false)
          pose.x += pose.lateralSpeed / 120
          pose.s += pose.speed / 120
          expect(lowest()).toBeGreaterThan(-0.06)
        }
      }
})

test('a body corner that sinks into a bank comes back out without a throw', () => {
  for (const vehicle of ['bus', 'pickup', 'touring', 'supercar'] as const)
    for (const roll of [1.6, 2.2, 3.1])
      for (const [sunk, falling] of [
        [0.3, 0],
        [0.02, 5],
      ] as const) {
        const { world, suspension, pose } = fixture(vehicle)
        world.paved = false
        const lowest = () =>
          Math.min(
            ...hullOf(vehicle, null).map(
              ({ x, y }) => pose.y + x * Math.sin(pose.roll) + y * Math.cos(pose.roll),
            ),
          )
        Object.assign(pose, { roll, y: 0, verticalSpeed: -falling })
        pose.y = -lowest() - sunk
        let rising = 0
        for (let step = 0; step < 60; step++) {
          suspension.update(1 / 120, pose, 0, 0, false)
          rising = Math.max(rising, pose.verticalSpeed)
        }
        expect(rising).toBeLessThan(1.5)
        expect(lowest()).toBeGreaterThan(-0.06)
      }
})

test('a car rolling over in the air is not carried to the wall beside it', () => {
  for (const vehicle of vehicles.filter((name) => vehicleMetrics[name].trackWidth))
    for (const roll of [-1.24, -1.15, -1, 1, 1.15, 1.24]) {
      const { world, suspension, pose } = fixture(vehicle)
      suspension.reset(pose)
      world.elevation = (x) => Math.min(80, 4 * Math.max(0, Math.abs(x) - 10))
      pose.y = 30
      pose.roll = roll
      for (let step = 0; step < 60; step++) {
        const before = pose.y
        suspension.update(1 / 120, pose, 0, 0, false)
        expect(pose.y).toBeLessThan(before + 0.05)
      }
      expect(pose.y).toBeLessThan(30)
    }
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
