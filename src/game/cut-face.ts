import * as THREE from 'three'
import type { Boulder } from './boulders'
import type { Trunk } from './collision'
import { crossingAt } from './crossings'
import { growthOf, type Neighbour, strandsOf, wildNormal, wildPlants, wildRows } from './cut-growth'
import { farmClearing, farmLayout, farmstead } from './farmsteads'
import { latticeValue, smoothStep } from './field'
import { garageLayout, keptClear, prepareGarages } from './garages'
import { fieldTone, groundTones, type Landscape } from './landscapes'
import { roadLayout, roadPoint } from './road'
import { readyVillages, villageClearing } from './shores'
import { finished, type Steps } from './steps'
import {
  readyWaterfalls,
  type Waterfall,
  waterfallClearing,
  waterfallLayout,
  waterfallsNear,
} from './waterfalls'
import { clamp, type World } from './world'

export const cutSurface = { steel: 1, drilled: 1.8, rock: 2, earth: 3, turf: 4, blade: 5 } as const

export const cutLayout = {
  column: 0.75,
  repeat: 160,
  jitter: 0.12,
  pair: 0.4,
  probe: { from: 1, to: 8.5, step: 0.5 },
  front: 1.2,
  base: { near: 1.5, far: 2.5, rise: 0.3 },
  steep: 0.55,
  bury: 0.35,
  pull: 0.4,
  crossing: 14,
  gap: { span: 22, below: -0.45, soft: 0.25, thin: 0.8 },
  clear: 0.16,
  chunk: 20,
  kept: 4000,
  shear: 0.7,
  solid: {
    radii: [1, 0.7, 0.45],
    proud: 0.15,
    low: 0.2,
    high: 1.3,
    apart: 0.7,
    fill: 1.4,
    cap: 0.9,
    grain: 0.1,
  },
  close: { least: 0.3, lean: 0.6, most: 1.3, turn: 0.9 },
} as const

interface CutStyle {
  tones: readonly [string, string, string]
  soil: string
  blade: string
  courses: number
  relief: number
  thick: number
  mantle: number
  earth: number
  rise: readonly [least: number, full: number]
  drilled: number
  blades: number
  roots: number
}

const fuse = 0.34

export const cutStyles: Partial<Record<Landscape, CutStyle>> = {
  alpine: {
    tones: ['#74797c', '#90938f', '#a5a49b'],
    soil: '#5d523f',
    blade: '#7d8c45',
    courses: 9,
    relief: 0.7,
    thick: 0.5,
    mantle: 0.45,
    earth: 0.05,
    rise: [1.1, 2.4],
    drilled: 0.24,
    blades: 4,
    roots: 0,
  },
  fjord: {
    tones: ['#66686a', '#83827c', '#99938a'],
    soil: '#41382a',
    blade: '#7f8648',
    courses: 5,
    relief: 0.66,
    thick: 0.5,
    mantle: 0.5,
    earth: 0.06,
    rise: [1, 2],
    drilled: 0.24,
    blades: 5,
    roots: 0,
  },
  forest: {
    tones: ['#66645a', '#747063', '#807a69'],
    soil: '#665240',
    blade: '#5f7336',
    courses: 5,
    relief: 0.42,
    thick: 0.42,
    mantle: 0.7,
    earth: 0.72,
    rise: [0.9, 1.9],
    drilled: 0,
    blades: 6,
    roots: 1.1,
  },
  jungle: {
    tones: ['#6d5644', '#7f6148', '#8c6c52'],
    soil: '#a8653a',
    blade: '#53752d',
    courses: 5,
    relief: 0.4,
    thick: 0.42,
    mantle: 0.8,
    earth: 0.95,
    rise: [0.9, 1.9],
    drilled: 0,
    blades: 6,
    roots: 1.6,
  },
}

const lane = (world: World) => world.roadway.halfWidth + roadLayout.verge

export function chance(a: number, b: number, c: number) {
  let value = Math.imul(a ^ 0x2c1b3c6d, 0x9e3779b1) ^ Math.imul(b + 17, 0x85ebca77)
  value = Math.imul(value ^ Math.imul(c + 101, 0xc2b2ae35), 0x27d4eb2f)
  value ^= value >>> 15
  value = Math.imul(value, 0x165667b1)
  return ((value ^ (value >>> 13)) >>> 0) / 4294967296
}

export function drift(at: number, seed: number, salt: number) {
  const cell = Math.floor(at)
  const blend = smoothStep(at - cell)
  return latticeValue(cell, salt, seed) * (1 - blend) + latticeValue(cell + 1, salt, seed) * blend
}

export interface CutColumn {
  index: number
  s: number
  presence: number
  thin: number
  base: number
  crest: number
  heights: readonly number[]
  level: number
}

const probes = Array.from(
  { length: (cutLayout.probe.to - cutLayout.probe.from) / cutLayout.probe.step + 1 },
  (_, index) => cutLayout.probe.from + index * cutLayout.probe.step,
)

export const cutLands = Object.keys(cutStyles) as Landscape[]

export function cutRock({ settings }: Pick<World, 'settings'>) {
  return settings.rocks && cutStyles[settings.landscape] !== undefined
}

function styleOf({ settings }: Pick<World, 'settings'>) {
  const style = cutStyles[settings.landscape]
  if (!style) throw new Error(`No cut rock in ${settings.landscape}`)
  return style
}

