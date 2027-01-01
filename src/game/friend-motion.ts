import { type CarState, carFlags } from '../rooms/car-frame'
import type { Shock } from '../rooms/hit-frame'
import { push, velocityOf } from './friend-crash'
import { carry, FriendGuess, fade, guessLaw, resting } from './friend-guess'
import { angleDifference, clamp, type World } from './world'

export const friendMotion = {
  settle: 9,
  snap: 25,
  answer: 0.1,
  forget: 1,
  silence: guessLaw.reach,
} as const

interface Shove {
  shock: Shock
  at: number
  from: readonly [number, number]
  left: number
  since: number
  until: number
  moved: { x: number; s: number; yaw: number }
}

const scaled = ({ x, s, spin }: Shock, share: number): Shock => ({
  x: x * share,
  s: s * share,
  spin: spin * share,
})

export class FriendMotion {
  readonly shown = resting()
  private readonly aim = resting()
  private latest: CarState | null = null
  private shove: Shove | null = null
  private readonly guess: FriendGuess
  private at = 0
  delay = 0
  private fresh = true
  flags = 0
  rpm = 0
  slip = 0

  constructor(world: World | null = null) {
    this.guess = new FriendGuess(world)
  }

  get known() {
    return this.latest !== null
  }

  get away() {
    return (this.flags & carFlags.away) !== 0
  }

  get heard() {
    return this.fresh && this.latest ? this.latest : this.shown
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
    this.slip = state.slip
    this.delay = clamp(now - state.time, 0, guessLaw.reach)
    this.at = state.time
    this.guess.set(state)
    const { shove } = this
    if (!shove) return
    const { shock, from, at } = shove
    const [x, s] = velocityOf(state)
    const size = Math.max(1e-6, shock.x ** 2 + shock.s ** 2)
    const shown = ((x - from[0]) * shock.x + (s - from[1]) * shock.s) / size
    shove.left = Math.min(shove.left, clamp(1 - shown, 0, 1))
    this.ride(shove, now)
    if (state.time > shove.since) {
      const kept = clamp((now - state.time) / Math.max(1e-6, now - shove.since), 0, 1)
      for (const way of ['x', 's', 'yaw'] as const) shove.moved[way] *= kept
      shove.since = state.time
    }
    if (state.time > at + this.delay + friendMotion.answer) this.shove = null
  }

  strike(shock: Shock, now: number) {
    const { shove } = this
    if (shove) {
      this.ride(shove, now)
      const before = scaled(shove.shock, shove.left)
      shove.shock = {
        x: before.x + shock.x,
        s: before.s + shock.s,
        spin: before.spin + shock.spin,
      }
      for (const way of ['x', 's', 'yaw'] as const) shove.moved[way] *= shove.left
      shove.left = 1
    } else
      this.shove = {
        ...{ shock: { ...shock }, at: now, from: velocityOf(this.shown), left: 1 },
        ...{ since: now, until: now, moved: { x: 0, s: 0, yaw: 0 } },
      }
    push(this.shown, shock)
  }

  step(dt: number, now: number) {
    const { latest, shown, aim, guess } = this
    if (!latest) return
    guess.advance(now - this.at)
    this.at = Math.max(now, this.at)
    Object.assign(aim, guess.pose)
    this.shoved(now)
    for (const field of ['speed', 'lateralSpeed', 'yawRate'] as const) shown[field] = aim[field]
    if (this.fresh || Math.hypot(aim.x - shown.x, aim.s - shown.s) > friendMotion.snap) {
      this.fresh = false
      this.rpm = latest.rpm
      Object.assign(shown, aim)
      return
    }
    shown.accel = 0
    carry(shown, dt)
    const share = 1 - Math.exp(-friendMotion.settle * dt)
    this.rpm = latest.rpm ? this.rpm + (latest.rpm - this.rpm) * share : 0
    for (const field of ['x', 's', 'y', 'pitch', 'steering'] as const)
      shown[field] += (aim[field] - shown[field]) * share
    for (const field of ['yaw', 'roll'] as const)
      shown[field] += angleDifference(aim[field], shown[field]) * share
  }

  private ride(shove: Shove, now: number) {
    const seconds = now - shove.until
    if (seconds <= 0) return
    const { shock, moved } = shove
    moved.x += shock.x * seconds
    moved.s += shock.s * seconds
    moved.yaw += shock.spin * seconds
    const [cos, sin] = [Math.cos(this.shown.yaw), Math.sin(this.shown.yaw)]
    const lost = (shock.x * cos + shock.s * sin) * (1 - fade(seconds, guessLaw.slide))
    shock.x -= cos * lost
    shock.s -= sin * lost
    shock.spin *= fade(seconds, guessLaw.turn)
    shove.until = now
  }

  private shoved(now: number) {
    const { shove, latest, aim } = this
    if (!shove || !latest) return
    if (now - shove.at > Math.min(friendMotion.forget, 2 * this.delay + friendMotion.answer)) {
      this.shove = null
      return
    }
    this.ride(shove, now)
    const { moved, left } = shove
    aim.x += moved.x * left
    aim.s += moved.s * left
    aim.yaw += moved.yaw * left
    push(aim, scaled(shove.shock, left))
  }
}
