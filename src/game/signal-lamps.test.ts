import { expect, test } from 'bun:test'
import * as THREE from 'three'
import type { VehicleModel } from './model'
import { SignalLamps, signalLook, signalPatches } from './signal-lamps'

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
