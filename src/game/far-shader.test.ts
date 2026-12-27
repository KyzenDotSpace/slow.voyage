import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { shadeClouds } from './cloud-shade'
import { farGround } from './far-ground'
import { farPeaks } from './far-peaks'
import {
  compiledText,
  farMaterial,
  groundMaterials,
  type Spot,
  shaded,
  standInPage,
} from './far-probe'
import { farAir, farSplit } from './far-shader'
import { shadowReach } from './graphics'
import { farFog } from './ground'
import { groundLayout } from './ground-grid'
import { headBeam } from './lamps'
import { type Landscape, landscapeProfiles } from './landscapes'
import { preprocessed, type Sampler, shaderProbe } from './shader-probe'
import { included, resolved, shaderWeight } from './shader-weight'
import { shadeTerrain } from './terrain-light'
import { defaults, random, type Settings } from './world'

const peaked: Landscape[] = ['alpine', 'fjord', 'highlands', 'canyon', 'desert']
const seasons: Settings['season'][] = ['summer', 'winter']
const chunks = { ...THREE.ShaderChunk }

beforeAll(standInPage)

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

const lit = {
  STANDARD: '',
  OPAQUE: '',
  USE_COLOR: '',
  USE_FOG: '',
  FOG_EXP2: '',
  USE_SHADOWMAP: '',
  SHADOWMAP_TYPE_PCF: '',
  NUM_DIR_LIGHTS: 1,
  NUM_DIR_LIGHT_SHADOWS: 1,
  NUM_HEMI_LIGHTS: 1,
  NUM_SPOT_LIGHTS: 5,
  NUM_SPOT_LIGHT_COORDS: 2,
  NUM_SPOT_LIGHT_MAPS: 2,
  NUM_SPOT_LIGHT_SHADOWS: 0,
  NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS: 0,
  NUM_POINT_LIGHTS: 1,
  NUM_POINT_LIGHT_SHADOWS: 0,
  NUM_RECT_AREA_LIGHTS: 0,
  NUM_SUN_LIGHTS: 0,
}
const mapped = {
  ...lit,
  USE_MAP: '',
  USE_BUMPMAP: '',
  USE_NORMALMAP: '',
  USE_NORMALMAP_TANGENTSPACE: '',
  FIELD_OPEN: '',
}

function patched<T>(run: () => T) {
  shadeClouds()
  shadeTerrain()
  try {
    return run()
  } finally {
    Object.assign(THREE.ShaderChunk, chunks)
  }
}

const settingsFor = (landscape: Landscape, season: Settings['season'] = 'summer') => ({
  ...defaults,
  landscape,
  season,
})

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

function spots(count: number, base: Spot) {
  const rng = random(41)
  return Array.from({ length: count }, () => ({
    ...base,
    x: (rng() - 0.5) * 3000,
    z: -rng() * 6000,
    facing: rng() * Math.PI * 2,
    height: 3 + rng() * 260,
    angle: 2 + rng() * 68,
  }))
}

test('where a tile changes over, the far shader draws the same ground as the near one', () => {
  for (const landscape of peaked)
    for (const season of seasons) {
      const gaps: number[] = []
      const tilts: number[] = []
      for (const spot of spots(80, { landscape, season, reach: farSplit.at })) {
        const near = shaded({ ...spot, shader: 'near' })
        const far = shaded(spot)
        gaps.push(...near.colour.map((part, at) => Math.abs(part - (far.colour[at] ?? 0))))
        tilts.push(...near.normal.map((part, at) => Math.abs(part - (far.normal[at] ?? 0))))
        expect(far.share).toBe(0)
      }
      expect(mean(gaps)).toBeLessThan(0.004)
      expect(Math.max(...gaps)).toBeLessThan(0.06)
      expect(mean(tilts)).toBeLessThan(0.004)
    }
})

