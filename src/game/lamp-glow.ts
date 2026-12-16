import type { BrakeType } from './brakes'

export const lampRamp = {
  led: { rise: 0.06, fall: 0.12 },
  bulb: { rise: 0.15, fall: 0.25 },
} as const

export type LampKind = keyof typeof lampRamp

export const lampGlow = { tail: 0.5, tailNight: 1.8, brake: 14, head: 0.11, headNight: 2.4 }

export function lampKind(brakes: BrakeType): LampKind {
  return brakes === 'drum' || brakes === 'disc' || brakes === 'vented' ? 'bulb' : 'led'
}

export function rampLamp(level: number, on: boolean, kind: LampKind, dt: number) {
  const { rise, fall } = lampRamp[kind]
  const step = Math.max(0, dt)
  return on ? Math.min(1, level + step / rise) : Math.max(0, level - step / fall)
}

export function tailGlow(level: number, night: boolean, kind: LampKind) {
  const base = night ? lampGlow.tailNight : lampGlow.tail
  const lit = kind === 'bulb' ? level * level * (3 - 2 * level) : level
  return base + (lampGlow.brake - base) * lit
}
