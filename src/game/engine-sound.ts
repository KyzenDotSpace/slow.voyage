import { type BikeExhaust, bikeExhaustVoices, bikeVoice } from './bike-exhausts'
import { Biquad, Blocker, Drift, glide, limit, Noise, Pipe, Resonator, Ringer } from './dsp'
import { bikes, defaultBike } from './motorcycles'
import type { SupercarModel } from './supercars'
import type { Settings, Vehicle } from './world'

export interface Silencer {
  boom: number
  ring: number
  level: number
  glide: number
  chamber: number
  echo: number
  packing: number
  leak: number
}

export interface Mechanics {
  tappets: number
  tappetPitch: number
  chain: number
  chainTeeth: number
  clutch: number
}

export interface TwoStroke {
  pipe: number
  band: readonly [low: number, high: number]
  surge: number
  ring: number
  ding: number
}

export interface EngineSound {
  layout: string
  cylinders: number
  firing: readonly number[]
  banks: readonly number[]
  pulse: readonly [relaxed: number, loaded: number]
  duration: number
  imbalance: number
  roughness: number
  lope: number
  header: readonly [number, number]
  tail: readonly [number, number]
  reflection: readonly [header: number, tail: number]
  damping: number
  body: readonly (readonly [frequency: number, q: number, decibels: number])[]
  muffler: readonly [closed: number, open: number]
  rasp: number
  flow: number
  crossover: number
  intake: { runner: number; throat: number; level: number; hiss: number }
  valvetrain: number
  clatter: number
  whine: number
  rumble: number
  turbo: { level: number; whistle: readonly [number, number]; flutter: number } | null
  blower?: { level: number; order: number }
  stagger?: readonly number[]
  blowdown?: number
  exhaustOpen?: number
  crank?: number
  silencer?: Silencer
  mechanics?: Mechanics
  twoStroke?: TwoStroke
  pan?: number
  grit?: number
  roar?: number
  chest?: readonly [frequency: number, q: number, decibels: number]
  pops: number
  volume: number
}

const even = (cylinders: number) =>
  Array.from({ length: cylinders }, (_, index) => (720 / cylinders) * index)

export const engineSounds: Record<Vehicle, EngineSound> = {
  touring: {
    layout: 'cross-plane V8',
    cylinders: 8,
    firing: even(8),
    banks: [0, 1, 1, 0, 1, 0, 0, 1],
    pulse: [0.006, 0.003],
    duration: 0.11,
    imbalance: 0.22,
    roughness: 0.1,
    lope: 0.04,
    header: [168, 181],
    tail: [43, 46],
    reflection: [0.36, 0.4],
    damping: 2600,
    body: [
      [128, 2.2, 5],
      [540, 2.4, 3],
      [1750, 1.6, -3],
    ],
    muffler: [1300, 4200],
    rasp: 0.9,
    flow: 0.3,
    crossover: 0.6,
    intake: { runner: 310, throat: 520, level: 0.5, hiss: 0.35 },
    valvetrain: 0.25,
    clatter: 0,
    whine: 0.25,
    rumble: 0.5,
    turbo: null,
    pops: 0.12,
    volume: 2.0,
  },
  roadster: {
    layout: 'straight-six',
    cylinders: 6,
    firing: even(6),
    banks: [0, 1, 0, 1, 0, 1],
    pulse: [0.0052, 0.0026],
    duration: 0.1,
    imbalance: 0.22,
    roughness: 0.12,
    lope: 0.03,
    header: [236, 244],
    tail: [61, 63],
    reflection: [0.42, 0.4],
    damping: 4200,
    body: [
      [185, 2.6, 4],
      [690, 3, 5],
      [2300, 2, 3],
    ],
    muffler: [1700, 6500],
    rasp: 1.7,
    flow: 0.45,
    crossover: 0.75,
    intake: { runner: 420, throat: 760, level: 0.85, hiss: 0.5 },
    valvetrain: 0.4,
    clatter: 0,
    whine: 0.35,
    rumble: 0.35,
    turbo: null,
    pops: 0.75,
    volume: 1.75,
  },
  hatchback: {
    layout: 'turbocharged inline-four',
    cylinders: 4,
    firing: even(4),
    banks: [0, 0, 0, 0],
    pulse: [0.003, 0.0012],
    duration: 0.11,
    imbalance: 0.25,
    roughness: 0.1,
    lope: 0.02,
    header: [205, 205],
    tail: [57, 57],
    reflection: [0.36, 0.4],
    damping: 2800,
    body: [
      [172, 2.4, 0],
      [850, 1.6, 5],
      [2000, 1.4, 2],
    ],
    muffler: [2200, 3600],
    rasp: 0.8,
    flow: 0.3,
    crossover: 1,
    intake: { runner: 380, throat: 640, level: 0.55, hiss: 0.55 },
    valvetrain: 0.45,
    clatter: 0,
    whine: 0.3,
    rumble: 0.3,
    turbo: { level: 0.55, whistle: [2300, 8600], flutter: 1 },
    grit: 1.2,
    roar: 1.5,
    pops: 0.25,
    volume: 1.8,
  },
  supercar: {
    layout: 'V12',
    cylinders: 12,
    firing: even(12),
    banks: [0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0],
    pulse: [0.0044, 0.0019],
    duration: 0.085,
    imbalance: 0.2,
    roughness: 0.07,
    lope: 0.01,
    header: [318, 336],
    tail: [82, 88],
    reflection: [0.45, 0.4],
    damping: 6500,
    body: [
      [240, 2.4, 5],
      [980, 3.2, 4],
      [3100, 2.2, -2],
    ],
    chest: [210, 1.2, 8],
    muffler: [2200, 6500],
    rasp: 1.5,
    flow: 0.3,
    crossover: 0.45,
    intake: { runner: 560, throat: 1150, level: 0.5, hiss: 0.55 },
    valvetrain: 0.5,
    clatter: 0,
    whine: 0.5,
    rumble: 0.3,
    turbo: null,
    pops: 0.7,
    volume: 1.7,
  },
  pickup: {
    layout: 'pushrod V8',
    cylinders: 8,
    firing: even(8),
    banks: [0, 1, 1, 0, 1, 0, 0, 1],
    pulse: [0.0078, 0.0044],
    duration: 0.13,
    imbalance: 0.3,
    roughness: 0.18,
    lope: 0.14,
    header: [118, 139],
    tail: [31, 37],
    reflection: [0.42, 0.45],
    damping: 2100,
    body: [
      [92, 2, 6],
      [410, 2.2, 4],
      [1300, 1.4, -2],
    ],
    muffler: [1000, 3200],
    rasp: 1.3,
    flow: 0.4,
    crossover: 0.15,
    intake: { runner: 240, throat: 430, level: 0.7, hiss: 0.4 },
    valvetrain: 0.5,
    clatter: 0,
    whine: 0.4,
    rumble: 0.8,
    turbo: null,
    pops: 0.2,
    volume: 1.5,
  },
  motorcycle: bikes[defaultBike].sound,
  bus: {
    layout: 'turbo-diesel inline-six',
    cylinders: 6,
    firing: even(6),
    banks: [0, 0, 0, 0, 0, 0],
    pulse: [0.0074, 0.0052],
    duration: 0.14,
    imbalance: 0.2,
    roughness: 0.1,
    lope: 0.02,
    header: [104, 104],
    tail: [27, 27],
    reflection: [0.36, 0.26],
    damping: 1700,
    body: [
      [84, 1.4, 3],
      [355, 2, 4],
      [1100, 1.4, -3],
    ],
    muffler: [800, 2300],
    rasp: 0.7,
    flow: 0.4,
    crossover: 1,
    intake: { runner: 190, throat: 350, level: 0.45, hiss: 0.6 },
    valvetrain: 0.5,
    clatter: 1,
    whine: 0.6,
    rumble: 0.9,
    turbo: { level: 0.7, whistle: [1900, 7200], flutter: 0 },
    pops: 0,
    volume: 1.25,
  },
}

