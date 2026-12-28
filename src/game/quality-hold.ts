export const holdPlan = {
  window: 0.5,
  warmup: 2,
  opening: 1.5,
  first: 3,
  mending: 0.5,
  slow: 1 / 55,
  target: 1 / 62,
  dropped: 1.02,
  spike: 2.5,
  strain: 1 / 32,
  hopeless: 1 / 40,
  highShare: 0.6,
  waitShare: 0.5,
  sure: 0.9,
  probes: 3,
  probeCap: 100,
  softwareSlow: 0.25,
  gpuShare: 0.7,
  gpuWait: 1.08,
  overlap: 1.1,
  overlaps: 2,
  paceShift: 8,
  helped: 0.4,
  longestCounted: 0.5,
  quickFrame: 0.022,
  quickFrames: 8,
  oddFrame: 0.05,
  oddMargin: 0.005,
  evidence: 5,
  calm: 25,
  longestCalm: 400,
  longer: 2,
  watch: 12,
  even: 1 / 58,
  tick: 1 / 60,
  trial: 60,
  crowded: 5,
  rough: 10,
  clean: 0.25,
  worse: 2,
  filled: 0.98,
  removed: 0.5,
  room: 0.85,
  relief: 45,
  trusted: 10,
  garage: 3,
  ramp: 0.8,
  fixedShare: 0.15,
  smallestStep: 0.05,
  largestStep: 0.25,
  step: 0.15,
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
  readonly earlier: Level | null
  strained(driven: boolean): Level | null
  show(level: Level, lasting: boolean): void
}

const lighter: Record<Level, Level | null> = {
  ultra: 'high',
  high: 'plain',
  plain: null,
  low: null,
}

export type HoldPhase = 'waiting' | 'judging' | 'checking' | 'settled'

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

