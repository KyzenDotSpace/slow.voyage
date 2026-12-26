import { fieldNoisePixels, fieldVariation } from './field-noise'
import { crossfall, type Roadway } from './road'

export type RoadWear = 'fresh' | 'worn' | 'broken'
export const roadWears = ['fresh', 'worn', 'broken'] as const

export const roadConditionLayout = {
  span: 2400,
  rows: 4096,
  columns: 48,
  behind: 540,
  holeSpacing: 55,
  repairSpacing: 90,
  remembered: 1024,
  potholeDepth: 0.07,
  potholeEdge: 0.5,
  puddleLevel: { rain: 0.46, storm: 0.42 },
  rutPool: 0.4,
  crownShed: 0.04,
  rutBreak: { length: 2, gain: 2, offset: 0.6 },
  edgeBreak: { length: 5, gain: 1.6, offset: 0.35 },
  puddleBreak: [
    { scale: 0.9, amount: 0.2, shift: [31, 7] },
    { scale: 3.4, amount: 0.1, shift: [13, 59] },
    { scale: 9, amount: 0.07, shift: [47, 23] },
    { scale: 21, amount: 0.07, shift: [19, 83] },
  ],
} as const

export const drainLayout = {
  flat: 0.012,
  steep: 0.09,
  hold: 0.5,
  sag: [0.02, 0.1],
  sagWater: 0.25,
  reach: 25,
  lane: 0.7,
  low: [0.55, 1],
} as const

export const skidLayout = {
  spacing: 42,
  share: 0.62,
  look: 34,
  bend: 0.022,
  entry: 0.6,
  length: [7, 21],
  bite: 0.7,
  level: 0.28,
  remembered: 256,
} as const

export interface DrainSample {
  grade: number
  bank: number
  sag: number
  deck: boolean
}

export interface RoadBed {
  seed: number
  roadway: Roadway
  key: string
  drain(s: number): DrainSample
}

const levelRoad: DrainSample = { grade: 0, bank: 0, sag: 0, deck: false }

export function levelBed(seed: number, roadway: Roadway): RoadBed {
  return { seed, roadway, key: `level/${seed}/${roadway.halfWidth}`, drain: () => levelRoad }
}

export class Pool {
  surface = 0
  holes = 0
}

export function pooling(
  sample: DrainSample,
  distance: number,
  halfWidth: number,
  into = new Pool(),
) {
  if (sample.deck) {
    into.surface = 0
    into.holes = 0
    return into
  }
  const { flat, steep, hold, sag, sagWater, lane, low } = drainLayout
  const dip = band(sample.sag, sag[0], sag[1])
  const along = Math.max(1 - (1 - hold) * band(Math.abs(sample.grade), flat, steep), dip)
  const top = Math.max(
    crossfall(sample.bank, 0),
    crossfall(sample.bank, -halfWidth),
    crossfall(sample.bank, halfWidth),
  )
  const bottom = Math.min(crossfall(sample.bank, -halfWidth), crossfall(sample.bank, halfWidth))
  const fall = (top - crossfall(sample.bank, distance)) / Math.max(1e-4, top - bottom)
  const across = lane + (1 - lane) * band(fall, low[0], low[1])
  into.surface = along * across * (1 + dip * sagWater)
  into.holes = 1
  return into
}

export const conditionRowLength = roadConditionLayout.span / roadConditionLayout.rows
const texels = roadConditionLayout.columns * 4

export interface RoadCondition {
  water: number
  dirt: number
  damage: number
  patch: number
}

function hash(column: number, row: number, salt: number, seed: number) {
  let value =
    Math.imul(column, 374761393) ^
    Math.imul(row, 668265263) ^
    Math.imul(salt, 362437) ^
    Math.imul(seed, 3266489917)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

function ease(value: number) {
  return value * value * (3 - 2 * value)
}

function noise(across: number, along: number, salt: number, seed: number) {
  const column = Math.floor(across)
  const row = Math.floor(along)
  const blendAcross = ease(across - column)
  const blendAlong = ease(along - row)
  const near =
    hash(column, row, salt, seed) * (1 - blendAcross) +
    hash(column + 1, row, salt, seed) * blendAcross
  const far =
    hash(column, row + 1, salt, seed) * (1 - blendAcross) +
    hash(column + 1, row + 1, salt, seed) * blendAcross
  return near * (1 - blendAlong) + far * blendAlong
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value))
}

function band(value: number, from: number, to: number) {
  return ease(clamp01((value - from) / (to - from)))
}