export const soundVehicles = [
  'touring',
  'roadster',
  'hatchback',
  'supercar',
  'pickup',
  'motorcycle',
  'bus',
] as const satisfies readonly Vehicle[]

export const supercarSounds: Record<Exclude<SupercarModel, 'classic'>, EngineSound> = {
  grand: {
    layout: 'twin-turbo straight-six',
    cylinders: 6,
    firing: even(6),
    banks: [0, 1, 0, 1, 0, 1],
    pulse: [0.0055, 0.0028],
    duration: 0.1,
    imbalance: 0.2,
    roughness: 0.1,
    lope: 0.02,
    header: [222, 230],
    tail: [54, 57],
    reflection: [0.42, 0.42],
    damping: 3600,
    body: [
      [150, 2.4, 6],
      [620, 2.8, 5],
      [2100, 2, 2],
    ],
    muffler: [1500, 6000],
    rasp: 1.5,
    flow: 0.45,
    crossover: 0.8,
    intake: { runner: 400, throat: 720, level: 0.7, hiss: 0.6 },
    valvetrain: 0.35,
    clatter: 0,
    whine: 0.3,
    rumble: 0.45,
    turbo: { level: 0.6, whistle: [2600, 9200], flutter: 1 },
    pops: 0.95,
    volume: 2.1,
  },
  longtail: {
    layout: 'flat-plane V8',
    cylinders: 8,
    firing: even(8),
    banks: [0, 1, 0, 1, 0, 1, 0, 1],
    pulse: [0.0046, 0.002],
    duration: 0.09,
    imbalance: 0.16,
    roughness: 0.06,
    lope: 0.01,
    header: [286, 298],
    tail: [72, 76],
    reflection: [0.44, 0.4],
    damping: 5600,
    body: [
      [210, 2.4, 4],
      [860, 3, 6],
      [2800, 2.2, 4],
    ],
    muffler: [2000, 8800],
    rasp: 2,
    flow: 0.5,
    crossover: 0.5,
    intake: { runner: 520, throat: 1020, level: 0.55, hiss: 0.5 },
    valvetrain: 0.45,
    clatter: 0,
    whine: 0.45,
    rumble: 0.3,
    turbo: null,
    pops: 0.65,
    volume: 2.3,
  },
  track: {
    layout: 'V10',
    cylinders: 10,
    firing: even(10),
    banks: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    pulse: [0.0042, 0.0018],
    duration: 0.08,
    imbalance: 0.18,
    roughness: 0.08,
    lope: 0.01,
    header: [330, 344],
    tail: [86, 90],
    reflection: [0.46, 0.42],
    damping: 6800,
    body: [
      [260, 2.4, 3],
      [1080, 3.2, 6],
      [3300, 2.2, 5],
    ],
    muffler: [2400, 10000],
    rasp: 2.4,
    flow: 0.55,
    crossover: 0.4,
    intake: { runner: 600, throat: 1200, level: 0.6, hiss: 0.55 },
    valvetrain: 0.55,
    clatter: 0,
    whine: 0.5,
    rumble: 0.28,
    turbo: null,
    pops: 0.85,
    volume: 2.5,
  },
}

export const engineVoices: readonly EngineSound[] = [
  ...soundVehicles.map((vehicle) => engineSounds[vehicle]),
  supercarSounds.grand,
  supercarSounds.longtail,
  supercarSounds.track,
  ...bikeExhaustVoices,
]

type VoiceChoice = Pick<Settings, 'vehicle' | 'supercarModel' | 'bike'> & {
  bikeExhaust?: BikeExhaust
}

export function engineSoundFor(settings: VoiceChoice) {
  if (settings.vehicle === 'motorcycle') return bikeVoice(settings.bike, settings.bikeExhaust)
  return settings.vehicle === 'supercar' && settings.supercarModel !== 'classic'
    ? supercarSounds[settings.supercarModel]
    : engineSounds[settings.vehicle]
}

