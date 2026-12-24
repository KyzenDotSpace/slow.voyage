import type { CarPhysics } from './physics'
import { angleDifference, clamp } from './world'

export const flowLayout = {
  refill: 1.5,
  rise: 1 / 10,
  pace: [0.6, 0.9],
  slowest: 8,
  slow: 1 / 8,
  hardBrake: 0.6,
  braking: 0.3,
  offroad: 0.4,
  scrape: 0.8,
  impact: 5,
  jolt: 0.15,
} as const

export type FlowPose = Pick<CarPhysics, 'speed' | 'impact' | 'scrape' | 'offroad'>

export class Flow {
  level = 0
  private heading = Number.NaN

  get refill() {
    return 1 + flowLayout.refill * this.level
  }

  reset() {
    this.level = 0
    this.heading = Number.NaN
  }

  update(pose: FlowPose, braking: number, heading: number, lateralLimit: number, dt: number) {
    const turned = Math.abs(angleDifference(heading, this.heading)) || 0
    this.heading = heading
    const loss =
      (pose.impact > flowLayout.jolt ? flowLayout.impact * pose.impact : 0) +
      (pose.scrape > 0 ? flowLayout.scrape : 0) +
      (pose.offroad ? flowLayout.offroad : 0) +
      (braking > flowLayout.hardBrake ? flowLayout.braking : 0) +
      (pose.speed < flowLayout.slowest ? flowLayout.slow : 0)
    this.level = clamp(
      this.level + (loss > 0 ? -loss * dt : this.gain(pose.speed, turned, lateralLimit, dt)),
      0,
      1,
    )
  }

  private gain(speed: number, turned: number, lateralLimit: number, dt: number) {
    const [from, full] = flowLayout.pace
    const pace = Math.sqrt((speed * turned) / (dt * lateralLimit))
    return flowLayout.rise * clamp((pace - from) / (full - from), 0, 1) * dt
  }
}