export function cutGround(column: Pick<CutColumn, 'heights'>, away: number) {
  const { from, step } = cutLayout.probe
  const at = clamp((away - from) / step, 0, probes.length - 1.0001)
  const cell = Math.floor(at)
  const low = column.heights[cell] ?? 0
  return low + ((column.heights[cell + 1] ?? low) - low) * (at - cell)
}

export function cutColumn(
  world: World,
  index: number,
  side: number,
  falls: Waterfall[] = [],
): CutColumn | null {
  const style = styleOf(world)
  const seed = world.shapeSeed
  const { column, pair, repeat, jitter, probe, steep, crossing, gap, base } = cutLayout
  const s =
    index * column +
    (index & 1 ? pair : 0) +
    (index % repeat ? (chance(index >> 1, side, seed) - 0.5) * 2 * jitter : 0)
  const road = world.road(s)
  const near = lane(world)
  const [least, full] = style.rise
  const at = (away: number) => roadPoint(road, s, side * (near + away))
  const height = (away: number) => {
    const point = at(away)
    return world.height(point.x, point.s) - road.y
  }
  const far = height(probe.to)
  if (far < least) return null
  if (crossingAt(world, s, crossing)) return null
  const middle = at(base.far)
  if (keptClear(world, middle.x, middle.s)) return null
  if (farmClearing(world, middle.x, middle.s)) return null
  if (villageClearing(world, middle.x, middle.s)) return null
  if (waterfallClearing(falls, middle.x, middle.s, waterfallLayout.cuttingView)) return null
  const heights = probes.map((away) => (away === probe.to ? far : height(away)))
  let crest = 0
  for (let cell = heights.length - 1; cell > 0; cell--) {
    const slope = ((heights[cell] ?? 0) - (heights[cell - 1] ?? 0)) / probe.step
    if (slope < steep) continue
    const beyond = ((heights[cell + 1] ?? heights[cell] ?? 0) - (heights[cell] ?? 0)) / probe.step
    const share = cell === heights.length - 1 ? 0 : (slope - steep) / Math.max(slope - beyond, 1e-3)
    crest = (probes[cell] ?? 0) + Math.min(1, share) * probe.step * 0.5
    break
  }
  if (crest < base.far + 0.5) return null
  const made: CutColumn = {
    index,
    s,
    presence: 1,
    thin: 1,
    base: base.far,
    crest,
    heights,
    level: road.y,
  }
  while (made.base > base.near && cutGround(made, made.base) > base.rise) made.base -= 0.05
  const rise = cutGround(made, crest) - Math.max(0, heights[0] ?? 0)
  made.presence = smoothStep(clamp((rise - least * 0.75) / (full - least * 0.75), 0, 1))
  if (made.presence <= 0) return null
  const open = latticeValue(Math.floor(s / gap.span), side + 2, seed + 8117) < gap.below
  if (open) {
    const inside = s / gap.span - Math.floor(s / gap.span)
    const edge = Math.min(inside, 1 - inside) / gap.soft
    made.thin = 1 - (1 - gap.thin) * smoothStep(Math.min(1, edge))
  }
  return made
}

function blockAt(index: number, course: number, side: number, seed: number) {
  const salt = course * 7 + side * 3 + 50
  const pair = index >> 1
  for (let back = 0; back < 3; back++)
    if (chance(pair - back, salt, seed) < 0.76) return pair - back
  return pair - 3
}

export interface CutRow {
  away: number
  y: number
  surface: number
  tone: readonly [number, number, number]
  shade: number
  course: number
  along: number
}

type Tones = {
  rock: THREE.Color[]
  soil: THREE.Color
  turf: THREE.Color
  blade: THREE.Color
}

export function tonesFor(world: World): Tones {
  const style = styleOf(world)
  const field = new THREE.Color(fieldTone(world.settings, 'soil', style.soil))
  const soil = new THREE.Color(style.soil).lerp(field, 0.2)
  const turf = new THREE.Color(groundTones(world.settings)?.base ?? style.blade)
  const blade = new THREE.Color(style.blade)
  return {
    rock: style.tones.map((tone) => new THREE.Color(tone)),
    soil,
    turf: turf.clone().lerp(blade, 0.4),
    blade: blade.lerp(turf, 0.35),
  }
}

function blended(a: THREE.Color, b: THREE.Color, share: number, level: number) {
  return [
    (a.r + (b.r - a.r) * share) * level,
    (a.g + (b.g - a.g) * share) * level,
    (a.b + (b.b - a.b) * share) * level,
  ] as const
}

function sheared(index: number, row: number, side: number, seed: number) {
  if (index % cutLayout.repeat === 0) return 0
  return (chance((index + 1) >> 1, row * 5 + side, seed + 83) - 0.5) * cutLayout.shear
}

