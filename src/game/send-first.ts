import type { BufferAttribute } from 'three'

export function sendFirst(attribute: BufferAttribute | null, count: number) {
  if (!attribute || !count) return
  attribute.clearUpdateRanges()
  attribute.addUpdateRange(0, count * attribute.itemSize)
  attribute.needsUpdate = true
}
