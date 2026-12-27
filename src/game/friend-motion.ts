import { type CarState, carFlags } from '../rooms/car-frame'
import { angleDifference } from './world'

export const friendMotion = { reach: 0.4, settle: 9, snap: 25, stale: 1, release: 0.002 } as const

export type FriendPose = Omit<CarState, 'time' | 'flags'>

const poseFields = [
  'x',
  's',
  'y',
  'yaw',
  'pitch',
  'roll',
  'speed',
  'steering',
  'yawRate',
] as const satisfies readonly (keyof FriendPose)[]

function carry(pose: FriendPose, seconds: number) {
  const heading = pose.yaw + (pose.yawRate * seconds) / 2
  const travelled = pose.speed * seconds
  pose.x -= Math.sin(heading) * travelled
  pose.s += Math.cos(heading) * travelled
  pose.y += Math.tan(pose.pitch) * travelled
  pose.yaw += pose.yawRate * seconds
}

const resting = (): FriendPose => ({
  x: 0,
  s: 0,
  y: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  speed: 0,
  steering: 0,
  yawRate: 0,
})

export class FriendMotion {
  readonly shown = resting()
  private readonly aim = resting()
  private latest: CarState | null = null
  private lag = Number.POSITIVE_INFINITY
  private fresh = true
  flags = 0

  get known() {
    return this.latest !== null
  }

  get away() {
    return (this.flags & carFlags.away) !== 0
  }

  receive(state: CarState, now: number) {
    const lag = now - state.time
    this.lag =
      Math.abs(lag - this.lag) > friendMotion.stale
        ? lag
        : Math.min(lag, this.lag + friendMotion.release)
    this.latest = state
    this.flags = state.flags
  }

  step(dt: number, now: number) {
    const { latest, shown, aim } = this
    if (!latest) return
    for (const field of poseFields) aim[field] = latest[field]
    const age = Math.max(0, now - this.lag - latest.time)
    carry(aim, Math.min(age, friendMotion.reach))
    if (age > friendMotion.reach) aim.speed = aim.yawRate = 0
    shown.speed = aim.speed
    shown.yawRate = aim.yawRate
    if (this.fresh || Math.hypot(aim.x - shown.x, aim.s - shown.s) > friendMotion.snap) {
      this.fresh = false
      Object.assign(shown, aim)
      return
    }
    carry(shown, dt)
    const share = 1 - Math.exp(-friendMotion.settle * dt)
    for (const field of ['x', 's', 'y', 'pitch', 'roll', 'steering'] as const)
      shown[field] += (aim[field] - shown[field]) * share
    shown.yaw += angleDifference(aim.yaw, shown.yaw) * share
  }
}
