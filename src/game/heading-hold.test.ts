import { describe, expect, test } from 'bun:test'
import { neutralInput } from './controls'
import { HeadingHold, handsOff, headingHold, parallelWindow } from './heading-hold'
import { CarPhysics, type Input } from './physics'
import { roadCoordinates } from './road'
import { stilled } from './wind-trials'
import { angleDifference, defaults, type Settings, type Vehicle, World } from './world'

const step = 1 / 120
const throttle: Input = { ...neutralInput, throttle: 1 }

function settle(hold: HeadingHold, yaw: number, speed = 30) {
  hold.trim({ yaw, yawRate: 0, speed }, 0, true, 2.7, 0.2)
}

describe('the heading hold', () => {
  test('remembers the heading once the wheel is centred and the car is quiet', () => {
    const hold = new HeadingHold()
    expect(hold.heading).toBeNull()
    hold.trim({ yaw: 0.2, yawRate: headingHold.quiet * 2, speed: 30 }, 0, true, 2.7, 0.2)
    expect(hold.heading).toBeNull()
    settle(hold, 0.3)
    expect(hold.heading).toBe(0.3)
  })

  test('steers back toward the remembered heading, against the error', () => {
    const hold = new HeadingHold()
    settle(hold, 0)
    expect(hold.trim({ yaw: 0.01, yawRate: 0, speed: 30 }, 0, true, 2.7, 0.2)).toBeLessThan(0)
    expect(hold.trim({ yaw: -0.01, yawRate: 0, speed: 30 }, 0, true, 2.7, 0.2)).toBeGreaterThan(0)
  })

  test('never asks for more than a share of the grip or its own ceiling', () => {
    const hold = new HeadingHold()
    settle(hold, 0, 150)
    const grip = 0.002
    const trim = hold.trim({ yaw: 0.1, yawRate: 0, speed: 150 }, 0, true, 2.7, grip)
    expect(Math.abs(trim)).toBeLessThanOrEqual(grip * headingHold.gripShare + 1e-12)
    const slow = new HeadingHold()
    settle(slow, 0, 5)
    expect(
      Math.abs(slow.trim({ yaw: 0.15, yawRate: 0, speed: 5 }, 0, true, 2.7, 1)),
    ).toBeLessThanOrEqual(headingHold.most)
  })

  test('lets go the moment the driver steers and takes the new heading afterwards', () => {
    const hold = new HeadingHold()
    settle(hold, 0)
    expect(hold.trim({ yaw: 0.05, yawRate: 0.2, speed: 30 }, 0.1, false, 2.7, 0.2)).toBe(0)
    expect(hold.heading).toBeNull()
    settle(hold, 0.4)
    expect(hold.heading).toBe(0.4)
  })

  test('accepts a heading it was knocked far away from instead of fighting back', () => {
    const hold = new HeadingHold()
    settle(hold, 0)
    const knocked = headingHold.release + 0.05
    expect(hold.trim({ yaw: knocked, yawRate: 0, speed: 30 }, 0, true, 2.7, 0.2)).toBe(0)
    expect(hold.heading).toBe(knocked)
  })

  test('lines up with a road it is nearly parallel to and leaves a chosen angle alone', () => {
    const hold = new HeadingHold()
    const road = 0.2
    const nearly = road + headingHold.parallel / 2
    hold.trim({ yaw: nearly, yawRate: 0, speed: 30 }, 0, true, 2.7, 0.2, road)
    expect(hold.heading).toBe(road)
    expect(hold.trim({ yaw: nearly, yawRate: 0, speed: 30 }, 0, true, 2.7, 0.2, road)).toBeLessThan(
      0,
    )
    const angled = new HeadingHold()
    const chosen = road + headingHold.parallel * 3
    angled.trim({ yaw: chosen, yawRate: 0, speed: 30 }, 0, true, 2.7, 0.2, road)
    expect(angled.heading).toBe(chosen)
  })

  test('at very high speed lines up with the road from the angle a lane change leaves', () => {
    expect(parallelWindow(10)).toBe(headingHold.parallel)
    expect(parallelWindow(headingHold.fast)).toBe(headingHold.parallel)
    for (const speed of [125, 167]) {
      expect(parallelWindow(speed) * speed).toBeCloseTo(headingHold.drift, 6)
      const hold = new HeadingHold()
      const road = 0.1
      const turned = road + 0.02
      hold.trim({ yaw: turned, yawRate: 0, speed }, 0, true, 2.7, 0.001, road)
      expect(hold.heading).toBe(road)
      expect(hold.trim({ yaw: turned, yawRate: 0, speed }, 0, true, 2.7, 0.001, road)).toBeLessThan(
        0,
      )
    }
  })

  test('counts keys, sticks and touch as hands off only when nothing is pressed', () => {
    expect(handsOff(0, null)).toBe(true)
    expect(handsOff(0, 'digital')).toBe(true)
    expect(handsOff(0, 'analog')).toBe(true)
    expect(handsOff(0.2, 'analog')).toBe(false)
    expect(handsOff(0, 'mouse')).toBe(false)
    expect(handsOff(0, 'automatic')).toBe(false)
  })
})

