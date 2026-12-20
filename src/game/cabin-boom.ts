import { Biquad, glide, limit } from './dsp'

const turn = 6.2831853

export const cabinBoom = {
  body: 48,
  resonance: 1.6,
  first: 0.3,
  fourth: 0.12,
  rest: 0.03,
  speedFloor: 1.5,
  whine: { from: 2600, perRpm: 0.38, level: 0.05, low: 110, high: 260, roll: 3 },
}

export function boomFrequency(rpm: number) {
  return (Math.max(0, rpm) / 60) * 2
}

export function boomLevel(load: number, throttle: number) {
  const pull = limit(load, 0, 1)
  return cabinBoom.rest + (1 - cabinBoom.rest) * Math.max(pull, limit(throttle, 0, 1) * 0.5)
}

export function lowGear(rpm: number, speed: number) {
  const pace = Math.abs(speed)
  if (pace < cabinBoom.speedFloor) return 0
  const { low, high, roll } = cabinBoom.whine
  const ratio = Math.max(0, rpm) / pace
  const amount = limit((ratio - low) / (high - low), 0, 1)
  return amount * amount * (3 - 2 * amount) * limit(pace / roll, 0, 1)
}

export function gearWhinePitch(rpm: number) {
  return cabinBoom.whine.from + Math.max(0, rpm) * cabinBoom.whine.perRpm
}

export function gearWhineLevel(rpm: number, speed: number, load: number) {
  return cabinBoom.whine.level * lowGear(rpm, speed) * limit(load, 0, 1)
}

export class CabinBoom {
  rpm = 800
  load = 0
  throttle = 0
  speed = 0
  private body: Biquad
  private whineTone: Biquad
  private crank = 0
  private whinePhase = 0
  private level = 0
  private whineLevel = 0
  private ease: number
  constructor(private rate: number) {
    this.body = new Biquad(rate).lowpass(cabinBoom.body, cabinBoom.resonance)
    this.whineTone = new Biquad(rate).bandpass(4000, 1.4)
    this.ease = glide(0.05, rate)
  }
  render(out: Float32Array, count: number) {
    const firing = boomFrequency(this.rpm)
    const step = firing / 2 / this.rate
    const wantLevel = boomLevel(this.load, this.throttle)
    const wantWhine = gearWhineLevel(this.rpm, this.speed, this.load)
    const whineStep = gearWhinePitch(this.rpm) / this.rate
    const ease = this.ease
    let crank = this.crank
    let whinePhase = this.whinePhase
    let level = this.level
    let whineLevel = this.whineLevel
    for (let i = 0; i < count; i++) {
      crank += step
      if (crank >= 1) crank -= 1
      whinePhase += whineStep
      if (whinePhase >= 1) whinePhase -= 1
      level += (wantLevel - level) * ease
      whineLevel += (wantWhine - whineLevel) * ease
      const angle = crank * turn
      const pulse =
        Math.sin(angle * 2) +
        cabinBoom.first * Math.sin(angle) +
        cabinBoom.fourth * Math.sin(angle * 4)
      const boom = this.body.run(pulse) * level
      const whine =
        whineLevel > 1e-5
          ? this.whineTone.run(
              Math.sin(whinePhase * turn) + 0.3 * Math.sin(whinePhase * turn * 2),
            ) * whineLevel
          : 0
      out[i] = boom + whine
    }
    this.crank = crank
    this.whinePhase = whinePhase
    this.level = level
    this.whineLevel = whineLevel
  }
}
