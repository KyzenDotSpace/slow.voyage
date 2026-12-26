import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { coarseColumns, coarseFrom, coarseGround } from './coarse-ground'
import { groundGeometry } from './ground'
import { groundLayout, groundOffsets } from './ground-grid'
import { roadLayout } from './road'
import { RoomBatch } from './section-batch'
import { finished } from './steps'
import { defaults, World } from './world'

const world = new World({ ...defaults, landscape: 'alpine' })
const offsets = groundOffsets(world.roadway)
const band = world.roadway.halfWidth + roadLayout.verge + 0.01
const rows = groundLayout.fullRows
const line = offsets.length
const tile = () => groundGeometry(world, 4320, new THREE.Color(), new THREE.Color())
const shaped = (geometry: THREE.BufferGeometry) =>
  finished(coarseGround(geometry, rows, offsets, band))

const plan = (index: ArrayLike<number>) => {
  let area = 0
  let least = Number.POSITIVE_INFINITY
  for (let at = 0; at < index.length; at += 3) {
    const [a, b, c] = [0, 1, 2].map((corner) => {
      const vertex = index[at + corner] as number
      return [vertex % line, Math.floor(vertex / line)] as const
    }) as [readonly [number, number], readonly [number, number], readonly [number, number]]
    const twice = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    area += twice / 2
    least = Math.min(least, twice)
  }
  return { area, least }
}

test('the coarse ground covers the whole tile once with under a quarter of the triangles', () => {
  const geometry = tile()
  const { index } = shaped(geometry)
  expect(index.length).toBeLessThan((geometry.index?.count ?? 0) / 4)
  const { area, least } = plan(index)
  expect(area).toBe(rows * (line - 1))
  expect(least).toBeGreaterThan(0)
})

test('the coarse ground keeps every vertex under the road and at both ends of the tile', () => {
  const { index } = shaped(tile())
  const used = new Set(index)
  for (let row = 0; row <= rows; row++)
    for (const [column, offset] of offsets.entries())
      if (Math.abs(offset) <= band || row === 0 || row === rows)
        expect(used.has(row * line + column)).toBe(true)
  expect(coarseColumns(offsets, band)[0]).toBe(0)
})

test('no point of the ground is further from the coarse ground than its error says', () => {
  const geometry = tile()
  const { index, error } = shaped(geometry)
  const mesh = new THREE.Mesh(
    new THREE.BufferGeometry()
      .setAttribute('position', geometry.getAttribute('position'))
      .setIndex(new THREE.BufferAttribute(index, 1)),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
  )
  const ray = new THREE.Raycaster()
  const point = new THREE.Vector3()
  const down = new THREE.Vector3(0, -1, 0)
  let worst = 0
  for (let vertex = line + 5; vertex < line * rows; vertex += 397) {
    point.fromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute, vertex)
    const height = point.y
    point.y += 100
    ray.set(point, down)
    const [hit] = ray.intersectObject(mesh)
    if (hit) worst = Math.max(worst, Math.abs(hit.point.y - height))
  }
  expect(worst).toBeGreaterThan(0)
  expect(worst).toBeLessThanOrEqual(error * 1.5)
  expect(error).toBeLessThan(0.6)
})

test('a tile is drawn coarse only where its error is under half a pixel, and the full ground stays for the car', () => {
  const geometry = tile()
  const full = geometry.index?.count ?? 0
  const kept = Array.from(geometry.index?.array ?? [])
  const coarse = shaped(geometry)
  geometry.userData.coarse = coarse
  const vertices = geometry.getAttribute('position').count
  const batch = new RoomBatch(2, vertices * 2, full * 3, new THREE.MeshBasicMaterial())
  const id = batch.addGeometry(geometry, vertices, Math.ceil(full * 1.25))
  batch.addInstance(id)
  batch.updateMatrixWorld()
  const renderer = {
    getRenderTarget: () => null,
    domElement: { height: 1700 },
  } as unknown as THREE.WebGLRenderer
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 5000)
  const inner = batch as unknown as { _multiDrawCounts: Int32Array; _multiDrawCount: number }
  const focal = 850 / Math.tan(Math.PI / 6)
  geometry.computeBoundingBox()
  const box = geometry.boundingBox as THREE.Box3
  const drawn = (away: number) => {
    const centre = box.getCenter(new THREE.Vector3())
    camera.position.set(centre.x, centre.y, box.max.z + away)
    camera.updateMatrixWorld()
    batch.onBeforeRender(
      renderer,
      new THREE.Scene(),
      camera,
      batch.geometry,
      batch.material as THREE.Material,
      new THREE.Group(),
    )
    expect(inner._multiDrawCount).toBe(1)
    return inner._multiDrawCounts[0]
  }
  const from = coarseFrom(coarse.error, focal)
  expect((coarse.error * focal) / from).toBeCloseTo(0.5, 6)
  expect(drawn(from * 0.9)).toBe(full)
  expect(drawn(from * 1.1)).toBe(coarse.index.length)
  expect(drawn(1)).toBe(full)
  expect(Array.from(geometry.index?.array ?? [])).toEqual(kept)
})