export function cutRows(world: World, column: CutColumn, side: number, tones: Tones): CutRow[] {
  const growth = growthOf(world)
  if (growth) return wildRows(world, growth, column, side)
  const style = styleOf(world)
  const seed = world.shapeSeed
  const { index, s, presence, thin, base, crest } = column
  const { bury, front } = cutLayout
  const { courses, relief, thick, mantle } = style
  const height = (away: number) => cutGround(column, away)
  const foot = height(base)
  const top = height(crest)
  const sheer = crest >= cutLayout.probe.to - 0.01
  const cover = Math.min(
    (top - foot) * 0.35,
    mantle * (0.75 + 0.5 * drift(s / 5, seed + 71, side)) * (0.6 + 0.4 * presence),
  )
  const swell = drift(s / 9, seed + 11, side) * 0.3 + drift(s / 3.1, seed + 13, side) * 0.16
  const patch = clamp(style.earth + drift(s / 13, seed + 29, side) * 0.55 + (1 - thin) * 2, 0, 1)
  const rill =
    Math.abs(drift(s / 1.7, seed + 37, side)) * 0.8 +
    Math.abs(drift(s / 0.8, seed + 41, side)) * 0.4
  const sink = (value: number) => value * presence - bury * (1 - presence)
  const rows: CutRow[] = []
  const reach = crest - base
  const awayAt = (share: number) => {
    const level = foot + (top - cover - foot) * share
    let low = base
    let high = crest
    for (let pass = 0; pass < 7; pass++) {
      const middle = (low + high) / 2
      if (height(middle) < level) low = middle
      else high = middle
    }
    return low
  }
  const levelAt = (share: number) => foot + (top - cover - foot) * share
  const proudness: number[] = []
  const bounds: number[] = [0]
  const blocks: number[] = []
  for (let course = 0; course < courses; course++) {
    const block = blockAt(index, course, side, seed)
    blocks.push(block)
    proudness.push(chance(block, course * 5 + side, seed + 3))
    bounds.push(
      course === courses - 1
        ? 1
        : (course + 1 + (chance(block, course * 11 + side, seed + 5) - 0.5) * 0.75) / courses,
    )
  }
  let stood = base
  for (let course = 0; course < courses; course++) {
    const block = blocks[course] ?? index
    const proud = proudness[course] ?? 0
    const under = proudness[course - 1] ?? 1
    const over = proudness[course + 1] ?? 0.55
    const share = (course + 0.5) / courses
    const earthy = smoothStep(
      clamp(patch * 1.7 - 0.35 + (chance(block, course, seed + 7) - 0.5) * 0.7, 0, 1),
    )
    const belly = Math.sin(Math.PI * Math.min(1, share + 0.18)) * 0.55 + 0.45
    const rough = (chance(index, course, seed + 9) - 0.5) * 0.26
    const rocky = relief * (proud - 0.35) + swell + rough
    const washed = swell * 0.9 - rill * 0.5 + (proud - 0.5) * 0.08 + rough * 1.3
    const out = (thick * belly + rocky + (washed - rocky) * earthy) * thin
    const pick = chance(block, course + side * 2, seed + 15) * 1.999
    const tint = tones.rock[Math.floor(pick)] ?? tones.soil
    const next = tones.rock[Math.floor(pick) + 1] ?? tint
    const body = tint.clone().lerp(next, pick - Math.floor(pick))
    const level =
      (1 + (chance(block, course, seed + 17) - 0.5) * 0.28 * (1 - earthy * 0.75)) *
      (1 + 0.14 * drift(s / 17, seed + 19, side)) *
      (0.88 + 0.12 * Math.min(1, share * 3))
    const tone = blended(body, tones.soil, earthy, level)
    const drilled = earthy < 0.2 && chance(block, course >> 1, seed + 23) < style.drilled
    const surface = drilled ? cutSurface.drilled : cutSurface.rock + earthy
    const start = bounds[course] ?? 0
    const end = bounds[course + 1] ?? 1
    const fused = course > 0 && chance(block, course * 3 + side, seed + 33) < fuse
    const heel = awayAt(start)
    const seat = fused ? Math.max(stood, heel - 0.5) : heel
    const batter = (awayAt(end) - seat) * (0.16 + 0.3 * chance(block, course, seed + 27))
    const rake = batter + (awayAt(end) - seat - batter) * earthy * 0.92
    stood = seat + rake
    const middle = awayAt((start + end) / 2)
    const spare = Math.min(awayAt(end) - stood, middle - (seat + stood) / 2, heel - seat)
    const stand = Math.max(out, cutLayout.clear - spare)
    rows.push({
      away: Math.max(front, seat - sink(stand)),
      y: levelAt(start) + (course ? 0.05 : 0),
      surface,
      tone,
      shade: 1 - clamp((under - proud) * 0.7 + 0.12, 0, 0.45) * (1 - earthy * 0.6),
      course,
      along: sheared(index, course * 2, side, seed) * presence,
    })
    rows.push({
      away: Math.max(front, stood - sink(stand)),
      y: levelAt(end) + (chance(index, course, seed + 35) - 0.5) * 0.12,
      surface,
      tone,
      shade: 1.08 - clamp((over - proud) * 0.6, 0, 0.3) * (1 - earthy * 0.6),
      course,
      along: sheared(index, course * 2 + 1, side, seed) * presence,
    })
  }
  const first = rows[0]
  if (first) {
    first.along = 0
    first.y = Math.min(first.y, height(first.away)) - bury
    first.shade *= 0.66
  }
  const lip = (swell * 0.5 + 0.3 + 0.16 * chance(index, 77, seed)) * (0.5 + 0.5 * thin)
  const last = rows[rows.length - 1]
  const [mould, sward] = sheer ? [last?.surface ?? 2, 3] : [cutSurface.earth, cutSurface.turf]
  const earth =
    sheer && last
      ? last.tone
      : blended(tones.soil, tones.soil, 0, 0.8 + 0.3 * chance(index, 78, seed))
  const turf =
    sheer && last ? last.tone : blended(tones.turf, tones.blade, chance(index, 79, seed) * 0.6, 0.9)
  rows.push({
    away: Math.max(front, awayAt(1) - sink(Math.max(cutLayout.clear, lip - 0.12))),
    y: top - cover,
    surface: mould,
    tone: earth,
    shade: sheer ? 0.9 : 0.6,
    course: courses,
    along: 0,
  })
  rows.push({
    away: crest - reach * 0.04 - sink(lip + 0.08),
    y: top - 0.1 * presence,
    surface: mould,
    tone: earth,
    shade: 0.92,
    course: courses,
    along: 0,
  })
  rows.push({
    away: crest - sink(lip),
    y: top + 0.07 * presence - bury * (1 - presence),
    surface: sward,
    tone: turf,
    shade: 1,
    course: courses,
    along: 0,
  })
  const back = Math.min(cutLayout.probe.to, crest + 0.7)
  rows.push({
    away: back,
    y: height(back) - 0.2,
    surface: sward,
    tone: turf,
    shade: 1,
    course: courses,
    along: 0,
  })
  return rows
}