test('snow on a far hill lies in the same patches as on the ground it becomes', () => {
  const lying = [
    { landscape: 'highlands', frost: 0.4, high: 150 },
    { landscape: 'canyon', frost: 0.4, high: 150 },
    { landscape: 'fjord', frost: 0.5, high: 60 },
    { landscape: 'alpine', frost: 0.8, high: 60 },
  ] as const
  for (const { landscape, frost, high } of lying) {
    const rng = random(7)
    const tones: number[] = []
    const gaps: number[] = []
    for (let at = 0; at < 80; at++) {
      const spot: Spot = {
        landscape,
        season: 'winter',
        reach: 1000,
        x: (rng() - 0.5) * 3000,
        z: -rng() * 6000,
        facing: rng() * Math.PI * 2,
        height: 5 + rng() * (high - 5),
        angle: 6 + rng() * 22,
        given: { fieldFrost: frost },
      }
      const near = mean(shaded({ ...spot, shader: 'near' }).colour)
      tones.push(near)
      gaps.push(mean(shaded(spot).colour) - near)
    }
    expect(Math.max(...tones) - Math.min(...tones)).toBeGreaterThan(0.4)
    expect(Math.abs(mean(gaps))).toBeLessThan(0.02)
    expect(mean(gaps.map(Math.abs))).toBeLessThan(0.02)
  }
})

test('only winter carries the lines that keep snow in its patches', () => {
  for (const landscape of peaked)
    for (const season of ['summer', 'autumn', 'winter'] as const) {
      const made = farMaterial(settingsFor(landscape, season))
      if (!made) throw new Error(`No far ground in ${landscape}`)
      const text = compiledText(made.far).fragmentShader
      const winter = season === 'winter'
      expect(text.includes('patchHeld')).toBe(winter)
      expect(made.far.customProgramCacheKey().includes('frosted')).toBe(winter)
    }
})

test('every block the far shader leaves out has no weight where it starts', () => {
  const edge = groundLayout.reach
  const rough: Sampler = {
    name: 'rough',
    read: (u, v) => {
      const value = 0.5 + 0.5 * Math.sin(u * 91.7 + v * 47.3)
      return [value, value, value, 1]
    },
  }
  const left: Record<string, Spot> = {
    'cut banks, verge, gravel, ploughed and banked snow': {
      road: edge,
      given: { fieldBankHeight: 3 },
    },
    'fine relief of the grass': { given: { bumpMap: rough } },
    'loose stones': { given: { fieldStoneMap: rough } },
    'grit in the fields': { given: { fieldPatchGrit: 3 } },
    'moss and rocks beside the road': { given: { fieldWideFace: [0, 0.5, 0.9, 0.9] } },
  }
  for (const [name, change] of Object.entries(left))
    for (const landscape of peaked)
      for (const season of seasons)
        for (const spot of spots(16, { landscape, season, reach: farSplit.at, shader: 'near' })) {
          const plain = shaded(spot)
          const changed = shaded({ ...spot, ...change })
          const all = [...plain.colour, ...plain.normal]
          const now = [...changed.colour, ...changed.normal]
          const most = Math.max(...all.map((part, at) => Math.abs(part - (now[at] ?? 0))))
          expect([name, landscape, most < 0.004]).toEqual([name, landscape, true])
        }
  for (const landscape of peaked)
    expect(landscapeProfiles[landscape].woodland?.undergrowth ?? 0).toBe(0)
})

