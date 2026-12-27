import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { bareSeason } from './ground-blocks'
import { landscapeIds } from './landscapes'
import { Terrain } from './terrain'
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

test('new programs of the land are made ready before the scene is drawn again', async () => {
  const engine = await Bun.file(new URL('./engine.ts', import.meta.url)).text()
  const change = engine.slice(engine.indexOf('  setSettings('), engine.indexOf('  async warmLand('))
  expect(change).toContain('renewed = this.terrain.refresh(')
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
