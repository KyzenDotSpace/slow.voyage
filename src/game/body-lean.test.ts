import { expect, test } from 'bun:test'
import { attitude, BodyLean, leanSpring, wheelDrop } from './body-lean'
import { CarPhysics, type Input } from './physics'
import { vehicleMetrics } from './vehicles'
import { defaults, vehicles, World } from './world'

const touring = attitude(vehicleMetrics.touring)

function settle(forward: number, vehicle: 'touring' | 'supercar', frames = 600) {
  const lean = new BodyLean()
  let most = 0
  for (let frame = 0; frame < frames; frame++) {
    lean.step(forward, vehicleMetrics[vehicle], 1 / 120)
    most = Math.max(most, Math.abs(lean.pitch))
  }
  return { lean, most }
}

test('hard braking settles the body at its extra dive, nose down', () => {
  const { lean } = settle(-9.81, 'touring')
  expect(lean.pitch).toBeCloseTo(-touring.pitch, 3)
})

test('a sudden stop overshoots a little before settling, like a damped spring', () => {
  const { most } = settle(-9.81, 'touring', 240)
  expect(most).toBeGreaterThan(touring.pitch)
  expect(most).toBeLessThan(touring.pitch * 1.25)
})

test('stiff supercars dive less than touring cars', () => {
  expect(Math.abs(settle(-9.81, 'supercar').lean.pitch)).toBeLessThan(
    Math.abs(settle(-9.81, 'touring').lean.pitch),
  )
})

test('wild loads and long frames stay bounded', () => {
  const lean = new BodyLean()
  for (let frame = 0; frame < 50; frame++) lean.step(-400, vehicleMetrics.touring, 1)
  expect(Math.abs(lean.pitch)).toBeLessThan(0.08)
})

test('each wheel is moved back to the road under the pitching body', () => {
  const lean = { pitch: 0.03 }
  const z = 1.3
  expect(wheelDrop(lean, z) - z * Math.sin(lean.pitch)).toBeCloseTo(0, 6)
})

test('the extra dive adds to the way the chassis already pitches under braking', () => {
  const settings = { ...defaults }
  const body = new CarPhysics(new World(settings))
  body.speed = 25
  const input: Input = {
    throttle: 0,
    boost: false,
    brake: 0.7,
    steer: 0,
    steeringSource: null,
    handbrake: false,
    regenBrake: 0,
  }
  for (let frame = 0; frame < 90; frame++) body.update(1 / 120, input, settings)
  expect(body.forwardLoad).toBeLessThan(-3)
  const lean = new BodyLean().step(body.forwardLoad, body.suspension.metrics, 1 / 120)
  expect(Math.sign(lean.pitch)).toBe(Math.sign(body.forwardLoad))
})

test('the extra attitude follows the springs: more travel, more height and a shorter base lean more', () => {
  const base = vehicleMetrics.supercar
  const at = (patch: Partial<typeof base>) => attitude({ ...base, ...patch })
  expect(at({ suspensionTravel: 0.07 }).pitch).toBeGreaterThan(at({}).pitch)
  expect(at({ centerOfMassHeight: 0.4 }).roll).toBeGreaterThan(at({}).roll)
  expect(at({ wheelbase: 2.3 }).pitch).toBeGreaterThan(at({}).pitch)
  expect(at({ suspensionTravel: 0.07 }).frequency).toBeLessThan(at({}).frequency)
  expect(at({ suspensionDamping: 0.6 }).damping).toBeLessThan(at({}).damping)
  for (const vehicle of vehicles) {
    const held = attitude(vehicleMetrics[vehicle])
    expect(held.pitch).toBeLessThanOrEqual(leanSpring.pitchLimit)
    expect(held.roll).toBeLessThanOrEqual(leanSpring.rollLimit)
  }
})

test('cornering rolls the body outward and leaves every wheel on the road', () => {
  const lean = new BodyLean()
  for (let frame = 0; frame < 400; frame++) lean.step(0, vehicleMetrics.touring, 1 / 120, -9.81)
  expect(lean.roll).toBeCloseTo(-touring.roll, 3)
  const x = 0.7
  const z = 1.3
  const lifted = x * Math.sin(lean.roll) - z * Math.sin(lean.pitch)
  expect(lifted + wheelDrop(lean, z, x)).toBeCloseTo(0, 6)
})
