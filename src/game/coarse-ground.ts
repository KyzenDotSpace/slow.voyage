import type * as THREE from 'three'
import type { Steps } from './steps'

export const coarseGrid = { rows: 4, columns: 2, slip: 0.5, batch: 6 } as const

export interface CoarseShape {
  index: Uint16Array | Uint32Array
  error: number
}

export function coarseColumns(offsets: readonly number[], band: number) {
  const kept: number[] = []
  const last = offsets.length - 1
  const middle = last / 2
  for (let column = 0; column <= last; column++) {
    const apart = Math.abs(column - middle)
    const inner = Math.abs(offsets[column] as number) <= band
    if (inner || column === 0 || column === last || (middle - apart) % coarseGrid.columns === 0)
      kept.push(column)
  }
  return kept
}

export function* coarseGround(
  geometry: THREE.BufferGeometry,
  rows: number,
  offsets: readonly number[],
  band: number,
): Steps<CoarseShape> {
  const at = geometry.getAttribute('position').array
  const line = offsets.length
  const columns = coarseColumns(offsets, band)
  const index: number[] = []
  let error = 0
  const slack = (vertex: number, a: number, b: number, c: number, v: number, w: number) => {
    let square = 0
    for (let axis = 0; axis < 3; axis++) {
      const flat =
        (at[a * 3 + axis] as number) * (1 - v - w) +
        (at[b * 3 + axis] as number) * v +
        (at[c * 3 + axis] as number) * w
      square += (flat - (at[vertex * 3 + axis] as number)) ** 2
    }
    if (square > error) error = square
  }
  const add = (ar: number, ac: number, br: number, bc: number, cr: number, cc: number) => {
    const a = ar * line + ac
    let b = br * line + bc
    let c = cr * line + cc
    const twice = (bc - ac) * (cr - ar) - (cc - ac) * (br - ar)
    if (!twice) return
    for (let row = Math.min(ar, br, cr); row <= Math.max(ar, br, cr); row++)
      for (let column = Math.min(ac, bc, cc); column <= Math.max(ac, bc, cc); column++) {
        const v = ((column - ac) * (cr - ar) - (cc - ac) * (row - ar)) / twice
        const w = ((bc - ac) * (row - ar) - (column - ac) * (br - ar)) / twice
        if (v >= 0 && w >= 0 && v + w <= 1) slack(row * line + column, a, b, c, v, w)
      }
    if (twice < 0) [b, c] = [c, b]
    index.push(a, b, c)
  }
  const inBand = (column: number) => Math.abs(offsets[column] as number) <= band
  for (let next = 1; next < columns.length; next++) {
    if (next % coarseGrid.batch === 0) yield
    const left = columns[next - 1] as number
    const right = columns[next] as number
    const inner = inBand(left) && inBand(right)
    const step = inner ? 1 : coarseGrid.rows
    for (let low = 0; low < rows; low += step) {
      const high = Math.min(rows, low + step)
      const fineLeft = inBand(left)
      const fineRight = inBand(right)
      const apexColumn = fineLeft ? right : left
      const sideColumn = fineLeft ? left : right
      const apexRow = low === 0 ? high : low
      const sideRow = low === 0 ? low : high
      const fineSide = !inner && (fineLeft || fineRight)
      const fineRow = low === 0 || high === rows
      const stride = fineSide ? 1 : high - low
      for (let row = low; row < high; row += stride)
        add(apexRow, apexColumn, row, sideColumn, row + stride, sideColumn)
      const span = fineRow ? 1 : right - left
      for (let column = left; column < right; column += span)
        add(apexRow, apexColumn, sideRow, column, sideRow, column + span)
    }
  }
  const large = (geometry.index?.array.BYTES_PER_ELEMENT ?? 4) > 2
  return {
    index: large ? Uint32Array.from(index) : Uint16Array.from(index),
    error: Math.sqrt(error),
  }
}

export function coarseFrom(error: number, focal: number) {
  return (error * focal) / coarseGrid.slip
}
