export const relay = { period: 0.72, lit: 0.5 }
export const stalk = { engage: 1 / 150, cancel: 1 / 400 }
export const autoSignal = {
  smoothing: 0.45,
  lane: 1.5,
  laneRate: 0.7,
  laneStill: 0.25,
  laneSpeed: 8,
  settle: 0.2,
  linger: 0.6,
  rebound: 2.5,
  cut: 200,
}
export const headlightModes = ['auto', 'off', 'low', 'high'] as const
export type HeadlightMode = (typeof headlightModes)[number]
export const headlightNames: Record<HeadlightMode, string> = {
  auto: 'Automatic headlights',
  off: 'Headlights off',
  low: 'Dipped beam',
  high: 'Main beam',
}
export const highBeam = { intensity: 2, reach: 2.2, glow: 1.5 }

export type Side = -1 | 0 | 1

export interface SignalPose {
  yawRate: number
  speed: number
  drift: number
  bend: number
}

export const crashHazards = { moving: 30 / 3.6, settle: 5 }

export class CrashHazards {
  private crashed = false
  private moving = 0
  private ended = false

  update(crashed: boolean, speed: number, cruising: boolean, dt: number) {
    if (crashed && !this.crashed) {
      this.moving = 0
      this.ended = false
    }
    this.crashed = crashed
    if (!crashed || this.ended) return false
    const pace = Math.abs(speed)
    this.moving = pace > crashHazards.moving ? this.moving + dt : 0
    if (this.moving >= crashHazards.settle || (cruising && pace > crashHazards.moving))
      this.ended = true
    return !this.ended
  }
}

export class Signals {
  stalk: Side = 0
  auto: Side = 0
  hazardSwitch = false
  headlights: HeadlightMode = 'auto'
  flashing = false
  clock = 0
  turning = 0
  private offset: number | null = null
  private anchor = 0
  private sideways = 0
  private shown = false
  private wound = false
  private autoHeld = 0
  private pending: Side = 0
  private lastAuto: Side = 0
  private sinceAuto = Number.POSITIVE_INFINITY
  private autoQuiet = 0
  private requests = new Set<string>()

  reset() {
    this.stalk = this.auto = 0
    this.wound = false
    this.autoHeld = this.autoQuiet = 0
    this.clock = 0
    this.turning = 0
    this.offset = null
    this.sideways = 0
    this.lastAuto = 0
    this.sinceAuto = Number.POSITIVE_INFINITY
  }

  get hazards() {
    return this.hazardSwitch || this.requests.size > 0
  }

  get side(): Side {
    return this.stalk || this.auto
  }

  get lit() {
    return this.clock % relay.period < relay.period * relay.lit
  }

  get blinkers(): readonly [number, number] {
    if (!this.active || !this.lit) return [0, 0]
    if (this.hazards) return [1, 1]
    return this.side > 0 ? [1, 0] : [0, 1]
  }

  get active() {
    return this.hazards || this.side !== 0
  }

  signal(side: -1 | 1) {
    this.stalk = this.stalk === side ? 0 : side
    this.wound = false
    if (this.stalk) this.restart()
  }

  toggleHazards() {
    const was = this.active
    this.hazardSwitch = !this.hazardSwitch
    if (!was && this.active) this.restart()
  }

  requestHazards(source: string, on: boolean) {
    const was = this.active
    if (on) this.requests.add(source)
    else this.requests.delete(source)
    if (!was && this.active) this.restart()
  }

  cycleHeadlights() {
    this.headlights =
      headlightModes[(headlightModes.indexOf(this.headlights) + 1) % headlightModes.length] ??
      'auto'
    return this.headlights
  }

  beam(demand: number) {
    const mode = this.flashing ? 'high' : this.headlights
    const level = mode === 'auto' ? demand : mode === 'off' ? 0 : 1
    return { level, high: mode === 'high' && level > 0 }
  }

  private restart() {
    this.clock = 0
  }

  update(pose: SignalPose, offset: number, assisted: Side | null, dt: number): 'on' | 'off' | null {
    const curvature =
      Math.abs(pose.speed) > 1 && Math.abs(pose.drift) < 0.15
        ? pose.yawRate / Math.abs(pose.speed)
        : 0
    this.turning += (curvature - this.turning) * Math.min(1, dt / autoSignal.smoothing)
    if (this.stalk) {
      const turned = this.turning * this.stalk
      if (turned > stalk.engage) this.wound = true
      else if (this.wound && turned < stalk.cancel) {
        this.stalk = 0
        this.wound = false
      }
    }
    this.autoSide(pose.speed, this.track(offset - pose.bend * autoSignal.cut, dt), assisted, dt)
    if (this.active) this.clock += dt
    else this.clock = 0
    const shown = this.active && this.lit
    if (shown === this.shown) return null
    this.shown = shown
    return shown ? 'on' : 'off'
  }

  private track(offset: number, dt: number): Side {
    if (this.offset === null || dt <= 0 || Math.abs(offset - this.offset) > 2) {
      this.offset = this.anchor = offset
      this.sideways = 0
      return 0
    }
    const rate = (offset - this.offset) / dt
    this.offset = offset
    this.sideways += (rate - this.sideways) * Math.min(1, dt / autoSignal.smoothing)
    if (
      Math.abs(this.sideways) < autoSignal.laneStill ||
      Math.sign(offset - this.anchor) === -Math.sign(this.sideways)
    )
      this.anchor = offset
    const moved = offset - this.anchor
    return Math.abs(moved) > autoSignal.lane &&
      Math.abs(this.sideways) > autoSignal.laneRate &&
      Math.sign(moved) === Math.sign(this.sideways)
      ? (Math.sign(moved) as Side)
      : 0
  }

  private autoSide(speed: number, laneChange: Side, assisted: Side | null, dt: number) {
    if (assisted !== null) {
      this.auto = assisted
      this.autoQuiet = 0
      return
    }
    if (this.auto) {
      this.lastAuto = this.auto
      this.sinceAuto = 0
    } else this.sinceAuto += dt
    const moving = Math.abs(speed) > autoSignal.laneSpeed ? laneChange : 0
    const rebounding = moving === -this.lastAuto && this.sinceAuto < autoSignal.rebound
    const wanted: Side = rebounding ? 0 : moving
    if (wanted && wanted === this.auto) {
      this.autoQuiet = 0
      return
    }
    if (wanted) {
      if (wanted !== this.pending) this.autoHeld = 0
      this.pending = wanted
      this.autoHeld += dt
      if (this.autoHeld > autoSignal.settle) {
        if (!this.active) this.restart()
        this.auto = wanted
        this.autoHeld = 0
        this.autoQuiet = 0
      }
      return
    }
    this.autoHeld = 0
    if (this.auto) {
      this.autoQuiet += dt
      if (this.autoQuiet > autoSignal.linger) {
        this.auto = 0
        this.autoQuiet = 0
      }
    }
  }
}
