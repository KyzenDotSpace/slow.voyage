import { bikes, defaultBike } from './motorcycles'
import type { SupercarModel } from './supercars'
import { clamp, damp, type Settings, type Vehicle } from './world'

export interface EngineProfile {
  idle: number
  redline: number
  cruiseShift: number
  upshift: number
  downshift: number
  gearTops: readonly number[]
  shiftSeconds: number
  launch: number
  revRate: number
  curve?: TorqueCurve
}

export type TorqueCurve = readonly (readonly [revs: number, share: number])[]

export const engineProfiles: Record<Vehicle, EngineProfile> = {
  touring: {
    idle: 780,
    redline: 6500,
    cruiseShift: 2400,
    upshift: 5900,
    downshift: 1250,
    gearTops: [13, 22, 32, 42, 52, 64],
    shiftSeconds: 0.28,
    launch: 0.26,
    revRate: 9,
  },
  roadster: {
    idle: 900,
    redline: 7400,
    cruiseShift: 3000,
    upshift: 7000,
    downshift: 1550,
    gearTops: [15, 25, 35, 45, 56, 68],
    shiftSeconds: 0.18,
    launch: 0.34,
    revRate: 12,
  },
  motorcycle: bikes[defaultBike].profile,
  bus: {
    idle: 620,
    redline: 2500,
    cruiseShift: 1500,
    upshift: 2250,
    downshift: 740,
    gearTops: [5, 9, 14, 20, 28, 38],
    shiftSeconds: 0.55,
    launch: 0.35,
    revRate: 4,
  },
  pickup: {
    idle: 700,
    redline: 4600,
    cruiseShift: 1900,
    upshift: 4100,
    downshift: 950,
    gearTops: [8, 14, 21, 29, 39, 50],
    shiftSeconds: 0.4,
    launch: 0.3,
    revRate: 6,
  },
  hatchback: {
    idle: 850,
    redline: 6800,
    cruiseShift: 2600,
    upshift: 6200,
    downshift: 1300,
    gearTops: [11, 19, 28, 39, 54],
    shiftSeconds: 0.24,
    launch: 0.28,
    revRate: 11,
  },
  supercar: {
    idle: 1000,
    redline: 8800,
    cruiseShift: 3200,
    upshift: 8400,
    downshift: 1700,
    gearTops: [17, 28, 39, 51, 64, 77, 92],
    shiftSeconds: 0.08,
    launch: 0.4,
    revRate: 16,
  },
}

export const supercarProfiles: Record<SupercarModel, EngineProfile> = {
  classic: engineProfiles.supercar,
  grand: {
    idle: 850,
    redline: 7200,
    cruiseShift: 2600,
    upshift: 6800,
    downshift: 1450,
    gearTops: [16, 27, 38, 50, 62, 75, 90],
    shiftSeconds: 0.1,
    launch: 0.36,
    revRate: 13,
  },
  longtail: {
    idle: 1050,
    redline: 8500,
    cruiseShift: 3100,
    upshift: 8100,
    downshift: 1700,
    gearTops: [17, 28, 39, 51, 64, 77, 92],
    shiftSeconds: 0.07,
    launch: 0.4,
    revRate: 17,
  },
  track: {
    idle: 1100,
    redline: 9000,
    cruiseShift: 3400,
    upshift: 8700,
    downshift: 1800,
    gearTops: [16, 27, 38, 50, 62, 75, 89],
    shiftSeconds: 0.06,
    launch: 0.42,
    revRate: 19,
  },
}

export function engineProfileFor(settings: Pick<Settings, 'vehicle' | 'supercarModel' | 'bike'>) {
  if (settings.vehicle === 'motorcycle') return bikes[settings.bike].profile
  return settings.vehicle === 'supercar'
    ? supercarProfiles[settings.supercarModel]
    : engineProfiles[settings.vehicle]
}

export const revLimiter = { band: 0.07, fall: 0.7, rise: 1, launch: 2 }

