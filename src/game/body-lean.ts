import { clamp, type Vehicle } from './world'

const degree = Math.PI / 180

export const bodyDive: Record<Vehicle, number> = {
  touring: 1.2 * degree,
  roadster: 0.9 * degree,
  hatchback: 1 * degree,
  supercar: 0.8 * degree,
  pickup: 0,
  motorcycle: 0,
  bus: 0.4 * degree,
}

export const leanSpring = { frequency: 1.9, damping: 0.6, most: 1.4 }

export class BodyLean {
  pitch = 0
  private pitchRate = 0

  step(forwardLoad: number, vehicle: Vehicle, dt: number) {
    const step = clamp(dt, 0, 1 / 20)
    const omega = 2 * Math.PI * leanSpring.frequency
    const target = clamp(forwardLoad / 9.81, -leanSpring.most, leanSpring.most) * bodyDive[vehicle]
    this.pitchRate +=
      (omega * omega * (target - this.pitch) - 2 * leanSpring.damping * omega * this.pitchRate) *
      step
    this.pitch += this.pitchRate * step
    return this
  }
}

export function wheelDrop(lean: { pitch: number }, z: number) {
  return z * Math.sin(lean.pitch)
}
