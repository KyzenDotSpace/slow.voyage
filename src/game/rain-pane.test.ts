import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { lensBendAt, lensRainChunk, RainPane } from './rain-pane'

const screen = new THREE.Vector4(1.0, -0.9, 1.4, -0.4)
const half = 0.62
const wipe = new THREE.Vector4(0.4, 1, 0.2, 0.8)

function seated() {
  const car = new THREE.Object3D()
  car.position.set(140, 12, -2300)
  car.rotation.set(0.05, 0.7, -0.03)
  const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 900)
  camera.position.set(-0.36, 1.16, 0.2)
  camera.rotation.set(-0.06, 0.08, 0)
  car.add(camera)
  car.updateMatrixWorld(true)
  return { car, camera }
}

test('a pixel looking through the windscreen lands on the spot of glass in front of it', () => {
  const { car, camera } = seated()
  const pane = new RainPane()
  pane.fit(camera, car.matrixWorld, screen, half, wipe, 1)
  const tall = Math.hypot(screen.z - screen.x, screen.w - screen.y)
  for (const [across, up] of [
    [0, 0.1],
    [-0.5, 0.3],
    [0.45, 0.5],
  ] as const) {
    const share = up / tall
    const spot = new THREE.Vector3(
      across,
      screen.x + (screen.z - screen.x) * share,
      screen.y + (screen.w - screen.y) * share,
    )
    const world = car.localToWorld(spot.clone())
    const depth = -world.clone().applyMatrix4(camera.matrixWorldInverse).z
    const seen = world.project(camera)
    const at = new THREE.Vector3(seen.x / 2 + 0.5, seen.y / 2 + 0.5, 1).applyMatrix3(
      pane.glass.value,
    )
    expect(at.z).toBeGreaterThan(0)
    expect(at.x / at.z).toBeCloseTo(across, 4)
    expect(at.y / at.z).toBeCloseTo(up, 4)
    expect(pane.size.value.w / at.z).toBeCloseTo(depth, 4)
  }
})

test('the glass stays dry without rain, without a windscreen and once cleared', () => {
  const { car, camera } = seated()
  const pane = new RainPane()
  pane.fit(camera, car.matrixWorld, screen, half, wipe, 0.8)
  expect(pane.size.value.z).toBeCloseTo(0.8, 6)
  pane.fit(camera, car.matrixWorld, screen, half, wipe, 0)
  expect(pane.size.value.z).toBe(0)
  pane.fit(camera, car.matrixWorld, screen, half, wipe, 1)
  pane.fit(camera, car.matrixWorld, screen, 0, wipe, 1)
  expect(pane.size.value.z).toBe(0)
  pane.fit(camera, car.matrixWorld, screen, half, wipe, 1)
  pane.clear()
  expect(pane.size.value.z).toBe(0)
})

test('one shader draws both kinds of drops and never bends the cabin', () => {
  expect(lensRainChunk).not.toContain('#if')
  const bend = lensBendAt('uv', (spot) => `depthAt(${spot})`)
  expect(bend).toContain('paneSize.z > 0.0')
  expect(bend).toContain('lensDrops(uv)')
  expect(bend.match(/> reachPane/g)?.length).toBe(2)
})