const damage = new Float32Array(roadConditionLayout.columns)
const patch = new Float32Array(roadConditionLayout.columns)
const pooled = new Pool()

function dig(seed: number, { halfWidth, lane }: Roadway, row: number) {
  const { columns, holeSpacing } = roadConditionLayout
  const width = halfWidth * 2
  const wheelTrack = lane - 0.12
  const along = (row + 0.5) * conditionRowLength
  const slot = Math.floor(along / holeSpacing)
  damage.fill(0)
  for (let index = slot - 1; index <= slot + 1; index++) {
    const centre = (index + hash(index, 3, 11, seed)) * holeSpacing
    if (Math.abs(centre - along) > 4.2) continue
    const track = hash(index, 5, 11, seed) > 0.5 ? -1 : 1
    const side = hash(index, 7, 11, seed) > 0.5 ? 1 : -1
    const across = halfWidth + side * track * wheelTrack + (hash(index, 9, 11, seed) - 0.5) * 0.96
    const cluster = 1 + Math.floor(hash(index, 13, 11, seed) * 3)
    for (let member = 0; member < cluster; member++) {
      const centreAlong = centre + (hash(index, member, 17, seed) - 0.5) * 3.2
      const centreAcross = across + (hash(index, member, 19, seed) - 0.5) * 1.1
      const radiusAlong = 0.45 + hash(index, member, 23, seed) * 0.55
      const radiusAcross = 0.32 + hash(index, member, 29, seed) * 0.3
      const offsetAlong = (along - centreAlong) / radiusAlong
      if (Math.abs(offsetAlong) >= 1.5) continue
      for (let column = 0; column < columns; column++) {
        const offsetAcross = (((column + 0.5) / columns) * width - centreAcross) / radiusAcross
        const depth = clamp01(1.5 - Math.hypot(offsetAcross, offsetAlong)) / 1.5
        if (depth > (damage[column] ?? 0)) damage[column] = depth
      }
    }
  }
}

function mend(seed: number, row: number) {
  const { columns, repairSpacing } = roadConditionLayout
  const along = (row + 0.5) * conditionRowLength
  const slot = Math.floor(along / repairSpacing)
  patch.fill(0)
  for (let index = slot - 1; index <= slot; index++) {
    const start = (index + hash(index, 31, 37, seed)) * repairSpacing
    const length = 4 + hash(index, 41, 37, seed) * 22
    const firstRow = Math.round(start / conditionRowLength)
    const lastRow = Math.round((start + length) / conditionRowLength)
    if (row < firstRow || row > lastRow) continue
    const strip = hash(index, 43, 37, seed)
    const from = strip < 0.4 ? 0 : strip < 0.8 ? 0.5 : 0.1 + hash(index, 47, 37, seed) * 0.3
    const to = strip < 0.4 ? 0.5 : strip < 0.8 ? 1 : from + 0.25 + hash(index, 53, 37, seed) * 0.2
    const ends = Math.min(row - firstRow, lastRow - row) + 0.5
    for (let column = 0; column < columns; column++) {
      const across = (column + 0.5) / columns
      const sides = Math.min(across - from, to - across) * columns + 0.5
      const inside = clamp01(Math.min(ends, sides, 2) / 2)
      if (inside > (patch[column] ?? 0)) patch[column] = inside
    }
  }
}

interface SkidRun {
  slot: number
  from: number
  length: number
  strength: number
}

const skidRuns = {
  key: '',
  runs: [1, -1].map(() =>
    Array.from(
      { length: skidLayout.remembered },
      (): SkidRun => ({ slot: Number.NaN, from: 0, length: 0, strength: 0 }),
    ),
  ),
}

function skidRun(bed: RoadBed, slot: number, side: 1 | -1) {
  const { spacing, share, look, bend, entry, length, remembered: kept } = skidLayout
  if (skidRuns.key !== bed.key) {
    skidRuns.key = bed.key
    for (const lane of skidRuns.runs) for (const run of lane) run.slot = Number.NaN
  }
  const run = skidRuns.runs[side > 0 ? 0 : 1]?.[((slot % kept) + kept) % kept]
  if (!run || run.slot === slot) return run
  const salt = side > 0 ? 103 : 107
  run.slot = slot
  run.strength = 0
  if (hash(slot, 1, salt, bed.seed) > share) return run
  run.length = length[0] + hash(slot, 2, salt, bed.seed) * (length[1] - length[0])
  run.from = (slot + hash(slot, 3, salt, bed.seed)) * spacing
  const ahead = Math.abs(bed.drain(run.from + side * look).bank)
  if (ahead < bend || Math.abs(bed.drain(run.from).bank) > ahead * entry) return run
  run.strength = 0.55 + hash(slot, 4, salt, bed.seed) * 0.45
  return run
}

