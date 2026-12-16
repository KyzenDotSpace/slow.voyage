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
    gearTops: [11, 19, 28, 38, 50],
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
  bounce: 13,
  dip: 0.045,
  overRev: 1.03,
  reverseBelow: 3,
  coastingReverse: 7,
  coasting: 0.05,
  settle: 0.3,
  standstill: 0.3,
  lug: { floor: 1.5, stall: 0.8, judder: 9, shake: 0.35, sag: 0.3, wobble: 0.08 },
  braking: { base: 0.25, revs: 1.5, leverage: 2.4 },
  free: { climb: 6, sink: 13, settle: 2.5, reach: 1.05, load: 0.45 },
} as const

export const automaticShift = { lift: 1 }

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
  limited = false
  cutting = false
  lug = 0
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
  }
  engagedRpm(speed: number, gear = this.gear) {
    const top = this.profile.gearTops[Math.max(1, gear) - 1] ?? 1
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
    if (this.shifting > 0) return 0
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
  engineBraking(speed: number) {
    const tops = this.profile.gearTops
    const top = tops[Math.max(1, this.gear) - 1] ?? 1
    const tallest = tops[tops.length - 1] ?? top
    const { base, revs, leverage } = stickShift.braking
    return (
      (base + revs * Math.min(1, this.revs(speed))) * Math.min(leverage, Math.sqrt(tallest / top))
    )
  }
  update(speed: number, throttle: number, dt: number, manual = false, neutral = false) {
    const profile = this.profile
    const slowing = speed < this.previousSpeed - dt * 0.5
    this.previousSpeed = speed
    const drive = clamp(throttle, 0, 1)
    this.shifting = Math.max(0, this.shifting - dt)
    this.clock += dt
    this.demand = Math.max(drive, damp(this.demand, drive, 1 / automaticShift.lift, dt))
    if (manual !== this.manual) {
      this.manual = manual
      if (!manual && this.gear < 0) this.gear = 1
    }
    if (neutral !== this.neutral) {
      this.neutral = neutral
      if (!neutral) this.engage(speed, drive)
    }
    if (this.neutral) {
      this.freeRev(drive, dt)
      return
    }
    if (!manual) {
      if (speed < -0.1) this.gear = 1
      else if (this.shifting === 0) this.selectGear(speed, drive, slowing)
    }
    const first = Math.abs(this.gear) === 1
    const launching = first && Math.abs(speed) < (profile.gearTops[0] ?? 1) * 0.35
    const clutch = launching
      ? profile.idle + (profile.redline - profile.idle) * profile.launch * drive
      : 0
    const engaged = this.engagedRpm(speed)
    this.limited = manual && drive > 0.2 && engaged >= profile.redline * stickShift.limiter
    const ceiling = this.limited
      ? profile.redline *
        (1 - stickShift.dip * (Math.sin(this.clock * stickShift.bounce * Math.PI * 2) > 0 ? 1 : 0))
      : profile.redline
    const { sag, wobble, judder } = stickShift.lug
    const bogged = manual && this.lug > 0 && drive > 0.1
    const floor = bogged
      ? profile.idle *
        (1 - sag * this.lug + wobble * this.lug * Math.sin(this.clock * judder * Math.PI * 2))
      : profile.idle
    const target = Math.min(ceiling, Math.max(floor, engaged, clutch))
    const rate = this.shifting > 0 ? profile.revRate * 0.7 : profile.revRate
    this.rpm = bogged ? target : damp(this.rpm, target, this.limited ? 60 : rate, dt)
    this.cutting = this.limited && target < profile.redline
    const cut = this.cutting ? 0.25 : 1
    this.load = damp(this.load, this.shifting > 0 ? 0 : drive * cut, this.limited ? 60 : 12, dt)
  }
  label(speed: number) {
    if (this.neutral) return 'N'
    if (this.manual) return this.gear < 0 ? 'R' : String(this.gear)
    if (speed < -0.1) return 'R'
    if (speed < 0.1 && this.load < 0.05) return 'N'
    return String(this.gear)
  }
  private freeRev(drive: number, dt: number) {
    const profile = this.profile
    const { climb, sink, settle, reach, load } = stickShift.free
    this.lug = 0
    this.shifting = 0
    this.limited = drive > 0.2 && this.rpm >= profile.redline * stickShift.limiter
    const ceiling = this.limited
      ? profile.redline *
        (1 - stickShift.dip * (Math.sin(this.clock * stickShift.bounce * Math.PI * 2) > 0 ? 1 : 0))
      : profile.redline
    const target = Math.min(
      ceiling,
      profile.idle + (profile.redline * reach - profile.idle) * drive,
    )
    const span = (profile.redline - profile.idle) * profile.revRate
    const eased = damp(this.rpm, target, profile.revRate * settle, dt) - this.rpm
    this.rpm += clamp(eased, (-span / sink) * dt, (span / climb) * dt)
    this.cutting = this.limited && target < profile.redline
    const effort = this.cutting ? 0.25 : target > this.rpm + 150 ? 1 : load
    this.load = damp(this.load, drive * effort, this.limited ? 60 : 12, dt)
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
  private selectGear(speed: number, throttle: number, slowing: boolean) {
    const profile = this.profile
    const engaged = this.engagedRpm(speed)
    const upshiftAt = profile.cruiseShift + (profile.upshift - profile.cruiseShift) * this.demand
    if (this.gear < profile.gearTops.length && engaged > (slowing ? profile.redline : upshiftAt)) {
      this.shift(1)
    } else if (this.gear > 1) {
      const lower = this.engagedRpm(speed, this.gear - 1)
      const kickdown =
        throttle > 0.9 && engaged < profile.upshift * 0.55 && lower < profile.upshift * 0.85
      if (engaged < profile.downshift || kickdown) this.shift(-1)
    }
  }
  private shift(direction: 1 | -1) {
    this.gear += direction
    this.shifting = this.profile.shiftSeconds * (direction > 0 ? 1 : 0.7)
    this.shifts++
  }
}
