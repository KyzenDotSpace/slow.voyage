import { antilockDump } from './tires'

export const antilockRumble = { duration: 45, strong: 0.35, weak: 0.75, speed: 8 }

interface RumbleActuator {
  playEffect?: (
    type: 'dual-rumble',
    params: { duration: number; strongMagnitude: number; weakMagnitude: number },
  ) => Promise<unknown>
}

export interface RumblePad {
  connected: boolean
  vibrationActuator?: RumbleActuator | null
}

export class AntilockRumble {
  private last = Number.NaN
  pulses = 0

  update(pads: readonly (RumblePad | null)[], phase: number | undefined, speed: number) {
    if (phase === undefined) {
      this.last = Number.NaN
      return
    }
    const fresh = Number.isNaN(this.last) || phase < this.last
    this.last = phase
    if (!fresh) return
    const force =
      Math.min(1, Math.abs(speed) / antilockRumble.speed) * Math.max(0.5, antilockDump(phase))
    if (force <= 0.05) return
    this.pulses++
    for (const pad of pads) {
      const actuator = pad?.connected ? pad.vibrationActuator : null
      actuator
        ?.playEffect?.('dual-rumble', {
          duration: antilockRumble.duration,
          strongMagnitude: antilockRumble.strong * force,
          weakMagnitude: antilockRumble.weak * force,
        })
        ?.catch(() => {})
    }
  }
}
