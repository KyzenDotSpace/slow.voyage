import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { convexGlass, mirrorCurve } from './motorcycle-cabin'

test('bike mirror glass bulges outward so it shows a wide view behind, not one flat tint', () => {
  const glass = convexGlass(new THREE.CircleGeometry(0.041, 28))
  const position = glass.getAttribute('position')
  const normal = glass.getAttribute('normal')
  const tilts = new Set<string>()
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index)
    const y = position.getY(index)
    const facing = new THREE.Vector3(normal.getX(index), normal.getY(index), normal.getZ(index))
    expect(facing.length()).toBeCloseTo(1, 5)
    expect(facing.z).toBeGreaterThan(0.97)
    expect(facing.x * x).toBeGreaterThanOrEqual(0)
    expect(facing.y * y).toBeGreaterThanOrEqual(0)
    expect(facing.x).toBeCloseTo(x / Math.hypot(x, y, mirrorCurve), 5)
    tilts.add(`${facing.x.toFixed(3)},${facing.y.toFixed(3)}`)
  }
  expect(tilts.size).toBeGreaterThan(20)
})
