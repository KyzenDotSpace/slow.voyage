import * as THREE from 'three'
import type { Boulder } from './boulders'
import type { CutColumn, CutRow } from './cut-face'
import { chance, cutGround, cutLayout, cutSurface, drift } from './cut-face'
import { latticeValue, smoothStep } from './field'
import { type Landscape, landscapeProfiles } from './landscapes'
import { snowLies } from './snow'
import { clamp, type World } from './world'

export interface Growth {
  code: number
  body: number
  stones: readonly [string, string, string]
  soil: string
  leaf: readonly [string, string]
  bank: number
  carpet: number
  hang: readonly [least: number, most: number]
  foot: readonly [least: number, most: number]
  moss: number
  mound: number
  blades: number
  leaves: number
  roots: number
  plants: {
    lip: readonly string[]
    ledge: readonly string[]
    foot: readonly string[]
    share: readonly [lip: number, ledge: number, foot: number]
    size: readonly [lip: number, ledge: number, foot: number]
  }
}

export const growths: Partial<Record<Landscape, Growth>> = {
  forest: {
    code: 10,
    body: 10,
    stones: ['#2c2c27', '#37342c', '#413a2f'],
    soil: '#2f2216',
    leaf: ['#33401b', '#5c6f2c'],
    bank: 0.2,
    carpet: 0.26,
    hang: [0.04, 0.42],
    foot: [0.02, 0.24],
    moss: 0.8,
    mound: 0.16,
    blades: 3.4,
    leaves: 0.25,
    roots: 1.3,
    plants: {
      lip: ['swordLarge', 'swordWide', 'swordSmall', 'swordWide'],
      ledge: ['swordSmall', 'swordSmall', 'swordWide'],
      foot: ['swordWide', 'swordLarge'],
      share: [0.5, 0.34, 0.16],
      size: [0.8, 0.62, 0.8],
    },
  },
  jungle: {
    code: 20,
    body: 10,
    stones: ['#34332c', '#3f3b31', '#494233'],
    soil: '#4a291a',
    leaf: ['#1d3513', '#548229'],
    bank: -0.62,
    carpet: 0.36,
    hang: [0.06, 0.8],
    foot: [0.04, 0.42],
    moss: 0.7,
    mound: 0.62,
    blades: 3,
    leaves: 1,
    roots: 0.8,
    plants: {
      lip: ['fernTall', 'fernWide', 'fernWide', 'calathea'],
      ledge: ['fernSmall', 'fernSmall', 'fernWide', 'calathea'],
      foot: ['fernTall', 'fernWide', 'calathea'],
      share: [0.38, 0.42, 0.2],
      size: [0.85, 0.8, 0.95],
    },
  },
}

export const wildClear = 0.34

export const boulderCells = [
  { wide: 3.5, high: 2.7, proud: 1.45, kept: 0.82 },
  { wide: 1.7, high: 1.35, proud: 0.62, kept: 0.7 },
] as const

export function growthOf(world: World) {
  return growths[world.settings.landscape]
}

function field(along: number, up: number, seed: number, salt: number) {
  const a = Math.floor(along)
  const b = Math.floor(up)
  const u = smoothStep(along - a)
  const v = smoothStep(up - b)
  const at = (x: number, y: number) => latticeValue(x, y * 31 + salt, seed)
  const low = at(a, b) * (1 - u) + at(a + 1, b) * u
  const high = at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u
  return low * (1 - v) + high * v
}

export function boulderField(along: number, up: number, side: number, seed: number) {
  let most = 0
  for (const [scale, { wide, high, proud, kept }] of boulderCells.entries()) {
    const a = along / wide
    const b = up / high
    const column = Math.floor(a)
    const row = Math.floor(b)
    for (let x = column - 1; x <= column + 1; x++)
      for (let y = row - 1; y <= row + 1; y++) {
        const salt = y * 13 + side * 5 + scale * 400 + 900
        if (chance(x, salt, seed + 201) > kept) continue
        const size = 0.55 + chance(x, salt, seed + 202) * 0.6
        const across = a - x - 0.2 - chance(x, salt, seed + 203) * 0.6
        const over = b - y - 0.2 - chance(x, salt, seed + 204) * 0.6
        const lean = (chance(x, salt, seed + 205) - 0.5) * 0.9
        const reach = Math.hypot(across + over * lean, over * (1.1 - lean * lean * 0.5)) / size
        if (reach >= 1) continue
        const stand = proud * (0.45 + chance(x, salt, seed + 206) * 0.75)
        most = Math.max(most, stand * Math.sqrt(1 - reach * reach) ** 0.8)
      }
  }
  return most
}

