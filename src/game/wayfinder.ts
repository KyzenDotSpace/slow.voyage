import {
  type Footprint,
  fenceMaterial,
  railAt,
  railFaces,
  rideable,
  type Trunk,
  terrainBounds,
} from './collision'
import { roadCoordinates, roadPoint } from './road'
import { clamp, type World } from './world'

export const wayfinding = {
  cell: 1.5,
  margin: 0.4,
  overhang: 0.3,
  berth: 2.2,
  beyond: 30,
  spans: [60, 150, 300, 520],
  roll: 0.85,
  steep: terrainBounds.steep * 0.9,
  wade: 0.2,
  behind: 0.8,
  ahead: 14,
  shortcut: 24,
  railEnd: 2,
  remembered: 120000,
} as const

export interface Mark {
  x: number
  s: number
  radius: number
}

export interface WayRequest {
  world: World
  x: number
  s: number
  footprint: Footprint
  wheelRadius: number
  solids: Iterable<Trunk>
  wall: number
  climb: number
  beneath?: boolean
  marks: readonly Mark[]
  span?: number
}

export interface Way {
  x: number[]
  s: number[]
  tight: number[]
  left: number[]
  joinS: number
}

interface Ground {
  x: number
  s: number
  height: number
  slopeX: number
  slopeS: number
  distance: number
  along: number
  railed: boolean
  covered: boolean
}

const floor = -1e6

const neighbours = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
  [2, 1],
  [2, -1],
  [-2, 1],
  [-2, -1],
  [1, 2],
  [1, -2],
  [-1, 2],
  [-1, -2],
] as const

class Heap {
  private keys: number[] = []
  private values: number[] = []
  get size() {
    return this.keys.length
  }
  push(value: number, key: number) {
    const keys = this.keys
    const values = this.values
    let i = keys.length
    keys.push(key)
    values.push(value)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if ((keys[parent] as number) <= key) break
      keys[i] = keys[parent] as number
      values[i] = values[parent] as number
      i = parent
    }
    keys[i] = key
    values[i] = value
  }
  pop() {
    const keys = this.keys
    const values = this.values
    const top = values[0] as number
    const lastKey = keys.pop() as number
    const lastValue = values.pop() as number
    const count = keys.length
    if (count) {
      let i = 0
      while (true) {
        const left = i * 2 + 1
        if (left >= count) break
        const right = left + 1
        const child =
          right < count && (keys[right] as number) < (keys[left] as number) ? right : left
        if ((keys[child] as number) >= lastKey) break
        keys[i] = keys[child] as number
        values[i] = values[child] as number
        i = child
      }
      keys[i] = lastKey
      values[i] = lastValue
    }
    return top
  }
}

export class Wayfinder {
  private ground = new Map<number, Ground>()
  private world: World | null = null
  private course = ''
  private beneath = false

  sample(world: World, i: number, j: number, beneath = false): Ground {
    if (
      this.world !== world ||
      this.course !== world.course ||
      this.beneath !== beneath ||
      this.ground.size > wayfinding.remembered
    ) {
      this.ground.clear()
      this.world = world
      this.course = world.course
      this.beneath = beneath
    }
    const key = (i + 1048576) * 2097152 + (j + 1048576)
    const known = this.ground.get(key)
    if (known) return known
    const distance = i * wayfinding.cell
    const along = j * wayfinding.cell
    const point = roadPoint(world.road(along), along, distance)
    const surface = world.footing(point.x, point.s, beneath ? floor : undefined)
    const faces = railFaces(world.roadway)
    const side = Math.sign(distance) || 1
    const across = Math.abs(distance)
    const railed =
      across > faces.inner - 3.5 &&
      across < faces.outer + 3.5 &&
      (railAt(world, along, side) ||
        railAt(world, along - wayfinding.railEnd, side) ||
        railAt(world, along + wayfinding.railEnd, side))
    const ground = {
      x: point.x,
      s: point.s,
      height: surface.height,
      slopeX: surface.slopeX,
      slopeS: surface.slopeS,
      distance,
      along,
      railed,
      covered: beneath && !surface.onRoad && across < world.roadway.halfWidth,
    }
    this.ground.set(key, ground)
    return ground
  }

