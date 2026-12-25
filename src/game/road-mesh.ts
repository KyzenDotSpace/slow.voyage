import * as THREE from 'three'
import { profileColumns, roadLayout, roadLevel, roadPoint } from './road'
import { finished, type Steps } from './steps'
import type { World } from './world'

export function roadStrip(
  world: World,
  anchor: number,
  start: number,
  length: number,
  left: number,
  right: number,
  lift = 0,
) {
  return finished(roadStripSteps(world, anchor, start, length, left, right, lift))
}

export function* roadStripSteps(
  world: World,
  anchor: number,
  start: number,
  length: number,
  left: number,
  right: number,
  lift = 0,
): Steps<THREE.BufferGeometry> {
  const positions: number[] = []
  const indices: number[] = []
  const uv: number[] = []
  const across = [
    left,
    ...profileColumns.filter((column) => column > left && column < right),
    right,
  ]
  const columns = across.length
  const steps = Math.ceil(length / roadLayout.rowSpacing)
  for (let i = 0; i <= steps; i++) {
    if (i && i % 24 === 0) yield
    const s = start + (i * length) / steps
    const road = world.road(s)
    for (const distance of across) {
      const point = roadPoint(road, s, distance)
      positions.push(point.x, roadLevel(road, distance, world.roadway) + lift, anchor - point.s)
      uv.push((distance - left) / (right - left), i / steps)
    }
    if (i < steps)
      for (let column = 0; column < columns - 1; column++) {
        const n = i * columns + column
        indices.push(n, n + 1, n + columns, n + 1, n + columns + 1, n + columns)
      }
  }
  if (steps > 24) yield
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