export const stickShift = {
  curve: [
    [0, 0.3],
    [0.12, 0.45],
    [0.3, 0.76],
    [0.5, 0.96],
    [0.75, 1.08],
    [0.9, 1],
    [1, 0.82],
    [1.02, 0],
  ],
  launch: 0.55,
  limiter: 0.985,
  overRev: 1.03,
  reverseBelow: 3,
  coastingReverse: 7,
  coasting: 0.05,
  settle: 0.3,
  standstill: 0.3,
  lug: { floor: 1.5, stall: 0.8, judder: 9, shake: 0.35, sag: 0.3, wobble: 0.08 },
  stall: {
    below: 0.5,
    after: 0.35,
    pedal: 0.3,
    clutch: 0.2,
    waking: 0.05,
    rolling: 0.5,
    compression: 4,
    fade: 5,
    crank: 0.75,
    crankRevs: 0.28,
    flare: 1.35,
  },
  braking: { base: 0.25, revs: 1.5, leverage: 2.4 },
  free: { climb: 6, sink: 13, settle: 2.5, reach: 1.05, load: 0.45 },
} as const

export const automaticShift = {
  lift: 1,
  gap: { base: 0.06, share: 0.7, least: 0.12, most: 0.25 },
  depth: { base: 1.05, least: 0.45, most: 0.9 },
  phases: { drop: 0.15, hold: 0.45, back: 0.85 },
  jolt: 0.14,
  cut: { start: 0.08, share: 0.4, least: 0.04, most: 0.09 },
  down: { gap: 0.7, depth: 0.45 },
  ceiling: 0.97,
  floor: 0.05,
  fade: 0.85,
  samples: 24,
  reserve: 0.8,
}

const typicalPowers = new WeakMap<EngineProfile, number>()

export function typicalPower(profile: EngineProfile) {
  const known = typicalPowers.get(profile)
  if (known !== undefined) return known
  const tops = profile.gearTops
  const top = profile.upshift / profile.redline
  const { samples } = automaticShift
  let sum = 0
  let count = 0
  for (let gear = 1; gear < tops.length; gear++) {
    const from = (top * (tops[gear - 1] ?? 1)) / (tops[gear] ?? 1)
    for (let step = 0; step <= samples; step++) {
      sum += powerShare(from + ((top - from) * step) / samples, profile.curve)
      count++
    }
  }
  const typical = (count ? sum / count : powerShare(top, profile.curve)) * automaticShift.reserve
  typicalPowers.set(profile, typical)
  return typical
}

export const kickdown = {
  pedal: 0.75,
  below: 0.6,
  lower: 0.85,
  lug: { pedal: 0.5, pull: 0.7, room: 0.85 },
  hold: 0.85,
}

export const coastDrag = { share: 0.55, from: 4, span: 8, slipper: 0.15 }

export function shiftGap(profile: Pick<EngineProfile, 'shiftSeconds'>) {
  const { base, share, least, most } = automaticShift.gap
  return clamp(base + share * profile.shiftSeconds, least, most)
}

export function shiftDepth(profile: Pick<EngineProfile, 'shiftSeconds'>) {
  const { base, least, most } = automaticShift.depth
  return clamp(base - profile.shiftSeconds, least, most)
}

export function shiftTorque(along: number, depth: number) {
  const { drop, hold, back } = automaticShift.phases
  if (along <= 0 || along >= 1) return 1
  const ease = (x: number) => x * x * (3 - 2 * x)
  if (along < drop) return 1 - depth * ease(along / drop)
  if (along < hold) return 1 - depth
  if (along < back) return 1 - depth * (1 - ease((along - hold) / (back - hold)))
  return 1 + automaticShift.jolt * depth * Math.sin((Math.PI * (along - back)) / (1 - back))
}

export function powerShare(revs: number, curve: TorqueCurve = stickShift.curve) {
  return torqueShare(revs, curve) * revs
}

export function torqueShare(revs: number, curve: TorqueCurve = stickShift.curve) {
  if (revs <= 0) return curve[0]?.[1] ?? 0
  for (let index = 1; index < curve.length; index++) {
    const [to, high] = curve[index] ?? [1, 0]
    const [from, low] = curve[index - 1] ?? [0, 0]
    if (revs <= to) return low + ((high - low) * (revs - from)) / (to - from)
  }
  return 0
}

