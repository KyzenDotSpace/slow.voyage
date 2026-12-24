import { expect, test } from 'bun:test'
import {
  automaticTarget,
  handover,
  mergeManualInput,
  neutralInput,
  releaseAssistance,
  resolveInput,
  SteeringHandover,
  steers,
} from './controls'
import type { Input } from './physics'
import { CarPhysics } from './physics'
import { roadCoordinates } from './road'
import { vehicleMetrics } from './vehicles'
import { defaults, type Settings, World } from './world'

test('speed assistance forwards service braking without dropping manual ownership rules', () => {
  const automatic = { ...neutralInput, regenBrake: 0.7 }
  for (const mode of ['full', 'speed'] as const)
    expect(resolveInput(neutralInput, automatic, mode, true).regenBrake).toBe(0.7)
  for (const mode of ['off', 'steer'] as const) {
    expect(resolveInput(neutralInput, automatic, mode, false).regenBrake).toBe(0)
    expect(resolveInput(neutralInput, automatic, mode, true).regenBrake).toBe(0.15)
  }
})

const manual = { ...neutralInput, throttle: 0.8, brake: 0.2, steer: 0.7 }
const automatic = { ...neutralInput, throttle: 0.3, steer: -0.4 }

test('boost from the keyboard, controller or mouse never creates pedal input', () => {
  const boost = { ...neutralInput, boost: true }
  for (const input of [
    mergeManualInput(boost, neutralInput, neutralInput, null),
    mergeManualInput(neutralInput, neutralInput, boost, null),
    mergeManualInput(neutralInput, neutralInput, neutralInput, boost),
  ]) {
    expect(input.boost).toBe(true)
    expect(input.throttle).toBe(0)
    expect(input.brake).toBe(0)
  }
  expect(mergeManualInput(neutralInput, neutralInput, boost, neutralInput).boost).toBe(false)
  expect(mergeManualInput(boost, neutralInput, boost, neutralInput).boost).toBe(true)
  expect(mergeManualInput(neutralInput, boost, boost, neutralInput).boost).toBe(true)
  expect(mergeManualInput(neutralInput, neutralInput, neutralInput, null).boost).toBe(false)
})

test('the touch boost button drives forward while held and lets go of the pedal with it', () => {
  const boosting = { ...neutralInput, boost: true }
  const going = { ...neutralInput, throttle: 1 }
  const merge = (touch: Input) => mergeManualInput(neutralInput, touch, neutralInput, null)
  expect(merge(boosting)).toEqual({ ...neutralInput, boost: true, throttle: 1 })
  expect(merge({ ...going, boost: true })).toMatchObject({ boost: true, throttle: 1 })
  expect(merge(going)).toMatchObject({ boost: false, throttle: 1 })
  expect(merge(neutralInput)).toEqual(neutralInput)
  expect(merge({ ...boosting, brake: 1 }).brake).toBe(1)
  const drive = (touch: Input) => {
    const car = new CarPhysics(new World(defaults))
    for (let step = 0; step < 240; step++) car.update(1 / 120, merge(touch), defaults)
    return car.speed
  }
  expect(drive(boosting)).toBeGreaterThan(drive(going))
  expect(drive(going)).toBeGreaterThan(1)
})

test('whoever owns the speed decides on boost', () => {
  const driver = { ...manual, boost: true }
  const assisted = { ...automatic, boost: true }
  for (const mode of ['full', 'speed'] as const) {
    const input = resolveInput(driver, assisted, mode, false)
    expect(input.boost).toBe(true)
    expect(input.throttle).toBe(assisted.throttle)
    expect(resolveInput(driver, automatic, mode, false).boost).toBe(false)
  }
  for (const mode of ['off', 'steer'] as const) {
    expect(resolveInput(driver, assisted, mode, false).boost).toBe(true)
    expect(resolveInput(manual, assisted, mode, false).boost).toBe(false)
  }
})

test('enabled mouse replaces controller axes while keyboard and touch remain available', () => {
  const controller = { ...neutralInput, throttle: 1, steer: -0.8, handbrake: true }
  expect(mergeManualInput(neutralInput, neutralInput, controller, null)).toEqual(controller)
  expect(mergeManualInput(neutralInput, neutralInput, controller, neutralInput)).toEqual(
    neutralInput,
  )
  const mouse = { ...neutralInput, brake: 1, steer: 0.6 }
  expect(mergeManualInput({ ...neutralInput, steer: -1 }, neutralInput, controller, mouse)).toEqual(
    { ...mouse, steer: -1 },
  )
  expect(
    mergeManualInput(neutralInput, { ...neutralInput, throttle: 1 }, controller, mouse),
  ).toEqual({ ...mouse, throttle: 1 })
})

