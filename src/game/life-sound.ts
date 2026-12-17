import type { Species } from './creatures'
import { mixLevels, passing } from './sound-design'
import type { Ambience } from './soundscape'
import { clamp } from './world'

export type CallKind = Species | 'owl' | 'raptor' | 'jackdaw'

export interface CallNote {
  at: number
  length: number
  pitch: number
  leap: number
  fall: number
}

export interface Formant {
  frequency: number
  q: number
  gain: number
}

export interface CallShape {
  wave: OscillatorType
  notes: CallNote[]
  formants: readonly Formant[]
  waver: number
  depth: number
  breath: number
  attack: number
  peak: number
  reach: number
}

interface CallVoice {
  wave: OscillatorType
  pitch: readonly [number, number]
  length: readonly [number, number]
  notes: readonly [number, number]
  gap: readonly [number, number]
  leap: number
  fall: number
  formants: readonly Formant[]
  waver: number
  depth: number
  breath: number
  attack: number
  peak: number
  reach: number
}

export const callVoices: Record<CallKind, CallVoice> = {
  cow: {
    wave: 'sawtooth',
    pitch: [105, 140],
    length: [1.2, 1.9],
    notes: [1, 1],
    gap: [0, 0],
    leap: 1.16,
    fall: 0.78,
    formants: [
      { frequency: 290, q: 3, gain: 1 },
      { frequency: 660, q: 4, gain: 0.5 },
      { frequency: 2300, q: 6, gain: 0.08 },
    ],
    waver: 4,
    depth: 0.015,
    breath: 0.15,
    attack: 0.25,
    peak: 1,
    reach: 60,
  },
  sheep: {
    wave: 'sawtooth',
    pitch: [260, 340],
    length: [0.55, 0.8],
    notes: [1, 2],
    gap: [0.35, 0.7],
    leap: 1.05,
    fall: 0.92,
    formants: [
      { frequency: 700, q: 4, gain: 1 },
      { frequency: 1250, q: 5, gain: 0.6 },
      { frequency: 2600, q: 7, gain: 0.25 },
    ],
    waver: 8.5,
    depth: 0.06,
    breath: 0.3,
    attack: 0.04,
    peak: 0.8,
    reach: 40,
  },
  goat: {
    wave: 'sawtooth',
    pitch: [380, 480],
    length: [0.4, 0.6],
    notes: [1, 3],
    gap: [0.25, 0.5],
    leap: 1.04,
    fall: 0.9,
    formants: [
      { frequency: 850, q: 4, gain: 1 },
      { frequency: 1500, q: 5, gain: 0.6 },
      { frequency: 2900, q: 7, gain: 0.3 },
    ],
    waver: 11,
    depth: 0.09,
    breath: 0.3,
    attack: 0.03,
    peak: 0.75,
    reach: 35,
  },
  horse: {
    wave: 'sawtooth',
    pitch: [640, 820],
    length: [1.1, 1.4],
    notes: [1, 1],
    gap: [0, 0],
    leap: 1.25,
    fall: 0.55,
    formants: [
      { frequency: 900, q: 3, gain: 1 },
      { frequency: 1800, q: 5, gain: 0.5 },
      { frequency: 3200, q: 7, gain: 0.2 },
    ],
    waver: 13,
    depth: 0.07,
    breath: 0.35,
    attack: 0.06,
    peak: 0.8,
    reach: 55,
  },
  deer: {
    wave: 'sawtooth',
    pitch: [420, 520],
    length: [0.18, 0.25],
    notes: [1, 3],
    gap: [0.9, 1.5],
    leap: 1.1,
    fall: 0.7,
    formants: [
      { frequency: 600, q: 3, gain: 1 },
      { frequency: 1400, q: 4, gain: 0.5 },
    ],
    waver: 0,
    depth: 0,
    breath: 0.6,
    attack: 0.015,
    peak: 0.8,
    reach: 45,
  },
  camel: {
    wave: 'sawtooth',
    pitch: [80, 100],
    length: [1.2, 1.6],
    notes: [1, 1],
    gap: [0, 0],
    leap: 1.1,
    fall: 0.85,
    formants: [
      { frequency: 350, q: 3, gain: 1 },
      { frequency: 900, q: 4, gain: 0.6 },
    ],
    waver: 23,
    depth: 0.12,
    breath: 0.4,
    attack: 0.15,
    peak: 0.9,
    reach: 45,
  },
  elephant: {
    wave: 'sawtooth',
    pitch: [380, 520],
    length: [0.8, 1.2],
    notes: [1, 1],
    gap: [0, 0],
    leap: 1.35,
    fall: 0.85,
    formants: [
      { frequency: 1000, q: 3, gain: 1 },
      { frequency: 2000, q: 4, gain: 0.7 },
      { frequency: 3200, q: 6, gain: 0.4 },
    ],
    waver: 6,
    depth: 0.03,
    breath: 0.2,
    attack: 0.08,
    peak: 1,
    reach: 110,
  },
  owl: {
    wave: 'sine',
    pitch: [370, 420],
    length: [0.4, 0.5],
    notes: [2, 2],
    gap: [1.1, 1.5],
    leap: 1.03,
    fall: 0.93,
    formants: [],
    waver: 7,
    depth: 0.02,
    breath: 0.05,
    attack: 0.05,
    peak: 0.7,
    reach: 90,
  },
  raptor: {
    wave: 'triangle',
    pitch: [2250, 2600],
    length: [0.9, 1.2],
    notes: [1, 2],
    gap: [1.2, 1.8],
    leap: 1.03,
    fall: 0.6,
    formants: [],
    waver: 0,
    depth: 0,
    breath: 0.12,
    attack: 0.04,
    peak: 0.5,
    reach: 160,
  },
  jackdaw: {
    wave: 'sawtooth',
    pitch: [950, 1200],
    length: [0.1, 0.14],
    notes: [2, 5],
    gap: [0.25, 0.6],
    leap: 1.1,
    fall: 0.85,
    formants: [
      { frequency: 1300, q: 4, gain: 1 },
      { frequency: 2600, q: 6, gain: 0.5 },
    ],
    waver: 0,
    depth: 0,
    breath: 0.25,
    attack: 0.01,
    peak: 0.6,
    reach: 70,
  },
}

