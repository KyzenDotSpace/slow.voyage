import type { ObstacleMaterial } from './collision'
import { smoothStep } from './field'
import { type Landscape, landscapeProfiles } from './landscapes'
import type { RoadWear } from './road-condition'
import { type GrindKind, grindKinds } from './road-sound'
import { vehicleMetrics } from './vehicles'
import { type CameraMode, clamp, type Vehicle, type Weather } from './world'

export const mixLevels = {
  master: 1.6,
  engine: 0.25,
  pops: 1,
  workshop: 0.5,
  road: 0.16,
  gravel: 0.22,
  rumble: 0.3,
  wind: 0.04,
  breeze: 0.084,
  horn: 0.16,
  relay: 0.12,
  thunder: 0.5,
  squeal: 0.26,
  brakeSqueal: 0.03,
  scrape: 0.28,
  wade: 0.35,
  rain: 0.07,
  impact: 0.55,
  callout: 0.05,
  boost: 0.2,
  boostWhine: 0.045,
  voice: 0.34,
  intake: 0.5,
  turbo: 0.09,
  scrub: 0.1,
  grains: 0.16,
  whistle: 0.014,
  buffet: 0.035,
  echo: 0.2,
  grass: 0.14,
  skid: 0.18,
  joints: 0.5,
  thump: 0.42,
  ambience: 0.5,
  drumming: 0.6,
  boom: 0.16,
  wildlife: 0.3,
}

export const airShelf = { frequency: 3500 } as const

export const cameraMix = {
  chase: {
    exhaust: 1,
    bay: 0.3,
    turbo: 0.55,
    cabin: 0.25,
    boom: 0,
    outside: 1,
    muffle: 7500,
    air: -6,
  },
  cinematic: {
    exhaust: 1,
    bay: 0.25,
    turbo: 0.5,
    cabin: 0.15,
    boom: 0,
    outside: 1,
    muffle: 6500,
    air: -7,
  },
  bonnet: {
    exhaust: 0.6,
    bay: 1,
    turbo: 1,
    cabin: 0,
    boom: 0.45,
    outside: 1,
    muffle: 9000,
    air: -4,
  },
  door: {
    exhaust: 0.85,
    bay: 0.55,
    turbo: 0.7,
    cabin: 0,
    boom: 0.2,
    outside: 1,
    muffle: 12000,
    air: -2,
  },
  cockpit: {
    exhaust: 0.5,
    bay: 1,
    turbo: 1,
    cabin: 1,
    boom: 1,
    outside: 0.7,
    muffle: 2600,
    air: 0,
  },
  saddle: {
    exhaust: 0.75,
    bay: 0.9,
    turbo: 1,
    cabin: 0,
    boom: 0,
    outside: 1,
    muffle: 10000,
    air: -3,
  },
} as const

export function listening(camera: CameraMode, vehicle: Vehicle) {
  if (camera === 'director') return cameraMix.cinematic
  if (camera !== 'cockpit') return cameraMix[camera]
  return vehicle === 'motorcycle' ? cameraMix.saddle : cameraMix.cockpit
}

export const tireSound = { squealStart: 0.1, squealFull: 0.45, rollingSpeed: 6, onset: 1.5 }

export const tirePitch: Record<Vehicle, number> = {
  touring: 980,
  roadster: 1060,
  motorcycle: 1380,
  bus: 700,
  pickup: 840,
  hatchback: 1100,
  supercar: 1000,
}

export function squealLevel(slip: number, speed: number, offroad: boolean) {
  if (offroad) return 0
  const amount = smoothStep(
    clamp((slip - tireSound.squealStart) / (tireSound.squealFull - tireSound.squealStart), 0, 1),
  )
  return amount ** tireSound.onset * clamp(Math.abs(speed) / tireSound.rollingSpeed, 0, 1)
}

export const tireScrub = { start: 0.03, full: 0.16 }

export function scrubLevel(slip: number, speed: number, offroad: boolean) {
  if (offroad) return 0
  const amount = smoothStep(
    clamp((slip - tireScrub.start) / (tireScrub.full - tireScrub.start), 0, 1),
  )
  return amount * clamp(Math.abs(speed) / 12, 0, 1)
}

