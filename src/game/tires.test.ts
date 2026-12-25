import { expect, test } from 'bun:test'
import { CarPhysics, type Input } from './physics'
import {
  antilock,
  antilockCeiling,
  crawl,
  crawlHold,
  crawling,
  groundDrag,
  groundResistance,
  solveTires,
  standingWater,
} from './tires'
import { vehicleMetrics, yawInertia } from './vehicles'
import { defaults, random, type Settings, vehicles, World } from './world'

class FlatWorld extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail(_s: number, _side: number) {
    return false
  }
}
const coast: Input = {
  throttle: 0,
  boost: false,
  brake: 0,
  steer: 0,
  steeringSource: null,
  handbrake: false,
  regenBrake: 0,
}
const step = 1 / 120
function car(settings: Settings = defaults) {
  return new CarPhysics(new FlatWorld(settings))
}
function brakingEllipse(longitudinal: number, lateral: number, budget: number, reach = 1) {
  return Math.hypot(longitudinal / (budget * antilock.reach * reach), lateral / budget)
}

test.each(vehicles)(
  '%s boosted high-power acceleration stays inside each contact friction budget with a cornering reserve',
  (vehicle) => {
    const settings = { ...defaults, vehicle, power: 20, grip: 0.2 }
    const grip = settings.grip * vehicleMetrics[vehicle].roadGrip
    const body = car(settings)
    let saturated = false
    for (let frame = 0; frame < 240; frame++) {
      const budgets = body.suspension.wheels.map((wheel) => grip * wheel.load * step)
      body.update(step, { ...coast, throttle: 1, boost: true, steer: 0.2 }, settings)
      for (const [index, wheel] of body.suspension.wheels.entries()) {
        const budget = budgets[index] ?? 0
        const impulse = Math.hypot(wheel.longitudinalImpulse, wheel.lateralImpulse)
        if (budget > 0)
          expect(
            brakingEllipse(wheel.longitudinalImpulse, wheel.lateralImpulse, budget),
          ).toBeLessThanOrEqual(1 + 1e-8)
        else expect(impulse).toBeLessThanOrEqual(1e-8)
        if (budget > 0 && impulse > budget * 0.59) saturated = true
      }
      expect(Number.isFinite(body.speed + body.yawRate)).toBe(true)
    }
    expect(saturated).toBe(true)
    expect(body.speed).toBeGreaterThan(0)
    expect(body.speed).toBeLessThan(grip * 9.81 * 2 * antilock.reach)
  },
)

test.each(vehicles)(
  '%s straight locked braking uses available friction without sideways impulses',
  (vehicle) => {
    const settings = { ...defaults, vehicle, grip: 0.2 }
    const body = car(settings)
    body.speed = 20
    const metrics = vehicleMetrics[vehicle]
    const grip = settings.grip * metrics.roadGrip
    const ceiling = antilock.reach * metrics.brakeReach * antilock.peak
    const impulse = body.suspension.wheels.reduce(
      (sum, wheel) =>
        sum + grip * wheel.load * step * ceiling * (wheel.front ? 1 : antilock.rearShare),
      0,
    )
    solveTires(step, body, body.suspension.wheels, settings, 0, 100, false)
    const beforeDrag = 20 - impulse / metrics.mass
    const expected = beforeDrag * (1 - vehicleMetrics[vehicle].drag * beforeDrag * step)
    expect(body.speed).toBeCloseTo(expected, 7)
    expect(Math.abs(body.lateralSpeed)).toBeLessThan(0.0000001)
    expect(Math.abs(body.yawRate)).toBeLessThan(0.0000001)
    for (const wheel of body.suspension.wheels)
      expect(Math.abs(wheel.lateralImpulse)).toBeLessThan(0.000001)
  },
)

