import { describe, expect, test } from 'bun:test'
import { planBoulders } from './boulders'
import {
  clearance,
  floorClearance,
  mound,
  moundAt,
  rideable,
  type Trunk,
  underbody,
} from './collision'
import { neutralInput } from './controls'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { CarPhysics, type Input } from './physics'
import type { RoadsideKind } from './scenes/scene'
import { vehicleMetrics } from './vehicles'
import { defaults, random, type Settings, type Vehicle, vehicles, World } from './world'

class Meadow extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: false, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail() {
    return false
  }
}

const step = 1 / 120
const cruising: Input = { ...neutralInput, throttle: 0.6 }

function rock(size: number, share: number, aside = 0.7, ahead = 20): Trunk {
  return {
    x: aside,
    s: ahead,
    radius: size * 0.42,
    rise: size * share,
    top: size * share,
    material: 'rock',
  }
}

function cross(vehicle: Vehicle, stone: Trunk, speed: number, seconds = 4) {
  const settings: Settings = { ...defaults, vehicle }
  const car = new CarPhysics(new Meadow(settings))
  car.trunks = () => [stone]
  car.reset(0)
  car.speed = speed
  const run = { hop: 0, slowest: speed, past: 0, jolt: 0, finite: true, lean: 0, scraped: 0, car }
  for (let index = 0; index < seconds * 120; index++) {
    car.update(step, cruising, settings)
    run.hop = Math.max(run.hop, car.y)
    run.jolt = Math.max(run.jolt, car.impact)
    if (car.s > stone.s - 3 && car.s < stone.s + 8) {
      run.slowest = Math.min(run.slowest, car.speed)
      run.lean = Math.max(run.lean, Math.abs(car.roll), Math.abs(car.pitch))
      run.scraped = Math.max(run.scraped, car.scrape)
    }
    if (!run.past && car.s >= stone.s + 8) run.past = car.speed
    run.finite &&= Number.isFinite(car.x + car.s + car.y + car.speed + car.yawRate + car.roll)
  }
  return run
}

describe('rock heights', () => {
  test('every rock kind states how tall it stands for its width, pillars included', () => {
    for (const landscape of landscapeIds) {
      const kinds: RoadsideKind[] = Object.values(landscapeProfiles[landscape].kinds)
      for (const kind of kinds.filter((kind) => kind.rock)) {
        expect(kind.rise).toBeGreaterThan(0.1)
        expect(kind.rise).toBeLessThan(1.5)
      }
    }
  })

  test('scattered rocks carry the height of their own kind', () => {
    const world = new World({ ...defaults, landscape: 'canyon' })
    const rocks = planBoulders(world, 1200, 120, random(7))
    expect(rocks.length).toBeGreaterThan(3)
    for (const stone of rocks) {
      const kind: RoadsideKind | undefined = landscapeProfiles.canyon.kinds[stone.kind]
      expect(stone.rise).toBeCloseTo(stone.size * (kind?.rise ?? 0), 10)
    }
  })

  test('a rock can be driven over only up to a share of the wheel height', () => {
    const wheel = vehicleMetrics.touring.wheelRadius
    expect(
      rideable(
        { x: 0, s: 0, radius: 0.4, rise: wheel * clearance.ride - 0.01, top: 1, material: 'rock' },
        wheel,
      ),
    ).toBe(true)
    expect(
      rideable(
        { x: 0, s: 0, radius: 0.4, rise: wheel * clearance.ride + 0.01, top: 1, material: 'rock' },
        wheel,
      ),
    ).toBe(false)
    expect(rideable({ x: 0, s: 0, radius: 0.4, top: 9, material: 'tree' }, wheel)).toBe(false)
  })

  test('a rock is a smooth mound that peaks at its height and fades out at its rim', () => {
    const stone: Trunk = { x: 5, s: 9, radius: 0.5, rise: 0.25, top: 0.25, material: 'rock' }
    const reach = stone.radius * mound.spread
    expect(moundAt(stone, 5, 9)?.lift).toBeCloseTo(0.25, 10)
    expect(moundAt(stone, 5, 9)?.slopeS).toBeCloseTo(0, 10)
    expect(moundAt(stone, 5 + reach + 0.01, 9)).toBeNull()
    const near = moundAt(stone, 5 + reach - 0.001, 9)
    expect(near?.lift).toBeLessThan(0.0001)
    expect(Math.abs(near?.slopeX ?? 1)).toBeLessThan(0.01)
    const side = moundAt(stone, 5 + reach / 2, 9)
    expect(side?.slopeX).toBeLessThan(0)
    expect(moundAt(stone, 5 - reach / 2, 9)?.slopeX).toBeGreaterThan(0)
  })
})

