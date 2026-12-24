import { expect, test } from 'bun:test'
import { neutralInput } from './controls'
import { Flow, type FlowPose, flowLayout } from './flow'
import { nitroLayout } from './nitro'
import { CarPhysics, type Input } from './physics'
import { defaults, type Settings, World } from './world'

const step = 1 / 120
const limit = 4
const cruising: FlowPose = { speed: 20, impact: 0, scrape: 0, offroad: false }

function drive(
  flow: Flow,
  seconds: number,
  pose: Partial<FlowPose> = {},
  { pace = 1, braking = 0 } = {},
) {
  const now = { ...cruising, ...pose }
  const turn = now.speed > 0 ? (limit * pace * pace * step) / now.speed : 0
  for (let i = 0; i < Math.round(seconds / step); i++)
    flow.update(now, braking, i * turn, limit, step)
  return flow.level
}

function flowing() {
  const flow = new Flow()
  flow.level = 1
  return flow
}

test('corners held near the road limit build full flow, either way round', () => {
  const flow = new Flow()
  expect(drive(flow, 2)).toBeGreaterThan(0.1)
  expect(drive(flow, 1 / flowLayout.rise)).toBe(1)
  const left = new Flow()
  for (let i = 0; i < 240; i++) left.update(cruising, 0, -i * limit * step * 0.05, limit, step)
  expect(left.level).toBeGreaterThan(0.1)
})

test('a faster corner earns more and a lazy one earns nothing', () => {
  const brisk = drive(new Flow(), 3, {}, { pace: 0.9 })
  const steady = drive(new Flow(), 3, {}, { pace: 0.75 })
  expect(brisk).toBeGreaterThan(steady)
  expect(steady).toBeGreaterThan(0)
  expect(drive(new Flow(), 3, {}, { pace: 0.5 })).toBe(0)
})

test('a straight taken at speed neither earns nor costs flow', () => {
  expect(drive(new Flow(), 10, {}, { pace: 0 })).toBe(0)
  expect(drive(flowing(), 10, {}, { pace: 0 })).toBe(1)
})

test.each<[string, Partial<FlowPose>, number]>([
  ['a crash', { impact: 1 }, 0],
  ['the verge', { offroad: true }, 0],
  ['a rail', { scrape: 20 }, 0],
  ['crawling', { speed: 3 }, 0],
  ['reversing', { speed: -12 }, 0],
  ['hard braking', {}, 1],
])('%s costs flow and earns none, even in a corner', (_name, pose, braking) => {
  expect(drive(flowing(), 0.5, pose, { braking })).toBeLessThan(0.95)
  expect(drive(new Flow(), 1, pose, { braking })).toBe(0)
})

test('light braking and engine shudder leave flow alone', () => {
  expect(drive(flowing(), 2, { impact: 0.1 }, { braking: 0.4 })).toBe(1)
})

test('leaving and rejoining the road does not count as a corner', () => {
  const flow = new Flow()
  flow.update(cruising, 0, 0, limit, step)
  flow.update({ ...cruising, offroad: true }, 0, Number.NaN, limit, step)
  flow.update(cruising, 0, 1.2, limit, step)
  expect(flow.level).toBe(0)
})

test('the refill factor runs from 1 without flow to 2.5 at full flow', () => {
  const flow = new Flow()
  expect(flow.refill).toBe(1)
  flow.level = 0.5
  expect(flow.refill).toBe(1.75)
  flow.level = 1
  expect(flow.refill).toBe(2.5)
  flow.reset()
  expect(flow.refill).toBe(1)
})

function trip(source: Input['steeringSource'], seconds: number, level = 0) {
  const settings: Settings = { ...defaults, traffic: 'off', seed: 7 }
  const car = new CarPhysics(new World(settings))
  car.reset(300)
  car.flow.level = level
  let best = 0
  for (let i = 0; i < seconds / step; i++) {
    car.update(step, { ...car.autoInput(40), steeringSource: source }, settings)
    best = Math.max(best, car.flow.level)
  }
  return { car, best }
}

test('a driver who carries speed through the bends earns flow, autodrive never does', () => {
  expect(trip('analog', 60).best).toBeGreaterThan(0.5)
  expect(trip('automatic', 60).best).toBe(0)
  expect(trip('automatic', step, 1).car.flow.level).toBe(0)
})

test('the car refills its boost faster with flow and a reset drops the flow', () => {
  const settings: Settings = { ...defaults, traffic: 'off' }
  const car = new CarPhysics(new World(settings))
  const refilled = (level: number) => {
    car.speed = 20
    car.flow.level = level
    car.nitro.level = 0.5
    car.update(step, neutralInput, settings)
    return car.nitro.level - 0.5
  }
  expect(refilled(0)).toBeCloseTo(step / nitroLayout.refill, 8)
  expect(refilled(1)).toBeCloseTo((2.5 * step) / nitroLayout.refill, 8)
  car.flow.level = 1
  car.reset()
  expect(car.flow.level).toBe(0)
})
