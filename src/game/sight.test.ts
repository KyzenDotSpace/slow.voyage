import { describe, expect, test } from 'bun:test'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { fenceField, obstacleField } from './pilot-trials'
import {
  beamSight,
  fogSight,
  settingsSight,
  sightDistance,
  sightSpeed,
  stoppingDeceleration,
} from './sight'
import { rosterEntry } from './vehicle-roster'
import { defaults, type Settings, World } from './world'

function fitted(key: string, extra: Partial<Settings> = {}): Settings {
  const patch = rosterEntry(key)?.patch
  if (!patch) throw new Error(key)
  return { ...defaults, ...patch, ...extra }
}

describe('sight distance', () => {
  test('dense fog shows about 216 m of road', () => {
    expect(fogSight(0.008)).toBeCloseTo(216.4, 0)
    expect(fogSight(0)).toBe(Number.POSITIVE_INFINITY)
  })

  test('in the dark the dipped beam reaches 90 m and the high beam 198 m', () => {
    expect(beamSight(0)).toBe(90)
    expect(beamSight(1)).toBeCloseTo(198, 6)
    expect(beamSight(0.5)).toBeCloseTo(144, 6)
    expect(sightDistance(0.0018, true)).toBe(90)
    expect(sightDistance(0.0018, true, 1)).toBeCloseTo(198, 6)
    expect(sightDistance(0.012, true, 1)).toBeCloseTo(fogSight(0.012), 6)
  })

  test('a clear day is limited only by haze, far beyond any stopping distance', () => {
    const day = settingsSight({
      ...defaults,
      landscape: 'alpine',
      daylight: 'day',
      weather: 'clear',
    })
    expect(day).toBeGreaterThan(1500)
    const night = settingsSight({
      ...defaults,
      landscape: 'alpine',
      daylight: 'night',
      weather: 'clear',
    })
    expect(night).toBe(90)
    const fog = settingsSight({ ...defaults, landscape: 'alpine', daylight: 'day', weather: 'fog' })
    expect(fog).toBeGreaterThan(150)
    expect(fog).toBeLessThan(320)
  })
})

describe('stopping within sight', () => {
  test.each([
    ['class:hatchback', 'clear', 10.57],
    ['class:hatchback', 'storm', 6.6],
    ['Porsche 911 GT3', 'clear', 11.49],
    ['class:bus', 'clear', 8.13],
    ['bike:panigalev4', 'clear', 8.85],
  ] as const)('%s in %s weather brakes at its own measured rate', (key, weather, rate) => {
    expect(stoppingDeceleration(fitted(key, { weather }))).toBeCloseTo(rate, 0)
  })

  test('the 911 GT3 may run 164 km/h on dipped beams at night', () => {
    expect(sightSpeed(fitted('Porsche 911 GT3'), 90) * 3.6).toBeCloseTo(164, -1)
  })

  test.each([
    ['fog', 'day'],
    ['storm', 'night'],
    ['clear', 'night'],
  ] as const)('the coach keeps its 100 km/h limit in %s by %s', (weather, daylight) => {
    const settings = fitted('class:bus', { weather, daylight, landscape: 'alpine' })
    expect(sightSpeed(settings, settingsSight(settings)) * 3.6).toBeGreaterThan(100)
  })

  test('autodrive at night never outruns its headlights, and by day it is free to', () => {
    const fastest = (daylight: Settings['daylight']) => {
      const settings = fitted('Porsche 911 GT3', {
        landscape: 'fjord',
        seed: 42,
        traffic: 'off',
        daylight,
      })
      const world = new World(settings)
      const car = new CarPhysics(world)
      car.trunks = obstacleField(world)
      car.fences = fenceField(world)
      car.reset(200, car.lane)
      const pilot = new Pilot(3)
      let top = 0
      for (let frame = 0; frame < 120 * 90; frame++) {
        car.update(1 / 120, pilot.drive(car, 1 / 120), settings)
        top = Math.max(top, car.speed)
      }
      return { top, cap: sightSpeed(settings, settingsSight(settings)) }
    }
    const night = fastest('night')
    expect(night.top).toBeLessThan(night.cap * 1.02)
    expect(night.top).toBeGreaterThan(night.cap * 0.9)
    const day = fastest('day')
    expect(day.top).toBeGreaterThan(night.cap * 1.25)
  })
})
