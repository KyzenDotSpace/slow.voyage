import { describe, expect, test } from 'bun:test'
import { Crash, resetPlan, tipped, toCar, turnedAcross, turnToCar } from './crash'
import { lampState } from './damage'
import { CarPhysics, type Input } from './physics'
import { defaults, type Settings, World } from './world'

class OpenRoad extends World {
  constructor(
    settings: Settings,
    public rails = false,
  ) {
    super(settings)
  }
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail(_s: number, _side: number) {
    return this.rails
  }
}

const cruise: Input = {
  throttle: 0,
  boost: false,
  brake: 0,
  steer: 0,
  steeringSource: null,
  handbrake: false,
  regenBrake: 0,
}

function rig(rails = false, overrides: Partial<Settings> = {}) {
  const settings = { ...defaults, ...overrides }
  const car = new CarPhysics(new OpenRoad(settings, rails))
  const crash = new Crash()
  crash.fit(settings)
  return { car, crash, settings }
}

function run(
  { car, crash, settings }: ReturnType<typeof rig>,
  seconds: number,
  input: Input = cruise,
  armed = true,
) {
  const dt = 1 / 120
  for (let t = 0; t < seconds; t += dt) {
    car.update(dt, input, settings)
    crash.sense(car, dt, armed)
  }
}

describe('car frame', () => {
  test('world contacts are turned into the car frame', () => {
    const pose = { x: 10, s: 50, yaw: Math.PI / 2 }
    const ahead = { x: 10 - 2, s: 50 }
    expect(toCar(pose, ahead.x, ahead.s).s).toBeCloseTo(2, 6)
    expect(toCar(pose, ahead.x, ahead.s).x).toBeCloseTo(0, 6)
    const right = turnToCar(pose, 0, 1)
    expect(right.x).toBeCloseTo(1, 6)
    expect(right.s).toBeCloseTo(0, 6)
  })
})

describe('crashes in the physics', () => {
  test('glancing into a guardrail at speed dents the side that hit and scuffs the paint', () => {
    const scene = rig(true)
    const { car, crash } = scene
    car.yaw = -0.5
    car.speed = 30
    run(scene, 1.5)
    expect(car.hits).toBeGreaterThan(0)
    const damage = crash.damage
    expect(damage.dents.length).toBeGreaterThan(0)
    expect(damage.dents.every((dent) => dent.x > 0)).toBe(true)
    expect(damage.scuffs.length).toBeGreaterThan(0)
  })

  test('a gentle lean on the rail does nothing', () => {
    const scene = rig(true)
    const { car, crash } = scene
    car.yaw = -0.12
    car.speed = 12
    run(scene, 8)
    expect(car.hits).toBeGreaterThan(0)
    expect(crash.damage.dents).toHaveLength(0)
    expect(crash.drain()).toEqual([])
  })

  test('nothing is damaged before the drive starts', () => {
    const scene = rig(true)
    scene.car.yaw = -0.6
    scene.car.speed = 30
    run(scene, 1.5, cruise, false)
    expect(scene.car.hits).toBeGreaterThan(0)
    expect(scene.crash.damage.damaged).toBe(false)
  })

  test('a bent front right wheel pulls the car off a straight line until it is repaired', () => {
    const straight = rig()
    const pulled = rig()
    for (const { car } of [straight, pulled]) car.speed = 20
    pulled.crash.damage.strike({
      x: 0.8,
      s: 1.45,
      normalX: 1,
      normalS: 0.3,
      speed: 12,
      material: 'rail',
    })
    run(straight, 4, { ...cruise, throttle: 0.3 })
    run(pulled, 4, { ...cruise, throttle: 0.3 })
    expect(Math.abs(straight.car.x)).toBeLessThan(0.2)
    expect(pulled.car.x).toBeGreaterThan(straight.car.x + 1)
    expect(pulled.car.speed).toBeLessThan(straight.car.speed)
    pulled.crash.repair()
    pulled.crash.apply(pulled.car)
    expect(pulled.car.fault).toEqual({ pull: 0, power: 1, drag: 0 })
    expect(pulled.car.suspension.wheels.every((wheel) => wheel.grip === 1)).toBe(true)
  })

  test('a wrecked engine cuts acceleration', () => {
    const healthy = rig()
    const wrecked = rig()
    wrecked.crash.damage.strike({
      x: 0,
      s: 2.1,
      normalX: 0,
      normalS: 1,
      speed: 30,
      material: 'masonry',
    })
    wrecked.crash.damage.repair()
    wrecked.crash.damage.engine = 0.2
    run(healthy, 5, { ...cruise, throttle: 1 })
    run(wrecked, 5, { ...cruise, throttle: 1 })
    expect(wrecked.car.speed).toBeLessThan(healthy.car.speed * 0.75)
  })

  test('a burst tyre on the rim loses grip and slows the car', () => {
    const intact = rig()
    const burst = rig()
    for (const { car } of [intact, burst]) car.speed = 25
    burst.crash.damage.strike({
      x: -0.9,
      s: -1.3,
      normalX: -1,
      normalS: 0,
      speed: 30,
      material: 'rock',
    })
    run(intact, 6)
    run(burst, 6)
    const tyre = burst.crash.damage.tyres.rearLeft
    expect(tyre.burst).toBe(true)
    expect(tyre.shred).toBe(1)
    expect(burst.car.speed).toBeLessThan(intact.car.speed - 3)
    expect(burst.car.suspension.wheels.some((wheel) => (wheel.grip ?? 1) < 0.3)).toBe(true)
  })

  test('a heavy frontal hit leaves the headlamps broken', () => {
    const scene = rig()
    scene.crash.damage.strike({ x: 0, s: 2.1, normalX: 0, normalS: 1, speed: 25, material: 'tree' })
    expect(lampState(scene.crash.damage.lamps.headRight)).toBe('broken')
    expect(scene.crash.damage.hazards).toBe(true)
  })
})

