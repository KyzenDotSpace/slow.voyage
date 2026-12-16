import { expect, test } from 'bun:test'
import { BodyLean, bodyDive, wheelDrop } from './body-lean'
import { CarPhysics, type Input } from './physics'
import { defaults, World } from './world'

function settle(forward: number, vehicle: 'touring' | 'supercar', frames = 600) {
  const lean = new BodyLean()
  let most = 0
  for (let frame = 0; frame < frames; frame++) {
    lean.step(forward, vehicle, 1 / 120)
    most = Math.max(most, Math.abs(lean.pitch))
  }
  return { lean, most }
}

test('hard braking settles the body at its extra dive, nose down', () => {
  const { lean } = settle(-9.81, 'touring')
  expect(lean.pitch).toBeCloseTo(-bodyDive.touring, 3)
})

test('a sudden stop overshoots a little before settling, like a damped spring', () => {
  const { most } = settle(-9.81, 'touring', 240)
  expect(most).toBeGreaterThan(bodyDive.touring)
  expect(most).toBeLessThan(bodyDive.touring * 1.25)
})

test('stiff supercars dive less than touring cars', () => {
  expect(Math.abs(settle(-9.81, 'supercar').lean.pitch)).toBeLessThan(
    Math.abs(settle(-9.81, 'touring').lean.pitch),
  )
})

test('wild loads and long frames stay bounded', () => {
  const lean = new BodyLean()
  for (let frame = 0; frame < 50; frame++) lean.step(-400, 'touring', 1)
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
  const lean = new BodyLean().step(body.forwardLoad, 'touring', 1 / 120)
  expect(Math.sign(lean.pitch)).toBe(Math.sign(body.forwardLoad))
})
