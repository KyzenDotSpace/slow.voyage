import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MeadowMaterial, patchwork } from './ground'
import { groundTones, landscapeProfiles, seasonLook } from './landscapes'
import { asphaltLook, dryTarmac, tarmacRatio, tarmacTone } from './road-surface'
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
  meadow.write(shader)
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

const drawn = {
  'forest-summer': {
    tones: '5f6a36 cbdfc5 5b6656 3a2e22 5e5240 ced4bf 3a2e22',
    amounts: [0.06, 1, 1, 0, 0.4],
  },
  'forest-autumn': {
    tones: '7e7440 daddc2 5b6656 3a2e22 5e5240 ced4bf 3a2e22',
    amounts: [0.16, 1, 1, 0, 0.4],
  },
  'forest-winter': {
    tones: '5d6a52 eff3f7 5b6656 3a2e22 b2b8b6 eff1f3 3a2e22',
    amounts: [0.18, 1, 0.45, 0, 0.4],
  },
  'jungle-summer': {
    tones: '8ba24c d7eac8 5f5c4d 5b4630 5a4a36 ced4bf 5b4630',
    amounts: [0.08, 0, 1, 0, 0.4],
  },
  'jungle-autumn': {
    tones: '8ba24c d7eac8 5f5c4d 5b4630 5a4a36 ced4bf 5b4630',
    amounts: [0.7, 0, 1, 0, 0.4],
  },
  'jungle-winter': {
    tones: '927e45 d4e3c8 5f5c4d 5b4630 5c4c38 eff1f3 5b4630',
    amounts: [0.23, 0, 0.45, 0, 0.4],
  },
} as const

const meadowTones = [
  'fieldDryGrass',
  'fieldMeadowShade',
  'fieldRock',
  'fieldSoil',
  'fieldGravel',
  'fieldScrubTint',
  'fieldThaw',
] as const
const meadowAmounts = [
  'fieldDryness',
  'fieldUndergrowth',
  'fieldBreakup',
  'fieldSand',
  'fieldFoam',
] as const

test('forest and jungle hand the ground exactly the tones the owner signed off in every season', () => {
  const meadow = material()
  for (const landscape of ['forest', 'jungle'] as const)
    for (const season of seasons) {
      meadow.setAppearance({ ...defaults, landscape, season })
      const { fieldUniforms } = meadow
      const pinned = drawn[`${landscape}-${season}`]
      expect(meadowTones.map((name) => fieldUniforms[name].value.getHexString()).join(' ')).toBe(
        pinned.tones,
      )
      for (const [index, name] of meadowAmounts.entries())
        expect(fieldUniforms[name].value).toBeCloseTo(pinned.amounts[index] ?? -1, 4)
    }
  Reflect.deleteProperty(globalThis, 'document')
})

test('forest and jungle keep their asphalt, dry lands have it bleached and the other open scenes darker at noon', () => {
  const pale = new THREE.Color(tarmacTone.dry)
  const shown = new THREE.Color()
  for (const landscape of ['forest', 'jungle'] as const) {
    expect(landscapeProfiles[landscape]).not.toHaveProperty('asphalt')
    for (const noon of [0, 0.5, 1])
      expect(dryTarmac(shown, landscape, noon).equals(pale)).toBe(true)
  }
  for (const landscape of open) {
    dryTarmac(shown, landscape, 1)
    const reflected = shown.g * asphaltLook.albedo * 0.25
    const bleached = landscape === 'canyon' || landscape === 'desert'
    expect(reflected).toBeGreaterThan(bleached ? 0.12 : 0.05)
    expect(reflected).toBeLessThan(bleached ? 0.17 : 0.07)
    const srgb = shown.clone().convertLinearToSRGB()
    expect(Math.max(srgb.r, srgb.g, srgb.b) - Math.min(srgb.r, srgb.g, srgb.b)).toBeLessThan(0.04)
    expect(dryTarmac(shown, landscape, 0).getHex()).toBe(pale.getHex())
  }
})

test('rain dries under a roof back to the dry asphalt of the scene', () => {
  const dry = dryTarmac(new THREE.Color(), 'desert', 1)
  const ratio = tarmacRatio(new THREE.Color(), dry)
  const back = new THREE.Color(tarmacTone.wet).multiply(ratio)
  for (const channel of ['r', 'g', 'b'] as const) expect(back[channel]).toBeCloseTo(dry[channel], 6)
})

function hue(tone: string) {
  const hsl = { h: 0, s: 0, l: 0 }
  new THREE.Color(tone).getHSL(hsl, THREE.SRGBColorSpace)
  return hsl.h * 360
}

test('no summer desert tone is red enough to streak the far dunes pink', () => {
  const settings = { landscape: 'desert', season: 'summer' } as const
  const ground = groundTones(settings)
  const field = seasonLook(settings)?.field
  if (!ground || !field) throw new Error('desert has no summer look')
  const tones = [ground.base, ground.light, field.dry, field.soil]
  for (const tone of tones) {
    expect(hue(tone)).toBeGreaterThan(30)
    expect(hue(tone)).toBeLessThan(42)
  }
  expect(Math.max(...tones.map(hue)) - Math.min(...tones.map(hue))).toBeLessThan(8)
  expect(new THREE.Color(field.soil).g).toBeLessThan(new THREE.Color(field.dry).g)
})

test('the alpine verge is grey brown gravel under fresh green grass', () => {
  const { field, ground } = landscapeProfiles.alpine
  if (!field || !ground) throw new Error('alpine has no summer look')
  const gravel = new THREE.Color(field.gravel)
  expect(gravel.g).toBeLessThan(0.3)
  expect(gravel.r).toBeGreaterThan(gravel.b)
  expect(saturation(field.gravel)).toBeLessThan(0.15)
  for (const tone of [ground.base, ground.light, field.dry]) {
    expect(hue(tone)).toBeGreaterThan(65)
    expect(hue(tone)).toBeLessThan(110)
  }
  const dry = new THREE.Color(field.dry)
  expect(dry.g).toBeGreaterThan(dry.r * 1.2)
})
