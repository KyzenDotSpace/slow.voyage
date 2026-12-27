import { bodyFootprint } from './car-bodies'
import {
  bodyHeight,
  boundaryObstacle,
  type FenceSpan,
  type Footprint,
  type Trunk,
} from './collision'
import { type GarageFrame, garageFrame, garageLayout, garageSpot, garagesNear } from './garages'
import { groundLayout } from './ground-grid'
import { CarPhysics, type Input } from './physics'
import { roadCoordinates } from './road'
import { type DrawnThing, type DrawnTile, drawnLayout } from './solid-drawn'
import type { Settings, Vehicle, World } from './world'

export const sweepLayout = {
  step: 1 / 120,
  speeds: [30 / 3.6, 120 / 3.6],
  vehicles: ['touring', 'motorcycle'],
  gaps: [1.5, 3, 4.5, 6, 8, 10],
  drop: 3,
  past: 5,
  into: 0.3,
  brush: 0.05,
  nose: 0.35,
  edge: 1,
  gap: 0.35,
  unseen: 0.6,
  ridden: 0.5,
  thrown: 0.9,
  sunk: 0.45,
} as const

export const breakable: ReadonlySet<string> = new Set([
  'fence and field sign',
  'chevron',
  'road sign',
])

const coasting: Input = {
  throttle: 0,
  brake: 0,
  regenBrake: 0,
  steer: 0,
  steeringSource: 'analog',
  handbrake: false,
  boost: false,
}

export type Fault = 'passes' | 'unseen' | 'thrown' | 'sunk'

export interface Miss {
  fault: Fault
  kind: string
  x: number
  s: number
  away: number
  amount: number
  vehicle: Vehicle
  speed: number
  side: number
}

class Grid<T> {
  private cells = new Map<number, T[]>()
  constructor(private size: number) {}
  private key(column: number, row: number) {
    return column * 2 ** 22 + row
  }
  add(x: number, s: number, item: T) {
    const key = this.key(Math.floor(x / this.size), Math.floor(s / this.size))
    const cell = this.cells.get(key)
    if (cell) cell.push(item)
    else this.cells.set(key, [item])
  }
  *near(x: number, s: number, reach: number) {
    const { size } = this
    for (let column = Math.floor((x - reach) / size); column <= (x + reach) / size; column++)
      for (let row = Math.floor((s - reach) / size); row <= (s + reach) / size; row++)
        yield* this.cells.get(this.key(column, row)) ?? []
  }
}

interface Spot {
  x: number
  s: number
  y: number
  thing: DrawnThing
}

export class SolidSweep {
  readonly things: DrawnThing[]
  private solid = new Grid<Spot>(2)
  private shown = new Grid<Spot>(2)
  private trunks = new Grid<Trunk>(8)
  private widest = 0
  private spans: FenceSpan[]
  private garages: GarageFrame[]
  private from: number
  private to: number
  private cars = new Map<Vehicle, { car: CarPhysics; settings: Settings; footprint: Footprint }>()
  runs = 0
  blocked = 0
  misses: Miss[] = []

  constructor(
    readonly world: World,
    tiles: readonly DrawnTile[],
    middle?: DrawnTile,
  ) {
    const things = tiles.flatMap((tile) => tile.things)
    this.things = middle ? middle.things : things
    const { tileLength } = groundLayout
    this.from = Math.min(...tiles.map((tile) => tile.id)) * tileLength
    this.to = (Math.max(...tiles.map((tile) => tile.id)) + 1) * tileLength
    this.garages = garagesNear(world, (this.from + this.to) / 2, this.to - this.from).map(
      (garage) => garageFrame(world, garage),
    )
    this.spans = tiles.flatMap((tile) => tile.fences)
    for (const thing of things)
      for (const name of ['solid', 'shown'] as const)
        for (let at = 0; at < thing[name].length; at += 3) {
          const [x, s, y] = thing[name].slice(at, at + 3) as [number, number, number]
          this[name].add(x, s, { x, s, y, thing })
        }
    for (const tile of tiles)
      for (const trunk of tile.trunks) {
        this.widest = Math.max(this.widest, trunk.radius)
        this.trunks.add(trunk.x, trunk.s, trunk)
      }
    for (const vehicle of sweepLayout.vehicles) {
      const settings = { ...world.settings, vehicle }
      world.settings = settings
      const car = new CarPhysics(world)
      car.trunks = (s, x) => this.trunks.near(x, s, 4 + this.widest)
      car.fences = (s, out, reach = 12) => {
        for (const span of this.spans)
          if (Math.min(span.as, span.bs) - reach < s && Math.max(span.as, span.bs) + reach > s)
            out.push(span)
      }
      this.cars.set(vehicle, { car, settings, footprint: bodyFootprint(settings) })
    }
  }

