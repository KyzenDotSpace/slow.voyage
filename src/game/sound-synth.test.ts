import { describe, expect, it } from 'bun:test'
import { grindKinds } from './road-sound'
import { listening, mixLevels } from './sound-design'
import {
  channelIndex,
  freshParams,
  paramIndex,
  type SoundChannel,
  type SoundParam,
  SoundSynth,
  soundChannels,
  soundParams,
} from './sound-synth'

const rate = 48000

function render(values: Partial<Record<SoundParam, number>>, seconds = 1.5, later = values) {
  const synth = new SoundSynth(rate, 1)
  const frames = Math.round(seconds * rate)
  const out = soundChannels.map(() => new Float32Array(frames))
  const block = soundChannels.map(() => new Float32Array(128))
  for (let at = 0; at + 128 <= frames; at += 128) {
    const now = at < frames / 2 ? values : later
    for (const [name, value] of Object.entries(now))
      synth.params[paramIndex[name as SoundParam]] = value
    synth.render(block, 128)
    for (const [index, data] of out.entries()) data.set(block[index] as Float32Array, at)
  }
  return (channel: SoundChannel) => out[channelIndex[channel]] as Float32Array
}

function loudness(signal: Float32Array, from = 0.3, to = Number.POSITIVE_INFINITY) {
  let sum = 0
  let count = 0
  for (let i = Math.round(from * rate); i < Math.min(signal.length, to * rate); i++) {
    sum += (signal[i] as number) ** 2
    count++
  }
  return Math.sqrt(sum / Math.max(1, count))
}

function line(signal: Float32Array, frequency: number) {
  let real = 0
  let imaginary = 0
  const from = Math.round(0.3 * rate)
  for (let i = from; i < signal.length; i++) {
    const angle = (2 * Math.PI * frequency * i) / rate
    real += (signal[i] as number) * Math.cos(angle)
    imaginary += (signal[i] as number) * Math.sin(angle)
  }
  return Math.hypot(real, imaginary) / (signal.length - from)
}

function beat(signal: Float32Array, hz: number) {
  const step = Math.round(rate / 200)
  const envelope: number[] = []
  for (let i = Math.round(0.4 * rate); i + step < signal.length; i += step) {
    let sum = 0
    for (let j = i; j < i + step; j++) sum += (signal[j] as number) ** 2
    envelope.push(Math.sqrt(sum / step))
  }
  const mean = envelope.reduce((total, value) => total + value, 0) / envelope.length
  let re = 0
  let im = 0
  envelope.forEach((value, k) => {
    re += (value - mean) * Math.cos((2 * Math.PI * hz * k) / 200)
    im += (value - mean) * Math.sin((2 * Math.PI * hz * k) / 200)
  })
  return Math.hypot(re, im) / (mean * envelope.length)
}
function band(signal: Float32Array, centre: number) {
  let sum = 0
  for (let offset = -0.12; offset <= 0.121; offset += 0.02)
    sum += line(signal, centre * (1 + offset)) ** 2
  return Math.sqrt(sum)
}

describe('synth layout', () => {
  it('names every parameter and channel once and starts from sane defaults', () => {
    expect(new Set(soundParams).size).toBe(soundParams.length)
    expect(new Set(soundChannels).size).toBe(soundChannels.length)
    const params = freshParams()
    expect(params[paramIndex.rpm]).toBeGreaterThan(0)
    expect(params[paramIndex.redline]).toBeGreaterThan(params[paramIndex.idle] as number)
    expect(params[paramIndex.roll]).toBe(0)
  })

  it('keeps the road, the air and the surroundings silent until they are asked for', () => {
    const heard = render({})
    for (const channel of [
      'tyresLeft',
      'tyresRight',
      'debris',
      'windLeft',
      'windRight',
      'cabin',
      'ambienceLeft',
      'ambienceRight',
      'turbo',
    ] as const)
      expect(loudness(heard(channel))).toBeLessThan(1e-6)
    expect(loudness(heard('exhaustLeft'))).toBeGreaterThan(0.001)
  })

  it('renders long buffers in one call the same way as short blocks', () => {
    const synth = new SoundSynth(rate, 1)
    const long = soundChannels.map(() => new Float32Array(1024))
    synth.render(long, 1024)
    const other = new SoundSynth(rate, 1)
    const short = soundChannels.map(() => new Float32Array(128))
    for (let at = 0; at < 1024; at += 128) {
      other.render(short, 128)
      for (const [index, data] of short.entries())
        expect(Array.from(data)).toEqual(
          Array.from((long[index] as Float32Array).subarray(at, at + 128)),
        )
    }
  })
})

