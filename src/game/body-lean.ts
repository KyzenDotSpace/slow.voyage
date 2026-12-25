import type { VehicleMetrics } from './vehicles'
import { clamp } from './world'

const degree = Math.PI / 180

export type Springs = Pick<
  VehicleMetrics,
  'suspensionTravel' | 'suspensionDamping' | 'centerOfMassHeight' | 'wheelbase' | 'trackWidth'
>

export const leanSpring = {
  pitch: 1.4,
  roll: 0.3,
  damping: 0.55,
  most: 1.4,
  pitchLimit: 2 * degree,
  rollLimit: 1.2 * degree,
}

export interface Attitude {
  pitch: number
  roll: number
  frequency: number
  damping: number
}

export function attitude(springs: Springs): Attitude {
  const lever = 4 * springs.centerOfMassHeight * springs.suspensionTravel
  return {
    pitch: Math.min(leanSpring.pitchLimit, (leanSpring.pitch * lever) / springs.wheelbase ** 2),
    roll: springs.trackWidth
      ? Math.min(leanSpring.rollLimit, (leanSpring.roll * lever) / springs.trackWidth ** 2)
      : 0,
    frequency: Math.sqrt(9.81 / springs.suspensionTravel) / (2 * Math.PI),
    damping: leanSpring.damping * springs.suspensionDamping,
  }
}

export class BodyLean {
  pitch = 0
  roll = 0
  private pitchRate = 0
  private rollRate = 0
  private springs: Springs | null = null
  private held: Attitude = { pitch: 0, roll: 0, frequency: 1, damping: 1 }

  step(forwardLoad: number, springs: Springs, dt: number, sideLoad = 0) {
    if (springs !== this.springs) {
      this.springs = springs
      this.held = attitude(springs)
    }
    const { held } = this
    const step = clamp(dt, 0, 1 / 20)
    const omega = 2 * Math.PI * held.frequency
    const stiffness = omega * omega * step
    const drag = 2 * held.damping * omega * step
    const { most } = leanSpring
    const pitch = clamp(forwardLoad / 9.81, -most, most) * held.pitch
    const roll = clamp(sideLoad / 9.81, -most, most) * held.roll
    this.pitchRate += stiffness * (pitch - this.pitch) - drag * this.pitchRate
    this.rollRate += stiffness * (roll - this.roll) - drag * this.rollRate
    this.pitch += this.pitchRate * step
    this.roll += this.rollRate * step
    return this
  }
}

export function wheelDrop(lean: { pitch: number; roll?: number }, z: number, x = 0) {
  return z * Math.sin(lean.pitch) - x * Math.sin(lean.roll ?? 0)
}