test.each(vehicles)(
  '%s locked contacts dissipate planar energy within each friction budget',
  (vehicle) => {
    const rng = random(921)
    const metrics = vehicleMetrics[vehicle]
    for (let sample = 0; sample < 128; sample++) {
      const settings = { ...defaults, vehicle, grip: 0.2 + rng() * 0.5 }
      const body = car(settings)
      body.speed = (rng() - 0.5) * 40
      body.lateralSpeed = (rng() - 0.5) * 16
      body.yawRate = (rng() - 0.5) * 4
      body.steeringControl.angle = (rng() - 0.5) * 0.8
      body.suspension.updateSteering(body.steering)
      const energy = () =>
        0.5 * metrics.mass * (body.speed ** 2 + body.lateralSpeed ** 2) +
        0.5 * yawInertia(metrics) * body.yawRate ** 2
      const before = energy()
      solveTires(step, body, body.suspension.wheels, settings, 0, 100, false)
      expect(energy()).toBeLessThanOrEqual(before + 0.00000001)
      for (const wheel of body.suspension.wheels) {
        const budget = settings.grip * metrics.roadGrip * wheel.load * step
        if (budget > 0)
          expect(
            brakingEllipse(
              wheel.longitudinalImpulse,
              wheel.lateralImpulse,
              budget,
              Math.max(1, metrics.brakeReach),
            ),
          ).toBeLessThanOrEqual(1 + 1e-8)
      }
    }
  },
)

test.each([1, 8])(
  'antilock tires share a friction budget and keep steering under %i m/s² braking',
  (brake) => {
    const settings = { ...defaults, grip: 0.7, season: 'winter' as const }
    const body = car(settings)
    body.speed = 30
    body.steeringControl.angle = 0.3
    body.suspension.updateSteering(body.steering)
    solveTires(step, body, body.suspension.wheels, settings, 0, brake, false)
    for (const wheel of body.suspension.wheels) {
      const budget = settings.grip * 0.58 * wheel.load * step
      expect(
        brakingEllipse(wheel.longitudinalImpulse, wheel.lateralImpulse, budget),
      ).toBeLessThanOrEqual(1 + 1e-8)
    }
    expect(body.speed).toBeLessThan(30)
    expect(body.yawRate).toBeGreaterThan(0)
    expect(body.suspension.wheels.every((wheel) => !wheel.locked)).toBe(true)
  },
)

test.each(vehicles)(
  '%s antilock braking keeps a sideways grip reserve on every tire',
  (vehicle) => {
    const settings = { ...defaults, vehicle }
    const body = car(settings)
    body.speed = 30
    const budgets = body.suspension.wheels.map(
      (wheel) => settings.grip * vehicleMetrics[vehicle].roadGrip * wheel.load * step,
    )
    solveTires(step, body, body.suspension.wheels, settings, 0, 100, false)
    for (const [index, wheel] of body.suspension.wheels.entries()) {
      const budget = budgets[index] ?? 0
      const reach = antilock.reach * vehicleMetrics[vehicle].brakeReach
      const reserve = Math.sqrt(1 - (wheel.longitudinalImpulse / (budget * reach)) ** 2)
      expect(Math.abs(wheel.longitudinalImpulse)).toBeGreaterThan(
        budget * 0.85 * vehicleMetrics[vehicle].brakeReach,
      )
      expect(reserve).toBeGreaterThan(wheel.front ? 0.4 : 0.7)
    }
  },
)

test('unequal grip changes wheel traction independently and traction control keeps the car straight', () => {
  const body = car()
  body.speed = 5
  for (const wheel of body.suspension.wheels) wheel.onRoad = wheel.localX > 0
  solveTires(step, body, body.suspension.wheels, defaults, 20, 0, false)
  const left = body.suspension.wheels.filter((wheel) => wheel.localX < 0)
  const right = body.suspension.wheels.filter((wheel) => wheel.localX > 0)
  expect(left.reduce((sum, wheel) => sum + wheel.longitudinalImpulse, 0)).toBeLessThan(
    right.reduce((sum, wheel) => sum + wheel.longitudinalImpulse, 0),
  )
  expect(Math.abs(body.yawRate)).toBeLessThan(0.004)
})

test('gravity speeds up an unpowered vehicle rolling downhill', () => {
  class SlopeWorld extends FlatWorld {
    override surface(_x: number, s: number) {
      return { height: s * 0.1, onRoad: true, sand: false, slopeX: 0, slopeS: 0.1 }
    }
  }
  const body = new CarPhysics(new SlopeWorld({ ...defaults }))
  const altitude = body.y
  body.speed = -1
  for (let i = 0; i < 120; i++) body.update(step, coast, defaults)
  expect(body.speed).toBeLessThan(-1.6)
  expect(body.y).toBeLessThan(altitude)
})