type Cut = Neighbour

interface Kept {
  course: string
  look: string
  tones: Tones
  cuts: Map<number, Cut | null>
}

const kept = new WeakMap<World, Kept>()

function cutsOf(world: World) {
  const { landscape, season, rocks } = world.settings
  const look = `${landscape}:${season}:${rocks}`
  const known = kept.get(world)
  if (known && known.course === world.course && known.look === look) return known
  const made = { course: world.course, look, tones: tonesFor(world), cuts: new Map() }
  kept.set(world, made)
  return made
}

export function cutAt(world: World, index: number, side: number): Cut | null {
  const { cuts, tones } = cutsOf(world)
  const key = index * 2 + (side > 0 ? 1 : 0)
  const known = cuts.get(key)
  if (known !== undefined) return known
  const column = cutColumn(world, index, side, waterfallsNear(world, index * cutLayout.column))
  const cut = column && { column, rows: cutRows(world, column, side, tones) }
  if (cuts.size >= cutLayout.kept) cuts.clear()
  cuts.set(key, cut)
  return cut
}

const sheetRoom = { vertices: 1024, corners: 6144 } as const

class Sheet {
  private positions = new Float32Array(sheetRoom.vertices * 3)
  private normals = new Float32Array(sheetRoom.vertices * 3)
  private colors = new Float32Array(sheetRoom.vertices * 3)
  private indices = new Uint16Array(sheetRoom.corners)
  count = 0
  corners = 0
  clear() {
    this.count = this.corners = 0
  }
  vertex(
    x: number,
    y: number,
    z: number,
    normal: THREE.Vector3,
    surface: number,
    tone: readonly number[],
    shade: number,
  ) {
    const at = this.count++ * 3
    if (at === this.positions.length) {
      this.positions = widened(this.positions)
      this.normals = widened(this.normals)
      this.colors = widened(this.colors)
    }
    const { positions, normals, colors } = this
    positions[at] = x
    positions[at + 1] = y
    positions[at + 2] = z
    normals[at] = normal.x * surface
    normals[at + 1] = normal.y * surface
    normals[at + 2] = normal.z * surface
    colors[at] = (tone[0] ?? 0) * shade
    colors[at + 1] = (tone[1] ?? 0) * shade
    colors[at + 2] = (tone[2] ?? 0) * shade
  }
  triangle(a: number, b: number, c: number) {
    const at = this.corners
    if (at === this.indices.length) {
      const wide = new Uint16Array(at * 2)
      wide.set(this.indices)
      this.indices = wide
    }
    this.indices[at] = a
    this.indices[at + 1] = b
    this.indices[at + 2] = c
    this.corners = at + 3
  }
  geometry() {
    const geometry = new THREE.BufferGeometry()
    const { count } = this
    for (const [name, values] of [
      ['position', this.positions],
      ['normal', this.normals],
      ['color', this.colors],
    ] as const)
      geometry.setAttribute(name, new THREE.BufferAttribute(values.slice(0, count * 3), 3))
    geometry.setIndex(new THREE.BufferAttribute(this.indices.slice(0, this.corners), 1))
    return geometry
  }
}

function widened(values: Float32Array<ArrayBuffer>) {
  const wide = new Float32Array(values.length * 2)
  wide.set(values)
  return wide
}

const sheets: Sheet[] = []

const outward = new THREE.Vector3()

function facing(road: { yaw: number }, side: number, column: CutColumn, away: number) {
  const slope = clamp(cutGround(column, away + 0.4) - cutGround(column, away - 0.4), 0, 6) / 0.8
  const flat = Math.max(0.35, slope)
  return outward
    .set(-side * Math.cos(road.yaw) * flat, 1, side * Math.sin(road.yaw) * flat)
    .normalize()
}

function columnsOf(start: number, length: number) {
  const { column } = cutLayout
  return [Math.round(start / column), Math.round((start + length) / column)] as const
}

export function stoneOnly(geometry: THREE.BufferGeometry) {
  const normal = geometry.getAttribute('normal')
  const grown = cutSurface.blade - 0.5
  const kept = Array.from(geometry.index?.array ?? []).filter(
    (corner) =>
      Math.hypot(normal.getX(corner), normal.getY(corner), normal.getZ(corner)) % 10 < grown,
  )
  return new THREE.BufferGeometry()
    .setAttribute('position', geometry.getAttribute('position'))
    .setIndex(kept)
}