export function engineVoiceIndex(settings: VoiceChoice) {
  return Math.max(0, engineVoices.indexOf(engineSoundFor(settings)))
}

export const popVoice = {
  fade: 0.02,
  span: [0.0011, 0.0014] as const,
  boom: 170,
  snap: 2600,
  level: 0.9,
}

export function firingFrequency(sound: EngineSound, rpm: number) {
  return (rpm / 60) * (sound.cylinders / 2)
}

export const combustion = {
  spread: 0.16,
  jitter: 0.008,
  cut: 0.9,
  ramp: 0.01,
  release: 0.05,
  crack: [0.2, 0.5] as const,
  band: 1900,
  width: 1.4,
  grit: 6,
} as const

export const turboSpool = { rise: 0.55, fall: 0.22, blowOff: 0.45, lift: 0.5 } as const

export function spoolTurbo(spool: number, load: number, revs: number, dt: number) {
  const reach = limit(revs / 0.7, 0, 1)
  const target = limit(load, 0, 1) * reach * reach * (3 - 2 * reach)
  const time = target > spool ? turboSpool.rise : turboSpool.fall
  return spool + (target - spool) * (1 - Math.exp(-dt / time))
}

export const ignition = { crank: 0.75, flare: 1.4, crankRpm: 210, starter: 3.1 } as const

export const fuelCut = { bay: 0.35 }

export const overrun = { revs: 0.3, load: 0.08, burst: 0.4, warmUp: 1.2, coolDown: 2.6 } as const

export function afterfire(sound: EngineSound, heat: number, revs: number, bursting: boolean) {
  if (!sound.pops || revs < overrun.revs) return 0
  const reach = limit((revs - overrun.revs) / 0.4, 0, 1)
  return limit(sound.pops * reach * (0.1 * heat + (bursting ? 0.5 : 0)), 0, 0.9)
}

const most = 16
const crankSteps = 256

class Collector {
  header: Pipe
  tail: Pipe
  body: [Biquad, Biquad, Biquad]
  muffler: Biquad
  blocker: Blocker
  boom: Resonator
  chamber: Pipe
  pipe: Biquad
  chest: Biquad
  grit: Biquad
  packed = 0
  constructor(rate: number) {
    this.header = new Pipe(rate, 0.012)
    this.tail = new Pipe(rate, 0.03)
    this.body = [new Biquad(rate), new Biquad(rate), new Biquad(rate)]
    this.muffler = new Biquad(rate)
    this.blocker = new Blocker(rate)
    this.boom = new Resonator(rate)
    this.chamber = new Pipe(rate, 0.012)
    this.pipe = new Biquad(rate)
    this.chest = new Biquad(rate)
    this.grit = new Biquad(rate).bandpass(combustion.band, combustion.width)
  }
  silence(muffled: number, raw: number, silencer: Silencer, packing: number, bend: number) {
    let out = muffled
    if (packing > 0) {
      this.packed += (out - this.packed) * packing + 1e-25
      out = this.packed
    }
    if (silencer.chamber > 0) out = this.chamber.run(out, silencer.echo)
    return (
      out * (1 - silencer.leak) + raw * silencer.leak + this.boom.run(raw, bend) * silencer.level
    )
  }
}

export function crankShape(sound: Pick<EngineSound, 'cylinders' | 'firing'>) {
  const torque = (count: number, firing: readonly number[]) => {
    const table = new Float64Array(crankSteps)
    for (let step = 0; step < crankSteps; step++) {
      const phase = step / crankSteps
      for (let c = 0; c < count; c++) {
        let x = phase - (firing[c] ?? 0) / 720
        x -= Math.floor(x)
        if (x < 0.25) table[step] = (table[step] as number) + Math.sin((x / 0.25) * Math.PI)
        else if (x > 0.75)
          table[step] = (table[step] as number) - 0.55 * Math.sin(((x - 0.75) / 0.25) * Math.PI)
      }
    }
    let mean = 0
    for (const value of table) mean += value / crankSteps
    let speed = 0
    const swing = new Float64Array(crankSteps)
    for (let step = 0; step < crankSteps; step++) {
      speed += (table[step] as number) - mean
      swing[step] = speed
    }
    let centre = 0
    for (const value of swing) centre += value / crankSteps
    for (let step = 0; step < crankSteps; step++) swing[step] = (swing[step] as number) - centre
    return swing
  }
  const single = torque(1, [0])
  let widest = 0
  for (const value of single) widest = Math.max(widest, Math.abs(value))
  const shape = torque(sound.cylinders, sound.firing)
  return Float32Array.from(shape, (value) => value / widest)
}

const valveEvents = [0.19, 0.49, 0.53, 0.8] as const

