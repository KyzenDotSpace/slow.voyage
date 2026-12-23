import { expect, test } from 'bun:test'
import { entryFace, footprints, trunkObstacle } from './collision'
import { neutralInput } from './controls'
import { CarPhysics } from './physics'
import { defaults, type Settings, type Vehicle, World } from './world'

class OpenWorld extends World {
  constructor(settings: Settings) {
    super(settings)
  }
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail(_s: number, _side: number) {
    return false
  }
}

const line = 40
const phases = Array.from({ length: 10 }, (_, index) => index * 0.06)

function charge(vehicle: Vehicle, kmh: number, share: number, phase: number) {
  const settings = { ...defaults, vehicle }
  const car = new CarPhysics(new OpenWorld(settings))
  const { front, halfWidth } = footprints[vehicle]
  car.reset(line - front - 1 - phase)
  car.speed = kmh / 3.6
  car.suspension.reset(car)
  car.trunks = () => [
    { x: halfWidth * share, s: line, radius: 0.09, top: 6, material: 'pole' as const },
  ]
  for (let step = 0; step < 60 && !car.hits; step++) car.update(1 / 120, neutralInput, settings)
  return car
}

for (const vehicle of ['touring', 'motorcycle', 'bus'] as const)
  test.each([60, 130, 200, 280])(`a ${vehicle} at %d km/h never slips past a post`, (kmh) => {
    for (const share of [-0.95, -0.65, 0, 0.3, 0.8, 0.95])
      for (const phase of phases) {
        const car = charge(vehicle, kmh, share, phase)
        expect(car.hits).toBe(1)
        expect(car.speed * 3.6).toBeLessThan(kmh * 0.75)
      }
  })

test('a post is met on the face it came in by', () => {
  const footprint = footprints.touring
  const now = { x: 0, s: 0, yaw: 0 }
  const right = footprint.halfWidth - 0.05
  const ahead = footprint.front - 0.5
  expect(entryFace({ x: 0, s: -0.6, yaw: 0 }, now, footprint, right, ahead)).toMatchObject({
    right: 0,
    forward: 1,
  })
  expect(entryFace({ x: -0.6, s: 0, yaw: 0 }, now, footprint, right, ahead)).toMatchObject({
    right: 1,
    forward: 0,
  })
  expect(
    entryFace({ x: 0, s: 0.6, yaw: 0 }, now, footprint, right, 0.5 - footprint.rear),
  ).toMatchObject({ right: 0, forward: -1 })
  expect(entryFace(now, now, footprint, right, ahead)).toBeNull()
})

test('a post already inside a resting car leaves by the nearest side', () => {
  const footprint = footprints.touring
  const pose = { x: 0, s: 0, yaw: 0, before: { x: 0, s: 0, yaw: 0 } }
  const post = { x: 0.8, s: 0, radius: 0.09, top: 6, material: 'pole' as const }
  expect(trunkObstacle(pose, footprint, post)?.normalX).toBeCloseTo(1)
})

const moves = {
  reversing: { speed: -120 / 3.6, lateralSpeed: 0, yawRate: 0 },
  'sliding sideways': { speed: 0, lateralSpeed: 120 / 3.6, yawRate: 0 },
  'spinning forwards': { speed: 100 / 3.6, lateralSpeed: 0, yawRate: 3 },
}

for (const vehicle of ['touring', 'motorcycle'] as const)
  test.each(Object.entries(moves))(`a ${vehicle} %s into a post always meets it`, (_name, move) => {
    const settings = { ...defaults, vehicle }
    const { front, rear, halfWidth } = footprints[vehicle]
    for (const share of [-0.7, 0, 0.7])
      for (const phase of phases) {
        const car = new CarPhysics(new OpenWorld(settings))
        car.reset(0)
        car.x = 0
        car.suspension.reset(car)
        Object.assign(car, move)
        const away = 0.6 + phase
        const post = move.lateralSpeed
          ? { x: halfWidth + away, s: (front - rear) / 2 + ((front + rear) / 2) * share }
          : { x: halfWidth * share, s: move.speed > 0 ? front + away : -rear - away }
        car.trunks = () => [{ ...post, radius: 0.09, top: 6, material: 'pole' as const }]
        for (let step = 0; step < 60 && !car.hits; step++)
          car.update(1 / 120, neutralInput, settings)
        expect(car.hits).toBe(1)
      }
  })

test.each(['touring', 'motorcycle', 'bus'] as const)(
  'a %s leaning on a post is not thrown and does not crash',
  (vehicle) => {
    const settings = { ...defaults, vehicle }
    const { front, rear, halfWidth } = footprints[vehicle]
    const spots = [
      { x: 0, s: front + 0.085 },
      { x: halfWidth * 0.9, s: front - 0.05 },
      { x: halfWidth + 0.085, s: 0.4 },
      { x: 0, s: -rear - 0.085 },
    ]
    for (const spot of spots)
      for (const pushed of [false, true])
        for (const pedals of [{}, { throttle: 1 }, { brake: 1 }]) {
          const car = new CarPhysics(new OpenWorld(settings))
          car.reset(0)
          car.x = 0
          car.suspension.reset(car)
          car.trunks = () => [{ ...spot, radius: 0.09, top: 6, material: 'pole' as const }]
          const reach = Math.hypot(spot.x, spot.s)
          for (let step = 0; step < 240; step++) {
            if (pushed) {
              car.x += (spot.x / reach) * 0.03
              car.s += (spot.s / reach) * 0.03
            }
            const { x, s } = car
            car.update(1 / 120, { ...neutralInput, ...pedals }, settings)
            expect(Math.hypot(car.x - x, car.s - s) - Math.abs(car.speed) / 120).toBeLessThan(0.2)
          }
          expect(car.hits).toBe(0)
        }
  },
)