  private inside(
    grid: Grid<Spot>,
    pose: { x: number; s: number; yaw: number },
    footprint: Footprint,
    visit: (spot: Spot, depth: number, right: number, forward: number) => void,
  ) {
    const cos = Math.cos(pose.yaw)
    const sin = Math.sin(pose.yaw)
    const reach = Math.hypot(Math.max(footprint.front, footprint.rear), footprint.halfWidth)
    for (const spot of grid.near(pose.x, pose.s, reach)) {
      const dx = spot.x - pose.x
      const ds = spot.s - pose.s
      const right = dx * cos + ds * sin
      const forward = -dx * sin + ds * cos
      const depth = Math.min(
        footprint.halfWidth - Math.abs(right),
        footprint.front - forward,
        footprint.rear + forward,
      )
      if (depth > 0) visit(spot, depth, right, forward)
    }
  }

  private seenFrom(x: number, s: number) {
    let least = 2.5
    for (const spot of this.shown.near(x, s, 2.5))
      least = Math.min(least, Math.hypot(spot.x - x, spot.s - s))
    return least
  }

  private gapTo(pose: { x: number; s: number; yaw: number }, footprint: Footprint) {
    const cos = Math.cos(pose.yaw)
    const sin = Math.sin(pose.yaw)
    const reach = Math.hypot(Math.max(footprint.front, footprint.rear), footprint.halfWidth)
    let least = 2.5
    for (const spot of this.shown.near(pose.x, pose.s, reach + 2.5)) {
      const dx = spot.x - pose.x
      const ds = spot.s - pose.s
      const right = Math.abs(dx * cos + ds * sin) - footprint.halfWidth
      const forward = -dx * sin + ds * cos
      const along = Math.max(forward - footprint.front, -footprint.rear - forward)
      least = Math.min(least, Math.hypot(Math.max(0, right), Math.max(0, along)))
    }
    return least
  }

  private outside(x: number, s: number) {
    const away = Math.abs(roadCoordinates(this.world, x, s).distance)
    return away > drawnLayout.corridor + drawnLayout.margin - 1
  }

  private ground(car: CarPhysics, footprint: Footprint) {
    if (car.hitMaterial !== 'rock') return false
    const { yaw, y, pitch, roll } = car
    return [-sweepLayout.nose, 0, sweepLayout.nose].some((step) =>
      boundaryObstacle(
        this.world,
        {
          x: car.x - Math.sin(yaw) * step,
          s: car.s + Math.cos(yaw) * step,
          yaw,
          y,
          pitch,
          roll,
        },
        footprint,
      ),
    )
  }

  private indoors(x: number, s: number) {
    return this.garages.some((frame) => {
      const { u, v } = garageSpot(frame, x, s)
      return (
        Math.abs(u) < garageLayout.half && v > garageLayout.front - 2.5 && v < garageLayout.back
      )
    })
  }

  private startOf(aim: Spot, yaw: number, footprint: Footprint) {
    const { world } = this
    const wide = {
      front: footprint.front + 0.2,
      rear: footprint.rear + 0.2,
      halfWidth: footprint.halfWidth + 0.15,
    }
    for (const gap of sweepLayout.gaps) {
      const back = footprint.front + gap
      const pose = { x: aim.x + Math.sin(yaw) * back, s: aim.s - Math.cos(yaw) * back, yaw }
      if (pose.s < this.from + 4 || pose.s > this.to - 4) return null
      const ground = world.surface(pose.x, pose.s, aim.y)
      if (ground.height < -0.3 || Math.abs(ground.height - aim.y) > sweepLayout.drop) return null
      if (Math.hypot(ground.slopeX, ground.slopeS) > 0.9 && !ground.onRoad) return null
      let clear = !this.indoors(pose.x, pose.s)
      this.inside(this.shown, pose, wide, () => {
        clear = false
      })
      for (const trunk of clear ? this.trunks.near(pose.x, pose.s, 5 + this.widest) : [])
        if (Math.hypot(trunk.x - pose.x, trunk.s - pose.s) < trunk.radius + wide.front)
          clear = false
      if (clear) return { ...pose, gap }
    }
    return null
  }