test.each([false, true])('airborne throttle and steering ignore boost=%s', (boost) => {
  const driven = car(),
    free = car()
  for (const body of [driven, free]) {
    body.y += 3
    body.speed = 10
    body.suspension.updateOffsets(body)
  }
  for (let i = 0; i < 24; i++) {
    driven.update(step, { ...coast, throttle: 1, boost, steer: 1 }, defaults)
    free.update(step, coast, defaults)
  }
  expect(driven.speed).toBeCloseTo(free.speed, 8)
  expect(driven.yawRate).toBe(0)
  expect(driven.yaw).toBe(0)
  expect(driven.suspension.wheels.every((wheel) => !wheel.contact)).toBe(true)
})

test('winter grip increases the stopping distance from the same speed', () => {
  const distances: number[] = []
  for (const season of ['summer', 'winter'] as const) {
    const settings = { ...defaults, season }
    const body = car(settings)
    body.speed = 25
    for (let i = 0; i < 120 * 8 && body.speed > 0.5; i++)
      body.update(step, { ...coast, brake: 1 }, settings)
    expect(body.speed).toBeLessThanOrEqual(0.5)
    distances.push(body.distance)
  }
  expect(distances[1]).toBeGreaterThan((distances[0] ?? Infinity) * 1.25)
})

test('rain lengthens summer braking while winter precipitation keeps the same icy grip', () => {
  const distances = new Map<string, number>()
  for (const season of ['summer', 'winter'] as const)
    for (const weather of ['clear', 'rain'] as const) {
      const settings = { ...defaults, season, weather }
      const body = car(settings)
      body.speed = 25
      for (let i = 0; i < 120 * 10 && body.speed > 0.5; i++)
        body.update(step, { ...coast, brake: 1 }, settings)
      expect(body.speed).toBeLessThanOrEqual(0.5)
      distances.set(`${season}-${weather}`, body.distance)
    }
  expect(distances.get('summer-rain')).toBeGreaterThan(
    (distances.get('summer-clear') ?? Infinity) * 1.1,
  )
  expect(distances.get('winter-rain')).toBeCloseTo(distances.get('winter-clear') ?? 0, 1)
})

test('low-speed tire motion converges to the geometric turning radius', () => {
  const body = car()
  body.speed = 8
  for (let i = 0; i < 120 * 3; i++)
    body.update(step, { ...coast, throttle: 0.16, steer: 0.35 }, defaults)
  const geometricYawRate = (body.speed / vehicleMetrics.touring.wheelbase) * Math.tan(body.steering)
  expect(Math.abs(body.yawRate / geometricYawRate - 1)).toBeLessThan(0.05)
  expect(body.roll).toBeLessThan(0)
  const inner = body.suspension.wheels.filter((wheel) => wheel.localX < 0)
  const outer = body.suspension.wheels.filter((wheel) => wheel.localX > 0)
  expect(outer.reduce((sum, wheel) => sum + wheel.load, 0)).toBeGreaterThan(
    inner.reduce((sum, wheel) => sum + wheel.load, 0),
  )
})

test('the handbrake locks rear wheel rotation while the front wheels keep rolling', () => {
  const body = car()
  body.speed = 20
  for (let i = 0; i < 120; i++)
    body.update(step, { ...coast, steer: 0.4, handbrake: true }, defaults)
  const rear = body.suspension.wheels.filter((wheel) => !wheel.front)
  const front = body.suspension.wheels.filter((wheel) => wheel.front)
  expect(rear.every((wheel) => wheel.rotation === 0)).toBe(true)
  expect(front.every((wheel) => Math.abs(wheel.rotation) > 10)).toBe(true)
})