describe('tyres and road', () => {
  it('rolls louder and brighter with speed and hisses in the wet', () => {
    const slow = render({ speed: 10, roll: 0.02 })('tyresLeft')
    const fast = render({ speed: 40, roll: 0.16 })('tyresLeft')
    expect(loudness(fast)).toBeGreaterThan(loudness(slow) * 4)
    expect(band(fast, 1200) / loudness(fast)).toBeGreaterThan(band(slow, 1200) / loudness(slow))
    const dry = render({ speed: 30, roll: 0.1 })('tyresLeft')
    const wet = render({ speed: 30, roll: 0.1, wet: 0.15 })('tyresLeft')
    expect(band(wet, 6000)).toBeGreaterThan(band(dry, 6000) * 2.5)
  })

  it('squeals at the asked pitch, on the side that slides', () => {
    const heard = render({ speed: 25, squealLeft: 0.1, squealPitch: 1000, rough: 0.1 }, 2)
    const left = heard('tyresLeft')
    expect(loudness(left)).toBeGreaterThan(0.02)
    expect(loudness(heard('tyresRight'))).toBeLessThan(loudness(left) * 0.05)
    expect(band(left, 1000)).toBeGreaterThan(band(left, 700) * 4)
    expect(band(left, 1000)).toBeGreaterThan(band(left, 1400) * 2)
    const low = render({ speed: 25, squealLeft: 0.1, squealPitch: 800, rough: 0.1 }, 2)('tyresLeft')
    expect(band(low, 800)).toBeGreaterThan(band(low, 1000) * 2)
  })

  it('skids lower and rougher than it squeals', () => {
    const skid = render({ speed: 20, skid: 0.1, squealPitch: 1000 }, 2)('tyresLeft')
    expect(loudness(skid)).toBeGreaterThan(0.01)
    expect(band(skid, 580)).toBeGreaterThan(band(skid, 1000))
  })

  it('throws stones only when gravel grains are asked for', () => {
    expect(loudness(render({ speed: 20, gravel: 0.2 })('debris'))).toBeLessThan(1e-6)
    expect(loudness(render({ speed: 20, gravel: 0.2, grains: 40 })('debris'))).toBeGreaterThan(
      0.003,
    )
    expect(loudness(render({ speed: 20, gravel: 0.2 })('tyresLeft'))).toBeGreaterThan(0.01)
    expect(loudness(render({ speed: 20, grass: 0.14 })('tyresRight'))).toBeGreaterThan(0.005)
  })

  it('strikes a road joint once for each counted crossing, front then rear', () => {
    const base = { speed: 20, jointForce: 0.5, wheelbase: 2.6 }
    const still = render({ ...base, joints: 3 }, 1)('debris')
    expect(loudness(still)).toBeLessThan(1e-6)
    const struck = render({ ...base, joints: 3 }, 1, { ...base, joints: 4 })('debris')
    expect(loudness(struck, 0.5, 0.56)).toBeGreaterThan(0.004)
    expect(loudness(struck, 0.6, 0.7)).toBeGreaterThan(0.002)
    expect(loudness(struck, 0.9)).toBeLessThan(loudness(struck, 0.5, 0.56) * 0.1)
  })

  it('clunks firmer and lower at a bridge expansion joint, with a steel ring on steel', () => {
    const hit = (clunk: number, deck = 0) =>
      render({ speed: 20, jointForce: 0.5, jointClunk: clunk, joints: 3, deck }, 1, {
        speed: 20,
        jointForce: 0.5,
        jointClunk: clunk,
        joints: 4,
        deck,
      })('debris')
    const plain = hit(0)
    const stone = hit(1)
    const steel = hit(2, 1)
    expect(loudness(stone, 0.5, 0.6)).toBeGreaterThan(loudness(plain, 0.5, 0.6) * 1.2)
    expect(band(stone, 60) / loudness(stone, 0.5)).toBeGreaterThan(
      band(plain, 60) / loudness(plain, 0.5),
    )
    expect(band(steel, 640)).toBeGreaterThan(band(stone, 640) * 1.5)
  })

  it('rolls hollow and boomy over a steel deck', () => {
    const roll = (deck: number) => render({ speed: 22, roll: 0.3, deck }, 1.5)('tyresLeft')
    const road = roll(0)
    const steel = roll(1)
    expect(band(steel, 118)).toBeGreaterThan(band(road, 118) * 1.3)
    expect(band(steel, 265)).toBeGreaterThan(band(road, 265) * 1.6)
    expect(loudness(steel)).toBeLessThan(loudness(road) * 1.3)
  })

  it('chatters the ABS pump at the pulse rate and chirps the tyres on each release', () => {
    const stop = (antilock: number) =>
      render({ speed: 15, roll: 0.3, antilock, antilockPulse: 14 }, 1.5)
    const plain = stop(0)
    const pumping = stop(1)
    expect(loudness(plain('debris'))).toBeLessThan(1e-6)
    expect(loudness(pumping('debris'))).toBeGreaterThan(0.005)
    expect(beat(pumping('debris'), 14)).toBeGreaterThan(beat(pumping('debris'), 9) * 3)
    expect(beat(pumping('debris'), 14)).toBeGreaterThan(beat(pumping('debris'), 21) * 3)
    expect(beat(pumping('tyresLeft'), 14)).toBeGreaterThan(beat(plain('tyresLeft'), 14) * 2.5)
    expect(loudness(pumping('tyresLeft'))).toBeLessThan(loudness(plain('tyresLeft')) * 1.3)
  })

  it('clunks the driveline low and short each time the lash is taken up', () => {
    const still = render({ shunts: 2, shuntForce: 1 }, 1)('debris')
    expect(loudness(still)).toBeLessThan(1e-6)
    const firm = render({ shunts: 2, shuntForce: 1 }, 1, { shunts: 3, shuntForce: 1 })('debris')
    const soft = render({ shunts: 2, shuntForce: 0.3 }, 1, { shunts: 3, shuntForce: 0.3 })('debris')
    expect(loudness(firm, 0.5, 0.6)).toBeGreaterThan(0.004)
    expect(loudness(soft, 0.5, 0.6)).toBeLessThan(loudness(firm, 0.5, 0.6) * 0.5)
    expect(loudness(firm, 0.8)).toBeLessThan(loudness(firm, 0.5, 0.6) * 0.1)
  })

  it('thumps once for each counted bump', () => {
    const still = render({ bumps: 3, bumpStrength: 0.6 }, 1)('debris')
    expect(loudness(still)).toBeLessThan(1e-6)
    const bumped = render({ bumps: 3, bumpStrength: 0.6 }, 1, { bumps: 4, bumpStrength: 0.6 })(
      'debris',
    )
    expect(loudness(bumped, 0.5, 0.6)).toBeGreaterThan(0.005)
    expect(loudness(bumped, 0.9)).toBeLessThan(loudness(bumped, 0.5, 0.6) * 0.1)
  })

  it('rings a rail brighter than it grinds on rock', () => {
    const rail = render({ speed: 15, scrape: 0.28, grind: grindKinds.metal })('debris')
    const rock = render({ speed: 15, scrape: 0.28, grind: grindKinds.stone })('debris')
    expect(band(rail, 1820) / loudness(rail)).toBeGreaterThan(band(rock, 1820) / loudness(rock))
    expect(loudness(rail)).toBeGreaterThan(0.01)
  })

  it('scrapes wood low and chattering, and grinds stone with grit', () => {
    const scrape = (grind: number) => render({ speed: 12, scrape: 0.2, grind }, 2)('debris')
    const wood = scrape(grindKinds.wood)
    const stone = scrape(grindKinds.stone)
    const metal = scrape(grindKinds.metal)
    const low = (signal: Float32Array) => band(signal, 300) / loudness(signal)
    expect(low(wood)).toBeGreaterThan(low(stone) * 2)
    expect(low(wood)).toBeGreaterThan(low(metal) * 2)
    const crest = (signal: Float32Array) => {
      let peak = 0
      for (let i = Math.round(0.3 * rate); i < signal.length; i++)
        peak = Math.max(peak, Math.abs(signal[i] as number))
      return peak / loudness(signal)
    }
    expect(crest(stone)).toBeGreaterThan(crest(metal))
    expect(band(stone, 3800) / loudness(stone)).toBeGreaterThan(band(wood, 3800) / loudness(wood))
    const swing = (signal: Float32Array) => {
      const windows: number[] = []
      for (let at = 0.4; at + 0.05 <= 2; at += 0.05) windows.push(loudness(signal, at, at + 0.05))
      return Math.max(...windows) / Math.min(...windows)
    }
    expect(swing(wood)).toBeGreaterThan(swing(metal))
  })
})