export const owlTail = { stretch: 2.4, waver: 9, depth: 0.05 }

function within(range: readonly [number, number], roll: number) {
  return range[0] + (range[1] - range[0]) * clamp(roll, 0, 1)
}

function mixRoll(roll: number, salt: number) {
  const value = Math.sin((roll + 1) * 12.9898 * salt) * 43758.5453
  return value - Math.floor(value)
}

export function animalCall(kind: CallKind, roll: number): CallShape {
  const voice = callVoices[kind]
  const pitch = within(voice.pitch, roll)
  const count = Math.round(within(voice.notes, mixRoll(roll, 3.1)))
  const notes: CallNote[] = []
  let at = 0
  for (let index = 0; index < count; index++) {
    const vary = mixRoll(roll, 5.7 + index)
    const tail = kind === 'owl' && index === count - 1
    const length = within(voice.length, vary) * (tail ? owlTail.stretch : 1)
    notes.push({
      at,
      length,
      pitch: pitch * (1 + (vary - 0.5) * 0.06),
      leap: voice.leap,
      fall: voice.fall,
    })
    at += length + within(voice.gap, mixRoll(roll, 9.3 + index))
  }
  return {
    wave: voice.wave,
    notes,
    formants: voice.formants,
    waver: kind === 'owl' ? owlTail.waver : voice.waver,
    depth: kind === 'owl' ? owlTail.depth : voice.depth,
    breath: voice.breath,
    attack: voice.attack,
    peak: voice.peak,
    reach: voice.reach,
  }
}

export function callLength(shape: CallShape) {
  const last = shape.notes[shape.notes.length - 1]
  return last ? last.at + last.length : 0
}

export function callLoudness(distance: number, reach: number) {
  const span = Math.max(0, distance) / Math.max(1, reach)
  return 1 / (1 + span * span)
}

export const wildlifeLayout = {
  herd: { reach: 120, gap: 6, retry: 1.5 },
  owl: { gap: 14, near: 40, far: 160, ahead: [-60, 220] as const },
  raptor: { reach: 450, gap: 16 },
  jackdaw: { reach: 320, gap: 10 },
  idle: 4,
  faint: 0.004,
  echo: 0.5,
  longest: 0.4,
  wake: 2,
}

export function callGap(mean: number, activity: number, roll: number) {
  if (activity <= 0) return Number.POSITIVE_INFINITY
  return (mean * (0.35 - Math.log(1 - 0.95 * clamp(roll, 0, 1)))) / Math.min(1.5, activity)
}

export interface Caller {
  kind: string
  x: number
  s: number
  mood?: number
}

export interface Flyer {
  raptor: boolean
  x: number
  s: number
  ground: number
  altitude: number
}

export const noCallers: readonly Caller[] = []
export const noFlyers: readonly Flyer[] = []