export function closedRows(world: World, cut: Cut, side: number, end: number): CutRow[] {
  const { least, lean, most } = cutLayout.close
  const { column, rows } = cut
  const road = world.road(column.s)
  const near = lane(world)
  const groundAt = (away: number, along: number) => {
    const point = roadPoint(road, column.s, side * (near + away))
    const x = point.x - Math.sin(road.yaw) * along
    return world.height(x, point.s + Math.cos(road.yaw) * along) - column.level
  }
  return rows.map((row) => {
    const gap = Math.max(0, row.y - groundAt(row.away, row.along))
    const along = row.along + end * Math.min(most, least + gap * lean)
    return { ...row, along, y: Math.min(row.y, groundAt(row.away, along) - cutLayout.bury) }
  })
}

function* cutsAlong(
  world: World,
  start: number,
  length: number,
  side: number,
): Steps<(Cut | null)[]> {
  const [first, last] = columnsOf(start, length)
  const list: (Cut | null)[] = []
  for (let index = first; index <= last; index++) {
    yield
    list.push(cutAt(world, index, side))
  }
  return list
}

export function* cutSurroundings(world: World, start: number, length: number): Steps<void> {
  const { stretch } = farmLayout
  const middle = start + length / 2
  yield* readyWaterfalls(world, middle, stretch * 2)
  const { clearing } = garageLayout
  while (!prepareGarages(world, start - clearing, start + length + clearing, 0)) yield
  const lowest = Math.floor(start / stretch) - 1
  const highest = Math.floor((start + length) / stretch) + 1
  for (let index = lowest; index <= highest; index++) {
    yield
    farmstead(world, index)
  }
  const across = lane(world) + cutLayout.base.far
  const xs = [start, middle, start + length].flatMap((s) =>
    [-1, 1].map((side) => roadPoint(world.road(s), s, side * across).x),
  )
  const left = Math.min(...xs)
  yield* readyVillages(world, left, start, Math.max(length, Math.max(...xs) - left))
}

export function cutFaces(world: World, start: number, length: number) {
  return finished(cutFaceSteps(world, start, length))
}

export function* cutFaceSteps(
  world: World,
  start: number,
  length: number,
): Steps<THREE.BufferGeometry[]> {
  const parts: THREE.BufferGeometry[] = []
  if (!cutRock(world)) return parts
  yield* cutSurroundings(world, start, length)
  const { tones } = cutsOf(world)
  const growth = growthOf(world)
  const sheet = sheets.pop() ?? new Sheet()
  sheet.clear()
  for (const side of [-1, 1]) {
    const columns = yield* cutsAlong(world, start, length, side)
    let before: { rows: number; from: number } | null = null
    const finish = () => {
      if (sheet.corners) parts.push(sheet.geometry())
      sheet.clear()
      before = null
    }
    const lay = (cut: Cut, end = 0) => {
      const { column } = cut
      const rows = end ? closedRows(world, cut, side, end) : cut.rows
      const road = world.road(column.s)
      const back = growth ? (cutAt(world, column.index - 1, side) ?? cut) : cut
      const next = growth ? (cutAt(world, column.index + 1, side) ?? cut) : cut
      const from = sheet.count
      const near = lane(world)
      for (const [at, row] of rows.entries()) {
        const point = roadPoint(road, column.s, side * (near + row.away))
        const normal = growth
          ? wildNormal(back, cut, next, at, side, road.yaw, outward)
          : facing(road, side, column, row.away)
        if (end) {
          const turn = end * cutLayout.close.turn
          normal.x += Math.sin(road.yaw) * turn
          normal.z -= Math.cos(road.yaw) * turn
          normal.normalize()
        }
        sheet.vertex(
          point.x - Math.sin(road.yaw) * row.along,
          column.level + row.y,
          start - point.s - Math.cos(road.yaw) * row.along,
          normal,
          row.surface,
          row.tone,
          row.shade,
        )
      }
      if (before)
        for (let row = 0; row < rows.length - 1; row++) {
          const a = before.from + row
          const b = from + row
          const even = (column.index + row) % 2 === 0
          const low = even ? a + 1 : b + 1
          const high = even ? b : a
          if (side > 0) {
            sheet.triangle(a, low, b)
            sheet.triangle(high, a + 1, b + 1)
          } else {
            sheet.triangle(a, b, low)
            sheet.triangle(high, b + 1, a + 1)
          }
        }
      before = { rows: rows.length, from }
    }
    for (let at = 0; at < columns.length; at++) {
      yield
      const cut = columns[at]
      if (!cut) {
        finish()
        continue
      }
      if (at && at % cutLayout.chunk === 0 && before) {
        lay(cut)
        finish()
      }
      if (at && !columns[at - 1]) lay(cut, -1)
      lay(cut)
      if (at === columns.length - 1) continue
      if (!columns[at + 1]) {
        lay(cut, 1)
      }
      fringe(world, sheet, cut.column, cut.rows, side, start, tones)
    }
    finish()
  }
  sheets.push(sheet)
  return parts
}