export function skidAt(bed: RoadBed, s: number, side: 1 | -1) {
  const slot = Math.floor(s / skidLayout.spacing)
  let level = 0
  for (let index = slot - 1; index <= slot + 1; index++) {
    const run = skidRun(bed, index, side)
    if (!run || run.strength <= 0) continue
    const along = ((s - run.from) * side) / run.length + 0.5
    if (along <= 0 || along >= 1) continue
    const { bite } = skidLayout
    const shape = ease(Math.min(1, along / bite)) * ease(Math.min(1, (1 - along) / 0.08))
    level = Math.max(level, shape * run.strength)
  }
  return level * skidLayout.level
}

export function paintConditionRow(bed: RoadBed, row: number, target: Uint8Array, offset: number) {
  const { columns } = roadConditionLayout
  const { seed, roadway } = bed
  const { halfWidth } = roadway
  const width = halfWidth * 2
  const wheelTrack = roadway.lane - 0.12
  const along = (row + 0.5) * conditionRowLength
  const drain = bed.drain(along)
  dig(seed, roadway, row)
  mend(seed, row)
  const stretch = band(noise(0, along / 140, 71, seed), 0.3, 0.75)
  const crossing = band(noise(0, along / 60, 79, seed), 0.74, 0.86)
  const skidLeft = skidAt(bed, along, -1)
  const skidRight = skidAt(bed, along, 1)
  for (let column = 0; column < columns; column++) {
    const across = (column + 0.5) / columns
    const out = Math.abs(across - 0.5) * width
    const metres = across * width
    const { rutPool, crownShed, rutBreak, edgeBreak } = roadConditionLayout
    const rut = Math.max(0, 1 - Math.abs(out - wheelTrack) / 0.6)
    const edge = band(out, halfWidth - 0.66, halfWidth) * 0.9
    const worn =
      rut > 0
        ? band(noise(metres / 1.2, along / rutBreak.length, 97, seed), 0.3, 0.7) * rutBreak.gain -
          rutBreak.offset
        : 0
    const frayed =
      edge > 0
        ? band(noise(metres / 1.2, along / edgeBreak.length, 101, seed), 0.3, 0.7) *
            edgeBreak.gain -
          edgeBreak.offset
        : 0
    const basin =
      noise(metres / 2, along / 9, 61, seed) * 0.62 +
      noise(metres, along / 2.6, 67, seed) * 0.26 +
      Math.max(rut * worn, edge * frayed) * rutPool -
      crownShed
    const hole = damage[column] ?? 0
    const pool = pooling(drain, metres - halfWidth, halfWidth, pooled)
    const water = clamp01(basin * (0.72 + stretch * 0.4) * pool.surface + hole * 0.5 * pool.holes)
    const drift = noise(metres / 1.5, along / 6, 73, seed)
    const verge = noise(across > 0.5 ? 1 : 0, along / 45, 89, seed)
    const spill = band(out, halfWidth - 0.9, halfWidth) * band(verge, 0.35, 0.7)
    const smear = noise(metres / 1.2, along / 1.7, 83, seed)
    const dirt = clamp01(
      spill * (0.15 + drift * 1.05) + crossing * (0.35 + smear * 0.6) + hole * 0.35,
    )
    const cell = offset + column * 4
    target[cell] = Math.round(water * 255)
    target[cell + 1] = Math.round(dirt * 255)
    target[cell + 2] = Math.round(hole * 255)
    const skid = across < 0.5 ? skidLeft : skidRight
    target[cell + 3] = Math.round(Math.max(patch[column] ?? 0, skid) * 255)
  }
}

export interface BakedCondition {
  data: Uint8Array<ArrayBuffer>
  first: number
  key: string
}

export class ConditionWindow {
  private baked: BakedCondition | null = null
  data = new Uint8Array(new ArrayBuffer(roadConditionLayout.rows * texels))
  first = Number.NaN
  key = ''

