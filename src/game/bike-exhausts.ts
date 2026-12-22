import type { EngineSound, Silencer } from './engine-sound'
import { type BikeId, bikeIds, bikes, bikeVoices } from './motorcycles'

export const bikeExhausts = [
  'stock',
  'indori',
  'punjab',
  'short-punjab',
  'red-rooster',
  'free-flow',
  'slip-on',
  'full-system',
] as const
export type BikeExhaust = (typeof bikeExhausts)[number]
export type FittedExhaust = Exclude<BikeExhaust, 'stock'>

export interface BikeVoice {
  sound: EngineSound
  exhausts: Partial<Record<FittedExhaust, Partial<EngineSound>>>
}

export const defaultBikeExhaust: BikeExhaust = 'stock'

export const bikeExhaustCatalog: Record<BikeExhaust, { name: string; description: string }> = {
  stock: {
    name: 'Stock',
    description: 'The factory silencer, as the bike left the showroom.',
  },
  indori: {
    name: 'Indori',
    description: 'The classic Bullet bottle with a few baffles. Crisper, louder and ringing.',
  },
  punjab: {
    name: 'Punjab dholki',
    description: 'A long, fat dholki bottle. Its big chamber booms with a deep, heavy thump.',
  },
  'short-punjab': {
    name: 'Short Punjab',
    description: 'The dholki cut short. Loud, sharp and barky on every beat.',
  },
  'red-rooster': {
    name: 'Red Rooster',
    description: 'A glasswool performance silencer. Punchy bass, smooth top and more crackle.',
  },
  'free-flow': {
    name: 'Free flow',
    description: 'Baffle and dB killer pulled out. Raw, loud and popping on every lift.',
  },
  'slip-on': {
    name: 'Slip-on',
    description: 'A performance can on the stock headers. More voice and a sharper edge.',
  },
  'full-system': {
    name: 'Full system',
    description: 'Race headers to tip. Tuned pipes, an open can and a bark like a race bike.',
  },
}

function silencerOf(sound: EngineSound): Silencer {
  return (
    sound.silencer ?? {
      boom: sound.tail[0],
      ring: 0.02,
      level: 0,
      glide: 0,
      chamber: 0,
      echo: 0,
      packing: 0,
      leak: 0,
    }
  )
}

function scaled(pair: readonly [number, number], low: number, high = low): [number, number] {
  return [pair[0] * low, pair[1] * high]
}

function lifted(sound: EngineSound, decibels: number): EngineSound['body'] {
  return sound.body.map(([frequency, q, gain], index) =>
    index === 0 ? ([frequency, q, gain + decibels] as const) : ([frequency, q, gain] as const),
  )
}