test('far tiles sink at the end of the view exactly as the ground they replace', () => {
  const sinking = /transformed\.y -= farSunk\(.*\);/
  const helper = /float farSunk\(vec3 spot\) \{[^}]*\}/
  for (const landscape of peaked)
    for (const season of seasons) {
      const made = farMaterial(settingsFor(landscape, season))
      if (!made) throw new Error(`No far ground in ${landscape}`)
      const near = compiledText(made.open)
      const far = compiledText(made.far)
      for (const part of [sinking, helper]) {
        const wanted = near.vertexShader.match(part)?.[0]
        expect(wanted).toBeString()
        expect(far.vertexShader.match(part)?.[0]).toBe(wanted as string)
      }
      expect(far.vertexShader.indexOf('fieldHeight = farPlace.y')).toBeLessThan(
        far.vertexShader.search(sinking),
      )
      expect(far.vertexShader.trimEnd()).toMatch(/fieldHeight, fieldPosition\.y\)\);[\s\S]*\}$/)
      expect(near.uniforms.farGround).toBe(farGround)
      expect(far.uniforms.farGround).toBe(farGround)
    }
})

test('what far ground blends by is read inside the covered part of a pixel in both shaders', () => {
  const blends = /^(centroid )?varying \w+ (fieldRoad|fieldWide\w+|fieldGroveCover);$/gm
  for (const landscape of peaked) {
    const made = farMaterial({ ...defaults, landscape })
    if (!made) throw new Error(`No far ground in ${landscape}`)
    const { vertexShader, fragmentShader } = compiledText(made.far)
    const read = (text: string) => text.match(blends) ?? []
    expect(read(fragmentShader).length).toBeGreaterThan(2)
    for (const line of read(fragmentShader)) expect(line).toStartWith('centroid ')
    expect(read(vertexShader)).toEqual(read(fragmentShader))
  }
})

test('shadows and lamps end before the far shader starts', () => {
  expect(shadowReach.span).toBeLessThan(farSplit.at)
  const lamp = farSplit.at / headBeam.reach
  expect(Math.max(0, 1 - lamp ** 4) ** 2).toBeLessThan(0.004)
})

test('the far shader is shorter than the ground shader in every count', () => {
  patched(() => {
    const { open } = groundMaterials({ ...defaults, season: 'winter' })
    const main = shaderWeight(resolved(included(compiledText(open).fragmentShader), mapped))
    expect(main.reads).toBeGreaterThan(100)
    for (const landscape of peaked)
      for (const season of seasons) {
        const made = farMaterial(settingsFor(landscape, season))
        if (!made) throw new Error(`No far ground in ${landscape}`)
        const far = shaderWeight(resolved(included(compiledText(made.far).fragmentShader), lit))
        expect(far.sums).toBeLessThan(main.sums * 0.65)
        expect(far.reads).toBeLessThan(main.reads * 0.4)
        expect(far.samplers).toBeLessThan(main.samplers)
        expect(far.passed).toBeLessThan(main.passed * 0.65)
        expect(far.alive).toBeLessThanOrEqual(main.alive)
      }
  })
})

test('near ground carries no line of the mountains in any landscape', () => {
  const { close, open } = groundMaterials(defaults)
  for (const material of [close, open]) {
    const { vertexShader, fragmentShader } = compiledText(material)
    expect(vertexShader + fragmentShader).not.toMatch(/peak|farWhole|farWeight|farMeadow/)
    expect(material.customProgramCacheKey()).not.toContain('far-ground')
  }
})

test('a landscape uses one far program for whole tiles, borders and fades', () => {
  const keys = new Set<string>()
  for (const landscape of peaked) {
    const whole = farMaterial(settingsFor(landscape), 'far', true)
    const border = farMaterial(settingsFor(landscape), 'far', false)
    if (!whole || !border) throw new Error(`No far ground in ${landscape}`)
    expect(border.far.customProgramCacheKey()).toBe(whole.far.customProgramCacheKey())
    const [one, two] = [compiledText(whole.far), compiledText(border.far)]
    expect(two.fragmentShader).toBe(one.fragmentShader)
    expect(two.vertexShader).toBe(one.vertexShader)
    expect(whole.far.blending).not.toBe(THREE.NormalBlending)
    expect(border.far.blending).not.toBe(THREE.NormalBlending)
    keys.add(whole.far.customProgramCacheKey())
  }
  expect(keys.size).toBe(peaked.length)
})

