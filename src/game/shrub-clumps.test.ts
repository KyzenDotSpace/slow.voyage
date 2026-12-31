import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { CrownCores } from './crown-core'
import { crownRagChunk, Foliage, followSlope, plantPose } from './foliage'
import { shaderProbe } from './shader-probe'
import { shrubClumps, shrubWholeChunk } from './shrub-clumps'

const saved = Reflect.get(globalThis, 'document')
const context = new Proxy({}, { get: () => () => ({ data: new Uint8ClampedArray(4) }) })

function compiled(material: THREE.Material) {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return shader.fragmentShader
}

const clumpsIn = (fragment: string) =>
  fragment.slice(
    fragment.indexOf(crownRagChunk) + crownRagChunk.length,
    fragment.lastIndexOf('float foliageDither'),
  )

let foliage: Foliage
let drawn = ''
let probe: ReturnType<typeof shaderProbe>

beforeAll(() => {
  Object.assign(globalThis, {
    document: {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
      createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }),
    },
  })
  foliage = new Foliage('summer')
  drawn = clumpsIn(compiled(foliage.treeMaterial))
  probe = shaderProbe(
    'uniform float foliageStand, foliageKind, foliageFull, foliageDistance, foliageSquash; uniform vec3 foliageNormal, foliageUnit; uniform vec2 foliagePhase; uniform vec4 sampledDiffuseColor, diffuseColor; uniform float cut;',
    drawn
      .replace('foliageNormal * mat3(viewMatrix)', 'foliageNormal')
      .replace('mat3(viewMatrix) * ', '')
      .replace('discard;', 'cut = 1.0;'),
    ['cut', 'diffuseColor', 'shrubTurn'],
  )
})

afterAll(() => {
  if (saved === undefined) Reflect.deleteProperty(globalThis, 'document')
  else Reflect.set(globalThis, 'document', saved)
})

const phases = [
  [0, 0],
  [0.31, 0.72],
  [0.84, 0.13],
  [0.55, 0.45],
  [0.12, 0.93],
] as const

const look = (
  unit: readonly [number, number, number],
  phase: readonly [number, number] = [0, 0],
  given: Record<string, unknown> = {},
) => {
  const { values } = probe.run({
    foliageStand: 0,
    foliageKind: 2,
    foliageFull: 1,
    foliageDistance: 20,
    foliageSquash: 0,
    foliageNormal: [...unit],
    foliageUnit: [...unit],
    foliagePhase: [...phase],
    sampledDiffuseColor: [0, 0.1, 0, 1],
    diffuseColor: [1, 1, 1, 1],
    cut: 0,
    ...given,
  })
  return {
    cut: values.cut === 1,
    shade: (values.diffuseColor as number[])[0] ?? 0,
    turn: values.shrubTurn as number[],
  }
}

const around = Array.from({ length: 400 }, (_, step) => {
  const rise = (step + 0.5) / 400
  const turn = step * 2.399963
  const flat = Math.sqrt(1 - rise * rise)
  return [Math.cos(turn) * flat, rise, Math.sin(turn) * flat] as const
})

const at = (way: readonly [number, number, number], reach: number) =>
  [way[0] * reach, way[1] * reach, way[2] * reach] as const

test('a shrub keeps the lit leaves of its heart, opens some dark ones, frays at the rim and never ends on one round line', () => {
  for (const phase of phases) {
    const kept = (reach: number, green = 0.1) =>
      around.filter(
        (way) => !look(at(way, reach), phase, { sampledDiffuseColor: [0, green, 0, 1] }).cut,
      ).length / around.length
    expect(kept(0.3, shrubClumps.leaf)).toBeGreaterThan(0.9)
    expect(kept(0.3)).toBeGreaterThan(0.6)
    expect(kept(0.7)).toBeGreaterThan(0.45)
    expect(kept(1)).toBeGreaterThan(0.03)
    expect(kept(1)).toBeLessThan(0.45)
  }
})

test('every clump grows out of the heart, so no tuft of leaves hangs free in the air', () => {
  let ends = 0
  for (const phase of phases)
    for (const way of around.filter((_, step) => step % 4 === 0)) {
      let open = false
      for (let reach = shrubClumps.core; reach <= 1.1; reach += 0.05) {
        const { cut } = look(at(way, reach), phase)
        if (open) expect(cut).toBe(true)
        open ||= cut
      }
      if (open) ends++
    }
  expect(ends).toBeGreaterThan(250)
})

