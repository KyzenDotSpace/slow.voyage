import { displayCapped } from '../src/game/graphics'
import {
  holdPlan,
  type Level,
  type Probed,
  QualityHold,
  quantizedScale,
  rampScale,
  type Stage,
} from '../src/game/quality-hold'

export interface Machine {
  start: 'ultra' | 'high'
  card: number
  fixed: number
  processor: Record<Level, number>
  ratio: number
}

export interface Moment {
  card?: number
  processor?: number
  busy?: boolean
  garage?: boolean
  reading?: number
}

export interface Series {
  at(time: number): Moment
  slowest?(time: number): number
  seconds?: number
  events?: readonly { time: number; kind: SeriesEvent }[]
  troubled?: readonly (readonly [number, number])[]
}

export const timers = ['none', 'shared', 'own', 'overlapping'] as const

export type SeriesEvent = 'scene' | 'hidden'
export type Timer = (typeof timers)[number]

export type Probe = (level: Level, scale: number) => Probed

export interface Controller {
  readonly scale: number
  readonly level: Level
  judge(probe: Probe): void
  begin(): void
  event(kind: SeriesEvent): void
  frame(elapsed: number, moment: Moment, capped: boolean, gpu: number, pace: number): void
}

export interface Run {
  start: Level
  end: Level
  atMinute: Level
  scaleSteps: number
  turns: number
  swings: number
  levelSteps: number
  below: number
  tooSlow: number
  smoothAt: number
  scale: number
  lowest: number
}

export const cardShare: Record<Level, number> = { ultra: 1, high: 0.62, plain: 0.38, low: 0.28 }

const sharpest: Record<Level, number> = { ultra: 2, high: 1.7, plain: 1.7, low: 1 }

const even = (ms: number): Record<Level, number> => ({ ultra: ms, high: ms, plain: ms, low: ms })

export const machines = {
  fast: { start: 'ultra', card: 8, fixed: 0.25, processor: even(5), ratio: 2 },
  middle: { start: 'ultra', card: 19, fixed: 0.25, processor: even(6), ratio: 2 },
  borderline: { start: 'ultra', card: 27, fixed: 0.25, processor: even(6), ratio: 2 },
  modest: { start: 'high', card: 36, fixed: 0.25, processor: even(7), ratio: 2 },
  slow: { start: 'high', card: 62, fixed: 0.25, processor: even(9), ratio: 2 },
  misjudged: { start: 'ultra', card: 62, fixed: 0.25, processor: even(9), ratio: 1 },
  processor: {
    start: 'high',
    card: 14,
    fixed: 0.25,
    processor: { ultra: 36, high: 36, plain: 34, low: 15 },
    ratio: 1.5,
  },
  'ultra processor': {
    start: 'ultra',
    card: 10,
    fixed: 0.25,
    processor: { ultra: 28, high: 28, plain: 27, low: 14 },
    ratio: 2,
  },
} satisfies Record<string, Machine>

const quiet: Moment = {}
const between = (time: number, from: number, to: number) => time >= from && time < to

