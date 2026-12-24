import { expect, test } from 'bun:test'
import { neutralInput } from './controls'
import { CarPhysics, type Input, reverseSelect } from './physics'
import { defaults, type Settings, vehicles, World } from './world'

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

function settled(settings: Settings) {
  const car = new CarPhysics(new Flat(settings))
  car.trunks = () => []
  car.reset(0)
  for (let i = 0; i < 240; i++) car.update(step, rest, settings)
  return car
}

test.each(vehicles)(
  '%s brakes to a stop, waits for reverse to engage, then backs up',
  (vehicle) => {
    const settings: Settings = { ...defaults, vehicle }
    const car = settled(settings)
    car.speed = 8
    let stopped = Number.NaN
    let backing = Number.NaN
    let gearWhileWaiting = ''
    for (let i = 0; i < 6 / step; i++) {
      car.update(step, { ...rest, brake: 1 }, settings)
      const time = (i + 1) * step
      if (Number.isNaN(stopped) && Math.abs(car.speed) < 0.05) stopped = time
      if (
        !Number.isNaN(stopped) &&
        Number.isNaN(backing) &&
        time - stopped < reverseSelect.dwell / 2
      )
        gearWhileWaiting = car.telemetry().gear
      if (Number.isNaN(backing) && car.speed < -0.05) backing = time
    }
    expect(backing - stopped).toBeGreaterThanOrEqual(reverseSelect.dwell - step)
    expect(backing - stopped).toBeLessThan(reverseSelect.dwell + 0.3)
    expect(gearWhileWaiting).not.toBe('R')
    expect(car.telemetry().gear).toBe('R')
    expect(car.speed).toBeLessThan(-1)
  },
)

test('letting go of the brake while waiting cancels the reverse selection', () => {
  const settings: Settings = { ...defaults }
  const car = settled(settings)
  for (let i = 0; i < Math.round((reverseSelect.dwell * 0.75) / step); i++)
    car.update(step, { ...rest, brake: 1 }, settings)
  car.update(step, rest, settings)
  for (let i = 0; i < Math.round((reverseSelect.dwell * 0.75) / step); i++)
    car.update(step, { ...rest, brake: 1 }, settings)
  expect(car.speed).toBeGreaterThan(-0.05)
})

test('a manual gearbox put in reverse backs up without the automatic wait', () => {
  const settings: Settings = { ...defaults }
  const car = settled(settings)
  let backing = Number.NaN
  for (let i = 0; i < 2 / step; i++) {
    car.update(step, { ...rest, manual: true, shift: i === 0 ? -1 : 0, brake: 1 }, settings)
    if (Number.isNaN(backing) && car.speed < -0.05) backing = (i + 1) * step
  }
  expect(car.gearbox.gear).toBeLessThan(0)
  expect(backing).toBeLessThan(reverseSelect.dwell)
})

test('steering right while reversing swings the nose the opposite way to driving forward', () => {
  const settings: Settings = { ...defaults }
  const turn = (pedal: Partial<Input>) => {
    const car = settled(settings)
    for (let i = 0; i < 1.5 / step; i++) car.update(step, { ...rest, ...pedal }, settings)
    const yaw = car.yaw
    for (let i = 0; i < 1 / step; i++)
      car.update(step, { ...rest, ...pedal, steer: 1, steeringSource: 'digital' }, settings)
    return car.yaw - yaw
  }
  const forward = turn({ throttle: 0.15 })
  const backward = turn({ brake: 0.4 })
  expect(Math.abs(forward)).toBeGreaterThan(0.1)
  expect(Math.abs(backward)).toBeGreaterThan(0.1)
  expect(Math.sign(forward)).toBe(-Math.sign(backward))
})

test('autodrive backs up without the automatic wait so its manoeuvres stay quick', () => {
  const settings: Settings = { ...defaults }
  const car = settled(settings)
  let backing = Number.NaN
  for (let i = 0; i < 2 / step; i++) {
    car.update(step, { ...rest, brake: 1, steeringSource: 'automatic' }, settings)
    if (Number.isNaN(backing) && car.speed < -0.05) backing = (i + 1) * step
  }
  expect(backing).toBeLessThan(reverseSelect.dwell / 2)
})
