import { describe, expect, test } from 'bun:test'
import { neutralInput } from './controls'
import { fitCar } from './engines'
import { CarPhysics, type Input } from './physics'
import published from './published-drive.json'
import { tumble } from './rollover'
import { steeringLimit } from './steering'
import { rosterEntry } from './vehicle-roster'
import { defaults, type Settings, World } from './world'

interface Range {
  low: number
  high?: number
}

type Figure = 'zeroToHundred' | 'topSpeed' | 'brake' | 'skidpad'

const figures = published as Record<string, Partial<Record<Figure, Range>>>
const tolerance = 0.15
const step = 1 / 120
const rest: Input = { ...neutralInput }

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

function settingsFor(key: string): Settings {
  const entry = rosterEntry(key)
  if (!entry) throw new Error(`no roster entry ${key}`)
  return { ...defaults, ...entry.patch, driveMode: 'sport' }
}

function flatCar(settings: Settings) {
  const car = new CarPhysics(new FlatWorld(settings))
  car.trunks = () => []
  car.reset(0)
  return car
}

function sprint(settings: Settings, launch: boolean) {
  const car = flatCar(settings)
  for (let frame = 0; frame < 240; frame++) car.update(step, rest, settings)
  if (launch)
    for (let frame = 0; frame < 180; frame++)
      car.update(step, { ...rest, throttle: 1, brake: 1 }, settings)
  let seconds = 0
  while (car.speed < 100 / 3.6 && seconds < 40) {
    car.update(step, { ...rest, throttle: 1 }, settings)
    seconds += step
  }
  return seconds
}

function zeroToHundred(settings: Settings) {
  return Math.min(sprint(settings, false), sprint(settings, true))
}

function topSpeed(settings: Settings, published: number) {
  const car = flatCar(settings)
  car.speed = (published / 3.6) * 0.8
  let best = 0
  for (let frame = 0; frame < 40 / step; frame++) {
    car.update(step, { ...rest, throttle: 1 }, settings)
    best = Math.max(best, car.speed)
  }
  return best * 3.6
}

function brake(settings: Settings) {
  const car = flatCar(settings)
  for (let frame = 0; frame < 120; frame++) {
    car.speed = 100 / 3.6
    car.update(step, rest, settings)
  }
  car.speed = 100 / 3.6
  const start = car.s
  while (car.speed > 0.05) car.update(step, { ...rest, brake: 1 }, settings)
  return car.s - start
}

function skidpad(settings: Settings, radius = 45.72) {
  const car = flatCar(settings)
  const { wheelbase } = fitCar(settings).metrics
  car.speed = 6
  const window: number[] = []
  let best = 0
  let lost = 0
  for (let frame = 0; frame < 240 / step; frame++) {
    const seconds = frame * step
    const theta = Math.atan2(car.s, radius - car.x)
    const ahead = theta + (6 + Math.abs(car.speed) * 0.4) / radius
    const px = radius - radius * Math.cos(ahead) - car.x
    const ps = radius * Math.sin(ahead) - car.s
    const right = px * Math.cos(car.yaw) + ps * Math.sin(car.yaw)
    const curvature = (-2 * right) / (px * px + ps * ps)
    const steer = Math.atan(wheelbase * curvature) / steeringLimit(car.speed, settings.vehicle)
    const error = 6 + 0.12 * seconds - car.speed
    car.update(
      step,
      {
        ...rest,
        steer: Math.max(-1, Math.min(1, steer)),
        steeringSource: 'automatic',
        throttle: Math.max(0, Math.min(1, error * 0.6 + 0.15)),
      },
      settings,
    )
    const r = Math.hypot(car.x - radius, car.s)
    const slip = Math.abs(car.lateralSpeed) / Math.max(1, Math.abs(car.speed))
    const steady = Math.abs((Math.abs(car.yawRate) * radius) / Math.max(1, car.speed) - 1) < 0.08
    const holding =
      Math.abs(r - radius) < 2 && slip < 0.15 && steady && Math.abs(car.roll) < tumble.tipped
    window.push(holding ? (car.speed * car.speed) / r : 0)
    if (window.length > 120) window.shift()
    if (window.length === 120 && window.every((value) => value > 0))
      best = Math.max(best, window.reduce((sum, value) => sum + value, 0) / 120)
    lost = !holding && seconds > 8 ? lost + step : 0
    if (lost > 0.5 || Math.abs(car.roll) > tumble.tipped) break
  }
  return best / 9.81
}

function expectWithin(measured: number, range: Range) {
  expect(measured).toBeGreaterThanOrEqual(range.low * (1 - tolerance))
  if (range.high !== undefined) expect(measured).toBeLessThanOrEqual(range.high * (1 + tolerance))
}

function pinned(figure: Figure) {
  return Object.entries(figures).flatMap(([key, row]) => {
    const range = row[figure]
    return range ? [[key, range] as const] : []
  })
}

describe('every vehicle drives within 15 percent of its published figures', () => {
  test.each(pinned('zeroToHundred'))('%s reaches 100 km/h in its published time', (key, range) => {
    expectWithin(zeroToHundred(settingsFor(key)), range)
  })

  test.each(pinned('brake'))('%s stops from 100 km/h in its published distance', (key, range) => {
    expectWithin(brake(settingsFor(key)), range)
  })

  test.each(pinned('skidpad'))('%s holds its published lateral grip', (key, range) => {
    expectWithin(skidpad(settingsFor(key)), range)
  })

  test.each(pinned('topSpeed').filter(([key]) => key.startsWith('class:')))(
    '%s reaches its published top speed',
    (key, range) => {
      expectWithin(topSpeed(settingsFor(key), range.low), range)
    },
  )
})