export function squealPitch(vehicle: Vehicle, squeal: number, speed: number) {
  return (
    tirePitch[vehicle] * (1.08 - 0.2 * clamp(squeal, 0, 1)) * (0.9 + clamp(speed / 40, 0, 1) * 0.2)
  )
}

export function gravelLevel(speed: number, offroad: boolean, sand: boolean, slip: number) {
  if (!offroad) return 0
  const rolling = clamp(Math.abs(speed) / 20, 0, 1)
  return (sand ? 0.6 : 1) * (rolling * 0.8 + clamp(slip, 0, 1) * 0.5 * rolling)
}

export const gravelGrains = { slowest: 5, fastest: 46, bands: [700, 4200] } as const

export function gravelRate(speed: number, offroad: boolean, sand: boolean) {
  if (!offroad || sand) return 0
  const rolling = clamp(Math.abs(speed) / 25, 0, 1)
  if (rolling < 0.02) return 0
  return gravelGrains.slowest + (gravelGrains.fastest - gravelGrains.slowest) * rolling
}

export function roadLevel(speed: number, offroad: boolean) {
  return offroad ? 0 : clamp(Math.abs(speed) / 40, 0, 1) ** 1.25
}

export function windLevel(speed: number) {
  return clamp(Math.abs(speed) / 50, 0, 1) ** 2
}

export const windVoice = { whistleFrom: 24, whistleSpan: 22, buffetFrom: 30, buffetSpan: 20 }

export const vehicleWind: Record<Vehicle, { rush: number; whistle: number; buffet: number }> = {
  touring: { rush: 0.7, whistle: 0.6, buffet: 0.5 },
  hatchback: { rush: 1.1, whistle: 0.8, buffet: 0.7 },
  roadster: { rush: 1.4, whistle: 0.4, buffet: 1.6 },
  supercar: { rush: 0.85, whistle: 0.5, buffet: 0.6 },
  pickup: { rush: 1.05, whistle: 1.3, buffet: 0.9 },
  motorcycle: { rush: 1.7, whistle: 0.3, buffet: 1.8 },
  bus: { rush: 0.55, whistle: 1, buffet: 0.45 },
}

export function windLayers(speed: number, gust: number, vehicle: Vehicle = 'touring') {
  const v = Math.abs(speed)
  const sway = 1 + 0.35 * clamp(gust, -1, 1)
  const body = vehicleWind[vehicle]
  return {
    rush: windLevel(v) * sway * body.rush,
    band: 260 + v * 34,
    whistle:
      smoothStep(clamp((v - windVoice.whistleFrom) / windVoice.whistleSpan, 0, 1)) *
      0.5 *
      sway *
      body.whistle,
    whistlePitch: 1900 + v * 38,
    buffet:
      smoothStep(clamp((v - windVoice.buffetFrom) / windVoice.buffetSpan, 0, 1)) * body.buffet,
  }
}

export function brakeSquealLevel(speed: number, brake: number) {
  const v = Math.abs(speed)
  if (brake < 0.25 || v < 0.4) return 0
  return clamp((brake - 0.25) / 0.5, 0, 1) * clamp(1 - Math.abs(v - 2.5) / 2.5, 0, 1)
}

export type ImpactFilter = 'lowpass' | 'bandpass' | 'highpass'

export interface ImpactThump {
  kind: 'thump'
  at: number
  from: number
  to: number
  glide: number
  decay: number
  gain: number
}

export interface ImpactMode {
  kind: 'mode'
  at: number
  frequency: number
  decay: number
  gain: number
}

export interface ImpactNoise {
  kind: 'noise'
  at: number
  attack: number
  hold: number
  decay: number
  filter: ImpactFilter
  band: number
  q: number
  gain: number
  flutter: number
}

export interface ImpactGrains {
  kind: 'grains'
  at: number
  span: number
  count: number
  band: number
  spread: number
  q: number
  decay: number
  gain: number
  ring: boolean
}

export interface ImpactCreak {
  kind: 'creak'
  at: number
  from: number
  to: number
  hold: number
  decay: number
  band: number
  gain: number
}

