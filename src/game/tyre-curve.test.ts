import { expect, test } from 'bun:test'
import { neutralInput } from './controls'
import { CarPhysics, type Input } from './physics'
import { lockedGrip, slipCurve, slipFalloff } from './tires'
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

const step = 1 / 120
const rest: Input = { ...neutralInput }

function settled(patch: Partial<Settings> = {}) {
  const settings: Settings = { ...defaults, driveMode: 'track', ...patch }
  const car = new CarPhysics(new Flat(settings))
  car.trunks = () => []
  car.reset(0)
  for (let i = 0; i < 240; i++) car.update(step, rest, settings)
  return { car, settings }
}

function sidewaysPull(slipDegrees: number, weather: Settings['weather'] = 'clear') {
  const { car, settings } = settled({ weather })
  const pace = 20
  const slip = (slipDegrees * Math.PI) / 180
  car.speed = pace * Math.cos(slip)
  car.lateralSpeed = pace * Math.sin(slip)
  car.yawRate = 0
  const before = car.lateralSpeed
  car.update(step, rest, settings)
  return (before - car.lateralSpeed) / step
}

test('lateral grip holds up to the peak slip angle and falls away past it', () => {
  const at = (degrees: number) => {
    const angle = (degrees * Math.PI) / 180
    return slipFalloff(20 * Math.sin(angle), 20 * Math.cos(angle), 0.82)
  }
  expect(at(2)).toBe(1)
  expect(at((slipCurve.peak * 180) / Math.PI)).toBeCloseTo(1, 6)
  expect(at(15)).toBeLessThan(1)
  expect(at(25)).toBeLessThan(at(15))
  expect(at(45)).toBeCloseTo(0.82, 6)
  expect(at(80)).toBeCloseTo(0.82, 6)
})

test('a tyre scrubbing at walking pace keeps its full grip', () => {
  expect(slipFalloff(0.3, 0.3, 0.66)).toBeGreaterThan(0.9)
  expect(slipFalloff(0, 0, 0.66)).toBe(1)
})

test('a car sliding well past the peak slip angle pulls less sideways than one at the peak', () => {
  const peak = sidewaysPull(6)
  const sliding = sidewaysPull(40)
  expect(sliding / peak).toBeLessThan(0.9)
  expect(sliding / peak).toBeGreaterThan(lockedGrip.dry - 0.05)
})

test('a wet road loses more of its grip past the peak than a dry one', () => {
  const dry = sidewaysPull(40) / sidewaysPull(6)
  const wet = sidewaysPull(40, 'rain') / sidewaysPull(6, 'rain')
  expect(wet).toBeLessThan(dry - 0.08)
})

test('a handbrake-locked rear axle slides on sliding friction yet still holds the car parked', () => {
  const { car, settings } = settled({ driveMode: 'comfort' })
  const rearLoad = car.suspension.wheels
    .filter((wheel) => !wheel.front)
    .reduce((sum, wheel) => sum + wheel.load, 0)
  const total = car.suspension.wheels.reduce((sum, wheel) => sum + wheel.load, 0)
  car.speed = 15
  const before = car.speed
  for (let i = 0; i < 30; i++) car.update(step, { ...rest, handbrake: true }, settings)
  const deceleration = (before - car.speed) / (30 * step)
  expect(deceleration).toBeLessThan((rearLoad / total) * 9.81 * (lockedGrip.dry + 0.06))
  expect(deceleration).toBeGreaterThan((rearLoad / total) * 9.81 * (lockedGrip.dry - 0.2))
  for (let i = 0; i < 600; i++) car.update(step, { ...rest, handbrake: true }, settings)
  expect(Math.abs(car.speed)).toBeLessThan(0.05)
})
