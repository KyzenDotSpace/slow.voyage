import type { Shock } from '../rooms/hit-frame'
import { clamp } from './world'

export const crashLaw = {
  bounce: 0.15,
  grip: 0.45,
  reach: 14,
  above: 3,
  window: 0.6,
  every: 0.05,
  pressed: { window: 1.3, every: 0.5, hard: 0.9, over: 0.1 },
  least: 0.25,
  most: 70,
} as const

export interface CrashCar {
  x: number
  along: number
  yaw: number
  speed: number
  lateralSpeed: number
  yawRate: number
  halfLength: number
  halfWidth: number
}

type Way = readonly [number, number]

const forwardOf = (yaw: number): Way => [-Math.sin(yaw), Math.cos(yaw)]
const sideOf = (yaw: number): Way => [Math.cos(yaw), Math.sin(yaw)]
const dot = (one: Way, other: Way) => one[0] * other[0] + one[1] * other[1]
const cross = (arm: Way, way: Way) => arm[0] * way[1] - arm[1] * way[0]

export function velocityOf(car: Pick<CrashCar, 'yaw' | 'speed' | 'lateralSpeed'>): Way {
  const forward = forwardOf(car.yaw)
  const side = sideOf(car.yaw)
  return [
    forward[0] * car.speed + side[0] * car.lateralSpeed,
    forward[1] * car.speed + side[1] * car.lateralSpeed,
  ]
}

export function push(
  car: Pick<CrashCar, 'yaw' | 'speed' | 'lateralSpeed' | 'yawRate'>,
  shock: Shock,
) {
  car.speed += dot([shock.x, shock.s], forwardOf(car.yaw))
  car.lateralSpeed += dot([shock.x, shock.s], sideOf(car.yaw))
  car.yawRate += shock.spin
}

export function recoil(shock: Shock, mass: number, otherMass: number): Shock {
  const share = -mass / otherMass
  return { x: shock.x * share, s: shock.s * share, spin: 0 }
}

function corners(car: CrashCar): Way[] {
  const forward = forwardOf(car.yaw)
  const side = sideOf(car.yaw)
  return [-1, 1].flatMap((end) =>
    [-1, 1].map(
      (edge): Way => [
        car.x + forward[0] * end * car.halfLength + side[0] * edge * car.halfWidth,
        car.along + forward[1] * end * car.halfLength + side[1] * edge * car.halfWidth,
      ],
    ),
  )
}

function holds(car: CrashCar, point: Way) {
  const away: Way = [point[0] - car.x, point[1] - car.along]
  const slack = 0.02
  return (
    Math.abs(dot(away, forwardOf(car.yaw))) <= car.halfLength + slack &&
    Math.abs(dot(away, sideOf(car.yaw))) <= car.halfWidth + slack
  )
}

function touching(one: CrashCar, other: CrashCar): Way {
  const shared = [
    ...corners(one).filter((corner) => holds(other, corner)),
    ...corners(other).filter((corner) => holds(one, corner)),
  ]
  if (!shared.length) return [(one.x + other.x) / 2, (one.along + other.along) / 2]
  const total = shared.reduce<Way>((sum, point) => [sum[0] + point[0], sum[1] + point[1]], [0, 0])
  return [total[0] / shared.length, total[1] / shared.length]
}

export function contactBetween(one: CrashCar, other: CrashCar) {
  const apart: Way = [one.x - other.x, one.along - other.along]
  if (Math.hypot(...apart) > crashLaw.reach) return null
  const mine = velocityOf(one)
  const theirs = velocityOf(other)
  const closing: Way = [mine[0] - theirs[0], mine[1] - theirs[1]]
  let depth = 0
  let normal: Way = [0, 0]
  let since = Number.POSITIVE_INFINITY
  for (const axis of [
    forwardOf(one.yaw),
    sideOf(one.yaw),
    forwardOf(other.yaw),
    sideOf(other.yaw),
  ]) {
    const extent = (car: CrashCar) =>
      Math.abs(dot(forwardOf(car.yaw), axis)) * car.halfLength +
      Math.abs(dot(sideOf(car.yaw), axis)) * car.halfWidth
    const separation = dot(apart, axis)
    const overlap = extent(one) + extent(other) - Math.abs(separation)
    if (overlap <= 0) return null
    const sign = separation < 0 ? -1 : 1
    const inward = -dot(closing, axis) * sign
    const entered = overlap / Math.max(0.5, inward)
    if (entered >= since) continue
    since = entered
    depth = overlap
    normal = [axis[0] * sign, axis[1] * sign]
  }
  return { depth, normal, point: touching(one, other) }
}