  cover(bed: RoadBed, s: number) {
    const { rows, behind } = roadConditionLayout
    const first = Math.floor((s - behind) / conditionRowLength)
    const fresh = bed.key !== this.key || !(Math.abs(first - this.first) < rows)
    const from = fresh ? first : first > this.first ? this.first + rows : first
    const to = fresh ? first + rows : first > this.first ? first + rows : this.first
    this.key = bed.key
    this.first = first
    const { baked } = this
    const painted = fresh && baked?.key === bed.key && baked.first === first
    this.baked = null
    if (painted) this.data.set(baked.data)
    const dirty: number[] = []
    for (let row = from; row < to; row++) {
      const slot = ((row % rows) + rows) % rows
      if (!painted) paintConditionRow(bed, row, this.data, slot * texels)
      dirty.push(slot)
    }
    return { fresh, dirty }
  }

  bake(bed: RoadBed, s: number): BakedCondition {
    this.cover(bed, s)
    return { data: this.data, first: this.first, key: this.key }
  }

  adopt(baked: BakedCondition) {
    this.baked = baked
  }

  holds(row: number) {
    return row >= this.first && row < this.first + roadConditionLayout.rows
  }
}

const remembered = {
  key: '',
  tags: new Float64Array(roadConditionLayout.remembered).fill(Number.NaN),
  data: new Uint8Array(roadConditionLayout.remembered * texels),
}

function rowAt(bed: RoadBed, row: number) {
  const size = roadConditionLayout.remembered
  if (remembered.key !== bed.key) {
    remembered.key = bed.key
    remembered.tags.fill(Number.NaN)
  }
  const slot = ((row % size) + size) % size
  if (remembered.tags[slot] !== row) {
    paintConditionRow(bed, row, remembered.data, slot * texels)
    remembered.tags[slot] = row
  }
  return slot * texels
}

class ConditionSample implements RoadCondition {
  water = 0
  dirt = 0
  damage = 0
  patch = 0
}

const condition = new ConditionSample()

function blended(data: Uint8Array, near: number, far: number, across: number, along: number) {
  return (
    (((data[near] ?? 0) * (1 - across) + (data[near + 4] ?? 0) * across) * (1 - along) +
      ((data[far] ?? 0) * (1 - across) + (data[far + 4] ?? 0) * across) * along) /
    255
  )
}

export function roadConditionAt(
  bed: RoadBed,
  s: number,
  distance: number,
  into: RoadCondition = new ConditionSample(),
): RoadCondition {
  const { columns } = roadConditionLayout
  const { roadway } = bed
  const data = remembered.data
  const across = clamp01(distance / (roadway.halfWidth * 2) + 0.5) * columns - 0.5
  const along = s / conditionRowLength - 0.5
  const column = Math.max(0, Math.min(columns - 2, Math.floor(across)))
  const row = Math.floor(along)
  const blendAcross = clamp01(across - column)
  const blendAlong = along - row
  const near = rowAt(bed, row) + column * 4
  const far = rowAt(bed, row + 1) + column * 4
  into.water = blended(data, near, far, blendAcross, blendAlong)
  into.dirt = blended(data, near + 1, far + 1, blendAcross, blendAlong)
  into.damage = blended(data, near + 2, far + 2, blendAcross, blendAlong)
  into.patch = blended(data, near + 3, far + 3, blendAcross, blendAlong)
  return into
}

export function potholeDepth(wear: RoadWear, bed: RoadBed, s: number, distance: number) {
  if (wear !== 'broken') return 0
  const { potholeDepth: depth, potholeEdge } = roadConditionLayout
  const { damage } = roadConditionAt(bed, s, distance, condition)
  return band(damage, potholeEdge - 0.14, potholeEdge + 0.2) * depth
}

export function puddleLevel(weather: string) {
  return weather === 'storm'
    ? roadConditionLayout.puddleLevel.storm
    : weather === 'rain'
      ? roadConditionLayout.puddleLevel.rain
      : 2
}

const puddleNoise = { seed: Number.NaN, pixels: new Uint8Array() }

export function puddleBreakAt(seed: number, x: number, s: number) {
  if (puddleNoise.seed !== seed) {
    puddleNoise.seed = seed
    puddleNoise.pixels = fieldNoisePixels(seed)
  }
  let total = 0
  for (const { scale, amount, shift } of roadConditionLayout.puddleBreak)
    total +=
      (fieldVariation(puddleNoise.pixels, x * scale + shift[0], -s * scale + shift[1]) - 0.5) *
      amount
  return total
}

export function puddleDepth(
  weather: string,
  bed: RoadBed,
  s: number,
  distance: number,
  level = puddleLevel(weather),
  breakup = 0,
  shelter = 0,
) {
  if (level > 1 || shelter >= 1) return 0
  return (
    band(roadConditionAt(bed, s, distance, condition).water + breakup, level - 0.03, level + 0.05) *
    (1 - shelter)
  )
}
