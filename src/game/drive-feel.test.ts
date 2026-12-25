import { describe, expect, test } from 'bun:test'
import { gearLabel } from './car-cockpit'
import { neutralInput } from './controls'
import { bodySlip } from './drift'
import { scrubFling, stillPlume, wheelPlume } from './effects'
import { groundGrip, surfaceGrip } from './grip'
import { positionVehicle } from './model'
import { CarPhysics, type Input } from './physics'
import { loadedGrip, slipFor, slipReach, slipRise, tyreCurves } from './tires'
import { vehicleMetrics } from './vehicles'
import { defaults, type Settings, type Vehicle, World } from './world'

type Ground = { onRoad: boolean; sand: boolean; verge: boolean }

const paved: Ground = { onRoad: true, sand: false, verge: false }
const grass: Ground = { onRoad: false, sand: false, verge: false }
const gravel: Ground = { onRoad: false, sand: false, verge: true }
const dunes: Ground = { onRoad: false, sand: true, verge: false }
const step = 1 / 120
const degrees = 180 / Math.PI
const rest: Input = { ...neutralInput }

class Pad extends World {
  constructor(
    settings: Settings,
    private pad: Ground,
  ) {
    super(settings)
  }
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, slopeX: 0, slopeS: 0, ...this.pad }
  }
  override guardrail() {
    return false
  }
}

function start(patch: Partial<Settings>, speed: number, ground = paved) {
  const settings: Settings = { ...defaults, ...patch }
  const car = new CarPhysics(new Pad(settings, ground))
  car.trunks = () => []
  car.reset(0)
  for (let i = 0; i < 240; i++) car.update(step, rest, settings)
  car.speed = speed
  return { car, settings }
}

type Run = ReturnType<typeof start>

function run(
  { car, settings }: Run,
  seconds: number,
  plan: (time: number, car: CarPhysics) => Partial<Input>,
  each?: (time: number) => void,
) {
  for (let i = 0; i < seconds / step; i++) {
    car.update(step, { ...rest, ...plan(i * step, car) }, settings)
    each?.(i * step)
  }
}

const slipOf = (car: CarPhysics) => bodySlip(car) * degrees

describe('tyre grip', () => {
  test('builds with slip angle up to the peak and stays there', () => {
    const at = (angle: number, peak: number) =>
      slipRise(12 * Math.sin(angle), 12 * Math.cos(angle), peak)
    for (const { peak } of Object.values(tyreCurves)) {
      let last = 0
      for (let share = 0; share <= 1; share += 0.1) {
        const grip = at(peak * share, peak)
        expect(grip).toBeGreaterThan(last)
        last = grip
      }
      expect(at(peak, peak)).toBeCloseTo(1, 9)
      expect(at(peak * 2, peak)).toBe(1)
    }
  })

  test('needs more slip on loose ground than on tarmac before it bites', () => {
    const { dry, wet, snow, gravel: stones, grass: turf, sand } = tyreCurves
    expect(wet.peak).toBeGreaterThan(dry.peak)
    expect(turf.peak).toBeGreaterThan(wet.peak)
    for (const loose of [snow, stones, turf, sand]) {
      expect(loose.peak).toBeGreaterThan(dry.peak)
      expect(loose.slide).toBeGreaterThan(wet.slide)
    }
  })

  test('holds a parked or crawling car still', () => {
    expect(slipRise(0.4, 0.4, 0.2)).toBe(1)
    expect(slipRise(0.05, 1.9, 0.2)).toBe(1)
  })

  test('answers in smaller angles as speed builds', () => {
    expect(slipReach(0.1, 8)).toBe(0.1)
    expect(slipReach(0.1, 40)).toBeLessThan(0.05)
  })

  test('gives the slip angle that carries a share of the grip', () => {
    const angle = slipFor(defaults, 0.8, 30)
    const reached = slipRise(30 * Math.sin(angle), 30 * Math.cos(angle), tyreCurves.dry.peak)
    expect(reached).toBeCloseTo(0.8, 2)
    expect(slipFor(defaults, 0, 30)).toBe(0)
  })

  test('falls a little as weight piles onto one tyre', () => {
    expect(loadedGrip(4000, 4000)).toBe(1)
    expect(loadedGrip(7000, 4000)).toBeLessThan(1)
    expect(loadedGrip(1000, 4000)).toBeGreaterThan(1)
    expect(loadedGrip(7000, 4000) * 7000 + loadedGrip(1000, 4000) * 1000).toBeLessThan(8000)
  })
})

