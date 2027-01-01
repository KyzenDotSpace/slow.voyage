import { type Race, timeLeft } from '../rooms/race'
import { calloutTick } from './callout-sound'
import { laneDrift } from './calm-start'
import { crossingsIn } from './crossings'
import type { RoadEngine } from './engine'
import { FinishLine } from './finish-line'
import { roadCoordinates } from './road'
import { clamp, type World } from './world'

export const gridLayout = {
  row: 9,
  longRow: 14,
  ahead: 40,
  step: 20,
  reach: 2000,
  behind: 70,
  before: 100,
  drift: 6,
  calm: 600,
} as const
export const finishReach = 60

export function gridFront(world: World, from: number) {
  const { ahead, step, reach, behind, before, drift, calm } = gridLayout
  const start = Math.max(behind, from + ahead)
  let open: number | null = null
  for (let s = start; s < start + reach; s += step) {
    if (crossingsIn(world, s - behind, behind + before).length) continue
    open ??= s
    if (s > start + calm) break
    if (laneDrift(world, s - behind) <= drift) return s
  }
  return open ?? start
}

export function gridSlot(world: World, front: number, index: number, row: number, nose: number) {
  const { halfWidth, lane } = world.roadway
  return {
    s: front - Math.floor(index / 2) * row - nose,
    offset: (index % 2 ? -1 : 1) * Math.min(lane, halfWidth - 1),
  }
}

interface Body {
  x: number
  s: number
  yaw: number
}

export class LineWatch {
  private before = Number.NaN
  private since: number | null = null

  constructor(
    private readonly world: World,
    private readonly line: number,
  ) {}

  step(body: Body, nose: number, step: number) {
    if (this.since !== null) {
      this.since += step
      return
    }
    if (body.s < this.line - finishReach) {
      this.before = Number.NaN
      return
    }
    const x = body.x - Math.sin(body.yaw) * nose
    const along = body.s + Math.cos(body.yaw) * nose
    const now = roadCoordinates(this.world, x, along).s
    if (now >= this.line)
      this.since =
        this.before < this.line ? clamp((now - this.line) / (now - this.before), 0, 1) * step : 0
    this.before = now
  }

  passed(now: number, spare: number) {
    return this.since === null ? null : now - spare - this.since
  }
}

export type Count = 3 | 2 | 1 | 0

export function countAt(left: number): Count | null {
  if (left > 3 || left <= -1) return null
  return Math.max(0, Math.ceil(left)) as Count
}

interface RunLinks {
  clock: (at: number) => number | null
  finish: (time: number) => void
  count: (count: Count | null) => void
}

export class RaceRun {
  readonly line: number | null
  private readonly finish: FinishLine | null = null
  private readonly watch: LineWatch | null = null
  private counted: Count | null = null
  private reported = false
  private time: number | null = null

  constructor(
    private readonly engine: RoadEngine,
    public race: Race,
    public racing: boolean,
    readonly front: number,
    private readonly links: RunLinks,
  ) {
    const { goal } = race
    this.line = typeof goal === 'number' ? front + goal * 1000 : null
    if (this.line === null) return
    const finish = new FinishLine(engine.world, this.line)
    this.finish = finish
    this.watch = new LineWatch(engine.world, this.line)
    engine.minimap.finish = this.line
    finish.light(engine.settings.daylight === 'night' || engine.settings.daylight === 'dusk')
    void engine
      .compileAside(finish.mesh)
      .catch(() => {})
      .then(() => {
        if (engine.race === this) engine.scene.add(finish.mesh)
      })
  }

  get own() {
    return this.time
  }

  get left() {
    return this.line === null ? null : Math.max(0, this.line - this.engine.physics.s)
  }

  get timeLeft() {
    const now = this.links.clock(performance.now())
    const { race } = this
    if (race.phase !== 'run' || race.start === null || now === null) return null
    return timeLeft(race, now - race.start)
  }

  greet() {
    this.reported = false
  }

  step(body: Body, nose: number, step: number) {
    if (this.racing && this.race.phase === 'run') this.watch?.step(body, nose, step)
  }

  frame(seconds: number, spare: number) {
    this.finish?.mesh.updateMatrixWorld(true)
    const now = this.links.clock(seconds * 1000)
    const { start } = this.race
    if (!this.racing || start === null || now === null) return
    const count = countAt(start - now)
    if (count !== this.counted) {
      this.counted = count
      if (count !== null)
        calloutTick(this.engine.audio.chime, { kind: count ? 'pass' : 'bank', chain: 1 })
      this.links.count(count)
    }
    const passed = this.watch?.passed(now, spare) ?? null
    if (passed === null || this.reported) return
    this.time ??= passed - start
    this.reported = true
    this.links.finish(this.time)
  }

  dispose() {
    this.finish?.dispose()
    this.engine.minimap.finish = null
  }
}