describe('wind, rain and surroundings', () => {
  it('blows on both sides with different turbulence', () => {
    const heard = render({ speed: 40, rush: 0.15, band: 1600 }, 2)
    const left = heard('windLeft')
    const right = heard('windRight')
    expect(loudness(left)).toBeGreaterThan(0.02)
    let apart = 0
    for (let i = 0; i < left.length; i++)
      apart += Math.abs((left[i] as number) - (right[i] as number))
    expect(apart / left.length).toBeGreaterThan(loudness(left) * 0.5)
  })

  it('gusts instead of holding a constant level', () => {
    const wind = render({ speed: 40, rush: 0.15, band: 1600 }, 12)('windLeft')
    const windows: number[] = []
    for (let at = 1; at + 0.5 <= 12; at += 0.5) windows.push(loudness(wind, at, at + 0.5))
    expect(Math.max(...windows) / Math.min(...windows)).toBeGreaterThan(1.15)
  })

  it('rains on the bodywork and outside, harder at speed', () => {
    const parked = render({ rain: 0.07, drops: 0.07 }, 3)
    const driving = render({ rain: 0.07, drops: 0.07, speed: 40 }, 3)
    expect(loudness(parked('ambienceLeft'))).toBeGreaterThan(0.005)
    expect(loudness(parked('cabin'))).toBeGreaterThan(0.0005)
    expect(loudness(driving('cabin'))).toBeGreaterThan(loudness(parked('cabin')) * 1.4)
  })

  it('sings, chirps and rushes only when the surroundings call for it', () => {
    expect(loudness(render({ birds: 0.5 }, 12)('ambienceLeft'))).toBeGreaterThan(0.0005)
    expect(loudness(render({ birds: 0.5, rain: 0.07 }, 6)('ambienceLeft'))).toBeGreaterThan(0)
    const insects = render({ insects: 0.5 }, 3)('ambienceRight')
    expect(band(insects, 4820)).toBeGreaterThan(band(insects, 2000) * 5)
    const left = render({ falls: 0.15, fallsPan: -1 }, 2)
    expect(loudness(left('ambienceLeft'))).toBeGreaterThan(loudness(left('ambienceRight')) * 5)
    expect(loudness(render({ surf: 0.1 }, 12)('ambienceLeft'))).toBeGreaterThan(0.002)
    expect(loudness(render({ water: 0.06 }, 3)('ambienceLeft'))).toBeGreaterThan(0.001)
  })
})