test('a small shrub on a steep bank is never cut, from its foot to its rim, and is shaded like any other', () => {
  for (const phase of phases)
    for (const way of around)
      for (const [reach, sink] of [
        [0.3, 0],
        [0.7, 0],
        [1, 0],
        [1.1, 0],
        [1, 1],
      ] as const) {
        const place = [way[0] * reach, sink ? -way[1] : way[1] * reach, way[2] * reach] as const
        const dark = { sampledDiffuseColor: [0, 0, 0, 1] }
        const whole = look(place, phase, { ...dark, foliageStand: shrubClumps.whole.mark })
        expect(whole.cut).toBe(false)
        const usual = look(place, phase, dark)
        if (!usual.cut) expect(whole).toEqual(usual)
      }
})

test('only the size and the lean of a shrub decide that it stays whole, so it never changes while driving past', () => {
  const rule = shaderProbe(
    'uniform mat3 crownInstance; uniform vec3 crownScale; uniform float foliageStand;',
    shrubWholeChunk,
    ['foliageStand'],
  )
  const mark = (width: number, slope: number, stem = 0) => {
    const pose = new THREE.Object3D()
    const marks = [0, 7, 19, 40, 83].map((s) => {
      const { elements } = followSlope(plantPose(pose, 7, s, s, width, 1.6), slope, 0)
      const columns = [0, 4, 8].map((at) => elements.slice(at, at + 3))
      const { values } = rule.run({
        crownInstance: { columns },
        crownScale: columns.map((column) => Math.hypot(...column)),
        foliageStand: stem,
      })
      return values.foliageStand
    })
    return [...new Set(marks)]
  }
  const { mark: whole } = shrubClumps.whole
  expect(mark(1.47, 0.48)).toEqual([whole])
  expect(mark(1.2, 1.2)).toEqual([whole])
  expect(mark(1.47, 0)).toEqual([0])
  expect(mark(3.4, 1.2)).toEqual([0])
  expect(mark(1.47, 1.2, 1)).toEqual([1])
  expect(shrubWholeChunk).not.toMatch(/distance|camera|view|time/i)
})

test('two shrubs side by side carry their clumps in different places', () => {
  const shape = (phase: readonly [number, number]) =>
    around.map((way) => look(at(way, 0.85), phase).cut)
  for (const [index, phase] of phases.entries())
    for (const other of phases.slice(index + 1)) {
      const one = shape(phase)
      const two = shape(other)
      expect(one.filter((cut, step) => cut !== two[step]).length / one.length).toBeGreaterThan(0.2)
    }
})

test('the inside and the underside of a shrub are darker than its sunny rim', () => {
  const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length
  const shade = (reach: number, flip = 1) =>
    mean(
      phases.flatMap((phase) =>
        around.map(([x, y, z]) => look([x * reach, y * reach * flip, z * reach], phase).shade),
      ),
    )
  expect(shade(0.3)).toBeLessThan(shade(0.95) * 0.75)
  expect(shade(0.95, -1)).toBeLessThan(shade(0.95))
  expect(shade(0.3)).toBeGreaterThan(0.3)
})

test('the light turns with each clump, but by less than 50 degrees', () => {
  const turns = around.map((way) => Math.hypot(...look(at(way, 0.8), phases[1]).turn))
  expect(Math.max(...turns)).toBeGreaterThan(Math.tan((20 * Math.PI) / 180))
  expect(Math.max(...turns)).toBeLessThan(Math.tan((50 * Math.PI) / 180))
})

test('trees, stems, bare winter shrubs and far shrubs stay as they were before clumps', () => {
  for (const way of around)
    for (const given of [
      { foliageKind: 0 },
      { foliageKind: 1 },
      { foliageKind: 4 },
      { foliageKind: 5 },
      { foliageStand: 1 },
      { foliageFull: 0.45 },
      { foliageDistance: shrubClumps.fade[1] + 1 },
    ])
      expect(look(at(way, 1), phases[2], given).cut).toBe(false)
  expect(look([0.9, 0.2, 0], phases[2], { foliageKind: 4 }).shade).toBe(1)
})

test('the cut reads nothing that rain or a tint changes', () => {
  const deciding = drawn.slice(0, drawn.indexOf('discard;'))
  expect(deciding).toContain('sampledDiffuseColor.g')
  expect(deciding.replaceAll('sampledDiffuseColor', '')).not.toMatch(/diffuseColor|vColor/)
  expect(drawn).not.toMatch(/texture|fwidth|dFd/)
})

test('green shrubs, dusty shrubs and the depth pass before them all cut the same clumps', () => {
  expect(drawn).toContain('shrubCut) discard;')
  expect(clumpsIn(compiled(foliage.dustMaterial))).toBe(drawn)
  expect(clumpsIn(compiled(new CrownCores(foliage).material))).toBe(drawn)
  for (const material of [foliage.treeMaterial, foliage.dustMaterial])
    expect(compiled(material)).toContain('normalize(normalize(crownNormal) + shrubTurn)')
})
