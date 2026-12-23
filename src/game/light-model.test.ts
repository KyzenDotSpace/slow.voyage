import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { Boulders, plantDetail } from './boulders'
import { lightened, simplifierReady } from './light-model'
import { shadowLayer } from './shadow-layer'

await simplifierReady

const flat = () => ({ ground: 0, slope: null })
const count = (geometry: THREE.BufferGeometry) => (geometry.index?.count ?? 0) / 3

test('the light copy of a plant keeps its size with under half the triangles', () => {
  const full = new THREE.IcosahedronGeometry(1, 0)
  const round = new THREE.SphereGeometry(1, 32, 24)
  const light = lightened(round)
  expect(count(light)).toBeLessThan(count(round) / 2)
  const used = new THREE.Box3()
  const at = light.getAttribute('position')
  for (const vertex of light.index?.array ?? [])
    used.expandByPoint(new THREE.Vector3().fromBufferAttribute(at, vertex))
  expect(used.getSize(new THREE.Vector3()).y).toBeGreaterThan(1.9)
  expect(lightened(full)).toBe(full)
})

test('big things lose less shape than small ones, so none moves by more than a hand', () => {
  const round = new THREE.SphereGeometry(1, 32, 24)
  expect(count(lightened(round, 15))).toBeGreaterThan(count(lightened(round, 2)))
})

describe('plants near the road', () => {
  const plant = () => {
    const boulders = new Boulders('highlands', 'summer')
    const geometry = new THREE.SphereGeometry(1, 32, 24)
    const model = {
      parts: [{ geometry, light: lightened(geometry), material: new THREE.MeshStandardMaterial() }],
      rock: false,
      leafy: true,
      glow: 1,
      span: 1,
      base: 0,
    }
    const internal = boulders as unknown as {
      loaded: boolean
      models: Map<unknown, unknown>
      kinds: Record<string, unknown>
    }
    internal.loaded = true
    internal.kinds = { bush: model }
    internal.models.set(model, model)
    return { boulders, model }
  }
  const at = (s: number) => ({ kind: 'bush', x: 4, s, yaw: 0, size: 1, radius: 0, rise: 1 })
  const drawn = (boulders: Boulders, geometry: THREE.BufferGeometry) =>
    (boulders.group.children as THREE.InstancedMesh[])
      .filter((mesh) => !mesh.castShadow && mesh.geometry === geometry)
      .reduce((sum, mesh) => sum + mesh.count, 0)

  test('every plant is drawn once, in full close to the car and light further away', () => {
    const { boulders, model } = plant()
    const spots = Array.from({ length: 80 }, (_, index) => at(index * 4))
    boulders.add(spots, flat, 'near')
    for (const s of [0, 100, 101, 300]) {
      boulders.sort(0, s)
      const [part] = model.parts
      const full = drawn(boulders, part?.geometry as THREE.BufferGeometry)
      const light = drawn(boulders, part?.light as THREE.BufferGeometry)
      expect(full + light).toBe(spots.length)
      const within = spots.filter((spot) => Math.hypot(4, spot.s - s) < plantDetail.reach).length
      expect(Math.abs(full - within)).toBeLessThanOrEqual(1)
    }
  })

  test('taking a tile away leaves the plants of the other tiles in place', () => {
    const { boulders, model } = plant()
    const release = boulders.add([at(10), at(14)], flat, 'near')
    boulders.add([at(20)], flat, 'near')
    release()
    boulders.sort(0, 0)
    const [part] = model.parts
    expect(drawn(boulders, part?.geometry as THREE.BufferGeometry)).toBe(1)
    const mesh = (boulders.group.children as THREE.InstancedMesh[]).find(
      (child) => child.count === 1,
    ) as THREE.InstancedMesh
    const pose = new THREE.Matrix4()
    mesh.getMatrixAt(0, pose)
    expect(pose.elements[14]).toBe(-20)
  })

  test('shadows come from the light copy only', () => {
    const { boulders, model } = plant()
    boulders.add([at(5)], flat, 'near')
    const casting = (boulders.group.children as THREE.InstancedMesh[]).filter(
      (mesh) => mesh.castShadow,
    )
    expect(casting).toHaveLength(1)
    expect(casting[0]?.geometry).toBe(model.parts[0]?.light)
    expect(casting[0]?.count).toBe(1)
    const picture = new THREE.PerspectiveCamera()
    const sun = new THREE.DirectionalLight()
    sun.shadow.camera.layers.enable(shadowLayer)
    expect(casting[0]?.layers.test(picture.layers)).toBe(false)
    expect(casting[0]?.layers.test(sun.shadow.camera.layers)).toBe(true)
  })
})
