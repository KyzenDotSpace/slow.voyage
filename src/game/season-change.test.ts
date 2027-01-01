import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { bareSeason } from './ground-blocks'
import { landscapeIds } from './landscapes'
import { Terrain } from './terrain'
import { uploads } from './upload-desk'
import { defaults, type Settings, World } from './world'

const page = globalThis as { document?: unknown }
const hadDocument = 'document' in page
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
  if (hadDocument) page.document = held
  else Reflect.deleteProperty(page, 'document')
  uploads.clear()
})

test('the land says when its ground and road need new programs, and only then', () => {
  const snowy = landscapeIds.filter((landscape) => bareSeason(landscape, 'summer'))
  expect(snowy.length).toBeGreaterThan(0)
  expect(snowy.length).toBeLessThan(landscapeIds.length)
  const world = new World({ ...defaults, landscape: 'desert', season: 'summer' })
  const terrain = new Terrain(new THREE.Scene(), world, 'high', false)
  const ground = [
    terrain.grassMaterial,
    terrain.openMaterial,
    terrain.roadMaterial,
    terrain.edgeMaterial,
  ]
  const shown = terrain.groundSpecimens().map(({ material }) => material as THREE.Material)
  expect(new Set(shown)).toEqual(new Set<THREE.Material>(ground))
  const turn = (change: Partial<Settings>) => {
    const settings = { ...world.settings, ...change }
    world.settings = settings
    const versions = ground.map((material) => material.version)
    const keys = ground.map((material) => material.customProgramCacheKey())
    const renewed = terrain.refresh(settings, 'high')
    for (const [at, material] of ground.entries()) {
      const changed = material.customProgramCacheKey() !== keys[at]
      if (changed) expect(material.version).toBeGreaterThan(versions[at] ?? 0)
      if (changed) expect(renewed).toBe(true)
    }
    return renewed
  }
  for (const landscape of landscapeIds) {
    if (landscape !== world.settings.landscape) expect(turn({ landscape })).toBe(true)
    const snows = snowy.includes(landscape)
    expect([landscape, turn({ season: 'autumn' })]).toEqual([landscape, false])
    expect([landscape, turn({ season: 'winter' })]).toEqual([landscape, snows])
    expect([landscape, turn({ season: 'winter', rocks: false })]).toEqual([landscape, false])
    expect([landscape, turn({ season: 'summer', rocks: true })]).toEqual([landscape, snows])
  }
  terrain.dispose()
})

test('trees and fences stay solid after a change of season until their own piece is laid again', () => {
  const world = new World({ ...defaults, landscape: 'forest', season: 'summer' })
  const terrain = new Terrain(new THREE.Scene(), world, 'low', false)
  const s = 1000
  const { x } = world.road(s)
  const tile = Math.floor(s / 120)
  while (!terrain.tiles.has(tile)) terrain.prime(s, 20, x)
  const before = terrain.solidsOf(tile)
  expect(before?.length).toBeGreaterThan(0)
  const settings = { ...world.settings, units: 'mi' as const }
  terrain.keepSolids(s, x)
  world.settings = settings
  terrain.refresh(settings, 'low')
  expect(terrain.trunks.size).toBe(0)
  expect(terrain.solidsOf(tile)).toBe(before)
  while (!terrain.tiles.has(tile)) terrain.prime(s, 20, x)
  expect(terrain.solidsOf(tile)).toBe(terrain.trunks.get(tile))
  terrain.dropSolids()
  expect(terrain.solidsOf(tile)).toEqual(before)
  terrain.dispose()
})

const everyPiece = { at: 1000, turns: 4000 } as const

function whole(season: Settings['season']) {
  const world = new World({ ...defaults, landscape: 'forest', season })
  const terrain = new Terrain(new THREE.Scene(), world, 'low', false)
  const s = everyPiece.at
  const { x } = world.road(s)
  const laid = () =>
    terrain.tiles.size > 0 &&
    Reflect.get(terrain, 'builds').size === 0 &&
    !terrain.rebuilding &&
    !terrain.scenery.field.waiting &&
    terrain.scenery.field.pending === 0
  const settle = () => {
    terrain.update(s, 0, s, x)
    for (let turn = 0; turn < everyPiece.turns && !laid(); turn++) terrain.update(s, 0, s, x)
    expect(laid()).toBe(true)
  }
  settle()
  return {
    ...{ world, terrain, settle, s, x },
    solids: () => [...terrain.trunksNear(s, x)].map((trunk) => [trunk.x, trunk.s, trunk.top]),
  }
}

test.each([
  ['summer', 'winter'],
  ['winter', 'summer'],
] as const)(
  'once every piece is back from %s to %s the solids are those of a land loaded so',
  (from, to) => {
    const { world, terrain, settle, solids, s, x } = whole(from)
    const before = solids()
    const settings = { ...world.settings, season: to }
    terrain.keepSolids(s, x)
    world.settings = settings
    terrain.refresh(settings, 'low')
    expect(solids()).toEqual(expect.arrayContaining(before))
    settle()
    const fresh = whole(to)
    expect(fresh.solids()).not.toEqual(before)
    expect(Reflect.get(terrain, 'kept')).toBe(null)
    expect(solids()).toEqual(fresh.solids())
    terrain.dispose()
    fresh.terrain.dispose()
  },
)

test('new programs of the land are made ready before the scene is drawn again', async () => {
  const engine = await Bun.file(new URL('./engine.ts', import.meta.url)).text()
  const change = engine.slice(engine.indexOf('  setSettings('), engine.indexOf('  async warmLand('))
  expect(change).toContain('renewed = this.terrain.refresh(')
  expect(change).toContain('if (roadChange) this.terrain.dropSolids()')
  expect(change).toContain('else if (refresh) this.terrain.keepSolids(')
  expect(change).toContain('if (landChange && this.rendered) void this.warmLand()')
  expect(change).toContain(
    'else if (renewed && this.rendered) void this.warmLand(this.terrain.groundSpecimens())',
  )
  const warm = engine.slice(engine.indexOf('  async warmLand('), engine.indexOf('  dressGround('))
  expect(warm.indexOf('this.precompile(true)')).toBeGreaterThan(
    warm.indexOf('this.sceneSpecimens(parts)'),
  )
  const ready = engine.slice(engine.indexOf('  precompile('), engine.indexOf('  frameBudget()'))
  expect(ready).toContain(
    'compiled.then(() => this.linkPrograms()).then(() => this.readyPrograms())',
  )
  expect(engine).toContain('if (!this.compiling) this.drawScene()')
})