describe('driving over rocks', () => {
  test('a pickup at speed bumps over a low slab, keeps most of its speed and feels it', () => {
    const run = cross('pickup', rock(0.9, 0.23), 24)
    expect(run.car.s).toBeGreaterThan(60)
    expect(run.hop).toBeGreaterThan(0.02)
    expect(run.hop).toBeLessThan(0.5)
    expect(run.slowest).toBeGreaterThan(24 * 0.6)
    expect(run.slowest).toBeLessThan(24 * 0.95)
    expect(run.jolt).toBeGreaterThan(0.2)
    expect(run.car.hits).toBeGreaterThan(0)
    expect(run.car.hitMaterial).toBe('rock')
    expect(Math.abs(run.car.scrapeX - 0.7)).toBeLessThan(1)
    expect(Math.abs(run.car.scrapeS - 20)).toBeLessThan(1)
  })

  test('a rock that passes between the wheels is not felt', () => {
    const run = cross('pickup', rock(0.9, 0.23, 0), 24)
    expect(run.jolt).toBe(0)
    expect(run.car.hits).toBe(0)
  })

  test('a boulder is still a wall', () => {
    const boulder = rock(1.6, 0.58)
    expect(rideable(boulder, vehicleMetrics.pickup.wheelRadius)).toBe(false)
    const run = cross('pickup', boulder, 24)
    expect(run.car.s).toBeLessThan(20)
    expect(run.car.hits).toBeGreaterThan(0)
    expect(run.jolt).toBeGreaterThan(0.9)
  })

  test('a stone the pickup climbs over is a wall to a car on smaller wheels', () => {
    const stone = rock(0.98, 0.46)
    expect(rideable(stone, vehicleMetrics.pickup.wheelRadius)).toBe(true)
    expect(rideable(stone, vehicleMetrics.touring.wheelRadius)).toBe(false)
    expect(cross('pickup', stone, 20).car.s).toBeGreaterThan(40)
    expect(cross('touring', stone, 20).car.s).toBeLessThan(20)
  })

  test('the taller the rock, the harder the jolt and the more speed it costs', () => {
    const low = cross('pickup', rock(0.6, 0.23), 24)
    const tall = cross('pickup', rock(0.9, 0.53), 24)
    expect(tall.jolt).toBeGreaterThan(low.jolt)
    expect(tall.slowest).toBeLessThan(low.slowest)
    expect(tall.hop).toBeLessThan(0.9)
  })

  test.each(vehicles)(
    '%s crosses a low rock at any speed without losing its footing',
    (vehicle) => {
      const wheel = vehicleMetrics[vehicle].wheelRadius
      const size = (wheel * clearance.ride * 0.95) / 0.23
      for (const speed of [2, 8, 20, 35])
        for (const aside of [0.4, 0.75, -0.75]) {
          const run = cross(vehicle, rock(size, 0.23, aside, 60), speed, 6)
          expect(run.finite).toBe(true)
          expect(run.hop).toBeLessThan(1)
          expect(run.lean).toBeLessThan(0.5)
          expect(Math.abs(run.car.yaw)).toBeLessThan(0.3)
        }
    },
  )

  test('a kerb-high stone costs a bump and under two km/h, not tens', () => {
    const stone = rock(0.4, 0.43)
    expect(rideable(stone, vehicleMetrics.touring.wheelRadius)).toBe(true)
    const open = cross('touring', rock(0.4, 0.43, 40), 18)
    const over = cross('touring', stone, 18)
    expect(over.car.s).toBeGreaterThan(40)
    expect(over.hop).toBeGreaterThan(0.01)
    expect(over.jolt).toBeGreaterThan(0)
    expect((open.car.speed - over.car.speed) * 3.6).toBeLessThan(2)
  })

  test('a stone too tall for the wheel to climb is a crash hit, not a ramp', () => {
    const stone = rock(1.25, 0.43)
    expect(rideable(stone, vehicleMetrics.touring.wheelRadius)).toBe(false)
    const run = cross('touring', stone, 18)
    expect(run.car.s).toBeLessThan(stone.s)
    expect(run.car.hits).toBeGreaterThan(0)
    expect(run.car.hitMaterial).toBe('rock')
    expect(run.car.hitUnder).toBe(false)
  })

  test('riding over a stone counts one hit per axle at the top of the climb, and pebbles none', () => {
    expect(cross('pickup', rock(0.45, 0.45), 20).car.hits).toBe(2)
    expect(cross('pickup', rock(0.25, 0.4), 20).car.hits).toBe(0)
  })

  test('a verge strewn with low stones at 64 km/h sheds a few km/h, never half its speed', () => {
    const field = [10, 13, 17, 21, 24, 28].flatMap((s, index) => [
      rock(0.22 + 0.04 * (index % 3), 0.43, 0.75, s),
      rock(0.28, 0.43, -0.75, s + 1.5),
    ])
    const drive = (stones: Trunk[]) => {
      const settings: Settings = { ...defaults, vehicle: 'touring' }
      const car = new CarPhysics(new Meadow(settings))
      car.trunks = () => stones
      car.reset(0)
      car.speed = 64 / 3.6
      const trace: number[] = []
      while (car.s < 34) {
        car.update(step, { ...neutralInput, throttle: 0.3 }, settings)
        trace.push(car.speed)
      }
      return { car, trace }
    }
    const open = drive([])
    const strewn = drive(field)
    expect((open.car.speed - strewn.car.speed) * 3.6).toBeLessThan(12)
    const window = Math.round(0.5 / step)
    for (let index = window; index < strewn.trace.length; index++)
      expect(((strewn.trace[index - window] ?? 0) - (strewn.trace[index] ?? 0)) * 3.6).toBeLessThan(
        6,
      )
    expect(strewn.car.hits).toBe(0)
  })

  test('a car in the air above a low rock does not feel it', () => {
    const settings: Settings = { ...defaults, vehicle: 'pickup' }
    const car = new CarPhysics(new Meadow(settings))
    car.trunks = () => [rock(0.9, 0.23, 0.7, 6)]
    car.reset(0)
    car.speed = 30
    car.y = 1.5
    car.verticalSpeed = 1
    for (let index = 0; index < 40; index++) car.update(step, neutralInput, settings)
    expect(car.s).toBeGreaterThan(8)
    expect(car.hits).toBe(0)
    expect(car.impact).toBe(0)
  })
})

