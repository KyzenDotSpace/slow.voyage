import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { batchInstances, batchMeshes } from './mesh-batch'
import { stitchLine } from './trim'

function worldVertices(root: THREE.Group) {
  root.updateMatrixWorld(true)
  const vertices: string[] = []
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const positions = object.geometry.getAttribute('position'),
      normals = object.geometry.getAttribute('normal'),
      normalMatrix = new THREE.Matrix3().getNormalMatrix(object.matrixWorld),
      index = object.geometry.index
    for (let i = 0; i < (index?.count ?? positions.count); i++) {
      const vertex = index ? index.getX(i) : i
      const point = new THREE.Vector3()
        .fromBufferAttribute(positions, vertex)
        .applyMatrix4(object.matrixWorld)
      const normal = new THREE.Vector3()
        .fromBufferAttribute(normals, vertex)
        .applyNormalMatrix(normalMatrix)
      vertices.push(
        [...point.toArray(), ...normal.toArray()]
          .map((value) => Math.round(value * 10000) / 10000)
          .join(','),
      )
    }
  })
  return vertices.sort()
}

test('static batching preserves world surfaces, animation ownership, and shared buffers', () => {
  const root = new THREE.Group()
  root.position.set(3, 5, -2)
  root.rotation.y = 0.37
  root.scale.set(1.3, 0.9, 1.2)
  const paint = new THREE.MeshStandardMaterial(),
    trim = new THREE.MeshStandardMaterial({ color: '#222222' }),
    shared = new THREE.BoxGeometry(0.4, 0.6, 0.8),
    retired = new THREE.SphereGeometry(0.35, 8, 6)
  const door = new THREE.Mesh(shared, paint),
    body = new THREE.Mesh(retired, paint),
    bumper = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 0.1), trim)
  door.position.set(0.7, 0.5, -0.3)
  door.rotation.z = 0.2
  body.position.set(-0.2, 0.4, 0.6)
  const pivot = new THREE.Group()
  pivot.position.set(-0.7, 0.3, -0.5)
  pivot.rotation.y = 0.5
  const wheel = new THREE.Mesh(shared, paint)
  wheel.rotation.x = 0.3
  pivot.add(wheel)
  root.add(door, body, bumper, pivot)
  const before = worldVertices(root)
  let retiredDisposals = 0,
    sharedDisposals = 0
  retired.addEventListener('dispose', () => retiredDisposals++)
  shared.addEventListener('dispose', () => sharedDisposals++)
  batchMeshes(root, [pivot])
  expect(worldVertices(root)).toEqual(before)
  expect(wheel.parent).toBe(pivot)
  expect(root.getObjectById(wheel.id)).toBe(wheel)
  expect(sharedDisposals).toBe(0)
  expect(retiredDisposals).toBe(1)
  let meshes = 0
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) meshes++
  })
  expect(meshes).toBe(3)
  pivot.rotation.y = -0.5
  expect(worldVertices(root)).not.toEqual(before)
  const geometries = new Set<THREE.BufferGeometry>()
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) geometries.add(object.geometry)
  })
  for (const geometry of geometries) geometry.dispose()
  expect(sharedDisposals).toBe(1)
  paint.dispose()
  trim.dispose()
})

test('patterned surfaces keep their texture coordinates when they are joined', () => {
  const root = new THREE.Group()
  const cloth = new THREE.MeshStandardMaterial({ map: new THREE.Texture() })
  const pad = new THREE.Mesh(new THREE.BoxGeometry(1, 0.2, 0.4), cloth)
  const roll = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), cloth)
  roll.position.set(0.2, 0.4, 0.1)
  roll.rotation.x = 0.6
  root.add(pad, roll)
  const spots = () => {
    root.updateMatrixWorld(true)
    const found: string[] = []
    root.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return
      const { position, uv } = part.geometry.attributes
      const index = part.geometry.getIndex()
      for (let at = 0; at < (index?.count ?? position.count); at++) {
        const vertex = index ? index.getX(at) : at
        const place = new THREE.Vector3()
          .fromBufferAttribute(position, vertex)
          .applyMatrix4(part.matrixWorld)
        found.push(
          [...place.toArray(), uv.getX(vertex), uv.getY(vertex)]
            .map((value) => Math.round(value * 10000) / 10000 + 0)
            .join(),
        )
      }
    })
    return found.sort()
  }
  const before = spots()
  batchMeshes(root)
  expect(root.children).toHaveLength(1)
  expect(spots()).toEqual(before)
})

test('stitching in one thread becomes one draw with every stitch where it was', () => {
  const root = new THREE.Group()
  const thread = new THREE.MeshStandardMaterial()
  const spin = new THREE.Group()
  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const seams = [
    stitchLine([at(0, 0, 0), at(0, 0, 0.2)], thread),
    stitchLine([at(1, 0, 0), at(1, 0.1, 0.2)], thread),
  ]
  seams[1]?.position.set(0, 0.3, 0)
  const turning = stitchLine([at(0, 0, 0), at(0.1, 0, 0)], thread)
  spin.add(turning)
  root.add(...seams, spin)
  const stitches = () => {
    root.updateMatrixWorld(true)
    const found: string[] = []
    root.traverse((part) => {
      if (!(part instanceof THREE.InstancedMesh)) return
      const matrix = new THREE.Matrix4()
      for (let index = 0; index < part.count; index++) {
        part.getMatrixAt(index, matrix)
        found.push(
          matrix
            .premultiply(part.matrixWorld)
            .toArray()
            .map((value) => Math.round(value * 10000) / 10000 + 0)
            .join(),
        )
      }
    })
    return found.sort()
  }
  const before = stitches()
  batchInstances(root, [spin])
  expect(turning.parent).toBe(spin)
  expect(root.children).toHaveLength(2)
  expect(stitches()).toEqual(before)
})

test('a hidden part stays apart from the merged ones and keeps its own switch', () => {
  for (const material of [
    new THREE.MeshStandardMaterial(),
    new THREE.MeshStandardMaterial({ map: new THREE.Texture() }),
  ]) {
    const root = new THREE.Group()
    root.visible = false
    const add = (x: number, parent: THREE.Object3D = root) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material)
      mesh.position.x = x
      parent.add(mesh)
      return mesh
    }
    add(0)
    add(2)
    const spare = add(4)
    spare.visible = false
    const folded = new THREE.Group()
    folded.visible = false
    root.add(folded)
    const inside = add(6, folded)
    batchMeshes(root)
    expect(spare.parent).toBe(root)
    expect(inside.parent).toBe(folded)
    const [merged, ...rest] = root.children.filter(
      (part) => part instanceof THREE.Mesh && part.visible,
    )
    expect(rest).toEqual([])
    expect(new THREE.Box3().setFromObject(merged as THREE.Mesh).max.x).toBe(2.5)
    spare.visible = true
    expect(spare.geometry.getAttribute('position').count).toBe(24)
  }
})

test('a hidden stitched seam stays apart from the merged ones', () => {
  const root = new THREE.Group()
  root.visible = false
  const thread = new THREE.MeshStandardMaterial()
  const line = (y: number) =>
    stitchLine([new THREE.Vector3(0, y, 0), new THREE.Vector3(1, y, 0)], thread)
  const seams = [line(0), line(1), line(2)]
  root.add(...seams)
  const [, , spare] = seams
  if (spare) spare.visible = false
  batchInstances(root)
  expect(root.children).toHaveLength(2)
  expect(root.children).toContain(spare as THREE.InstancedMesh)
})