function fringe(
  world: World,
  sheet: Sheet,
  column: CutColumn,
  rows: readonly CutRow[],
  side: number,
  start: number,
  tones: Tones,
) {
  const { index, presence, level } = column
  const near = lane(world)
  const strand = (
    s: number,
    away: number,
    y: number,
    out: number,
    fall: number,
    width: number,
    sway: number,
    tone: readonly number[],
    surface: number = cutSurface.blade,
    bright = 1,
  ) => {
    const road = world.road(s)
    const normal = facing(road, side, column, away)
    const from = sheet.count
    for (const [along, reach, drop, shade] of [
      [-width / 2, 0, 0, 0.7],
      [width / 2, 0, 0, 0.7],
      [sway, out, fall, 1.15],
    ] as const) {
      const point = roadPoint(road, s, side * (near + away - reach))
      sheet.vertex(
        point.x + Math.sin(road.yaw) * -along,
        level + y - drop,
        start - point.s - Math.cos(road.yaw) * along,
        normal,
        surface,
        tone,
        shade * bright,
      )
    }
    if (side > 0) sheet.triangle(from, from + 2, from + 1)
    else sheet.triangle(from, from + 1, from + 2)
  }
  const growth = growthOf(world)
  if (growth) {
    for (const thread of strandsOf(world, growth, column, rows, side))
      strand(
        thread.s,
        thread.away,
        thread.y,
        thread.out,
        thread.fall,
        thread.width,
        thread.sway,
        thread.tone,
        growth.code + cutSurface.blade,
        thread.shade,
      )
    return
  }
  const style = styleOf(world)
  const seed = world.shapeSeed
  const edge = rows[rows.length - 2]
  const under = rows[rows.length - 4]
  if (!edge || !under || presence < 0.4 || edge.surface !== cutSurface.turf) return
  const tufted = 0.4 + 0.9 * Math.max(0, drift(column.s / 2.3, seed + 43, side) + 0.35)
  const count = Math.round(style.blades * cutLayout.column * tufted * 2)
  for (let blade = 0; blade < count; blade++) {
    const roll = (salt: number) => chance(index, blade * 13 + salt + side, seed + 47)
    const s = column.s + roll(1) * cutLayout.column * 0.9
    const long = 0.22 + roll(2) * 0.36
    const hang = roll(3)
    strand(
      s,
      edge.away + 0.05,
      edge.y - 0.02,
      long * (0.35 + hang * 0.45),
      long * (hang - 0.62) * 1.5,
      0.055 + roll(4) * 0.06,
      (roll(5) - 0.5) * 0.24,
      blended(tones.blade, tones.turf, roll(6) * 0.7, 0.75 + roll(7) * 0.5),
    )
  }
  const root = tones.soil.clone().multiplyScalar(0.45)
  const pale = tones.soil.clone().lerp(new THREE.Color('#b59a78'), 0.45)
  const roots = Math.floor(style.roots * cutLayout.column + chance(index, 5 + side, seed + 53))
  for (let thread = 0; thread < roots; thread++) {
    const roll = (salt: number) => chance(index, thread * 17 + salt + side, seed + 59)
    strand(
      column.s + roll(1) * cutLayout.column * 0.8,
      Math.min(edge.away + 0.02, under.away) - 0.02,
      edge.y - 0.12,
      0.12 + roll(2) * 0.14,
      0.45 + roll(3) * 0.9,
      0.05 + roll(4) * 0.06,
      (roll(5) - 0.5) * 0.7,
      blended(root, pale, roll(6), 1),
    )
  }
}

export function cutSolids(world: World, start: number, length: number) {
  return finished(cutSolidSteps(world, start, length))
}

interface Slice {
  s: number
  floor: number
  points: readonly { away: number; y: number }[]
  ground: readonly number[]
}

function sliceOf({ column }: Cut, rows: readonly CutRow[], shift = 0): Slice {
  const { heights, level } = column
  return {
    s: column.s + shift,
    floor: level + (heights[0] ?? 0),
    points: rows.map(({ away, y }) => ({ away, y: level + y })),
    ground: heights.map((high) => level + high),
  }
}

function mixedSlice(a: Slice, b: Slice, share: number): Slice {
  const mix = (from: number, to: number) => from + (to - from) * share
  return {
    s: mix(a.s, b.s),
    floor: mix(a.floor, b.floor),
    points: a.points.map(({ away, y }, at) => {
      const other = b.points[at] ?? { away, y }
      return { away: mix(away, other.away), y: mix(y, other.y) }
    }),
    ground: a.ground.map((high, at) => mix(high, b.ground[at] ?? high)),
  }
}

export function sliceReach({ points, floor, ground }: Slice) {
  const { low, high, grain } = cutLayout.solid
  let front = Number.POSITIVE_INFINITY
  let back = Number.NEGATIVE_INFINITY
  for (let at = 1; at < points.length; at++) {
    const from = points[at - 1] as Slice['points'][number]
    const to = points[at] as Slice['points'][number]
    const steps = Math.ceil(Math.hypot(to.away - from.away, to.y - from.y) / grain) || 1
    for (let step = 0; step <= steps; step++) {
      const away = from.away + ((to.away - from.away) * step) / steps
      const y = from.y + ((to.y - from.y) * step) / steps
      if (y >= floor + low && y <= floor + high) front = Math.min(front, away)
      if (y >= cutGround({ heights: ground }, away) + low) back = Math.max(back, away)
    }
  }
  return { front, back: Math.max(front, back) }
}

interface Run {
  slices: Slice[]
  from: number
  to: number
}

