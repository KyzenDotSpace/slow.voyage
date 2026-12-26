import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { lensSpots } from './lamp-glows'
import { roundGlows } from './lamps'
import { createVehicleModel, type VehicleModel } from './model'
import { SignalLamps, signalLook, signalPatches } from './signal-lamps'
import { defaults, vehicles } from './world'

function lampBox(name: string, material: string, x: number, z: number, wide: number) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(wide, 0.1, 0.04),
    new THREE.MeshStandardMaterial({ name: material }),
  )
  mesh.name = name
  mesh.position.set(x, 0.7, z)
  return mesh
}

function car(...parts: THREE.Mesh[]) {
  const group = new THREE.Group()
  const exterior = new THREE.Group()
  exterior.add(...parts)
  group.add(exterior)
  return { group, exterior } as unknown as VehicleModel
}

const lamps = () => [
  lampBox('Headlights', 'lens_head', -0.6, -2, 0.4),
  lampBox('Headlights', 'lens_head', 0.6, -2, 0.4),
  lampBox('Taillights', 'lens_tail', 0, 2, 1.6),
]

const boundsOf = (geometry: THREE.BufferGeometry | null | undefined) => {
  expect(geometry).toBeTruthy()
  geometry?.computeBoundingBox()
  return geometry?.boundingBox ?? new THREE.Box3()
}

test('amber and clear lenses carry the indicators and reverse lamps on their own side', () => {
  const { turns, backs } = signalPatches(
    car(
      ...lamps(),
      lampBox('Body', 'lens_amber', -0.7, 2, 0.1),
      lampBox('Body', 'lens_amber', 0.7, 2, 0.1),
      lampBox('Body', 'lens_clear', -0.4, 2, 0.1),
      lampBox('Body', 'lens_clear', 0.4, 2, 0.1),
    ),
  )
  expect(turns).toHaveLength(4)
  const left = boundsOf(turns[2])
  expect(left.min.x).toBeCloseTo(-0.75, 1)
  expect(left.max.x).toBeLessThan(-0.6)
  const right = boundsOf(backs[1])
  expect(right.min.x).toBeGreaterThan(0.3)
  expect(right.max.x).toBeLessThan(0.5)
})

test('a car without its own lenses borrows the outer and inner ends of its lamps', () => {
  const { turns, backs } = signalPatches(car(...lamps()))
  const front = boundsOf(turns[1])
  expect(front.min.x).toBeGreaterThan(0.65)
  expect(front.max.z).toBeLessThan(0)
  const rear = boundsOf(turns[2])
  expect(rear.max.x).toBeLessThan(-0.5)
  const back = boundsOf(backs[0])
  expect(back.max.x).toBeLessThan(0)
  expect(back.min.x).toBeGreaterThan(rear.max.x)
})

test('the lamps are found with the bodywork hidden and never draw while unlit', () => {
  const model = car(...lamps())
  if (model.exterior) model.exterior.visible = false
  const signals = new SignalLamps()
  signals.fit(model, 'disc')
  expect(model.exterior?.visible).toBe(false)
  expect(signals.group.children).toHaveLength(6)
  const shown = () => signals.group.children.filter((lamp) => lamp.visible).length
  const step = (blinkers: [number, number], reversing: boolean, tails: [number, number] = [1, 1]) =>
    signals.update(blinkers, reversing, [1, 1], tails, 1)
  step([0, 0], false)
  expect(shown()).toBe(0)
  step([1, 0], false)
  expect(shown()).toBe(2)
  step([1, 1], true)
  expect(shown()).toBe(6)
  const [lamp] = signals.group.children as THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >[]
  expect(lamp?.material.emissiveIntensity).toBe(signalLook.turn.level)
  step([1, 1], true, [0, 1])
  expect(shown()).toBe(4)
  step([0, 0], false)
  expect(shown()).toBe(0)
  signals.dispose()
  expect(model.exterior?.children).toHaveLength(3)
})

