import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { dressCanyon } from './canyon-rock'
import { desertGround } from './desert-surface'
import { GroundWriter, MeadowMaterial } from './ground'
import { bareSeason, groundBlocks, offered, roadBlocks } from './ground-blocks'
import { compiled, programsFor, spotsOf, surfaceNames } from './ground-probe'
import { terrainColors } from './ground-tones'
import { backscatterLit } from './lamps'
import { type Landscape, landscapeIds, landscapeProfiles } from './landscapes'
import { fadedMaterial } from './lod-fade'
import { roadways } from './road'
import { roadSandiness } from './road-sand'
import { RoadSurface } from './road-surface'
import { prepareBatching } from './section-batch'
import { chooseBlocks } from './shader-choice'
import { receiveUnbiasedShadows } from './shadow-receiver'
import { shelterLit } from './shelter'
import { snowCover } from './snow'
import { defaults, random, World } from './world'

beforeAll(() => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

test('what the text takes for settled is what every offered season, weather and hour sets', () => {
  expect(offered('fjord').length).toBe(3 * 6 * 5)
  for (const software of [false, true])
    for (const landscape of landscapeIds) {
      const settled = groundBlocks(landscape, software)
      const material = new MeadowMaterial(new THREE.Texture(), defaults, software)
      const uniforms = material.fieldUniforms as unknown as Record<string, THREE.IUniform<number>>
      for (const choice of offered(landscape)) {
        const settings = { ...defaults, ...choice }
        material.setAppearance(settings)
        uniforms.fieldFrost = { value: snowCover(settings) }
        for (const [name, value] of Object.entries(settled))
          if (name !== 'fieldGroveCover') expect(uniforms[name]?.value, name).toBe(value)
        const road: Record<string, number> = {
          roadSnowField: snowCover(settings),
          markSnow: snowCover(settings),
          roadSandy: roadSandiness(terrainColors(settings).base),
        }
        for (const [name, value] of Object.entries(roadBlocks(landscape)))
          expect(road[name], name).toBe(value)
      }
    }
})

test('a landscape without woodland never sends the ground any grove cover', () => {
  const road = { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  const tone = new THREE.Color('#808080')
  for (const landscape of landscapeIds) {
    const world = new World({ ...defaults, landscape })
    const writer = new GroundWriter(world, tone, tone, 0, 180)
    for (let s = 0; s < 12000; s += 400) {
      world.road(s, road)
      writer.row(s, road, [-300, -180, -110, 110, 180, 300])
    }
    const cover = writer.geometry([]).getAttribute('groveCover')
    const most = Math.max(...Array.from({ length: cover.count }, (_, at) => cover.getX(at)))
    const { woodland } = landscapeProfiles[landscape]
    expect(most > 0, landscape).toBe(woodland !== null)
    expect(groundBlocks(landscape, false).fieldGroveCover, landscape).toBe(woodland ? undefined : 0)
  }
})

const seasons = ['summer', 'autumn', 'winter'] as const
const distances = [10, 45, 90, 180, 600, 1800]

for (const landscape of landscapeIds)
  test(`the ${landscape} ground gives every pixel the same picture without the blocks it never uses`, () => {
    const whole = programsFor(landscape, true)
    const rng = random(landscape.length * 71)
    let compared = 0
    for (const season of seasons) {
      const own = programsFor(landscape, false, season)
      const settled = groundBlocks(landscape, false, season)
      const idle = new Map<string, number>()
      for (const name of surfaceNames) {
        const all = offered(landscape).filter((choice) => choice.season === season)
        const choice = all[Math.floor(rng() * all.length)]
        const settings = { ...defaults, ...choice, landscape }
        const changed =
          settled.fieldFrost === undefined && name === 'rock' ? { fieldFrost: rng() } : {}
        for (const spot of spotsOf(settings, name, 1, distances, changed)) {
          const before = whole.near.quad(spot.whole)
          const after = own.near.quad(spot.own)
          expect(after.total).toBeLessThanOrEqual(before.total)
          for (const [key, value] of Object.entries(after.values)) {
            if (!(key in before.values)) continue
            const [left, right] = [before.values[key], value].map(
              (held) => [held].flat().map(Number) as number[],
            )
            for (const [at, part] of (left ?? []).entries())
              expect(Math.abs(part - (right?.[at] ?? Number.NaN)), key).toBeLessThan(1e-6)
            compared++
          }
          for (const [key, value] of Object.entries(before.values))
            if (!(key in after.values))
              idle.set(key, Math.max(idle.get(key) ?? 0, ...[value].flat().map(Number)))
        }
      }
      const tail = new Set(lines(own.tail))
      for (const line of lines(whole.tail).filter((line) => !tail.has(line))) {
        if (line.startsWith('#')) continue
        const gate = /^if \(([\w *]+) > 0\.0\) reflectedLight/.exec(line)?.[1]
        const nothing = gate
          ?.split(' * ')
          .some((name) => settled[name as keyof typeof settled] === 0 || idle.get(name) === 0)
        expect(nothing, line).toBe(true)
      }
      const first = new Set(lines(whole.tail))
      for (const line of tail) expect(first.has(line), line).toBe(true)
    }
    expect(compared).toBeGreaterThan(7 * 3 * 6 * 20)
  })

test('a chosen text names nothing it does not declare and passes on only what it reads', () => {
  const words = (text: string) => new Set(text.match(/[A-Za-z_]\w*/g))
  const passed = (text: string) =>
    new Map(
      Array.from(text.matchAll(/varying (\w+) (\w+);/g), ([, type = '', name = '']) => [
        name,
        type,
      ]),
    )
  const own = words(THREE.ShaderLib.standard.fragmentShader)
  for (const landscape of landscapeIds) {
    const { shader } = compiled({ ...defaults, landscape })
    const { shader: whole } = compiled(defaults, false, undefined, true)
    dressCanyon(landscape, whole)
    if (landscape === 'desert') desertGround(whole)
    const known = words(whole.fragmentShader)
    for (const word of words(shader.fragmentShader)) expect(known.has(word), word).toBe(true)
    const given = passed(shader.vertexShader)
    const taken = passed(shader.fragmentShader)
    expect([...given].sort()).toEqual([...taken].sort())
    for (const [name] of taken)
      expect(shader.fragmentShader.split(new RegExp(`\\b${name}\\b`)).length).toBeGreaterThan(2)
    for (const [, name = ''] of shader.fragmentShader.matchAll(/^uniform \w+ (\w+);/gm))
      if (!own.has(name))
        expect(shader.fragmentShader.split(new RegExp(`\\b${name}\\b`)).length).toBeGreaterThan(2)
  }
})

const ceilings: Record<Landscape, number> = {
  highlands: 42600,
  alpine: 37600,
  desert: 33700,
  forest: 35400,
  canyon: 37700,
  fjord: 47200,
  jungle: 32400,
}

test('each landscape carries a shorter text of its own, and snow only in the season that has it', () => {
  const whole = compiled(defaults, false, undefined, true).shader.fragmentShader.length
  expect(whole).toBeGreaterThan(49000)
  const texts = landscapeIds.map((landscape) => {
    const made = seasons.map((season) => compiled({ ...defaults, landscape, season }).shader)
    const [summer, autumn, winter] = made
    expect(autumn?.fragmentShader).toBe(summer?.fragmentShader)
    expect(autumn?.vertexShader).toBe(summer?.vertexShader)
    const { shader: every } = compiled({ ...defaults, landscape }, false, undefined, true)
    dressCanyon(landscape, every)
    if (landscape === 'desert') desertGround(every)
    chooseBlocks(every, groundBlocks(landscape, false))
    expect(winter?.fragmentShader).toBe(every.fragmentShader)
    expect(winter?.vertexShader).toBe(every.vertexShader)
    if (bareSeason(landscape, 'summer')) {
      expect(summer?.fragmentShader).not.toContain('fieldFrost')
      expect(winter?.fragmentShader).toContain('if (fieldSnowy) {')
      expect(
        (winter?.fragmentShader.length ?? 0) - (summer?.fragmentShader.length ?? 0),
      ).toBeGreaterThan(1000)
    } else expect(winter?.fragmentShader).toBe(summer?.fragmentShader)
    const length = winter?.fragmentShader.length ?? whole
    expect(length, landscape).toBeLessThan(ceilings[landscape])
    return made[0]?.fragmentShader
  })
  expect(new Set(texts).size).toBe(landscapeIds.length)
})

test('a new landscape renews the ground beside the road and the open ground together', () => {
  const corridor = compiled({ ...defaults, landscape: 'jungle' }).material
  const open = compiled({ ...defaults, landscape: 'jungle' }, false, corridor).material
  const keys = () => [corridor.customProgramCacheKey(), open.customProgramCacheKey()]
  const before = keys()
  expect(before[0]).toEndWith('-jungle')
  expect(before[1]).toEndWith('-jungle-open')
  const versions = [corridor.version, open.version]
  corridor.setAppearance({ ...defaults, landscape: 'jungle', season: 'winter', weather: 'rain' })
  expect([corridor.version, open.version]).toEqual(versions)
  expect(keys()).toEqual(before)
  corridor.setAppearance({ ...defaults, landscape: 'fjord' })
  expect(corridor.version).toBeGreaterThan(versions[0] ?? 0)
  expect(open.version).toBeGreaterThan(versions[1] ?? 0)
  expect(keys()[0]).toEndWith('-fjord')
  expect(keys()[1]).toEndWith('-fjord-open')
})

test('ground and road drop their snow when the season changes and take it back in winter', () => {
  const forest = { ...defaults, landscape: 'forest' as const }
  const corridor = compiled(forest).material
  const open = compiled(forest, false, corridor).material
  const flat = new THREE.Texture()
  const road = new RoadSurface(
    flat,
    { albedo: flat, normal: flat, orm: flat },
    { value: null },
    { value: 0 },
    false,
    roadways.normal,
    'forest',
    'summer',
  )
  const materials = [corridor, open, road.material, road.marking.material]
  const versions = () => materials.map(({ version }) => version)
  const keys = () => materials.map((material) => material.customProgramCacheKey())
  const wear = (season: (typeof seasons)[number]) => {
    corridor.setAppearance({ ...forest, season })
    road.dress('forest', season)
  }
  const [bare, first] = [keys(), versions()]
  wear('autumn')
  expect(keys()).toEqual(bare)
  expect(versions()).toEqual(first)
  wear('winter')
  for (const [at, key] of keys().entries()) expect(key).not.toBe(bare[at] ?? '')
  for (const [at, version] of versions().entries()) expect(version).toBeGreaterThan(first[at] ?? 0)
  wear('summer')
  expect(keys()).toEqual(bare)
})

test('every light and fade wrapped around ground and road still lets a new landscape through', () => {
  const flat = new THREE.Texture()
  const settings = { ...defaults, landscape: 'jungle' as const }
  const ground = new MeadowMaterial(flat, settings, false)
  const road = new RoadSurface(
    flat,
    { albedo: flat, normal: flat, orm: flat },
    { value: null },
    { value: 0 },
    false,
    roadways.normal,
    'jungle',
  )
  const materials = [ground, road.material, road.marking.material]
  for (const material of materials) {
    receiveUnbiasedShadows(material)
    backscatterLit(material)
    shelterLit(material)
    prepareBatching(material)
  }
  const keys = () =>
    [...materials, fadedMaterial(ground, 0.5)].map((material) => material.customProgramCacheKey())
  const before = keys()
  ground.setAppearance({ ...settings, landscape: 'fjord' })
  road.dress('fjord')
  for (const [at, key] of keys().entries()) expect(key).not.toBe(before[at] ?? '')
  ground.setAppearance(settings)
  road.dress('jungle')
  expect(keys()).toEqual(before)
})
