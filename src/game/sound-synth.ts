import { AirVoice } from './air-sound'
import { CabinBoom } from './cabin-boom'
import { engineCatalog, engineIds } from './engine-catalog'
import { EngineVoice, engineSounds, engineVoices } from './engine-sound'
import { type GrindKind, RoadVoice } from './road-sound'

export const soundParams = [
  'vehicle',
  'engine',
  'rpm',
  'idle',
  'redline',
  'load',
  'throttle',
  'cutting',
  'shiftCut',
  'shifts',
  'starts',
  'clunk',
  'pops',
  'popLevel',
  'speed',
  'roll',
  'wet',
  'gravel',
  'grass',
  'grains',
  'squealLeft',
  'squealRight',
  'squealPitch',
  'rough',
  'skid',
  'scrub',
  'joints',
  'jointForce',
  'jointClunk',
  'deck',
  'jointLevel',
  'wheelbase',
  'bumps',
  'bumpStrength',
  'heft',
  'scrape',
  'grind',
  'wade',
  'brake',
  'antilock',
  'antilockPhase',
  'antilockPulse',
  'shunts',
  'shuntForce',
  'rush',
  'band',
  'whistle',
  'whistlePitch',
  'buffet',
  'breeze',
  'leaves',
  'rain',
  'drops',
  'birds',
  'insects',
  'cicadas',
  'water',
  'surf',
  'falls',
  'fallsPan',
] as const

export type SoundParam = (typeof soundParams)[number]

export const steadyParams: ReadonlySet<SoundParam> = new Set([
  'speed',
  'roll',
  'wet',
  'gravel',
  'grass',
  'grains',
  'squealLeft',
  'squealRight',
  'squealPitch',
  'rough',
  'skid',
  'scrub',
  'scrape',
  'wade',
  'brake',
  'rush',
  'band',
  'whistle',
  'whistlePitch',
  'buffet',
  'breeze',
  'leaves',
  'rain',
  'drops',
  'birds',
  'insects',
  'cicadas',
  'water',
  'surf',
  'falls',
  'fallsPan',
])

export const paramIndex = Object.fromEntries(
  soundParams.map((name, index) => [name, index]),
) as Record<SoundParam, number>

export const paramDefaults: Partial<Record<SoundParam, number>> = {
  rpm: 800,
  idle: 800,
  redline: 6500,
  squealPitch: 1000,
  wheelbase: 2.6,
  heft: 1,
  band: 400,
  whistlePitch: 2600,
}

export const soundChannels = [
  'exhaustLeft',
  'exhaustRight',
  'bay',
  'turbo',
  'tyresLeft',
  'tyresRight',
  'debris',
  'windLeft',
  'windRight',
  'cabin',
  'ambienceLeft',
  'ambienceRight',
  'boom',
] as const

export type SoundChannel = (typeof soundChannels)[number]

export const channelIndex = Object.fromEntries(
  soundChannels.map((name, index) => [name, index]),
) as Record<SoundChannel, number>

export const synthName = 'drive-synth'
export const synthBlock = 128

export function freshParams() {
  const params = new Float32Array(soundParams.length)
  for (const name of soundParams) params[paramIndex[name]] = paramDefaults[name] ?? 0
  return params
}

