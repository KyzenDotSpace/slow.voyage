import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { drawRank, rankOf } from './draw-order'
import { farMaterial, groundMaterials, standInPage } from './far-probe'
import { farSplit } from './far-shader'
import { FarGround, FarMaterial, farPart, farShown, farSteep } from './far-tiles'
import { type Landscape, landscapeIds } from './landscapes'
import { fadeSteps } from './lod-fade'
import { nodeDistance, nodeSize, type OpenNode, openLayout, selectNodes } from './open-grid'
import { openGeometry } from './open-ground'
import { finished } from './steps'
import { defaults, random, type Settings, World } from './world'

const peaked: Landscape[] = ['alpine', 'fjord', 'highlands', 'canyon', 'desert']

beforeAll(standInPage)

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

function sloped(angle: number) {
  const geometry = new THREE.BufferGeometry()
  const tilt = (angle * Math.PI) / 180
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute([0, 1, 0, Math.sin(tilt), Math.cos(tilt), 0], 3),
  )
  return geometry
}

function ground(landscape: Landscape, season: Settings['season'] = 'summer') {
  const world = { settings: { ...defaults, landscape, season } }
  const { open } = groundMaterials(world.settings)
  const group = new THREE.Group()
  const far = new FarGround(world, open, group)
  const tile = (node: OpenNode, angle = 50) => {
    const mesh = new THREE.Mesh(sloped(angle), open)
    mesh.position.z = -node.row * nodeSize(node.level)
    group.add(mesh)
    return far.keep(mesh, node)
  }
  return { world, open, group, far, tile }
}

const beside = { level: 1, column: 0, row: 0 }
const border = { level: 1, column: 1, row: 1 }
const beyond = { level: 3, column: 1, row: 1 }

test('only a tile that lies wholly beyond the split is drawn by the far shader alone', () => {
  const rng = random(6)
  const seen = { near: 0, both: 0, far: 0 }
  for (let index = 0; index < 4000; index++) {
    const node = {
      level: Math.floor(rng() * openLayout.levels),
      column: Math.floor((rng() - 0.5) * 12),
      row: Math.floor((rng() - 0.5) * 12),
    }
    const [x, s] = [(rng() - 0.5) * 900, (rng() - 0.5) * 900]
    const part = farPart(node, x, s)
    seen[part]++
    expect(part === 'far').toBe(nodeDistance(node, x, s) >= farSplit.at)
    const size = nodeSize(node.level)
    const corner = Math.max(
      ...[0, 1].flatMap((right) =>
        [0, 1].map((up) =>
          Math.hypot((node.column + right) * size - x, (node.row + up) * size - s),
        ),
      ),
    )
    if (part === 'near') expect(corner).toBeLessThanOrEqual(farShown)
  }
  expect(Math.min(...Object.values(seen))).toBeGreaterThan(100)
})

test('near tiles keep the very material of the ground and far tiles take the far one', () => {
  for (const landscape of peaked) {
    const { far, tile, open, group } = ground(landscape)
    const [near, both, away] = [tile(beside), tile(border), tile(beyond)]
    far.aim(0, 0)
    for (const mesh of [near, both, away]) far.fade(mesh, 1)
    expect(near.material).toBe(open)
    expect(both.material).toBe(open)
    expect(away.material).toBeInstanceOf(FarMaterial)
    expect(group.children).toHaveLength(4)
    const overlay = group.children[3] as THREE.Mesh
    expect(overlay.geometry).toBe(both.geometry)
    expect(overlay.position.equals(both.position)).toBe(true)
    expect((overlay.material as FarMaterial).depthWrite).toBe(false)
    expect((overlay.material as FarMaterial).customProgramCacheKey()).toBe(
      (away.material as FarMaterial).customProgramCacheKey(),
    )
    far.drop(both)
    expect(group.children).toHaveLength(3)
  }
})

test('landscapes without far mountains, the forest and the jungle among them, never leave the ground material', () => {
  const plain = landscapeIds.filter((landscape) => !peaked.includes(landscape))
  expect(plain).toContain('forest')
  expect(plain).toContain('jungle')
  for (const landscape of plain) {
    const { far, tile, open, group } = ground(landscape)
    const tiles = [beside, border, beyond].map((node) => tile(node))
    far.aim(0, 0)
    for (const mesh of tiles) {
      far.fade(mesh, 1)
      expect(mesh.material).toBe(open)
    }
    expect(group.children).toHaveLength(3)
    expect(far.specimens()).toEqual([])
  }
})

test('flat ground on the border needs no second drawing', () => {
  const { far, tile, group } = ground('alpine')
  far.aim(0, 0)
  far.fade(tile(border, 8), 1)
  expect(group.children).toHaveLength(1)
})

