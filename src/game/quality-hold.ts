export const holdPlan = {
  window: 0.5,
  warmup: 2,
  judge: 2,
  slow: 1 / 55,
  target: 1 / 62,
  strain: 1 / 30,
  softwareSlow: 0.25,
  gpuShare: 0.7,
  paceShift: 8,
  helped: 0.95,
  longestCounted: 0.5,
  calm: 25,
  longestCalm: 200,
  rest: 30,
  ramp: 0.8,
  step: 0.15,
  smallestStep: 0.05,
  largestStep: 0.25,
  raise: 0.1,
  floor: 0.7,
  lowestFloor: 0.5,
  afterUltra: 0.85,
  quantum: 0.05,
  blurPace: 1 / 50,
} as const

export type HoldVerdict = 'lower' | 'raise' | 'revert' | 'strained' | null

export type HoldPhase = 'waiting' | 'judging' | 'checking' | 'trying' | 'resting' | 'settled'

const medianOf = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1] ?? 0
}

export class QualityHold {
  phase: HoldPhase = 'waiting'
  steps = 0
  median = 0
  gpu = 0
  strain = 0
  private grace = 0
  private calm = 0
  private patience: number = holdPlan.calm
  private frames: number[] = []
  private loads: number[] = []
  private paces: number[] = []
  private windowTime = 0
  private judged: { median: number; pace: number; bad: boolean; held: boolean }[] = []
  private judgedTime = 0
  private before = 0
  private beforePace = 0
  private reported = false

  constructor(private slow: number = holdPlan.slow) {}

  begin() {
    if (this.phase !== 'waiting') return
    this.phase = 'judging'
    this.pause(holdPlan.warmup)
  }

  reset(slow: number = this.slow) {
    this.slow = slow
    const started = this.phase !== 'waiting'
    this.phase = 'waiting'
    this.steps = 0
    this.strain = 0
    this.calm = 0
    this.patience = holdPlan.calm
    this.reported = false
    this.clearJudged()
    if (started) this.begin()
  }

  pause(seconds: number) {
    this.grace = Math.max(this.grace, seconds)
    this.clearWindow()
  }

  settle() {
    this.phase = 'settled'
    this.strain = 0
  }

  step(elapsed: number, busy: boolean, capped: boolean, gpu = 0, pace = 0): HoldVerdict {
    if (this.phase === 'waiting' || this.phase === 'settled') return null
    const counted = Math.min(elapsed, holdPlan.longestCounted)
    if (busy) {
      this.clearWindow()
      return null
    }
    if (this.grace > 0) {
      this.grace = Math.max(0, this.grace - counted)
      if (this.grace === 0 && this.phase === 'resting') this.phase = 'judging'
      return null
    }
    this.frames.push(elapsed)
    if (gpu > 0) this.loads.push(gpu)
    this.paces.push(pace)
    this.windowTime += counted
    if (this.windowTime < holdPlan.window) return null
    const median = medianOf(this.frames)
    const windowPace = medianOf(this.paces)
    const load = this.loads.length * 2 >= this.frames.length ? medianOf(this.loads) : 0
    const span = this.windowTime
    this.clearWindow()
    this.median = median
    this.gpu = load
    const slow = median > this.slow && !capped
    const held = slow && load > 0 && load < median * holdPlan.gpuShare
    this.judged.push({
      median,
      pace: windowPace,
      bad: slow && !held,
      held: held && median > holdPlan.strain,
    })
    this.judgedTime += span
    if (this.judgedTime < holdPlan.judge) return null
    return this.judge()
  }

  private judge(): HoldVerdict {
    const half = this.judged.length / 2
    const troubled = this.judged.filter(({ bad }) => bad).length >= half
    const strained = this.judged.filter(({ held }) => held).length >= half
    const typical = medianOf(this.judged.map(({ median }) => median))
    const pace = medianOf(this.judged.map(({ pace }) => pace))
    const span = this.judgedTime
    this.clearJudged()
    this.strain = troubled || strained ? 1 : 0
    const comparable = Math.abs(pace - this.beforePace) <= holdPlan.paceShift
    if (this.phase === 'checking' && comparable && typical > this.before * holdPlan.helped) {
      this.phase = 'resting'
      this.pause(holdPlan.rest)
      return 'revert'
    }
    if (troubled) {
      if (this.phase === 'trying') this.patience = Math.min(holdPlan.longestCalm, this.patience * 2)
      this.before = typical
      this.beforePace = pace
      this.steps++
      this.calm = 0
      this.phase = 'checking'
      this.pause(holdPlan.ramp)
      return 'lower'
    }
    this.phase = 'judging'
    if (strained) {
      this.calm = 0
      if (this.reported) return null
      this.reported = true
      return 'strained'
    }
    this.calm += span
    if (this.calm < this.patience) return null
    this.calm = 0
    this.phase = 'trying'
    this.pause(holdPlan.ramp)
    return 'raise'
  }

  private clearJudged() {
    this.judged = []
    this.judgedTime = 0
    this.clearWindow()
  }

  private clearWindow() {
    this.frames.length = 0
    this.loads.length = 0
    this.paces.length = 0
    this.windowTime = 0
  }
}

export function scaleFloor(ratio: number) {
  return Math.max(holdPlan.lowestFloor, Math.min(holdPlan.floor, 1 / ratio))
}

export function loweredScale(scale: number, median: number, floor: number) {
  const wanted = scale * (1 - Math.sqrt(holdPlan.target / Math.max(median, holdPlan.target)))
  const step = Math.min(holdPlan.largestStep, Math.max(holdPlan.smallestStep, wanted))
  return Math.max(floor, scale - step)
}

export function rampScale(shown: number, target: number, seconds: number) {
  const reach = (seconds / holdPlan.ramp) * holdPlan.largestStep
  return shown > target ? Math.max(target, shown - reach) : Math.min(target, shown + reach)
}

export function quantizedScale(shown: number) {
  const steps = Math.ceil(shown / holdPlan.quantum - 1e-6)
  return Math.min(1, Math.round(steps * holdPlan.quantum * 100) / 100)
}