export class EngineVoice {
  rpm = 800
  idle = 800
  redline = 6500
  load = 0
  throttle = 0
  cutting = 0
  shiftCut = 0
  speed = 0
  shifts = 0
  clunk = 0
  steady = false
  spool = 0
  heat = 0
  pops = 0
  popLevel = 0
  private sound: EngineSound = engineSounds.touring
  private noise: Noise
  private phase = 0
  private turning = 800
  private effort = 0
  private firing = 1
  private opening = 0
  private offsets = new Float32Array(most)
  private weights = new Float32Array(most)
  private spans = new Float32Array(most)
  private bank = new Uint8Array(most)
  private last = new Float32Array(most)
  private strength = new Float32Array(most)
  private narrow = new Float32Array(most)
  private delays = new Float32Array(most)
  private aim = new Float32Array(most)
  private lag = new Float32Array(most)
  private ignition = Number.POSITIVE_INFINITY
  private starterPhase = 0
  private collectors: [Collector, Collector]
  private runner: Pipe
  private throat: Biquad
  private plenum: Biquad
  private bayBlocker: Blocker
  private tickBand: Biquad
  private clatterBand: Biquad
  private knockBand: Biquad
  private rumbleBand: Biquad
  private hissBand: Biquad
  private ventBand: Biquad
  private turboBlocker: Blocker
  private shifter: Ringer
  private wander: Drift
  private tick = 0
  private knock = 0
  private pop = 0
  private popMuffle = 0
  private shade = 0
  private whinePhase = 0
  private whistlePhase = 0
  private blowerPhase = 0
  private whistlePitch = 2000
  private vent = 0
  private ventAge = 1
  private flutterPhase = 0
  private held = 0
  private burst = 0
  private wasCutting = false
  private seenShifts = -1
  private seenPops = -1
  private twin = false
  private bangAge = 1
  private bangSpan = 1
  private bangLevel = 0
  private bangTail = 0
  private popBoom: Biquad
  private popRing: Biquad
  private popSnap: Biquad
  private crankTable = new Float32Array(crankSteps)
  private glow = 0
  private tappet: Ringer
  private tappetBand: Biquad
  private chainBand: Biquad
  private chainSlap = 0
  private clutchBand: Biquad
  private clutchShake = 0
  private shell: Resonator
  private spark = 0
  private sparked = false
  private crack = 0
  constructor(
    private rate: number,
    seed = 1,
  ) {
    this.noise = new Noise(seed * 7919 + 13)
    this.collectors = [new Collector(rate), new Collector(rate)]
    this.runner = new Pipe(rate, 0.012)
    this.throat = new Biquad(rate)
    this.plenum = new Biquad(rate)
    this.bayBlocker = new Blocker(rate)
    this.tickBand = new Biquad(rate).bandpass(3800, 1.4)
    this.clatterBand = new Biquad(rate).bandpass(1900, 1.1)
    this.knockBand = new Biquad(rate).bandpass(3300, 1.6)
    this.rumbleBand = new Biquad(rate).lowpass(160, 0.7)
    this.hissBand = new Biquad(rate).bandpass(3000, 9)
    this.ventBand = new Biquad(rate).bandpass(3000, 1.2)
    this.turboBlocker = new Blocker(rate, 200)
    this.shifter = new Ringer(rate)
    this.wander = new Drift(this.noise, 1.3, rate / 128)
    this.popBoom = new Biquad(rate).lowpass(popVoice.boom, 1.1)
    this.popRing = new Biquad(rate).bandpass(520, 3)
    this.popSnap = new Biquad(rate).highpass(popVoice.snap, 0.7)
    this.tappet = new Ringer(rate)
    this.tappetBand = new Biquad(rate).bandpass(5200, 1.2)
    this.chainBand = new Biquad(rate).bandpass(400, 4)
    this.clutchBand = new Biquad(rate).bandpass(1700, 2)
    this.shell = new Resonator(rate)
    this.configure(engineSounds.touring)
  }
  configure(sound: EngineSound) {
    this.sound = sound
    const character = new Noise(sound.cylinders * 977 + Math.round(sound.header[0]))
    for (let index = 0; index < sound.cylinders; index++) {
      const late = (sound.firing[index] ?? 0) / 720 + 0.012 * sound.imbalance * character.next()
      this.offsets[index] = late - Math.floor(late)
      this.weights[index] = 1 + sound.imbalance * character.next()
      this.spans[index] = 1 + 0.6 * sound.imbalance * character.next()
      this.bank[index] = sound.banks[index] ?? 0
      this.last[index] = 1
      this.strength[index] = 0
      this.narrow[index] = 50
      this.delays[index] = sound.stagger?.[index] ?? 0
      this.lag[index] = 0
    }
    this.twin = sound.banks.some((bank) => bank === 1)
    for (let side = 0; side < 2; side++) {
      const collector = this.collectors[side as 0 | 1]
      collector.header.tune(sound.header[side as 0 | 1], sound.damping).clear()
      collector.tail.tune(sound.tail[side as 0 | 1], sound.damping * 0.5).clear()
      for (const filter of collector.body) filter.clear()
      collector.muffler.clear()
      collector.boom.clear()
      collector.chamber.clear()
      collector.pipe.clear()
      collector.grit.clear()
      if (sound.chest)
        collector.chest.peak(sound.chest[0] * (side ? 1.04 : 1), sound.chest[1], sound.chest[2])
      collector.chest.clear()
      collector.packed = 0
      if (sound.silencer) {
        collector.boom.tune(sound.silencer.boom * (side ? 1.04 : 1), sound.silencer.ring)
        if (sound.silencer.chamber > 0)
          collector.chamber.tune(sound.silencer.chamber * (side ? 1.03 : 1), sound.damping)
      }
    }
    if (sound.crank) this.crankTable = crankShape(sound)
    if (sound.mechanics) this.tappetBand.bandpass(sound.mechanics.tappetPitch * 1.6, 1.2).clear()
    if (sound.twoStroke) this.shell.tune(sound.twoStroke.ring, 0.035).clear()
    this.glow = this.chainSlap = this.clutchShake = 0
    this.runner.tune(sound.intake.runner, 3500).clear()
    this.throat.bandpass(sound.intake.throat, 1.8).clear()
    this.plenum.lowpass(sound.intake.throat * 3.2, 0.8).clear()
    this.popRing.bandpass(sound.tail[0] * 6.5, 3).clear()
    this.popBoom.clear()
    this.popSnap.clear()
    this.bangTail = this.bangLevel = 0
    this.bangAge = 1
    this.spool = this.heat = this.vent = this.pop = this.burst = 0
    this.spark = this.crack = 0
    this.sparked = false
    this.seenShifts = -1
    this.seenPops = -1
    this.ignition = Number.POSITIVE_INFINITY
  }
  ignite() {
    this.ignition = 0
  }
  get starting() {
    return this.ignition < ignition.crank + ignition.flare
  }
  render(
    left: Float32Array,
    right: Float32Array,
    bay: Float32Array,
    turbo: Float32Array,
    count: number,
  ) {
    const sound = this.sound
    const rate = this.rate
    const noise = this.noise
    const dt = count / rate
    const span = Math.max(1, this.redline - this.idle)
    const revs = limit((this.rpm - this.idle) / span, 0, 1)
    let cranking = 0
    let catching = 0
    if (this.ignition === 0 && (Math.abs(this.speed) > 1 || this.rpm > this.idle * 1.4))
      this.ignition = Number.POSITIVE_INFINITY
    const since = this.ignition
    if (since < ignition.crank) cranking = 1
    else if (since < ignition.crank + ignition.flare) {
      const along = (since - ignition.crank) / ignition.flare
      catching = along < 0.12 ? along / 0.12 : Math.exp(-(along - 0.12) * 3.5)
    }
    if (since < ignition.crank + ignition.flare) this.ignition += dt
    const drive = Math.max(this.cutting > 0.5 ? 0 : limit(this.load, 0, 1), 0.5 * catching)
    const pedal = limit(this.throttle, 0, 1)

    this.held =
      pedal > this.held ? pedal : this.held + (pedal - this.held) * (1 - Math.exp(-dt / 0.1))
    const lifted = this.held - pedal > turboSpool.lift && this.burst <= 0
    if (lifted) {
      this.burst = overrun.burst
      this.held = pedal
    }
    this.burst = Math.max(0, this.burst - dt)
    const stoked = limit(this.load, 0, 1) * revs
    this.heat +=
      (stoked - this.heat) *
      (1 - Math.exp(-dt / (stoked > this.heat ? overrun.warmUp : overrun.coolDown)))
    if (this.wasCutting && this.cutting < 0.5) this.heat = Math.min(1, this.heat + 0.15)
    this.wasCutting = this.cutting > 0.5
    const coasting = drive < overrun.load
    const popChance = coasting ? afterfire(sound, this.heat, revs, this.burst > 0) : 0

    const boosted = sound.turbo
    if (boosted) {
      this.spool = spoolTurbo(this.spool, drive, revs, dt)
      if (lifted && this.spool > turboSpool.blowOff) {
        this.vent = limit((this.spool - turboSpool.blowOff) / 0.4, 0.3, 1)
        this.ventAge = 0
        this.flutterPhase = 0
        this.spool *= 0.3
      }
    } else this.spool = 0
    this.ventAge += dt
    this.vent *= Math.exp(-dt / (boosted?.flutter ? 0.11 : 0.2))
    if (this.vent > 0.001) this.ventBand.bandpass(1300 + 2700 * Math.exp(-this.ventAge * 5), 1.1)
    const flutterStep = boosted?.flutter ? (30 - 40 * Math.min(0.3, this.ventAge)) / rate : 0
    const pressure = limit(this.spool, 0, 1)
    const whistleTarget = boosted
      ? boosted.whistle[0] + (boosted.whistle[1] - boosted.whistle[0]) * pressure ** 0.8
      : 2000
    const whistleLevel = boosted ? boosted.level * pressure * pressure * 0.05 : 0
    const hissLevel = boosted ? boosted.level * pressure ** 3 * 0.25 : 0
    if (boosted) this.hissBand.bandpass(this.whistlePitch, 9)

    if (this.seenShifts < 0) this.seenShifts = this.shifts
    if (this.shifts !== this.seenShifts) {
      this.seenShifts = this.shifts
      this.shifter.strike(128 + 40 * noise.unit(), 0.03, 0.5 * this.clunk)
      this.tick = Math.max(this.tick, this.clunk)
      if (sound.pops && revs > 0.6 && pedal > 0.5) {
        this.burst = overrun.burst * 0.6
        this.heat = Math.min(1, this.heat + 0.2)
      }
    }

    if (this.seenPops < 0) this.seenPops = this.pops
    if (this.pops !== this.seenPops) {
      this.seenPops = this.pops
      this.bangAge = 0
      this.bangSpan =
        (popVoice.span[0] + (popVoice.span[1] - popVoice.span[0]) * noise.unit()) * rate
      this.bangLevel = limit(this.popLevel, 0, 1)
      this.bangTail = Math.max(this.bangTail, this.bangLevel)
    }
    const sparkTarget = limit(this.shiftCut, 0, 1)
    if (this.sparked && sparkTarget < combustion.release) {
      this.crack = sound.pops >= combustion.crack[1] ? 2 : sound.pops >= combustion.crack[0] ? 1 : 0
      this.tick = Math.max(this.tick, 0.6 * this.clunk)
    }
    this.sparked = sparkTarget >= combustion.release
    const sparkRamp = glide(combustion.ramp, rate)
    let spark = this.spark
    const bangFade = Math.exp(-1 / (popVoice.fade * rate))
    const bangGain = popVoice.level * sound.volume

    const idling = limit(1 - revs * 9, 0, 1) * (1 - drive)
    const hunt = this.steady ? 0 : this.wander.next() * 0.005 * idling
    const target = cranking
      ? ignition.crankRpm * (1 + 0.14 * Math.sin(since * Math.PI * 2 * 2.6))
      : Math.max(60, this.rpm * (1 + 0.85 * catching)) * (1 + hunt)
    const scatter =
      this.steady || cranking
        ? 0
        : Math.max(
            0.0035 * (0.35 + 0.65 * idling) * (0.6 + 4 * sound.roughness),
            combustion.jitter * (1 - idling),
          )
    const fuel = cranking ? 0.1 : 1
    const starterLevel = cranking * 0.05
    const starterStep = ignition.starter / rate
    let starterPhase = this.starterPhase
    for (let c = 0; c < sound.cylinders; c++) {
      const shifted = (this.offsets[c] as number) + ((this.delays[c] as number) * target) / 120
      this.aim[c] = shifted - Math.floor(shifted)
    }
    const burble = coasting && revs > 0.2 ? 1 : 0
    const rough = this.steady
      ? 0
      : sound.roughness * (0.35 + 0.65 * idling) + 0.3 * burble + combustion.spread * (1 - idling)
    const lope = this.steady ? 0 : sound.lope * idling + (0.06 + 0.16 * sound.pops) * burble
    const eased = this.effort
    const pulseSeconds = sound.pulse[0] + (sound.pulse[1] - sound.pulse[0]) * eased
    const inverseWidth = 1 / limit((pulseSeconds * target) / 120, 0.02, sound.duration)
    const pumping = this.cutting > 0.5 ? 0.06 : 0.34 - 0.22 * limit(revs * 4, 0, 1)
    const breathing = 0.75 + 0.25 * revs
    const rasp = sound.rasp * (0.4 + 0.6 * revs) * 1.3
    const bodyLift = 0.35 + 0.65 * eased
    const muffler = sound.muffler[0] + (sound.muffler[1] - sound.muffler[0]) * eased ** 0.8
    for (let side = 0; side < 2; side++) {
      const collector = this.collectors[side as 0 | 1]
      const skew = side ? 1.06 : 1
      for (let index = 0; index < 3; index++) {
        const shape = sound.body[index]
        if (!shape) continue
        const decibels = shape[2]
        collector.body[index as 0 | 1 | 2].peak(
          shape[0] * skew,
          shape[1],
          decibels * (decibels > 0 ? bodyLift : 1),
        )
      }
      collector.muffler.lowpass(muffler * (0.8 + 0.4 * revs), 0.75)
    }
    const chested = sound.chest !== undefined
    const gritLevel = (sound.grit ?? 0) * combustion.grit * (0.25 + 0.75 * revs)
    const roarLevel = sound.roar ?? 0
    const reflectHeader = sound.reflection[0]
    const reflectTail = sound.reflection[1]
    const cross = this.twin ? sound.crossover : 1
    const blend = sound.volume / (1 + cross)
    const bang = 0.3 * sound.volume
    const bayLevel = 2.4 * sound.volume
    const intakeLevel = sound.intake.level * (0.25 + 0.75 * revs) * 0.5
    const intakeHiss = sound.intake.hiss
    const tickLevel = sound.valvetrain * (0.2 + 0.8 * revs) * 0.25
    const clatterLevel = sound.clatter * (0.55 + 0.45 * eased) * (1 - 0.45 * revs) * 0.6
    const rumbleLevel = sound.rumble * (0.5 + 0.5 * eased) * 0.5
    const whineStep = (Math.abs(this.speed) * 19) / rate
    const whineLevel =
      sound.whine * 0.012 * (0.2 + 0.8 * eased) * limit(Math.abs(this.speed) / 10, 0, 1)
    const tickFade = Math.exp(-1 / (0.0012 * rate))
    const knockFade = Math.exp(-1 / (0.0022 * rate))
    const popFade = Math.exp(-1 / (0.004 * rate))
    const follow = glide(0.03, rate)
    const press = glide(0.007, rate)
    const breathe = glide(0.03, rate)
    const tune = glide(0.02, rate)
    const cylinders = sound.cylinders
    const offsets = this.aim
    const lag = this.lag
    const weights = this.weights
    const spans = this.spans
    const bank = this.bank
    const last = this.last
    const strength = this.strength
    const narrow = this.narrow
    const first = this.collectors[0]
    const second = this.collectors[1]
    const twin = this.twin
    let phase = this.phase
    let turning = this.turning
    let effort = this.effort
    let firing = this.firing
    const fueled = this.cutting > 0.5 ? 0 : 1
    let opening = this.opening
    let tick = this.tick
    let knock = this.knock
    let pop = this.pop
    let shade = this.shade
    let popMuffle = this.popMuffle
    let whinePhase = this.whinePhase
    let whistlePhase = this.whistlePhase
    let whistlePitch = this.whistlePitch
    let flutterPhase = this.flutterPhase
    const vent = this.vent
    const blowerLevel = sound.blower ? sound.blower.level * 0.03 * (0.2 + 0.8 * revs) : 0
    const blowerStep = sound.blower ? sound.blower.order / (60 * rate) : 0
    let blowerPhase = this.blowerPhase
    const silencer = sound.silencer
    const packing =
      silencer && silencer.packing > 0
        ? 1 - Math.exp((-2 * Math.PI * Math.min(silencer.packing, rate * 0.45)) / rate)
        : 0
    const glideAmount = silencer ? silencer.glide : 0
    const glowFade = Math.exp(-1 / (0.05 * rate))
    let glow = this.glow
    const displacement = sound.blowdown === undefined ? 0 : 0.6 * (1 - limit(sound.blowdown, 0, 1))
    const inverseOpen = 720 / limit(sound.exhaustOpen ?? 240, 60, 360)
    const crankTable = this.crankTable
    const swing = sound.crank
      ? limit(
          sound.crank * (this.idle / Math.max(this.idle * 0.5, target)) ** 2 * (0.7 + 0.3 * eased),
          0,
          0.45,
        )
      : 0
    let crankNorm = 1
    if (swing > 0) {
      let sum = 0
      for (let step = 0; step < crankSteps; step += 4)
        sum += 1 / (1 + swing * (crankTable[step] as number))
      crankNorm = sum / (crankSteps / 4)
    }
    const mechanics = sound.mechanics
    const tappetLevel = mechanics
      ? mechanics.tappets * (0.45 + 0.55 * idling) * (0.6 + 0.4 * (1 - revs)) * 0.08
      : 0
    const tappetPitch = mechanics ? mechanics.tappetPitch : 3000
    const tapFade = Math.exp(-1 / (0.0008 * rate))
    let tapping = 0
    const chainLevel = mechanics ? mechanics.chain * 0.05 * (0.5 + 0.5 * revs) : 0
    if (mechanics && chainLevel > 0)
      this.chainBand.bandpass(limit((target / 60) * mechanics.chainTeeth, 60, 6000), 5)
    const slapFade = Math.exp(-1 / (0.03 * rate))
    let chainSlap = this.chainSlap
    const clutchLevel = mechanics ? mechanics.clutch * 0.3 * idling : 0
    const shakeFade = Math.exp(-1 / (0.035 * rate))
    let clutchShake = this.clutchShake
    const stroke = sound.twoStroke
    let onPipe = 0
    if (stroke) {
      const [low, high] = stroke.band
      const width = Math.max(0.05, (high - low) * 0.35)
      onPipe =
        revs < low
          ? Math.exp(-(((low - revs) / width) ** 2))
          : revs > high
            ? Math.exp(-(((revs - high) / width) ** 2))
            : 1
      for (let side = 0; side < 2; side++)
        this.collectors[side as 0 | 1].pipe.peak(
          stroke.pipe * (side ? 1.03 : 1),
          1.3,
          stroke.surge * onPipe * (0.25 + 0.75 * eased),
        )
    }
    const shellDrive = stroke ? 0.4 * (1 - 0.8 * eased) * (0.5 + 0.5 * (1 - revs)) : 0
    const skipping = stroke ? stroke.ding * (1 - eased) ** 2 : 0
    const pan = sound.pan ?? 0
    const panLeft = Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2
    const panRight = Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2

    for (let i = 0; i < count; i++) {
      turning += (target - turning) * follow
      effort += (drive - effort) * press
      firing += (fueled - firing) * press
      spark += (sparkTarget - spark) * sparkRamp
      opening += (pedal - opening) * breathe
      if (swing > 0)
        phase +=
          (turning * crankNorm * (1 + swing * (crankTable[(phase * crankSteps) | 0] as number))) /
          (120 * rate)
      else phase += turning / (120 * rate)
      if (phase >= 1) phase -= 1
      const sharp = 0.25 + 0.75 * effort
      let one = 0
      let two = 0
      let gulp = 0
      for (let c = 0; c < cylinders; c++) {
        let p = phase - (offsets[c] as number)
        if (p < 0) p += 1
        const before = last[c] as number
        if (p + 0.5 < before || before >= 1) {
          const weight = weights[c] as number
          let power = (pumping + (1 - pumping) * effort ** 0.75) * breathing * weight * fuel
          lag[c] = scatter > 0 ? scatter * noise.unit() : 0
          power *= 1 + rough * noise.next()
          if (lope > 0 && noise.unit() < lope) power *= 0.3
          if (skipping > 0 && noise.unit() < skipping) power *= 0.12
          narrow[c] = inverseWidth * (spans[c] as number)
          if (popChance > 0 && noise.unit() < popChance) {
            const bang = 0.35 + 0.65 * noise.unit()
            power += bang * (this.burst > 0 ? 0.9 : 0.45)
            pop += bang * (this.burst > 0 ? 1 : 0.5)
            narrow[c] = inverseWidth * 2.2
          }
          if (spark > 0.001) power *= 1 - combustion.cut * spark
          if (this.crack > 0 && spark < 0.3) {
            const bang = 0.6 + 0.4 * noise.unit()
            power += bang * 0.9
            pop += bang
            narrow[c] = inverseWidth * 2.2
            this.crack--
          }
          strength[c] = power
          tick = Math.max(tick, 0.45 + 0.55 * noise.unit())
          knock = Math.max(knock, (0.6 + 0.4 * noise.unit()) * weight)
          if (silencer) glow = Math.max(glow, Math.min(1, power))
          if (mechanics) {
            chainSlap = Math.max(chainSlap, Math.min(1.5, power))
            clutchShake = 1
          }
        }
        if (tappetLevel > 0 && p > before)
          for (let event = 0; event < 4; event++) {
            const at = valveEvents[event] as number
            if (before < at && at <= p) {
              const force = (event & 1 ? 1 : 0.6) * (0.6 + 0.4 * noise.unit())
              this.tappet.strike(tappetPitch * (0.92 + 0.16 * noise.unit()), 0.0015, force)
              tapping = Math.max(tapping, force)
            }
          }
        last[c] = p
        const x = (p - (lag[c] as number)) * (narrow[c] as number)
        if (x >= 0 && x < 1) {
          const rest = 1 - x
          const soft = x * rest * rest * 6.75
          const hard = rest * rest * rest * (x < 0.08 ? x * 16 : 1.28)
          const pulse = (strength[c] as number) * (soft + (hard - soft) * sharp)
          if (bank[c]) two += pulse
          else one += pulse
        }
        if (displacement > 0) {
          const y = (p - (lag[c] as number)) * inverseOpen
          if (y >= 0 && y < 1) {
            const fall = 1 - y
            const push =
              (strength[c] as number) * displacement * (y < 0.1 ? y * 10 : 1) * fall * fall
            if (bank[c]) two += push
            else one += push
          }
        }
        let q = p - 0.5
        if (q < 0) q += 1
        if (q < 0.25) gulp += q * (0.25 - q) * 64 * (weights[c] as number)
      }
      const flow = sound.flow * (0.5 + 0.5 * effort)
      const bite = 0.6 + rasp * effort
      const settle = 1 / (0.6 + 0.4 * bite)
      const white = noise.next()
      shade += (white - shade) * 0.35
      const airy = white - shade
      popMuffle += (white * pop - popMuffle) * 0.3
      pop *= popFade
      const crack = popMuffle * 1.6

      const bend = 1 + glideAmount * glow
      glow *= glowFade
      let a = one * (1 + flow * airy * 2.4) + crack
      a = first.header.run(a, reflectHeader)
      a = first.tail.run(a, reflectTail)
      a = (Math.tanh(a * bite - 0.1) + 0.099668) * settle
      a = first.body[0].run(a)
      a = first.body[1].run(a)
      a = first.body[2].run(a)
      if (chested) a = first.chest.run(a)
      if (stroke) a = first.pipe.run(a) + this.shell.run(one * shellDrive)
      a = silencer
        ? first.blocker.run(first.silence(first.muffler.run(a), a, silencer, packing, bend))
        : first.blocker.run(first.muffler.run(a))
      const fizz = gritLevel * (0.15 + 0.85 * effort)
      if (fizz > 0) a += first.grit.run(airy * one) * fizz
      let b = a
      if (twin) {
        b = two * (1 - flow * airy * 2.4) + crack
        b = second.header.run(b, reflectHeader)
        b = second.tail.run(b, reflectTail)
        b = (Math.tanh(b * bite - 0.1) + 0.099668) * settle
        b = second.body[0].run(b)
        b = second.body[1].run(b)
        b = second.body[2].run(b)
        if (chested) b = second.chest.run(b)
        if (stroke) b = second.pipe.run(b) + this.shell.run(two * shellDrive)
        b = silencer
          ? second.blocker.run(second.silence(second.muffler.run(b), b, silencer, packing, bend))
          : second.blocker.run(second.muffler.run(b))
        if (fizz > 0) b += second.grit.run(airy * two) * fizz
      }
      let blast = 0
      if (this.bangTail > 0.0005) {
        let spike = 0
        if (this.bangAge < this.bangSpan) {
          const along = this.bangAge / this.bangSpan
          spike = Math.sin(along * 6.2831853) * (1 - along) ** 1.5 * this.bangLevel
          this.bangAge++
        }
        const rush = white * this.bangTail
        this.bangTail *= bangFade
        blast =
          (spike * 1.4 +
            this.popBoom.run(spike * 2 + rush * 0.5) * 1.3 +
            this.popRing.run(spike + rush * 0.8) * 0.9 +
            this.popSnap.run(rush) * 0.45) *
          bangGain
      }
      left[i] = (a + cross * b) * blend + crack * bang + blast
      right[i] = (b + cross * a) * blend + crack * bang + blast * 0.88
      if (pan) {
        left[i] = (left[i] as number) * panLeft
        right[i] = (right[i] as number) * panRight
      }

      const draw = opening * Math.sqrt(opening)
      const breath =
        -gulp * draw * (1 + intakeHiss * white * 1.5) + white * draw * intakeHiss * 0.12
      const induction = this.plenum.run(this.runner.run(breath, 0.55))
      const throat = this.throat.run(induction) * 1.4 * intakeLevel
      const roar = induction * 0.5 * intakeLevel + throat
      if (roarLevel > 0) {
        left[i] = (left[i] as number) + throat * roarLevel
        right[i] = (right[i] as number) + throat * roarLevel
      }
      tick *= tickFade
      knock *= knockFade
      const ticking = this.tickBand.run(white * tick) * tickLevel
      const rattle =
        clatterLevel > 0
          ? (this.clatterBand.run(white * knock) + this.knockBand.run(airy * knock) * 0.7) *
            clatterLevel
          : 0
      const block = this.rumbleBand.run(one + two) * rumbleLevel
      whinePhase += whineStep
      if (whinePhase >= 1) whinePhase -= 1
      const whine =
        whineLevel > 0
          ? (Math.sin(whinePhase * 6.2831853) + 0.35 * Math.sin(whinePhase * 12.5663706)) *
            whineLevel
          : 0
      let starter = 0
      if (starterLevel > 0) {
        starterPhase += turning * starterStep
        if (starterPhase >= 1) starterPhase -= 1
        starter =
          (Math.sin(starterPhase * 6.2831853) + 0.45 * Math.sin(starterPhase * 12.5663706)) *
            starterLevel +
          airy * starterLevel * 0.6
      }
      const engine = roar + ticking + rattle + block * 0.4 + whine + starter + this.shifter.run()
      let mechanical = 0
      if (mechanics) {
        tapping *= tapFade
        mechanical =
          (this.tappet.run() * 0.5 + this.tappetBand.run(white * tapping) * 2) * tappetLevel
        if (chainLevel > 0) {
          chainSlap *= slapFade
          mechanical += this.chainBand.run(white) * chainLevel * (0.3 + chainSlap)
        }
        if (clutchLevel > 0) {
          clutchShake *= shakeFade
          const click = noise.unit() < 0.004 ? noise.next() : 0
          mechanical += this.clutchBand.run(click * 3) * clutchLevel * clutchShake
        }
      }
      bay[i] =
        this.bayBlocker.run(mechanics ? engine + mechanical : engine) *
        bayLevel *
        (fuelCut.bay + (1 - fuelCut.bay) * firing)

      let out = 0
      if (boosted) {
        whistlePitch += (whistleTarget - whistlePitch) * tune
        whistlePhase += whistlePitch / rate
        if (whistlePhase >= 1) whistlePhase -= 1
        out =
          Math.sin(whistlePhase * 6.2831853 + airy * 0.6) * whistleLevel +
          this.hissBand.run(white) * hissLevel
        if (vent > 0.001) {
          flutterPhase += flutterStep
          if (flutterPhase >= 1) flutterPhase -= 1
          const chop = flutterStep > 0 ? (flutterPhase < 0.45 ? 1 : 0.12) : 1
          out += this.ventBand.run(white) * vent * chop * boosted.level * 2.2
        }
      }
      if (blowerLevel > 0) {
        blowerPhase += turning * blowerStep
        if (blowerPhase >= 1) blowerPhase -= 1
        out +=
          (Math.sin(blowerPhase * 6.2831853) +
            0.5 * Math.sin(blowerPhase * 12.5663706) +
            0.25 * Math.sin(blowerPhase * 18.8495559 + airy * 0.4)) *
          blowerLevel *
          (0.3 + 0.7 * effort)
      }
      turbo[i] = boosted || blowerLevel > 0 ? this.turboBlocker.run(out) * 1.5 : 0
    }
    this.phase = phase
    this.turning = turning
    this.effort = effort
    this.firing = firing
    this.opening = opening
    this.tick = tick
    this.knock = knock
    this.pop = pop
    this.shade = shade
    this.popMuffle = popMuffle
    this.whinePhase = whinePhase
    this.whistlePhase = whistlePhase
    this.blowerPhase = blowerPhase
    this.starterPhase = starterPhase
    this.whistlePitch = whistlePitch
    this.flutterPhase = flutterPhase
    this.glow = glow
    this.chainSlap = chainSlap
    this.clutchShake = clutchShake
    this.spark = spark
  }
}
