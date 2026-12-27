import { expect, test } from 'bun:test'
import { type CarBox, strikeCar, type TrafficBody } from './traffic'

const footprint = { halfWidth: 1, front: 2, rear: 2 }
const body = (changes: Partial<TrafficBody>): TrafficBody => ({
  x: 0,
  s: 0,
  yaw: 0,
  speed: 0,
  lateralSpeed: 0,
  impact: 0,
  hits: 0,
  hitStrength: 0,
  hitMaterial: 'rail',
  hitMass: 0,
  hitBroke: false,
  ...changes,
})
const box = (changes: Partial<CarBox>): CarBox => ({
  x: 0,
  along: 3.8,
  yaw: 0,
  speed: 0,
  halfLength: 2,
  halfWidth: 1,
  ...changes,
})

test('two friends who meet each see their own half of the same crash', () => {
  const rear = body({ speed: 20 })
  const front = body({ s: 3.8 })
  strikeCar(rear, footprint, box({}), 1500, 1500)
  strikeCar(front, footprint, box({ along: 0, speed: 20 }), 1500, 1500)
  expect(rear.hits).toBe(1)
  expect(front.hits).toBe(1)
  expect(rear.speed + front.speed).toBeCloseTo(20, 5)
  expect(front.speed).toBeGreaterThan(rear.speed)
})

test('a bus shoves a small car harder than the car shoves the bus', () => {
  const small = body({ s: 3.8 })
  const heavy = body({ speed: 20 })
  strikeCar(small, footprint, box({ along: 0, speed: 20 }), 1250, 9400)
  strikeCar(heavy, footprint, box({}), 9400, 1250)
  expect(small.speed).toBeGreaterThan(18)
  expect(heavy.speed).toBeGreaterThan(15)
})

test('cars side by side with room between them do not touch', () => {
  const mine = body({ speed: 20 })
  expect(strikeCar(mine, footprint, box({ x: 2.1, along: 0 }), 1500, 1500)).toBeNull()
  expect(mine.speed).toBe(20)
})