export type ImpactLayer = ImpactThump | ImpactMode | ImpactNoise | ImpactGrains | ImpactCreak

export interface ImpactVoice {
  layers: ImpactLayer[]
  length: number
}

export const vehicleWeight: Record<Vehicle, number> = {
  touring: 1,
  roadster: 0.95,
  motorcycle: 0.6,
  bus: 1.7,
  pickup: 1.3,
  hatchback: 0.85,
  supercar: 1,
}

export const impactFeel = {
  reference: 1500,
  quiet: 0.04,
  curve: 1.15,
  pitchPower: 0.25,
  heftPower: 0.3,
  heft: [0.6, 1.6],
  glass: 0.45,
  creak: 0.4,
} as const

function thump(at: number, from: number, to: number, decay: number, gain: number): ImpactThump {
  return { kind: 'thump', at, from, to, glide: Math.max(0.02, decay * 0.5), decay, gain }
}

function mode(frequency: number, decay: number, gain: number, at = 0): ImpactMode {
  return { kind: 'mode', at, frequency, decay, gain }
}

function noise(
  filter: ImpactFilter,
  band: number,
  q: number,
  decay: number,
  gain: number,
  shape: Partial<Pick<ImpactNoise, 'at' | 'attack' | 'hold' | 'flutter'>> = {},
): ImpactNoise {
  return {
    kind: 'noise',
    at: shape.at ?? 0,
    attack: shape.attack ?? 0.001,
    hold: shape.hold ?? 0,
    decay,
    filter,
    band,
    q,
    gain,
    flutter: shape.flutter ?? 0,
  }
}

function grains(
  at: number,
  span: number,
  count: number,
  band: number,
  spread: number,
  decay: number,
  gain: number,
  ring = false,
  q = 1.5,
): ImpactGrains {
  return {
    kind: 'grains',
    at,
    span,
    count: Math.max(0, Math.round(count)),
    band,
    spread,
    q,
    decay,
    gain,
    ring,
  }
}

function creak(
  at: number,
  from: number,
  to: number,
  hold: number,
  decay: number,
  band: number,
  gain: number,
): ImpactCreak {
  return { kind: 'creak', at, from, to, hold, decay, band, gain }
}