test('unpowered tire constraints dissipate planar kinetic energy', () => {
  const body = car()
  const metrics = vehicleMetrics.touring
  const yawInertia =
    (metrics.mass * ((metrics.wheelbase * 1.5) ** 2 + metrics.trackWidth ** 2)) / 12
  body.speed = 20
  body.lateralSpeed = 4
  body.yawRate = 1
  const energy = () =>
    0.5 * metrics.mass * (body.speed ** 2 + body.lateralSpeed ** 2) +
    0.5 * yawInertia * body.yawRate ** 2
  let previous = energy()
  for (let i = 0; i < 120 * 3; i++) {
    body.update(step, coast, defaults)
    const next = energy()
    expect(next).toBeLessThanOrEqual(previous + 1e-5)
    previous = next
  }
})

test('the bus takes longer than the touring car to reach full steering lock', () => {
  const angles: number[] = []
  for (const vehicle of ['touring', 'bus'] as const) {
    const settings = { ...defaults, vehicle }
    const body = car(settings)
    for (let i = 0; i < 120 / 2; i++)
      body.update(step, { ...coast, steer: 1, steeringSource: 'digital' }, settings)
    angles.push(body.steering)
  }
  expect(angles[0]).toBeGreaterThan(0.6)
  expect(angles[1]).toBeLessThan((angles[0] ?? 0) * 0.85)
})

class OffroadWorld extends FlatWorld {
  constructor(
    settings: Settings,
    public sand: boolean,
    public grade = 0,
  ) {
    super(settings)
  }
  override surface(_x: number, s: number) {
    return { height: s * this.grade, onRoad: false, sand: this.sand, slopeX: 0, slopeS: this.grade }
  }
}

function offroad(vehicle: Settings['vehicle'], sand: boolean, grade = 0) {
  const settings = { ...defaults, vehicle }
  const body = new CarPhysics(new OffroadWorld(settings, sand, grade))
  body.suspension.reset(body)
  return { settings, body }
}

function pullAway(
  vehicle: Settings['vehicle'],
  sand: boolean,
  grade: number,
  input: Partial<Input>,
) {
  const { settings, body } = offroad(vehicle, sand, grade)
  for (let frame = 0; frame < 8 * 120; frame++) body.update(step, { ...coast, ...input }, settings)
  return body.speed
}

test.each(vehicles)(
  '%s pulls away off the road on flat sand and gentle slopes, and reverses out',
  (vehicle) => {
    const forward = { throttle: 1 }
    const backward = { brake: 1 }
    expect(pullAway(vehicle, true, 0, forward)).toBeGreaterThan(8)
    expect(pullAway(vehicle, true, 0.1, forward)).toBeGreaterThan(2.5)
    expect(pullAway(vehicle, false, 0, forward)).toBeGreaterThan(12)
    expect(pullAway(vehicle, false, 0.2, forward)).toBeGreaterThan(2.5)
    expect(pullAway(vehicle, true, 0, backward)).toBeLessThan(-3)
    expect(pullAway(vehicle, true, -0.1, backward)).toBeLessThan(-0.5)
    expect(pullAway(vehicle, false, -0.12, backward)).toBeLessThan(-0.5)
  },
)

test.each(vehicles.filter((vehicle) => vehicleMetrics[vehicle].drivetrain === 'rear'))(
  '%s keeps climbing a 28 percent grass hill on full throttle as its weight settles onto the driven rear wheels',
  (vehicle) => {
    const { settings, body } = offroad(vehicle, false, 0.28)
    let slowest = Number.POSITIVE_INFINITY
    for (let frame = 0; frame < 30 * 120; frame++) {
      body.update(step, { ...coast, throttle: 1 }, settings)
      if (frame >= 10 * 120) slowest = Math.min(slowest, body.speed)
    }
    const axle = (front: boolean) =>
      body.suspension.wheels
        .filter((wheel) => wheel.front === front)
        .reduce((sum, wheel) => sum + wheel.load, 0)
    expect(slowest).toBeGreaterThan(1.2)
    expect(body.s).toBeGreaterThan(35)
    expect(axle(false)).toBeGreaterThan(axle(true) * 1.1)
  },
)

const walkingPace = 1.4