describe('cabin balance at a steady cruise', () => {
  const cruise = { rpm: 2150, load: 0.064, throttle: 0.064, speed: 13.9, roll: 0.043 }
  const heard = (camera: 'chase' | 'cockpit', voice: ReturnType<typeof render>) => {
    const ear = listening(camera, 'touring')
    const exhaust = loudness(voice('exhaustLeft')) * ear.exhaust * mixLevels.engine * ear.outside
    const boom = loudness(voice('boom')) * ear.boom * mixLevels.boom
    const bay = loudness(voice('bay')) * ear.bay * mixLevels.engine * mixLevels.intake * 2
    return {
      engine: Math.hypot(exhaust, boom, bay),
      roof: loudness(voice('cabin')) * ear.cabin * mixLevels.drumming,
    }
  }

  it('sounds quieter from the seat than from the chase camera', () => {
    const voice = render(cruise, 2)
    expect(heard('cockpit', voice).engine).toBeLessThan(heard('chase', voice).engine)
  })

  it('drones under load rather than at a light cruise', () => {
    const light = loudness(render(cruise, 2)('boom'))
    const pulling = loudness(render({ ...cruise, load: 1, throttle: 1 }, 2)('boom'))
    expect(pulling).toBeGreaterThan(light * 4)
  })

  it('lets rain on the roof sit a few decibels under the engine inside, in either cruising gear', () => {
    const gaps = [1450, 2150].map((rpm) => {
      const inside = heard('cockpit', render({ ...cruise, rpm, rain: 0.042, drops: 0.042 }, 3))
      return 20 * Math.log10(inside.engine / inside.roof)
    })
    const mean = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length
    expect(mean).toBeGreaterThan(1)
    expect(mean).toBeLessThan(8)
    for (const gap of gaps) expect(gap).toBeGreaterThan(-3)
  })
})
