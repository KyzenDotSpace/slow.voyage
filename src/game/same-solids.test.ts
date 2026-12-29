import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import type { Trunk } from './collision'
import { groundLayout } from './ground-grid'
import { sceneryLayout } from './grove-sowing'
import { landscapeIds } from './landscapes'
import type { OpenNode } from './open-grid'
import { StaticGroup } from './static-group'
import { finished, type Steps } from './steps'
import { type Soft, Terrain } from './terrain'
import { uploads } from './upload-desk'
import { defaults, type Settings, World } from './world'

const page = globalThis as { document?: unknown }
const { document: held } = page

function paper() {
  const blank: unknown = new Proxy(() => blank, {
    get: (_, name) => (name === Symbol.toPrimitive ? () => 0 : blank),
    set: () => true,
    apply: () => blank,
  })
  const idle = () => {}
  return {
    width: 0,
    height: 0,
    style: {},
    getContext: () => blank,
    addEventListener: idle,
    removeEventListener: idle,
  }
}

beforeAll(() => {
  page.document = { createElement: paper, createElementNS: paper }
})

afterAll(async () => {
  await new Promise((settle) => setTimeout(settle, 50))
  page.document = held
  uploads.clear()
})

interface Stand {
  trunks: Trunk[]
  crowns: THREE.Group | null
  cards: THREE.InstancedMesh | null
  brush: THREE.InstancedMesh | null
}

const tiles = [6, 7, 23]

function drawn(meshes: THREE.InstancedMesh[]) {
  return meshes.reduce((sum, { count }) => sum + count, 0)
}

function solidsOf(landscape: Settings['landscape'], quality: Settings['quality']) {
  const world = new World({ ...defaults, landscape, seed: 918, quality })
  const terrain = new Terrain(new THREE.Scene(), world, quality, false)
  if (terrain.boulders) terrain.boulders.failed = false
  const { field } = terrain.scenery as unknown as {
    field: { make: (node: OpenNode) => Steps<Stand> }
  }
  const softs = Reflect.get(terrain, 'softs') as Map<number, Soft[]>
  const { leaf } = sceneryLayout
  const roadside = tiles.map((id) => {
    const group = new StaticGroup()
    finished(terrain.buildTile(id, groundLayout.fullRows, group))
    const bushes = group.children.filter(({ userData }) => userData.shrub) as THREE.InstancedMesh[]
    const soft = (softs.get(id) ?? []).map(({ kind, x, s, top, radius }) => {
      return { kind, x, s, top, radius }
    })
    return {
      trunks: terrain.trunks.get(id) ?? [],
      fences: terrain.fences.get(id) ?? [],
      soft,
      bushes: drawn(bushes),
    }
  })
  const stands = tiles.flatMap((id) => {
    const s = (id + 0.5) * groundLayout.tileLength
    const column = Math.floor(world.road(s).x / leaf)
    return [-1, 0, 1].map((aside) => {
      const node = { level: 0, column: column + aside, row: Math.floor(s / leaf) }
      const { trunks, crowns, cards, brush } = finished(field.make(node))
      const trees = trunks.filter(({ material }) => material === 'tree')
      return {
        trunks,
        trees: trees.length,
        near: drawn((crowns?.children ?? []) as THREE.InstancedMesh[]),
        far: cards?.count ?? 0,
        shrubs: brush?.count ?? 0,
      }
    })
  })
  terrain.dispose()
  return { roadside, stands }
}

test.each(landscapeIds)('every quality level meets the same solid things in %s', (landscape) => {
  const high = solidsOf(landscape, 'high')
  const low = solidsOf(landscape, 'low')
  expect(solidsOf(landscape, 'ultra')).toEqual(high)
  expect(low.roadside).toEqual(high.roadside)
  for (const { soft, bushes } of low.roadside)
    expect(soft.filter(({ kind }) => kind === 'bush')).toHaveLength(bushes)
  expect(low.stands.map(({ trunks }) => trunks)).toEqual(high.stands.map(({ trunks }) => trunks))
  for (const { near, far } of low.stands) expect(near).toBe(far)
  expect(low.stands.map(({ near }) => near)).toEqual(high.stands.map(({ near }) => near))
  for (const { trees, near } of low.stands) expect(trees).toBeGreaterThanOrEqual(near)
  for (const [index, { shrubs }] of low.stands.entries())
    expect(shrubs).toBeLessThanOrEqual(high.stands[index]?.shrubs ?? 0)
})
