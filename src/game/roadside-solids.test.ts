import { afterAll, beforeAll, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { boulderLayout, planFlora, plantSolids } from './boulders'
import { cameraClear, sceneryClear } from './director'
import { groundLayout } from './ground-grid'
import { type Landscape, landscapeProfiles } from './landscapes'
import { obstacleField } from './pilot-trials'
import { tileFootprints } from './scenery-footprints'
import type { RoadsideKind } from './scenes/scene'
import { defaults, World } from './world'

const audit = { heights: [0.5, 1, 1.5], trunk: [0.5], thick: 0.13, stray: 0.4 }
const hadDocument = 'document' in globalThis

beforeAll(() => {
  if (!hadDocument)
    Reflect.set(globalThis, 'document', { createElement: () => ({ getContext: () => null }) })
})

afterAll(() => {
  if (!hadDocument) Reflect.deleteProperty(globalThis, 'document')
})

interface Shape {
  triangles: THREE.Vector3[][]
  box: THREE.Box3
}

const shapes = new Map<string, Promise<Shape>>()

async function readShape(kind: RoadsideKind): Promise<Shape> {
  await MeshoptDecoder.ready
  const bytes = readFileSync(kind.url)
  const gltf = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
  gltf.scene.updateMatrixWorld(true)
  const wood: THREE.Vector3[][] = []
  const leaves: THREE.Vector3[][] = []
  const box = new THREE.Box3()
  const root = kind.part ? gltf.scene.getObjectByName(kind.part) : gltf.scene
  root?.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    const { index } = part.geometry
    const material = Array.isArray(part.material) ? part.material[0] : part.material
    const target = material.alphaTest > 0 ? leaves : wood
    const position = part.geometry.getAttribute('position')
    const corner = (at: number) =>
      new THREE.Vector3()
        .fromBufferAttribute(position, index ? index.getX(at) : at)
        .applyMatrix4(part.matrixWorld)
    for (let at = 0; at < (index?.count ?? position.count); at += 3) {
      const triangle = [corner(at), corner(at + 1), corner(at + 2)]
      for (const point of triangle) box.expandByPoint(point)
      target.push(triangle)
    }
  })
  return { triangles: wood.length || kind.solid === 0 ? wood : leaves, box }
}

function shapeOf(kind: RoadsideKind) {
  const key = `${kind.url}#${kind.part ?? ''}`
  const shape = shapes.get(key) ?? readShape(kind)
  shapes.set(key, shape)
  return shape
}

function sliceAt({ triangles, box }: Shape, size: number, height: number) {
  const scale = size / Math.max(box.max.x - box.min.x, box.max.z - box.min.z)
  const middle = box.getCenter(new THREE.Vector3())
  const level = box.min.y + (height + 0.04) / scale
  const joined = new Map<string, string>()
  const root = (key: string): string => {
    const next = joined.get(key) ?? key
    return next === key ? key : root(next)
  }
  const cuts: { key: string; ends: { x: number; z: number }[] }[] = []
  for (const triangle of triangles) {
    const ends: { x: number; z: number }[] = []
    for (const [side, from] of triangle.entries()) {
      const to = triangle[(side + 1) % 3] as THREE.Vector3
      if (from.y < level === to.y < level) continue
      const share = (level - from.y) / (to.y - from.y)
      ends.push({
        x: (from.x + (to.x - from.x) * share - middle.x) * scale,
        z: (from.z + (to.z - from.z) * share - middle.z) * scale,
      })
    }
    if (ends.length !== 2) continue
    const [first, second] = ends.map(
      (end) => `${Math.round(end.x * 500)}/${Math.round(end.z * 500)}`,
    ) as [string, string]
    joined.set(root(first), root(second))
    cuts.push({ key: second, ends })
  }
  const loops = new Map<string, { x: number; z: number }[]>()
  for (const cut of cuts) {
    const key = root(cut.key)
    loops.set(key, [...(loops.get(key) ?? []), ...cut.ends])
  }
  return [...loops.values()].filter((points) => {
    const xs = points.map((point) => point.x)
    const zs = points.map((point) => point.z)
    const width = Math.max(...xs) - Math.min(...xs)
    const depth = Math.max(...zs) - Math.min(...zs)
    return Math.min(width, depth) > audit.thick
  })
}

const standing = Object.entries(landscapeProfiles).flatMap(([landscape, scene]) =>
  Object.entries(scene.kinds)
    .filter(([, kind]) => !kind.rock && !kind.lying)
    .map(([name, kind]) => [landscape as Landscape, name, kind] as const),
)

const branching = new Set(['arve', 'snag', 'deadvlei', 'quiver', 'kokerboom', 'pachira'])

test.each(standing)(
  '%s %s stops the car wherever it is drawn thick',
  async (landscape, name, kind) => {
    const shape = await shapeOf(kind)
    for (const size of kind.size) {
      const plant = { kind: name, x: 0, s: 0, yaw: 0, size, radius: size * kind.solid, rise: 0 }
      const solids = plantSolids(landscape, plant).filter((solid) => solid.radius > 0)
      for (const height of branching.has(name) ? audit.trunk : audit.heights)
        for (const loop of sliceAt(shape, size, height)) {
          const stray = Math.max(
            ...loop.map((point) =>
              Math.min(
                ...solids.map(
                  (solid) => Math.hypot(point.x - solid.x, -point.z - solid.s) - solid.radius,
                ),
              ),
            ),
          )
          expect(stray).toBeLessThan(audit.stray)
        }
    }
  },
)

test('a stone is either low enough to roll over or solid', () => {
  for (const scene of Object.values(landscapeProfiles))
    for (const kind of Object.values(scene.kinds))
      if (kind.rock) {
        expect(kind.solid).toBeGreaterThanOrEqual(0.3)
        expect(kind.rise ?? 0).toBeGreaterThan(0)
      }
  expect(boulderLayout.sink).toBe(0.3)
})

test('the camera looks past the leaves of a pachira but never stands in its stem', () => {
  const world = new World({ ...defaults, landscape: 'jungle', seed: 11 })
  const set = { trunks: obstacleField(world), fences: () => {}, traffic: () => [] }
  const length = groundLayout.tileLength
  let stems = 0
  for (let tile = 2; tile < 8; tile++) {
    const footprints = tileFootprints(world, tile)
    for (const plant of planFlora(world, tile * length, length, tile)) {
      if (plant.kind !== 'pachira') continue
      const leaves = footprints.filter((item) => item.x === plant.x && item.s === plant.s)
      expect(leaves.map((item) => item.rise)).toEqual([0])
      const [stem] = plantSolids('jungle', plant)
      if (!stem) throw new Error('a pachira has no stem')
      const eye = world.surface(stem.x, stem.s).height + 1.2
      const alone = { ...set, scenery: () => leaves }
      expect(sceneryClear(world, alone, stem.x, eye, stem.s)).toBe(true)
      expect(cameraClear(world, alone, stem.x, eye, stem.s)).toBe(false)
      stems++
    }
  }
  expect(stems).toBeGreaterThan(5)
})
