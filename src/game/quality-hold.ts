export const holdPlan = {
  window: 0.5,
  warmup: 2,
  opening: 1.5,
  forgive: 12,
  mending: 0.5,
  proof: 3,
  easing: 0.88,
  easingLimit: 4,
  marginal: 1.15,
  marginalWait: 3,
  slow: 1 / 55,
  target: 1 / 62,
  dropped: 1.02,
  spike: 2.5,
  strain: 1 / 32,
  strict: 1 / 58,
  foreign: 1.1,
  sudden: 1.25,
  hopeless: 1 / 40,
  highShare: 0.6,
  waitShare: 0.5,
  probes: 5,
  probeCap: 250,
  softwareSlow: 0.25,
  gpuShare: 0.7,
  gpuWait: 1.08,
  overlap: 1.1,
  overlaps: 2,
  paceShift: 8,
  helped: 0.95,
  longestCounted: 0.5,
  quickFrame: 0.022,
  quickFrames: 8,
  oddFrame: 0.05,
  oddMargin: 0.005,
  evidence: 5,
  calm: 25,
  longestCalm: 200,
  watch: 12,
  failed: 1.5,
  room: 0.85,
  rest: 30,
  tries: 2,
  relief: 30,
  trusted: 10,
  trustedRelief: 60,
  garage: 3,
  ramp: 0.8,
  fixedShare: 0.15,
  smallestStep: 0.05,
  gentleStep: 0.1,
  largestStep: 0.25,
  step: 0.15,
  raise: 0.1,
  floor: 0.7,
  lowestFloor: 0.5,
  afterUltra: 0.85,
  quantum: 0.05,
  blurPace: 1 / 50,
} as const

export type HoldVerdict = 'lower' | 'raise' | 'revert' | 'relief' | 'strained' | 'calm' | null

export type Level = 'ultra' | 'high' | 'plain' | 'low'

export interface Stage {
  readonly level: Level
  readonly qualityChosen: boolean
  strained(driven: boolean): Level | null
  show(level: Level, lasting: boolean): void
}

const lighter: Record<Level, Level | null> = {
  ultra: 'high',
  high: 'plain',
  plain: null,
  low: null,
}

export type HoldPhase = 'waiting' | 'judging' | 'checking' | 'trying' | 'resting' | 'settled'

interface Stretch {
  cost: number
  load: number
  pace: number
}

const medianOf = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1] ?? 0
}

const evenOf = (values: number[], median: number) => {
  let sum = 0
  let count = 0
  for (const value of values)
    if (value <= median * holdPlan.spike) {
      sum += value
      count++
    }
  return count ? sum / count : median
}