const lostIn = (frames: number[]) =>
  frames.reduce(
    (sum, frame) => sum + Math.min(1, Math.max(0, frame - holdPlan.even) / holdPlan.tick),
    0,
  )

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
  private held = 0
  private short = 0
  private proven = 0
  private told = 0
  private calm = 0
  private peakLoad = 0
  private peakCost = 0
  private sound = 1
  private tried = 0
  private lost = 0
  private rough = 0
  private usual = 0
  private rested = 0
  private spared = 0
  private raised = false
  private climbing = false
  private refused = Number.POSITIVE_INFINITY
  private patience: number = holdPlan.calm
  private futile = false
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
    this.scale = this.beforeScale = this.sound = 1
    this.steps = this.known = 0
    this.reported = false
    this.forget()
    if (started) this.begin()
  }

  fit(level: Level, chosen: boolean, ratio: number) {
    this.floor = level === 'ultra' && !chosen ? holdPlan.floor : quantizedScale(scaleFloor(ratio))
  }

  open(stage: Stage, probed: Probed) {
    const quality = stage.level === 'ultra' ? 'ultra' : 'high'
    const { ease, plain, weak, expected, processor } = startVerdict(quality, probed, stage.earlier)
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
    this.known = Math.max(processor, (seconds - processor) / costShare(scale))
  }

  rejudge() {
    this.forget()
    if (this.phase === 'waiting' || this.phase === 'settled') return
    this.phase = 'judging'
    this.pause(holdPlan.warmup)
  }

  eased(scale: number) {
    this.scale = this.beforeScale = this.sound = scale
    this.rejudge()
  }

  pause(seconds: number) {
    this.grace = Math.max(this.grace, seconds)
    this.bad = 0
    this.recent.length = 0
    this.clearWindow()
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
    const lost = lostIn(this.frames)
    const mean = span / this.frames.length
    const stretch = { cost, load, pace: medianOf(this.paces) }
    this.clearWindow()
    this.median = median
    this.gpu = load
    const real = !this.fixed || this.known > holdPlan.strain || this.quick >= holdPlan.quickFrames
    const late = real && (median > this.slow || cost > this.slow * holdPlan.dropped)
    return this.judge(stretch, span, late, lost, load / mean)
  }

  private judge(
    stretch: Stretch,
    span: number,
    late: boolean,
    lost: number,
    share: number,
  ): HoldVerdict {
    const { cost } = stretch
    const idle = (share > 0 && share < holdPlan.gpuShare) || this.futile
    const held = late && idle
    const bad = late && !held
    const drain = (total: number, grows: boolean, share = 1) =>
      Math.max(0, total + (grows ? span : -span * share))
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
    this.countCalm(stretch, span, late)
    if (this.phase === 'checking') {
      if (this.recent.length * holdPlan.window < holdPlan.opening) return null
      this.phase = 'judging'
      if (late && this.useless(held)) return this.giveUp()
    }
    if (this.fails(lost, span, idle)) return this.stepBack()
    const filled = share > holdPlan.filled && !late && !this.fixed
    if (this.overfull(filled ? lost : 0, span)) return this.spare()
    if (this.wasted()) return this.restore()
    if (this.short >= holdPlan.relief) {
      this.short = 0
      if (this.ladder || cost <= holdPlan.strain || this.reported) return 'relief'
      this.reported = true
      return 'strained'
    }
    if (bad && !this.atFloor && this.bad >= holdPlan.first) return this.lower()
    if (this.held >= holdPlan.relief && !this.reported) {
      this.reported = true
      return 'strained'
    }
    if (late || this.unsure) return null
    if (this.told < (this.climbing ? holdPlan.watch : holdPlan.calm)) return null
    if (this.scale > this.refused - 0.001) this.refused = Number.POSITIVE_INFINITY
    const next = this.scale + this.stride()
    if (next > this.scale && (next < this.refused - 0.001 || this.calm >= this.patience))
      return this.raise(next)
    this.told = this.peakLoad = this.peakCost = 0
    return 'calm'
  }

  private countCalm({ cost, load }: Stretch, span: number, late: boolean) {
    if (late) {
      this.calm = Math.max(0, this.calm - span * 4)
      this.told = Math.max(0, this.told - span * 4)
      if (this.told === 0) this.peakLoad = this.peakCost = 0
      if (this.told === 0 && !this.proving) this.tried = this.lost = this.rough = 0
      return
    }
    this.proven += span
    if (this.proven >= holdPlan.trusted) this.futile = false
    this.calm += span
    this.told += span
    this.peakLoad = Math.max(this.peakLoad, load)
    this.peakCost = Math.max(this.peakCost, cost)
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

  private get atFloor() {
    return this.scale <= (this.ladder?.at(-1) ?? this.floor) + 0.001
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
    const promised = 1 - costShare(this.scale) / costShare(this.beforeScale)
    const kept = 1 - promised * holdPlan.helped
    if (!held && now.load > 0 && before.load > 0) return now.load > before.load * kept
    return now.cost > before.cost * kept
  }

  private lower(): HoldVerdict {
    this.before = this.typical()
    const { cost, load } = this.before
    const spent = load > holdPlan.target ? Math.min(cost, load * holdPlan.gpuWait) : cost
    const next = this.ladder
      ? this.ladder.find((scale) => scale < this.scale - 0.001)
      : fittingScale(this.scale, spent, this.floor)
    if (this.raised) this.refuse()
    this.steps++
    this.proven = 0
    this.phase = 'checking'
    this.move(next ?? this.scale)
    this.sound = this.scale
    return 'lower'
  }

  private giveUp(): HoldVerdict {
    if (this.fixed) this.trustDisplay()
    this.futile = true
    this.move(this.beforeScale)
    this.sound = this.scale
    return 'revert'
  }

  private stride() {
    if (this.ladder || this.scale >= 1) return 0
    const { target, room, smallestStep, largestStep } = holdPlan
    const seen = this.peakLoad || (this.peakCost < target * room ? this.peakCost : 0)
    if (seen === 0) return smallestStep
    const fits = (step: number) =>
      (seen * costShare(Math.min(1, this.scale + step))) / costShare(this.scale) <= target
    let step = 0
    while (step < largestStep && fits(step + smallestStep)) step += smallestStep
    return step
  }

  private raise(scale: number): HoldVerdict {
    if (!this.proving) this.usual = this.tried ? (this.lost / this.tried) * holdPlan.worse : 0
    this.raised = this.climbing = true
    this.move(quantizedScale(scale))
    return 'raise'
  }

  private get proving() {
    return !this.ladder && this.scale > this.sound + 0.001
  }

  private get unsure() {
    return this.proving && this.lost > this.tried * Math.max(holdPlan.clean, this.usual)
  }

  private fails(lost: number, span: number, idle: boolean) {
    this.tried += span
    this.lost += lost
    if (!this.proving) return false
    const allowed = span * Math.max(1, this.usual)
    this.rough = Math.max(0, this.rough + (idle ? 0 : Math.min(lost, holdPlan.crowded)) - allowed)
    if (this.rough >= holdPlan.rough) return true
    if (this.tried < holdPlan.trial) return false
    this.sound = this.scale
    return false
  }

  private overfull(lost: number, span: number) {
    this.rested = Math.max(0, this.rested - span)
    if (this.ladder || this.scale < 1 || this.proving || this.rested > 0) return false
    this.rough += Math.min(lost, holdPlan.crowded)
    if (this.tried < holdPlan.trial) return false
    if (this.rough > this.tried) return true
    this.tried = this.lost = this.rough = 0
    return false
  }

  private spare(): HoldVerdict {
    const spared = this.lost / this.tried
    this.steps++
    this.move(quantizedScale(1 - holdPlan.smallestStep))
    this.sound = this.scale
    this.spared = spared
    return 'lower'
  }

  private wasted() {
    if (this.spared === 0 || this.tried < holdPlan.trial) return false
    const allowed = this.spared * holdPlan.removed * this.tried
    this.spared = 0
    return this.lost > allowed
  }

  private restore(): HoldVerdict {
    this.move(1)
    this.sound = 1
    this.rested = holdPlan.longestCalm
    return 'revert'
  }

  private stepBack(): HoldVerdict {
    this.refuse()
    this.move(Math.max(this.sound, quantizedScale(this.scale - holdPlan.smallestStep)))
    return 'revert'
  }

  private refuse() {
    this.refused = this.scale
    this.patience = Math.min(holdPlan.longestCalm, this.patience * holdPlan.longer)
    this.raised = this.climbing = false
  }

  private move(scale: number) {
    const far = Math.abs(scale - this.scale) / holdPlan.largestStep
    this.beforeScale = this.scale
    this.scale = scale
    this.calm = this.told = this.peakLoad = this.peakCost = 0
    this.tried = this.lost = this.rough = this.spared = 0
    this.pause(holdPlan.ramp * Math.max(1, far))
  }

  private forget() {
    this.bad = this.held = this.short = this.strain = 0
    this.proven = this.told = this.calm = 0
    this.tried = this.lost = this.rough = this.usual = this.rested = this.spared = 0
    this.peakLoad = this.peakCost = 0
    this.raised = this.climbing = this.futile = false
    this.refused = Number.POSITIVE_INFINITY
    this.patience = holdPlan.calm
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

const rank: Record<Level, number> = { low: 0, plain: 1, high: 2, ultra: 3 }

export function startVerdict(
  quality: 'ultra' | 'high',
  { total, waited }: Probed,
  earlier: Level | null,
) {
  const limit = (level: Level, seconds: number) =>
    earlier && rank[earlier] >= rank[level] ? seconds : seconds * holdPlan.sure
  const ease = quality === 'ultra' && total > limit('ultra', holdPlan.slow)
  const share = ease ? holdPlan.highShare : 1
  const processor = total - waited
  const plain =
    (ease || quality === 'high') &&
    total * share > limit('high', holdPlan.hopeless) &&
    waited > total * holdPlan.waitShare
  const weak = processor > limit('plain', holdPlan.hopeless)
  return {
    ease,
    plain,
    weak,
    expected: weak ? 0 : waited * share + processor,
    processor: weak ? 0 : processor,
  }
}

export function probesOn(frames: number, spent: number, best: number) {
  if (frames >= holdPlan.probes || best <= holdPlan.slow * holdPlan.sure) return false
  return frames < 2 || spent <= holdPlan.probeCap || best < holdPlan.hopeless
}

export function scaleFloor(ratio: number) {
  return Math.max(holdPlan.lowestFloor, Math.min(holdPlan.floor, 1 / ratio))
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