function drifted(vehicle: Vehicle) {
  const slide = start({ vehicle }, 18)
  let total = 0
  let samples = 0
  let caught = Number.POSITIVE_INFINITY
  run(
    slide,
    7,
    (time) => ({
      steer: time < 0.6 ? 1 : 0,
      steeringSource: 'digital',
      handbrake: time > 0.2 && time < 0.6,
      throttle: time > 0.5 && time < 4 ? 1 : 0,
    }),
    (time) => {
      const angle = Math.abs(slipOf(slide.car))
      if (time > 1.5 && time < 4) {
        total += angle
        samples++
      }
      if (time > 4 && angle < 3) caught = Math.min(caught, time - 4)
    },
  )
  return { held: total / samples, caught, car: slide.car }
}

describe('drifting', () => {
  test.each(['touring', 'roadster', 'supercar', 'pickup'] as const)(
    'the %s holds a slide on the throttle and straightens smoothly once lifted',
    (vehicle) => {
      const { held, caught, car } = drifted(vehicle)
      expect(held).toBeGreaterThan(12)
      expect(held).toBeLessThan(35)
      expect(caught).toBeGreaterThan(0.2)
      expect(caught).toBeLessThan(1.2)
      expect(Math.abs(slipOf(car))).toBeLessThan(2)
      expect(car.speed).toBeGreaterThan(8)
    },
  )

  test('a front-drive car pulls itself straight where a rear-drive car keeps sliding', () => {
    expect(drifted('hatchback').held).toBeLessThan(5)
    expect(drifted('touring').held).toBeGreaterThan(18)
  })

  test('an all-wheel-drive car slides at a smaller angle than a rear-drive car', () => {
    expect(vehicleMetrics.supercar.drivetrain).toBe('all')
    expect(drifted('supercar').held).toBeLessThan(drifted('touring').held - 3)
  })

  test('counter-steer and throttle hold a chosen angle on an analogue wheel', () => {
    const slide = start({ vehicle: 'touring', driveMode: 'track' }, 18)
    const angles: number[] = []
    let last = 0
    run(
      slide,
      5,
      (time, car) => {
        const slip = slipOf(car)
        const rate = (slip - last) / step
        last = slip
        const wide = Math.abs(slip)
        const counter = -Math.sign(slip) * (wide / 40 + (wide - 25) * 0.02) - rate * 0.004
        return {
          steer: time < 0.6 ? 1 : Math.max(-1, Math.min(1, counter)),
          steeringSource: 'analog',
          handbrake: time > 0.2 && time < 0.6,
          throttle: time > 0.5 ? 0.8 : 0,
        }
      },
      (time) => {
        if (time > 2.8) angles.push(Math.abs(slipOf(slide.car)))
      },
    )
    expect(Math.min(...angles)).toBeGreaterThan(15)
    expect(Math.max(...angles)).toBeLessThan(30)
  })

  test('a bus never swings out like a car', () => {
    const { held } = drifted('bus')
    expect(held).toBeLessThan(drifted('touring').held * 0.75)
  })
})

function cornered(patch: Partial<Settings>, ground = paved) {
  const bend = start(patch, 18, ground)
  let slip = 0
  run(
    bend,
    2.5,
    () => ({ steer: 1, steeringSource: 'digital', throttle: 0.5 }),
    (time) => {
      if (time > 1) slip = Math.max(slip, Math.abs(slipOf(bend.car)))
    },
  )
  return { slip, pull: Math.abs(bend.car.yawRate * bend.car.speed) }
}

describe('surfaces', () => {
  test('gravel, grass and sand grip less than tarmac', () => {
    const tarmac = surfaceGrip(defaults, true)
    const loose = surfaceGrip(defaults, false, false, 0, true)
    expect(loose).toBeLessThan(surfaceGrip(defaults, false))
    expect(surfaceGrip(defaults, false)).toBeLessThan(tarmac * 0.75)
    expect(groundGrip.sand).toBeLessThan(groundGrip.gravel)
  })

  test('a car slides wider in rain, on snow, on grass, on gravel and on sand than on dry road', () => {
    const dry = cornered({})
    const loose = {
      rain: cornered({ weather: 'rain' }),
      snow: cornered({ season: 'winter', landscape: 'alpine' }),
      grass: cornered({}, grass),
      gravel: cornered({}, gravel),
      sand: cornered({}, dunes),
    }
    for (const { slip, pull } of Object.values(loose)) {
      expect(slip).toBeGreaterThan(dry.slip * 1.15)
      expect(pull).toBeLessThan(dry.pull)
    }
    expect(loose.sand.slip).toBeGreaterThan(loose.rain.slip)
  })

  test('dirt and spray thicken and are thrown out as a wheel is dragged sideways', () => {
    const wheel = {
      onRoad: false,
      sand: false,
      slip: 0.1,
      locked: false,
      puddle: 0,
      contact: true,
    }
    const dry = { wet: false, snowy: false, wading: false, cover: 0.8, tyres: 0 }
    const wet = { ...dry, wet: true }
    const strength = (onRoad: boolean, ground: typeof dry, lateralSpeed: number) =>
      wheelPlume(stillPlume(), { ...wheel, onRoad, lateralSpeed }, 15, ground).strength
    expect(strength(false, dry, 6)).toBeGreaterThan(strength(false, dry, 0) * 1.4)
    expect(strength(false, wet, 6)).toBeGreaterThan(strength(false, wet, 0) * 1.3)
    expect(strength(true, wet, 6)).toBeGreaterThan(strength(true, wet, 0))
    expect(strength(false, dry, 0.5)).toBe(strength(false, dry, 0))
    expect(scrubFling(5)).toBeGreaterThan(0)
    expect(scrubFling(-5)).toBe(-scrubFling(5))
    expect(scrubFling(100)).toBe(scrubFling(50))
  })
})

