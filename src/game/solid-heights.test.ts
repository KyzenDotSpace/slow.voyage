import { afterAll, beforeAll, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { type LandmarkKind, landmarkGeometry, landmarkHeights, landmarkSolids } from './landmarks'
import { landscapeProfiles } from './landscapes'
import type { RoadsideKind } from './scenes/scene'

const hadDocument = 'document' in globalThis

beforeAll(() => {
  if (!hadDocument)
    Reflect.set(globalThis, 'document', { createElement: () => ({ getContext: () => null }) })
})

afterAll(() => {
  if (!hadDocument) Reflect.deleteProperty(globalThis, 'document')
})

async function modelShape(kind: RoadsideKind) {
  await MeshoptDecoder.ready
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const bytes = readFileSync(kind.url)
  const gltf = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  gltf.scene.updateMatrixWorld(true)
  const root = kind.part ? gltf.scene.getObjectByName(kind.part) : gltf.scene
  const box = new THREE.Box3()
  root?.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    const packed = part.geometry.getAttribute('position')
    const corner = new THREE.Vector3()
    for (let vertex = 0; vertex < packed.count; vertex++)
      box.expandByPoint(corner.fromBufferAttribute(packed, vertex).applyMatrix4(part.matrixWorld))
  })
  return {
    tall: box.max.y - box.min.y,
    span: Math.max(box.max.x - box.min.x, box.max.z - box.min.z),
  }
}

const solidKinds = [
  ...new Map(
    Object.values(landscapeProfiles)
      .flatMap((scene) => Object.values(scene.kinds))
      .filter((kind) => kind.solid > 0 && !kind.rock)
      .map((kind) => [`${kind.url}#${kind.part ?? ''}`, kind] as const),
  ).values(),
]

test('every solid roadside model states how tall it stands', () => {
  for (const scene of Object.values(landscapeProfiles))
    for (const [name, kind] of Object.entries(scene.kinds))
      if (kind.solid > 0) expect({ name, rise: (kind.rise ?? 0) > 0 }).toEqual({ name, rise: true })
})

test.each(
  solidKinds.map(
    (kind) => [kind.url.split('/').slice(-2).join('/'), kind.part ?? '', kind] as const,
  ),
)('%s %s is solid to the top of its model when it stands tall', async (_file, _part, kind) => {
  const { tall, span } = await modelShape(kind)
  if ((tall / span) * kind.size[0] < 2.5) return
  expect(kind.rise ?? 0).toBeGreaterThanOrEqual(tall / span - 0.005)
  expect(kind.rise ?? 0).toBeLessThan(tall / span + 0.05)
})

test.each(Object.keys(landmarkHeights) as LandmarkKind[])(
  'a %s is solid up to the top of its drawn body',
  (kind) => {
    const landmark = { id: 1, kind, x: 0, s: 0, height: 20, yaw: 0, drop: 0 }
    const built = landmarkGeometry(landmark, 0)
    const top = Math.max(
      ...[built.body, built.glow].flatMap((geometry) => {
        if (!geometry) return []
        geometry.computeBoundingBox()
        return [geometry.boundingBox?.max.y ?? 0]
      }),
    )
    for (const solid of landmarkSolids(landmark)) {
      expect(solid.top).toBeGreaterThanOrEqual(top)
      expect(solid.top).toBeLessThan(top + 0.1)
    }
  },
)
