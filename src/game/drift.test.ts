import { expect, test } from 'bun:test'
import { bodySlip, Drift, drift } from './drift'
import { CarPhysics, type Input } from './physics'
import { defaults, type Settings, World } from './world'

class Flat extends World {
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

const rest: Input = {
  throttle: 0,
  boost: false,
  brake: 0,
  steer: 0,
  steeringSource: null,
  handbrake: false,
  regenBrake: 0,
}
const step = 1 / 120

function slide(plan: (time: number) => Partial<Input>, seconds: number, start = 20) {
  const settings: Settings = { ...defaults }
  const car = new CarPhysics(new Flat(settings))
  for (let i = 0; i < 240; i++) car.update(step, rest, settings)
  car.speed = start
  const angles: number[] = []
  let latched = 0
  for (let i = 0; i < seconds / step; i++) {
    car.update(step, { ...rest, ...plan(i * step) }, settings)
    angles.push((Math.abs(bodySlip(car)) * 180) / Math.PI)
    if (car.drift.active) latched += step
  }
  return { car, angles, latched }
}

const flick = (time: number) => time > 0.2 && time < 0.6
const held = (angles: number[], from: number) =>
  angles.slice(Math.round(from / step)).reduce((sum, angle) => sum + angle, 0) /
  (angles.length - Math.round(from / step))

test('a handbrake flick with throttle holds the car at a drift angle', () => {
  const { car, angles } = slide(
    (time) => ({
      steer: time < 0.6 ? 1 : 0,
      steeringSource: 'digital',
      handbrake: flick(time),
      throttle: time > 0.5 ? 1 : 0,
    }),
    4,
  )
  expect(car.drift.active).toBe(true)
  expect(held(angles, 1.5)).toBeGreaterThan(15)
  expect(Math.max(...angles)).toBeLessThan(50)
  expect(Math.hypot(car.speed, car.lateralSpeed)).toBeGreaterThan(14)
})

test('steering into the slide deepens the angle and countersteer shallows it', () => {
  const plan = (into: number) => (time: number) =>
    ({
      steer: time < 0.6 ? 1 : into,
      steeringSource: 'digital',
      handbrake: flick(time),
      throttle: time > 0.5 ? 1 : 0,
    }) as Partial<Input>
  const deep = held(slide(plan(1), 3).angles, 1.5)
  const neutral = held(slide(plan(0), 3).angles, 1.5)
  const shallow = held(slide(plan(-0.5), 3).angles, 1.5)
  expect(deep).toBeGreaterThan(neutral + 8)
  expect(shallow).toBeLessThan(neutral - 4)
})

test('lifting off the throttle lets the rear grip again and the car straightens', () => {
  const { car, angles } = slide(
    (time) => ({
      steer: time < 0.6 ? 1 : 0,
      steeringSource: 'digital',
      handbrake: flick(time),
      throttle: time > 0.5 && time < 2 ? 1 : 0,
    }),
    4,
  )
  expect(Math.max(...angles.slice(0, Math.round(2 / step)))).toBeGreaterThan(18)
  expect(Math.max(...angles.slice(Math.round(3 / step)))).toBeLessThan(2)
  expect(car.drift.active).toBe(false)
})

test('a handbrake tug at parking speed does not start a drift', () => {
  const { latched } = slide(
    (time) => ({ steer: 1, steeringSource: 'digital', handbrake: flick(time) }),
    1.5,
    drift.entrySpeed - 2,
  )
  expect(latched).toBe(0)
})

test('the drift latch only opens at speed and closes once the slide settles', () => {
  const latch = new Drift()
  const sideways = { speed: 15, lateralSpeed: 6, yawRate: 0.4 }
  expect(latch.update({ ...sideways, speed: 2 }, true, false, true, step)).toBe(false)
  expect(latch.update(sideways, true, false, true, step)).toBe(true)
  const straight = { speed: 15, lateralSpeed: 0, yawRate: 0 }
  let open = 0
  while (latch.update(straight, false, false, true, step)) open += step
  expect(open).toBeGreaterThan(drift.settle - step)
  expect(open).toBeLessThan(drift.settle + 2 * step)
})

function padSlide(vehicle: Settings['vehicle'], catching: boolean) {
  const settings: Settings = { ...defaults, vehicle, driveMode: 'track' }
  const car = new CarPhysics(new Flat(settings))
  for (let i = 0; i < 240; i++) car.update(step, rest, settings)
  car.speed = 60 / 3.6
  const angles: number[] = []
  for (let i = 0; i < 6 / step; i++) {
    const time = i * step
    const angle = (bodySlip(car) * 180) / Math.PI
    const side = Math.sign(angle) || 1
    const excess = Math.abs(angle) - 30
    car.update(
      step,
      {
        ...rest,
        steeringSource: 'analog',
        handbrake: time > 0.15 && time < 0.55,
        steer:
          time < 0.6
            ? 1
            : catching
              ? Math.max(-1, Math.min(1, -side * (Math.abs(angle) / 50 + excess * 0.03)))
              : 0,
        throttle: time < 0.5 ? 0 : catching ? Math.max(0, Math.min(1, 0.7 - excess * 0.06)) : 1,
      },
      settings,
    )
    if (time > 2) angles.push(Math.abs((bodySlip(car) * 180) / Math.PI))
  }
  const mean = angles.reduce((sum, angle) => sum + angle, 0) / angles.length
  const spread = Math.sqrt(
    angles.reduce((sum, angle) => sum + (angle - mean) ** 2, 0) / angles.length,
  )
  return { car, mean, spread, peak: Math.max(...angles) }
}

test('with a pad and no stability aid, a power slide left alone swings wider than one caught with countersteer', () => {
  const loose = padSlide('touring', false)
  const caught = padSlide('touring', true)
  expect(loose.peak).toBeGreaterThan(caught.peak + 5)
  expect(loose.mean).toBeGreaterThan(caught.mean + 4)
  expect(caught.car.drift.active).toBe(true)
  expect(caught.mean).toBeGreaterThan(18)
  expect(caught.spread).toBeGreaterThan(1)
  expect(caught.spread).toBeLessThan(10)
})

test('a front drive hatchback cannot hold a power slide and its throttle pulls it straight', () => {
  const { car, mean } = padSlide('hatchback', true)
  expect(mean).toBeLessThan(6)
  expect(car.drift.active).toBe(false)
})
