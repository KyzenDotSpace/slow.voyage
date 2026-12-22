import { describe, expect, it } from 'bun:test'
import {
  type BikeExhaust,
  bikeExhaustCatalog,
  bikeExhausts,
  bikeVoice,
  exhaustsFor,
} from './bike-exhausts'
import {
  crankShape,
  type EngineSound,
  EngineVoice,
  engineSoundFor,
  engineSounds,
  engineVoiceIndex,
  engineVoices,
} from './engine-sound'
import { type BikeId, bikeIds, bikes, royalEnfield } from './motorcycles'
import { CarPhysics, type Input } from './physics'
import { decodeSettings } from './settings'
import { SoundFrame } from './sound-frame'
import { paramIndex, SoundSynth, soundChannels } from './sound-synth'
import { freshAmbience } from './soundscape'
import { defaults, type Settings, World } from './world'

const rate = 48000
const bulletStyle: readonly BikeExhaust[] = ['indori', 'punjab', 'short-punjab', 'red-rooster']

function render(
  sound: EngineSound,
  bike: BikeId,
  revs: number,
  load: number,
  seconds = 1.2,
  steady = true,
) {
  const profile = bikes[bike].profile
  const voice = new EngineVoice(rate, 1)
  voice.configure(sound)
  voice.steady = steady
  voice.idle = profile.idle
  voice.redline = profile.redline
  voice.rpm = profile.idle + (profile.redline - profile.idle) * revs
  voice.load = voice.throttle = load
  const frames = Math.round(seconds * rate)
  const left = new Float32Array(frames)
  const right = new Float32Array(frames)
  const bay = new Float32Array(frames)
  const block = [0, 1, 2, 3].map(() => new Float32Array(128))
  for (let at = 0; at + 128 <= frames; at += 128) {
    voice.render(
      block[0] as Float32Array,
      block[1] as Float32Array,
      block[2] as Float32Array,
      block[3] as Float32Array,
      128,
    )
    left.set(block[0] as Float32Array, at)
    right.set(block[1] as Float32Array, at)
    bay.set(block[2] as Float32Array, at)
  }
  return { left, right, bay, rpm: voice.rpm }
}

function loudness(signal: Float32Array, from = 0.3) {
  let sum = 0
  let count = 0
  for (let i = Math.round(from * rate); i < signal.length; i++) {
    sum += (signal[i] as number) ** 2
    count++
  }
  return Math.sqrt(sum / Math.max(1, count))
}

function brightness(signal: Float32Array) {
  const slope = new Float32Array(signal.length - 1)
  for (let i = 1; i < signal.length; i++)
    slope[i - 1] = (signal[i] as number) - (signal[i - 1] as number)
  return loudness(slope) / loudness(signal)
}

function lowShare(signal: Float32Array, cutoff: number) {
  const alpha = 1 - Math.exp((-2 * Math.PI * cutoff) / rate)
  let state = 0
  const low = new Float32Array(signal.length)
  for (let i = 0; i < signal.length; i++) {
    state += ((signal[i] as number) - state) * alpha
    low[i] = state
  }
  return loudness(low) / loudness(signal)
}