test.each(vehicles)(
  '%s keeps crawling at walking pace or better up 30, 40 and 45 percent grass, sand and dirt on full throttle',
  (vehicle) => {
    for (const [sand, grade] of [
      [false, 0.3],
      [false, 0.4],
      [false, 0.45],
      [true, 0.45],
    ] as const) {
      const { settings, body } = offroad(vehicle, sand, grade)
      let slowest = Number.POSITIVE_INFINITY
      for (let frame = 0; frame < 20 * 120; frame++) {
        body.update(step, { ...coast, throttle: 1 }, settings)
        if (frame >= 6 * 120) slowest = Math.min(slowest, body.speed)
      }
      expect(slowest).toBeGreaterThan(walkingPace)
      expect(body.s).toBeGreaterThan(200)
    }
  },
)

test.each(vehicles)(
  '%s stops on cliff-like ground without rolling back and can still reverse and turn away',
  (vehicle) => {
    const { settings, body } = offroad(vehicle, false, 0.85)
    const start = body.s
    let lowest = Number.POSITIVE_INFINITY
    let furthest = start
    let rearmost = start
    for (let frame = 0; frame < 15 * 120; frame++) {
      body.update(step, { ...coast, throttle: 1 }, settings)
      lowest = Math.min(lowest, body.speed)
      furthest = Math.max(furthest, body.s)
      rearmost = Math.min(rearmost, body.s)
    }
    expect(furthest - start).toBeLessThan(2)
    expect(rearmost - start).toBeGreaterThan(-0.05)
    expect(lowest).toBeGreaterThan(-0.1)
    expect(body.gearbox.label(body.speed)).not.toBe('R')
    const stopped = body.s
    for (let frame = 0; frame < 5 * 120; frame++) body.update(step, coast, settings)
    expect(Math.abs(body.s - stopped)).toBeLessThan(0.05)
    const heading = body.yaw
    for (let frame = 0; frame < 2 * 120; frame++)
      body.update(step, { ...coast, brake: 1, steer: 1 }, settings)
    expect(body.s).toBeLessThan(stopped - 1)
    expect(Math.abs(body.yaw - heading)).toBeGreaterThan(0.2)
  },
)

test.each(vehicles)('%s never climbs a near-vertical face', (vehicle) => {
  const { settings, body } = offroad(vehicle, false, 3)
  const start = body.s
  let highest = start
  for (let frame = 0; frame < 10 * 120; frame++) {
    body.update(step, { ...coast, throttle: 1 }, settings)
    highest = Math.max(highest, body.s)
  }
  expect(highest - start).toBeLessThan(0.1)
})

test('crawl control leaves the road and flat ground alone and fades out by 18 km/h', () => {
  const steep = { onRoad: false, slopeX: 0.3, slopeS: 0.4 }
  expect(crawlHold(steep, 0)).toBe(crawl.hold)
  expect(crawlHold(steep, crawl.full)).toBe(crawl.hold)
  expect(crawlHold(steep, crawl.fade)).toBe(0)
  expect(crawlHold({ ...steep, onRoad: true }, 0)).toBe(0)
  expect(crawlHold({ ...steep, slopeX: 0, slopeS: 0 }, 0)).toBe(0)
  expect(crawling(-1)).toBe(1)
})

test.each(vehicles)(
  '%s bogs down in sand far more than on grass, and deepest on two driven wheels',
  (vehicle) => {
    const top = (sand: boolean) => {
      const { settings, body } = offroad(vehicle, sand)
      for (let frame = 0; frame < 20 * 120; frame++)
        body.update(step, { ...coast, throttle: 1, boost: true }, settings)
      return body.speed
    }
    const halving = (sand: boolean) => {
      const { settings, body } = offroad(vehicle, sand)
      body.speed = 30
      let frames = 0
      while (body.speed > 15 && frames < 20 * 120) {
        body.update(step, coast, settings)
        frames++
      }
      return frames * step
    }
    expect(top(true)).toBeLessThan(20)
    expect(top(true)).toBeGreaterThan(vehicleMetrics[vehicle].drivetrain === 'all' ? 10 : 4)
    expect(top(true)).toBeLessThan(top(false) * 0.85)
    expect(halving(true)).toBeLessThan(2.2)
    expect(halving(true)).toBeLessThan(halving(false) * 0.75)
  },
)

