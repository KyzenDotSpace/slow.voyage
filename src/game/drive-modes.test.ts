import { expect, test } from 'bun:test'
import {
  type DriveMode,
  LaunchControl,
  launchControl,
  modeTuning,
  nextDriveMode,
  pedalMap,
} from './drive-modes'
import { CarPhysics, type Input } from './physics'
import { decodeSettings } from './settings'
import { rosterEntry } from './vehicle-roster'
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

function parked(driveMode: DriveMode, extra: Partial<Settings> = {}) {
  const settings: Settings = { ...defaults, driveMode, ...extra }
  const car = new CarPhysics(new Flat(settings))
  for (let i = 0; i < 240; i++) car.update(step, rest, settings)
  return { car, settings }
}

function sprint(driveMode: DriveMode, launch: boolean, extra: Partial<Settings> = {}) {
  const { car, settings } = parked(driveMode, extra)
  const revs: number[] = []
  if (launch)
    for (let i = 0; i < 180; i++) {
      car.update(step, { ...rest, throttle: 1, brake: 1 }, settings)
      if (i > 90) revs.push(car.gearbox.rpm)
    }
  const armed = car.launch.phase
  let time = 0
  let spinning = 0
  while (car.speed < 100 / 3.6 && time < 20) {
    car.update(step, { ...rest, throttle: 1 }, settings)
    time += step
    if (car.suspension.wheels.some((wheel) => wheel.spinning)) spinning += step
  }
  return { time, spinning, armed, revs, car }
}

test('the mode key cycles comfort, sport and track and settings keep the choice', () => {
  expect(nextDriveMode('comfort')).toBe('sport')
  expect(nextDriveMode('sport')).toBe('track')
  expect(nextDriveMode('track')).toBe('comfort')
  expect(decodeSettings({ driveMode: 'track' }).driveMode).toBe('track')
  expect(decodeSettings({ driveMode: 'rocket' }).driveMode).toBe('comfort')
})

test('sharper modes give more torque for the same part pedal', () => {
  expect(pedalMap(0.5, 'comfort')).toBe(0.5)
  expect(pedalMap(0.5, 'sport')).toBeGreaterThan(0.5)
  expect(pedalMap(0.5, 'track')).toBeGreaterThan(pedalMap(0.5, 'sport'))
  expect(pedalMap(1, 'track')).toBe(1)
})

test('launch control arms on brake and throttle at a standstill and bounces on its limiter', () => {
  const { armed, revs, car } = sprint('sport', true)
  expect(armed).toBe('armed')
  const { idle, redline } = car.gearbox.profile
  const ceiling = idle + (redline - idle) * launchControl.revs
  expect(Math.max(...revs)).toBeLessThanOrEqual(ceiling + 1)
  expect(Math.max(...revs)).toBeGreaterThan(ceiling * 0.97)
  expect(Math.max(...revs) - Math.min(...revs)).toBeGreaterThan(ceiling * 0.05)
  expect(sprint('comfort', true).armed).toBe('idle')
})

test('a launch beats a plain wide open start, and track mode spins its tyres without it', () => {
  const muscle = rosterEntry('Ford Mustang GT')?.patch ?? {}
  const plain = sprint('track', false, muscle)
  const launched = sprint('track', true, muscle)
  expect(plain.spinning).toBeGreaterThan(1)
  expect(launched.spinning).toBe(0)
  expect(launched.time).toBeLessThan(plain.time - 0.4)
  expect(launched.time).toBeLessThan(sprint('sport', false, muscle).time)
})

test('launch control lets go once the driver lifts or the car is up to speed', () => {
  const control = new LaunchControl()
  const pinned = { throttle: 1, brake: 1 }
  control.update('sport', pinned, 0, step)
  expect(control.update('sport', { throttle: 1, brake: 0 }, 0, step)).toBe('launching')
  expect(control.update('sport', { throttle: 1, brake: 0 }, 10, step)).toBe('launching')
  expect(control.update('sport', { throttle: 0.2, brake: 0 }, 12, step)).toBe('idle')
  control.update('track', pinned, 0, step)
  control.update('track', { throttle: 1, brake: 0 }, 0, step)
  expect(control.update('track', { throttle: 1, brake: 0 }, launchControl.done + 1, step)).toBe(
    'idle',
  )
})

test('sport and track hold each gear to higher revs than comfort under a light pedal', () => {
  const shiftRevs = (driveMode: DriveMode) => {
    const { car, settings } = parked(driveMode)
    let before = car.gearbox.rpm
    for (let i = 0; i < 120 * 12; i++) {
      car.update(step, { ...rest, throttle: 0.35 }, settings)
      if (car.gearbox.gear > 1) return before
      before = car.gearbox.rpm
    }
    return before
  }
  const comfort = shiftRevs('comfort')
  expect(shiftRevs('sport')).toBeGreaterThan(comfort * 1.1)
  expect(shiftRevs('track')).toBeGreaterThanOrEqual(shiftRevs('sport'))
})

test('stability control catches a power slide in comfort but stands aside in track', () => {
  const corner = (driveMode: DriveMode) => {
    const { car, settings } = parked(driveMode, { weather: 'rain' })
    car.speed = 12
    let correction = 0
    let lamp = false
    for (let i = 0; i < 240; i++) {
      car.update(step, { ...rest, throttle: 1, steer: 0.5, steeringSource: 'analog' }, settings)
      correction += car.stability
      lamp ||= car.telemetry().stability
    }
    return { correction, lamp }
  }
  const comfort = corner('comfort')
  expect(comfort.correction).toBeGreaterThan(0)
  expect(comfort.lamp).toBe(true)
  expect(modeTuning.track.stability).toBeNull()
  expect(corner('track').lamp).toBe(false)
})