function wander(overrides: Partial<Settings>, offset: number, seconds = 30) {
  const settings: Settings = { ...defaults, roadMode: 'straight', ...overrides }
  const world = new World(settings)
  const car = new CarPhysics(world)
  car.reset(300)
  car.x += offset
  car.suspension.reset(car)
  let farthest = 0
  for (let index = 0; index < seconds * 120; index++) {
    car.update(step, throttle, settings)
    farthest = Math.max(farthest, Math.abs(roadCoordinates(world, car.x, car.s).distance - offset))
  }
  return { farthest, car }
}

describe('driving straight with no steering input', () => {
  const cars: Vehicle[] = ['touring', 'supercar', 'hatchback', 'bus']

  test('puddles do not pull any car off its line on a wet straight', () => {
    for (const vehicle of cars)
      for (const offset of [0, 1.4]) {
        const { farthest, car } = stilled(true, () => wander({ vehicle, weather: 'rain' }, offset))
        expect(farthest).toBeLessThan(0.25)
        expect(car.hits).toBe(0)
      }
  })

  test('potholes do not turn the car on a broken straight', () => {
    for (const vehicle of cars) {
      const { farthest, car } = wander({ vehicle, roadWear: 'broken' }, 0)
      expect(farthest).toBeLessThan(1)
      expect(Math.abs(car.yaw)).toBeLessThan(0.01)
      expect(car.hits).toBe(0)
    }
  })

  test('a storm on a broken alpine straight leaves the supercar in its lane', () => {
    const { farthest, car } = stilled(true, () =>
      wander(
        { vehicle: 'supercar', landscape: 'alpine', weather: 'storm', roadWear: 'broken' },
        1.2,
      ),
    )
    expect(farthest).toBeLessThan(1)
    expect(car.hits).toBe(0)
  })

  test('two taps to change lane leave the car parallel to the road, not creeping across it', () => {
    const settings: Settings = { ...defaults, roadMode: 'straight' }
    const world = new World(settings)
    const car = new CarPhysics(world)
    car.reset(300)
    car.speed = 32
    const drive = (steps: number, steer: number) => {
      for (let index = 0; index < steps; index++)
        car.update(step, { ...throttle, steer, steeringSource: steer ? 'digital' : null }, settings)
    }
    drive(120, 0)
    drive(18, 1)
    drive(90, 0)
    drive(18, -1)
    drive(240, 0)
    const settled = roadCoordinates(world, car.x, car.s)
    expect(Math.abs(settled.distance)).toBeGreaterThan(0.3)
    expect(Math.abs(angleDifference(car.yaw, settled.road.yaw))).toBeLessThan(0.0005)
    drive(720, 0)
    const later = roadCoordinates(world, car.x, car.s)
    expect(Math.abs(later.distance - settled.distance)).toBeLessThan(0.02)
  })

  test('a tap still turns the car and the new heading is then held', () => {
    const settings: Settings = { ...defaults, roadMode: 'straight', weather: 'rain' }
    const car = new CarPhysics(new World(settings))
    car.reset(300)
    car.speed = 25
    for (let index = 0; index < 12; index++)
      car.update(step, { ...throttle, steer: 1, steeringSource: 'digital' }, settings)
    for (let index = 0; index < 120; index++) car.update(step, throttle, settings)
    const turned = car.yaw
    expect(turned).toBeGreaterThan(0.01)
    for (let index = 0; index < 360; index++) car.update(step, throttle, settings)
    expect(Math.abs(car.yaw - turned)).toBeLessThan(0.002)
  })
})
