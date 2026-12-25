import type { Drivetrain } from './vehicles'
import { clamp } from './world'

export const drift = {
  entrySpeed: 7,
  powerEntry: { rear: 0.16, all: 0.2, front: Number.POSITIVE_INFINITY } satisfies Record<
    Drivetrain,
    number
  >,
  power: { rear: 1, all: 0.8, front: 0 } satisfies Record<Drivetrain, number>,
  looseReach: 0.14,
  nimble: { wheelbase: 2.75, least: 0.4 },
  release: 0.08,
  settle: 0.45,
  slowest: 5,
  throttleSlide: 0.25,
  hold: 0.36,
  holdReach: 0.2,
  throttleReach: 0.14,
  pull: 3,
  most: 1.4,
  response: 14,
  authority: 9,
  lift: 0.1,
  handbrakeReach: 0.25,
  lockedSlide: 0.7,
  reach: 0.3,
  alignShare: 0.92,
  steeringCeiling: 0.62,
}
export const freeDrift = { response: 6, authority: 2 }

export interface DriftPose {
  speed: number
  lateralSpeed: number
  yawRate: number
}

export function bodySlip(pose: Pick<DriftPose, 'speed' | 'lateralSpeed'>) {
  const speed = Math.hypot(pose.speed, pose.lateralSpeed)
  if (speed < 0.5) return 0
  return Math.atan2(pose.lateralSpeed, Math.max(0.5, Math.abs(pose.speed)))
}

export function frontAlignment(pose: DriftPose, frontAxle: number) {
  const forward = Math.max(1, Math.abs(pose.speed))
  return -Math.atan((pose.lateralSpeed - pose.yawRate * frontAxle) / forward)
}

export class Drift {
  active = false
  angle = 0
  rate = 0
  time = 0
  layout: Drivetrain = 'rear'
  loose = 0
  nimble = 1
  private calm = 0

  reset() {
    this.active = false
    this.angle = this.rate = this.time = this.calm = 0
  }

  fit(layout: Drivetrain, wheelbase: number, grip: number) {
    this.layout = layout
    this.nimble = clamp(drift.nimble.wheelbase / wheelbase, drift.nimble.least, 1)
    this.loose = clamp(1 - grip, 0, 1)
    return this
  }

  update(pose: DriftPose, handbrake: boolean, powerSlide: boolean, grounded: boolean, dt: number) {
    const speed = Math.hypot(pose.speed, pose.lateralSpeed)
    const angle = bodySlip(pose)
    this.rate = dt > 0 ? (angle - this.angle) / dt : 0
    this.angle = angle
    const forward = pose.speed > 0
    if (!grounded || !forward || speed < drift.slowest) {
      this.active = false
      this.calm = this.time = 0
      return this.active
    }
    if (!this.active) {
      const pulled = handbrake && speed > drift.entrySpeed
      const powered = powerSlide && Math.abs(this.angle) > drift.powerEntry[this.layout]
      if (pulled || powered) {
        this.active = true
        this.calm = this.time = 0
      }
      return this.active
    }
    this.time += dt
    this.calm = Math.abs(this.angle) < drift.release && !handbrake ? this.calm + dt : 0
    if (this.calm > drift.settle) {
      this.active = false
      this.calm = this.time = 0
    }
    return this.active
  }

  limit(steer: number, throttle: number) {
    const into = clamp(steer * Math.sign(this.angle), -1, 1)
    return (
      (drift.hold +
        drift.holdReach * into +
        drift.throttleReach * clamp(throttle, 0, 1) +
        drift.looseReach * this.loose) *
      this.nimble
    )
  }

  target(steer: number, throttle: number, handbrake: boolean) {
    if (handbrake) return this.limit(steer, throttle) + drift.handbrakeReach
    return throttle > drift.lift ? this.limit(steer, throttle) * drift.power[this.layout] : 0
  }

  balance(
    pose: DriftPose,
    steer: number,
    throttle: number,
    handbrake: boolean,
    dt: number,
    free = false,
  ) {
    if (!this.active) return 0
    const { response, authority } = free ? freeDrift : drift
    const side = Math.sign(this.angle) || 1
    const error = this.target(steer, throttle, handbrake) - Math.abs(this.angle)
    if (handbrake && error > 0) return 0
    const desired = clamp(error * drift.pull, -drift.most, drift.most)
    const push = clamp((desired - this.rate * side) * response, -authority, authority)
    pose.yawRate += side * push * dt
    return Math.abs(push) * dt
  }

  rearGrip(throttle: number) {
    if (!this.active) return 1
    return 1 - drift.throttleSlide * drift.power[this.layout] * clamp(throttle, 0, 1)
  }
}
