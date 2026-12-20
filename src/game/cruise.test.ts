import { describe, expect, test } from 'bun:test'
import { carBodies } from './car-bodies'
import { adjustCruiseSpeed, cruiseLimits } from './cruise'
import { reachableSpeed } from './engines'
import { bikeIds } from './motorcycles'
import { CarPhysics } from './physics'
import { supercarModels } from './supercars'
import { defaults, engineIds, type Settings, vehicles, World } from './world'

class FlatWorld extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
}

const step = 1 / 120
const fastest = [...carBodies].sort((a, b) => b.topSpeed - a.topSpeed)[0]
const cars: [string, Partial<Settings>][] = [
  ...vehicles.map((vehicle): [string, Partial<Settings>] => [vehicle, { vehicle }]),
  ...(fastest
    ? [[fastest.id, { vehicle: fastest.chassis, engineCar: fastest.name }] as [string, Settings]]
    : []),
]
const powers = [0.5, 1, 2]

test.each(['km', 'mi'] as const)(
  'cruise adjustments pause at zero before changing direction in %s',
  (units) => {
    for (const sign of [-1, 1]) {
      const stopped = adjustCruiseSpeed(sign * 0.1, -sign, units, 45)
      expect(stopped).toBe(0)
      expect(Math.sign(adjustCruiseSpeed(stopped, -sign, units, 45))).toBe(-sign)
    }
  },
)

test('cruise adjustments use display units and stop at the vehicle top speed', () => {
  expect(adjustCruiseSpeed(10, 1, 'km', 45)).toBeCloseTo(10 + 5 / 3.6, 8)
  expect(adjustCruiseSpeed(10, -1, 'mi', 45)).toBeCloseTo(10 - 5 / 2.23694, 8)
  expect(adjustCruiseSpeed(44.9, 1, 'km', 45)).toBe(45)
  expect(adjustCruiseSpeed(76.5, 1, 'km', 77.5)).toBe(77.5)
  expect(adjustCruiseSpeed(77.5, 1, 'km', 77.5)).toBe(77.5)
  expect(adjustCruiseSpeed(-4.9, -1, 'mi', 45)).toBe(-5)
})

test('stepping down from a cruise speed above a slower vehicle top speed starts from its top', () => {
  expect(adjustCruiseSpeed(77.5, -1, 'km', 31)).toBeCloseTo(31 - 5 / 3.6, 8)
  expect(adjustCruiseSpeed(77.5, 1, 'km', 31)).toBe(31)
})

test('the stored cruise range covers the top speed of every car, engine and bike at full power', () => {
  let fastestTop = 0
  const check = (choice: Partial<Settings>) => {
    fastestTop = Math.max(fastestTop, reachableSpeed({ ...defaults, ...choice, power: 2 }))
  }
  for (const vehicle of vehicles)
    for (const engine of engineIds)
      for (const supercarModel of supercarModels) check({ vehicle, engine, supercarModel })
  for (const bike of bikeIds) check({ vehicle: 'motorcycle', bike })
  for (const body of carBodies)
    for (const engine of engineIds) check({ vehicle: body.chassis, engineCar: body.name, engine })
  expect(fastestTop).toBeGreaterThan(150)
  expect(fastestTop).toBeLessThan(cruiseLimits.forward)
})

describe('top speed', () => {
  test.each(cars)('%s holds exactly its reachable top speed flat out', (_name, choice) => {
    for (const power of powers) {
      const settings: Settings = { ...defaults, ...choice, roadMode: 'calm', power }
      const car = new CarPhysics(new FlatWorld(settings))
      for (let i = 0; i < 150 / step; i++)
        car.update(step, { ...car.autoInput(0), throttle: 1, brake: 0, regenBrake: 0 }, settings)
      expect(car.speed / reachableSpeed(settings)).toBeCloseTo(1, 2)
    }
  })

  test.each(cars)('%s autospeed holds the top speed on an open road', (_name, choice) => {
    for (const power of powers) {
      const settings: Settings = { ...defaults, ...choice, roadMode: 'calm', power }
      const top = reachableSpeed(settings)
      const car = new CarPhysics(new FlatWorld(settings))
      let reached = Number.POSITIVE_INFINITY
      let peak = 0
      for (let i = 0; i < 100 / step; i++) {
        car.update(step, car.autoInput(cruiseLimits.forward), settings)
        peak = Math.max(peak, car.speed)
        if (car.speed >= top * 0.98) reached = Math.min(reached, i * step)
      }
      expect({ power, reached: reached < 80 }).toEqual({ power, reached: true })
      expect(peak).toBeLessThan(top * 1.005)
      expect(car.speed).toBeGreaterThan(top * 0.99)
    }
  })
})
