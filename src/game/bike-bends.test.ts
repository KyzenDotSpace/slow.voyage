import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { BikeBends } from './bike-bends'

function part(name: string, points: [number, number, number][]) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3))
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial()
  material.name = name
  return new THREE.Mesh(geometry, material)
}

function bike() {
  const group = new THREE.Group()
  const body = new THREE.Group()
  body.name = 'Body'
  group.add(body)
  for (const side of [-1, 1]) {
    body.add(
      part('mirror', [
        [side * 0.44, 1.25, -0.3],
        [side * 0.5, 1.25, -0.3],
        [side * 0.47, 1.31, -0.3],
      ]),
      part('chrome', [
        [side * 0.3, 1.12, -0.3],
        [side * 0.44, 1.24, -0.3],
        [side * 0.31, 1.13, -0.3],
      ]),
      part('rubber', [
        [side * 0.3, 1.02, -0.25],
        [side * 0.4, 1.02, -0.25],
        [side * 0.4, 1.06, -0.25],
      ]),
    )
  }
  const tank = part('body', [
    [-0.15, 0.8, 0],
    [0.15, 0.8, 0],
    [0, 0.95, -0.2],
  ])
  body.add(tank)
  return { group, body, tank }
}

function heights(mesh: THREE.Mesh) {
  const position = mesh.geometry.getAttribute('position')
  return Array.from({ length: position.count }, (_, index) => position.getY(index))
}

describe('bent mirrors and levers', () => {
  test('both mirrors and both bar ends are found on the bike', () => {
    const { group, body } = bike()
    const bends = new BikeBends()
    bends.attach(body, group)
    expect(bends.regions.map((region) => region.name).sort()).toEqual([
      'leverLeft',
      'leverRight',
      'mirrorLeft',
      'mirrorRight',
    ])
  })

  test('a bent mirror droops on its own side and straightens again on repair', () => {
    const { group, body, tank } = bike()
    const bends = new BikeBends()
    bends.attach(body, group)
    const right = body.children.find(
      (child) =>
        child instanceof THREE.Mesh &&
        (child.material as THREE.Material).name === 'mirror' &&
        child.geometry.getAttribute('position').getX(0) > 0,
    ) as THREE.Mesh
    const left = body.children.find(
      (child) =>
        child instanceof THREE.Mesh &&
        (child.material as THREE.Material).name === 'mirror' &&
        child.geometry.getAttribute('position').getX(0) < 0,
    ) as THREE.Mesh
    const rest = heights(right)
    const leftRest = heights(left)
    const tankRest = heights(tank)
    bends.apply({ mirrorLeft: 0, mirrorRight: 1, leverLeft: 0, leverRight: 0 })
    const bent = heights(right)
    for (const [index, height] of bent.entries())
      expect(height).toBeLessThan((rest[index] ?? 0) - 0.05)
    expect(heights(left)).toEqual(leftRest)
    expect(heights(tank)).toEqual(tankRest)
    bends.restore()
    for (const [index, height] of heights(right).entries())
      expect(height).toBeCloseTo(rest[index] ?? 0, 5)
  })

  test('a bent lever pushes the bar end down and back', () => {
    const { group, body } = bike()
    const bends = new BikeBends()
    bends.attach(body, group)
    const grip = body.children.find(
      (child) =>
        child instanceof THREE.Mesh &&
        (child.material as THREE.Material).name === 'rubber' &&
        child.geometry.getAttribute('position').getX(1) > 0,
    ) as THREE.Mesh
    const position = grip.geometry.getAttribute('position')
    const before = new THREE.Vector3().fromBufferAttribute(position, 1)
    bends.apply({ mirrorLeft: 0, mirrorRight: 0, leverLeft: 0, leverRight: 1 })
    const after = new THREE.Vector3().fromBufferAttribute(position, 1)
    expect(after.y).toBeLessThan(before.y)
    expect(after.z).toBeGreaterThan(before.z)
  })
})
