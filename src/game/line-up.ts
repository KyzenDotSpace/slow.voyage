import type { LineUp } from '../rooms/protocol'
import { bodyFootprint } from './car-bodies'
import { crossingsIn } from './crossings'
import type { RoadEngine } from './engine'
import { gridFront, gridSlot } from './race-run'
import type { World } from './world'

export const lineUpLook = {
  margin: 40,
  step: 10,
  search: 200,
  reveal: { road: 1.5, grid: 3.6 },
} as const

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
  private guest: number | null = null
  private fetched = false

  constructor(
    private readonly engine: RoadEngine,
    private readonly links: GateLinks,
  ) {}

  get waiting() {
    return this.plan !== null || this.fetched
  }

  get fetching() {
    return this.guest !== null || this.fetched
  }

  take(turn: number, seat: number, plan: LineUp | null) {
    this.seat = seat
    if (turn === this.turn) {
      if (this.plan && plan) this.plan = plan
      return
    }
    this.turn = turn
    this.placed = this.told = false
    const now = this.links.clock(performance.now()) ?? Number.POSITIVE_INFINITY
    const joins = plan?.cars.some((car) => car.seat === seat)
    this.plan = joins && plan && (plan.start === null || now < plan.start) ? plan : null
  }

  greet() {
    this.told = false
  }

  release() {
    this.plan = this.guest = null
    this.fetched = false
  }

  fetch(s: number) {
    this.guest = s
    this.told = false
  }

  private leftGarage() {
    const { engine } = this
    if (!engine.workshop.active) return true
    if (!engine.skipGarage()) engine.leaveGarage()
    return false
  }

  private place(plan: LineUp) {
    const { world, settings, physics } = this.engine
    const index = plan.cars.findIndex((car) => car.seat === this.seat)
    if (!plan.grid) return this.engine.travelTo(linedUp(world, plan).get(this.seat) ?? physics.s)
    const front = gridFront(world, plan.cars[index]?.s ?? physics.s)
    const slot = gridSlot(world, front, index, plan.gap, bodyFootprint(settings).front)
    this.engine.travelTo(slot.s, slot.offset)
  }

  open(seconds: number) {
    const { engine, links, plan } = this
    if (links.asking()) return 0
    if (!this.told && links.settled()) {
      if (plan && !this.placed) {
        if (!this.leftGarage()) return 0
        engine.crossfade.capture()
        this.place(plan)
        this.placed = true
      } else if (this.guest !== null) {
        if (!this.leftGarage()) return 0
        engine.crossfade.capture()
        engine.travelTo(clearRoad(engine.world, this.guest))
        this.fetched = true
      }
      this.guest = null
      if (engine.roadDrawn) {
        this.told = true
        this.fetched = false
        links.ready(this.turn)
      }
    }
    if (this.fetched) return 0
    if (!plan || !this.placed) return Number.POSITIVE_INFINITY
    const now = links.clock(seconds * 1000)
    if (!this.told || plan.start === null || now === null) return 0
    const since = now - plan.start
    if (since > 1) this.plan = null
    return since
  }
}
