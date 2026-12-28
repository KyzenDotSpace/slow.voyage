import * as THREE from 'three'
import type { Trunk } from './collision'
import { landscapeProfiles } from './landscapes'
import { finished, type Steps } from './steps'
import { type Waterfall, waterfallLayout, waterfallLook } from './waterfalls'
import { random, type World } from './world'

export const cragLayout = {
  fit: 14,
  half: [0.52, 0.74],
  recede: 9.5,
  shoulder: 0.4,
  stepped: 0.8,
  proud: 0.95,
  splay: 0.26,
  deep: 13,
  finest: 22,
  bed: [1.1, 2.7],
  ledge: 0.09,
  tilt: 0.09,
  block: [1.7, 3.9],
  gap: 0.34,
  crack: [0.35, 1],
  jut: 0.45,
  rough: 0.2,
  channel: { gap: 0.14, side: 0.25, wall: 1.1, step: 0.7, bite: 0.1, most: 0.27 },
  sunk: 1.4,
  most: 26,
  crown: [0.06, 0.2, 0.45, 0.75],
  wet: { side: 0.8, fade: 2.8, splash: 2.2 },
  stones: 26,
  gravel: 40,
  corners: 45,
  clear: { aside: 0.7, size: 1.7 },
  solid: { radius: 0.75, pitch: 0.55, split: 0.62, low: 0.35, high: 1.1, seen: 0.45 },
} as const

export const cragLook = {
  dry: 200,
  wet: 100,
  soaked: [0.33, 0.36, 0.37],
  bleached: 1.16,
  hollow: 0.62,
  moss: 0.85,
  gloss: 0.32,
  glint: 0.05,
} as const

export function fallRise(world: World, foot: Waterfall['foot'], facing: Waterfall['facing']) {
  const { fit } = cragLayout
  return Math.max(
    waterfallLayout.lowest,
    world.height(foot.x - facing.x * fit, foot.s - facing.s * fit) - foot.y,
  )
}

export function cragged(world: World) {
  const { falls, sheer } = landscapeProfiles[world.settings.landscape]
  return falls > 0 && sheer === undefined
}

