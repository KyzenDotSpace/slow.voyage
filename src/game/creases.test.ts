import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { creases, mendCreases } from './creases'

function bentCorners(geometry: THREE.BufferGeometry) {
  const index = geometry.getIndex()
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  if (!index) throw new Error('The mesh has no index')
  const triangle = new THREE.Triangle()
  const facing = new THREE.Vector3()
  const own = new THREE.Vector3()
  let bent = 0
  for (let at = 0; at < index.count; at += 3) {
    triangle.setFromAttributeAndIndices(
      position,
      index.getX(at),
      index.getX(at + 1),
      index.getX(at + 2),
    )
    if (triangle.getArea() < 1e-9) continue
    triangle.getNormal(facing)
    for (let turn = 0; turn < 3; turn++) {
      own.fromBufferAttribute(normal, index.getX(at + turn)).normalize()
      if (own.dot(facing) < creases.bent) bent++
    }
  }
  return bent
}

function foldedLip() {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, -1, 1, 0, -1, 0, -0.05, -1], 3),
  )
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, -1, 0], 3),
  )
  geometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1], 3),
  )
  geometry.setIndex([0, 1, 3, 0, 3, 2, 0, 4, 1])
  return geometry
}

const cars = [
  'supercar',
  'supercar-grand',
  'supercar-track',
  'supercar-longtail',
  'hatchback',
  'pickup',
  'roadster',
  'touring',
]

async function painted(name: string) {
  const file = Bun.file(new URL(`../assets/models/cars/${name}.glb`, import.meta.url))
  const { scene } = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(await file.arrayBuffer(), '')
  const found: THREE.BufferGeometry[] = []
  scene.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material.name === 'body') found.push(part.geometry)
  })
  return found
}

describe('sharp folds in the bodywork', () => {
  test('each side of a fold gets a normal of its own', () => {
    const lip = foldedLip()
    expect(bentCorners(lip)).toBeGreaterThan(0)
    const added = mendCreases(lip)
    expect(added).toBeGreaterThan(0)
    expect(bentCorners(lip)).toBe(0)
    expect(lip.getAttribute('position').count).toBe(5 + added)
  })

  test('the new corners keep the place and colour of the old ones', () => {
    const lip = foldedLip()
    const before = lip.clone().toNonIndexed()
    mendCreases(lip)
    const after = lip.toNonIndexed()
    for (const name of ['position', 'color'])
      expect(Array.from(after.getAttribute(name).array)).toEqual(
        Array.from(before.getAttribute(name).array),
      )
  })

  test('a flat facet on a rounded edge is rounded like the rest', () => {
    const [down, back] = [Math.sin(Math.PI / 3), 0.5]
    const flat = [0, back, -down]
    const round = [0, down, -0.5]
    const ridge = new THREE.BufferGeometry()
    ridge.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [0, 0, 1, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0, -down, -back, 1, -down, -back, 0, 0, 0, 1, 0, 0],
        3,
      ),
    )
    ridge.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        [[0, 1, 0], [0, 1, 0], round, round, flat, flat, flat, flat].flat(),
        3,
      ),
    )
    ridge.setIndex([0, 1, 3, 0, 3, 2, 6, 7, 5, 6, 5, 4])
    expect(mendCreases(ridge)).toBe(2)
    const index = ridge.getIndex()
    if (!index) throw new Error('The ridge has no index')
    const lit = new THREE.Vector3().fromBufferAttribute(ridge.getAttribute('normal'), index.getX(6))
    expect(lit.distanceTo(new THREE.Vector3(0, down, -0.5))).toBeLessThan(1e-6)
  })

  test('smooth bodywork is left alone', () => {
    const ball = new THREE.SphereGeometry(1, 24, 16)
    const normal = ball.getAttribute('normal')
    expect(mendCreases(ball)).toBe(0)
    expect(ball.getAttribute('normal')).toBe(normal)
  })

  test('packed vertex data keeps its layout and gains no needless corners', () => {
    const lip = foldedLip()
    const count = lip.getAttribute('position').count
    const woven = new THREE.InterleavedBuffer(new Int16Array(count * 8), 8)
    const position = new THREE.InterleavedBufferAttribute(woven, 3, 0, false)
    const normal = new THREE.InterleavedBufferAttribute(woven, 3, 4, true)
    for (let vertex = 0; vertex < count; vertex++) {
      const from = lip.getAttribute('position')
      const facing = lip.getAttribute('normal')
      position.setXYZ(
        vertex,
        from.getX(vertex) * 1000,
        from.getY(vertex) * 1000,
        from.getZ(vertex) * 1000,
      )
      normal.setXYZ(vertex, facing.getX(vertex), facing.getY(vertex), facing.getZ(vertex))
    }
    lip.setAttribute('position', position)
    lip.setAttribute('normal', normal)
    const added = mendCreases(lip)
    expect(added).toBeGreaterThan(0)
    expect(bentCorners(lip)).toBe(0)
    const kept = lip.getAttribute('position')
    const lit = lip.getAttribute('normal')
    if (!(kept instanceof THREE.InterleavedBufferAttribute)) throw new Error('The layout changed')
    if (!(lit instanceof THREE.InterleavedBufferAttribute)) throw new Error('The layout changed')
    expect(kept.data).toBe(lit.data)
    expect(kept.data.array).toBeInstanceOf(Int16Array)
    expect(kept.data.array).toHaveLength((count + added) * 8)
    expect(mendCreases(lip)).toBe(0)
  })

  test.each(cars)('%s paint has no corner lit from the wrong side', async (name) => {
    const parts = await painted(name)
    expect(parts.length).toBeGreaterThan(0)
    for (const part of parts) {
      const count = part.getAttribute('position').count
      const added = mendCreases(part)
      expect(bentCorners(part)).toBe(0)
      expect(added).toBeLessThan(count * 0.15)
    }
  })
})