test('the light keeps the clouds and the land shade and drops lamps and near shadows', () => {
  patched(() => {
    const made = farMaterial(defaults.landscape === 'alpine' ? defaults : settingsFor('alpine'))
    if (!made) throw new Error('No far ground in alpine')
    const text = resolved(included(compiledText(made.far).fragmentShader), lit)
    const body = text.slice(text.indexOf('void main()'))
    expect(body).toContain('directLight.color *= cloudLight( geometryPosition );')
    expect(body).toContain('terrainLit')
    expect(body).not.toMatch(/pointLights\[|spotLights\[|getShadow\(/)
    for (const chunk of ['tonemapping_fragment', 'colorspace_fragment'])
      expect(compiledText(made.far).fragmentShader).toContain(`#include <${chunk}>`)
  })
})

test('fog is the same on both sides of the border and clears over the peaks beyond it', () => {
  const head =
    'uniform float vFogDepth; uniform vec3 vViewPosition; uniform float fogDensity; uniform vec3 fogColor; uniform float fieldReach; uniform float fieldHeight; uniform float farVeiled; uniform float fieldThin; uniform float fieldNight; uniform float peakAir;\n'
  const defines = { USE_FOG: '', FOG_EXP2: '' }
  const probe = (chunk: string) =>
    shaderProbe(
      head,
      `vec4 gl_FragColor = vec4(0.2, 0.3, 0.1, 1.0);\n${preprocessed(chunk, defines)}`,
      ['gl_FragColor'],
    )
  const near = probe(farFog(chunks.fog_fragment))
  const far = probe(farAir(chunks.fog_fragment))
  const drawn = (from: typeof near, reach: number, height: number, veil: number, air: number) =>
    from.quad(() => ({
      vFogDepth: reach,
      vViewPosition: [0, 0, reach],
      fogDensity: 0.00095,
      fogColor: [0.8, 0.85, 0.9],
      fieldReach: reach,
      fieldHeight: height,
      farVeiled: veil,
      fieldThin: 1,
      fieldNight: 0,
      peakAir: air,
    })).values.gl_FragColor as number[]
  for (const reach of [farSplit.at, 700, 1900])
    for (const height of [5, 120, 400])
      for (const veil of [0, 0.5, 1])
        for (const [at, part] of drawn(near, reach, height, veil, 0).entries())
          expect(drawn(far, reach, height, veil, 0)[at]).toBeCloseTo(part, 6)
  const [hazy = 0] = drawn(near, 1900, 400, 0, 0)
  const [clear = 0] = drawn(far, 1900, 400, 0, 1)
  expect(clear).toBeLessThan(hazy)
})

test('the border fades in over whole pixels and leaves flat ground alone', () => {
  const at = (reach: number, angle: number) => shaded({ reach, angle, whole: 0 })
  expect(at(farPeaks.from + 0.5, 50).alpha).toBeLessThan(0.001)
  expect(at(460, 50).alpha).toBeCloseTo(0.5, 2)
  expect(at(farPeaks.to + 1, 50).alpha).toBe(1)
  expect(at(460, 50).share).toBe(1)
  let last = 0
  for (let reach = farPeaks.from + 5; reach <= farPeaks.to; reach += 5) {
    const { alpha } = at(reach, 50)
    expect(alpha - last).toBeLessThan(0.03)
    expect(alpha).toBeGreaterThanOrEqual(last)
    last = alpha
  }
})

test('the ground shader is no longer than it was before the far look and the savings', () => {
  patched(() => {
    const { open } = groundMaterials(defaults)
    const text = resolved(included(compiledText(open).fragmentShader), mapped)
    const { sums, reads } = shaderWeight(text)
    expect(text.length).toBeLessThan(68231)
    expect(sums).toBeLessThan(5577)
    expect(reads).toBeLessThanOrEqual(152)
  })
})