const herdKinds: ReadonlySet<string> = new Set<CallKind>([
  'cow',
  'sheep',
  'goat',
  'horse',
  'deer',
  'camel',
  'elephant',
])

function eligible(caller: Caller, x: number, s: number, reach: number) {
  if (!herdKinds.has(caller.kind) || (caller.mood ?? 0) >= 2) return false
  return Math.abs(caller.s - s) < reach && Math.hypot(caller.x - x, caller.s - s) < reach
}

export function pickCaller(
  callers: readonly Caller[],
  x: number,
  s: number,
  reach: number,
  roll: number,
) {
  let count = 0
  for (const caller of callers) if (eligible(caller, x, s, reach)) count++
  if (!count) return null
  let wanted = Math.min(count - 1, Math.floor(clamp(roll, 0, 1) * count))
  for (const caller of callers)
    if (eligible(caller, x, s, reach)) {
      if (wanted === 0) return caller
      wanted--
    }
  return null
}

export function pickFlyer(
  flyers: readonly Flyer[],
  raptor: boolean,
  x: number,
  s: number,
  reach: number,
) {
  let best: Flyer | null = null
  let nearest = reach
  for (const flyer of flyers) {
    if (flyer.raptor !== raptor) continue
    const distance = Math.hypot(flyer.x - x, flyer.s - s)
    if (distance >= nearest) continue
    nearest = distance
    best = flyer
  }
  return best
}

export interface Listener {
  x: number
  y: number
  s: number
  yaw: number
  speed: number
}

function cents(ratio: number) {
  return 1200 * Math.log2(ratio)
}

export class LifeSounds {
  private next = { herd: 0, owl: 0, raptor: 0, jackdaw: 0 }
  private started = false

  constructor(
    private context: BaseAudioContext,
    private noise: AudioBuffer,
    private output: AudioNode,
    private echo: AudioNode,
  ) {}

  private hold(now: number) {
    const wake = wildlifeLayout.wake
    this.next.herd = Math.max(this.next.herd, now + wake * Math.random())
    this.next.owl = Math.max(this.next.owl, now + wake + wake * Math.random())
    this.next.raptor = Math.max(this.next.raptor, now + wake * 2 * Math.random())
    this.next.jackdaw = Math.max(this.next.jackdaw, now + wake * Math.random())
  }

  update(
    listener: Listener,
    ambience: Ambience,
    forest: number,
    callers: readonly Caller[],
    flyers: readonly Flyer[],
    quiet: boolean,
  ) {
    const now = this.context.currentTime
    if (!this.started || quiet) {
      this.started = true
      this.hold(now)
      return
    }
    const layout = wildlifeLayout
    const next = this.next
    if (now >= next.herd) {
      const caller = pickCaller(callers, listener.x, listener.s, layout.herd.reach, Math.random())
      if (caller && ambience.herds > 0) {
        this.call(caller.kind as CallKind, listener, caller.x, caller.s, 0)
        next.herd = now + callGap(layout.herd.gap, ambience.herds, Math.random())
      } else next.herd = now + layout.herd.retry
    }
    if (now >= next.owl) {
      const activity = ambience.owls * (0.4 + 0.6 * clamp(forest, 0, 1))
      if (activity > 0.05) {
        const side = Math.random() < 0.5 ? -1 : 1
        const aside = side * (layout.owl.near + Math.random() * (layout.owl.far - layout.owl.near))
        const [behind, ahead] = layout.owl.ahead
        this.place('owl', listener, behind + Math.random() * (ahead - behind), aside, 6)
        next.owl = now + callGap(layout.owl.gap, activity, Math.random())
      } else next.owl = now + layout.idle
    }
    if (now >= next.raptor) {
      const raptor = pickFlyer(flyers, true, listener.x, listener.s, layout.raptor.reach)
      if (raptor) {
        this.call('raptor', listener, raptor.x, raptor.s, raptor.ground + raptor.altitude)
        next.raptor = now + callGap(layout.raptor.gap, 1, Math.random())
      } else next.raptor = now + layout.idle
    }
    if (now >= next.jackdaw) {
      const flock = pickFlyer(flyers, false, listener.x, listener.s, layout.jackdaw.reach)
      if (flock && ambience.birds > 0.05) {
        this.call('jackdaw', listener, flock.x, flock.s, flock.ground + flock.altitude)
        next.jackdaw = now + callGap(layout.jackdaw.gap, ambience.birds + 0.4, Math.random())
      } else next.jackdaw = now + layout.idle
    }
  }

