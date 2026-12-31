import { type CarState, carFlags } from '../rooms/car-frame'
import type { Shock } from '../rooms/hit-frame'
import { push, velocityOf } from './friend-crash'
import { tumble } from './rollover'
import { angleDifference, clamp } from './world'

export const friendMotion = {
  reach: 0.6,
  settle: 9,
  snap: 25,
  answer: 0.1,
  forget: 1,
  silence: 1.5,
} as const

export type FriendPose = Omit<CarState, 'time' | 'flags' | 'rpm' | 'slip'>

const poseFields = [
  'x',
  's',
  'y',
  'yaw',
  'pitch',
  'roll',
  'speed',
  'accel',
  'lateralSpeed',
  'steering',
  'yawRate',
] as const satisfies readonly (keyof FriendPose)[]

function carry(pose: FriendPose, seconds: number) {
  const { speed, accel } = pose
  const slowing = speed * accel < 0
  const pulled = slowing ? Math.min(seconds, -speed / accel) : seconds
  const heading = pose.yaw + (pose.yawRate * seconds) / 2
  const travelled = speed * pulled + (accel * pulled * pulled) / 2
  const slid = pose.lateralSpeed * seconds
  pose.x += Math.cos(heading) * slid - Math.sin(heading) * travelled
  pose.s += Math.cos(heading) * travelled + Math.sin(heading) * slid
  if (Math.max(Math.abs(pose.pitch), Math.abs(pose.roll)) < tumble.level)
    pose.y += Math.tan(pose.pitch) * travelled
  pose.yaw += pose.yawRate * seconds
  pose.speed = speed + accel * pulled
}

const resting = () => Object.fromEntries(poseFields.map((field) => [field, 0])) as FriendPose

interface Shove {
  shock: Shock
  at: number
  from: readonly [number, number]
  left: number
}

export class FriendMotion {
  readonly shown = resting()
  private readonly aim = resting()
  private latest: CarState | null = null
  private shove: Shove | null = null
  private delay = 0
  private fresh = true
  flags = 0
  rpm = 0
  slip = 0

  get known() {
    return this.latest !== null
  }

  get away() {
    return (this.flags & carFlags.away) !== 0
  }

  silent(now: number) {
    return this.latest !== null && now - this.latest.time > friendMotion.silence
  }

  forget() {
    this.latest = this.shove = null
    this.fresh = true
  }

  receive(state: CarState, now: number) {
    if (this.silent(now)) this.fresh = true
    this.latest = state
    this.flags = state.flags
    this.rpm = state.rpm
    this.slip = state.slip
    this.delay = clamp(now - state.time, 0, friendMotion.reach)
    const { shove } = this
    if (!shove) return
    const { shock, from, at } = shove
    const [x, s] = velocityOf(state)
    const shown =
      ((x - from[0]) * shock.x + (s - from[1]) * shock.s) / (shock.x ** 2 + shock.s ** 2)
    shove.left = Math.min(shove.left, clamp(1 - shown, 0, 1))
    if (state.time > at + this.delay + friendMotion.answer) this.shove = null
  }

  strike(shock: Shock, now: number) {
    const { shove } = this
    if (shove) {
      shove.shock = {
        x: shove.shock.x * shove.left + shock.x,
        s: shove.shock.s * shove.left + shock.s,
        spin: shove.shock.spin * shove.left + shock.spin,
      }
      shove.left = 1
    } else this.shove = { shock, at: now, from: velocityOf(this.shown), left: 1 }
    push(this.shown, shock)
  }

  step(dt: number, now: number) {
    const { latest, shown, aim } = this
    if (!latest) return
    for (const field of poseFields) aim[field] = latest[field]
    const age = Math.max(0, now - latest.time)
    carry(aim, Math.min(age, friendMotion.reach))
    if (age > friendMotion.reach) aim.speed = aim.lateralSpeed = aim.yawRate = aim.accel = 0
    this.shoved(now)
    for (const field of ['speed', 'lateralSpeed', 'yawRate'] as const) shown[field] = aim[field]
    if (this.fresh || Math.hypot(aim.x - shown.x, aim.s - shown.s) > friendMotion.snap) {
      this.fresh = false
      Object.assign(shown, aim)
      return
    }
    shown.accel = 0
    carry(shown, dt)
    const share = 1 - Math.exp(-friendMotion.settle * dt)
    for (const field of ['x', 's', 'y', 'pitch', 'steering'] as const)
      shown[field] += (aim[field] - shown[field]) * share
    for (const field of ['yaw', 'roll'] as const)
      shown[field] += angleDifference(aim[field], shown[field]) * share
  }

  private shoved(now: number) {
    const { shove, latest, aim } = this
    if (!shove || !latest) return
    if (now - shove.at > friendMotion.forget) {
      this.shove = null
      return
    }
    const seconds = Math.max(0, now - Math.max(shove.at, latest.time))
    const shock = {
      x: shove.shock.x * shove.left,
      s: shove.shock.s * shove.left,
      spin: shove.shock.spin * shove.left,
    }
    aim.x += shock.x * seconds
    aim.s += shock.s * seconds
    aim.yaw += (shock.spin * seconds) / 2
    push(aim, shock)
  }
}