  drive(thing: DrawnThing, turn: number, side: number, speed: number, vehicle: Vehicle) {
    const found = this.cars.get(vehicle)
    const count = thing.solid.length / 3
    if (!found || !count) return
    const { world } = this
    const { car, settings, footprint } = found
    const at = (Math.floor(turn * count) % count) * 3
    const [x, s, y] = thing.solid.slice(at, at + 3) as [number, number, number]
    const yaw = world.road(thing.s).yaw + (side * Math.PI) / 2
    world.settings = settings
    const start = this.startOf({ x, s, y, thing }, yaw, footprint)
    if (!start) {
      this.blocked++
      return
    }
    this.runs++
    const lift = (solid: boolean) => {
      world.fences.clear()
      car.reset(start.s)
      car.x = start.x
      car.s = start.s
      car.yaw = start.yaw
      car.y = world.surface(start.x, start.s, y).height
      car.suspension.reset(car)
      car.speed = speed
      const trunks = car.trunks
      const fences = car.fences
      if (!solid) {
        car.trunks = () => []
        car.fences = () => {}
      }
      const seconds = (start.gap + footprint.front + sweepLayout.past) / speed
      const deepest = new Map<DrawnThing, number>()
      let hits = car.hits
      let over = 0
      let under = 0
      let unseen = 0
      for (let time = 0; time < seconds; time += sweepLayout.step) {
        car.update(sweepLayout.step, coasting, settings)
        const height = car.y - world.surface(car.x, car.s, car.y).height
        over = Math.max(over, height)
        under = Math.min(under, height)
        if (!solid) continue
        if (car.hits !== hits) {
          hits = car.hits
          if (
            !car.hitUnder &&
            !car.hitOver &&
            car.hitMaterial !== 'water' &&
            car.hitS > this.from + 1 &&
            car.hitS < this.to - 1 &&
            !(car.hitMaterial === 'tree' && this.outside(car.hitX, car.hitS)) &&
            !this.ground(car, footprint)
          )
            unseen = Math.max(unseen, this.gapTo(car, footprint))
        }
        this.inside(this.solid, car, footprint, (spot, depth, right, forward) => {
          if (bodyHeight(car, right, forward) + sweepLayout.brush < spot.y)
            deepest.set(spot.thing, Math.max(deepest.get(spot.thing) ?? 0, depth))
        })
        if (Math.abs(car.speed) < 0.6 && time > 0.3) break
      }
      car.trunks = trunks
      car.fences = fences
      const broke = world.fences.size > 0 || world.fences.signs.size > 0
      world.fences.clear()
      return { deepest, over, under, unseen, broke }
    }
    const run = lift(true)
    const note = (fault: Fault, by: DrawnThing, amount: number) =>
      this.misses.push({
        fault,
        kind: by.kind,
        x: by.x,
        s: by.s,
        away: by.away,
        amount,
        vehicle,
        speed: Math.round(speed * 3.6),
        side,
      })
    for (const [by, depth] of run.deepest) {
      if (by.s < this.from + sweepLayout.edge || by.s > this.to - sweepLayout.edge) continue
      if (depth < sweepLayout.into) continue
      if (run.broke && breakable.has(by.kind)) continue
      if (by.tall < sweepLayout.ridden) continue
      note('passes', by, depth)
    }
    if (run.unseen > sweepLayout.gap) note('unseen', thing, run.unseen)
    if (run.over > sweepLayout.thrown || run.under < -sweepLayout.sunk) {
      const free = lift(false)
      if (run.over > free.over + sweepLayout.thrown) note('thrown', thing, run.over)
      if (run.under < free.under - sweepLayout.sunk) note('sunk', thing, run.under)
    }
  }

  unseenTrunks(away: (x: number, s: number) => number, corridor: number) {
    const found: { material: string; x: number; s: number; amount: number }[] = []
    const seen = new Set<Trunk>()
    for (const thing of this.things)
      for (const trunk of this.trunks.near(thing.x, thing.s, 12)) {
        if (seen.has(trunk)) continue
        seen.add(trunk)
        if (away(trunk.x, trunk.s) > corridor || trunk.sign) continue
        let worst = 0
        for (let turn = 0; turn < 12; turn++) {
          const angle = (turn * Math.PI) / 6
          const x = trunk.x + Math.cos(angle) * trunk.radius
          const s = trunk.s + Math.sin(angle) * trunk.radius
          let covered = false
          for (const other of this.trunks.near(x, s, this.widest))
            if (other !== trunk && Math.hypot(other.x - x, other.s - s) < other.radius)
              covered = true
          if (!covered) worst = Math.max(worst, this.seenFrom(x, s))
        }
        if (worst > sweepLayout.unseen)
          found.push({ material: trunk.material, x: trunk.x, s: trunk.s, amount: worst })
      }
    return found
  }
}