export function bankAt(growth: Growth, s: number, side: number, seed: number) {
  const wave = drift(s / 17, seed + 211, side) * 0.75 + drift(s / 6.3, seed + 212, side) * 0.25
  return smoothStep(clamp((wave - growth.bank) / 0.22 + 0.5, 0, 1))
}

type Tone = readonly [number, number, number]

const linear = new Map<string, Tone>()

function toneOf(hex: string): Tone {
  let tone = linear.get(hex)
  if (!tone) {
    const { r, g, b } = new THREE.Color(hex)
    tone = [r, g, b]
    linear.set(hex, tone)
  }
  return tone
}

function mixed(a: Tone, b: Tone, share: number): Tone {
  return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share]
}

export function wildRows(world: World, growth: Growth, column: CutColumn, side: number): CutRow[] {
  const seed = world.shapeSeed
  const { index, s, presence, base, crest, thin } = column
  const { bury, front } = cutLayout
  const { body, code, stones } = growth
  const height = (away: number) => cutGround(column, away)
  const foot = height(base)
  const top = height(crest)
  const tall = top - foot
  const seam = index % cutLayout.repeat === 0
  const sheer = crest >= cutLayout.probe.to - 0.01
  const sink = (value: number) => value * presence - bury * (1 - presence)
  const awayAt = (level: number) => {
    let low = base
    let high = crest
    for (let pass = 0; pass < 7; pass++) {
      const middle = (low + high) / 2
      if (height(middle) < level) low = middle
      else high = middle
    }
    return low
  }
  const bank = Math.max(bankAt(growth, s, side, seed), (1 - thin) * 1.2)
  const earthy = Math.min(1, bank)
  const cover = Math.min(tall * 0.3, 0.55 + 0.35 * drift(s / 4.3, seed + 221, side))
  const swell = drift(s / 7.7, seed + 222, side) * 0.24 + drift(s / 2.9, seed + 223, side) * 0.12
  const channel = Math.abs(drift(s / 1.9, seed + 224, side))
  const hung =
    growth.hang[0] +
    (growth.hang[1] - growth.hang[0]) *
      clamp(
        0.5 + drift(s / 3.3, seed + 225, side) * 0.7 + drift(s / 1.4, seed + 226, side) * 0.35,
        0,
        1,
      )
  const grown =
    growth.foot[0] +
    (growth.foot[1] - growth.foot[0]) * clamp(0.5 + drift(s / 2.4, seed + 227, side) * 0.8, 0, 1)
  const reach = tall - cover
  const outs: number[] = []
  const lushness: number[] = []
  const levels: number[] = []
  for (let row = 0; row < body; row++) {
    const loose =
      row && row < body - 1 ? (chance(index, row * 3 + side, seed + 231) - 0.5) * 0.6 : 0
    const share = (row + loose) / (body - 1)
    const level = foot + reach * share
    levels.push(level)
    const rock =
      0.3 +
      0.22 * Math.sin(Math.PI * Math.min(1, share + 0.2)) +
      boulderField(s, level + column.level, side, seed) +
      (chance(index, row, seed + 232) - 0.5) * 0.12
    const scoop = 0.3 * Math.sin(Math.PI * clamp((share - 0.35) / 0.65, 0, 1))
    const soil =
      0.62 -
      scoop +
      0.34 * (1 - share) ** 2 -
      (1 - channel) ** 5 * 0.34 +
      field(s / 1.6, level / 1.3, seed, side + 240) * 0.13
    const lush = Math.max(
      smoothStep(clamp((share - 1 + hung) / 0.16 + 0.5, 0, 1)),
      smoothStep(clamp((grown - share) / 0.14 + 0.5, 0, 1)),
      clamp(growth.carpet + field(s / 2.6, level / 1.9, seed, 260 + side) * 0.62, 0, 1),
    )
    lushness.push(lush)
    const mound =
      lush *
      growth.mound *
      (0.2 + 0.8 * Math.abs(field(s / 1.15, level / 0.95, seed, 270 + side)) * 1.6)
    outs.push((rock + (soil - rock) * earthy + swell + mound) * (0.4 + 0.6 * Math.min(1, thin)))
  }
  const rows: CutRow[] = []
  const upper = smoothStep(clamp((tall - 0.8) / 1.4, 0, 1))
  for (let row = 0; row < body; row++) {
    const share = row / (body - 1)
    const level = levels[row] ?? foot
    const out = outs[row] ?? 0
    const under = outs[row - 1] ?? out
    const over = outs[row + 1] ?? out
    const mould = Math.max(
      earthy,
      smoothStep(clamp((share - 0.68) / 0.3 + field(s / 2.2, level, seed, 250 + side) * 0.5, 0, 1)),
    )
    const pick = chance(Math.floor(s / 2.3 + share), row >> 1, seed + 233) * 1.999
    const stone = mixed(
      toneOf(stones[Math.floor(pick)] ?? stones[0]),
      toneOf(stones[Math.floor(pick) + 1] ?? stones[2]),
      pick % 1,
    )
    const tone = mixed(stone, toneOf(growth.soil), mould)
    const ledge = smoothStep(clamp((out - over - 0.04) / 0.34, 0, 1))
    const hollow = clamp((under + over) / 2 - out, -0.5, 0.5)
    const lush = Math.max(ledge * growth.moss, lushness[row] ?? 0)
    const away = awayAt(level) - sink(Math.max(wildClear, out))
    rows.push({
      away: Math.max(front, away),
      y: level,
      surface: code + cutSurface.rock + mould,
      tone: [tone[0], tone[1], lush * upper + (1 - upper) * 0.85],
      shade: clamp(1 - hollow * 1.4, 0.45, 1.25) * (0.9 + 0.2 * chance(index, row, seed + 234)),
      course: row >> 1,
      along: seam
        ? 0
        : (chance((index + 1) >> 1, row * 5 + side, seed + 235) - 0.5) * 0.5 * presence,
    })
  }
  const first = rows[0]
  if (first) {
    first.along = 0
    first.y = Math.min(first.y, height(first.away)) - bury
    first.shade *= 0.6
  }
  const crown = 0.5 + 0.5 * drift(s / 2.1, seed + 236, side)
  const proud = 0.26 + crown * 0.5 + swell * 0.4
  const lip = sheer ? 0.24 : proud
  const rise = (sheer ? 0.02 : 0.05 + crown * 0.3) * presence
  const soil = toneOf(growth.soil)
  const last = outs[body - 1] ?? wildClear
  rows.push({
    away: Math.max(
      front,
      awayAt(top - cover * 0.55) - sink(Math.max(wildClear, Math.min(last, lip - 0.1))),
    ),
    y: top - cover * 0.6,
    surface: code + cutSurface.earth,
    tone: [soil[0], soil[1], clamp(hung * 1.6 - 0.2, 0, 1)],
    shade: 0.62,
    course: body,
    along: 0,
  })
  rows.push({
    away: Math.max(front, crest - sink(lip + 0.06)),
    y: top - 0.12 * presence + rise * 0.4,
    surface: code + cutSurface.earth + 0.5,
    tone: [soil[0], soil[1], 0.75],
    shade: 0.85,
    course: body,
    along: 0,
  })
  rows.push({
    away: Math.max(front, crest - sink(lip - 0.12)),
    y: top + rise - bury * (1 - presence),
    surface: code + cutSurface.turf,
    tone: [soil[0], soil[1], 1],
    shade: 1,
    course: body,
    along: 0,
  })
  const back = Math.min(cutLayout.probe.to, crest + 1)
  rows.push({
    away: back,
    y: height(back) - 0.2,
    surface: code + cutSurface.turf,
    tone: [soil[0], soil[1], 1],
    shade: 1,
    course: body,
    along: 0,
  })
  return rows
}

