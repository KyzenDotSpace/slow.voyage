import type { Callout } from './callouts'
import { mixLevels } from './sound-design'

export interface ChimeBus {
  context: BaseAudioContext
  output: AudioNode
}

interface Note {
  pitch: number
  at: number
  level: number
  decay: number
  fall?: number
}

export const calloutVoice = {
  tick: 1320,
  climb: 2,
  highest: 7,
  bank: [196, 247, 294, 392],
  lost: 330,
}

export function tickPitch(chain: number) {
  const steps = Math.min(Math.max(chain - 1, 0), calloutVoice.highest) * calloutVoice.climb
  return calloutVoice.tick * 2 ** (steps / 12)
}

export function calloutNotes(callout: Pick<Callout, 'kind' | 'chain'>): Note[] {
  if (callout.kind === 'bank')
    return calloutVoice.bank.map((pitch, index) => ({
      pitch,
      at: index * 0.045,
      level: 0.9 - index * 0.12,
      decay: 0.9,
    }))
  if (callout.kind === 'lost')
    return [{ pitch: calloutVoice.lost, at: 0, level: 0.45, decay: 0.22, fall: 0.8 }]
  const pitch = tickPitch(callout.chain)
  const tick = { pitch, at: 0, level: 0.75, decay: 0.09, fall: 1.03 }
  return callout.kind === 'thread'
    ? [tick, { pitch: pitch * 1.5, at: 0.06, level: 0.6, decay: 0.12, fall: 1.02 }]
    : [tick]
}

export function calloutTick(bus: ChimeBus | null, callout: Pick<Callout, 'kind' | 'chain'>) {
  if (!bus) return
  const { context, output } = bus
  const start = context.currentTime
  for (const note of calloutNotes(callout)) {
    const at = start + note.at
    const level = mixLevels.callout * note.level
    const tone = context.createOscillator()
    tone.type = 'sine'
    tone.frequency.setValueAtTime(note.pitch, at)
    if (note.fall)
      tone.frequency.exponentialRampToValueAtTime(note.pitch * note.fall, at + note.decay)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(level, at + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + note.decay)
    tone.connect(gain).connect(output)
    tone.start(at)
    tone.stop(at + note.decay + 0.02)
  }
}