export class Gearbox {
  gear = 1
  rpm: number
  load = 0
  demand = 0
  shifting = 0
  shifts = 0
  manual = false
  neutral = false
  backing = false
  reverseTop = 0
  limited = false
  cutting = false
  lug = 0
  torque = 1
  shiftCut = 0
  summit = Number.POSITIVE_INFINITY
  eagerness = 0
  stalled = false
  cranking = 0
  stalls = 0
  starts = 0
  private stalling = 0
  private gap = 0
  private gapSpan = 0
  private gapDepth = 0
  private rising = false
  private holding = 0
  private clock = 0
  private previousSpeed = 0
  constructor(public profile: EngineProfile) {
    this.rpm = profile.idle
  }
  reset(profile = this.profile) {
    this.profile = profile
    this.gear = 1
    this.rpm = profile.idle
    this.load = 0
    this.demand = 0
    this.shifting = 0
    this.limited = this.cutting = false
    this.neutral = false
    this.lug = 0
    this.holding = 0
    this.previousSpeed = 0
    this.torque = 1
    this.shiftCut = 0
    this.gap = this.gapSpan = this.gapDepth = 0
    this.stalled = false
    this.cranking = this.stalling = 0
  }
  crank() {
    if (!this.stalled || this.cranking > 0) return false
    this.cranking = stickShift.stall.crank
    this.starts++
    return true
  }
  private dead(speed: number, throttle: number, clutched: boolean, dt: number) {
    const { stall } = stickShift
    const gear = Math.abs(this.gear)
    const dragged =
      !this.neutral &&
      !clutched &&
      (throttle > stall.waking || Math.abs(speed) > stall.rolling) &&
      gear >= 2 &&
      this.engagedRpm(speed) < this.profile.idle * stall.below &&
      (gear > 2 || throttle < stall.pedal)
    this.stalling = dragged ? this.stalling + dt : 0
    if (!this.stalled && this.stalling > stall.after) {
      this.stalled = true
      this.stalls++
      this.cranking = 0
    }
    if (!this.stalled) return false
    this.lug = 0
    this.limited = this.cutting = false
    this.shifting = this.gap = 0
    this.load = 0
    if (this.cranking > 0) {
      this.cranking = Math.max(0, this.cranking - dt)
      const churn = 1 + 0.25 * Math.sin(this.clock * 9 * Math.PI * 2)
      this.rpm = this.profile.idle * stall.crankRevs * churn
      if (this.cranking === 0) {
        this.stalled = false
        this.stalling = 0
        this.rpm = this.profile.idle * stall.flare
        return false
      }
      return true
    }
    this.rpm = damp(this.rpm, 0, stall.fade, dt)
    return true
  }
  private top(gear: number) {
    if (gear < 0 && this.reverseTop > 0) return this.reverseTop
    return this.profile.gearTops[Math.max(1, gear) - 1] ?? 1
  }
  engagedRpm(speed: number, gear = this.gear) {
    const top = this.top(gear)
    return (this.profile.redline * Math.abs(speed)) / top
  }
  revs(speed: number) {
    return this.engagedRpm(speed) / this.profile.redline
  }
  request(direction: number, speed: number, throttle = 0) {
    if (!direction) return false
    const tops = this.profile.gearTops
    const coasting = throttle < stickShift.coasting
    const reverseLimit = coasting ? stickShift.coastingReverse : stickShift.reverseBelow
    if (direction > 0) {
      if (this.gear < 0) {
        if (Math.abs(speed) > reverseLimit) return false
        this.gear = 1
      } else if (this.gear < tops.length) this.gear++
      else return false
    } else if (this.gear > 1) {
      if (
        !coasting &&
        this.engagedRpm(speed, this.gear - 1) > this.profile.redline * stickShift.overRev
      )
        return false
      this.gear--
    } else if (this.gear === 1 && Math.abs(speed) <= reverseLimit) this.gear = -1
    else return false
    this.shifting = this.profile.shiftSeconds * (direction > 0 ? 1 : 0.7)
    this.shifts++
    return true
  }
  standby(speed: number, throttle: number, brake: number, dt: number) {
    const still = Math.abs(speed) < stickShift.standstill && this.shifting === 0
    const backward = still && this.gear > 0 && brake > 0.2 && throttle < 0.05
    const forward = still && this.gear < 0 && throttle > 0.2 && brake < 0.05
    this.holding = backward || forward ? this.holding + dt : 0
    if (this.holding < stickShift.settle) return false
    this.holding = 0
    this.gear = backward ? -1 : 1
    this.shifting = this.profile.shiftSeconds * 0.7
    this.shifts++
    return true
  }
  pull(speed: number) {
    this.lug = 0
    if (this.shifting > 0 || this.stalled) return 0
    const revs = this.revs(speed)
    const gear = Math.abs(this.gear)
    const curve = this.profile.curve
    if (gear === 1) return torqueShare(Math.max(revs, stickShift.launch), curve)
    const { floor, stall, judder, shake } = stickShift.lug
    const lowest = (this.profile.idle * floor) / this.profile.redline
    if (revs >= lowest) return torqueShare(revs, curve)
    const bog = revs / lowest
    const slip = stall / (gear - 1) ** 2
    this.lug = 1 - bog
    const stutter = 1 - shake * this.lug * (Math.sin(this.clock * judder * Math.PI * 2) > 0 ? 1 : 0)
    return torqueShare(revs, curve) * (slip + (1 - slip) * bog * bog) * stutter
  }
  multiply(speed: number, gear = this.gear) {
    const tops = this.profile.gearTops
    if (Math.abs(gear) <= 1) return 1
    const curve = this.profile.curve
    const { ceiling, floor, fade } = automaticShift
    const v = Math.abs(speed)
    const base = Math.min(
      typicalPower(this.profile),
      powerShare(clamp(v / (tops[0] ?? 1), floor, ceiling), curve),
    )
    if (base <= 0) return 1
    const revs = this.engagedRpm(speed, gear) / this.profile.redline
    const share = Math.min(1, powerShare(clamp(revs, floor, ceiling), curve) / base)
    const near = clamp((v / Math.max(this.summit, 1) - fade) / (1 - fade), 0, 1)
    return share + (1 - share) * near * near * (3 - 2 * near)
  }
  coasting(speed: number, throttle: number) {
    if (speed <= 0 || throttle > 0) return 0
    const { share, from, span } = coastDrag
    return this.engineBraking(speed) * share * clamp((speed - from) / span, 0, 1)
  }
  trailing(speed: number) {
    if (speed >= 0 || this.gear > 0) return 0
    const { share, from, span } = coastDrag
    return this.engineBraking(speed) * share * clamp((-speed - from / 2) / span, 0, 1)
  }
  engineBraking(speed: number) {
    const tops = this.profile.gearTops
    const top = this.top(this.gear)
    const tallest = tops[tops.length - 1] ?? top
    const { base, revs, leverage } = stickShift.braking
    return (
      (base + revs * Math.min(1, this.revs(speed))) * Math.min(leverage, Math.sqrt(tallest / top))
    )
  }
  update(
    speed: number,
    throttle: number,
    dt: number,
    manual = false,
    neutral = false,
    clutched = false,
  ) {
    const profile = this.profile
    const slowing = speed < this.previousSpeed - dt * 0.5
    this.previousSpeed = speed
    const drive = clamp(throttle, 0, 1)
    this.shifting = Math.max(0, this.shifting - dt)
    this.gap = Math.max(0, this.gap - dt)
    this.clock += dt
    this.demand = Math.max(drive, damp(this.demand, drive, 1 / automaticShift.lift, dt))
    if (manual !== this.manual) {
      this.manual = manual
      if (!manual && this.gear < 0) this.gear = 1
      if (!manual) {
        this.stalled = false
        this.cranking = this.stalling = 0
      }
    }
    if (neutral !== this.neutral) {
      this.neutral = neutral
      if (!neutral) this.engage(speed, drive)
    }
    if (this.neutral || manual) this.gap = 0
    if (manual && this.dead(speed, drive, clutched, dt)) return
    if (this.neutral) {
      this.freeRev(drive, dt)
      this.settleShift()
      return
    }
    if (!manual) {
      if (speed < -0.1 || this.backing) this.select(-1)
      else if (this.gear < 0) this.select(1)
      else if (this.shifting === 0) this.selectGear(speed, drive, slowing)
    }
    this.settleShift()
    const first = Math.abs(this.gear) === 1
    const launching = first && Math.abs(speed) < this.top(this.gear) * 0.35
    const clutch = launching
      ? profile.idle + (profile.redline - profile.idle) * profile.launch * drive
      : 0
    const engaged = this.engagedRpm(speed)
    this.limited =
      manual &&
      drive > 0.2 &&
      (engaged >= profile.redline * stickShift.limiter || this.onLimiter(profile.redline, 1))
    const { sag, wobble, judder } = stickShift.lug
    const bogged = manual && this.lug > 0 && drive > 0.1
    const floor = bogged
      ? profile.idle *
        (1 - sag * this.lug + wobble * this.lug * Math.sin(this.clock * judder * Math.PI * 2))
      : profile.idle
    const wanted = Math.max(floor, engaged, clutch)
    const target = Math.min(profile.redline, wanted)
    const rate = this.shifting > 0 ? profile.revRate * 0.7 : profile.revRate
    if (this.limited) this.bounce(profile.redline, wanted, 1, dt)
    else {
      this.cutting = false
      this.rpm = bogged ? target : damp(this.rpm, target, rate, dt)
    }
    const cut = this.cutting ? 0.25 : 1
    const shifted =
      manual || this.gap <= 0 ? 0 : this.shiftCut > 0 ? 0 : drive * Math.min(1, this.torque)
    this.load = damp(
      this.load,
      this.shifting > 0 ? shifted : drive * cut,
      this.limited ? 60 : 12,
      dt,
    )
  }
  holdLaunch(throttle: number, share: number, dt: number) {
    const profile = this.profile
    this.clock += dt
    this.shifting = this.gap = 0
    this.gear = Math.max(1, this.gear)
    this.lug = 0
    const top = profile.idle + (profile.redline - profile.idle) * share
    const target =
      profile.idle + (top * stickShift.free.reach - profile.idle) * clamp(throttle, 0, 1)
    this.limited =
      throttle > 0.2 &&
      (this.rpm >= top * stickShift.limiter || this.onLimiter(top, revLimiter.launch))
    if (this.limited) this.bounce(top, target, revLimiter.launch, dt)
    else {
      this.cutting = false
      this.rpm = Math.min(top, damp(this.rpm, target, profile.revRate, dt))
    }
    this.load = damp(this.load, throttle * (this.cutting ? 0.25 : 1), 60, dt)
  }
  shown(speed: number) {
    if (this.neutral) return 0
    if (this.manual) return this.gear
    if (speed < -0.1 || this.gear < 0) return -1
    if (speed < 0.1 && this.load < 0.05) return 0
    return this.gear
  }
  label(speed: number) {
    const gear = this.shown(speed)
    return gear < 0 ? 'R' : gear > 0 ? String(gear) : 'N'
  }
  private freeRev(drive: number, dt: number) {
    const profile = this.profile
    const { climb, sink, settle, reach, load } = stickShift.free
    this.lug = 0
    this.shifting = 0
    const wanted = profile.idle + (profile.redline * reach - profile.idle) * drive
    this.limited =
      drive > 0.2 &&
      (this.rpm >= profile.redline * stickShift.limiter || this.onLimiter(profile.redline, 1))
    if (this.limited) this.bounce(profile.redline, wanted, 1, dt)
    else {
      this.cutting = false
      const target = Math.min(profile.redline, wanted)
      const span = (profile.redline - profile.idle) * profile.revRate
      const eased = damp(this.rpm, target, profile.revRate * settle, dt) - this.rpm
      this.rpm += clamp(eased, (-span / sink) * dt, (span / climb) * dt)
    }
    const target = Math.min(profile.redline, wanted)
    const effort = this.cutting ? 0.25 : target > this.rpm + 150 ? 1 : load
    this.load = damp(this.load, drive * effort, this.limited ? 60 : 12, dt)
  }
  private onLimiter(top: number, depth: number) {
    return this.limited && this.rpm >= top * (1 - revLimiter.band * depth) - 1
  }
  private bounce(top: number, wanted: number, depth: number, dt: number) {
    const low = top * (1 - revLimiter.band * depth)
    if (this.cutting) {
      this.rpm = Math.max(low, this.rpm - top * revLimiter.fall * depth * dt)
      if (this.rpm <= low) this.cutting = false
    } else {
      this.rpm = Math.min(top, Math.max(low, wanted), this.rpm + top * revLimiter.rise * depth * dt)
      if (this.rpm >= top) this.cutting = true
    }
  }
  private engage(speed: number, throttle: number) {
    const profile = this.profile
    if (this.gear < 0 && speed < stickShift.reverseBelow) {
      this.gear = this.manual ? -1 : 1
    } else {
      const upshiftAt = profile.cruiseShift + (profile.upshift - profile.cruiseShift) * throttle
      const tops = profile.gearTops.length
      let gear = 1
      while (gear < tops && this.engagedRpm(speed, gear) > upshiftAt) gear++
      this.gear = gear
    }
    this.shifting = profile.shiftSeconds * 0.7
    this.shifts++
  }
  private select(gear: number) {
    if (Math.sign(this.gear) === gear) return
    this.gear = gear
    this.shifts++
  }
  private selectGear(speed: number, throttle: number, slowing: boolean) {
    const profile = this.profile
    const engaged = this.engagedRpm(speed)
    const upshiftAt =
      profile.cruiseShift +
      (profile.upshift - profile.cruiseShift) * Math.max(this.demand, this.eagerness)
    const tops = profile.gearTops.length
    const pull = this.multiply(speed)
    const next = this.multiply(speed, this.gear + 1)
    const pedal = (throttle * pull) / Math.max(next, 0.01)
    const strained =
      engaged < profile.upshift &&
      (pedal > kickdown.pedal * kickdown.hold ||
        (pedal > kickdown.lug.pedal / kickdown.hold && next < kickdown.lug.pull / kickdown.hold))
    if (
      this.gear < tops &&
      engaged > (slowing ? profile.redline : upshiftAt) &&
      (slowing || engaged > profile.redline || !strained)
    ) {
      let leap = 1
      if (engaged > profile.redline)
        while (this.gear + leap < tops && this.engagedRpm(speed, this.gear + leap) > upshiftAt)
          leap++
      this.shift(leap)
    } else if (this.gear > 1) {
      const lower = this.engagedRpm(speed, this.gear - 1)
      const kicking =
        throttle > kickdown.pedal &&
        engaged < profile.upshift * kickdown.below &&
        lower < profile.upshift * kickdown.lower
      const lugging =
        throttle > kickdown.lug.pedal &&
        pull < kickdown.lug.pull &&
        lower < upshiftAt * kickdown.lug.room
      if (engaged < profile.downshift || kicking || lugging) this.shift(-1)
    }
  }
  private shift(direction: number) {
    const { down } = automaticShift
    this.gear += direction
    this.gapSpan = shiftGap(this.profile) * (direction > 0 ? 1 : down.gap)
    this.gapDepth = shiftDepth(this.profile) * (direction > 0 ? 1 : down.depth)
    this.rising = direction > 0
    this.gap = this.gapSpan
    this.shifting = this.gapSpan
    this.shifts++
  }
  private settleShift() {
    if (this.gap <= 0 || this.gapSpan <= 0) {
      this.torque = 1
      this.shiftCut = 0
      return
    }
    const span = this.gapSpan
    const elapsed = span - this.gap
    this.torque = shiftTorque(elapsed / span, this.gapDepth)
    const { start, share, least, most } = automaticShift.cut
    const from = start * span
    this.shiftCut =
      this.rising && elapsed >= from && elapsed < from + clamp(span * share, least, most)
        ? this.gapDepth
        : 0
  }
}