export interface Neighbour {
  column: CutColumn
  rows: readonly CutRow[]
}

export function wildNormal(
  before: Neighbour,
  own: Neighbour,
  after: Neighbour,
  row: number,
  side: number,
  yaw: number,
  into: THREE.Vector3,
) {
  const near = before.rows[row]
  const far = after.rows[row]
  const low = own.rows[Math.max(0, row - 1)]
  const high = own.rows[Math.min(own.rows.length - 1, row + 1)]
  if (!near || !far || !low || !high) return into.set(0, 1, 0)
  const out1 = near.away - far.away
  const up1 = far.y + after.column.level - near.y - before.column.level
  const on1 = after.column.s + far.along - before.column.s - near.along
  const out2 = low.away - high.away
  const up2 = high.y - low.y
  const on2 = high.along - low.along
  let out = up2 * on1 - on2 * up1
  let up = on2 * out1 - out2 * on1
  let on = out2 * up1 - up2 * out1
  if (out + up < 0) {
    out = -out
    up = -up
    on = -on
  }
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  return into
    .set(-side * cos * out - sin * on, Math.max(up, 0.02), side * sin * out - cos * on)
    .normalize()
}

export interface Strand {
  s: number
  away: number
  y: number
  out: number
  fall: number
  width: number
  sway: number
  tone: readonly [number, number, number]
  shade: number
}

