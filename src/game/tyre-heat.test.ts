import { describe, expect, test } from 'bun:test'
import { bodySlip } from './drift'
import { type Plume, wheelPlume } from './effects'
import { CarPhysics, type Input } from './physics'
import { Pilot } from './pilot'
import { greasySqueal, squealRoughness } from './sound-design'
import {
  ambientTemperature,
  overheat,
  rubberGrip,
  tyreGrip,
  tyreHeat,
  warmTyres,
} from './tyre-heat'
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
const heats = (car: CarPhysics) => car.suspension.wheels.map((wheel) => wheel.heat)
const rears = (car: CarPhysics) =>
  car.suspension.wheels.filter((wheel) => !wheel.front).map((wheel) => wheel.heat)
const fronts = (car: CarPhysics) =>
  car.suspension.wheels.filter((wheel) => wheel.front).map((wheel) => wheel.heat)

function flatCar(settings: Settings = { ...defaults }) {
  const car = new CarPhysics(new Flat(settings))
  for (let i = 0; i < 240; i++) car.update(step, rest, settings)
  return { car, settings }
}

function longDrift(seconds: number) {
  const { car, settings } = flatCar()
  car.speed = 20
  let hottest = 0
  for (let i = 0; i < seconds / step; i++) {
    const time = i * step
    const angle = (Math.abs(bodySlip(car)) * 180) / Math.PI
    const steer = time < 0.6 ? 1 : Math.max(-1, Math.min(1, 0.35 - (angle - 28) * 0.03))
    car.update(
      step,
      {
        ...rest,
        steer,
        steeringSource: 'digital',
        handbrake: time > 0.2 && time < 0.6,
        throttle: time > 0.5 ? 0.9 : 0,
      },
      settings,
    )
    hottest = Math.max(hottest, ...rears(car))
  }
  return { car, settings, hottest }
}

describe('tyre grip', () => {
  test('cold tyres grip less, the window grips fully and scorched tyres go greasy', () => {
    expect(tyreGrip(5)).toBeCloseTo(tyreHeat.cold, 5)
    expect(tyreGrip(30)).toBeLessThan(0.97)
    expect(tyreGrip(tyreHeat.window.from)).toBe(1)
    expect(tyreGrip(tyreHeat.warm)).toBe(1)
    expect(tyreGrip(tyreHeat.window.to)).toBe(1)
    expect(tyreGrip(120)).toBeLessThan(0.95)
    expect(tyreGrip(200)).toBeCloseTo(tyreHeat.greasy, 5)
    for (let t = 0; t < 65; t += 5) expect(tyreGrip(t + 5)).toBeGreaterThanOrEqual(tyreGrip(t))
    for (let t = 100; t < 150; t += 5) expect(tyreGrip(t + 5)).toBeLessThanOrEqual(tyreGrip(t))
  })

  test('on ice the surface limits the grip, not the rubber temperature', () => {
    expect(rubberGrip(5, 1)).toBeCloseTo(tyreHeat.cold, 5)
    expect(rubberGrip(5, 0.2)).toBeGreaterThan(0.98)
    expect(rubberGrip(tyreHeat.warm, 0.2)).toBe(1)
  })

  test('the air is warmer in a summer desert noon than on an alpine winter night', () => {
    const desert = ambientTemperature({
      landscape: 'desert',
      season: 'summer',
      daylight: 'day',
      weather: 'clear',
    })
    const alpine = ambientTemperature({
      landscape: 'alpine',
      season: 'winter',
      daylight: 'night',
      weather: 'rain',
    })
    expect(desert).toBeGreaterThan(30)
    expect(alpine).toBeLessThan(0)
  })

  test('a fresh car on a fresh drive starts on cold tyres and stops longer', () => {
    const stop = (cold: boolean) => {
      const { car, settings } = flatCar()
      if (cold) car.chillTyres(settings)
      car.speed = 25
      const from = car.s
      for (let i = 0; i < 10 / step && car.speed > 0.1; i++)
        car.update(step, { ...rest, brake: 1 }, settings)
      return car.s - from
    }
    const warm = stop(false)
    const cold = stop(true)
    expect(cold).toBeGreaterThan(warm * 1.02)
  })
})