test('soft ground drags hard at calm speeds but never like a wall at racing speeds', () => {
  const resting = 500 * 9.81
  for (const sand of [false, true]) {
    const wheel = { onRoad: false, sand, load: resting }
    expect(groundResistance(wheel, 20, resting)).toBeLessThan(groundDrag.most)
    expect(groundResistance(wheel, 170, resting)).toBe(groundDrag.most)
    expect(groundResistance({ ...wheel, load: resting * 3 }, 170, resting)).toBe(groundDrag.most)
    expect(groundResistance({ ...wheel, load: resting * 0.1 }, 170, resting)).toBeLessThan(
      groundDrag.most * 0.4,
    )
    expect(groundResistance({ ...wheel, load: 0 }, 170, resting)).toBe(0)
    expect(groundResistance({ ...wheel, onRoad: true }, 170, resting)).toBe(0)
  }
})

test('sand lies past the shoulder in the desert and along low shores, never on the road', () => {
  const desert = new World({ ...defaults, landscape: 'desert' })
  const highlands = new World({ ...defaults, landscape: 'highlands' })
  const road = desert.road(500)
  expect(desert.surface(road.x, 500).sand).toBe(false)
  expect(desert.surface(road.x + 3.3, 500).sand).toBe(false)
  expect(desert.surface(road.x + 12, 500).sand).toBe(true)
  expect(highlands.sandy(0.5, 20)).toBe(true)
  expect(highlands.sandy(5, 20)).toBe(false)
  expect(highlands.sandy(0.5, 3)).toBe(false)
})

test('standing water stops slowing the car harder once the tyres are planing', () => {
  const slowing = (speed: number) => {
    const body = car()
    body.speed = speed
    for (const wheel of body.suspension.wheels) wheel.puddle = 1
    const before = body.speed
    solveTires(step, body, body.suspension.wheels, defaults, 0, 0, false)
    return (before - body.speed) / step
  }
  const dry = (speed: number) => {
    const body = car()
    body.speed = speed
    const before = body.speed
    solveTires(step, body, body.suspension.wheels, defaults, 0, 0, false)
    return (before - body.speed) / step
  }
  const water = (speed: number) => slowing(speed) - dry(speed)
  expect(water(standingWater.planing / 2)).toBeLessThan(water(standingWater.planing))
  expect(water(standingWater.planing * 1.5)).toBeCloseTo(water(standingWater.planing), 1)
  expect(water(standingWater.planing * 1.5)).toBeLessThan(6)
})

test('antilock pulses between release and full pressure around the old steady ceiling', () => {
  const samples = Array.from({ length: 1200 }, (_, index) => antilockCeiling(index / 1200))
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length
  expect(mean).toBeCloseTo(antilock.peak, 2)
  expect(Math.min(...samples)).toBeCloseTo(antilock.low, 2)
  expect(Math.max(...samples)).toBeCloseTo(antilock.high, 2)
  expect(antilockCeiling()).toBe(antilock.peak)
  expect(antilockCeiling(1.25)).toBeCloseTo(antilockCeiling(0.25), 9)
})

test.each(vehicles.filter((vehicle) => vehicle !== 'motorcycle'))(
  '%s pulses antilock at a steady rate and stops as short as the steady ceiling did',
  (vehicle) => {
    const settings = { ...defaults, vehicle }
    const stop = (pulsing: boolean) => {
      const body = car(settings)
      if (!pulsing)
        Object.defineProperty(body, 'antilockPhase', { get: () => undefined, set: () => {} })
      body.speed = 100 / 3.6
      const start = body.s
      const ceilings: number[] = []
      for (let frame = 0; frame < 1200 && body.speed > 0.05; frame++) {
        body.update(step, { ...coast, brake: 1 }, settings)
        if (body.antilockPhase !== undefined) ceilings.push(antilockCeiling(body.antilockPhase))
      }
      return { distance: body.s - start, ceilings }
    }
    const pulsed = stop(true)
    const steady = stop(false)
    expect(pulsed.ceilings.length).toBeGreaterThan(120)
    expect(Math.min(...pulsed.ceilings)).toBeLessThan(0.8)
    expect(Math.max(...pulsed.ceilings)).toBeGreaterThan(0.96)
    expect(Math.abs(pulsed.distance / steady.distance - 1)).toBeLessThan(0.01)
    expect(stop(true).distance).toBe(pulsed.distance)
  },
)
