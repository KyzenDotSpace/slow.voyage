import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { cubeCount, cubeLayout, cubeLook, GlassCubes, restingLean, scatter } from './glass-cubes'
import { originLayout, originSteps } from './origin'

const flat = { height: () => 0 }

function pane() {
  return [
    new THREE.Triangle(
      new THREE.Vector3(0.8, 0.9, -0.6),
      new THREE.Vector3(0.8, 0.9, 0.3),
      new THREE.Vector3(0.75, 1.3, -0.3),
    ),
  ]
}

describe('glass cubes', () => {
  test('cubes are scattered over the broken pane in proportion to its size', () => {
    const points = scatter(pane(), 40)
    const box = new THREE.Box3().setFromPoints(
      pane().flatMap((triangle) => [triangle.a, triangle.b, triangle.c]),
    )
    expect(points).toHaveLength(40)
    for (const point of points) expect(box.containsPoint(point)).toBe(true)
    expect(cubeCount(0.05)).toBeLessThan(cubeCount(0.12))
    expect(cubeCount(5)).toBe(cubeLayout.most)
  })

  test('cubes thrown out fall onto the road and rest, cubes thrown in settle on the seat', () => {
    const cubes = new GlassCubes()
    const car = new THREE.Group()
    cubes.fit(car, { floor: 0.5, halfWidth: 0.6, front: 0.6, rear: 1.2 })
    cubes.burst(
      {
        points: scatter(pane(), 60),
        inward: new THREE.Vector3(-1, -0.2, 0).normalize(),
        share: 0.5,
      },
      new THREE.Matrix4().makeTranslation(0, 0.3, 0),
      { velocityX: 0, velocityS: 0 },
    )
    expect(cubes.outside.length + cubes.inside.length).toBe(60)
    expect(cubes.outside.length).toBeGreaterThan(5)
    expect(cubes.inside.length).toBeGreaterThan(5)
    for (let step = 0; step < 400; step++) cubes.update(1 / 60, flat, null)
    for (const cube of cubes.outside) {
      expect(cube.resting).toBe(true)
      expect(cube.y).toBeLessThan(0.02)
    }
    for (const cube of cubes.inside) {
      expect(cube.resting).toBe(true)
      expect(cube.position.y).toBeGreaterThan(0.49)
      expect(cube.position.y).toBeLessThan(0.52)
      expect(Math.abs(cube.position.x)).toBeLessThanOrEqual(0.6)
    }
    cubes.clear()
    expect(cubes.outside.length + cubes.inside.length).toBe(0)
    cubes.dispose()
  })

  test('no cube is drawn before a pane breaks or after the cubes are cleared', () => {
    const cubes = new GlassCubes()
    const car = new THREE.Group()
    const road = cubes.group.children[0] as THREE.InstancedMesh
    const drawn = () => [road.count, cubes.cabin.count]
    const kept = [road.instanceMatrix.count, cubes.cabin.instanceMatrix.count]
    const seat = { floor: 0.5, halfWidth: 0.6, front: 0.6, rear: 1.2 }
    cubes.fit(car, seat)
    cubes.update(1 / 60, flat, null)
    expect(drawn()).toEqual([0, 0])
    expect(kept).toEqual([cubeLayout.outside, cubeLayout.inside])
    cubes.burst(
      { points: scatter(pane(), 20), inward: new THREE.Vector3(-1, 0, 0), share: 0.5 },
      new THREE.Matrix4(),
      { velocityX: 0, velocityS: 0 },
    )
    expect(drawn()).toEqual(kept)
    cubes.sync('another road')
    expect(drawn()).toEqual([0, cubeLayout.inside])
    cubes.fit(car, seat)
    expect(drawn()).toEqual([0, 0])
    cubes.dispose()
  })

  test('a resting cube on the road is pushed by a tyre', () => {
    const cubes = new GlassCubes()
    cubes.burst(
      { points: [new THREE.Vector3(0, 0.05, 0)], inward: new THREE.Vector3(1, 0, 0), share: 0 },
      new THREE.Matrix4(),
      { velocityX: 0, velocityS: 0 },
    )
    for (let step = 0; step < 200; step++) cubes.update(1 / 60, flat, null)
    const cube = cubes.outside[0]
    expect(cube?.resting).toBe(true)
    const before = { x: cube?.x ?? 0, s: cube?.s ?? 0 }
    const wheel = { x: before.x, s: before.s - 0.1, ground: 0, contact: true }
    cubes.update(1 / 60, flat, {
      x: before.x - 0.8,
      y: 0,
      s: before.s,
      yaw: 0,
      velocityX: 0,
      velocityS: 8,
      front: 2,
      rear: 2,
      halfWidth: 0.9,
      wheels: [wheel],
    })
    expect(Math.hypot((cube?.x ?? 0) - before.x, (cube?.s ?? 0) - before.s)).toBeGreaterThan(0.01)
    cubes.dispose()
  })

  test('cubes stay beside the car after the scene origin moves along the road', () => {
    originSteps.value = 3
    const along = 3 * originLayout.step + 70
    const scene = new THREE.Group()
    scene.position.z = 3 * originLayout.step
    const car = new THREE.Group()
    car.position.set(4, 0, -along)
    scene.add(car)
    const cubes = new GlassCubes()
    scene.add(cubes.group)
    cubes.fit(car, { floor: 0.5, halfWidth: 0.6, front: 0.6, rear: 1.2 })
    scene.updateMatrixWorld(true)
    cubes.burst(
      { points: scatter(pane(), 40), inward: new THREE.Vector3(-1, 0, 0), share: 0 },
      car.matrixWorld,
      { velocityX: 0, velocityS: 0 },
    )
    for (let step = 0; step < 200; step++) cubes.update(1 / 60, flat, null)
    scene.updateMatrixWorld(true)
    const road = cubes.group.children[0] as THREE.InstancedMesh
    const placed = new THREE.Matrix4()
    const carAt = new THREE.Vector3().setFromMatrixPosition(car.matrixWorld)
    expect(cubes.outside.length).toBe(40)
    for (const cube of cubes.outside) {
      road.getMatrixAt(cube.slot, placed)
      placed.premultiply(road.matrixWorld)
      const at = new THREE.Vector3().setFromMatrixPosition(placed)
      expect(Math.hypot(at.x - carAt.x, at.z - carAt.z)).toBeLessThan(4)
    }
    originSteps.value = 0
    cubes.dispose()
  })
})

test('resting cubes lean at scattered small angles so only a few catch the sun at once', () => {
  const up = new THREE.Vector3(0, 1, 0)
  const angles = Array.from({ length: 400 }, () =>
    up.clone().applyQuaternion(restingLean()).angleTo(up),
  )
  expect(Math.max(...angles)).toBeLessThanOrEqual(cubeLayout.lean + 1e-6)
  expect(angles.filter((angle) => angle < 0.02).length).toBeLessThan(40)
  expect(angles.filter((angle) => angle > cubeLayout.lean / 2).length).toBeGreaterThan(200)
  expect(cubeLook.roughness).toBeLessThan(0.1)
})
