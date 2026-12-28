import { expect, test } from 'bun:test'
import * as THREE from 'three'
import type { Boulders } from './boulders'
import type { Foliage } from './foliage'
import { fadeAmount } from './lod-fade'
import { lodFade } from './lod-field'
import { OpenScenery } from './open-scenery'
import { defaults, World } from './world'

test('a square of woodland is dressed again only when its fade moves on, plants that come late too', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  const card = new THREE.PlaneGeometry()
  const foliage = {
    distantTreeGeometries: [card],
    treeGeometries: [card, card, card, card, card, card],
    winterShrubGeometries: [card],
    treeMaterial: new THREE.MeshStandardMaterial(),
    shadowMaterial: new THREE.MeshDepthMaterial(),
  } as unknown as Foliage
  const plain = new THREE.MeshStandardMaterial()
  const late: THREE.Mesh[] = []
  const flora = {
    loaded: false,
    stand: () => {
      const mesh = new THREE.Mesh(card, plain)
      late.push(mesh)
      return [mesh]
    },
  }
  const layout = { leaf: 256, levels: 1, detail: 0.8, reach: 200 }
  const plants = flora as unknown as Boulders
  const scenery = new OpenScenery(world, foliage, null, 'high', layout, plants)
  let time = 0
  scenery.field.clock = () => time
  let s = 2000
  const step = (seconds: number) => {
    time += seconds
    scenery.update(world.road(s).x, s)
  }
  step(0)
  scenery.field.work(Number.POSITIVE_INFINITY)
  step(0)
  s = 6000
  step(0)
  scenery.field.work(Number.POSITIVE_INFINITY)
  step(lodFade.seconds / 2)
  flora.loaded = true
  step(0)
  expect(late.length).toBeGreaterThan(0)
  step(0)
  for (const mesh of late) expect(Math.abs(fadeAmount(mesh.material) ?? 0)).toBe(0.5)
  const groves = [...scenery.field.visible()].map(({ item }) => item)
  let visits = 0
  for (const { group } of groves) {
    const { children } = group
    Object.defineProperty(group, 'children', {
      get: () => {
        visits++
        return children
      },
    })
  }
  step(0)
  expect(visits).toBe(0)
  step(lodFade.seconds)
  expect(visits).toBe(groves.length)
  for (const mesh of late) expect(mesh.material).toBe(plain)
  for (let frame = 0; frame < 20; frame++) step(1 / 60)
  expect(visits).toBe(groves.length)
  expect(groves.every(({ amount }) => amount === 1)).toBe(true)
})