export function cutRuns(world: World, columns: readonly (Cut | null)[], side: number) {
  const { radii, apart, cap, low } = cutLayout.solid
  const least = radii[radii.length - 1] as number
  const runs: Run[] = []
  let run: Run | null = null
  for (const [at, cut] of columns.entries()) {
    if (!cut) continue
    const own = sliceOf(cut, cut.rows)
    const capped = (end: number) => {
      const rows = closedRows(world, cut, side, end)
      const shift =
        rows.reduce((sum, row, index) => sum + row.along - (cut.rows[index]?.along ?? 0), 0) /
        rows.length
      const height = Math.max(...own.points.map(({ y }) => y)) - own.floor
      const reach = Math.abs(shift) * clamp(1 - (low * 2) / height, 0, cap)
      const share = Math.max(0, reach - least) / Math.abs(shift)
      return { slice: mixedSlice(own, sliceOf(cut, rows, shift), share), edge: own.s + end * reach }
    }
    if (!run || !columns[at - 1]) {
      run = { slices: [], from: Number.NEGATIVE_INFINITY, to: Number.POSITIVE_INFINITY }
      runs.push(run)
      if (at) {
        const { slice, edge } = capped(-1)
        run.slices.push(slice)
        run.from = edge
      }
    } else {
      const last = run.slices.at(-1)
      if (last && own.s - last.s > apart) run.slices.push(mixedSlice(last, own, 0.5))
    }
    run.slices.push(own)
    if (columns[at + 1] !== null) continue
    const { slice, edge } = capped(1)
    run.slices.push(slice)
    run.to = edge
  }
  return runs
}

export function* cutSolidSteps(world: World, start: number, length: number): Steps<Trunk[]> {
  const solids: Trunk[] = []
  if (!cutRock(world)) return solids
  yield* cutSurroundings(world, start, length)
  const near = lane(world)
  const { radii, proud, fill } = cutLayout.solid
  const [wide] = radii
  const least = radii[radii.length - 1] as number
  for (const side of [-1, 1]) {
    const { column } = cutLayout
    const columns = yield* cutsAlong(world, start - column, length + column * 2, side)
    for (const { slices, from, to } of cutRuns(world, columns, side)) {
      yield
      const reaches = slices.map(sliceReach)
      for (const [at, slice] of slices.entries()) {
        const { front, back } = reaches[at] as ReturnType<typeof sliceReach>
        if (!Number.isFinite(front) || slice.s < start || slice.s >= start + length) continue
        const road = world.road(slice.s)
        const add = (away: number, radius: number, top: number) => {
          const point = roadPoint(road, slice.s, side * (near + away))
          solids.push({ x: point.x, s: point.s, radius, top, material: 'rock' })
        }
        const beside = [-2, -1, 1, 2].flatMap((step) => {
          const reach = reaches[at + step]
          const other = slices[at + step]
          if (!reach || !other || !Number.isFinite(reach.front)) return []
          return [{ ...reach, apart: Math.abs(other.s - slice.s) }]
        })
        const within = (radius: number) =>
          slice.s - radius > from - proud && slice.s + radius < to + proud
        const fits = (radius: number) =>
          within(radius) &&
          beside.every(({ apart, front: other }) => {
            if (apart >= radius) return true
            return other - front - radius + Math.sqrt(radius ** 2 - apart ** 2) < proud
          })
        const radius = radii.find(fits) ?? least
        const lip = Math.max(...slice.points.map(({ y }) => y))
        add(front + radius, radius, lip)
        const body = within(wide) ? wide : least
        const last = back - body
        if ((body === wide && at % 2) || last <= front + radius) continue
        for (let away = front + radius + fill * body; away < last; away += fill * body)
          add(away, body, lip)
        add(last, body, lip)
      }
    }
  }
  return solids
}

export function* cutPlantSteps(world: World, start: number, length: number): Steps<Boulder[]> {
  const list: Boulder[] = []
  const growth = growthOf(world)
  if (!growth || !cutRock(world)) return list
  const near = lane(world)
  for (const side of [-1, 1]) {
    const columns = yield* cutsAlong(world, start, length, side)
    for (const [at, cut] of columns.slice(0, -1).entries()) {
      if (at % 8 === 0) yield
      if (!cut) continue
      const road = world.road(cut.column.s)
      const place = (away: number, along: number) => {
        const point = roadPoint(road, cut.column.s, side * (near + away))
        return {
          x: point.x - Math.sin(road.yaw) * along,
          s: point.s + Math.cos(road.yaw) * along,
        }
      }
      list.push(...wildPlants(world, growth, cut.column, cut.rows, side, place))
    }
  }
  return list
}

export const cutShade = {
  stride: 2,
  inset: 0.34,
  under: 0.36,
  hidden: 0.1,
  tone: 0.3,
  tooth: { pitch: 0.2, rise: 0.04, lean: 0.5 },
} as const

