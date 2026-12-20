import { describe, expect, it } from 'bun:test'
import { crossingsIn } from './crossings'
import { soundVehicles } from './engine-sound'
import { CarPhysics, type Input } from './physics'
import { engineProfiles } from './powertrain'
import { roadways } from './road'
import { levelRoad } from './road-fixture'
import { asphaltLook } from './road-surface'
import { SoundFrame } from './sound-frame'
import { paramIndex, soundParams } from './sound-synth'
import { freshAmbience } from './soundscape'
import { antilock } from './tires'
import { vehicleMetrics } from './vehicles'
import { defaults, type Settings, vehicles, World } from './world'

const rest: Input = {
  throttle: 0,
  boost: false,
  brake: 0,
  steer: 0,
  steeringSource: null,
  handbrake: false,
  regenBrake: 0,
}

function drive(
  changes: Partial<Settings>,
  input: (time: number) => Input,
  seconds: number,
  speed = 0,
  offset = 0,
  later: Partial<Settings> = {},
  drying = 0,
) {
  const start: Settings = { ...defaults, roadMode: 'straight', ...changes }
  const world = new World(start)
  const settings: Settings = { ...start, ...later }
  world.settings = settings
  world.film.advance(settings, drying)
  const car = new CarPhysics(world)
  car.reset(levelRoad(world, 300))
  car.update(1 / 60, rest, settings)
  car.speed = speed
  car.x += offset
  const frame = new SoundFrame()
  const ambience = freshAmbience()
  const peaks = new Float32Array(soundParams.length)
  let values = frame.values
  for (let step = 0; step < seconds * 60; step++) {
    const pedals = input(step / 60)
    car.update(1 / 60, pedals, settings)
    values = frame.update(car, pedals, settings, ambience, 1 / 60)
    for (let index = 0; index < values.length; index++)
      peaks[index] = Math.max(peaks[index] as number, values[index] as number)
  }
  expect(peaks.every(Number.isFinite)).toBe(true)
  const read = (name: keyof typeof paramIndex) => values[paramIndex[name]] as number
  const most = (name: keyof typeof paramIndex) => peaks[paramIndex[name]] as number
  return { car, read, most }
}

