import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { GeometryPool, geometryPool } from './geometry-pool'

function tile(height: number, vertices = 4) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      Array.from({ length: vertices * 3 }, (_, i) => (i % 3 === 1 ? height : i)),
      3,
    ),
  )
  geometry.setAttribute(
    'roadDistance',
    new THREE.Float32BufferAttribute(
      Array.from({ length: vertices }, () => height),
      1,
    ),
  )
  geometry.setIndex(Array.from({ length: (vertices - 2) * 3 }, (_, i) => i % vertices))
  return geometry
}

test('a dropped tile lends its buffers to the next tile of the same shape, with the new tile in them', () => {
  const pool = new GeometryPool()
  const first = tile(1)
  first.computeBoundingSphere()
  pool.give(first)
  const versions = [
    (first.getAttribute('position') as THREE.BufferAttribute).version,
    (first.getAttribute('roadDistance') as THREE.BufferAttribute).version,
    first.index?.version ?? 0,
  ]
  const next = tile(7)
  const used = pool.take(next)
  expect(used).toBe(first)
  expect(Array.from(used.getAttribute('position').array)).toEqual(
    Array.from(next.getAttribute('position').array),
  )
  expect(Array.from(used.getAttribute('roadDistance').array)).toEqual([7, 7, 7, 7])
  expect(Array.from(used.index?.array ?? [])).toEqual(Array.from(next.index?.array ?? []))
  expect([
    (used.getAttribute('position') as THREE.BufferAttribute).version,
    (used.getAttribute('roadDistance') as THREE.BufferAttribute).version,
    used.index?.version ?? 0,
  ]).toEqual(versions.map((v) => v + 1))
  expect(used.boundingSphere).toBeNull()
  expect(pool.size).toBe(0)
})

test('a tile of another shape is built fresh, and the pool keeps only so many before letting go', () => {
  const pool = new GeometryPool()
  pool.give(tile(1, 4))
  const other = tile(2, 6)
  expect(pool.take(other)).toBe(other)
  let disposed = 0
  for (let index = 0; index < geometryPool.kept + 3; index++) {
    const geometry = tile(index, 5)
    geometry.addEventListener('dispose', () => disposed++)
    pool.give(geometry)
  }
  expect(disposed).toBe(3)
  expect(pool.size).toBe(geometryPool.kept + 1)
  pool.clear()
  expect(disposed).toBe(geometryPool.kept + 3)
  expect(pool.size).toBe(0)
})