export function impactVoice(
  material: ObstacleMaterial,
  strength: number,
  vehicle: Vehicle,
  other = 0,
  broke = false,
): ImpactVoice {
  const force = clamp(strength, 0, 1)
  const energy = force * force
  const level = impactFeel.quiet + (1 - impactFeel.quiet) * force ** impactFeel.curve
  const own = vehicleMetrics[vehicle].mass
  const weight = own / impactFeel.reference
  const pitch = weight ** -impactFeel.pitchPower
  const heft = clamp(weight ** impactFeel.heftPower, impactFeel.heft[0], impactFeel.heft[1])
  const body = level * heft
  const late = (from: number) => smoothStep(clamp((energy - from) / (1 - from), 0, 1))
  let layers: ImpactLayer[]
  let length: number
  switch (material) {
    case 'car': {
      const pair = other > 0 ? own + other : own * 2
      const deep = (pair / (impactFeel.reference * 2)) ** -impactFeel.pitchPower
      const mass = clamp((pair / (impactFeel.reference * 2)) ** impactFeel.heftPower, 0.7, 1.7)
      const glass = late(impactFeel.glass)
      layers = [
        thump(0, 105 * deep, 46 * deep, 0.12, 0.6 * level * mass),
        mode(36 * deep, 0.22, 0.3 * level * mass),
        noise('bandpass', 2700, 0.9, 0.016, 0.55 * level, { attack: 0.0005 }),
        mode(330 * Math.sqrt(pitch), 0.08, 0.12 * level),
        mode(612 * Math.sqrt(pitch), 0.06, 0.09 * level),
        mode(1187 * Math.sqrt(pitch), 0.045, 0.06 * level),
        grains(0.004, 0.06 + 0.2 * energy, 8 + 28 * energy, 1700, 0.6, 0.006, 0.6 * level),
        grains(0.002, 0.03, 2 + 4 * energy, 3600, 0.3, 0.004, 0.3 * level),
        ...(glass > 0
          ? [grains(0.05, 0.55, 6 + 22 * glass, 5600, 0.35, 0.05, 0.1 * level * glass, true)]
          : []),
      ]
      length = glass > 0 ? 0.95 : 0.6
      break
    }
    case 'tree': {
      const crack = late(impactFeel.creak)
      layers = [
        thump(0, 82 * pitch, 40 * pitch, 0.09, 1 * body),
        mode(176, 0.055, 0.28 * level),
        mode(395, 0.035, 0.13 * level),
        noise('lowpass', 560, 0.7, 0.03, 0.45 * level),
        noise('highpass', 3400, 0.5, 0.22, 0.35 * level * (0.35 + 0.65 * force), {
          at: 0.09,
          attack: 0.05,
          hold: 0.06 + 0.16 * force,
          flutter: 0.85,
        }),
        grains(0.1, 0.35, 3 + 12 * energy, 2300, 0.5, 0.004, 0.22 * level, false, 2),
        ...(crack > 0 ? [creak(0.04, 34, 15, 0.12, 0.18, 520, 0.35 * level * crack)] : []),
      ]
      length = 0.75
      break
    }
    case 'fence': {
      if (broke) {
        layers = [
          thump(0, 80 * pitch, 44 * pitch, 0.08, 0.7 * body),
          noise('bandpass', 1900, 0.6, 0.012, 1 * level, { attack: 0.0004 }),
          noise('bandpass', 1200, 0.7, 0.02, 0.8 * level, { at: 0.045, attack: 0.0004 }),
          mode(138, 0.04, 0.3 * level, 0.045),
          grains(0.004, 0.2, 18 + 20 * energy, 2800, 0.7, 0.003, 0.45 * level, false, 1.2),
          creak(0.01, 42, 18, 0.05, 0.05, 640, 0.3 * level),
          grains(0.16, 0.7, 5 + 8 * energy, 360, 0.5, 0.035, 0.3 * level, true),
        ]
        length = 1.05
      } else {
        layers = [
          thump(0, 96 * pitch, 54 * pitch, 0.07, 0.8 * body),
          mode(238, 0.05, 0.4 * level),
          mode(523, 0.035, 0.3 * level),
          mode(1146, 0.02, 0.18 * level),
          noise('lowpass', 800, 0.7, 0.025, 0.35 * level),
          grains(0.02, 0.25, 6 + 8 * energy, 1300, 0.4, 0.008, 0.45 * level, false, 3),
        ]
        length = 0.45
      }
      break
    }
    case 'wire': {
      if (broke) {
        layers = [
          noise('highpass', 4200, 0.7, 0.004, 0.7 * level, { attack: 0.0003 }),
          thump(0, 2400, 560, 0.2, 0.12 * level),
          thump(0.01, 124, 70, 0.32, 0.3 * level),
          thump(0, 88 * pitch, 50 * pitch, 0.06, 0.55 * body),
          mode(262, 0.04, 0.18 * level),
        ]
        length = 1
      } else {
        layers = [
          thump(0, 88 * pitch, 50 * pitch, 0.06, 0.6 * body),
          mode(262, 0.04, 0.2 * level),
          thump(0, 180, 150, 0.5, 0.3 * level),
          thump(0, 360, 300, 0.4, 0.2 * level),
          thump(0, 540, 450, 0.3, 0.12 * level),
          mode(2400, 0.15, 0.08 * level),
        ]
        length = 1
      }
      break
    }
    case 'gate':
      layers = [
        thump(0, 92 * pitch, 52 * pitch, 0.07, 0.6 * body),
        mode(421, 0.5, 0.3 * level),
        mode(1137, 0.35, 0.22 * level),
        mode(2213, 0.2, 0.14 * level),
        mode(3481, 0.12, 0.08 * level),
        grains(0.03, 0.35, 6 + 10 * energy, 2600, 0.3, 0.03, 0.12 * level, true),
      ]
      length = 1.25
      break
    case 'rail':
      layers = [
        thump(0, 70 * pitch, 40 * pitch, 0.12, 0.9 * body),
        mode(58 * pitch, 0.5, 0.3 * level),
        mode(182, 0.9, 0.3 * level),
        mode(441, 0.7, 0.22 * level),
        mode(817, 0.45, 0.15 * level),
        mode(1293, 0.3, 0.1 * level),
        noise('bandpass', 2200, 1.5, 0.25, 0.35 * level, {
          at: 0.01,
          attack: 0.02,
          hold: 0.25 + 0.35 * force,
          flutter: 0.6,
        }),
      ]
      length = 1.6
      break
    case 'metal':
      layers = [
        thump(0, 120 * pitch, 70 * pitch, 0.05, 0.4 * body),
        mode(640, 1.3, 0.35 * level),
        mode(1757, 0.9, 0.25 * level),
        mode(3421, 0.55, 0.15 * level),
        mode(5302, 0.3, 0.08 * level),
        noise('bandpass', 3000, 1, 0.01, 0.25 * level),
      ]
      length = 2.1
      break
    case 'pole':
      layers = [
        thump(0, 70 * pitch, 34 * pitch, 0.14, 0.9 * body),
        mode(95, 0.12, 0.35 * level),
        mode(212, 0.07, 0.3 * level),
        noise('lowpass', 900, 0.7, 0.06, 0.5 * level),
      ]
      length = 0.6
      break
    case 'rock':
      layers = [
        noise('bandpass', 3200, 0.7, 0.008, 0.9 * level, { attack: 0.0004 }),
        thump(0, 75 * pitch, 40 * pitch, 0.06, 0.8 * body),
        mode(820, 0.02, 0.2 * level),
        grains(0.01, 0.3, 10 + 25 * energy, 4500, 0.6, 0.002, 0.3 * level),
      ]
      length = 0.6
      break
    case 'masonry':
      layers = [
        thump(0, 55 * pitch, 28 * pitch, 0.1, 1.2 * body),
        noise('lowpass', 260, 0.7, 0.06, 0.7 * level),
        grains(0.05, 0.3, 3 + 8 * energy, 3000, 0.5, 0.002, 0.1 * level),
      ]
      length = 0.55
      break
    case 'bale':
      layers = [
        thump(0, 70 * pitch, 45 * pitch, 0.06, 0.45 * body),
        noise('lowpass', 330, 0.7, 0.08, 0.45 * level, { attack: 0.012 }),
        noise('highpass', 2500, 0.5, 0.12, 0.08 * level, { at: 0.02, attack: 0.02, flutter: 0.6 }),
      ]
      length = 0.45
      break
    case 'animal':
      layers = [
        thump(0, 80 * pitch, 50 * pitch, 0.1, 0.8 * body),
        noise('lowpass', 500, 0.7, 0.05, 0.5 * level, { attack: 0.004 }),
      ]
      length = 0.4
      break
    case 'water':
      layers = [
        thump(0, 50 * pitch, 32 * pitch, 0.08, 0.3 * body),
        noise('lowpass', 900, 0.7, 0.25, 0.8 * level, { attack: 0.01, hold: 0.05, flutter: 0.5 }),
        noise('highpass', 2500, 0.6, 0.3, 0.3 * level, { at: 0.03, attack: 0.02, flutter: 0.7 }),
        grains(0.15, 0.6, 4 + 10 * energy, 1400, 0.6, 0.015, 0.08 * level, true),
      ]
      length = 1.1
      break
  }
  return { layers, length }
}

