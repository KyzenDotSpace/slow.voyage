import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { roundCrown } from './plant-crown'
import { jungle } from './scenes/jungle'
import { random } from './world'

function crownOfCards(count: number) {
  const rng = random(7)
  const points: number[] = []
  const middle = new THREE.Vector3(0, 1, 0)
  const spots: THREE.Vector3[] = []
  const turn = new THREE.Euler()
  for (let card = 0; card < count; card++) {
    const out = new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).setLength(0.4)
    const spot = middle.clone().add(out)
    turn.set(rng() * 6, rng() * 6, rng() * 6)
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [0, 1],
    ] as const) {
      const corner = new THREE.Vector3(x, y, 0).multiplyScalar(0.03).applyEuler(turn).add(spot)
      points.push(corner.x, corner.y, corner.z)
      spots.push(spot)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.computeVertexNormals()
  return { geometry, spots }
}

function unevenness(geometry: THREE.BufferGeometry, spots: THREE.Vector3[]) {
  const normal = geometry.getAttribute('normal')
  const sun = new THREE.Vector3(0.4, 0.8, 0.3).normalize()
  const lit = (index: number) =>
    Math.max(0, new THREE.Vector3().fromBufferAttribute(normal, index).dot(sun))
  let sum = 0
  let pairs = 0
  for (let first = 0; first < spots.length; first += 3)
    for (let other = first + 3; other < spots.length; other += 3) {
      if ((spots[first] as THREE.Vector3).distanceTo(spots[other] as THREE.Vector3) > 0.12) continue
      sum += Math.abs(lit(first) - lit(other))
      pairs++
    }
  return sum / pairs
}

test('leaves that hang side by side in one crown catch the same light', () => {
  const { crown } = jungle.kinds.pachira ?? {}
  if (!crown) throw new Error('The pachira has no crown.')
  const { geometry, spots } = crownOfCards(300)
  const before = unevenness(geometry, spots)
  roundCrown(geometry, { ...crown, heart: 0.5 })
  expect(unevenness(geometry, spots)).toBeLessThan(before * 0.5)
  const normal = geometry.getAttribute('normal')
  for (let index = 0; index < normal.count; index++)
    expect(new THREE.Vector3().fromBufferAttribute(normal, index).length()).toBeCloseTo(1, 5)
})