describe('heating and cooling', () => {
  const wheel = () => ({ heat: 20, slip: 0, load: 4000, contact: true })

  test('brisk driving brings cold tyres into the window within a minute and holds them there', () => {
    const tyre = { ...wheel(), slip: 0.05 }
    let warmAt = -1
    for (let i = 0; i < 300 / step; i++) {
      warmTyres([tyre], 4000, 30, 20, false, step)
      if (warmAt < 0 && tyre.heat >= tyreHeat.window.from) warmAt = i * step
    }
    expect(warmAt).toBeGreaterThan(10)
    expect(warmAt).toBeLessThan(60)
    expect(tyre.heat).toBeLessThan(tyreHeat.window.to)
  })

  test('parked tyres cool back toward the air, faster in the rain', () => {
    const dry = { ...wheel(), heat: 120 }
    const wet = { ...wheel(), heat: 120 }
    for (let i = 0; i < 30 / step; i++) {
      warmTyres([dry], 4000, 0, 15, false, step)
      warmTyres([wet], 4000, 0, 15, true, step)
    }
    expect(dry.heat).toBeLessThan(80)
    expect(dry.heat).toBeGreaterThan(15)
    expect(wet.heat).toBeLessThan(dry.heat)
  })

  test('airborne tyres do no work', () => {
    const tyre = { ...wheel(), heat: 30, slip: 1, contact: false }
    warmTyres([tyre], 4000, 30, 30, false, 1)
    expect(tyre.heat).toBeCloseTo(30, 5)
  })
})

describe('drifting', () => {
  test('a long drift heats the rears into the window and then past it, so they go greasy', () => {
    const { car, hottest } = longDrift(16)
    expect(hottest).toBeGreaterThan(tyreHeat.window.to + 5)
    expect(Math.min(...rears(car))).toBeGreaterThan(tyreHeat.window.from)
    expect(Math.max(...fronts(car))).toBeLessThan(tyreHeat.window.to)
    expect(Math.min(...rears(car).map(tyreGrip))).toBeLessThan(0.98)
  })

  test('scorched rears smoke more for the same slip', () => {
    const plume = (heat: number) =>
      wheelPlume(
        {} as Plume,
        { onRoad: true, sand: false, slip: 0.7, locked: false, puddle: 0, contact: true, heat },
        15,
        { wet: false, snowy: false, wading: false, cover: 0, tyres: 0 },
      ).strength
    expect(plume(tyreHeat.warm)).toBeGreaterThan(0)
    expect(plume(tyreHeat.scorch)).toBeGreaterThan(plume(tyreHeat.warm) * 1.6)
    expect(overheat(tyreHeat.warm)).toBe(0)
  })

  test('scorched rears squeal lower and rougher', () => {
    expect(squealRoughness(0.5, 0, 1)).toBeGreaterThan(squealRoughness(0.5, 0, 0) + 0.25)
    expect(greasySqueal.drop).toBeGreaterThan(0.1)
  })

  test('the tyres cool down again once the drift is over', () => {
    const { car, settings } = longDrift(14)
    const hot = Math.max(...rears(car))
    for (let i = 0; i < 40 / step; i++)
      car.update(step, { ...rest, brake: car.speed > 0.5 ? 0.4 : 0 }, settings)
    expect(Math.max(...rears(car))).toBeLessThan(hot - 25)
  })
})

describe('autodrive', () => {
  for (const landscape of ['desert', 'highlands'] as const)
    test(`drives the ${landscape} from cold tyres into the window and never overheats them`, () => {
      const settings: Settings = {
        ...defaults,
        landscape,
        season: 'summer',
        daylight: 'day',
        seed: 4242,
      }
      const car = new CarPhysics(new World(settings))
      car.reset(600, car.drivingOffset)
      car.chillTyres(settings)
      const pilot = new Pilot(3)
      let hottest = 0
      for (let i = 0; i < 150 / step; i++) {
        car.update(step, pilot.drive(car, step), settings)
        hottest = Math.max(hottest, ...heats(car))
      }
      expect(car.speed).toBeGreaterThan(20)
      expect(Math.min(...heats(car))).toBeGreaterThan(tyreHeat.window.from)
      expect(hottest).toBeLessThan(tyreHeat.window.to)
    }, 60000)
})
