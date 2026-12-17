import { profileColumns, type RoadSample, type Roadway, roadLayout } from './road'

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
  road(s: number): RoadSample
  height(x: number, s: number): number
}

export function groundSurface(field: GroundField, x: number, s: number) {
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
  const road0 = field.road(start)
  const road1 = field.road(end)
  const v = (s - s0) / span
  const offsets = groundOffsets(field.roadway)
  const columnX = (column: number) => {
    const offset = offsets[column] ?? 0
    return Math.fround(road0.x + offset) * (1 - v) + Math.fround(road1.x + offset) * v
  }
  let lower = 0
  let upper = offsets.length - 1
  if (x < columnX(lower) || x > columnX(upper)) return null
  while (upper - lower > 1) {
    const middle = Math.floor((lower + upper) / 2)
    if (columnX(middle) > x) upper = middle
    else lower = middle
  }
  const left = offsets[lower] ?? 0
  const right = offsets[upper] ?? 0
  const x0L = Math.fround(road0.x + left)
  const x0R = Math.fround(road0.x + right)
  const x1L = Math.fround(road1.x + left)
  const x1R = Math.fround(road1.x + right)
  const hB = Math.fround(field.height(road0.x + right, start))
  const hC = Math.fround(field.height(road1.x + left, end))
  if (x <= x0R * (1 - v) + x1L * v) {
    const hA = Math.fround(field.height(road0.x + left, start))
    const b = (x - x0L * (1 - v) - x1L * v) / (x0R - x0L)
    const slopeX = (hB - hA) / (x0R - x0L)
    return {
      height: hA * (1 - b - v) + hB * b + hC * v,
      slopeX,
      slopeS: (hC - hA - slopeX * (x1L - x0L)) / span,
    }
  }
  const hD = Math.fround(field.height(road1.x + right, end))
  const d = (x - x0R * (1 - v) - x1L * v) / (x1R - x1L)
  const slopeX = (hD - hC) / (x1R - x1L)
  return {
    height: hB * (1 - v) + hC * (v - d) + hD * d,
    slopeX,
    slopeS: (hD - hB - slopeX * (x1R - x0R)) / span,
  }
}