describe('reverse', () => {
  const cars = ['touring', 'roadster', 'hatchback', 'supercar', 'pickup'] as const

  test.each(cars)('the %s backs up in its own gear, slower than first', (vehicle) => {
    const back = start({ vehicle }, 0)
    run(back, 12, () => ({ brake: 1 }))
    const { car } = back
    expect(car.gearbox.gear).toBe(-1)
    expect(gearLabel(car.gearbox.gear)).toBe('r')
    expect(car.gearbox.label(car.speed)).toBe('R')
    expect(-car.speed).toBeGreaterThan(6)
    expect(-car.speed * 3.6).toBeLessThan(42)
    expect(car.gearbox.rpm).toBeGreaterThan(car.gearbox.profile.redline * 0.75)
    expect(car.gearbox.rpm).toBeLessThan(car.gearbox.profile.redline)
  })

  test('pulls away forward in first after backing up', () => {
    const back = start({}, 0)
    run(back, 3, () => ({ brake: 1 }))
    expect(back.car.gearbox.gear).toBe(-1)
    run(back, 3, () => ({ throttle: 1 }))
    expect(back.car.speed).toBeGreaterThan(3)
    expect(back.car.gearbox.gear).toBeGreaterThan(0)
  })

  test('swings the nose the other way when the wheel is turned', () => {
    const turn = (speed: number, input: Partial<Input>) => {
      const bend = start({}, speed)
      const from = bend.car.yaw
      run(bend, 1.5, () => ({ steer: 0.5, steeringSource: 'analog', ...input }))
      return bend.car.yaw - from
    }
    expect(turn(5, { throttle: 0.2 })).toBeGreaterThan(0.1)
    expect(turn(-5, { brake: 0.4 })).toBeLessThan(-0.1)
  })

  test('a held key at reversing speed does not spin the car', () => {
    const back = start({}, 0)
    run(back, 5, () => ({ brake: 1 }))
    let slip = 0
    run(
      back,
      2,
      () => ({ brake: 1, steer: 1, steeringSource: 'digital' }),
      () => {
        slip = Math.max(slip, Math.abs(back.car.lateralSpeed / back.car.speed))
      },
    )
    expect(slip).toBeLessThan(0.45)
    expect(back.car.speed).toBeLessThan(-3)
  })
})

describe('weight transfer', () => {
  function poses(vehicle: Vehicle, speed: number, input: Partial<Input>) {
    const drive = start({ vehicle }, speed)
    const group = { position: { set() {} }, rotation: { x: 0, y: 0, z: 0 } }
    const model = { group } as unknown as Parameters<typeof positionVehicle>[0]
    let pitch = 0
    let roll = 0
    run(
      drive,
      1.5,
      () => input,
      () => {
        const { car } = drive
        positionVehicle(model, car, vehicle, step, car.forwardLoad, car.sideLoad)
        if (Math.abs(group.rotation.x) > Math.abs(pitch)) pitch = group.rotation.x
        if (Math.abs(group.rotation.z) > Math.abs(roll)) roll = group.rotation.z
      },
    )
    return { pitch: pitch * degrees, roll: roll * degrees }
  }

  test('the nose dives under braking and the tail squats under power', () => {
    for (const vehicle of ['touring', 'roadster', 'hatchback', 'supercar', 'pickup'] as const) {
      expect(poses(vehicle, 25, { brake: 1 }).pitch).toBeLessThan(-1.2)
      expect(poses(vehicle, 5, { throttle: 1 }).pitch).toBeGreaterThan(0.6)
    }
  })

  test('the body leans out of a corner, further on softer and taller springs', () => {
    const lean = (vehicle: Vehicle, steer: number) =>
      poses(vehicle, 20, { steer, steeringSource: 'digital', throttle: 0.4 }).roll
    expect(lean('touring', 1) * lean('touring', -1)).toBeLessThan(0)
    expect(Math.abs(lean('touring', 1))).toBeGreaterThan(2.5)
    expect(Math.abs(lean('supercar', 1))).toBeLessThan(Math.abs(lean('touring', 1)))
    expect(Math.abs(lean('pickup', 1))).toBeGreaterThan(Math.abs(lean('touring', 1)))
  })
})
