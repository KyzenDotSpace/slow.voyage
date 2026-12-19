import { describe, expect, it } from 'bun:test'
import { CarPhysics, type Input } from './physics'
import { stickShift } from './powertrain'
import { levelRoad } from './road-fixture'
import { defaults, type Settings, World } from './world'

const rest: Input = {
  throttle: 0,
  boost: false,
  brake: 0,
  steer: 0,
  steeringSource: null,
  handbrake: false,
  regenBrake: 0,
}

function parked(changes: Partial<Settings> = {}) {
  const settings: Settings = {
    ...defaults,
    roadMode: 'straight',
    transmission: 'manual',
    ...changes,
  }
  const world = new World(settings)
  const car = new CarPhysics(world)
  car.reset(levelRoad(world, 300))
  car.update(1 / 60, rest, settings)
  return { car, settings }
}

function hold(car: CarPhysics, settings: Settings, input: Partial<Input>, seconds: number) {
  for (let step = 0; step < seconds * 60; step++)
    car.update(1 / 60, { ...rest, manual: true, ...input }, settings)
}

function into(car: CarPhysics, settings: Settings, gear: number) {
  while (car.gearbox.gear !== gear) {
    hold(car, settings, { shift: Math.sign(gear - car.gearbox.gear) }, 1 / 60)
    hold(car, settings, {}, car.gearbox.profile.shiftSeconds + 0.05)
  }
}

describe('stalling a manual', () => {
  it('stalls pulling away in third, not just sitting in gear, and stays dead until restarted', () => {
    const { car, settings } = parked()
    into(car, settings, 5)
    hold(car, settings, {}, 2)
    expect(car.gearbox.stalled).toBe(false)
    into(car, settings, 3)
    hold(car, settings, { throttle: 0.6 }, 1.5)
    expect(car.gearbox.stalled).toBe(true)
    expect(car.telemetry().stalled).toBe(true)
    hold(car, settings, { throttle: 1 }, 2)
    expect(car.gearbox.rpm).toBeLessThan(50)
    expect(Math.abs(car.speed)).toBeLessThan(0.3)
  })

  it('pulls away in first and second without stalling', () => {
    for (const gear of [1, 2]) {
      const { car, settings } = parked()
      into(car, settings, gear)
      hold(car, settings, { throttle: 0.8 }, 4)
      expect(car.gearbox.stalled).toBe(false)
      expect(car.speed).toBeGreaterThan(5)
    }
  })

  it('stalls coasting to a crawl in fourth, but not when braking to a stop', () => {
    const { car, settings } = parked()
    hold(car, settings, { throttle: 1 }, 2)
    into(car, settings, 4)
    hold(car, settings, { throttle: 1 }, 5)
    expect(car.gearbox.stalled).toBe(false)
    hold(car, settings, {}, 40)
    expect(car.gearbox.stalled).toBe(true)

    const braked = parked()
    hold(braked.car, braked.settings, { throttle: 1 }, 2)
    into(braked.car, braked.settings, 4)
    hold(braked.car, braked.settings, { throttle: 1 }, 5)
    hold(braked.car, braked.settings, { brake: 1 }, 6)
    expect(braked.car.gearbox.stalled).toBe(false)
  })

  it('cranks back to life in first or neutral and drives away', () => {
    const { car, settings } = parked()
    into(car, settings, 3)
    hold(car, settings, { throttle: 0.6 }, 1.5)
    expect(car.gearbox.stalled).toBe(true)
    hold(car, settings, { neutral: true }, 0.5)
    const starts = car.gearbox.starts
    expect(car.gearbox.crank()).toBe(true)
    expect(car.gearbox.crank()).toBe(false)
    expect(car.gearbox.starts).toBe(starts + 1)
    hold(car, settings, { neutral: true }, stickShift.stall.crank * 0.5)
    expect(car.gearbox.stalled).toBe(true)
    expect(car.gearbox.rpm).toBeGreaterThan(100)
    hold(car, settings, { neutral: true }, stickShift.stall.crank)
    expect(car.gearbox.stalled).toBe(false)
    expect(car.gearbox.rpm).toBeGreaterThan(car.gearbox.profile.idle * 0.9)
    into(car, settings, 1)
    hold(car, settings, { throttle: 0.8 }, 3)
    expect(car.gearbox.stalled).toBe(false)
    expect(car.speed).toBeGreaterThan(5)
  })

  it('never stalls with the automatic gearbox, which also clears a stall', () => {
    const { car, settings } = parked()
    into(car, settings, 3)
    hold(car, settings, { throttle: 0.6 }, 1.5)
    expect(car.gearbox.stalled).toBe(true)
    const automatic = { ...settings, transmission: 'automatic' as const }
    hold(car, automatic, { manual: false, throttle: 0.8 }, 3)
    expect(car.gearbox.stalled).toBe(false)
    expect(car.speed).toBeGreaterThan(5)
  })
})