  blockedAt(
    world: World,
    x: number,
    s: number,
    solids: readonly Trunk[],
    wheelRadius: number,
    beneath = false,
  ) {
    const exact = world.footing(x, s, beneath ? floor : undefined)
    if (Math.hypot(exact.slopeX, exact.slopeS) > terrainBounds.steep) return true
    if (terrainBounds.waterLevel - exact.height > terrainBounds.wadeDepth) return true
    const frame = roadCoordinates(world, x, s)
    const faces = railFaces(world.roadway)
    const across = Math.abs(frame.distance)
    if (
      across > faces.inner - 0.3 &&
      across < faces.outer + 0.3 &&
      railAt(world, frame.s, Math.sign(frame.distance) || 1)
    )
      return true
    for (const solid of solids)
      if (
        !rideable(solid, wheelRadius) &&
        Math.hypot(solid.x - x, solid.s - s) < solid.radius + 0.25
      )
        return true
    return false
  }

  find(request: WayRequest): Way | null {
    const { world, footprint } = request
    const cell = wayfinding.cell
    const halfWidth = world.roadway.halfWidth
    const faces = railFaces(world.roadway)
    const here = roadCoordinates(world, request.x, request.s)
    const span = request.span ?? (wayfinding.spans[0] as number)
    const beyond = wayfinding.beyond
    const low = Math.min(here.distance - beyond, -halfWidth - 4)
    const high = Math.max(here.distance + beyond, halfWidth + 4)
    const i0 = Math.floor(low / cell)
    const j0 = Math.floor((here.s + wayfinding.ahead * 0.5 - span) / cell)
    const columns = Math.ceil((high - low) / cell) + 1
    const rows = Math.ceil((2 * span) / cell) + 1
    const total = columns * rows
    const blocked = new Uint8Array(total)
    const penalty = new Float32Array(total)
    const crowded = new Float32Array(total)
    const grounds: Ground[] = new Array(total)
    const body =
      footprint.halfWidth +
      wayfinding.margin +
      wayfinding.overhang * Math.max(0, Math.max(footprint.front, footprint.rear) - 2.2)
    const slim = footprint.halfWidth + wayfinding.margin
    const wallLine = request.wall + Math.max(footprint.front, footprint.rear) + 1.5
    for (let a = 0; a < columns; a++)
      for (let b = 0; b < rows; b++) {
        const index = a * rows + b
        const i = i0 + a
        const j = j0 + b
        const ground = this.sample(world, i, j, request.beneath)
        grounds[index] = ground
        if (ground.along < wallLine) blocked[index] = 1
        if (Math.hypot(ground.slopeX, ground.slopeS) > wayfinding.steep) blocked[index] = 1
        const depth = terrainBounds.waterLevel - ground.height
        if (depth > terrainBounds.wadeDepth - wayfinding.wade) blocked[index] = 1
        else if (depth > 0) penalty[index] = (penalty[index] as number) + 6 * depth
        const across = Math.abs(ground.distance)
        if (ground.railed) {
          const gap = Math.max(faces.inner - across, across - faces.outer, 0)
          if (gap < body) blocked[index] = 2
          else if (gap < body + wayfinding.berth)
            penalty[index] =
              (penalty[index] as number) + (3 * (body + wayfinding.berth - gap)) / wayfinding.berth
        }
      }
    const stamp = (x: number, s: number, core: number, berth: number, cost: number) => {
      const frame = roadCoordinates(world, x, s)
      const d = frame.distance
      const u = frame.s
      const outer = core + berth
      if (d < low - outer || d > high + outer) return
      const fromA = Math.max(0, Math.floor((d - outer) / cell) - i0)
      const toA = Math.min(columns - 1, Math.ceil((d + outer) / cell) - i0)
      const fromB = Math.max(0, Math.floor((u - outer) / cell) - j0)
      const toB = Math.min(rows - 1, Math.ceil((u + outer) / cell) - j0)
      for (let a = fromA; a <= toA; a++)
        for (let b = fromB; b <= toB; b++) {
          const index = a * rows + b
          const ground = grounds[index] as Ground
          const gap = Math.hypot(ground.x - x, ground.s - s)
          if (gap < core) blocked[index] = Math.max(blocked[index] as number, 1)
          else if (gap < outer) {
            const near = (cost * (outer - gap)) / berth
            penalty[index] = (penalty[index] as number) + near
            crowded[index] = Math.max(crowded[index] as number, near)
          }
        }
    }
    const firstS = j0 * cell - 30
    const lastS = (j0 + rows) * cell + 30
    for (const solid of request.solids) {
      if (solid.s < firstS || solid.s > lastS) continue
      if (rideable(solid, request.wheelRadius)) stamp(solid.x, solid.s, 0, solid.radius + 1, 3)
      else
        stamp(
          solid.x,
          solid.s,
          solid.radius + (fenceMaterial(solid.material) ? slim : body),
          wayfinding.berth,
          6,
        )
    }
    for (const mark of request.marks) stamp(mark.x, mark.s, mark.radius, wayfinding.berth, 6)
    const railMiddle = (faces.inner + faces.outer) / 2
    const startA = clamp(Math.round(here.distance / cell) - i0, 0, columns - 1)
    const startB = clamp(Math.round(here.s / cell) - j0, 0, rows - 1)
    if (blocked[startA * rows + startB])
      for (let a = startA - 1; a <= startA + 1; a++)
        for (let b = startB - 1; b <= startB + 1; b++) {
          if (a < 0 || b < 0 || a >= columns || b >= rows) continue
          const index = a * rows + b
          const ground = grounds[index] as Ground
          const sameSide =
            Math.sign(Math.abs(ground.distance) - railMiddle) ===
              Math.sign(Math.abs(here.distance) - railMiddle) &&
            Math.sign(ground.distance) === Math.sign(here.distance)
          if (!blocked[index] || (blocked[index] === 2 && !sameSide)) continue
          blocked[index] = 0
          penalty[index] = (penalty[index] as number) + 8
        }
    const goalLimit = halfWidth - footprint.halfWidth * 0.6
    const cost = new Float32Array(total).fill(Number.POSITIVE_INFINITY)
    const from = new Int32Array(total).fill(-1)
    const closed = new Uint8Array(total)
    const heap = new Heap()
    const start = startA * rows + startB
    cost[start] = 0
    const guess = (index: number) =>
      Math.max(0, Math.abs((grounds[index] as Ground).distance) - goalLimit)
    heap.push(start, guess(start))
    const climb = request.climb
    let goal = -1
    let best = Number.POSITIVE_INFINITY
    while (heap.size) {
      const index = heap.pop()
      if (closed[index]) continue
      closed[index] = 1
      const ground = grounds[index] as Ground
      const spent = cost[index] as number
      if (spent + guess(index) >= best) break
      if (!ground.covered && Math.abs(ground.distance) <= goalLimit && index !== start) {
        const behind = Math.max(0, here.s - ground.along)
        const total = spent + behind * wayfinding.behind
        if (total < best) {
          best = total
          goal = index
        }
        continue
      }
      const a = Math.floor(index / rows)
      const b = index - a * rows
      for (const [da, db] of neighbours) {
        const na = a + da
        const nb = b + db
        if (na < 0 || nb < 0 || na >= columns || nb >= rows) continue
        const next = na * rows + nb
        if (blocked[next] || closed[next]) continue
        if (Math.abs(da) + Math.abs(db) > 1) {
          if (blocked[(a + Math.sign(da)) * rows + b] || blocked[a * rows + b + Math.sign(db)])
            continue
          let cut = false
          for (const share of [0.25, 0.5, 0.75])
            if (blocked[(a + Math.round(da * share)) * rows + b + Math.round(db * share)])
              cut = true
          if (cut) continue
        }
        const there = grounds[next] as Ground
        const dx = there.x - ground.x
        const ds = there.s - ground.s
        const length = Math.max(0.3, Math.hypot(dx, ds))
        const rise = (there.height - ground.height) / length
        const slopeX = (ground.slopeX + there.slopeX) / 2
        const slopeS = (ground.slopeS + there.slopeS) / 2
        const roll = Math.abs(slopeX * ds - slopeS * dx) / length
        const onRoad =
          !there.covered &&
          !ground.covered &&
          Math.abs(there.distance) < halfWidth &&
          Math.abs(ground.distance) < halfWidth
        if (!onRoad && (rise > climb || -rise > wayfinding.steep || roll > wayfinding.roll))
          continue
        let factor = 1 + (onRoad ? 0 : 0.15)
        if (!onRoad) {
          if (rise > 0) factor += 5 * (rise / climb) ** 2
          else factor += Math.max(0, -rise - 0.45) * 4
          factor += 3 * roll * roll
        }
        const step = spent + length * factor + length * (penalty[next] as number)
        if (step < (cost[next] as number)) {
          cost[next] = step
          from[next] = index
          heap.push(next, step + guess(next))
        }
      }
    }
    if (goal < 0) return null
    const chain: number[] = []
    for (let index = goal; index >= 0; index = from[index] as number) chain.push(index)
    chain.reverse()
    const cellOf = (index: number) => {
      const a = Math.floor(index / rows)
      return { a, b: index - a * rows }
    }
    const straight = (fromIndex: number, toIndex: number) => {
      const p = cellOf(fromIndex)
      const q = cellOf(toIndex)
      const da = q.a - p.a
      const db = q.b - p.b
      const start = grounds[fromIndex] as Ground
      const end = grounds[toIndex] as Ground
      const length = Math.max(0.3, Math.hypot(end.x - start.x, end.s - start.s))
      const ux = (end.x - start.x) / length
      const us = (end.s - start.s) / length
      const samples = Math.ceil(Math.hypot(da, db) * 2)
      let previous = grounds[fromIndex] as Ground
      for (let k = 1; k <= samples; k++) {
        const index =
          Math.round(p.a + (da * k) / samples) * rows + Math.round(p.b + (db * k) / samples)
        if (blocked[index] || (penalty[index] as number) > 2) return false
        const ground = grounds[index] as Ground
        if (ground.covered || Math.abs(ground.distance) >= halfWidth) {
          const rise = ((ground.height - previous.height) * samples) / length
          const roll = Math.abs(ground.slopeX * us - ground.slopeS * ux)
          if (rise > climb * 0.85 || -rise > wayfinding.steep * 0.8 || roll > wayfinding.roll * 0.8)
            return false
        }
        previous = ground
      }
      return true
    }
    const kept = [chain[0] as number]
    let anchor = 0
    while (anchor < chain.length - 1) {
      let next = anchor + 1
      for (let j = chain.length - 1; j > anchor + 1; j--) {
        const near = grounds[chain[anchor] as number] as Ground
        const far = grounds[chain[j] as number] as Ground
        if (Math.hypot(far.x - near.x, far.s - near.s) > wayfinding.shortcut) continue
        if (straight(chain[anchor] as number, chain[j] as number)) {
          next = j
          break
        }
      }
      kept.push(chain[next] as number)
      anchor = next
    }
    const xs: number[] = []
    const ss: number[] = []
    const tight: number[] = []
    for (let k = 0; k < kept.length; k++) {
      const index = kept[k] as number
      const { a, b } = cellOf(index)
      const fromIndex = kept[k - 1] ?? index
      let crowd = crowded[index] as number
      const p = cellOf(fromIndex)
      const steps = Math.ceil(Math.hypot(a - p.a, b - p.b) * 2)
      for (let m = 1; m < steps; m++)
        crowd = Math.max(
          crowd,
          crowded[
            Math.round(p.a + ((a - p.a) * m) / steps) * rows +
              Math.round(p.b + ((b - p.b) * m) / steps)
          ] as number,
        )
      const ground = grounds[index] as Ground
      xs.push(ground.x)
      ss.push(ground.s)
      tight.push(crowd)
    }
    xs[0] = request.x
    ss[0] = request.s
    const joined = grounds[goal] as Ground
    const lane = clamp(joined.distance, -halfWidth * 0.4, halfWidth * 0.4)
    for (const ahead of [8, 16, 24]) {
      const road = world.road(joined.along + ahead)
      xs.push(road.x + lane * Math.cos(road.yaw))
      ss.push(joined.along + ahead + lane * Math.sin(road.yaw))
      tight.push(0)
    }
    const left = new Array<number>(xs.length).fill(0)
    for (let k = xs.length - 2; k >= 0; k--)
      left[k] =
        (left[k + 1] as number) +
        Math.hypot(
          (xs[k + 1] as number) - (xs[k] as number),
          (ss[k + 1] as number) - (ss[k] as number),
        )
    return { x: xs, s: ss, tight, left, joinS: joined.along }
  }
}
