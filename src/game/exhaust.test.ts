import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { condensation, roundOutlets } from './exhaust'

test('outlet discovery follows the rotated bores of real body assets, including staggered depths', async () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  for (const [name, count] of [
    ['touring', 4],
    ['roadster', 2],
    ['bodies/nissan-gt-r-nismo', 4],
    ['bodies/aston-martin-vantage', 4],
  ] as const) {
    const file = Bun.file(new URL(`../assets/models/cars/${name}.glb`, import.meta.url))
    const { scene } = await loader.parseAsync(await file.arrayBuffer(), '')
    const vehicle = new THREE.Group()
    vehicle.position.set(100, 21, -1051)
    vehicle.rotation.set(0.1, 0.8, -0.15)
    vehicle.add(scene)
    scene.rotation.y = Math.PI
    vehicle.updateMatrixWorld(true)
    const outlets = roundOutlets(scene, vehicle.matrixWorld.clone().invert())
    expect(outlets).toHaveLength(count)
    for (const [x, y, z] of outlets) {
      expect(y).toBeGreaterThan(0.18)
      expect(z).toBeGreaterThan(1.84)
      expect(
        outlets.some(([u, v, w]) => Math.abs(x + u) + Math.abs(v - y) + Math.abs(w - z) < 0.003),
      ).toBe(true)
    }
    if (name === 'bodies/aston-martin-vantage') {
      const depths = outlets.map((tip) => tip[2])
      expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(0.03)
    }
  }
})

test('the visible plume clears on a warm start and disperses with road speed', () => {
  expect(condensation(24, 0, 0, 0)).toBe(0)
  expect(condensation(14, 1, 0, 0)).toBe(0)
  expect(condensation(-5, 0, 0, 0.5)).toBeGreaterThan(condensation(-5, 1, 0, 0.5))
  expect(condensation(-5, 0, 0, 0.5)).toBeGreaterThan(condensation(-5, 0, 25, 1))
})
