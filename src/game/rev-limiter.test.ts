import { describe, expect, it } from 'bun:test'
import { neutralInput } from './controls'
import { CarPhysics, type Input } from './physics'
import { revLimiter } from './powertrain'
import { SoundFrame } from './sound-frame'
import { channelIndex, paramIndex, SoundSynth, soundChannels } from './sound-synth'
import { freshAmbience } from './soundscape'
import { stepNeedle } from './tachometer'
import { defaults, type Settings, World } from './world'

class FlatWorld extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
}

const settings: Settings = { ...defaults, vehicle: 'touring' }
const floored: Input = { ...neutralInput, throttle: 1, manual: true }

function onLimiter(fps: number, input: Input = floored) {
  const car = new CarPhysics(new FlatWorld(settings))
  car.reset(300)
  car.suspension.reset(car)
  const dt = 1 / fps
  for (let time = 0; time < 12; time += dt) car.update(dt, input, settings)
  const redline = car.gearbox.profile.redline
  let cuts = 0
  let was = car.gearbox.cutting
  let lowest = Number.POSITIVE_INFINITY
  let highest = 0
  let needle = { position: car.gearbox.rpm / redline, velocity: 0 }
  let needleLow = 1
  let needleHigh = 0
  let limited = 0
  const frames = Math.round(3 * fps)
  for (let frame = 0; frame < frames; frame++) {
    car.update(dt, input, settings)
    const box = car.gearbox
    if (box.cutting && !was) cuts++
    was = box.cutting
    if (box.limited) limited++
    lowest = Math.min(lowest, box.rpm)
    highest = Math.max(highest, box.rpm)
    needle = stepNeedle(needle, box.rpm / redline, dt)
    if (frame > fps) {
      needleLow = Math.min(needleLow, needle.position)
      needleHigh = Math.max(needleHigh, needle.position)
    }
  }
  return {
    perSecond: cuts / 3,
    swing: (highest - lowest) / redline,
    needle: needleHigh - needleLow,
    held: limited / frames,
    highest: highest / redline,
  }
}

describe('rev limiter', () => {
  it('bounces at a steady few cuts a second whatever the frame rate', () => {
    for (const fps of [20, 30, 60, 144]) {
      const bounce = onLimiter(fps)
      expect(bounce.perSecond).toBeGreaterThanOrEqual(4)
      expect(bounce.perSecond).toBeLessThanOrEqual(8)
      expect(bounce.held).toBe(1)
      expect(bounce.highest).toBeLessThanOrEqual(1)
    }
  })

  it('drops the revs a few hundred rpm on each cut so the needle visibly pulses', () => {
    const bounce = onLimiter(60)
    expect(bounce.swing).toBeGreaterThan(revLimiter.band * 0.8)
    expect(bounce.swing).toBeLessThan(revLimiter.band * 1.3)
    expect(bounce.needle).toBeGreaterThan(0.025)
  })

  it('bounces the same way revving in neutral', () => {
    const bounce = onLimiter(60, { ...floored, neutral: true })
    expect(bounce.perSecond).toBeGreaterThanOrEqual(4)
    expect(bounce.perSecond).toBeLessThanOrEqual(8)
    expect(bounce.held).toBe(1)
  })
})

describe('fuel cut sound', () => {
  const rate = 48000
  const loudness = (cutting: number, load: number, throttle: number) => {
    const car = new CarPhysics(new FlatWorld(settings))
    car.reset(300)
    car.update(1 / 60, floored, settings)
    const values = new SoundFrame().update(car, floored, settings, freshAmbience(), 1 / 60)
    const synth = new SoundSynth(rate, 1)
    synth.engine.steady = true
    synth.params.set(values)
    synth.params[paramIndex.rpm] = 6300
    synth.params[paramIndex.load] = load
    synth.params[paramIndex.throttle] = throttle
    synth.params[paramIndex.cutting] = cutting
    const channels = soundChannels.map(() => new Float32Array(rate / 4))
    synth.render(channels, rate / 4)
    synth.render(channels, rate / 4)
    const level = (name: (typeof soundChannels)[number]) => {
      const data = channels[channelIndex[name]] as Float32Array
      let sum = 0
      for (const value of data) sum += value * value
      return Math.sqrt(sum / data.length)
    }
    return { exhaust: level('exhaustLeft'), bay: level('bay'), boom: level('boom') }
  }

  it('drops the exhaust, engine bay and cabin boom while the fuel is cut', () => {
    const firing = loudness(0, 1, 1)
    const cut = loudness(1, 0.25, 1)
    expect(cut.exhaust).toBeLessThan(firing.exhaust * 0.5)
    expect(cut.bay).toBeLessThan(firing.bay * 0.6)
    expect(cut.boom).toBeLessThan(firing.boom * 0.8)
  })

  it('quiets the engine bay for the cut itself, not just for the lower load', () => {
    const fueled = loudness(0, 0.25, 1)
    const cut = loudness(1, 0.25, 1)
    expect(cut.bay).toBeLessThan(fueled.bay * 0.6)
    expect(cut.bay).toBeGreaterThan(fueled.bay * 0.2)
  })
})