export class QualityHold {
  phase: HoldPhase = 'waiting'
  scale = 1
  floor: number = holdPlan.floor
  ladder: readonly number[] | null = null
  steps = 0
  median = 0
  gpu = 0
  strain = 0
  private quick = 0
  private finer = 0
  private overlaps = 0
  private capped = false
  private expected = 0
  private known = 0
  private grace = 0
  private frames: number[] = []
  private loads: number[] = []
  private paces: number[] = []
  private windowTime = 0
  private recent: Stretch[] = []
  private before: Stretch = { cost: 0, load: 0, pace: 0 }
  private beforeScale = 1
  private bad = 0
  private wasBad = false
  private returning = false
  private held = 0
  private short = 0
  private proven = 0
  private calm = 0
  private told = 0
  private patience: number = holdPlan.calm
  private peakLoad = 0
  private peakCost = 0
  private watched = 0
  private missed = 0
  private raised = false
  private stride: number = holdPlan.raise
  private hopeful = false
  private spare = true
  private gentle = false
  private trusted = false
  private failures = 0
  private rested = 0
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
    this.scale = this.beforeScale = 1
    this.steps = 0
    this.strain = this.known = 0
    this.patience = holdPlan.calm
    this.raised = this.hopeful = this.reported = false
    this.unpromised()
    this.forget()
    if (started) this.begin()
  }

  fit(level: Level, chosen: boolean, ratio: number) {
    this.floor = level === 'ultra' && !chosen ? holdPlan.floor : quantizedScale(scaleFloor(ratio))
  }

  open(stage: Stage, probed: Probed) {
    const quality = stage.level === 'ultra' ? 'ultra' : 'high'
    const { ease, plain, weak, expected, processor } = startVerdict(quality, probed)
    this.expect(expected, this.floor, processor)
    if (ease) stage.show('high', !weak)
    const easier = weak ? stage.strained(false) : null
    if (easier) stage.show(easier, false)
    if (plain && stage.level === 'high') stage.show('plain', true)
  }

  answer(verdict: HoldVerdict, stage: Stage) {
    if (verdict === 'relief' && this.ladder) return this.settle()
    if (stage.qualityChosen) return
    const relief = verdict === 'relief'
    const spent = relief && stage.level === 'plain' && this.median > holdPlan.hopeless
    const next =
      verdict === 'strained' || spent ? stage.strained(true) : relief ? lighter[stage.level] : null
    if (!next) return
    stage.show(next, relief && !spent)
    this.eased(Math.max(this.scale, holdPlan.afterUltra))
  }

  expect(seconds: number, scale: number, processor = 0) {
    this.expected = seconds / costShare(scale)
    this.known = Math.max(processor, (seconds - processor) / costShare(scale))
    this.spare = seconds === 0
  }

  rejudge() {
    this.unpromised()
    if (this.phase === 'waiting' || this.phase === 'settled') return
    this.hopeful = this.scale < 1
    this.raised = false
    this.forget()
    this.pause(holdPlan.warmup)
  }

  eased(scale: number) {
    this.scale = this.beforeScale = scale
    this.rejudge()
    this.spare = this.hopeful = false
  }

  pause(seconds: number) {
    this.wait(seconds)
    this.bad = 0
    this.recent.length = 0
  }

  settle() {
    this.phase = 'settled'
    this.strain = 0
  }

  step(elapsed: number, busy: boolean, capped: boolean, gpu = 0, pace = 0): HoldVerdict {
    this.measureDisplay(elapsed, capped)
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
    this.frames.push(elapsed)
    if (gpu > 0 && this.timed) this.loads.push(gpu)
    this.paces.push(pace)
    this.windowTime += counted
    if (this.windowTime < holdPlan.window) return null
    const median = medianOf(this.frames)
    const cost = evenOf(this.frames, median)
    const load = this.checkedLoad(cost)
    const span = this.windowTime
    const stretch = { cost, load, pace: medianOf(this.paces) }
    this.clearWindow()
    this.median = median
    this.gpu = load
    const real = !this.fixed || this.known > holdPlan.strain || this.quick >= holdPlan.quickFrames
    const late = real && (median > this.slow || cost > this.slow * holdPlan.dropped)
    return this.judge(stretch, span, late)
  }

  private judge(stretch: Stretch, span: number, late: boolean): HoldVerdict {
    const { cost, load } = stretch
    this.rested = Math.max(0, this.rested - span)
    const stuck = this.failures >= holdPlan.tries || (this.phase === 'resting' && this.rested > 0)
    const held = late && ((load > 0 && load < cost * holdPlan.gpuShare) || stuck)
    const bad = late && !held
    const drain = (total: number, grows: boolean, share = 1) =>
      Math.max(0, total + (grows ? span : -span * share))
    if (bad && !this.wasBad) this.returning = this.bad > 0
    this.wasBad = bad
    this.bad = drain(this.bad, bad, holdPlan.mending)
    if (this.fixed) {
      if (this.phase !== 'checking' && (held || (bad && this.atFloor))) this.trustDisplay()
    } else {
      this.held = drain(this.held, held && !this.ladder && cost > holdPlan.strain)
      this.short = drain(this.short, bad && this.atFloor)
    }
    this.strain = !this.fixed && (this.bad >= 1 || this.held >= 1) ? 1 : 0
    this.recent.push(stretch)
    if (this.recent.length * holdPlan.window > holdPlan.opening) this.recent.shift()
    if (late) {
      this.calm = Math.max(0, this.calm - span * 4)
      this.told = 0
    } else {
      this.proven += span
      if (this.proven >= holdPlan.proof) this.gentle = false
      if (this.proven >= holdPlan.trusted) {
        this.trusted = true
        this.failures = 0
      }
      this.calm += span
      this.told += span
      this.peakLoad = Math.max(this.peakLoad, load)
      this.peakCost = Math.max(this.peakCost, cost)
    }
    if (this.calm === 0) this.peakLoad = this.peakCost = 0
    if (this.phase === 'resting' && this.rested === 0) this.phase = 'judging'
    if (this.phase === 'checking') {
      if (this.recent.length * holdPlan.window < holdPlan.opening) return null
      this.phase = 'judging'
      if (late && this.useless(held)) return this.giveUp()
    }
    if (this.phase === 'trying') {
      this.watched += span
      const heavy = !this.fixed && cost > Math.min(this.slow, holdPlan.strict)
      this.missed = drain(this.missed, heavy)
      if (this.missed >= holdPlan.failed) return this.takeBack()
      if (this.watched >= holdPlan.watch) this.phase = 'judging'
      return null
    }
    const relief = this.trusted ? holdPlan.trustedRelief : holdPlan.relief
    if (this.short >= relief) {
      this.short = 0
      if (this.ladder || cost <= holdPlan.strain || this.reported) return 'relief'
      this.reported = true
      return 'strained'
    }
    if (bad && !this.atFloor && this.tired()) return this.lower()
    if (this.held >= relief && !this.reported) {
      this.reported = true
      return 'strained'
    }
    if (late) return null
    if (this.calm >= this.patience) {
      if (this.roomToRaise()) return this.raise()
      if (!this.hopeful || this.calm >= this.patience * 2) this.unwind()
    }
    if (this.told < holdPlan.calm) return null
    this.told = 0
    return 'calm'
  }

  private get fixed() {
    return this.capped && this.finer <= holdPlan.evidence
  }

  private measureDisplay(elapsed: number, capped: boolean) {
    this.capped = capped
    const quick = elapsed < holdPlan.quickFrame
    const odd = Math.abs(elapsed - holdPlan.oddFrame) < holdPlan.oddMargin
    if (quick) this.quick++
    this.finer = Math.max(0, this.finer - elapsed)
    if (quick || odd) this.finer = Math.min(this.finer, holdPlan.evidence) + holdPlan.evidence
  }

  private get timed() {
    return this.overlaps < holdPlan.overlaps
  }

  private checkedLoad(cost: number) {
    const load = this.loads.length * 2 >= this.frames.length ? medianOf(this.loads) : 0
    if (!this.timed) return 0
    this.overlaps = load > cost * holdPlan.overlap ? this.overlaps + 1 : 0
    if (this.timed) return load
    for (const stretch of this.recent) stretch.load = 0
    this.before.load = this.peakLoad = 0
    return 0
  }

  private trustDisplay() {
    this.quick = this.known = 0
  }

  private unpromised() {
    this.expected = 0
    this.spare = true
  }

  private get atFloor() {
    return this.scale <= (this.ladder?.at(-1) ?? this.floor) + 0.001
  }

  private get surprised() {
    return (
      this.proven >= holdPlan.proof ||
      (this.expected > 0 &&
        this.typical().cost > this.expected * costShare(this.scale) * holdPlan.foreign)
    )
  }

  private tired() {
    if (this.surprised) return this.bad >= holdPlan.forgive
    if (this.bad < holdPlan.opening) return false
    const first = this.recent[0]?.cost ?? 0
    const last = this.recent.at(-1)?.cost ?? 0
    if (last < this.slow * holdPlan.marginal) return this.bad >= holdPlan.marginalWait
    return last > first * holdPlan.easing || this.bad >= holdPlan.easingLimit
  }

  private typical(): Stretch {
    return {
      cost: medianOf(this.recent.map(({ cost }) => cost)),
      load: medianOf(this.recent.map(({ load }) => load)),
      pace: medianOf(this.recent.map(({ pace }) => pace)),
    }
  }

  private useless(held: boolean) {
    const now = this.typical()
    const { before } = this
    if (Math.abs(now.pace - before.pace) > holdPlan.paceShift) return false
    if (!held && now.load > 0 && before.load > 0) return now.load > before.load * holdPlan.helped
    return now.cost > before.cost * holdPlan.helped
  }

  private lower(): HoldVerdict {
    if (this.surprised) {
      this.gentle = !this.returning
      this.hopeful = !this.raised && this.typical().cost > this.slow * holdPlan.sudden
    } else if (this.spare) this.hopeful = true
    this.before = this.typical()
    this.beforeScale = this.scale
    const { cost, load } = this.before
    const spent = load > holdPlan.target ? Math.min(cost, load * holdPlan.gpuWait) : cost
    const next = this.ladder
      ? this.ladder.find((scale) => scale < this.scale - 0.001)
      : this.gentle
        ? Math.max(this.scale - holdPlan.gentleStep, loweredScale(this.scale, spent, this.floor))
        : fittingScale(this.scale, spent, this.floor)
    this.scale = next ?? this.scale
    this.steps++
    if (this.raised) this.patience = Math.min(holdPlan.longestCalm, this.patience * 2)
    this.raised = false
    this.proven = this.expected = 0
    this.phase = 'checking'
    this.moved()
    return 'lower'
  }

  private giveUp(): HoldVerdict {
    if (this.fixed) this.trustDisplay()
    this.hopeful = false
    this.scale = this.beforeScale
    this.failures++
    this.phase = 'resting'
    this.rested = holdPlan.rest
    this.moved()
    return 'revert'
  }

  private roomToRaise() {
    if (this.ladder || this.scale >= 1) return false
    const { target, room } = holdPlan
    const seen = this.peakLoad || (this.peakCost < target * room ? this.peakCost : 0)
    if (seen === 0) {
      this.stride = holdPlan.raise
      return this.hopeful && this.calm >= this.patience * (this.raised ? 1 : 2)
    }
    const fits = (step: number) =>
      (seen * costShare(Math.min(1, this.scale + step))) / costShare(this.scale) <= target
    this.stride = holdPlan.smallestStep
    while (this.stride < holdPlan.largestStep && fits(this.stride + holdPlan.smallestStep))
      this.stride += holdPlan.smallestStep
    return fits(this.stride)
  }

  private raise(): HoldVerdict {
    this.beforeScale = this.scale
    this.scale = Math.min(1, this.scale + this.stride)
    this.raised = true
    this.watched = this.missed = 0
    this.phase = 'trying'
    this.moved()
    return 'raise'
  }

  private takeBack(): HoldVerdict {
    this.scale = this.beforeScale
    this.hopeful = this.raised = this.spare = false
    this.patience = Math.min(holdPlan.longestCalm, this.patience * 2)
    this.phase = 'judging'
    this.moved()
    return 'revert'
  }

  private moved() {
    const far = Math.abs(this.scale - this.beforeScale) / holdPlan.largestStep
    this.pause(holdPlan.ramp * Math.max(1, far))
    this.unwind()
  }

  private unwind() {
    this.calm = this.peakLoad = this.peakCost = 0
  }

  private forget() {
    this.gentle = this.trusted = false
    this.bad = this.held = this.short = this.proven = this.calm = this.told = 0
    this.peakLoad = this.peakCost = this.failures = this.rested = 0
    this.recent.length = 0
    if (this.phase !== 'waiting') this.phase = 'judging'
    this.clearWindow()
  }

  private wait(seconds: number) {
    this.grace = Math.max(this.grace, seconds)
    this.clearWindow()
  }

  private clearWindow() {
    this.frames.length = 0
    this.loads.length = 0
    this.paces.length = 0
    this.windowTime = 0
  }
}

