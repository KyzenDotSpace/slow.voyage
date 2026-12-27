import type * as THREE from 'three'
import { nextOrigin } from './origin'
import { uploads } from './upload-desk'

export const swapReach = 40

export function originAhead(origin: number, s: number) {
  const forward = nextOrigin(origin, s + swapReach)
  return forward === origin ? nextOrigin(origin, s - swapReach) : forward
}

function wordsOf({ buffer, byteOffset, byteLength }: THREE.TypedArray) {
  return new Uint32Array(buffer, byteOffset, byteLength / 4)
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

  begin(live: Attribute, key: number) {
    if (key === this.key || !uploads.active) return null
    this.match(live)
    this.key = key
    return (this.spare as Attribute).array
  }

  take(live: Attribute, key: number): Attribute | null {
    const { spare } = this
    if (!spare || key !== this.key || spare.array.length !== live.array.length) return null
    this.key = Number.NaN
    uploads.settle(spare)
    live.clearUpdateRanges()
    this.spare = live
    return spare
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
    const end = Math.min(array.length, count * size)
    const held = spare.array
    const wanted = wordsOf(array)
    const found = wordsOf(held)
    let from = -1
    for (let start = 0; start <= end; start += size) {
      const stop = Math.min(end, start + size)
      let apart = 0
      for (let at = start; at < stop; at++) apart |= (wanted[at] as number) ^ (found[at] as number)
      if (!apart) {
        if (from >= 0) spare.addUpdateRange(from, start - from)
        from = -1
      } else if (from < 0) from = start
    }
    if (spare.updateRanges.length) spare.needsUpdate = true
    held.set(array)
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