test('full assistance owns both axes until the driver takes one over', () => {
  const input = resolveInput(manual, automatic, 'full', true)
  expect(input.throttle).toBe(automatic.throttle)
  expect(input.brake).toBe(automatic.brake)
  expect(input.steer).toBe(automatic.steer)
  expect(input.regenBrake).toBe(0)
  expect(releaseAssistance('full', 'steer')).toBe('speed')
  expect(releaseAssistance('full', 'speed')).toBe('steer')
  expect(releaseAssistance('full', 'all')).toBe('off')
})

test('autosteer leaves acceleration and braking with the driver', () => {
  const input = resolveInput(manual, automatic, 'steer', false)
  expect(input.throttle).toBe(manual.throttle)
  expect(input.brake).toBe(manual.brake)
  expect(input.steer).toBe(automatic.steer)
  expect(releaseAssistance('steer', 'speed')).toBe('steer')
  expect(releaseAssistance('steer', 'steer')).toBe('off')
})

test('autospeed leaves steering with the driver', () => {
  const input = resolveInput(manual, automatic, 'speed', false)
  expect(input.throttle).toBe(automatic.throttle)
  expect(input.brake).toBe(automatic.brake)
  expect(input.steer).toBe(manual.steer)
  expect(releaseAssistance('speed', 'steer')).toBe('speed')
  expect(releaseAssistance('speed', 'speed')).toBe('off')
})

test('one-pedal braking applies only when the driver owns speed and releases both pedals', () => {
  expect(resolveInput({ ...neutralInput }, automatic, 'off', true).regenBrake).toBeGreaterThan(0)
  expect(resolveInput({ ...neutralInput }, automatic, 'steer', true).regenBrake).toBeGreaterThan(0)
  expect(resolveInput({ ...neutralInput }, automatic, 'speed', true).regenBrake).toBe(0)
  expect(resolveInput(manual, automatic, 'off', true).regenBrake).toBe(0)
  expect(resolveInput({ ...neutralInput }, automatic, 'off', false).regenBrake).toBe(0)
})

test('manual steering retains the source of the axis that wins priority', () => {
  const keyboard: Input = { ...neutralInput, steer: 1, steeringSource: 'digital' }
  const touch: Input = { ...keyboard, steer: -1 }
  const controller: Input = { ...neutralInput, steer: 0.4, steeringSource: 'analog' }
  const mouse: Input = { ...neutralInput, steer: -0.6, steeringSource: 'mouse' }
  expect(mergeManualInput(keyboard, touch, controller, mouse).steeringSource).toBe('digital')
  expect(mergeManualInput(neutralInput, touch, controller, mouse).steeringSource).toBe('digital')
  expect(mergeManualInput(neutralInput, neutralInput, controller, null).steeringSource).toBe(
    'analog',
  )
  expect(mergeManualInput(neutralInput, neutralInput, controller, mouse).steeringSource).toBe(
    'mouse',
  )
})

test('neutral inputs preserve centering ownership while an enabled mouse owns its center', () => {
  expect(mergeManualInput(neutralInput, neutralInput, neutralInput, null).steeringSource).toBe(null)
  expect(
    mergeManualInput(neutralInput, neutralInput, neutralInput, {
      ...neutralInput,
      steeringSource: 'mouse',
    }).steeringSource,
  ).toBe('mouse')
})

test('opposing digital keys retain the centered axis over a deflected device', () => {
  const keyboard: Input = { ...neutralInput, steeringSource: 'digital' }
  const controller: Input = { ...neutralInput, steer: 0.4, steeringSource: 'analog' }
  const mouse: Input = { ...neutralInput, steer: -0.6, steeringSource: 'mouse' }
  for (const pointer of [null, mouse]) {
    const input = mergeManualInput(keyboard, neutralInput, controller, pointer)
    expect(input.steer).toBe(0)
    expect(input.steeringSource).toBe('digital')
  }
})

test('assistance retains automatic steering ownership only while it steers', () => {
  const driver: Input = { ...neutralInput, steer: 0.4, steeringSource: 'digital' }
  const assisted: Input = { ...neutralInput, steer: -0.2, steeringSource: 'automatic' }
  for (const mode of ['full', 'steer'] as const)
    expect(resolveInput(driver, assisted, mode, false).steeringSource).toBe('automatic')
  for (const mode of ['off', 'speed'] as const)
    expect(resolveInput(driver, assisted, mode, false).steeringSource).toBe('digital')
})

test('autosteer caps a held throttle when the bend ahead needs less speed', () => {
  const slowing = { ...neutralInput, throttle: 0, regenBrake: 0.6 }
  const floored = { ...neutralInput, throttle: 1, boost: true }
  const guarded = resolveInput(floored, slowing, 'steer', false)
  expect(guarded).toMatchObject({ throttle: 0, boost: false, regenBrake: 0.6 })
  const clear = resolveInput(floored, { ...slowing, throttle: 1, regenBrake: 0 }, 'steer', false)
  expect(clear).toMatchObject({ throttle: 1, boost: true, regenBrake: 0 })
  expect(resolveInput({ ...floored, brake: 1 }, slowing, 'steer', false)).toMatchObject({
    throttle: 1,
    brake: 1,
    regenBrake: 0,
  })
  expect(resolveInput(floored, slowing, 'off', false).throttle).toBe(1)
})

