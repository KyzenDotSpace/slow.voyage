import { describe, expect, test } from 'bun:test'
import { attitude, BodyLean } from './body-lean'
import { neutralInput } from './controls'
import { CarPhysics } from './physics'
import { vehicleMetrics } from './vehicles'
import { defaults, type Settings, World } from './world'

class FlatWorld extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
}

const step = 1 / 120

function stop(kmh: number, extra: Partial<Settings> = {}) {
  const settings: Settings = { ...defaults, vehicle: 'bus', ...extra }
  const car = new CarPhysics(new FlatWorld(settings))
  for (let frame = 0; frame < 120; frame++) {
    car.speed = kmh / 3.6
    car.update(step, neutralInput, settings)
  }
  car.speed = kmh / 3.6
  const start = car.s
  const loads: number[] = []
  let seconds = 0
  for (let frame = 0; frame < 15 * 120 && car.speed > 0.05; frame++) {
    car.update(step, { ...neutralInput, brake: 1 }, settings)
    seconds += step
    loads.push(car.forwardLoad)
  }
  return { distance: car.s - start, seconds, loads }
}

describe('a loaded coach braking', () => {
  test('stops from 100 km/h on dry tarmac with ABS in 45 to 55 m', () => {
    const dry = stop(100)
    expect(dry.distance).toBeGreaterThan(45)
    expect(dry.distance).toBeLessThan(55)
  })

  test('takes longer in rain, longer again in a storm, and longest on a snowy road', () => {
    const dry = stop(100).distance
    const rain = stop(100, { weather: 'rain' }).distance
    const storm = stop(100, { weather: 'storm' }).distance
    const snow = stop(100, { season: 'winter', landscape: 'alpine', weather: 'overcast' }).distance
    expect(rain).toBeGreaterThan(dry * 1.1)
    expect(storm).toBeGreaterThan(rain)
    expect(snow).toBeGreaterThan(dry * 1.3)
  })

  test('meets UN R13 for a laden M3 coach from 60 km/h with margin to spare', () => {
    const v = 60
    const run = stop(v)
    expect(run.distance).toBeLessThan(0.15 * v + v ** 2 / 130)
    const meanDeceleration = (v / 3.6) ** 2 / (2 * run.distance)
    expect(meanDeceleration).toBeGreaterThan(5)
  })

  test('meets the FMVSS 121 bus limit of 280 ft from 60 mph', () => {
    expect(stop(60 * 1.609344).distance).toBeLessThan(280 * 0.3048)
  })

  test('the loaded body dives visibly, then rocks back past level as the coach comes to rest', () => {
    const run = stop(80)
    const lean = new BodyLean()
    let deepest = 0
    for (const load of run.loads) {
      lean.step(load, vehicleMetrics.bus, step)
      deepest = Math.min(deepest, lean.pitch)
    }
    expect(-deepest).toBeGreaterThan(0.5 * attitude(vehicleMetrics.bus).pitch)
    let rebound = 0
    for (let frame = 0; frame < 240; frame++) {
      lean.step(0, vehicleMetrics.bus, step)
      rebound = Math.max(rebound, lean.pitch)
    }
    expect(rebound).toBeGreaterThan(0.1 * -deepest)
  })
})
