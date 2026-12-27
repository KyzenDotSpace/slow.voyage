import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { sendFirst } from './send-first'

test('only the used head of a buffer is sent, and nothing when none is used', () => {
  const matrices = new THREE.InstancedBufferAttribute(new Float32Array(160), 16)
  sendFirst(matrices, 0)
  expect(matrices.version).toBe(0)
  expect(matrices.updateRanges).toEqual([])
  sendFirst(matrices, 7)
  sendFirst(matrices, 3)
  expect(matrices.version).toBe(2)
  expect(matrices.updateRanges).toEqual([{ start: 0, count: 48 }])
  sendFirst(null, 4)
})