export const scrapeGrind: Record<ObstacleMaterial, GrindKind> = {
  car: grindKinds.metal,
  tree: grindKinds.wood,
  fence: grindKinds.wood,
  wire: grindKinds.wood,
  gate: grindKinds.metal,
  rail: grindKinds.metal,
  metal: grindKinds.metal,
  pole: grindKinds.wood,
  rock: grindKinds.stone,
  masonry: grindKinds.stone,
  bale: grindKinds.soft,
  animal: grindKinds.soft,
  water: grindKinds.body,
}

const grindShare: Record<GrindKind, number> = { 0: 0, 1: 1, 2: 0.6, 3: 0.45, 4: 0.2 }

export function scrapeLevel(material: ObstacleMaterial, scrapeSpeed: number) {
  const speed = clamp(Math.abs(scrapeSpeed) / 15, 0, 1)
  if (material === 'water') return 0
  return speed * grindShare[scrapeGrind[material]]
}

export function wadeLevel(depth: number, speed: number) {
  if (depth <= 0) return 0
  return clamp(depth / 0.4, 0, 1) * clamp(Math.abs(speed) / 6, 0, 1)
}

export const boostSound = { rise: 3.2, pitch: [620, 1750], band: [900, 2600] } as const

export function boostVoice(held: number, tank: number) {
  const build = clamp(held / boostSound.rise, 0, 1)
  const swell = build * (2 - build)
  const fading = clamp(tank / 0.12, 0, 1)
  return {
    hiss: (0.45 + 0.55 * swell) * fading,
    band: boostSound.band[0] + (boostSound.band[1] - boostSound.band[0]) * swell,
    whine: (0.25 + 0.75 * swell) * fading,
    pitch: boostSound.pitch[0] + (boostSound.pitch[1] - boostSound.pitch[0]) * swell,
  }
}