export function rowAt(rows: readonly CutRow[], y: number) {
  for (let row = 1; row < rows.length - 2; row++) {
    const low = rows[row - 1] as CutRow
    const high = rows[row] as CutRow
    if (high.y < y) continue
    const share = clamp((y - low.y) / Math.max(1e-3, high.y - low.y), 0, 1)
    return low.away + (high.away - low.away) * share
  }
  return rows[rows.length - 2]?.away ?? 0
}

export function* strandsOf(
  world: World,
  growth: Growth,
  column: CutColumn,
  rows: readonly CutRow[],
  side: number,
): Generator<Strand> {
  const seed = world.shapeSeed
  const { index, s, presence } = column
  const edge = rows[rows.length - 2]
  const foot = rows[0]
  if (!edge || !foot || presence < 0.4) return
  const { column: pitch } = cutLayout
  const [dark, light] = growth.leaf.map(toneOf) as [Tone, Tone]
  const count = (rate: number, salt: number) =>
    Math.floor(rate * pitch + chance(index, salt + side, seed + 301))
  const tall = edge.y - foot.y
  const tufted = 0.5 + Math.max(0, drift(s / 2.3, seed + 302, side) + 0.3)
  const blades = count(growth.blades * tufted * 1.6, 7)
  for (let blade = 0; blade < blades; blade++) {
    const roll = (salt: number) => chance(index, blade * 13 + salt + side, seed + 303)
    const long = 0.28 + roll(2) * 0.42
    const low = roll(8) < 0.35
    const y = low ? foot.y + 0.4 + roll(9) * tall * 0.8 : edge.y - 0.02
    yield {
      s: s + roll(1) * pitch * 0.9,
      away: low ? rowAt(rows, y) + 0.02 : edge.away + 0.05,
      y,
      out: long * (0.35 + roll(3) * 0.45),
      fall: long * (roll(3) - 0.55) * 1.5,
      width: 0.05 + roll(4) * 0.06,
      sway: (roll(5) - 0.5) * 0.3,
      tone: mixed(dark, light, roll(6)),
      shade: 0.8 + roll(7) * 0.4,
    }
  }
  const vines = count(growth.leaves, 11)
  for (let vine = 0; vine < vines; vine++) {
    const start = (salt: number) => chance(index, vine * 41 + salt + side, seed + 306)
    const joints = 4 + Math.floor(start(1) * 6)
    const pitched = Math.min(0.42, (tall * (0.35 + 0.5 * start(2))) / joints)
    let along = s + start(3) * pitch
    for (let leaf = 0; leaf < joints; leaf++) {
      const roll = (salt: number) => chance(index, vine * 211 + leaf * 17 + salt + side, seed + 304)
      const y = edge.y + 0.02 - leaf * pitched
      along += (roll(1) - 0.5) * 0.16
      yield {
        s: along + (leaf % 2 ? 0.07 : -0.07),
        away: rowAt(rows, y) - 0.05,
        y,
        out: 0.1 + roll(3) * 0.14,
        fall: pitched * (0.9 + roll(4) * 0.5),
        width: 0.17 + roll(5) * 0.16,
        sway: (roll(6) - 0.5) * 0.3,
        tone: mixed(dark, light, 0.2 + roll(7) * 0.8),
        shade: 0.75 + roll(8) * 0.5,
      }
    }
  }
  const soil = toneOf(growth.soil)
  const pale = toneOf('#7d6a50')
  const roots = count(growth.roots, 13)
  for (let root = 0; root < roots; root++) {
    const roll = (salt: number) => chance(index, root * 19 + salt + side, seed + 305)
    const y = edge.y - 0.12 - roll(1) * tall * 0.22
    const long = Math.min(tall * 0.4, 0.5 + roll(2) * 1.3)
    const away = rowAt(rows, y)
    yield {
      s: s + roll(3) * pitch,
      away: away + 0.03,
      y,
      out: Math.max(0.08, away + 0.03 - rowAt(rows, y - long) + 0.03),
      fall: long,
      width: 0.05 + roll(4) * 0.09,
      sway: (roll(5) - 0.5) * 1.1,
      tone: mixed(soil, pale, 0.15 + roll(6) * 0.6),
      shade: 0.9,
    }
  }
}

