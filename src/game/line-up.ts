import type { LineUp } from '../rooms/protocol'
import { crossingsIn } from './crossings'
import type { RoadEngine } from './engine'
import type { World } from './world'

export const lineUpLook = { margin: 40, step: 10, search: 200 } as const

export function clearRoad(world: World, from: number) {
  const { margin, step, search } = lineUpLook
  for (let turn = 0; turn < search; turn++) {
    const s = from + turn * step
    if (!crossingsIn(world, s - margin, margin * 2).length) return s
  }
  return from
}

export function linedUp(world: World, { gap, cars }: LineUp) {
  const spots = new Map<number, number>()
  let last = Number.NEGATIVE_INFINITY
  for (const { seat, s } of cars) {
    last = clearRoad(world, Math.max(0, s, last + gap))
    spots.set(seat, last)
  }
  return spots
}

interface GateLinks {
  clock: (at: number) => number | null
  asking: () => boolean
  settled: () => boolean
  ready: (turn: number) => void
}

export class LineUpGate {
  private turn = 0
  private seat = 0
  private plan: LineUp | null = null
  private placed = false
  private told = false

  constructor(
    private readonly engine: RoadEngine,
    private readonly links: GateLinks,
  ) {}

  get waiting() {
    return this.plan !== null
  }

  take(turn: number, seat: number, plan: LineUp | null) {
    this.seat = seat
    if (turn === this.turn) {
      if (this.plan && plan) this.plan = plan
      return
    }
    this.turn = turn
    this.placed = this.told = false
    const now = this.links.clock(performance.now()) ?? 0
    const joins = plan?.cars.some((car) => car.seat === seat)
    this.plan = joins && plan && (plan.start === null || now < plan.start) ? plan : null
  }

  greet() {
    this.told = false
  }

  release() {
    this.plan = null
  }

  open(seconds: number) {
    const { engine, links, plan } = this
    if (links.asking()) return 0
    if (!this.told && links.settled()) {
      if (plan && !this.placed) {
        engine.crossfade.capture()
        engine.travelTo(linedUp(engine.world, plan).get(this.seat) ?? engine.physics.s)
        this.placed = true
      }
      if (engine.roadDrawn) {
        this.told = true
        links.ready(this.turn)
      }
    }
    if (!plan || !this.placed) return Number.POSITIVE_INFINITY
    const now = links.clock(seconds * 1000)
    if (!this.told || plan.start === null || now === null) return 0
    const since = now - plan.start
    if (since > 1) this.plan = null
    return since
  }
}