test('a motorcycle has no reverse lamp', () => {
  expect(signalPatches(car(...lamps()), false).backs).toEqual([])
})

const rounded = (spots: readonly (readonly number[])[] = []) =>
  spots.map((spot) => spot.map((value) => Math.round(value * 100) / 100)).sort()

const facesFrom = (...parts: THREE.Mesh[]) =>
  parts.flatMap((part) => {
    part.updateMatrixWorld(true)
    const position = part.geometry.getAttribute('position')
    const index = part.geometry.getIndex()
    return Array.from({ length: (index?.count ?? 0) / 3 }, (_, face) =>
      [0, 1, 2].map((corner) =>
        new THREE.Vector3()
          .fromBufferAttribute(position, index?.getX(face * 3 + corner) ?? 0)
          .applyMatrix4(part.matrixWorld),
      ),
    )
  })

const tail = (x: number, wide: number, y = 0.7) => {
  const mesh = lampBox('Taillights', 'lens_tail', x, 2, wide)
  mesh.position.y = y
  return mesh
}

test('the glow of a lamp sits in the middle of its lens', () => {
  const spots = (...parts: THREE.Mesh[]) => rounded(lensSpots(facesFrom(...parts), 1))
  expect(spots(tail(-0.6, 0.3), tail(0.6, 0.3))).toEqual([
    [-0.6, 0.7, 2.02],
    [0.6, 0.7, 2.02],
  ])
  expect(spots(tail(-0.7, 0.1), tail(-0.5, 0.1), tail(0.5, 0.1), tail(0.7, 0.1))).toHaveLength(4)
  expect(spots(tail(0, 1.6))).toEqual([
    [-0.4, 0.7, 2.02],
    [0.4, 0.7, 2.02],
  ])
  expect(spots(tail(0, 0.12))).toEqual([[0, 0.7, 2.02]])
  expect(lensSpots(facesFrom(tail(0, 1)), -1)).toBeUndefined()
})

test('a high brake lamp has no glow of its own', () => {
  const spots = lensSpots(facesFrom(tail(-0.6, 0.3), tail(0.6, 0.3), tail(0, 0.8, 2.2)), 1)
  expect(rounded(spots)).toEqual([
    [-0.6, 0.7, 2.02],
    [0.6, 0.7, 2.02],
  ])
  const alone: [number, number, number][] = [
    [-0.4, 2.2, 2],
    [0.4, 2.2, 2],
  ]
  const known: [number, number, number][] = [
    [-0.6, 0.7, 2],
    [0.6, 0.7, 2],
  ]
  const kept = roundGlows([], known, [[], [], undefined, alone]).filter(({ lamp }) => lamp === 1)
  expect(kept.map(({ at }) => at)).toEqual(known)
})

test('several lenses on one side share the glow between them', () => {
  const pair: [number, number, number][] = [
    [-0.7, 0.7, 2],
    [-0.5, 0.7, 2],
    [0.6, 0.7, 2],
  ]
  const glows = roundGlows([], [[0.6, 0.7, 2]], [[], [], undefined, pair])
  expect(glows.map(({ strength }) => Math.round(strength * 100) / 100)).toEqual([0.71, 0.71, 1])
})

test.each(vehicles.filter((vehicle) => vehicle !== 'motorcycle'))(
  'the %s drawn in code glows evenly left and right on its lit lenses',
  (vehicle) => {
    const model = createVehicleModel({ ...defaults, vehicle })
    const [, , heads = [], tails = []] = new SignalLamps().fit(model, 'disc')
    for (const spots of [heads, tails]) {
      expect(spots.length).toBeGreaterThanOrEqual(2)
      expect(spots.reduce((sum, [x]) => sum + x, 0)).toBeCloseTo(0, 1)
    }
    for (const [, y, z] of heads) {
      const [, high, along] = model.headlightPositions[0] ?? [0, 0, 0]
      expect(Math.abs(y - high)).toBeLessThan(0.15)
      expect(Math.abs(z - along)).toBeLessThan(0.2)
    }
  },
)