export class SoundSynth {
  params = freshParams()
  engine: EngineVoice
  road: RoadVoice
  air: AirVoice
  boom: CabinBoom
  private vehicle = -1
  private fitted = -1
  private starts = -1
  private scratch = soundChannels.map(() => new Float32Array(synthBlock))
  constructor(rate: number, seed = 1) {
    this.engine = new EngineVoice(rate, seed)
    this.road = new RoadVoice(rate, seed)
    this.air = new AirVoice(rate, seed)
    this.boom = new CabinBoom(rate)
  }
  private apply() {
    const p = this.params
    const at = paramIndex
    const vehicle = Math.round(p[at.vehicle] as number)
    const fitted = Math.round(p[at.engine] as number)
    if (vehicle !== this.vehicle || fitted !== this.fitted) {
      const swapped = this.vehicle >= 0
      this.vehicle = vehicle
      this.fitted = fitted
      const engine = engineIds[fitted]
      this.engine.configure(
        engine && engine !== 'stock'
          ? engineCatalog[engine].sound
          : (engineVoices[vehicle] ?? engineSounds.touring),
      )
      if (swapped) this.engine.ignite()
    }
    const starts = p[at.starts] as number
    if (starts !== this.starts) {
      if (this.starts >= 0) this.engine.ignite()
      this.starts = starts
    }
    const engine = this.engine
    engine.rpm = p[at.rpm] as number
    engine.idle = p[at.idle] as number
    engine.redline = p[at.redline] as number
    engine.load = p[at.load] as number
    engine.throttle = p[at.throttle] as number
    engine.cutting = p[at.cutting] as number
    engine.shiftCut = p[at.shiftCut] as number
    engine.shifts = p[at.shifts] as number
    engine.clunk = p[at.clunk] as number
    engine.pops = p[at.pops] as number
    engine.popLevel = p[at.popLevel] as number
    engine.speed = p[at.speed] as number
    const boom = this.boom
    boom.rpm = engine.rpm
    boom.load = engine.load
    boom.throttle = engine.cutting > 0.5 ? 0 : engine.throttle
    boom.speed = engine.speed
    const road = this.road
    road.speed = p[at.speed] as number
    road.roll = p[at.roll] as number
    road.wet = p[at.wet] as number
    road.gravel = p[at.gravel] as number
    road.grass = p[at.grass] as number
    road.grains = p[at.grains] as number
    road.squealLeft = p[at.squealLeft] as number
    road.squealRight = p[at.squealRight] as number
    road.pitch = p[at.squealPitch] as number
    road.rough = p[at.rough] as number
    road.skid = p[at.skid] as number
    road.scrub = p[at.scrub] as number
    road.joints = p[at.joints] as number
    road.jointForce = p[at.jointForce] as number
    road.jointClunk = p[at.jointClunk] as number
    road.deck = p[at.deck] as number
    road.jointLevel = p[at.jointLevel] as number
    road.wheelbase = p[at.wheelbase] as number
    road.bumps = p[at.bumps] as number
    road.bumpStrength = p[at.bumpStrength] as number
    road.heft = p[at.heft] as number
    road.scrape = p[at.scrape] as number
    road.grind = p[at.grind] as GrindKind
    road.wade = p[at.wade] as number
    road.brake = p[at.brake] as number
    road.antilock = p[at.antilock] as number
    road.antilockPhase = p[at.antilockPhase] as number
    road.antilockPulse = p[at.antilockPulse] as number
    road.shunts = p[at.shunts] as number
    road.shuntForce = p[at.shuntForce] as number
    const air = this.air
    air.speed = p[at.speed] as number
    air.rush = p[at.rush] as number
    air.band = p[at.band] as number
    air.whistle = p[at.whistle] as number
    air.whistlePitch = p[at.whistlePitch] as number
    air.buffet = p[at.buffet] as number
    air.breeze = p[at.breeze] as number
    air.leaves = p[at.leaves] as number
    air.rain = p[at.rain] as number
    air.drops = p[at.drops] as number
    air.birds = p[at.birds] as number
    air.insects = p[at.insects] as number
    air.cicadas = p[at.cicadas] as number
    air.water = p[at.water] as number
    air.surf = p[at.surf] as number
    air.falls = p[at.falls] as number
    air.fallsPan = p[at.fallsPan] as number
  }
  render(channels: readonly Float32Array[], frames: number) {
    this.apply()
    const s = this.scratch as Float32Array[]
    for (let start = 0; start < frames; start += synthBlock) {
      const count = Math.min(synthBlock, frames - start)
      this.engine.render(
        s[0] as Float32Array,
        s[1] as Float32Array,
        s[2] as Float32Array,
        s[3] as Float32Array,
        count,
      )
      this.road.render(s[4] as Float32Array, s[5] as Float32Array, s[6] as Float32Array, count)
      this.air.render(
        s[7] as Float32Array,
        s[8] as Float32Array,
        s[9] as Float32Array,
        s[10] as Float32Array,
        s[11] as Float32Array,
        count,
      )
      this.boom.render(s[channelIndex.boom] as Float32Array, count)
      for (let channel = 0; channel < s.length; channel++) {
        const out = channels[channel]
        if (!out) continue
        const from = s[channel] as Float32Array
        for (let i = 0; i < count; i++) out[start + i] = from[i] as number
      }
    }
  }
}
