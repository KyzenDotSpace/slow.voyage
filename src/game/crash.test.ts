import { describe, expect, test } from 'bun:test'
import { Crash, toCar, turnToCar } from './crash'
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

function rig(rails = false) {
  const settings = { ...defaults }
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