export interface Probed {
  total: number
  waited: number
}

export function startVerdict(quality: 'ultra' | 'high', { total, waited }: Probed) {
  const ease = quality === 'ultra' && total > holdPlan.slow
  const share = ease ? holdPlan.highShare : 1
  const processor = total - waited
  const plain =
    (ease || quality === 'high') &&
    total * share > holdPlan.hopeless &&
    waited > total * holdPlan.waitShare
  const weak = processor > holdPlan.hopeless
  return {
    ease,
    plain,
    weak,
    expected: weak ? 0 : waited * share + processor,
    processor: weak ? 0 : processor,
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

function costShare(scale: number) {
  return holdPlan.fixedShare + (1 - holdPlan.fixedShare) * scale * scale
}

export function fittingScale(scale: number, cost: number, floor: number) {
  const { target, fixedShare, quantum, smallestStep } = holdPlan
  const share = (target / Math.max(cost, target) - fixedShare) / (1 - fixedShare)
  const wanted = scale * Math.sqrt(Math.max(0, share))
  const even = Math.round(Math.floor(wanted / quantum + 1e-6) * quantum * 100) / 100
  return Math.max(floor, Math.min(scale - smallestStep, even))
}

export function rampScale(shown: number, target: number, seconds: number) {
  const reach = (seconds / holdPlan.ramp) * holdPlan.largestStep
  return shown > target ? Math.max(target, shown - reach) : Math.min(target, shown + reach)
}

export function quantizedScale(shown: number) {
  const steps = Math.ceil(shown / holdPlan.quantum - 1e-6)
  return Math.min(1, Math.round(steps * holdPlan.quantum * 100) / 100)
}
