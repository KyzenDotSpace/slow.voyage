import type { Callout } from './callouts'
import { mixLevels } from './sound-design'

export interface ChimeBus {
  context: BaseAudioContext
  output: AudioNode
}

export const calloutTones: Record<Callout['kind'], readonly number[]> = {
  pass: [1480],
  oncoming: [1660],
  speed: [1320],
  thread: [1480, 1975],
  bank: [988, 1318],
  lost: [622],
}

export function calloutTick(bus: ChimeBus | null, kind: Callout['kind']) {
  if (!bus) return
  const { context, output } = bus
  const start = context.currentTime
  const level = mixLevels.callout * (kind === 'lost' ? 0.6 : 1)
  calloutTones[kind].forEach((pitch, index) => {
    const at = start + index * 0.07
    const tone = context.createOscillator()
    tone.type = 'sine'
    tone.frequency.setValueAtTime(pitch, at)
    tone.frequency.exponentialRampToValueAtTime(pitch * (kind === 'lost' ? 0.85 : 1.04), at + 0.08)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(level, at + 0.005)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12)
    tone.connect(gain).connect(output)
    tone.start(at)
    tone.stop(at + 0.14)
  })
}