const designs: Record<FittedExhaust, (sound: EngineSound) => Partial<EngineSound>> = {
  indori: (sound) => {
    const silencer = silencerOf(sound)
    return {
      volume: sound.volume * 1.3,
      muffler: scaled(sound.muffler, 1.5, 1.35),
      pulse: scaled(sound.pulse, 0.9),
      rasp: sound.rasp * 1.15,
      silencer: {
        ...silencer,
        boom: silencer.boom * 1.2,
        ring: Math.max(silencer.ring * 1.5, 0.08),
        level: silencer.level + 0.3,
        glide: Math.max(silencer.glide, 0.2),
        leak: Math.max(silencer.leak, 0.12),
      },
      pops: Math.min(1, sound.pops * 1.3),
    }
  },
  punjab: (sound) => {
    const silencer = silencerOf(sound)
    return {
      volume: sound.volume * 1.45,
      muffler: scaled(sound.muffler, 0.85, 1.05),
      body: lifted(sound, 3),
      silencer: {
        ...silencer,
        boom: silencer.boom * 0.82,
        ring: Math.max(silencer.ring * 1.6, 0.09),
        level: silencer.level + 0.4,
        glide: Math.max(silencer.glide, 0.3),
        chamber: 390,
        echo: 0.45,
        leak: Math.max(silencer.leak, 0.08),
      },
      pops: Math.min(1, sound.pops * 1.2),
    }
  },
  'short-punjab': (sound) => {
    const silencer = silencerOf(sound)
    return {
      volume: sound.volume * 1.55,
      muffler: scaled(sound.muffler, 1.6),
      pulse: scaled(sound.pulse, 0.8),
      rasp: sound.rasp * 1.25,
      silencer: {
        ...silencer,
        boom: silencer.boom * 1.1,
        ring: Math.max(silencer.ring * 1.2, 0.06),
        level: silencer.level + 0.3,
        glide: Math.max(silencer.glide, 0.25),
        chamber: 650,
        echo: 0.4,
        leak: Math.max(silencer.leak, 0.2),
      },
      pops: Math.min(1, sound.pops * 1.4),
    }
  },
  'red-rooster': (sound) => {
    const silencer = silencerOf(sound)
    return {
      volume: sound.volume * 1.35,
      muffler: scaled(sound.muffler, 1.6),
      body: lifted(sound, 3),
      silencer: {
        ...silencer,
        ring: Math.min(silencer.ring, 0.03),
        level: silencer.level + 0.25,
        packing: 2600,
        leak: Math.max(silencer.leak, 0.2),
      },
      pops: Math.min(1, sound.pops * 1.7 + 0.1),
    }
  },
  'free-flow': (sound) => {
    const silencer = silencerOf(sound)
    return {
      volume: sound.volume * 1.75,
      muffler: scaled(sound.muffler, 1.9),
      rasp: sound.rasp * 1.4,
      flow: sound.flow * 1.4,
      silencer: {
        ...silencer,
        ring: silencer.ring * 0.7,
        level: silencer.level * 0.6,
        chamber: 0,
        packing: 0,
        leak: 0.3,
      },
      pops: Math.min(1, sound.pops * 2 + 0.2),
    }
  },
  'slip-on': (sound) => {
    const silencer = silencerOf(sound)
    return {
      volume: sound.volume * 1.3,
      muffler: scaled(sound.muffler, 1.4),
      rasp: sound.rasp * 1.15,
      silencer: { ...silencer, packing: 4200, leak: Math.max(silencer.leak, 0.15) },
      pops: Math.min(1, sound.pops * 1.4),
    }
  },
  'full-system': (sound) => {
    const silencer = silencerOf(sound)
    return {
      volume: sound.volume * 1.55,
      header: scaled(sound.header, 1.08),
      tail: scaled(sound.tail, 1.1),
      reflection: [
        Math.min(0.6, sound.reflection[0] + 0.06),
        Math.min(0.6, sound.reflection[1] + 0.06),
      ],
      muffler: scaled(sound.muffler, 1.9),
      rasp: sound.rasp * 1.3,
      silencer: { ...silencer, packing: 6000, chamber: 0, leak: 0.3 },
      pops: Math.min(1, sound.pops * 1.8 + 0.1),
    }
  },
}

export function exhaustsFor(bike: BikeId): readonly BikeExhaust[] {
  const fitted = bikeVoices[bike].exhausts
  return bikeExhausts.filter((exhaust) => exhaust === 'stock' || exhaust in fitted)
}

const resolved = new Map<string, EngineSound>()

export function bikeVoice(bike: BikeId, exhaust: BikeExhaust = 'stock'): EngineSound {
  const stock = bikes[bike].sound
  if (exhaust === 'stock') return stock
  const override = bikeVoices[bike].exhausts[exhaust]
  if (!override) return stock
  const key = `${bike}:${exhaust}`
  const known = resolved.get(key)
  if (known) return known
  const sound = { ...stock, ...designs[exhaust](stock), ...override }
  resolved.set(key, sound)
  return sound
}

export const bikeExhaustVoices: readonly EngineSound[] = bikeIds.flatMap((bike) =>
  exhaustsFor(bike).map((exhaust) => bikeVoice(bike, exhaust)),
)