const inertia = (car: CrashCar, mass: number) =>
  (mass * (4 * car.halfLength ** 2 + 4 * car.halfWidth ** 2)) / 12

export function clash(one: CrashCar, other: CrashCar, mass: number, otherMass: number) {
  const contact = contactBetween(one, other)
  if (!contact) return null
  const { normal, point } = contact
  const arm: Way = [point[0] - one.x, point[1] - one.along]
  const reach: Way = [point[0] - other.x, point[1] - other.along]
  const mine = velocityOf(one)
  const theirs = velocityOf(other)
  const meeting: Way = [
    mine[0] - one.yawRate * arm[1] - theirs[0] + other.yawRate * reach[1],
    mine[1] + one.yawRate * arm[0] - theirs[1] - other.yawRate * reach[0],
  ]
  const approach = -dot(meeting, normal)
  const still: Shock = { x: 0, s: 0, spin: 0 }
  if (approach <= 0) return { ...contact, approach: 0, mine: still, theirs: still }
  const turning = inertia(one, mass)
  const otherTurning = inertia(other, otherMass)
  const ease = (way: Way) =>
    1 / mass +
    1 / otherMass +
    cross(arm, way) ** 2 / turning +
    cross(reach, way) ** 2 / otherTurning
  const blow = ((1 + crashLaw.bounce) * approach) / ease(normal)
  const along: Way = [-normal[1], normal[0]]
  const rub = clamp(-dot(meeting, along) / ease(along), -crashLaw.grip * blow, crashLaw.grip * blow)
  const force: Way = [normal[0] * blow + along[0] * rub, normal[1] * blow + along[1] * rub]
  return {
    ...contact,
    approach,
    mine: { x: force[0] / mass, s: force[1] / mass, spin: cross(arm, force) / turning },
    theirs: {
      x: -force[0] / otherMass,
      s: -force[1] / otherMass,
      spin: -cross(reach, force) / otherTurning,
    },
  }
}

const sum = (shocks: readonly { shock: Shock }[]) =>
  shocks.reduce(
    (total, { shock }) => ({
      x: total.x + shock.x,
      s: total.s + shock.s,
      spin: total.spin + shock.spin,
    }),
    { x: 0, s: 0, spin: 0 },
  )

export class CrashLedger {
  private felt: { at: number; shock: Shock }[] = []
  private told: { at: number; shock: Shock }[] = []
  private owed: Shock = { x: 0, s: 0, spin: 0 }
  private sent = Number.NEGATIVE_INFINITY
  private touched = Number.NEGATIVE_INFINITY

  struck(mine: Shock, theirs: Shock, now: number) {
    this.touched = now
    this.felt.push({ at: now, shock: mine })
    this.owed = sum([{ shock: this.owed }, { shock: theirs }])
  }

  ready(now: number, sparing = false) {
    const size = Math.hypot(this.owed.x, this.owed.s)
    const { least, pressed } = crashLaw
    const light = sparing && size < pressed.hard
    if (light && now - this.touched > pressed.over) this.owed = { x: 0, s: 0, spin: 0 }
    const every = light ? pressed.every : crashLaw.every
    return Math.hypot(this.owed.x, this.owed.s) >= least && now - this.sent >= every
  }

  take(now: number) {
    const { owed } = this
    if (Math.hypot(owed.x, owed.s) < crashLaw.least) return null
    this.sent = now
    this.owed = { x: 0, s: 0, spin: 0 }
    return owed
  }

  hear(shock: Shock, now: number, sparing = false): Shock | null {
    const window = sparing ? crashLaw.pressed.window : crashLaw.window
    const size = Math.hypot(shock.x, shock.s)
    if (!size || size > crashLaw.most) return null
    const recent = ({ at }: { at: number }) => now - at < window
    this.felt = this.felt.filter(recent)
    this.told = this.told.filter(recent)
    this.told.push({ at: now, shock })
    const told = sum(this.told)
    const felt = sum(this.felt)
    const missing = ((told.x - felt.x) * shock.x + (told.s - felt.s) * shock.s) / size
    if (missing < crashLaw.least) return null
    const share = Math.min(1, missing / size)
    const rest = { x: shock.x * share, s: shock.s * share, spin: shock.spin * share }
    this.felt.push({ at: now, shock: rest })
    return rest
  }
}
