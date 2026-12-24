import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildGarage, type GarageMaterials } from './garage-building'
import { garageLayout, garagesNear } from './garages'
import { clashes, meshParts } from './near-planes'
import { defaults, World } from './world'

const wall = (depth: number, color: string) => {
  const geometry = new THREE.PlaneGeometry(1, 1).translate(0, 0, depth)
  const tone = new THREE.Color(color)
  const colors = Array.from({ length: 4 }, () => tone.toArray()).flat()
  return geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
}

test('two faces of different colour on one plane are found, a lip apart they are not', () => {
  const pair = (gap: number) => [
    { name: 'wall', geometry: wall(0, '#ffffff') },
    { name: 'frame', geometry: wall(gap, '#000000') },
  ]
  const touching = clashes(pair(0), 0.5, 0.0001)
  expect(touching.reduce((sum, { area }) => sum + area, 0)).toBeCloseTo(1)
  expect(clashes(pair(0.006), 0.5, 0.0001).every(({ gap }) => gap > 0.005)).toBe(true)
  expect(clashes(pair(0.05), 0.5, 0.0001)).toHaveLength(0)
})

test('no two garage surfaces above the floor share a plane, on either side of the road', () => {
  const world = new World({ ...defaults, seed: 7 })
  const garages = garagesNear(world, 12000, 12000)
  const plain = () => new THREE.MeshStandardMaterial()
  const materials: GarageMaterials = {
    body: plain(),
    apron: plain(),
    glass: plain(),
    glow: plain(),
    sign: plain(),
    pool: new THREE.MeshBasicMaterial(),
  }
  const buried = 0.046
  const standing = garageLayout.slab + 0.001
  for (const side of [-1, 1]) {
    const garage = garages.find((site) => site.side === side)
    expect(garage).toBeDefined()
    if (!garage) continue
    const { group } = buildGarage(world, garage, materials)
    group.position.set(0, 0, 0)
    group.rotation.set(0, 0, 0)
    const shared = clashes(meshParts(group), 0.5, 0.0005).filter(
      ({ gap, at, facing }) =>
        gap < 0.002 && at.y > buried && !(facing === 'down' && at.y < standing),
    )
    expect(
      shared.map(
        ({ facing, tones, at }) =>
          `${facing} ${tones} at ${at
            .toArray()
            .map((value) => value.toFixed(2))
            .join(' ')}`,
      ),
    ).toEqual([])
  }
})

test('the garage floor and its night light pool lie above the base', () => {
  const world = new World({ ...defaults, seed: 7 })
  const garage = garagesNear(world, 12000, 12000)[0]
  expect(garage).toBeDefined()
  if (!garage) return
  const plain = () => new THREE.MeshStandardMaterial()
  const materials: GarageMaterials = {
    body: plain(),
    apron: plain(),
    glass: plain(),
    glow: plain(),
    sign: plain(),
    pool: new THREE.MeshBasicMaterial(),
  }
  const { group } = buildGarage(world, garage, materials)
  group.position.set(0, 0, 0)
  group.rotation.set(0, 0, 0)
  group.updateMatrixWorld(true)
  const { bay } = garageLayout
  const down = new THREE.Raycaster(
    new THREE.Vector3(garage.side * (bay.v + 1.2), 0.3, -bay.u - 0.7),
    new THREE.Vector3(0, -1, 0),
  )
  const hits = down.intersectObject(group)
  expect(hits.slice(0, 3).map(({ point }) => Number(point.y.toFixed(3)))).toEqual([
    0.075, 0.06, 0.045,
  ])
  expect(hits[1]?.object.receiveShadow).toBe(true)
})