test('autosteer targets the vehicle top speed while cruise modes target the setting', () => {
  expect(automaticTarget('steer', 20, 'roadster')).toBe(vehicleMetrics.roadster.maxSpeed)
  expect(automaticTarget('full', 20, 'roadster')).toBe(20)
  expect(automaticTarget('speed', 20, 'bus')).toBe(20)
})

test('autodrive keeps the car in its lane until the driver takes a pedal, then lets go gradually', () => {
  const automatic: Input = { ...neutralInput, steer: 0.4, steeringSource: 'automatic' }
  const pedal: Input = { ...neutralInput, throttle: 1 }
  const grip = new SteeringHandover()
  expect(grip.blend(neutralInput, automatic, 20, 0.1)).toBe(neutralInput)
  grip.begin()
  for (let step = 0; step < 600; step++) {
    const idle = grip.blend(neutralInput, automatic, 20, 0.1)
    expect(idle.steer).toBe(0.4)
    expect(idle.steeringSource).toBe('automatic')
  }
  const held = grip.blend(pedal, automatic, 20, handover.hold)
  expect(held.steer).toBe(0.4)
  expect(held.throttle).toBe(1)
  expect(grip.blend(pedal, automatic, 20, handover.fade / 2).steer).toBe(0.4)
  expect(grip.blend(neutralInput, automatic, 20, handover.fade / 2).steer).toBeCloseTo(0.2, 9)
  expect(grip.blend(neutralInput, automatic, 20, 0.01)).toBe(neutralInput)
  expect(grip.left).toBe(0)
})

test('the handover ends at once when the driver steers, the car stops or it is cancelled', () => {
  const automatic: Input = { ...neutralInput, steer: -0.3, steeringSource: 'automatic' }
  const steering: Input = { ...neutralInput, steer: 1, steeringSource: 'digital' }
  const grip = new SteeringHandover()
  grip.begin()
  expect(grip.blend(steering, automatic, 20, 0.01)).toBe(steering)
  expect(grip.left).toBe(0)
  grip.begin()
  const mouse: Input = { ...neutralInput, steeringSource: 'mouse' }
  expect(grip.blend(mouse, automatic, 20, 0.01)).toBe(mouse)
  grip.begin()
  expect(grip.blend(neutralInput, automatic, handover.slowest / 2, 0.01)).toBe(neutralInput)
  grip.begin()
  grip.cancel()
  expect(grip.blend(neutralInput, automatic, 20, 0.01)).toBe(neutralInput)
  expect(steers('full') && steers('steer')).toBe(true)
  expect(steers('speed') || steers('off')).toBe(false)
  grip.begin()
  for (const taking of [
    { ...neutralInput, brake: 1 },
    { ...neutralInput, handbrake: true },
    { ...neutralInput, boost: true },
  ]) {
    grip.begin()
    grip.blend(taking, automatic, 20, 0.01)
    expect(grip.taken).toBe(true)
  }
})

test('a driverless car leaving autodrive on a winding road coasts to a stop on the tarmac', () => {
  const settings: Settings = { ...defaults, cruiseSpeed: 22 }
  const world = new World(settings)
  const run = (start: number, gentle: boolean) => {
    const car = new CarPhysics(world)
    car.reset(start)
    car.speed = 22
    car.suspension.reset(car)
    for (let step = 0; step < 360; step++) car.update(1 / 120, car.autoInput(22), settings)
    const grip = new SteeringHandover()
    if (gentle) grip.begin()
    let widest = 0
    for (let step = 0; step < 12 * 120 && Math.abs(car.speed) > 1; step++) {
      const automatic = car.autoInput(22)
      const manual = grip.blend(neutralInput, automatic, car.speed, 1 / 120)
      car.update(1 / 120, resolveInput(manual, automatic, 'off', false), settings)
      widest = Math.max(widest, Math.abs(roadCoordinates(world, car.x, car.s).distance))
    }
    return widest
  }
  let rescued = 0
  for (const start of [200, 3400, 6200, 7800, 8200, 9800]) {
    const gentle = run(start, true)
    const abrupt = run(start, false)
    expect(gentle).toBeLessThan(world.roadway.halfWidth / 2)
    expect(gentle).toBeLessThan(abrupt)
    if (abrupt > world.roadway.halfWidth) rescued++
  }
  expect(rescued).toBeGreaterThanOrEqual(4)
})
