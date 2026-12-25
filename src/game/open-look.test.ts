import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MeadowMaterial, patchwork } from './ground'
import { groundTones, landscapeProfiles, seasonLook } from './landscapes'
import type { Season } from './world'
import { defaults } from './world'

const seasons: Season[] = ['summer', 'autumn', 'winter']
const open = ['desert', 'canyon', 'alpine', 'highlands', 'fjord'] as const

function saturation(tone: string) {
  const color = new THREE.Color(tone)
  const hsl = { h: 0, s: 0, l: 0 }
  color.getHSL(hsl, THREE.SRGBColorSpace)
  return hsl.s
}

function material() {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  return new MeadowMaterial(new THREE.Texture(), defaults, false)
}

test('the forest keeps its ground and field palette', () => {
  const forest = landscapeProfiles.forest
  expect(forest.ground).toEqual({ base: '#4b4a2e', light: '#61793a' })
  expect(forest.field).toEqual({
    dry: '#5f6a36',
    dryness: 0.06,
    shade: [0.6, 0.74, 0.56],
    rock: '#5b6656',
    soil: '#3a2e22',
    gravel: '#5e5240',
  })
  expect(forest.seasons?.autumn?.ground).toEqual({ base: '#4b4a2e', light: '#6a7038' })
  expect(forest.seasons?.autumn?.field?.dry).toBe('#7e7440')
  expect(forest.seasons?.winter?.ground).toEqual({ base: '#c9d2d4', light: '#e9eef0' })
})

test('the jungle keeps its ground and field palette', () => {
  const jungle = landscapeProfiles.jungle
  expect(jungle.ground).toEqual({ base: '#4c7a33', light: '#7aa646' })
  expect(jungle.field).toEqual({
    dry: '#8ba24c',
    dryness: 0.08,
    shade: [0.68, 0.82, 0.58],
    rock: '#5f5c4d',
    soil: '#5b4630',
    gravel: '#5a4a36',
  })
  expect(jungle.seasons?.winter?.ground).toEqual({ base: '#465e32', light: '#809949' })
})

test('forest and jungle never draw the open patchwork in any season', () => {
  const meadow = material()
  for (const landscape of ['forest', 'jungle'] as const)
    for (const season of seasons) {
      expect(seasonLook({ landscape, season })?.field?.patchwork).toBeUndefined()
      expect(landscapeProfiles[landscape].field?.patchwork).toBeUndefined()
      meadow.setAppearance({ ...defaults, landscape, season })
      expect(meadow.fieldUniforms.fieldPatchwork.value).toBe(0)
      expect(meadow.fieldUniforms.fieldPatchGrit.value).toBe(0)
    }
  Reflect.deleteProperty(globalThis, 'document')
})

test('every open scene breaks its summer ground into dry and worn patches', () => {
  const meadow = material()
  for (const landscape of open) {
    meadow.setAppearance({ ...defaults, landscape, season: 'summer' })
    const amount = meadow.fieldUniforms.fieldPatchwork.value
    expect(amount).toBeGreaterThanOrEqual(0.6)
    expect(amount).toBeLessThanOrEqual(0.9)
    expect(meadow.fieldUniforms.fieldPatchGrit.value).toBeGreaterThan(0)
  }
  Reflect.deleteProperty(globalThis, 'document')
})

test('the open patchwork is one uniform gated branch that reads noise only past the far handover', () => {
  const meadow = material()
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  meadow.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const from = shader.fragmentShader.indexOf('if (fieldPatchwork > 0.0) {')
  expect(from).toBeGreaterThan(0)
  const branch = shader.fragmentShader.slice(
    from,
    shader.fragmentShader.indexOf('if (fieldSand > 0.0)', from),
  )
  expect(branch.match(/texture2D|stoneAt|fieldVariationAt|Kept\(/g)).toBeNull()
  expect(branch.match(/fieldGrainAt\(/g)?.length).toBe(1)
  expect(branch).toContain('fieldOut > 0.0 ? mix(fieldWideBroad.w, fieldGrainAt(')
  expect(meadow.defines).not.toHaveProperty('FIELD_PATCHWORK')
  expect(patchwork.dry[0]).toBeLessThan(patchwork.dry[1])
  expect(patchwork.lush[1]).toBeLessThan(patchwork.dry[0])
  for (const tint of patchwork.lushTint) expect(tint).toBeLessThan(1)
  expect(patchwork.earth[0]).toBeLessThan(patchwork.earth[1])
  Reflect.deleteProperty(globalThis, 'document')
})

test('the bare desert and canyon ground carries more grit than the grassy scenes', () => {
  const grit = (landscape: (typeof open)[number]) => landscapeProfiles[landscape].field?.grit ?? 0
  for (const sandy of ['desert', 'canyon'] as const)
    for (const grassy of ['alpine', 'highlands', 'fjord'] as const)
      expect(grit(sandy)).toBeGreaterThan(grit(grassy))
  expect(landscapeProfiles.canyon.sand).toBe(false)
  expect(landscapeProfiles.canyon.field?.sandy).toBeGreaterThan(0)
  expect(landscapeProfiles.canyon.seasons?.winter?.field?.sandy).toBeUndefined()
})

test('desert and canyon sand is muted, not a flat saturated orange', () => {
  for (const landscape of ['desert', 'canyon'] as const) {
    const ground = groundTones({ landscape, season: 'summer' })
    if (!ground) throw new Error(`${landscape} has no summer ground`)
    expect(saturation(ground.base)).toBeLessThan(0.45)
    expect(saturation(ground.light)).toBeLessThan(0.5)
    const field =
      seasonLook({ landscape, season: 'summer' })?.field ?? landscapeProfiles[landscape].field
    if (!field) throw new Error(`${landscape} has no field`)
    expect(saturation(field.dry)).toBeLessThan(0.45)
    expect(new THREE.Color(field.dry).getHex()).not.toBe(new THREE.Color(field.soil).getHex())
  }
})

test('alpine, highland and fjord grass is an olive green, not a lime', () => {
  for (const landscape of ['alpine', 'highlands', 'fjord'] as const) {
    const ground = groundTones({ landscape, season: 'summer' })
    if (!ground) throw new Error(`${landscape} has no summer ground`)
    for (const tone of [ground.base, ground.light]) expect(saturation(tone)).toBeLessThan(0.36)
    const light = new THREE.Color(ground.light)
    expect(light.g).toBeLessThan(light.r * 1.45)
  }
})
