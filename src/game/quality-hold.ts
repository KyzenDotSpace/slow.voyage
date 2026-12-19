export const holdPlan = {
  window: 0.5,
  warmup: 3,
  judge: 4,
  slow: 1 / 40,
  strain: 1 / 30,
  softwareSlow: 0.25,
  gpuShare: 0.7,
  trouble: 10,
  spacing: 20,
  helped: 0.92,
  longestCounted: 0.5,
  ramp: 1.5,
  step: 0.15,
  floor: 0.7,
  quantum: 0.05,
  blurPace: 1 / 50,
} as const

export type HoldVerdict = 'lower' | 'strained' | null

export type HoldPhase = 'waiting' | 'judging' | 'checking' | 'holding' | 'settled'

const medianOf = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1] ?? 0
}

export class QualityHold {
  phase: HoldPhase = 'waiting'
  trouble = 0
  steps = 0
  median = 0
  gpu = 0
  private grace = 0
  private sinceStep: number = holdPlan.spacing
  private frames: number[] = []
  private loads: number[] = []
  private windowTime = 0
  private judged: number[] = []
  private judgedTime = 0
  private before = 0
  private strained = 0

  constructor(private slow: number = holdPlan.slow) {}

  get strain() {
    return this.trouble / holdPlan.trouble
  }

  begin() {
    if (this.phase !== 'waiting') return
    this.phase = 'judging'
    this.pause(holdPlan.warmup)
  }

  reset(slow: number = this.slow) {
    this.slow = slow
    const started = this.phase !== 'waiting'
    this.phase = 'waiting'
    this.trouble = 0
    this.steps = 0
    this.sinceStep = holdPlan.spacing
    this.judged = []
    this.judgedTime = 0
    this.strained = 0
    this.clearWindow()
    if (started) this.begin()
  }

  pause(seconds: number) {
    this.grace = Math.max(this.grace, seconds)
    this.clearWindow()
  }

  settle() {
    this.phase = 'settled'
    this.trouble = 0
  }

  step(elapsed: number, busy: boolean, capped: boolean, gpu = 0): HoldVerdict {
    if (this.phase === 'waiting' || this.phase === 'settled') return null
    const counted = Math.min(elapsed, holdPlan.longestCounted)
    if (busy) {
      this.clearWindow()
      return null
    }
    if (this.grace > 0) {
      this.grace = Math.max(0, this.grace - counted)
      return null
    }
    this.sinceStep += counted
    this.frames.push(elapsed)
    if (gpu > 0) this.loads.push(gpu)
    this.windowTime += counted
    if (this.windowTime < holdPlan.window) return null
    const median = medianOf(this.frames)
    const load = this.loads.length * 2 >= this.frames.length ? medianOf(this.loads) : 0
    const span = this.windowTime
    this.clearWindow()
    this.median = median
    this.gpu = load
    const cpuBound = load > 0 && load < median * holdPlan.gpuShare
    const bad = median > this.slow && !capped && !cpuBound
    if (this.phase === 'holding') {
      this.trouble = bad ? this.trouble + span : Math.max(0, this.trouble - span)
      if (this.trouble < holdPlan.trouble || this.sinceStep < holdPlan.spacing) return null
      return this.lower(median)
    }
    this.judged.push(bad ? median : -median)
    if (cpuBound && median > holdPlan.strain) this.strained++
    this.judgedTime += span
    if (this.judgedTime < holdPlan.judge) return null
    const troubled = this.judged.filter((value) => value > 0).length * 2 >= this.judged.length
    const typical = medianOf(this.judged.map(Math.abs))
    const strained = this.strained * 2 >= this.judged.length
    this.judged = []
    this.judgedTime = 0
    this.strained = 0
    if (this.phase === 'checking' && typical > this.before * holdPlan.helped) {
      this.settle()
      return null
    }
    if (troubled && this.phase === 'judging') return this.lower(typical)
    const judging = this.phase === 'judging'
    this.phase = 'holding'
    this.trouble = 0
    return judging && strained ? 'strained' : null
  }

  private lower(median: number): 'lower' {
    this.before = median
    this.steps++
    this.trouble = 0
    this.sinceStep = 0
    this.phase = 'checking'
    this.pause(holdPlan.ramp + 1)
    return 'lower'
  }

  private clearWindow() {
    this.frames.length = 0
    this.loads.length = 0
    this.windowTime = 0
  }
}

export function rampScale(shown: number, target: number, seconds: number) {
  if (shown <= target) return target
  return Math.max(target, shown - (seconds / holdPlan.ramp) * holdPlan.step)
}

export function quantizedScale(shown: number) {
  const steps = Math.ceil(shown / holdPlan.quantum - 1e-6)
  return Math.min(1, Math.round(steps * holdPlan.quantum * 100) / 100)
}
