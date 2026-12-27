import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { BufferSwap, changedRows, originAhead, swapReach } from './buffer-swap'
import { originLayout } from './origin'
import { uploads } from './upload-desk'

test('the next step is known a little before it is taken, both ways', () => {
  const { reach } = originLayout
  expect(originAhead(0, 0)).toBe(0)
  expect(originAhead(0, reach - swapReach - 1)).toBe(0)
  expect(originAhead(0, reach - swapReach + 1)).toBe(1024)
  expect(originAhead(0, -reach + swapReach - 1)).toBe(-1024)
})

test('a buffer sent ahead only needs what changed since, and holds the same values', () => {
  uploads.clear()
  const context = { bufferData: () => {}, bufferSubData: () => {} }
  uploads.watch(context as unknown as WebGL2RenderingContext)
  const live = new THREE.InstancedBufferAttribute(new Float32Array(400).fill(1), 4)
  const swap = new BufferSwap(4)
  const move = (array: THREE.TypedArray) => {
    for (let at = 2; at < array.length; at += 4) array[at] = (array[at] as number) + 1024
  }
  swap.prepare(live, 1024, move)
  uploads.flush(Number.POSITIVE_INFINITY)
  const [spare] = Object.values(uploads.courier.geometry.attributes) as [THREE.BufferAttribute]
  expect(spare.updateRanges).toEqual([{ start: 0, count: 400 }])
  const card = Float32Array.from(spare.array)
  spare.onUploadCallback()
  live.array[41] = 7
  live.array[45] = 8
  move(live.array)
  const wanted = Array.from(live.array)
  const next = swap.swap(live, 100)
  expect(next as THREE.BufferAttribute).toBe(spare)
  expect(next.updateRanges).toEqual([{ start: 40, count: 8 }])
  for (const { start, count } of next.updateRanges)
    card.set(next.array.subarray(start, start + count), start)
  expect(Array.from(card)).toEqual(wanted)
  expect(swap.swap(next, 100)).toBe(next)
  uploads.clear()
})

test('a twin can be made early with almost nothing sent, and is filled before the step', () => {
  uploads.clear()
  const context = { bufferData: () => {}, bufferSubData: () => {} }
  uploads.watch(context as unknown as WebGL2RenderingContext)
  const live = new THREE.InstancedBufferAttribute(new Float32Array(400).fill(3), 4)
  const swap = new BufferSwap(4)
  swap.ready(live)
  expect(uploads.waiting).toBe(16)
  uploads.flush(Number.POSITIVE_INFINITY)
  const [spare] = Object.values(uploads.courier.geometry.attributes) as [THREE.BufferAttribute]
  spare.onUploadCallback()
  expect(swap.swap(live, 100)).toBe(live)
  swap.ready(live)
  swap.prepare(live, 1024, (array) => array.fill(5))
  live.array.fill(5)
  const next = swap.swap(live, 100)
  expect(next as THREE.BufferAttribute).toBe(spare)
  expect(next.updateRanges).toEqual([
    { start: 0, count: 4 },
    { start: 0, count: 400 },
  ])
  uploads.clear()
})

test('the rows that changed are found the same as by comparing every number', () => {
  const plain = (array: THREE.TypedArray, held: THREE.TypedArray, rows: number, size: number) => {
    const spans: number[] = []
    let from = -1
    for (let row = 0; row <= rows; row++) {
      const same =
        row === rows ||
        Array.from({ length: size }, (_, at) => row * size + at).every((at) =>
          Object.is(array[at], held[at]),
        )
      if (same && from >= 0) spans.push(from, row - from)
      if (same) from = -1
      else if (from < 0) from = row
    }
    return spans
  }
  let seed = 7
  const roll = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (const Kind of [Float32Array, Uint16Array, Uint8Array])
    for (const size of [1, 2, 3, 16])
      for (const share of [0, 0.02, 0.5, 1]) {
        const rows = 61
        const held = new Kind(rows * size).map(() => Math.floor(roll() * 200))
        const array = held.map((value) => (roll() < share ? value + 1 : value))
        for (const count of [0, 1, 60, 61])
          expect(changedRows(array, held, count, size)).toEqual(plain(array, held, count, size))
      }
  expect(changedRows(new Float32Array([0, 1]), new Float32Array([-0, 1]), 2, 1)).toEqual([0, 1])
})