describe('sound frame', () => {
  it('thumps on the paving joints the road shows and clunks at both ends of a steel bridge', () => {
    const settings: Settings = { ...defaults, landscape: 'fjord', seed: 4242 }
    const world = new World(settings)
    const bridge = crossingsIn(world, 16000, 1000).find((site) => site.kind === 'bridge')
    expect(bridge?.style).toBe('steel')
    if (!bridge) return
    const car = new CarPhysics(world)
    car.reset(bridge.start - 150, car.drivingOffset)
    car.speed = 22
    const frame = new SoundFrame()
    const ambience = freshAmbience()
    const at = paramIndex
    let seen = -1
    const plain: number[] = []
    const clunks: number[] = []
    let deckFrom = Number.NaN
    let deckTo = Number.NaN
    for (let step = 0; step < 16 * 60; step++) {
      const input = car.autoInput(22)
      car.update(1 / 60, input, settings)
      const values = frame.update(car, input, settings, ambience, 1 / 60)
      const count = values[at.joints] as number
      if (seen >= 0 && count !== seen)
        ((values[at.jointClunk] as number) > 0 ? clunks : plain).push(car.s)
      seen = count
      if ((values[at.deck] as number) > 0) {
        if (Number.isNaN(deckFrom)) deckFrom = car.s
        deckTo = car.s
      }
    }
    expect(clunks).toHaveLength(2)
    expect(Math.abs((clunks[0] as number) - bridge.start)).toBeLessThan(3)
    expect(Math.abs((clunks[1] as number) - bridge.end)).toBeLessThan(3)
    expect(Math.abs(deckFrom - bridge.start)).toBeLessThan(3)
    expect(Math.abs(deckTo - bridge.end)).toBeLessThan(3)
    expect(plain.length).toBeGreaterThanOrEqual(2)
    for (const s of plain) {
      const offset = s % asphaltLook.sectionLength
      expect(Math.min(offset, asphaltLook.sectionLength - offset)).toBeLessThan(3)
    }
  })

  it('fades the wet tyre hiss with the road as it dries after the rain is switched off', () => {
    const cruise = () => ({ ...rest, throttle: 0.3 })
    const raining = drive({ weather: 'rain' }, cruise, 1, 22)
    const drying = drive({ weather: 'rain' }, cruise, 1, 22, 0, { weather: 'clear' }, 1.5)
    const dried = drive({ weather: 'rain' }, cruise, 1, 22, 0, { weather: 'clear' }, 10)
    expect(drying.read('wet')).toBeGreaterThan(0.02)
    expect(drying.read('wet')).toBeLessThan(raining.read('wet'))
    expect(drying.read('rain')).toBe(0)
    expect(dried.read('wet')).toBe(0)
  })

  it.each(vehicles)('%s reports its own engine and wheelbase', (vehicle) => {
    const { read, most, car } = drive({ vehicle }, () => ({ ...rest, throttle: 1 }), 2)
    expect(soundVehicles[read('vehicle')]).toBe(vehicle)
    expect(read('rpm')).toBeCloseTo(car.gearbox.rpm, 2)
    expect(read('idle')).toBe(engineProfiles[vehicle].idle)
    expect(read('redline')).toBe(engineProfiles[vehicle].redline)
    expect(read('wheelbase')).toBeCloseTo(vehicleMetrics[vehicle].wheelbase, 5)
    expect(most('load')).toBeGreaterThan(0.5)
    expect(read('throttle')).toBe(1)
  })

  it('rolls and blows with speed on dry tarmac and stays off the gravel voices', () => {
    const still = drive({}, () => rest, 1)
    const fast = drive({}, () => ({ ...rest, throttle: 0.5 }), 2, 35)
    expect(still.read('roll')).toBeLessThan(1e-6)
    expect(still.read('rush')).toBeLessThan(1e-6)
    expect(fast.read('roll')).toBeGreaterThan(0.05)
    expect(fast.read('rush')).toBeGreaterThan(0.01)
    expect(fast.read('rush')).toBeLessThan(0.03)
    expect(fast.most('gravel')).toBe(0)
    expect(fast.most('grains')).toBe(0)
    expect(fast.read('wet')).toBe(0)
    expect(fast.read('rain')).toBe(0)
  })

  it('swaps the road for loose ground off the tarmac', () => {
    const canyon = drive({ landscape: 'canyon' }, () => ({ ...rest, throttle: 0.4 }), 1.5, 15, 7)
    expect(canyon.most('gravel')).toBeGreaterThan(0.05)
    expect(canyon.most('grains')).toBeGreaterThan(5)
    expect(canyon.most('grass')).toBe(0)
    const meadow = drive({ landscape: 'highlands' }, () => ({ ...rest, throttle: 0.4 }), 1.5, 15, 8)
    expect(meadow.most('grass')).toBeGreaterThan(0.03)
    expect(meadow.most('grass')).toBeGreaterThan(meadow.most('gravel'))
  })

  it('wets the road and rains in a storm, but snows silently in winter', () => {
    const storm = drive({ weather: 'storm' }, () => ({ ...rest, throttle: 0.4 }), 1, 25)
    expect(storm.read('wet')).toBeGreaterThan(0.05)
    expect(storm.read('rain')).toBeGreaterThan(0.05)
    const snow = drive(
      { weather: 'storm', season: 'winter' },
      () => ({ ...rest, throttle: 0.4 }),
      1,
      25,
    )
    expect(snow.read('rain')).toBe(0)
    expect(snow.read('wet')).toBe(0)
  })

  it('squeals in a handbrake slide and skids under locked wheels', () => {
    const slide = drive(
      {},
      (time) => ({ ...rest, steer: 1, steeringSource: 'analog', handbrake: time > 0.3 }),
      2,
      26,
    )
    expect(Math.max(slide.most('squealLeft'), slide.most('squealRight'))).toBeGreaterThan(0.03)
    expect(slide.most('skid')).toBeGreaterThan(0.03)
    expect(slide.most('rough')).toBeGreaterThan(0.2)
    const calm = drive({}, () => ({ ...rest, throttle: 0.3 }), 2, 20)
    expect(calm.most('squealLeft')).toBe(0)
    expect(calm.most('skid')).toBe(0)
  })

  it('runs the ABS pump only while ABS is working the brakes', () => {
    const stop = drive({ antilock: true }, () => ({ ...rest, brake: 1 }), 1, 26)
    expect(stop.car.antilockPhase).toBeDefined()
    expect(stop.read('antilock')).toBe(1)
    expect(stop.read('antilockPulse')).toBe(antilock.pulse)
    const locked = drive({ antilock: false }, () => ({ ...rest, brake: 1 }), 1, 26)
    expect(locked.most('antilock')).toBe(0)
    const cruise = drive({ antilock: true }, () => ({ ...rest, throttle: 0.3 }), 1, 20)
    expect(cruise.most('antilock')).toBe(0)
  })

  it('counts a thump when the suspension is jolted and none on smooth tarmac', () => {
    const smooth = drive({ roadWear: 'fresh' }, () => ({ ...rest, throttle: 0.3 }), 3, 20)
    expect(smooth.read('bumps')).toBe(0)
    const rough = drive(
      { roadWear: 'broken', vehicle: 'hatchback' },
      () => ({ ...rest, throttle: 0.4 }),
      12,
      22,
      roadways[defaults.roadWidth].lane,
    )
    expect(rough.read('bumps')).toBeGreaterThan(0)
    expect(rough.most('bumpStrength')).toBeGreaterThan(0)
  })

  it('counts shifts and marks limiter cuts for the engine voice', () => {
    const pull = drive({}, () => ({ ...rest, throttle: 1 }), 6)
    expect(pull.read('shifts')).toBeGreaterThan(1)
    expect(pull.most('cutting')).toBe(0)
    const held = drive({}, () => ({ ...rest, throttle: 1, manual: true }), 8)
    expect(held.most('cutting')).toBe(1)
    expect(held.read('clunk')).toBe(1)
  })
})