export function wildPlants(
  world: World,
  growth: Growth,
  column: CutColumn,
  rows: readonly CutRow[],
  side: number,
  place: (away: number, along: number) => { x: number; s: number },
): Boulder[] {
  const list: Boulder[] = []
  const seed = world.shapeSeed
  const { index, presence, level } = column
  const edge = rows[rows.length - 2]
  const foot = rows[0]
  if (!edge || !foot || presence < 0.5 || snowLies(world.settings)) return list
  const kinds = landscapeProfiles[world.settings.landscape].kinds
  const yaw = world.road(column.s).yaw
  const thick = 0.55 + 0.9 * clamp(0.5 + drift(column.s / 5.2, seed + 321, side) * 0.8, 0, 1)
  const add = (part: 0 | 1 | 2, away: number, y: number, slope: number) => {
    const names = [growth.plants.lip, growth.plants.ledge, growth.plants.foot][part] ?? []
    const roll = (salt: number) => chance(index, part * 23 + salt + side, seed + 322)
    if (roll(1) > (growth.plants.share[part] ?? 0) * thick) return
    const kind = names[Math.floor(roll(2) * names.length)] ?? ''
    const spec = kinds[kind]
    if (!spec || spec.solid > 0) return
    const grow = spec.size[0] + roll(3) * (spec.size[1] - spec.size[0])
    const size = grow * (growth.plants.size[part] ?? 1)
    const point = place(away, (roll(4) - 0.5) * 0.7)
    list.push({
      kind,
      x: point.x,
      s: point.s,
      yaw: roll(5) * Math.PI * 2,
      size,
      radius: 0,
      rise: 0,
      ground: level + y - 0.05,
      slopeX: side * Math.cos(yaw) * slope,
      slopeS: side * Math.sin(yaw) * slope,
    })
  }
  add(0, edge.away, edge.y, 1.3)
  let best = -1
  let shelf = 0.12
  for (let row = 2; row < rows.length - 4; row++) {
    const step = (rows[row + 1]?.away ?? 0) - (rows[row]?.away ?? 0)
    if (step <= shelf) continue
    shelf = step
    best = row
  }
  if (best < 0) best = 2 + Math.floor(chance(index, 88 + side, seed + 323) * (rows.length - 7))
  const ledge = rows[best]
  if (ledge) add(1, ledge.away - 0.03, ledge.y, 1.5)
  add(
    2,
    Math.max(cutLayout.front + 0.35, foot.away - 0.05),
    Math.max(foot.y + cutLayout.bury, 0),
    0.5,
  )
  return list
}
