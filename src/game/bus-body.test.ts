import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { busPillars, createBusBody, windowBays } from './bus-body'
import { createVehicleModel } from './model'
import { defaults } from './world'

const names = ['paint', 'glass', 'trim', 'metal', 'mirror', 'well', 'brake', 'lights', 'plate']

function build() {
  const materials = Object.fromEntries(
    names.map((name) => [name, new THREE.MeshStandardMaterial({ name })]),
  ) as unknown as Parameters<typeof createBusBody>[0]
  return { materials, body: createBusBody(materials) }
}

function sidePanes(body: THREE.Object3D, material: THREE.Material, sign: number) {
  const found: THREE.Box3[] = []
  body.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || part.material !== material) return
    const box = new THREE.Box3().setFromObject(part)
    if (box.max.x - box.min.x < 1e-6 && box.min.x * sign > 1 && box.max.y > 1.8) found.push(box)
  })
  return found
}

test('a broken bus side window ends at a pillar', () => {
  const { materials, body } = build()
  for (const sign of [-1, 1]) {
    const panes = sidePanes(body, materials.glass, sign)
    expect(panes).toHaveLength(busPillars.length + 1)
    for (const pillar of busPillars)
      for (const { min, max } of panes)
        expect(min.z >= pillar - 1e-6 || max.z <= pillar + 1e-6).toBe(true)
  }
})

test('every bus side window has its own black panel just behind it', () => {
  const { materials, body } = build()
  for (const sign of [-1, 1]) {
    const backing = sidePanes(body, materials.trim, sign)
    for (const pane of sidePanes(body, materials.glass, sign)) {
      const behind = backing.find(
        (box) =>
          Math.hypot(
            box.min.y - pane.min.y,
            box.max.y - pane.max.y,
            box.min.z - pane.min.z,
            box.max.z - pane.max.z,
          ) < 1e-6,
      )
      if (!behind) throw new Error('A window has nothing behind it')
      expect((pane.min.x - behind.min.x) * sign).toBeCloseTo(0.006, 5)
    }
  }
})

test('the bays together cover the whole window', () => {
  const area = (outline: [number, number][]) =>
    Math.abs(THREE.ShapeUtils.area(outline.map(([z, y]) => new THREE.Vector2(z, y))))
  const outline: [number, number][] = [
    [-4, 0],
    [4, 0],
    [3, 2],
    [-3, 2],
  ]
  const bays = windowBays(outline, [-1, 2])
  expect(bays).toHaveLength(3)
  expect(bays.reduce((sum, bay) => sum + area(bay), 0)).toBeCloseTo(area(outline), 6)
})

test('the bus tail lamps glow where their lenses are', () => {
  const { materials, body } = build()
  const lenses: THREE.Box3[] = []
  body.updateMatrixWorld(true)
  body.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material === materials.brake)
      lenses.push(new THREE.Box3().setFromObject(part))
  })
  const bus = createVehicleModel({ ...defaults, vehicle: 'bus' })
  expect(bus.tailLightPositions).toHaveLength(2)
  for (const [x, y, z] of bus.tailLightPositions ?? [])
    expect(lenses.some((lens) => lens.containsPoint(new THREE.Vector3(x, y, z)))).toBe(true)
  bus.dispose()
})
