import { profileColumns, RoadPose, type RoadSample, type Roadway, roadLayout } from './road'

export const groundLayout = {
  tileLength: 120,
  fullRows: 96,
  distantRows: 12,
  reach: 26,
  column: 0.5,
} as const

const columns = new Map<number, readonly number[]>()

export function groundOffsets({ halfWidth }: Roadway) {
  const known = columns.get(halfWidth)
  if (known) return known
  const side = [
    ...profileColumns.filter((column) => column > 0 && column < halfWidth),
    halfWidth,
    halfWidth + roadLayout.verge,
  ]
  for (let offset = halfWidth + 1; offset <= groundLayout.reach; offset += groundLayout.column)
    side.push(offset)
  if (side[side.length - 1] !== groundLayout.reach) side.push(groundLayout.reach)
  const offsets = Object.freeze([...side.map((offset) => -offset).reverse(), 0, ...side])
  columns.set(halfWidth, offsets)
  return offsets
}

interface GroundField {
  roadway: Roadway
  road(s: number, into?: RoadSample): RoadSample
  height(x: number, s: number): number
}

export interface Slope {
  height: number
  slopeX: number
  slopeS: number
}

const pose = new RoadPose()

function columnAt(from: number, to: number, offset: number, v: number) {
  return Math.fround(from + offset) * (1 - v) + Math.fround(to + offset) * v
}

export function groundSurface(field: GroundField, x: number, s: number): Slope | null
export function groundSurface<T extends Slope>(
  field: GroundField,
  x: number,
  s: number,
  into: T,
): T | null
export function groundSurface(
  field: GroundField,
  x: number,
  s: number,
  into: Slope = { height: 0, slopeX: 0, slopeS: 0 },
) {
  const step = groundLayout.tileLength / groundLayout.fullRows
  let start = Math.floor(s / step) * step
  let end = start + step
  if (s < Math.fround(start)) {
    end = start
    start -= step
  } else if (s > Math.fround(end)) {
    start = end
    end += step
  }
  const s0 = Math.fround(start)
  const s1 = Math.fround(end)
  const span = s1 - s0
  if (span <= 0 || s < s0 || s > s1) return null
  const from = field.road(start, pose).x
  const to = field.road(end, pose).x
  const v = (s - s0) / span
  const offsets = groundOffsets(field.roadway)
  let lower = 0
  let upper = offsets.length - 1
  if (x < columnAt(from, to, offsets[lower] ?? 0, v)) return null
  if (x > columnAt(from, to, offsets[upper] ?? 0, v)) return null
  while (upper - lower > 1) {
    const middle = Math.floor((lower + upper) / 2)
    if (columnAt(from, to, offsets[middle] ?? 0, v) > x) upper = middle
    else lower = middle
  }
  const left = offsets[lower] ?? 0
  const right = offsets[upper] ?? 0
  const x0L = Math.fround(from + left)
  const x0R = Math.fround(from + right)
  const x1L = Math.fround(to + left)
  const x1R = Math.fround(to + right)
  const hB = Math.fround(field.height(from + right, start))
  const hC = Math.fround(field.height(to + left, end))
  if (x <= x0R * (1 - v) + x1L * v) {
    const hA = Math.fround(field.height(from + left, start))
    const b = (x - x0L * (1 - v) - x1L * v) / (x0R - x0L)
    const slopeX = (hB - hA) / (x0R - x0L)
    into.height = hA * (1 - b - v) + hB * b + hC * v
    into.slopeX = slopeX
    into.slopeS = (hC - hA - slopeX * (x1L - x0L)) / span
    return into
  }
  const hD = Math.fround(field.height(to + right, end))
  const d = (x - x0R * (1 - v) - x1L * v) / (x1R - x1L)
  const slopeX = (hD - hC) / (x1R - x1L)
  into.height = hB * (1 - v) + hC * (v - d) + hD * d
  into.slopeX = slopeX
  into.slopeS = (hD - hB - slopeX * (x1R - x0R)) / span
  return into
}
