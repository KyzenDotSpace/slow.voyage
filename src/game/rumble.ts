import { antilockDump } from './tires'

export const antilockRumble = { duration: 45, strong: 0.35, weak: 0.75, speed: 8 }
export const shuntRumble = { duration: 90, strong: 0.45, weak: 0.15 }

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

function pulse(
  pads: readonly (RumblePad | null)[],
  duration: number,
  strong: number,
  weak: number,
) {
  for (const pad of pads) {
    const actuator = pad?.connected ? pad.vibrationActuator : null
    actuator
      ?.playEffect?.('dual-rumble', { duration, strongMagnitude: strong, weakMagnitude: weak })
      ?.catch(() => {})
  }
}

export class ShuntRumble {
  private seen = -1
  pulses = 0

  update(pads: readonly (RumblePad | null)[], driveline: { shunts: number; force: number }) {
    if (this.seen < 0 || driveline.shunts < this.seen) this.seen = driveline.shunts
    if (driveline.shunts === this.seen) return
    this.seen = driveline.shunts
    const force = Math.min(1, driveline.force)
    this.pulses++
    pulse(pads, shuntRumble.duration, shuntRumble.strong * force, shuntRumble.weak * force)
  }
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
    pulse(pads, antilockRumble.duration, antilockRumble.strong * force, antilockRumble.weak * force)
  }
}
