import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { coarseFrom } from './coarse-ground'
import { leanFocal } from './lean-plants'
import { type ShapeStep, SteppedMeshes } from './mesh-steps'
import { fernDetails, fernGeometry, palmDetails, palmGeometry } from './palms'

const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 5000)
const focal = leanFocal / Math.tan(Math.PI / 6)

test('a tile of palms takes the coarsest shape whose error stays under half a pixel', () => {
  const steps: ShapeStep[] = palmDetails.map((detail) => ({
    error: detail.error,
    geometry: palmGeometry(1, detail),
  }))
  const mesh = new THREE.InstancedMesh(
    steps[0]?.geometry as THREE.BufferGeometry,
    new THREE.MeshBasicMaterial(),
    2,
  )
  mesh.setMatrixAt(0, new THREE.Matrix4())
  mesh.setMatrixAt(1, new THREE.Matrix4().makeTranslation(3, 0, -100))
  const tile = new THREE.Group()
  tile.position.z = -5000
  tile.add(mesh)
  const field = new SteppedMeshes()
  field.add(mesh, steps)
  const near = (mesh.boundingBox as THREE.Box3).max.z
  const chosen = (away: number) => {
    camera.position.set(0, 2, -5000 + near + away)
    field.choose(camera)
    return steps.findIndex(({ geometry }) => geometry === mesh.geometry)
  }
  expect(chosen(0)).toBe(0)
  for (const [index, { error }] of steps.entries()) {
    const from = coarseFrom(error, focal)
    if (index) expect(chosen(from - 1)).toBe(index - 1)
    expect(chosen(from + 1)).toBe(index)
  }
  mesh.dispose()
  expect(field.size).toBe(0)
})

test('the coarser palms and ferns keep the size, the leaf cover and the attributes of the full ones', () => {
  const cover = (geometry: THREE.BufferGeometry) => {
    const at = geometry.getAttribute('position') as THREE.BufferAttribute
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    let sum = 0
    for (let index = Number(geometry.userData.trunk ?? 0); index < at.count; index += 3) {
      a.fromBufferAttribute(at, index)
      b.fromBufferAttribute(at, index + 1).sub(a)
      c.fromBufferAttribute(at, index + 2).sub(a)
      sum += b.cross(c).length() / 2
    }
    return sum
  }
  for (const [details, build] of [
    [palmDetails, palmGeometry],
    [fernDetails, fernGeometry],
  ] as const) {
    const full = build(1)
    full.computeBoundingBox()
    let last = Number.POSITIVE_INFINITY
    for (const detail of details) {
      const lean = build(1, detail)
      lean.computeBoundingBox()
      const count = lean.getAttribute('position').count
      expect(count).toBeLessThan(last)
      last = count
      expect(Object.keys(lean.attributes)).toEqual(Object.keys(full.attributes))
      expect(cover(lean) / cover(full)).toBeGreaterThan(0.85)
      expect(cover(lean) / cover(full)).toBeLessThan(1.15)
      const [box, whole] = [lean.boundingBox, full.boundingBox] as [THREE.Box3, THREE.Box3]
      expect(box.min.distanceTo(whole.min)).toBeLessThan(detail.error * 4 + 0.001)
      expect(box.max.distanceTo(whole.max)).toBeLessThan(detail.error * 4 + 0.001)
    }
  }
})
