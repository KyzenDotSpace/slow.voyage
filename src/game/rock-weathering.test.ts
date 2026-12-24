import { afterEach, expect, test } from 'bun:test'
import * as THREE from 'three'
import { Boulders, rockFace, rockWeather, snowOnRock, weatherRocks } from './boulders'
import { type Landscape, landscapeIds, landscapeProfiles } from './landscapes'
import { type Scene, weatheringOf } from './scenes/scene'

const sceneOf = (landscape: Landscape): Scene => landscapeProfiles[landscape]

function worn(landscape: Landscape) {
  weatherRocks(sceneOf(landscape))
  return {
    moss: rockWeather.rockMossDepth.value,
    mossTone: rockWeather.rockMossTone.value.toArray(),
    lichen: rockWeather.rockLichenCover.value,
    streaks: rockWeather.rockStreaks.value,
    wet: rockWeather.rockWet.value,
    dust: rockWeather.rockDustDepth.value,
  }
}

function compiled(material: THREE.MeshStandardMaterial) {
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  }
  material.onBeforeCompile(shader as never, {} as never)
  return shader
}

afterEach(() => weatherRocks(sceneOf('forest')))

test.each(['desert', 'canyon'] as const)('%s rock has no moss, only streaks and dust', (dry) => {
  const look = worn(dry)
  expect(look.moss).toBe(0)
  expect(look.lichen).toBe(0)
  expect(look.wet).toBe(0)
  expect(look.streaks).toBe(1)
  expect(look.dust).toBe(rockFace.dustDepth)
  expect(rockWeather.rockDustTone.value.getHexString()).toBe(sceneOf(dry).dust.slice(1))
})

test.each(['forest', 'jungle'] as const)('%s rock keeps its moss and gains nothing', (lush) => {
  worn('canyon')
  expect(worn(lush)).toEqual({
    moss: 0.7,
    mossTone: [0.15, 0.17, 0.08],
    lichen: 0,
    streaks: 0,
    wet: 0,
    dust: 0,
  })
  expect(rockFace.moss).toEqual([0.15, 0.17, 0.08])
  expect(rockFace.mossDepth).toBe(0.7)
})

test('lichen grows only on alpine, highland and fjord rock', () => {
  expect(landscapeIds.filter((landscape) => worn(landscape).lichen > 0).sort()).toEqual([
    'alpine',
    'fjord',
    'highlands',
  ])
})

test('dry streaks and dust rise with dryness while moss and wet streaks rise with damp', () => {
  const looks = [0, 0.05, 0.1, 0.25, 0.35, 0.5].map((damp) => weatheringOf({ damp }))
  for (const [index, look] of looks.entries()) {
    const before = looks[index - 1]
    if (!before) continue
    expect(look.streaks).toBeLessThanOrEqual(before.streaks)
    expect(look.dust).toBeLessThanOrEqual(before.dust)
    expect(look.moss).toBeGreaterThanOrEqual(before.moss)
    expect(look.wet).toBeGreaterThan(before.wet)
  }
  expect(looks[0]?.streaks).toBeGreaterThan(looks[1]?.streaks ?? 1)
  expect(looks[1]?.streaks).toBeGreaterThan(looks[2]?.streaks ?? 1)
  expect(worn('highlands').wet).toBeGreaterThan(worn('fjord').wet)
  expect(worn('fjord').wet).toBeGreaterThan(0)
})

test('a scene can override any part of its weathering', () => {
  const plain = weatheringOf({ damp: 0 })
  expect(weatheringOf({ damp: 0, weathering: { dust: 0.2 } })).toEqual({ ...plain, dust: 0.2 })
})

test('changing the landscape updates the live uniforms and compiles no new program', () => {
  const boulders = new Boulders('forest', 'summer')
  boulders.ready.catch(() => undefined)
  const materials = [false, true].map((loose) => {
    const material = new THREE.MeshStandardMaterial()
    snowOnRock(material, loose)
    return { material, shader: compiled(material) }
  })
  const programs = new Set<string>()
  const versions = materials.map(({ material }) => material.version)
  let disposed = 0
  for (const { material } of materials) material.addEventListener('dispose', () => disposed++)
  const survey = () => {
    for (const { material } of materials) {
      const { vertexShader, fragmentShader } = compiled(material)
      const defines = JSON.stringify(material.defines)
      programs.add([material.customProgramCacheKey(), defines, vertexShader, fragmentShader].join())
    }
  }
  survey()
  expect(programs.size).toBe(2)
  for (const landscape of [...landscapeIds, 'desert', 'forest'] as const) {
    boulders.use(landscape, 'summer')
    boulders.ready.catch(() => undefined)
    const look = weatheringOf(sceneOf(landscape))
    for (const { shader } of materials) {
      for (const [name, uniform] of Object.entries(rockWeather))
        expect(shader.uniforms[name]).toBe(uniform)
      expect(shader.uniforms.rockMossDepth?.value).toBe(look.moss * rockFace.mossDepth)
      expect(shader.uniforms.rockStreaks?.value).toBe(look.streaks)
      expect(shader.uniforms.rockWet?.value).toBe(look.wet)
      expect(shader.uniforms.rockDustTone?.value.getHexString()).toBe(
        sceneOf(landscape).dust.slice(1),
      )
    }
    survey()
  }
  expect(programs.size).toBe(2)
  expect(disposed).toBe(0)
  expect(materials.map(({ material }) => material.version)).toEqual(versions)
  boulders.dispose()
})