describe('stones under the floor', () => {
  const between = (rise: number) => ({ ...rock(0.5, 0.4, 0), radius: 0.2, rise, top: rise })
  const open = (speed: number) => cross('touring', { ...between(0.4), x: 40 }, speed)

  test('a stone proud of the floor between the wheels scrapes the underbody once, with no hop', () => {
    const clear = open(10)
    const run = cross('touring', between(0.23), 10)
    expect(rideable(between(0.23), vehicleMetrics.touring.wheelRadius)).toBe(true)
    expect(run.finite).toBe(true)
    expect(run.car.hits).toBe(1)
    expect(run.car.hitUnder).toBe(true)
    expect(run.car.hitMaterial).toBe('rock')
    expect(run.scraped).toBeGreaterThan(0)
    expect(run.jolt).toBeGreaterThan(clear.jolt + 0.2)
    expect(run.hop).toBeLessThan(clear.hop + 0.01)
    expect(run.lean).toBeLessThan(clear.lean + 0.01)
    const lost = (clear.car.speed - run.car.speed) * 3.6
    expect(lost).toBeGreaterThan(0.5)
    expect(lost).toBeLessThan(6)
    expect(run.car.s).toBeGreaterThan(30)
  })

  test('a stone at or under the floor clearance passes under cleanly', () => {
    const clear = open(10)
    for (const rise of [floorClearance.touring - 0.03, floorClearance.touring]) {
      const run = cross('touring', between(rise), 10)
      expect(run.car.hits).toBe(0)
      expect(run.scraped).toBe(0)
      expect(run.jolt).toBeCloseTo(clear.jolt, 3)
      expect(run.car.speed).toBeCloseTo(clear.car.speed, 3)
    }
  })

  test('the scrape grows with how far the stone stands proud and with speed', () => {
    const loss = (rise: number, speed: number) =>
      open(speed).past - cross('touring', between(rise), speed).past
    const jolt = (rise: number, speed: number) => cross('touring', between(rise), speed).jolt
    expect(loss(0.26, 10)).toBeGreaterThan(loss(0.19, 10))
    expect(jolt(0.26, 10)).toBeGreaterThan(jolt(0.19, 10))
    expect(loss(0.23, 14)).toBeGreaterThan(loss(0.23, 5))
    expect(jolt(0.23, 14)).toBeGreaterThan(jolt(0.23, 5))
    expect(underbody.loss * 3.6).toBeLessThan(6)
  })
})