describe('one key for reset and repair', () => {
  test('a clean car is put back on the road', () => {
    expect(resetPlan({ damaged: false, offRoad: false, tipped: false, turned: false })).toEqual({
      repair: false,
      recover: true,
    })
    expect(resetPlan({ damaged: false, offRoad: true, tipped: false, turned: false })).toEqual({
      repair: false,
      recover: true,
    })
  })

  test('a damaged car on the road is repaired where it stands', () => {
    expect(resetPlan({ damaged: true, offRoad: false, tipped: false, turned: false })).toEqual({
      repair: true,
      recover: false,
    })
  })

  test('a damaged car off the road or tipped over is repaired and put back', () => {
    expect(resetPlan({ damaged: true, offRoad: true, tipped: false, turned: false })).toEqual({
      repair: true,
      recover: true,
    })
    expect(resetPlan({ damaged: true, offRoad: false, tipped: true, turned: false })).toEqual({
      repair: true,
      recover: true,
    })
  })

  test('a car is tipped once it rolls or pitches past the limit', () => {
    expect(tipped({ roll: 0.1, pitch: 0.05 })).toBe(false)
    expect(tipped({ roll: -0.7, pitch: 0 })).toBe(true)
    expect(tipped({ roll: 0, pitch: 0.65 })).toBe(true)
  })

  test('after a rail crash on the road the plan repairs in place', () => {
    const scene = rig(true)
    const { car, crash } = scene
    car.yaw = -0.5
    car.speed = 30
    run(scene, 1.5)
    expect(crash.damaged).toBe(true)
    const plan = resetPlan({
      damaged: crash.damaged,
      offRoad: car.offroad,
      tipped: tipped(car),
      turned: turnedAcross(car, car.world.road(car.s).yaw),
    })
    expect(plan).toEqual({ repair: true, recover: false })
    expect(crash.repair()).toBe(true)
    expect(crash.damaged).toBe(false)
  })

  test('a damaged vehicle turned across the road is repaired and put back', () => {
    expect(resetPlan({ damaged: true, offRoad: false, tipped: false, turned: true })).toEqual({
      repair: true,
      recover: true,
    })
  })

  test('a vehicle is turned across the road once its heading leaves the road by the limit', () => {
    expect(turnedAcross({ yaw: 0.2 }, 0)).toBe(false)
    expect(turnedAcross({ yaw: 1.16 }, 0)).toBe(true)
    expect(turnedAcross({ yaw: Math.PI }, 0)).toBe(true)
    expect(turnedAcross({ yaw: 3.1 }, -3.1)).toBe(false)
  })

  test('a bike that stops nose on against the rail drives off once reset puts it back', () => {
    const scene = rig(true, { vehicle: 'motorcycle' })
    const { car, crash } = scene
    car.yaw = -1.2
    car.speed = 9
    run(scene, 2.5)
    expect(crash.damaged).toBe(true)
    const turned = turnedAcross(car, car.world.road(car.s).yaw)
    expect(turned).toBe(true)
    const plan = resetPlan({ damaged: true, offRoad: car.offroad, tipped: tipped(car), turned })
    expect(plan).toEqual({ repair: true, recover: true })
    crash.repair()
    const stuck = rig(true, { vehicle: 'motorcycle' })
    Object.assign(stuck.car, { x: car.x, s: car.s, yaw: car.yaw, speed: 0 })
    run(stuck, 3, { ...cruise, throttle: 1 }, false)
    expect(stuck.car.speed).toBeLessThan(1)
    car.reset(car.s, car.drivingOffset)
    run(scene, 3, { ...cruise, throttle: 1 }, false)
    expect(car.speed).toBeGreaterThan(5)
  })
})