export const series = {
  quiet: { at: () => quiet },
  spikes: {
    at: (time) => ((time + 7) % 7 < 0.02 ? { processor: 12 } : quiet),
  },
  outside: {
    at: (time) => (between(time, 30, 40) ? { card: 2.6, reading: 1 } : quiet),
    troubled: [[30, 41]],
  },
  'outside early': {
    at: (time) => (between(time, 0, 10) ? { card: 2.6, reading: 1 } : quiet),
    troubled: [[0, 11]],
  },
  'busy start': {
    at: (time) => (time < 10 ? { card: 2.6, reading: 1 } : quiet),
    troubled: [[0, 11]],
  },
  'outside twice': {
    at: (time) =>
      between(time, 30, 40) || between(time, 70, 80) ? { card: 2.6, reading: 1 } : quiet,
    troubled: [
      [30, 41],
      [70, 81],
    ],
    seconds: 300,
  },
  'outside long': {
    at: (time) => (between(time, 30, 70) ? { card: 2.6, reading: 1 } : quiet),
    troubled: [[30, 71]],
    seconds: 300,
  },
  warmup: {
    at: (time) => {
      const cold = Math.exp(-Math.max(0, time) / 1.4)
      return { processor: 1 + 4 * cold, card: 1 + cold }
    },
    troubled: [[0, 5]],
  },
  hidden: {
    at: (time) => (between(time, 30, 31.5) ? { card: 2.5, processor: 4 } : quiet),
    events: [{ time: 30, kind: 'hidden' }],
    troubled: [[30, 32]],
  },
  garage: {
    at: (time) =>
      between(time, 25, 45)
        ? { garage: true, processor: 5 }
        : between(time, 45, 50)
          ? { processor: 6 }
          : quiet,
    troubled: [[25, 51]],
  },
  landscape: {
    at: (time) => ({
      card: time < 30 ? 1 : 1.12,
      processor: between(time, 30, 33) ? 5 : 1,
      busy: between(time, 30, 31.5),
    }),
    events: [{ time: 30, kind: 'scene' }],
    troubled: [[30, 34]],
  },
  weather: {
    at: (time) => ({ card: time < 30 ? 1 : 1.06, processor: between(time, 30, 31) ? 4 : 1 }),
    events: [{ time: 30, kind: 'scene' }],
    troubled: [[30, 32]],
  },
  view: {
    at: (time) => ({ card: time < 30 ? 1 : 0.95, processor: between(time, 30, 30.5) ? 4 : 1 }),
    events: [{ time: 30, kind: 'scene' }],
    troubled: [[30, 31]],
  },
  lighter: {
    at: (time) => ({
      card: time < 40 ? 1.2 : 0.5,
      reading: time < 40 ? 1.2 : 0.5,
      processor: between(time, 40, 41) ? 4 : 1,
    }),
    events: [{ time: 40, kind: 'scene' }],
    troubled: [[40, 42]],
  },
  alternating: {
    at: (time) => (time % 20 > 11 ? { card: 1.4, reading: 1.4 } : quiet),
  },
  'lasting slowdown': {
    at: (time) => (time > 100 ? { card: 2.4, reading: 2.4 } : quiet),
    seconds: 300,
  },
  hot: {
    at: (time) => {
      const heat =
        Math.min(1, Math.max(0, time - 60) / 120) * Math.min(1, Math.max(0, 480 - time) / 60)
      return { card: 1 + 0.6 * heat, reading: 1 + 0.6 * heat }
    },
    seconds: 720,
  },
  'slower processor': {
    at: (time) => (time > 60 ? { processor: 4 } : quiet),
  },
  'slower display': {
    at: () => quiet,
    slowest: (time) => (time < 60 ? 120 : 30),
  },
} satisfies Record<string, Series>

export class SteadyController implements Controller, Stage {
  level: Level
  readonly qualityChosen = false
  earlier: Level | null = null
  readonly hold = new QualityHold()
  private shown = 1

  constructor(private machine: Machine) {
    this.level = machine.start
    this.fit()
  }

  get scale() {
    return quantizedScale(this.shown)
  }

  strained(): Level | null {
    if (this.level === 'low') return null
    return this.level === 'ultra' ? 'high' : 'low'
  }

  show(level: Level) {
    this.level = level
    this.fit()
  }

  judge(probe: Probe) {
    this.hold.open(this, probe(this.level, this.hold.floor))
  }

  begin() {
    this.hold.begin()
  }

  event(kind: SeriesEvent) {
    if (kind === 'scene') this.hold.rejudge()
    else this.hold.pause(holdPlan.warmup)
  }

  frame(elapsed: number, moment: Moment, capped: boolean, gpu: number, pace: number) {
    if (moment.garage) this.hold.pause(holdPlan.garage)
    this.hold.answer(this.hold.step(elapsed, moment.busy ?? false, capped, gpu, pace), this)
    this.shown = rampScale(this.shown, this.hold.scale, Math.min(elapsed, 0.05))
  }

  private fit() {
    this.hold.fit(this.level, false, Math.min(this.machine.ratio, sharpest[this.level]))
  }
}

