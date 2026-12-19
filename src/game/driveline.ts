import { clamp, type Vehicle } from './world'

export const driveline = {
  drive: 0.15,
  slack: 0.04,
  smoothing: 0.05,
  hold: 0.5,
  calm: 3,
  span: 14,
  least: 0.06,
  frequency: 4.2,
  decay: 0.17,
  surge: 1.6,
  gearFall: 0.4,
  manual: 1,
  automatic: 0.55,
  body: {
    touring: 1,
    hatchback: 0.9,
    roadster: 0.85,
    supercar: 0.7,
    pickup: 1.45,
    motorcycle: 0.8,
    bus: 1.7,
  } satisfies Record<Vehicle, number>,
}

export interface Lash {
  load: number
  throttle: number
  gear: number
  manual: boolean
  vehicle: Vehicle
  feathered: boolean
}

export class Driveline {
  shunts = 0
  force = 0
  surge = 0
  private driving: boolean | null = null
  private pedal = Number.NaN
  private rate = 0
  private jab = 0
  private age = Number.POSITIVE_INFINITY

  reset() {
    this.shunts = 0
    this.force = this.surge = this.rate = this.jab = 0
    this.driving = null
    this.pedal = Number.NaN
    this.age = Number.POSITIVE_INFINITY
  }

  update(lash: Lash, dt: number) {
    if (dt <= 0) return this
    const moved = Number.isNaN(this.pedal) ? 0 : (lash.throttle - this.pedal) / dt
    this.pedal = lash.throttle
    this.rate += (moved - this.rate) * Math.min(1, dt / driveline.smoothing)
    this.jab = lash.feathered
      ? 0
      : Math.max(this.jab * Math.exp(-dt / driveline.hold), Math.abs(this.rate))
    const driving =
      lash.load > driveline.drive ? true : lash.load < driveline.slack ? false : this.driving
    if (driving !== null && driving !== this.driving) {
      const settled = this.driving !== null
      this.driving = driving
      const strength =
        clamp((this.jab - driveline.calm) / driveline.span, 0, 1) *
        shuntShare(lash.gear, lash.manual, lash.vehicle)
      if (settled && strength > driveline.least) {
        this.shunts++
        this.force = strength
        this.age = 0
        this.jab = 0
      }
    }
    this.age += dt
    this.surge = Number.isFinite(this.age)
      ? this.force *
        driveline.surge *
        Math.exp(-this.age / driveline.decay) *
        Math.sin(2 * Math.PI * driveline.frequency * this.age) *
        (this.driving ? 1 : -1)
      : 0
    return this
  }
}

export function shuntShare(gear: number, manual: boolean, vehicle: Vehicle) {
  const low = 1 / (1 + driveline.gearFall * Math.max(0, Math.abs(gear) - 1))
  return low * (manual ? driveline.manual : driveline.automatic) * driveline.body[vehicle]
}
