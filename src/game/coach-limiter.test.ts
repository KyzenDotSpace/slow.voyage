import { describe, expect, test } from 'bun:test'
import { neutralInput } from './controls'
import { forwardDriveForce, fuelCut } from './drive'
import { reachableSpeed } from './engines'
import { CarPhysics } from './physics'
import { vehicleMetrics } from './vehicles'
import { defaults, type Settings, World } from './world'

class FlatWorld extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail() {
    return false
  }
}

const step = 1 / 120
const kmh = (speed: number) => speed * 3.6

function flatOut(extra: Partial<Settings> = {}) {
  const settings: Settings = { ...defaults, vehicle: 'bus', ...extra }
  const car = new CarPhysics(new FlatWorld(settings))
  car.trunks = () => []
  car.reset(0)
  let peak = 0
  const speeds: number[] = []
  for (let frame = 0; frame < 150 / step; frame++) {
    car.update(step, { ...neutralInput, throttle: 1 }, settings)
    peak = Math.max(peak, car.speed)
    speeds.push(car.speed)
  }
  return { peak, speeds, settled: car.speed }
}

describe('the coach speed limiter', () => {
  test('holds a flat-out coach at the EU M3 limit of 100 km/h', () => {
    const run = flatOut()
    expect(kmh(run.peak)).toBeLessThanOrEqual(100.2)
    expect(kmh(run.settled)).toBeGreaterThan(99)
  })

  test('holds the limit even with the power turned up', () => {
    expect(kmh(flatOut({ power: 2 }).peak)).toBeLessThanOrEqual(100.2)
    expect(kmh(reachableSpeed({ ...defaults, vehicle: 'bus', power: 2 }))).toBeLessThanOrEqual(100)
  })

  test('cuts fuel smoothly over the last few km/h instead of hitting a wall', () => {
    const metrics = vehicleMetrics.bus
    const limit = metrics.limiter ?? 0
    const free = { ...metrics, limiter: undefined }
    const force = (speed: number) => forwardDriveForce(speed, 1, false, metrics, 1)
    expect(force(limit - 2 * fuelCut.band)).toBe(
      forwardDriveForce(limit - 2 * fuelCut.band, 1, false, free, 1),
    )
    expect(force(limit - fuelCut.band / 2)).toBeCloseTo(
      forwardDriveForce(limit - fuelCut.band / 2, 1, false, free, 1) / 2,
      8,
    )
    expect(force(limit)).toBe(0)
    const run = flatOut().speeds
    const steps = run.slice(1).map((speed, index) => Math.abs(speed - (run[index] ?? speed)))
    expect(Math.max(...steps)).toBeLessThan(0.05)
  })

  test('leaves every other vehicle unlimited', () => {
    for (const [vehicle, metrics] of Object.entries(vehicleMetrics))
      if (vehicle !== 'bus') expect(metrics.limiter).toBeUndefined()
  })
})