export function cutShadeLine(cut: Cut, beside: readonly (Cut | null | undefined)[]) {
  const { inset, under, hidden } = cutShade
  const { column, rows } = cut
  const { base, crest, level } = column
  const lip = rows[rows.length - 2]
  if (!lip) return null
  const middle = (base + crest) / 2
  const away = [base, middle, lip.away + inset] as [number, number, number]
  const high = [
    cutGround(column, base) - cutLayout.bury,
    cutGround(column, middle) - under,
    lip.y - under,
  ] as [number, number, number]
  const push = [0, 0, 0] as [number, number, number]
  const clear = (face: number, y: number) => {
    if (y < high[0] || y > high[2]) return
    const low = y < high[1] ? 0 : 1
    const share = (y - high[low]) / Math.max(1e-3, (high[low + 1] ?? y) - high[low])
    const need = face + hidden - away[low] - ((away[low + 1] ?? 0) - away[low]) * share
    push[low] = Math.max(push[low], need)
    push[low + 1] = Math.max(push[low + 1] ?? 0, need)
  }
  for (const other of [cut, ...beside]) {
    if (!other) continue
    const drop = other.column.level - level
    let last: CutRow | null = null
    for (let at = 0; at < other.rows.length - 1; at++) {
      const row = other.rows[at] as CutRow
      const y = row.y + drop
      clear(row.away, y)
      if (last)
        for (const line of high) {
          const from = last.y + drop
          if ((line - from) * (line - y) >= 0) continue
          clear(last.away + ((row.away - last.away) * (line - from)) / (y - from), line)
        }
      last = row
    }
    const { probe } = cutLayout
    for (let at = other.column.base; at < other.column.crest + probe.step; at += probe.step) {
      const reach = Math.min(at, other.column.crest)
      clear(reach, cutGround(other.column, reach) + drop)
    }
  }
  return away.map((value, at) => [value + (push[at] ?? 0), high[at] ?? 0] as const)
}

export function* cutShadeSteps(
  world: World,
  start: number,
  length: number,
): Steps<THREE.BufferGeometry[]> {
  const parts: THREE.BufferGeometry[] = []
  if (!cutRock(world)) return parts
  const near = lane(world)
  const { stride, tone } = cutShade
  const soil = new THREE.Color(styleOf(world).soil).multiplyScalar(tone)
  const colour = [soil.r, soil.g, soil.b]
  const sheet = sheets.pop() ?? new Sheet()
  sheet.clear()
  const crests: { side: number; points: number[] }[] = []
  for (const side of [-1, 1]) {
    const columns = yield* cutsAlong(world, start, length, side)
    let open = false
    let points: number[] = []
    for (const [at, cut] of columns.entries()) {
      if (at % 8 === 0) yield
      if (!cut) {
        open = false
        continue
      }
      const ends = !columns[at - 1] || !columns[at + 1]
      if (at % stride && !ends) continue
      const line = cutShadeLine(cut, [columns[at - 1], columns[at + 1]])
      if (!line) continue
      const { column } = cut
      const { base, crest, s, level } = column
      const road = world.road(s)
      const normal = facing(road, side, column, (base + crest) / 2)
      const from = sheet.count
      for (const [away, y] of line) {
        const point = roadPoint(road, s, side * (near + away))
        sheet.vertex(point.x, level + y, start - point.s, normal, 1, colour, 1)
      }
      if (!open) {
        points = []
        crests.push({ side, points })
      }
      const [away, y] = line[2] ?? [0, 0]
      const top = roadPoint(road, s, side * (near + away))
      points.push(top.x, level + y, start - top.s)
      if (open)
        for (const row of [0, 1]) {
          const a = from - 3 + row
          const b = from + row
          if (side > 0) {
            sheet.triangle(a, a + 1, b)
            sheet.triangle(b, a + 1, b + 1)
          } else {
            sheet.triangle(a, b, a + 1)
            sheet.triangle(b, b + 1, a + 1)
          }
        }
      open = true
    }
  }
  if (sheet.corners) parts.push(sheet.geometry())
  sheet.clear()
  for (const crest of crests) yield* toothed(sheet, crest.points, crest.side, colour)
  if (sheet.corners) parts.push(sheet.geometry())
  sheets.push(sheet)
  return parts
}

function* toothed(
  sheet: Sheet,
  points: readonly number[],
  side: number,
  colour: readonly number[],
): Steps<void> {
  const { pitch, rise, lean } = cutShade.tooth
  for (let at = 3; at < points.length; at += 3) {
    if (at % 24 === 0) yield
    const [ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0] = points.slice(at - 3, at + 3)
    const [dx, dy, dz] = [bx - ax, by - ay, bz - az]
    const flat = Math.hypot(dx, dz)
    const teeth = Math.max(1, Math.round(flat / pitch))
    const back = (rise * lean * side) / Math.max(flat, 1e-3)
    outward.set((dz * side) / Math.max(flat, 1e-3), 1, (-dx * side) / Math.max(flat, 1e-3))
    outward.normalize()
    const from = sheet.count
    for (let tooth = 0; tooth <= teeth; tooth++) {
      const foot = tooth / teeth
      sheet.vertex(ax + dx * foot, ay + dy * foot, az + dz * foot, outward, 1, colour, 1)
      if (tooth === teeth) continue
      const peak = (tooth + 0.5) / teeth
      sheet.vertex(
        ax + dx * peak - dz * back,
        ay + dy * peak + rise,
        az + dz * peak + dx * back,
        outward,
        1,
        colour,
        1,
      )
      const foothold = from + tooth * 2
      if (side > 0) sheet.triangle(foothold, foothold + 1, foothold + 2)
      else sheet.triangle(foothold, foothold + 2, foothold + 1)
    }
  }
}

export function cutFoot(world: World, s: number, side: number) {
  if (!cutRock(world)) return null
  const cut = cutAt(world, Math.round(s / cutLayout.column), side)
  if (!cut) return null
  return Math.min(...cut.rows.filter((row) => row.course < 2).map((row) => row.away))
}