function chance(a: number, b: number, salt: number) {
  const value = Math.sin(a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453
  return value - Math.floor(value)
}

const between = (range: readonly [number, number], share: number) =>
  range[0] + (range[1] - range[0]) * share

function ripple(across: number, y: number, salt: number) {
  return (
    Math.sin(across * 0.83 + y * 0.31 + salt) * 0.5 +
    Math.sin(across * 1.71 - y * 0.93 + salt * 2.3) * 0.3 +
    Math.sin(across * 0.47 + y * 1.57 + salt * 4.1) * 0.35
  )
}

export function waterTop(height: number) {
  return height * waterfallLook.lip.rim - waterfallLook.lip.notch
}

const swing = (share: number) => {
  const { back, leap } = waterfallLook.lip
  return back + Math.sqrt(share) * leap + share * share * 1.2
}

export function waterDrop(world: World, fall: Waterfall, ahead = swing(1)) {
  const { foot, facing } = fall
  const ground = world.height(foot.x + facing.x * ahead, foot.s + facing.s * ahead)
  return Math.max(0.3, foot.y - ground)
}

export function waterShare(height: number, y: number, drop = 0.3) {
  const top = waterTop(height)
  return THREE.MathUtils.clamp((top - y) / (top + drop), 0, 1)
}

export function waterReach(height: number, y: number, drop = 0.3) {
  const rows = 9
  const at = waterShare(height, y, drop) * rows
  const row = Math.min(rows - 1, Math.floor(at))
  return THREE.MathUtils.lerp(swing(row / rows), swing((row + 1) / rows), at - row)
}

export interface CragTones {
  base: THREE.Color
  light: THREE.Color
  grove: number
}

interface Block {
  from: number
  to: number
  lift: number
  jut: number
  shift: number
}

interface Station {
  across: number
  block: number
  crack: number
}

export class CragShape {
  readonly blocks: Block[] = []
  readonly stations: Station[] = []
  readonly beds: number[] = []
  readonly wide: readonly [number, number]
  readonly slot: number
  readonly key: number
  readonly drop: number

  constructor(
    readonly fall: Waterfall,
    private world?: World,
  ) {
    const { half, block, bed, deep, finest } = cragLayout
    this.key = (fall.id | 0) * 1.37 + (world?.settings.seed ?? 0) * 0.013
    const rng = random((fall.id | 0) * 9176 + (world?.settings.seed ?? 0) * 31 + 7)
    const wide = [fall.span * between(half, rng()), fall.span * between(half, rng())] as const
    this.wide = wide
    this.drop = world ? waterDrop(world, fall) : 0.3
    this.slot = (fall.width || waterfallLayout.width) * 0.4
    const edges: number[] = []
    for (const [index, reach] of wide.entries()) {
      const way = index ? 1 : -1
      let at = this.slot + cragLayout.channel.side + cragLayout.channel.wall
      while (at < reach) {
        edges.push(at * way)
        at += between(block, rng())
      }
      edges.push(Math.max(at, reach + 0.5) * way)
    }
    edges.sort((a, b) => a - b)
    for (let index = 0; index + 1 < edges.length; index++) {
      const from = edges[index] as number
      const to = edges[index + 1] as number
      const beside =
        edges[index - 1] === undefined ? false : Math.abs(from + to) / 2 < 4 + this.slot
      this.blocks.push({
        from,
        to,
        lift: beside ? 0.25 + rng() * 0.7 : (rng() - 0.62) * 2.4,
        jut: (rng() - 0.45) * 0.9,
        shift: (rng() - 0.5) * 0.9,
      })
    }
    this.place()
    let y = fall.height + 2
    const low = -deep
    const coarse = Math.max(1, (y + deep) / finest)
    while (y > low) {
      this.beds.push(y)
      y -= between(bed, rng()) * (y < 0 ? 1.5 : 1) * coarse
    }
    this.beds.push(y)
    this.beds.reverse()
  }

  private place() {
    const { gap, channel } = cragLayout
    for (const [index, block] of this.blocks.entries()) {
      const bay = block.from < 0 && block.to > 0
      const before = this.blocks[index - 1]
      if (before && !bay && !(before.from < 0 && before.to > 0))
        this.stations.push({ across: block.from, block: index, crack: 1 })
      if (bay) {
        const wall = this.slot + channel.side
        for (const share of [-1.0, -0.5, 0, 0.5, 1.0])
          this.stations.push({
            across: share * wall,
            block: index + (share < 0 ? -1 : 1),
            crack: 0,
          })
        for (const way of [-1, 1])
          for (const out of [0.45, 0.85])
            this.stations.push({
              across: way * (wall + channel.wall * out),
              block: index + way,
              crack: 0,
            })
        continue
      }
      const from = block.from + gap / 2
      const to = block.to - gap / 2
      for (const share of [0, 0.34, 0.68, 1])
        this.stations.push({
          across: from + (to - from) * share,
          block: index,
          crack: 0,
        })
    }
    this.stations.sort((a, b) => a.across - b.across)
  }

  hill(ahead: number, across: number) {
    const { foot, facing } = this.fall
    if (!this.world) return 0
    return (
      this.world.height(
        foot.x + facing.x * ahead - facing.s * across,
        foot.s + facing.s * ahead + facing.x * across,
      ) - foot.y
    )
  }

  outward(across: number) {
    const reach = across < 0 ? this.wide[0] : this.wide[1]
    return Math.min(1, Math.abs(across) / reach)
  }

  recede(across: number) {
    const out = this.outward(across)
    return (
      cragLayout.recede * out ** 2.1 +
      ripple(across * 0.55, 0, this.key) * 0.9 * Math.min(1, out * 2)
    )
  }

  channel(across: number, y: number) {
    const { side, wall } = cragLayout.channel
    const { height, width } = this.fall
    const half = width * (0.4 + waterShare(height, y, this.drop) * 0.26) + side
    return 1 - THREE.MathUtils.smoothstep(Math.abs(across), half, half + wall)
  }

  water(y: number) {
    return waterReach(this.fall.height, y, this.drop)
  }

  lean(y: number) {
    return this.water(y) + cragLayout.proud - Math.min(0, y) * cragLayout.splay
  }

  bed(y: number) {
    let low = 0
    while (low + 2 < this.beds.length && (this.beds[low + 1] as number) <= y) low++
    return low
  }

  face(across: number, y: number, station?: Station) {
    const block = station ? this.blocks[station.block] : undefined
    const course = this.bed(y)
    const bottom = this.beds[course] as number
    const top = this.beds[course + 1] as number
    const held = THREE.MathUtils.clamp((y - bottom) / (top - bottom), 0, 1)
    const middle = (bottom + top) / 2
    let out =
      this.lean(middle) -
      (held - 0.5) * (top - bottom) * cragLayout.ledge -
      this.recede(across) +
      ripple(across, y, this.key) * cragLayout.rough
    if (block && station) {
      const roll = chance(course, station.block, this.key)
      out += block.jut + (roll - 0.5) * 2 * cragLayout.jut + (roll > 0.88 ? 0.55 : 0)
      if (station.crack) {
        const split = chance(course, station.block, this.key + 3)
        out -= split < 0.22 ? 0.12 : between(cragLayout.crack, split)
      }
    }
    const bay = this.channel(across, y)
    const { gap, step, bite, most } = cragLayout.channel
    const trough = this.water(y)
    const clear = trough + gap * 2
    if (this.outward(across) < 0.35) out = Math.max(out, clear)
    if (bay <= 0) return out
    const worn =
      Math.min(most, (trough - this.water(top)) * step) +
      chance(course, 2, this.key + 5) * bite +
      Math.abs(ripple(across * 1.7, y * 1.3, this.key + 5)) * 0.05
    return THREE.MathUtils.lerp(out, trough - gap - worn, bay)
  }

  crest(across: number, station?: Station) {
    const { height } = this.fall
    const block = station ? this.blocks[station.block] : undefined
    const middle = block ? (block.from + block.to) / 2 : across
    const out = THREE.MathUtils.lerp(this.outward(across), this.outward(middle), cragLayout.stepped)
    let top =
      height * (1 - cragLayout.shoulder * out ** 1.5) +
      (block?.lift ?? 0) * (1 - out ** 2) +
      ripple(across * 1.9, height, this.key + 9) * 0.22
    if (station?.crack) top -= 0.35 + chance(station.block, 1, this.key) * 0.5
    const bay = this.channel(across, height)
    top = THREE.MathUtils.lerp(top, waterTop(height) - cragLayout.channel.gap, bay)
    const sinking = THREE.MathUtils.smoothstep(out, 0.62, 1)
    if (sinking > 0) {
      const buried = this.hill(this.face(across, top, station), across) - 0.9
      top = THREE.MathUtils.lerp(top, Math.min(top, buried), sinking)
    }
    return top
  }

  crown(across: number) {
    const { height } = this.fall
    const bay = this.channel(across, height)
    const level = height * (1 - cragLayout.shoulder * this.outward(across) ** 1.5) - 0.2
    return THREE.MathUtils.lerp(level, waterTop(height) + 0.1, bay * 0.6)
  }

  wetness(across: number, y: number) {
    const { side, fade, splash } = cragLayout.wet
    const { width, height } = this.fall
    const low = 1 - THREE.MathUtils.smoothstep(y, 0, height * 0.35)
    const from =
      width * 0.5 +
      side +
      low * splash +
      ripple(across * 1.3, y * 1.1, this.key + 7) * 1.1 +
      (chance(this.bed(y), across < 0 ? 0 : 1, this.key + 8) - 0.5) * 1.2
    return 1 - THREE.MathUtils.smoothstep(Math.abs(across), from, from + fade + low * splash)
  }
}

export interface CragPoint {
  ahead: number
  y: number
  hollow: number
}

export interface CragColumn {
  across: number
  crack: number
  points: CragPoint[]
  crest: number
  front: number | null
  back: number | null
}

const risers = [0.03, 0.5, 0.95] as const

export function cragColumn(shape: CragShape, station: Station): CragColumn {
  const { beds, blocks } = shape
  const { across } = station
  const { tilt, sunk, most, crown, solid } = cragLayout
  const shift = (blocks[station.block]?.shift ?? 0) + across * tilt
  const bay = shape.channel(across, 0)
  const slip = shift * (1 - bay)
  const crest = shape.crest(across, station)
  let base = crest
  for (let y = crest; y > (beds[0] as number); y -= 0.7) {
    base = y
    if (shape.hill(shape.face(across, y - slip, station), across) > y + sunk) break
  }
  const points: CragPoint[] = []
  for (let course = 0; course + 1 < beds.length; course++) {
    const bottom = beds[course] as number
    const top = beds[course + 1] as number
    for (const riser of risers) {
      const level = bottom + (top - bottom) * riser
      const y = THREE.MathUtils.clamp(level + slip, base, crest)
      points.push({
        ahead: shape.face(across, y - slip, station),
        y,
        hollow: Math.max(station.crack * 0.9, riser < 0.1 ? 0.3 : 0),
      })
    }
  }
  const lip = points[points.length - 1]?.ahead ?? 0
  const settle = Math.min(shape.crown(across), crest + 0.6 * (1 - shape.outward(across) ** 3))
  let away = 0.8
  while (away < most && shape.hill(lip - away, across) < settle) away += 0.8
  const end = shape.hill(lip - away, across)
  for (const share of crown) {
    const settled = THREE.MathUtils.smoothstep(share, 0, 0.42)
    const level = THREE.MathUtils.lerp(crest, settle, settled)
    points.push({
      ahead: lip - away * share,
      y: level + ripple(across * 0.9, away * share, shape.key + 2) * 0.2 * settled,
      hollow: station.crack * 0.7 * (1 - settled),
    })
  }
  points.push({ ahead: lip - away, y: Math.min(Math.max(crest, settle), end) - 0.15, hollow: 0 })
  points.push({
    ahead: lip - away - 1.2,
    y: Math.min(Math.max(crest, settle), shape.hill(lip - away - 1.2, across)) - 1.2,
    hollow: 0,
  })
  if (shape.outward(across) >= 1)
    for (const point of points) point.y = Math.min(point.y, shape.hill(point.ahead, across) - 0.4)
  let front: number | null = null
  let back: number | null = null
  let last: { ahead: number; over: number } | null = null
  for (const point of points) {
    const next = { ahead: point.ahead, over: point.y - shape.hill(point.ahead, across) }
    const from = last ?? next
    const rise = next.over - from.over
    const ahead = (over: number) =>
      from.ahead +
      (next.ahead - from.ahead) *
        (Math.abs(rise) < 1e-6 ? 1 : THREE.MathUtils.clamp((over - from.over) / rise, 0, 1))
    const bottom = Math.min(from.over, next.over)
    const top = Math.max(from.over, next.over)
    if (top >= solid.low && bottom <= solid.high)
      front = Math.max(
        front ?? Number.NEGATIVE_INFINITY,
        ahead(Math.max(bottom, solid.low)),
        ahead(Math.min(top, solid.high)),
      )
    if (top >= solid.seen)
      back = Math.min(
        back ?? Number.POSITIVE_INFINITY,
        ahead(Math.max(bottom, solid.seen)),
        ahead(top),
      )
    last = next
  }
  if (front === null && back !== null) front = lip
  if (back === null) front = null
  return { across, crack: station.crack, points, crest, front, back }
}

interface Stone {
  x: number
  s: number
  y: number
  size: number
  yaw: number
  flat: number
  proud: number
}

export function* stoneSteps(shape: CragShape, columns: readonly CragColumn[], world: World) {
  const { fall } = shape
  const { foot, facing, path } = fall
  const rng = random((fall.id | 0) * 5119 + world.settings.seed * 17 + 3)
  const stones: Stone[] = []
  const pool = fall.width * 1.9
  for (let index = 0; index < cragLayout.stones + cragLayout.gravel; index++) {
    if (index % 5 === 4) yield
    const small = index >= cragLayout.stones
    const size = small ? 0.12 + rng() * 0.2 : 0.28 + rng() ** 2.4 * 0.75
    const turn = rng()
    const spread = rng()
    let across = 0
    let ahead = 0
    if (index % 3) {
      const angle = (turn - 0.5) * 2.7
      const reach = pool * (0.78 + spread * 0.55)
      across = Math.sin(angle) * reach
      ahead = 3.4 + Math.cos(angle) * reach
    } else {
      const column = columns[Math.floor(turn * columns.length)]
      if (!column || column.front === null) continue
      across = column.across
      ahead = column.front + 0.2 + spread * spread * 3.2
    }
    const yaw = rng() * Math.PI
    const flat = 0.55 + rng() * 0.35
    const x = foot.x + facing.x * ahead - facing.s * across
    const s = foot.s + facing.s * ahead + facing.x * across
    const { clear } = cragLayout
    if (Math.abs(across) < fall.width * clear.aside + size * clear.size && ahead < pool + size)
      continue
    if (path.some((point) => Math.hypot(point.x - x, point.s - s) < fall.width * 0.65 + size))
      continue
    const downhill = world.height(x + facing.x * size, s + facing.s * size)
    const lowest = Math.min(downhill, world.height(x, s))
    const y = (world.height(x, s) + lowest) / 2 + size * flat * 0.45
    stones.push({ x, s, y, size, yaw, flat, proud: y + size * flat - lowest })
  }
  return stones
}

const heldSolids = new WeakMap<Waterfall, Trunk[]>()

function* solidSteps(
  shape: CragShape,
  columns: readonly CragColumn[],
  stones: readonly Stone[],
): Steps<Trunk[]> {
  const { foot, facing } = shape.fall
  const { radius, pitch } = cragLayout.solid
  const solids: Trunk[] = []
  const line = (side: 'front' | 'back', spacing: number) => {
    let last: { across: number; ahead: number } | null = null
    for (const column of columns) {
      const edge = column[side]
      if (edge === null || column.crack) continue
      const { across } = column
      const ahead = edge + (side === 'front' ? -radius : radius)
      if (last && Math.hypot(across - last.across, ahead - last.ahead) < spacing) continue
      last = { across, ahead }
      solids.push({
        x: foot.x + facing.x * ahead - facing.s * across,
        s: foot.s + facing.s * ahead + facing.x * across,
        radius,
        top: foot.y + column.crest,
        material: 'rock',
      })
    }
  }
  line('front', pitch)
  yield
  line('back', pitch * 2)
  for (const stone of stones)
    if (stone.size > 0.45 || stone.proud > cragLayout.solid.seen) {
      const rise = stone.size * stone.flat * 1.35
      const apart = rise > cragLayout.solid.split ? stone.size * 0.35 : 0
      for (const step of apart ? [-apart, apart] : [0])
        solids.push({
          x: stone.x + Math.cos(stone.yaw) * step,
          s: stone.s + Math.sin(stone.yaw) * step,
          radius: stone.size * 0.95,
          rise,
          top: stone.y + stone.size * stone.flat,
          material: 'rock',
        })
    }
  return solids
}

export function* cragFootprintSteps(fall: Waterfall, world?: World): Steps<Trunk[]> {
  const known = heldSolids.get(fall)
  if (known) return known
  const shape = new CragShape(fall, world)
  const columns: CragColumn[] = []
  for (const [index, station] of shape.stations.entries()) {
    if (index) yield
    columns.push(cragColumn(shape, station))
  }
  yield
  const stones = world ? yield* stoneSteps(shape, columns, world) : []
  yield
  return yield* solidSteps(shape, columns, stones)
}

export function cragFootprint(fall: Waterfall, world?: World) {
  return finished(cragFootprintSteps(fall, world))
}

class CragWriter {
  position = new Float32Array(0)
  color = new Float32Array(0)
  uv = new Float32Array(0)
  soak = new Float32Array(0)
  hollow = new Float32Array(0)
  indices = new Uint16Array(0)
  count = 0
  corners = 0
  private tint = new THREE.Color()
  private snow = new THREE.Color('#dae0dc')
  private snowLine: number | null

  constructor(
    world: World,
    private anchor: number,
    private tones: CragTones,
  ) {
    this.snowLine = landscapeProfiles[world.settings.landscape].snowLine
  }

  *reserve(room: number): Steps<void> {
    this.position = new Float32Array(room * 3)
    yield
    this.color = new Float32Array(room * 3)
    yield
    this.uv = new Float32Array(room * 2)
    this.soak = new Float32Array(room)
    yield
    this.hollow = new Float32Array(room)
    this.indices = new Uint16Array(room * 6)
  }

  vertex(x: number, y: number, s: number, wet: number, hollow: number) {
    const { snowLine, position, color, uv } = this
    const here = this.count++
    const at = here * 3
    const variation =
      0.32 + Math.sin(x * 0.038 + s * 0.017) * 0.14 + Math.cos(x * 0.08 - s * 0.08) * 0.055
    const tint = this.tint.copy(this.tones.base).lerp(this.tones.light, variation)
    if (snowLine !== null && y > snowLine)
      tint.lerp(this.snow, Math.min(1, (y - snowLine) / 80) * 0.55)
    position[at] = x
    position[at + 1] = y
    position[at + 2] = this.anchor - s
    color[at] = tint.r
    color[at + 1] = tint.g
    color[at + 2] = tint.b
    uv[here * 2] = x / 7
    uv[here * 2 + 1] = s / 7 - Math.floor(this.anchor / 7)
    this.soak[here] = cragLook.dry + wet * cragLook.wet
    this.hollow[here] = hollow
    return here
  }

  face(a: number, b: number, c: number) {
    const { position, indices } = this
    const atA = a * 3
    const atB = b * 3
    const atC = c * 3
    const x = position[atA] as number
    const y = position[atA + 1] as number
    const z = position[atA + 2] as number
    const ux = (position[atB] as number) - x
    const uy = (position[atB + 1] as number) - y
    const uz = (position[atB + 2] as number) - z
    const vx = (position[atC] as number) - x
    const vy = (position[atC + 1] as number) - y
    const vz = (position[atC + 2] as number) - z
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    if (nx * nx + ny * ny + nz * nz <= 1e-8) return
    indices[this.corners++] = a
    indices[this.corners++] = b
    indices[this.corners++] = c
  }
}

const stoneRings = [
  { y: -1, girth: 0.92 },
  { y: 0.35, girth: 1 },
  { y: 1, girth: 0.62 },
] as const
const pebbleRings = [stoneRings[0], stoneRings[2]] as const
const spots = new Float64Array(45)

function layStone(writer: CragWriter, stone: Stone, wet: number, salt: number) {
  const cos = Math.cos(stone.yaw)
  const sin = Math.sin(stone.yaw)
  const small = stone.size < 0.26
  const around = small ? 4 : 5
  const levels = small ? pebbleRings : stoneRings
  let at = 0
  for (let level = 0; level < levels.length; level++) {
    const { y, girth } = levels[level] as (typeof stoneRings)[number]
    for (let corner = 0; corner < around; corner++) {
      const angle = ((corner + chance(corner, salt, 6) * 0.45) / around) * Math.PI * 2
      const out = stone.size * girth * (0.85 + chance(corner, salt, level) * 0.4)
      const along = Math.cos(angle) * out * 1.25
      const beside = Math.sin(angle) * out
      spots[at++] = stone.x + along * cos - beside * sin
      spots[at++] =
        stone.y + (y + (chance(corner, salt, level + 9) - 0.5) * 0.5) * stone.size * stone.flat
      spots[at++] = stone.s + along * sin + beside * cos
    }
  }
  const lay = (level: number, corner: number) => {
    const from = (level * around + (corner % around)) * 3
    return writer.vertex(
      spots[from] as number,
      spots[from + 1] as number,
      spots[from + 2] as number,
      wet,
      level ? 0 : 0.5,
    )
  }
  for (let level = 0; level + 1 < levels.length; level++)
    for (let corner = 0; corner < around; corner++) {
      const a = lay(level, corner)
      const b = lay(level, corner + 1)
      const c = lay(level + 1, corner + 1)
      const d = lay(level + 1, corner)
      writer.face(a, b, c)
      writer.face(a, c, d)
    }
  const rim = writer.count
  for (let corner = 0; corner < around; corner++) lay(levels.length - 1, corner)
  for (let corner = 1; corner + 1 < around; corner++)
    writer.face(rim, rim + corner, rim + corner + 1)
}

const normalBatch = 600

function* normalSteps(position: Float32Array, indices: Uint16Array): Steps<Float32Array> {
  const normal = new Float32Array(position.length)
  for (let at = 0; at < indices.length; at += 3) {
    if (at && at % normalBatch === 0) yield
    const a = (indices[at] as number) * 3
    const b = (indices[at + 1] as number) * 3
    const c = (indices[at + 2] as number) * 3
    const ux = (position[b] as number) - (position[a] as number)
    const uy = (position[b + 1] as number) - (position[a + 1] as number)
    const uz = (position[b + 2] as number) - (position[a + 2] as number)
    const vx = (position[c] as number) - (position[a] as number)
    const vy = (position[c + 1] as number) - (position[a + 1] as number)
    const vz = (position[c + 2] as number) - (position[a + 2] as number)
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    normal[a] = (normal[a] as number) + nx
    normal[a + 1] = (normal[a + 1] as number) + ny
    normal[a + 2] = (normal[a + 2] as number) + nz
    normal[b] = (normal[b] as number) + nx
    normal[b + 1] = (normal[b + 1] as number) + ny
    normal[b + 2] = (normal[b + 2] as number) + nz
    normal[c] = (normal[c] as number) + nx
    normal[c + 1] = (normal[c + 1] as number) + ny
    normal[c + 2] = (normal[c + 2] as number) + nz
  }
  yield
  for (let at = 0; at < normal.length; at += 3) {
    if (at && at % (normalBatch * 3) === 0) yield
    const x = normal[at] as number
    const y = normal[at + 1] as number
    const z = normal[at + 2] as number
    const length = Math.sqrt(x * x + y * y + z * z)
    if (length < 1e-9) normal[at + 1] = 1
    else {
      normal[at] = x / length
      normal[at + 1] = y / length
      normal[at + 2] = z / length
    }
  }
  return normal
}

export function* cragSteps(
  world: World,
  fall: Waterfall,
  tones: CragTones,
  anchor: number,
): Steps<THREE.BufferGeometry> {
  const { foot, facing } = fall
  const shape = new CragShape(fall, world)
  yield
  const rows = (shape.beds.length - 1) * risers.length + cragLayout.crown.length + 2
  const room =
    shape.stations.length * rows + (cragLayout.stones + cragLayout.gravel) * cragLayout.corners
  const writer = new CragWriter(world, anchor, tones)
  yield* writer.reserve(room)
  const columns: CragColumn[] = []
  for (let index = 0; index < shape.stations.length; index++) {
    yield
    const column = cragColumn(shape, shape.stations[index] as Station)
    columns.push(column)
    yield
    const { across, points } = column
    for (let row = 0; row < points.length; row++) {
      const { ahead, y, hollow } = points[row] as CragPoint
      const here = writer.vertex(
        foot.x + facing.x * ahead - facing.s * across,
        foot.y + y,
        foot.s + facing.s * ahead + facing.x * across,
        shape.wetness(across, y),
        hollow,
      )
      if (!index || !row) continue
      const beside = here - rows
      writer.face(beside - 1, here - 1, beside)
      writer.face(beside, here - 1, here)
    }
  }
  yield
  const stones = yield* stoneSteps(shape, columns, world)
  for (let index = 0; index < stones.length; index++) {
    if (index % 5 === 0) yield
    const stone = stones[index] as Stone
    const away = Math.hypot(stone.x - foot.x - facing.x * 3.4, stone.s - foot.s - facing.s * 3.4)
    layStone(writer, stone, away < fall.width * 1.9 + stone.size ? 0.5 : 0, index + shape.key)
  }
  yield
  heldSolids.set(fall, yield* solidSteps(shape, columns, stones))
  yield
  const { count } = writer
  const position = writer.position.slice(0, count * 3)
  const indices = writer.indices.slice(0, writer.corners)
  yield
  const normal = yield* normalSteps(position, indices)
  const geometry = new THREE.BufferGeometry()
  const lay = (name: string, values: Float32Array, size: number) =>
    geometry.setAttribute(name, new THREE.BufferAttribute(values, size))
  lay('position', position, 3)
  lay('normal', normal, 3)
  yield
  lay('color', writer.color.slice(0, count * 3), 3)
  yield
  lay('uv', writer.uv.slice(0, count * 2), 2)
  yield
  lay('roadDistance', writer.soak.slice(0, count), 1)
  lay('bankHeight', writer.hollow.slice(0, count), 1)
  yield
  lay('groveCover', new Float32Array(count).fill(tones.grove), 1)
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.addGroup(0, writer.corners, 0)
  return geometry
}