test('no view along the road draws more than six tiles twice', () => {
  const tone = new THREE.Color()
  const wide = Math.atan(Math.tan((33 * Math.PI) / 180) * (16 / 9))
  for (const landscape of peaked) {
    const world = new World({ ...defaults, landscape })
    const steep = new Map<string, boolean>()
    const rises = (node: OpenNode) => {
      const key = `${node.level}/${node.column}/${node.row}`
      const known = steep.get(key)
      if (known !== undefined) return known
      const rising = farSteep(
        finished(openGeometry(world, node, tone, tone, Number.POSITIVE_INFINITY)),
      )
      steep.set(key, rising)
      return rising
    }
    for (let s = 2000; s < 14000; s += 2000) {
      const { x, yaw } = world.road(s)
      const twice = selectNodes(x, s).filter((node) => {
        if (farPart(node, x, s) !== 'both') return false
        const size = nodeSize(node.level)
        const right = (node.column + 0.5) * size - x
        const ahead = (node.row + 0.5) * size - s
        const turn = Math.atan2(
          right * Math.cos(yaw) + ahead * Math.sin(yaw),
          ahead * Math.cos(yaw) - right * Math.sin(yaw),
        )
        const spread = Math.asin(Math.min(1, (size * Math.SQRT1_2) / Math.hypot(right, ahead)))
        return Math.abs(turn) < wide + spread && rises(node)
      })
      expect(twice.length).toBeLessThanOrEqual(6)
    }
  }
})

test('a tile keeps one far program while it fades in and out', () => {
  const { far, tile } = ground('fjord')
  far.aim(0, 0)
  const mesh = tile(beyond)
  const keys = new Set<string>()
  const kinds = new Set<THREE.Material>()
  for (let round = 0; round < 2; round++)
    for (let step = -fadeSteps; step <= fadeSteps; step++) {
      if (!step) continue
      far.fade(mesh, step / fadeSteps)
      const material = mesh.material as FarMaterial
      expect(material.fade.value).toBe(step / fadeSteps)
      keys.add(material.customProgramCacheKey())
      kinds.add(material)
    }
  expect(keys.size).toBe(1)
  expect(kinds.size).toBe(fadeSteps * 2)
  far.fade(mesh, 0)
  expect(mesh.visible).toBe(false)
})

test('one page can compare the ground of main, the far shader and the far shader without mountains', () => {
  const { far, tile, open } = ground('canyon')
  const mesh = tile(beyond)
  const drawn = (view: 'main' | 'far' | 'empty') => {
    far.show(view)
    far.aim(0, 0)
    far.fade(mesh, 1)
    return mesh.material as THREE.Material
  }
  expect(drawn('main')).toBe(open)
  expect(drawn('far').customProgramCacheKey()).not.toContain('empty')
  expect(drawn('empty').customProgramCacheKey()).toContain('empty')
  expect(drawn('far').customProgramCacheKey()).not.toContain('empty')
})

test('a new landscape or season in the menu brings its own far ground and lets the old one go', () => {
  const { far, tile, world, open } = ground('alpine')
  const mesh = tile(beyond)
  const turn = (landscape: Landscape, season: Settings['season']) => {
    world.settings = { ...world.settings, landscape, season }
    open.setAppearance(world.settings)
    far.aim(0, 0)
    far.fade(mesh, 1)
    return mesh.material as THREE.Material
  }
  const summer = turn('alpine', 'summer')
  let gone = 0
  summer.addEventListener('dispose', () => gone++)
  const winter = turn('canyon', 'winter')
  expect(gone).toBe(1)
  expect(winter.customProgramCacheKey()).toContain('canyon-snowy')
  expect(turn('canyon', 'summer').customProgramCacheKey()).toContain('canyon-bare')
  expect(turn('jungle', 'summer')).toBe(open)
  expect(turn('desert', 'summer').customProgramCacheKey()).toContain('desert-bare-sanded')
})

test('after a menu change the ground stays on its known shader until the far one is ready', async () => {
  const { far, tile, world, open } = ground('alpine')
  const mesh = tile(beyond)
  far.aim(0, 0)
  world.settings = { ...world.settings, landscape: 'fjord' }
  open.setAppearance(world.settings)
  let finish = () => {}
  const waiting = far.warm(
    () =>
      new Promise<void>((done) => {
        finish = done
      }),
  )
  far.aim(0, 0)
  far.fade(mesh, 1)
  expect(mesh.material).toBe(open)
  finish()
  await waiting
  far.aim(0, 0)
  far.fade(mesh, 1)
  expect((mesh.material as THREE.Material).customProgramCacheKey()).toContain('fjord')
})

test('far tiles wait for everything near that can hide them and still come before water and sky', () => {
  for (const landscape of landscapeIds) {
    const made = farMaterial({ ...defaults, landscape })
    if (!made) continue
    const rank = rankOf({ object: new THREE.Mesh(), material: made.far, z: 0.99 })
    for (const near of ['solid', 'verge', 'ground', 'blades', 'strewn', 'plants', 'wood'] as const)
      expect(rank, near).toBeGreaterThan(drawRank[near])
    expect(rank).toBeLessThan(drawRank.water)
  }
})