  private call(kind: CallKind, listener: Listener, x: number, s: number, height: number) {
    const dx = x - listener.x
    const ds = s - listener.s
    const sin = Math.sin(listener.yaw)
    const cos = Math.cos(listener.yaw)
    const ahead = -sin * dx + cos * ds
    const aside = cos * dx + sin * ds
    this.place(kind, listener, ahead, aside, height ? height - listener.y : 0)
  }

  private place(kind: CallKind, listener: Listener, ahead: number, aside: number, up: number) {
    const shape = animalCall(kind, Math.random())
    const length = callLength(shape)
    const distance = Math.hypot(ahead, aside, up)
    const level = mixLevels.wildlife * shape.peak * callLoudness(distance, shape.reach)
    if (level < wildlifeLayout.faint) return
    const across = (Math.sign(aside) || 1) * Math.hypot(aside, up)
    const from = passing(ahead, across, listener.speed, 0)
    const to = passing(ahead, across, listener.speed, length)
    this.play(shape, level, length, from, to)
  }

  private play(
    shape: CallShape,
    level: number,
    length: number,
    from: ReturnType<typeof passing>,
    to: ReturnType<typeof passing>,
  ) {
    const context = this.context
    const t = context.currentTime + 0.02
    const end = t + length
    const stop = end + wildlifeLayout.longest
    const air = context.createBiquadFilter()
    air.type = 'lowpass'
    air.frequency.value = from.brightness
    const place = context.createStereoPanner()
    place.pan.setValueAtTime(from.pan, t)
    place.pan.linearRampToValueAtTime(to.pan, end)
    const send = context.createGain()
    send.gain.value = wildlifeLayout.echo
    air.connect(place)
    place.connect(this.output)
    place.connect(send).connect(this.echo)
    const bank = context.createGain()
    if (shape.formants.length)
      for (const formant of shape.formants) {
        const band = context.createBiquadFilter()
        band.type = 'bandpass'
        band.frequency.value = formant.frequency * from.pitch
        band.Q.value = formant.q
        const share = context.createGain()
        share.gain.value = formant.gain * 1.2
        bank.connect(band).connect(share).connect(air)
      }
    else {
      const smooth = context.createBiquadFilter()
      smooth.type = 'lowpass'
      smooth.frequency.value = (shape.notes[0]?.pitch ?? 1000) * 2.5
      bank.connect(smooth).connect(air)
    }
    const breath = context.createBufferSource()
    breath.buffer = this.noise
    breath.loop = true
    const breathTone = context.createBiquadFilter()
    breathTone.type = 'bandpass'
    breathTone.frequency.value = (shape.notes[0]?.pitch ?? 1000) * 1.6
    breathTone.Q.value = 0.9
    const breathLevel = context.createGain()
    breathLevel.gain.setValueAtTime(0, t)
    breath.connect(breathTone).connect(breathLevel).connect(bank)
    let lfo: OscillatorNode | null = null
    let lfoDepth: GainNode | null = null
    if (shape.depth > 0 && shape.waver > 0) {
      lfo = context.createOscillator()
      lfo.frequency.value = shape.waver
      lfoDepth = context.createGain()
      lfoDepth.gain.value = cents(1 + shape.depth)
      lfo.connect(lfoDepth)
      lfo.start(t)
      lfo.stop(stop)
    }
    const shift = cents(from.pitch)
    const drift = cents(to.pitch)
    for (const note of shape.notes) {
      const start = t + note.at
      const finish = start + note.length
      const attack = Math.min(shape.attack, note.length * 0.4)
      const source = context.createOscillator()
      source.type = shape.wave
      source.frequency.setValueAtTime(note.pitch * 0.9, start)
      source.frequency.linearRampToValueAtTime(note.pitch * note.leap, start + note.length * 0.25)
      source.frequency.linearRampToValueAtTime(note.pitch * note.fall, finish)
      source.detune.setValueAtTime(shift, t)
      source.detune.linearRampToValueAtTime(drift, end)
      if (lfoDepth) lfoDepth.connect(source.detune)
      const envelope = context.createGain()
      envelope.gain.setValueAtTime(0, start)
      envelope.gain.linearRampToValueAtTime(level, start + attack)
      envelope.gain.setValueAtTime(level, start + note.length * 0.65)
      envelope.gain.linearRampToValueAtTime(0, finish)
      breathLevel.gain.setValueAtTime(0, start)
      breathLevel.gain.linearRampToValueAtTime(level * shape.breath, start + attack)
      breathLevel.gain.linearRampToValueAtTime(0, finish)
      source.connect(envelope).connect(bank)
      source.start(start)
      source.stop(finish + 0.05)
    }
    breath.start(t, Math.random() * 1.5)
    breath.stop(stop)
  }
}