export type CryVoice = 'man' | 'woman'

export const cryVoices = {
  man: {
    pitch: 172,
    spread: 0.22,
    scream: 1.75,
    waver: 5.2,
    rasp: 0.5,
    shout: [
      { frequency: 610, q: 5, gain: 1 },
      { frequency: 1250, q: 6, gain: 0.6 },
      { frequency: 2450, q: 8, gain: 0.3 },
    ],
    cry: [
      { frequency: 780, q: 4, gain: 1 },
      { frequency: 1220, q: 6, gain: 0.75 },
      { frequency: 2550, q: 8, gain: 0.35 },
    ],
  },
  woman: {
    pitch: 318,
    spread: 0.2,
    scream: 1.95,
    waver: 6.8,
    rasp: 0.18,
    shout: [
      { frequency: 760, q: 5, gain: 1 },
      { frequency: 1720, q: 6, gain: 0.6 },
      { frequency: 2950, q: 8, gain: 0.35 },
    ],
    cry: [
      { frequency: 1020, q: 4, gain: 1 },
      { frequency: 1580, q: 6, gain: 0.7 },
      { frequency: 3250, q: 8, gain: 0.45 },
    ],
  },
} as const

export function cryVoice(voice: CryVoice, scream: boolean, variation: number) {
  const tone = cryVoices[voice]
  const vary = clamp(variation, 0, 1)
  const base = tone.pitch * (1 - tone.spread / 2 + tone.spread * vary)
  return scream
    ? {
        pitch: base * tone.scream,
        leap: 1.35,
        fall: 1.02,
        length: 0.75 + 0.35 * vary,
        peak: 1,
        waver: tone.waver,
        rasp: tone.rasp,
        formants: tone.cry,
        breath: 0.1,
        jitter: 0.018,
        attack: 0.05,
      }
    : {
        pitch: base,
        leap: 1.28,
        fall: 0.8,
        length: 0.3 + 0.12 * vary,
        peak: 0.7,
        waver: tone.waver,
        rasp: tone.rasp * 0.7,
        formants: tone.shout,
        breath: 0.16,
        jitter: 0.012,
        attack: 0.025,
      }
}

export function earshot(distance: number) {
  const reach = Math.max(0, distance) / 16
  return 1 / (1 + reach * reach)
}

export interface TyreWheel {
  localX: number
  contact: boolean
  onRoad: boolean
  sand: boolean
  locked: boolean
  slip: number
  puddle: number
  rollingSpeed: number
  lateralSpeed: number
}

export interface TyreSignals {
  left: number
  right: number
  spin: number
  locked: number
  tarmac: number
  loose: number
  sand: number
  puddle: number
}

export function freshTyreSignals(): TyreSignals {
  return { left: 0, right: 0, spin: 0, locked: 0, tarmac: 1, loose: 0, sand: 0, puddle: 0 }
}