describe('bike exhaust setting', () => {
  it('defaults to the stock silencer and decodes only known exhausts', () => {
    expect(defaults.bikeExhaust).toBe('stock')
    expect(decodeSettings({}).bikeExhaust).toBe('stock')
    for (const exhaust of bikeExhausts)
      expect(decodeSettings({ bikeExhaust: exhaust }).bikeExhaust).toBe(exhaust)
    expect(decodeSettings({ bikeExhaust: 'straight-pipe' }).bikeExhaust).toBe('stock')
    expect(decodeSettings({ bikeExhaust: 3 }).bikeExhaust).toBe('stock')
  })

  it('names and describes every exhaust for the garage', () => {
    for (const exhaust of bikeExhausts) {
      const entry = bikeExhaustCatalog[exhaust]
      expect(entry.name.length).toBeGreaterThan(2)
      expect(entry.description.length).toBeGreaterThan(20)
      expect(entry.description).not.toContain(String.fromCharCode(0x2014))
    }
  })

  it.each(bikeIds)('the %s offers only exhausts that make sense for it', (bike) => {
    const offered = exhaustsFor(bike)
    const sound = bikes[bike].sound
    expect(offered[0]).toBe('stock')
    expect(offered).toContain('free-flow')
    if (bikes[bike].maker !== royalEnfield)
      for (const exhaust of bulletStyle) expect(offered).not.toContain(exhaust)
    if (bikes[bike].maker === royalEnfield) expect(offered).toContain('red-rooster')
    if (sound.cylinders < 2 || sound.twoStroke) {
      expect(offered).not.toContain('slip-on')
      expect(offered).not.toContain('full-system')
    }
    if (
      bikes[bike].maker === royalEnfield &&
      sound.cylinders === 1 &&
      sound.layout.includes('long')
    )
      for (const exhaust of ['indori', 'punjab', 'short-punjab'] as const)
        expect(offered).toContain(exhaust)
    if (sound.cylinders >= 2 && !sound.twoStroke) {
      expect(offered).toContain('slip-on')
      expect(offered).toContain('full-system')
      expect(offered).not.toContain('punjab')
    }
  })

  it('falls back to the stock voice when a bike cannot take an exhaust', () => {
    expect(bikeVoice('ninjazx10r', 'punjab')).toBe(bikes.ninjazx10r.sound)
    expect(bikeVoice('rx100', 'full-system')).toBe(bikes.rx100.sound)
    expect(
      engineSoundFor({
        vehicle: 'motorcycle',
        supercarModel: 'classic',
        bike: 'panigalev4',
        bikeExhaust: 'indori',
      }),
    ).toBe(bikes.panigalev4.sound)
    expect(bikeVoice('bullet350', 'punjab')).not.toBe(bikes.bullet350.sound)
    expect(bikeVoice('bullet350', 'punjab')).toBe(bikeVoice('bullet350', 'punjab'))
  })

  it('sends every bike and exhaust variant to the worklet as its own voice', () => {
    const seen = new Set<number>()
    for (const bike of bikeIds)
      for (const exhaust of exhaustsFor(bike)) {
        const index = engineVoiceIndex({
          vehicle: 'motorcycle',
          supercarModel: 'classic',
          bike,
          bikeExhaust: exhaust,
        })
        expect(engineVoices[index]).toBe(bikeVoice(bike, exhaust))
        expect(seen.has(index)).toBe(false)
        seen.add(index)
      }
    expect(engineVoiceIndex(defaults)).toBe(0)
    expect(engineVoices[engineVoiceIndex({ ...defaults, vehicle: 'pickup' })]).toBe(
      engineSounds.pickup,
    )
  })

  it('the synth voices the fitted exhaust from the frame index', () => {
    const settings: Settings = {
      ...defaults,
      roadMode: 'straight',
      vehicle: 'motorcycle',
      bike: 'bullet350',
      bikeExhaust: 'punjab',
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
    const car = new CarPhysics(new World(settings))
    car.reset(300)
    car.update(1 / 60, rest, settings)
    const values = new SoundFrame().update(car, rest, settings, freshAmbience(), 1 / 60)
    expect(engineVoices[values[paramIndex.vehicle] as number]).toBe(
      bikeVoice('bullet350', 'punjab'),
    )
    const heard = (sound: EngineSound | null) => {
      const synth = new SoundSynth(rate, 1)
      synth.engine.steady = true
      synth.params.set(values)
      synth.params[paramIndex.rpm] = 2500
      synth.params[paramIndex.load] = synth.params[paramIndex.throttle] = 0.6
      if (sound) synth.engine.configure(sound)
      const channels = soundChannels.map(() => new Float32Array(4096))
      synth.render(channels, 4096)
      return Array.from(channels[0] as Float32Array)
    }
    const direct = (() => {
      const voice = new EngineVoice(rate, 1)
      voice.configure(bikeVoice('bullet350', 'punjab'))
      voice.steady = true
      voice.idle = values[paramIndex.idle] as number
      voice.redline = values[paramIndex.redline] as number
      voice.rpm = 2500
      voice.load = voice.throttle = Math.fround(0.6)
      voice.shifts = values[paramIndex.shifts] as number
      voice.clunk = values[paramIndex.clunk] as number
      voice.speed = values[paramIndex.speed] as number
      voice.pops = values[paramIndex.pops] as number
      voice.popLevel = values[paramIndex.popLevel] as number
      voice.cutting = values[paramIndex.cutting] as number
      const out = [0, 1, 2, 3].map(() => new Float32Array(128))
      const left: number[] = []
      for (let block = 0; block < 32; block++) {
        voice.render(
          out[0] as Float32Array,
          out[1] as Float32Array,
          out[2] as Float32Array,
          out[3] as Float32Array,
          128,
        )
        left.push(...(out[0] as Float32Array))
      }
      return left
    })()
    expect(heard(null)).toEqual(direct)
  })
})

describe('bike exhaust voices', () => {
  const bullet = (exhaust: BikeExhaust, revs = 0.45, load = 0.7) => {
    const out = render(bikeVoice('bullet350', exhaust), 'bullet350', revs, load)
    const mono = out.left.map((value, index) => (value + (out.right[index] as number)) / 2)
    return { mono, level: loudness(mono) }
  }

  it('gets louder from stock through the Indori, short Punjab and free flow', () => {
    const stock = bullet('stock').level
    expect(bullet('indori').level).toBeGreaterThan(stock * 1.15)
    expect(bullet('punjab').level).toBeGreaterThan(stock * 1.15)
    expect(bullet('short-punjab').level).toBeGreaterThan(bullet('indori').level)
    expect(bullet('red-rooster').level).toBeGreaterThan(stock * 1.15)
    expect(bullet('free-flow').level).toBeGreaterThan(stock * 1.4)
  })

  it('booms deeper through the long Punjab bottle than the short one or the Indori', () => {
    const idle = (exhaust: BikeExhaust) => bullet(exhaust, 0.05, 0.2).mono
    expect(lowShare(idle('punjab'), 100)).toBeGreaterThan(lowShare(idle('short-punjab'), 100))
    expect(lowShare(idle('punjab'), 100)).toBeGreaterThan(lowShare(idle('indori'), 100))
    expect(brightness(bullet('short-punjab').mono)).toBeGreaterThan(
      brightness(bullet('punjab').mono),
    )
  })

  it('crackles more on the overrun with performance silencers', () => {
    for (const exhaust of ['red-rooster', 'free-flow'] as const)
      expect(bikeVoice('bullet350', exhaust).pops).toBeGreaterThan(bikes.bullet350.sound.pops)
    for (const exhaust of ['slip-on', 'full-system', 'free-flow'] as const)
      expect(bikeVoice('ninjazx10r', exhaust).pops).toBeGreaterThan(bikes.ninjazx10r.sound.pops)
    expect(bikeVoice('ninjazx10r', 'full-system').volume).toBeGreaterThan(
      bikeVoice('ninjazx10r', 'slip-on').volume,
    )
  })

  it.each(bikeIds)('every exhaust on the %s stays finite and bounded', (bike) => {
    for (const exhaust of exhaustsFor(bike)) {
      const out = render(bikeVoice(bike, exhaust), bike, 1, 1, 0.4, false)
      for (const signal of [out.left, out.right, out.bay]) {
        let peak = 0
        for (const value of signal) {
          expect(Number.isFinite(value)).toBe(true)
          peak = Math.max(peak, Math.abs(value))
        }
        expect(peak).toBeLessThan(8)
      }
    }
  })
})

describe('motorcycle synthesis', () => {
  const single = bikes.bullet350.sound

  it('leaves voices without the new parts exactly as they were', () => {
    const plain = render(engineSounds.touring, 'bullet350', 0.4, 0.8, 0.3, false)
    const spelled = render(
      { ...engineSounds.touring, pan: 0, crank: 0 },
      'bullet350',
      0.4,
      0.8,
      0.3,
      false,
    )
    expect(Array.from(spelled.left)).toEqual(Array.from(plain.left))
    expect(Array.from(spelled.bay)).toEqual(Array.from(plain.bay))
  })

  it('swings the crank hardest on a single and barely on an even four', () => {
    const peak = (sound: Pick<EngineSound, 'cylinders' | 'firing'>) =>
      Math.max(...Array.from(crankShape(sound), Math.abs))
    expect(peak({ cylinders: 1, firing: [0] })).toBeCloseTo(1, 5)
    expect(peak(bikes.fatboy114.sound)).toBeGreaterThan(0.5)
    expect(peak(bikes.ninjazx10r.sound)).toBeLessThan(0.3)
  })

  it('keeps the exact firing rate while the crank speeds and slows within a cycle', () => {
    const swinging = render({ ...single, crank: 0.4 }, 'bullet350', 0, 0, 3)
    const cycle = swinging.rpm / 120
    let on = 0
    let between = 0
    for (let harmonic = 1; harmonic <= 8; harmonic++) {
      let real = 0
      let imaginary = 0
      let realOff = 0
      let imaginaryOff = 0
      for (let i = rate / 2; i < swinging.left.length; i++) {
        const value = swinging.left[i] as number
        const angle = (2 * Math.PI * cycle * harmonic * i) / rate
        const offAngle = (2 * Math.PI * cycle * (harmonic + 0.5) * i) / rate
        real += value * Math.cos(angle)
        imaginary += value * Math.sin(angle)
        realOff += value * Math.cos(offAngle)
        imaginaryOff += value * Math.sin(offAngle)
      }
      on += Math.hypot(real, imaginary)
      between += Math.hypot(realOff, imaginaryOff)
    }
    expect(on).toBeGreaterThan(between * 6)
  })

  it('rings the silencer on longer between beats with a longer boom', () => {
    const tail = (ring: number) => {
      const sound = {
        ...single,
        silencer: { ...(single.silencer as NonNullable<EngineSound['silencer']>), ring, level: 1 },
      }
      const { left, rpm } = render(sound, 'bullet350', 0, 0, 2)
      const period = Math.round((rate * 120) / rpm)
      let early = 0
      let late = 0
      for (let at = rate; at + period <= left.length; at += period) {
        let peak = 0
        let where = at
        for (let i = at; i < at + period; i++)
          if (Math.abs(left[i] as number) > peak) {
            peak = Math.abs(left[i] as number)
            where = i
          }
        for (let i = where; i < where + Math.round(period * 0.1) && i < left.length; i++)
          early += (left[i] as number) ** 2
        for (
          let i = where + Math.round(period * 0.25);
          i < where + Math.round(period * 0.5) && i < left.length;
          i++
        )
          late += (left[i] as number) ** 2
      }
      return late / early
    }
    expect(tail(0.12)).toBeGreaterThan(tail(0.015) * 2)
  })

  it('fills the gap after each blowdown with the displacement phase', () => {
    const depth = (blowdown: number) => {
      const { left } = render({ ...single, blowdown }, 'bullet350', 0.1, 0.6, 1.5)
      return loudness(left)
    }
    expect(depth(0.3)).toBeGreaterThan(depth(1) * 1.05)
  })

  it('sits the pipe on the right of the bike', () => {
    const { left, right } = render(single, 'bullet350', 0.2, 0.6)
    expect(loudness(right)).toBeGreaterThan(loudness(left) * 1.2)
    const twin = render(bikes.interceptor650.sound, 'interceptor650', 0.2, 0.6)
    expect(loudness(twin.right) / loudness(twin.left)).toBeLessThan(1.15)
  })

  it('ticks its tappets and rattles its chain in the engine channel', () => {
    const quiet = { ...single, mechanics: undefined }
    const ticking = render(single, 'bullet350', 0, 0)
    const silent = render(quiet, 'bullet350', 0, 0)
    expect(brightness(ticking.bay)).toBeGreaterThan(brightness(silent.bay))
    expect(loudness(ticking.bay)).toBeGreaterThan(loudness(silent.bay))
  })

  it('comes on the pipe and ring-dings at low load on a two-stroke', () => {
    const stroke = bikes.rx100.sound
    const [low, high] = stroke.twoStroke?.band ?? [0, 1]
    const flat = { ...stroke, twoStroke: stroke.twoStroke && { ...stroke.twoStroke, surge: 0 } }
    const middle = (low + high) / 2
    const onPipe = loudness(render(stroke, 'rx100', middle, 1).left)
    const offPipe = loudness(render(flat, 'rx100', middle, 1).left)
    expect(onPipe).toBeGreaterThan(offPipe * 1.2)
    const beats = (sound: EngineSound) => {
      const { left, rpm } = render(sound, 'rx100', 0, 0, 3, false)
      const period = Math.round((rate * 60) / rpm)
      const peaks: number[] = []
      for (let at = rate; at + period <= left.length; at += period) {
        let peak = 0
        for (let i = at; i < at + period; i++) peak = Math.max(peak, Math.abs(left[i] as number))
        peaks.push(peak)
      }
      const mean = peaks.reduce((sum, value) => sum + value, 0) / peaks.length
      return (
        Math.sqrt(peaks.reduce((sum, value) => sum + (value - mean) ** 2, 0) / peaks.length) / mean
      )
    }
    const steadyStroke = {
      ...stroke,
      twoStroke: stroke.twoStroke && { ...stroke.twoStroke, ding: 0 },
    }
    expect(beats(stroke)).toBeGreaterThan(beats(steadyStroke) * 1.2)
  })
})
