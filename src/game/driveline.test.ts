import { beforeAll, describe, expect, test } from 'bun:test'
import { Driveline, type Lash, shuntShare } from './driveline'
import { CarPhysics, type Input } from './physics'
import { clearRoad, drive, loadModels, prepare } from './traffic-trials'
import { defaults, type Settings, type Vehicle, World } from './world'

beforeAll(loadModels)

const idle: Input = {
  throttle: 0,
  boost: false,
  brake: 0,
  steer: 0,
  steeringSource: null,
  handbrake: false,
  regenBrake: 0,
}

function lift(throttle: (time: number) => number, feathered = false) {
  const line = new Driveline()
  const base: Omit<Lash, 'load' | 'throttle'> = {
    gear: 1,
    manual: true,
    vehicle: 'hatchback',
    feathered,
  }
  const surges: number[] = []
  let load = 2
  for (let frame = 0; frame < 180; frame++) {
    const pedal = throttle(frame / 60)
    load += Math.max(-0.25, Math.min(0.25, pedal * 3 - 1 - load))
    line.update({ ...base, load, throttle: pedal }, 1 / 60)
    surges.push(line.surge)
  }
  return { line, surges }
}

describe('driveline lash', () => {
  test('snapping off the throttle takes up the lash once, with a shuffle that dies away', () => {
    const { line, surges } = lift((time) => (time < 0.5 ? 1 : 0))
    expect(line.shunts).toBe(1)
    expect(line.force).toBeGreaterThan(0.5)
    const peak = Math.max(...surges.map(Math.abs))
    expect(peak).toBeGreaterThan(0.5)
    let flips = 0
    for (let i = 1; i < surges.length; i++)
      if (Math.sign(surges[i] ?? 0) !== Math.sign(surges[i - 1] ?? 0)) flips++
    expect(flips).toBeGreaterThanOrEqual(3)
    expect(Math.abs(surges.at(-1) ?? 1)).toBeLessThan(peak * 0.02)
  })

  test('rolling gently off the throttle and autodrive feathering both stay smooth', () => {
    expect(lift((time) => Math.max(0, 1 - time / 1.5)).line.shunts).toBe(0)
    expect(lift((time) => (time < 0.5 ? 1 : 0), true).line.shunts).toBe(0)
  })

  test('the clunk is firmest in low gears, with a manual box, and on the bus and pickup', () => {
    expect(shuntShare(1, true, 'touring')).toBeGreaterThan(shuntShare(3, true, 'touring') * 1.5)
    expect(shuntShare(3, true, 'touring')).toBeGreaterThan(shuntShare(5, true, 'touring'))
    expect(shuntShare(2, true, 'hatchback')).toBeGreaterThan(
      shuntShare(2, false, 'hatchback') * 1.5,
    )
    const order: Vehicle[] = ['bus', 'pickup', 'hatchback', 'supercar']
    for (let i = 1; i < order.length; i++)
      expect(shuntShare(2, true, order[i - 1] as Vehicle)).toBeGreaterThan(
        shuntShare(2, true, order[i] as Vehicle),
      )
  })

  test.each([
    ['hatchback', true],
    ['pickup', false],
    ['bus', true],
  ] as const)(
    'stabbing the throttle in a %s, manual %p, clunks at every reversal',
    (vehicle, manual) => {
      const settings: Settings = { ...defaults, vehicle, roadMode: 'straight' }
      const car = new CarPhysics(new World(settings))
      car.reset(300)
      car.speed = 9
      let surge = 0
      for (let frame = 0; frame < 8 * 60; frame++) {
        const time = frame / 60
        const on = time < 1.5 || (time > 3 && time < 4.5) || time > 6
        car.update(1 / 60, { ...idle, throttle: on ? 1 : 0, manual }, settings)
        surge = Math.max(surge, Math.abs(car.driveline.surge))
        expect(Number.isFinite(car.forwardLoad)).toBe(true)
      }
      expect(car.driveline.shunts).toBeGreaterThanOrEqual(2)
      expect(car.driveline.shunts).toBeLessThanOrEqual(4)
      expect(surge).toBeGreaterThan(0.2)
      expect(car.hits).toBe(0)
    },
  )

  test.each(['hatchback', 'bus'] as const)(
    'autodrive in a %s drives a minute of winding road without a single shunt',
    async (vehicle) => {
      const run = await prepare({ vehicle, seed: 7 }, { start: 600, speed: 10, quiet: true })
      clearRoad(run)
      const log = drive(run, 60)
      expect(run.car.driveline.shunts).toBe(0)
      expect(log.contacts).toBe(0)
      expect(log.distance).toBeGreaterThan(500)
    },
  )
})
