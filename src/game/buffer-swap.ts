import type * as THREE from 'three'
import { nextOrigin } from './origin'
import { uploads } from './upload-desk'

export const swapReach = 40

export function originAhead(origin: number, s: number) {
  const forward = nextOrigin(origin, s + swapReach)
  return forward === origin ? nextOrigin(origin, s - swapReach) : forward
}

function wordsOf({ buffer, byteOffset, byteLength }: THREE.TypedArray) {
  return byteOffset % 4 || byteLength % 4
    ? new Uint8Array(buffer, byteOffset, byteLength)
    : new Uint32Array(buffer, byteOffset, byteLength / 4)
}

export function changedRows(
  array: THREE.TypedArray,
  held: THREE.TypedArray,
  rows: number,
  size: number,
) {
  const next = wordsOf(array)
  const last = wordsOf(held)
  const row = (size * array.BYTES_PER_ELEMENT) / next.BYTES_PER_ELEMENT
  const end = Math.min(next.length, rows * row)
  const spans: number[] = []
  let from = -1
  for (let start = 0; start < end; start += row) {
    const stop = Math.min(end, start + row)
    let at = start
    while (at < stop && next[at] === last[at]) at++
    if (at < stop) {
      if (from < 0) from = start / row
    } else if (from >= 0) {
      spans.push(from, start / row - from)
      from = -1
    }
  }
  if (from >= 0) spans.push(from, Math.ceil(end / row) - from)
  return spans
}

export class BufferSwap<Attribute extends THREE.InstancedBufferAttribute> {
  private spare: Attribute | null = null
  private key = Number.NaN

  constructor(private size: number) {}

  ready(live: Attribute) {
    if (!uploads.active) return
    this.match(live)
    uploads.bring(this.spare as Attribute, 0, this.size)
  }

  private match(live: Attribute) {
    if (this.spare?.array.length === live.array.length) return
    this.drop()
    this.spare = live.clone() as Attribute
    this.spare.setUsage(live.usage)
  }

  prepare(live: Attribute, key: number, change: (array: THREE.TypedArray) => void) {
    if (key === this.key || !uploads.active) return
    this.match(live)
    const spare = this.spare as Attribute
    this.key = key
    spare.array.set(live.array)
    change(spare.array)
    uploads.bring(spare)
  }

  renew(rows: readonly (readonly [number, number])[], change: (array: THREE.TypedArray) => void) {
    const { spare, size } = this
    if (!spare || Number.isNaN(this.key)) return
    change(spare.array)
    for (const [start, count] of rows) uploads.bring(spare, start * size, (start + count) * size)
  }

  swap(live: Attribute, count: number): Attribute {
    const { spare, size } = this
    if (!spare || Number.isNaN(this.key) || spare.array.length !== live.array.length) return live
    this.key = Number.NaN
    uploads.settle(spare)
    const { array } = live
    const spans = changedRows(array, spare.array, count, size)
    for (let at = 0; at < spans.length; at += 2)
      spare.addUpdateRange((spans[at] ?? 0) * size, (spans[at + 1] ?? 0) * size)
    if (spare.updateRanges.length) spare.needsUpdate = true
    spare.array.set(array)
    live.clearUpdateRanges()
    this.spare = live
    return spare
  }

  drop() {
    if (this.spare) uploads.free([this.spare])
    this.spare = null
    this.key = Number.NaN
  }
}