function seeded(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

const milli = 1 / 1000
const probeLead = 3

export function simulate(
  machine: Machine,
  plan: Series,
  refresh: number,
  timer: Timer,
  controller: Controller = new SteadyController(machine),
  seconds = plan.seconds ?? 180,
  watch?: (time: number, scale: number, level: Level) => void,
): Run {
  const random = seeded(7)
  const card = (level: Level, scale: number) =>
    machine.card * cardShare[level] * (machine.fixed + (1 - machine.fixed) * scale * scale) * milli
  controller.judge((level, scale) => {
    const best = { total: Number.POSITIVE_INFINITY, waited: 0 }
    let clock = 0
    for (
      let frame = 0;
      frame < holdPlan.probes && best.total > holdPlan.slow * holdPlan.sure;
      frame++
    ) {
      if (frame > 1 && clock > holdPlan.probeCap * milli) break
      const load = plan.at(clock - probeLead)
      const waited = card(level, scale) * (load.card ?? 1)
      const total = waited + machine.processor[level] * milli * (load.processor ?? 1)
      if (total < best.total) Object.assign(best, { total, waited })
      clock += total
    }
    return best
  })
  const start = controller.level
  controller.begin()
  const events = [...(plan.events ?? [])]
  let time = 0
  let shown = 0
  let drawn = 0
  let pace = 1 / 60
  let jitter = 0
  let level = start
  let scale = controller.scale
  let heading = 0
  let window = 0
  let windowFrames = 0
  let atMinute = start
  const run = {
    scaleSteps: 0,
    turns: 0,
    swings: 0,
    levelSteps: 0,
    below: 0,
    tooSlow: 0,
    smoothAt: -1,
  }
  let lowest = scale
  let extreme = scale
  let trend = -1
  let still = true
  let lastMove = 0
  while (time < seconds) {
    if (events[0] && time >= events[0].time) controller.event(events.shift()?.kind ?? 'scene')
    const moment = plan.at(time)
    const tick = 1 / Math.min(refresh, plan.slowest?.(time) ?? refresh)
    const scenery = 1 + 0.05 * Math.sin(time / 9) + 0.06 * (random() - 0.5)
    const own = card(controller.level, controller.scale) * scenery
    const gpu = own * (moment.card ?? 1)
    const cpu =
      machine.processor[controller.level] *
      milli *
      (moment.processor ?? 1) *
      (1 + 0.1 * (random() - 0.5))
    const queued = drawn > shown && gpu > cpu
    drawn = Math.max(drawn, shown - tick) + Math.max(gpu, cpu)
    const next = Math.max(shown + tick, Math.ceil(drawn / tick - 1e-9) * tick)
    const elapsed = next - shown
    shown = next
    pace += (elapsed - pace) * 0.05
    jitter += (Math.abs(elapsed - pace) - jitter) * 0.05
    const readings = {
      none: 0,
      shared: gpu,
      own: own * (moment.reading ?? 1),
      overlapping: gpu * (queued ? 2.2 : 1.5),
    }
    const speed = Math.min(28, time * 3.5)
    controller.frame(elapsed, moment, displayCapped(pace, jitter), readings[timer], speed)
    time += elapsed
    watch?.(time, controller.scale, controller.level)
    if (time <= 60) atMinute = controller.level
    if (controller.level !== level) {
      run.levelSteps++
      level = controller.level
    }
    if (controller.scale !== scale) {
      const way = Math.sign(controller.scale - scale)
      if (still || way !== heading) run.scaleSteps++
      if (heading && way !== heading) run.turns++
      heading = way
      scale = controller.scale
      still = false
      lastMove = time
    } else if (time - lastMove > 1) still = true
    if ((scale - extreme) * trend > 0) extreme = scale
    else if (Math.abs(scale - extreme) > 0.075) {
      run.swings++
      trend = -trend
      extreme = scale
    }
    if (scale < 0.8 - 1e-6) run.below += elapsed
    lowest = Math.min(lowest, scale)
    window += elapsed
    windowFrames++
    if (window >= 1) {
      const slow = window / windowFrames > Math.max(1 / 52, tick * 1.1)
      const excused = plan.troubled?.some(([from, to]) => time > from && time - window < to)
      if (slow && !excused) run.tooSlow += window
      if (!slow && run.smoothAt < 0) run.smoothAt = time - window
      window = windowFrames = 0
    }
  }
  return { start, end: controller.level, atMinute, scale, lowest, ...run }
}

export const refreshes = [30, 60, 120]

export function table(make: (machine: Machine) => Controller = (one) => new SteadyController(one)) {
  const rows: string[] = []
  for (const [name, machine] of Object.entries(machines))
    for (const [kind, plan] of Object.entries(series))
      for (const refresh of refreshes)
        for (const timer of timers) {
          const run = simulate(machine, plan, refresh, timer, make(machine))
          rows.push(
            [
              name.padEnd(15),
              kind.padEnd(16),
              String(refresh).padStart(3),
              timer.padEnd(11),
              `${run.start}>${run.atMinute}>${run.end}`.padEnd(18),
              `steps ${run.scaleSteps}`,
              `turns ${run.turns}`,
              `swings ${run.swings}`,
              `levels ${run.levelSteps}`,
              `below ${run.below.toFixed(0)}`.padEnd(9),
              `slow ${run.tooSlow.toFixed(0)}`.padEnd(8),
              `smooth ${run.smoothAt.toFixed(1)}`.padEnd(11),
              `scale ${run.scale.toFixed(2)} lowest ${run.lowest.toFixed(2)}`,
            ].join(' '),
          )
        }
  return rows
}

if (import.meta.main) console.log(table().join('\n'))