export function tyreSignals(wheels: readonly TyreWheel[], out: TyreSignals) {
  out.left = out.right = out.spin = out.locked = out.tarmac = out.loose = out.sand = out.puddle = 0
  if (!wheels.length) return out
  const share = 1 / wheels.length
  for (const wheel of wheels) {
    if (!wheel.contact) continue
    if (!wheel.onRoad) {
      out.loose += share
      if (wheel.sand) out.sand += share
      continue
    }
    out.tarmac += share
    out.puddle += wheel.puddle * share
    const sideways = Math.abs(wheel.lateralSpeed) / Math.max(1, Math.abs(wheel.rollingSpeed))
    const lengthwise = Math.max(0, wheel.slip - sideways)
    if (wheel.locked) out.locked = Math.max(out.locked, wheel.slip)
    else {
      out.spin = Math.max(out.spin, lengthwise)
      if (wheel.localX <= 0) out.left = Math.max(out.left, wheel.slip)
      if (wheel.localX >= 0) out.right = Math.max(out.right, wheel.slip)
    }
  }
  return out
}

export const greasySqueal = { drop: 0.14, rough: 0.35 }

export function squealRoughness(slip: number, spin: number, scorched = 0) {
  const deep = smoothStep(clamp((slip - 0.3) / 0.5, 0, 1))
  return clamp(
    0.12 + 0.45 * deep + 0.5 * clamp(spin / 0.4, 0, 1) + greasySqueal.rough * scorched,
    0,
    0.85,
  )
}

export function skidLevel(locked: number, speed: number) {
  return smoothStep(clamp(locked / 0.5, 0, 1)) * clamp(Math.abs(speed) / 5, 0, 1)
}

export function wetLevel(wetness: number, puddle: number, weather: Weather) {
  const film = wetness * (weather === 'storm' ? 0.75 : 0.5)
  return clamp(film + 0.6 * clamp(puddle, 0, 1), 0, 1)
}

export function rainLevel(weather: Weather) {
  return weather === 'storm' ? 1 : weather === 'rain' ? 0.6 : 0
}

export function looseGround(landscape: Landscape, snowy: boolean, grassy: boolean) {
  if (snowy && landscapeProfiles[landscape].sound.snowUnderfoot) return { gravel: 0.2, grass: 0.8 }
  return grassy ? { gravel: 0.3, grass: 0.7 } : { gravel: 1, grass: 0 }
}

export function grassLevel(speed: number, slip: number) {
  const rolling = clamp(Math.abs(speed) / 22, 0, 1)
  return rolling ** 0.8 * (0.75 + 0.5 * clamp(slip, 0, 1))
}

export const roadJoints = {
  clunk: 1.8,
  reach: 20,
  level: { fresh: 0.2, worn: 0.6, broken: 1 } satisfies Record<RoadWear, number>,
}

export const suspensionThump = { quiet: 3.5, loud: 16, rest: 0.09 }

export function thumpStrength(rate: number, landing: boolean) {
  const { quiet, loud } = suspensionThump
  const jolt = clamp((Math.abs(rate) - quiet) / (loud - quiet), 0, 1)
  return landing ? Math.max(0.35, jolt) : jolt
}

export const soundSpeed = 343

export function doppler(closing: number) {
  return soundSpeed / (soundSpeed - clamp(closing, -120, 120))
}

export function echoPitch(speed: number) {
  const pace = clamp(Math.abs(speed), 0, 120)
  return (soundSpeed + pace) / (soundSpeed - pace)
}

export function passing(ahead: number, aside: number, speed: number, later = 0) {
  const along = ahead - speed * later
  const distance = Math.max(1, Math.hypot(along, aside))
  return {
    distance,
    pitch: doppler((speed * along) / distance),
    pan: clamp(aside / (Math.abs(along) + 4), -1, 1),
    brightness: clamp(22000 / (1 + distance / 18), 1800, 20000),
  }
}

export const hornVoices: Record<Vehicle, readonly [number, number]> = {
  touring: [415, 494],
  roadster: [440, 554],
  hatchback: [466, 587],
  supercar: [392, 494],
  pickup: [349, 440],
  motorcycle: [523, 523 * 1.19],
  bus: [277, 349],
}
