import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile, dayCycle } from './atmosphere'
import { plantGrade, shadePlant } from './boulders'
import {
  barkLight,
  barkTone,
  eveningTone,
  groundLightLeft,
  leafLook,
  leafLooks,
  lightPlants,
  paleShader,
  paleTones,
} from './dry-leaves'
import { evergreenRelief, evergreenTile, Foliage, sownTint } from './foliage'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { leafageOf, openGroundLight, stockLeaves } from './leafage'
import { fadedMaterial } from './lod-fade'
import type { PlantGrade, Scene } from './scenes/scene'
import { defaults, type Settings } from './world'

const dry = ['desert', 'canyon'] as const
const open = ['alpine', 'fjord', 'highlands'] as const
const wooded = ['forest', 'jungle'] as const

const context = new Proxy({}, { get: () => () => ({ data: new Uint8ClampedArray(4) }) })
const had = 'document' in globalThis
const before = Reflect.get(globalThis, 'document')

beforeAll(() => {
  Reflect.set(globalThis, 'document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  })
})

afterAll(() => {
  if (had) Reflect.set(globalThis, 'document', before)
  else Reflect.deleteProperty(globalThis, 'document')
})

function compiled(material: THREE.Material) {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return shader
}

function leafageIn(id: 'desert' | 'canyon' | 'alpine' | 'fjord' | 'highlands') {
  const leafage = leafageOf(landscapeProfiles[id])
  if (!leafage) throw new Error(`${id} has no vegetation look`)
  return leafage
}

test('the forest and the jungle add nothing to a leaf: no olive shift, no light from the ground', () => {
  expect(paleTones(null)).toEqual({
    tone: [...stockLeaves.tone, 0],
    turned: [...stockLeaves.turned, 0],
  })
  expect(plantGrade().plantFill).toBeUndefined()
  const foliage = new Foliage('summer')
  foliage.grade(leafageIn('desert'))
  expect(foliage.grades.leafTone.value.w).toBeGreaterThan(0)
  for (const id of wooded) {
    foliage.grade(leafageOf(landscapeProfiles[id]))
    expect(foliage.grades.leafTone.value.toArray()).toEqual([...stockLeaves.tone, 0])
    expect(foliage.grades.leafTurned.value.toArray()).toEqual([...stockLeaves.turned, 0])
    const scene: Scene = landscapeProfiles[id]
    for (const kind of Object.values(scene.kinds)) expect(kind.grade?.fill).toBeUndefined()
  }
  foliage.dispose()
})

test('the ground lights open crowns a little, less than dry ones, and shifts no olive', () => {
  const foliage = new Foliage('summer')
  for (const id of open) {
    const leafage = leafageIn(id)
    expect(leafage.fill).toBeUndefined()
    foliage.grade(leafage)
    expect(foliage.grades.leafTurned.value.w).toBe(openGroundLight)
    expect(foliage.grades.leafTone.value.w).toBe(0)
    for (const other of dry) expect(leafageIn(other).fill).toBeGreaterThan(openGroundLight)
  }
  expect(openGroundLight).toBeGreaterThan(0)
  foliage.dispose()
})

test('dry leaves are told from pale wood by a shift that an olive leaf passes and a trunk does not', () => {
  const smooth = (from: number, to: number, value: number) => {
    const share = Math.min(1, Math.max(0, (value - from) / (to - from)))
    return share * share * (3 - 2 * share)
  }
  const turned = (red: number, blue: number, olive: number) =>
    smooth(0.7, 0.88, 1 - blue / red + olive)
  for (const id of dry) {
    const { olive = 0 } = leafageIn(id)
    expect(turned(0.079, 0.031, 0)).toBeLessThan(0.05)
    expect(turned(0.079, 0.031, olive)).toBeGreaterThan(0.95)
    expect(turned(0.075, 0.055, olive)).toBe(0)
  }
})

test('the ground lights every dry plant and the leaf shader takes it from lights it already has', () => {
  const foliage = new Foliage('summer')
  const shared = Object.keys(compiled(foliage.treeMaterial).uniforms)
  foliage.grade(leafageIn('desert'))
  const plain = compiled(foliage.treeMaterial)
  const { fragmentShader } = plain
  expect(Object.keys(plain.uniforms)).toEqual(shared)
  expect(fragmentShader).toContain('uniform vec4 leafTone;')
  expect(fragmentShader).toContain('uniform vec4 leafTurned;')
  const crown = fragmentShader.indexOf('outgoingLight = mix(outgoingLight, foliageDirect')
  const ground = fragmentShader.indexOf('hemisphereLights[0].groundColor.r * leafTurned.a')
  expect(crown).toBeGreaterThan(0)
  expect(ground).toBeGreaterThan(crown)
  expect(ground).toBeLessThan(fragmentShader.lastIndexOf('#include <opaque_fragment>'))
  expect(compiled(foliage.dustMaterial).fragmentShader).toContain('leafTurned.a')
  foliage.dispose()
  for (const id of dry) {
    expect(leafageIn(id).fill).toBeGreaterThan(0.5)
    const scene: Scene = landscapeProfiles[id]
    const living = scene.flora.flatMap((group) => group.kinds)
    const built = ['hogan', 'windpump']
    for (const name of new Set(living)) {
      const kind = scene.kinds[name]
      if (!kind || kind.rock || built.includes(name)) continue
      expect(kind.grade?.fill, name).toBeGreaterThan(0.5)
    }
  }
})

test('the bark of dry trees reads its factor from the stem tone, the same number at noon', () => {
  const foliage = new Foliage('summer')
  foliage.grade(leafageIn('desert'))
  const { fragmentShader } = compiled(foliage.treeMaterial)
  expect(fragmentShader).toContain('* stemTone.a * mix(vec3(')
  expect(fragmentShader).not.toContain(`* ${barkTone.toFixed(2)} * mix(vec3(`)
  expect(foliage.grades.stemTone.value.w).toBe(barkTone)
  foliage.lightGround(0)
  expect(foliage.grades.stemTone.value.w).toBeCloseTo(barkTone * eveningTone.bark, 9)
  foliage.dispose()
})

test('the leaf shader says so when a line it repaints has gone', () => {
  expect(() => paleShader('void main() {}', 'dry')).toThrow('The leaf shader has lost')
})

test('only a landscape that uses the extra leaf sums has them in its shader text', () => {
  const foliage = new Foliage('summer')
  const read = (id: (typeof landscapeIds)[number]) => {
    foliage.grade(leafageOf(landscapeProfiles[id]))
    return [foliage.treeMaterial, foliage.dustMaterial].map((material) => ({
      key: material.customProgramCacheKey(),
      ...compiled(material),
    }))
  }
  const restore = (source: string, look: keyof typeof leafLooks) => {
    let restored = source
    for (const [from, to] of [...leafLooks[look]].reverse()) {
      const before = to.endsWith(from)
      const added = before ? to.slice(0, -from.length) : to
      expect(restored.split(added)).toHaveLength(2)
      restored = restored.replace(added, () => (before ? '' : from))
    }
    return restored
  }
  const wood = [foliage.treeMaterial, foliage.dustMaterial].map(compiled)
  const shared = wood.map((shader) => ({
    ...shader,
    fragmentShader: restore(shader.fragmentShader, 'shared'),
  }))
  for (const { fragmentShader } of shared) {
    expect(fragmentShader).toContain('uniform vec3 leafTone;')
    expect(fragmentShader).toContain('uniform vec3 leafTurned;')
    expect(fragmentShader).toContain('mix(leafTone, leafTurned, foliageTurned)')
    expect(fragmentShader).not.toMatch(/leafTone\.|leafTurned\.|hemisphereLights/)
  }
  const keys = new Map<string, string>()
  for (const id of landscapeIds) {
    const look = leafLook(leafageOf(landscapeProfiles[id]))
    expect(look).toBe(
      wooded.some((other) => other === id)
        ? 'shared'
        : dry.some((other) => other === id)
          ? 'dry'
          : 'open',
    )
    for (const [index, own] of read(id).entries()) {
      expect(restore(own.fragmentShader, look)).toBe(shared[index]?.fragmentShader ?? '')
      expect(own.vertexShader).toBe(shared[index]?.vertexShader ?? '')
      if (look === 'shared') expect(own.fragmentShader).toBe(wood[index]?.fragmentShader ?? '')
      if (look === 'open') expect(own.fragmentShader).not.toContain('leafTone.')
      expect(keys.get(own.key) ?? own.fragmentShader).toBe(own.fragmentShader)
      keys.set(own.key, own.fragmentShader)
    }
  }
  expect(keys.size).toBe(6)
  foliage.dispose()
})

test('the leaf program is rebuilt only when the landscape needs another text', () => {
  const foliage = new Foliage('summer')
  const { treeMaterial, dustMaterial } = foliage
  const versions = () => [treeMaterial.version, dustMaterial.version]
  const step = (id: (typeof landscapeIds)[number]) => {
    const [tree = 0, dust = 0] = versions()
    foliage.grade(leafageOf(landscapeProfiles[id]))
    const [nextTree = 0, nextDust = 0] = versions()
    return [nextTree - tree, nextDust - dust]
  }
  expect(step('forest')).toEqual([0, 0])
  expect(step('jungle')).toEqual([0, 0])
  expect(step('desert')).toEqual([1, 1])
  expect(step('desert')).toEqual([0, 0])
  expect(step('canyon')).toEqual([0, 0])
  expect(step('alpine')).toEqual([1, 1])
  expect(step('fjord')).toEqual([0, 0])
  expect(step('forest')).toEqual([1, 1])
  foliage.dispose()
})

test('a tree that fades in or out follows its leaf material to the text of the next landscape', () => {
  const foliage = new Foliage('summer')
  for (const material of [foliage.treeMaterial, foliage.dustMaterial]) {
    foliage.grade(null)
    const copy = fadedMaterial(material, 0.5)
    const { version } = copy
    expect(compiled(copy).fragmentShader).not.toContain('leafTurned.a')
    foliage.grade(leafageIn('desert'))
    expect(copy.version).toBeGreaterThan(version)
    expect(copy.version).toBe(material.version)
    expect(copy.customProgramCacheKey()).toBe(`${material.customProgramCacheKey()}-lod-fade`)
    expect(copy.customProgramCacheKey()).toContain('-dry-')
    expect(compiled(copy).fragmentShader).toContain('leafTurned.a')
  }
  foliage.dispose()
})

test('ground light on modelled plants is in the shader text of the dry landscapes alone', () => {
  const build = (grade?: PlantGrade) => {
    const material = new THREE.MeshStandardMaterial()
    shadePlant(material, 0, 1, grade)
    return { shader: compiled(material), key: material.customProgramCacheKey() }
  }
  const plain = build()
  expect(plain.shader.fragmentShader).not.toMatch(/plantFill|hemisphereLights/)
  const lit = build({ tone: [1, 1, 1], keep: 1, fill: 1.8 })
  const unlit = build({ tone: [1, 1, 1], keep: 1, fill: 0 })
  expect(lit.key).not.toBe(plain.key)
  expect(unlit.key).toBe(lit.key)
  expect(unlit.shader.fragmentShader).toBe(lit.shader.fragmentShader)
  expect(lit.shader.uniforms.plantFill?.value).toBe(1.8)
  expect(
    lit.shader.fragmentShader.replace('\nuniform float plantFill;', '').replace(
      `#if NUM_HEMI_LIGHTS > 0
outgoingLight += diffuseColor.rgb * hemisphereLights[0].groundColor * plantFill;
#endif
`,
      '',
    ),
  ).toBe(plain.shader.fragmentShader)
  for (const id of landscapeIds) {
    const scene: Scene = landscapeProfiles[id]
    if (dry.some((other) => other === id)) continue
    for (const [name, { grade }] of Object.entries(scene.kinds)) {
      expect(grade?.fill, name).toBeUndefined()
      expect(build(grade).shader.fragmentShader).toBe(plain.shader.fragmentShader)
    }
  }
})

test('the windpump keeps its look and shares the program of the bare trees beside it', () => {
  const { kinds }: Scene = landscapeProfiles.desert
  const grade = kinds.windpump?.grade
  expect(grade?.fill).toBe(0)
  const { plantFill, ...own } = plantGrade(grade)
  expect(plantFill?.value).toBe(0)
  expect(own).toEqual(plantGrade())
})

test('each tree kind of a dry landscape has a colour of its own, and conifers stay the darkest', () => {
  const relief = evergreenRelief(null)
  for (const id of dry) {
    const leafage = leafageIn(id)
    const { kinds, ...bare } = leafage
    expect(Object.keys(kinds ?? {}).sort()).toEqual(
      Object.keys(landscapeProfiles[id].trees ?? {}).sort(),
    )
    const tint = (variant: number, look: typeof bare) =>
      sownTint(new THREE.Color(), { variant, x: 40, s: 90 }, 1, 0, look, relief, 'summer')
    for (const variant of [0, 1, 2, 3])
      expect(tint(variant, leafage).g).toBeGreaterThan(tint(variant, bare).g * 1.05)
    const needles = 0.086
    const leaves = 0.109
    if (kinds?.conifer)
      expect(tint(evergreenTile, leafage).g * needles).toBeLessThan(tint(0, leafage).g * leaves)
  }
})

const share = (from: number, to: number, value: number) => {
  const reach = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return reach * reach * (3 - 2 * reach)
}

const photos = {
  desert: [
    [0.065, 0.054, 0.015],
    [0.11, 0.089, 0.058],
    [0.07, 0.06, 0.012],
    [0.084, 0.072, 0.012],
  ],
  canyon: [
    [0.108, 0.131, 0.039],
    [0.12, 0.135, 0.047],
    [0.078, 0.067, 0.03],
    [0.079, 0.066, 0.035],
  ],
} as const

test.each(dry)(
  'no dry tree of the %s is pink beside a yellow one, and each kind keeps its middle colour',
  (id) => {
    const leafage = leafageIn(id)
    const relief = evergreenRelief(null)
    const { tone, turned } = paleTones(leafage)
    for (const [variant, [red, green, blue]] of photos[id].entries()) {
      const leaf = share(0, 0.2, (green - Math.max(red * 0.98, blue * 1.15)) / green)
      const taken = share(0.7, 0.88, 1 - blue / red + tone[3]) * (1 - leaf)
      const redness = (look: typeof leafage) =>
        Array.from({ length: 2000 }, (_, index) => {
          const plant = { variant, x: (index * 37.7) % 900, s: index * 13.1 }
          const tint = sownTint(new THREE.Color(), plant, 1, 0, look, relief, 'summer')
          const [r, g, b] = [red * tint.r, green * tint.g, blue * tint.b]
          const grey = 0.3 * r + 0.59 * g + 0.11 * b
          const kept = (value: number) => grey + (value - grey) * look.keep
          const own = (channel: 0 | 1) => tone[channel] + (turned[channel] - tone[channel]) * taken
          const squared = 1 + ((tint.r / tint.g) ** 2 - 1) * taken
          return ((kept(r) * own(0)) / (kept(g) * own(1))) * squared
        }).sort((a, b) => a - b)
      const now = redness(leafage)
      const loose = redness({ ...leafage, calm: undefined })
      const at = (values: number[], part: number) => values[Math.floor(part * 1999)] ?? 0
      expect(at(now, 0.95)).toBeLessThan(1.75)
      expect(at(now, 0.95) / at(now, 0.05)).toBeLessThan(1.8)
      expect(at(now, 0.95) / at(now, 0.05)).toBeGreaterThan(1.2)
      expect(Math.abs(at(now, 0.5) / at(loose, 0.5) - 1)).toBeLessThan(0.04)
    }
  },
)

test('autumn keeps the whole spread of a turned tree, and no other landscape is calmed', () => {
  const relief = evergreenRelief(null)
  for (const id of dry) {
    const leafage = leafageIn(id)
    for (let index = 0; index < 50; index++) {
      const plant = { variant: 0, x: index * 37.7, s: index * 13.1 }
      const tint = (look: typeof leafage) =>
        sownTint(new THREE.Color(), plant, 1, 0, look, relief, 'autumn').toArray()
      expect(tint(leafage)).toEqual(tint({ ...leafage, calm: undefined }))
    }
  }
  for (const id of open) expect(leafageIn(id).calm).toBeUndefined()
})

const leftAt = (daylight: Settings['daylight'], clock = 0) =>
  groundLightLeft(atmosphereProfile({ ...defaults, daylight }, clock).dim)

test('light from the ground is whole at noon and at sunset and gone at dusk and at night', () => {
  expect(leftAt('day')).toBe(1)
  expect(leftAt('sunset')).toBe(1)
  expect(leftAt('dusk')).toBe(0)
  expect(leftAt('night')).toBe(0)
  expect(leftAt('dawn')).toBeGreaterThan(0.7)
})

test('light from the ground never jumps while the day goes round', () => {
  let last = leftAt('cycle', 0)
  const steps = dayCycle.seconds * 2
  for (let step = 1; step <= steps; step++) {
    const now = leftAt('cycle', step / steps)
    expect(Math.abs(now - last)).toBeLessThan(0.03)
    last = now
  }
})

test('a new landscape or wet leaves keep the light of the hour on trees and plants', () => {
  const foliage = new Foliage('summer')
  const { leafTurned } = foliage.grades
  const wanted = leafageIn('desert').fill ?? 0
  const early = plantGrade({ tone: [1, 1, 1], keep: 1, fill: 1.8 })
  foliage.grade(leafageIn('desert'))
  expect(leafTurned.value.w).toBe(wanted)
  foliage.lightGround(0.25)
  lightPlants(0.25)
  expect(leafTurned.value.w).toBeCloseTo(wanted / 4, 9)
  const { turned, stem = [0, 0, 0] } = leafageIn('desert')
  const kept = eveningTone.leaves * 0.75 + 0.25
  expect(leafTurned.value.x).toBeCloseTo(turned[0] * kept, 9)
  expect(foliage.dust.dustTone.value.x).toBeCloseTo(
    (leafageIn('desert').dust?.tone[0] ?? 0) * (eveningTone.dust * 0.75 + 0.25),
    9,
  )
  expect(foliage.grades.stemTone.value.y).toBeCloseTo(stem[1] * kept, 9)
  expect(foliage.grades.stemTone.value.w).toBeCloseTo(
    barkTone * (eveningTone.bark * 0.75 + 0.25),
    9,
  )
  expect(early.plantFill?.value).toBeCloseTo(0.45, 9)
  const late = plantGrade({ tone: [1, 1, 1], keep: 1, fill: 1.4 })
  expect(late.plantFill?.value).toBeCloseTo(0.35, 9)
  foliage.grade(leafageIn('alpine'))
  expect(leafTurned.value.w).toBeCloseTo(openGroundLight / 4, 9)
  expect(leafTurned.value.x).toBe(leafageIn('alpine').turned[0])
  expect(foliage.grades.stemTone.value.w).toBe(barkTone)
  foliage.grade(null)
  expect(leafTurned.value.w).toBe(0)
  foliage.grade(leafageIn('desert'))
  foliage.lightGround(1)
  lightPlants(1)
  expect(leafTurned.value.w).toBe(wanted)
  expect(leafTurned.value.x).toBe(turned[0])
  expect(foliage.dust.dustTone.value.x).toBe(leafageIn('desert').dust?.tone[0] ?? 0)
  expect(early.plantFill?.value).toBe(1.8)
  expect(late.plantFill?.value).toBe(1.4)
  foliage.dispose()
})

test('at dusk a dry plant gives up the lift that was chosen for noon, and the windpump keeps its tone', () => {
  for (const id of dry) {
    const scene: Scene = landscapeProfiles[id]
    for (const [name, { grade }] of Object.entries(scene.kinds)) {
      if (grade?.fill === undefined) continue
      const { plantLow, plantHigh } = plantGrade(grade)
      const [low, high] = [plantLow.value.clone(), plantHigh.value.clone()]
      expect(plantGrade(grade).plantLow).toBe(plantLow)
      lightPlants(0)
      const kept = grade.fill ? (grade.dusk ?? eveningTone.plants) : 1
      expect(plantLow.value.distanceTo(low.clone().multiplyScalar(kept)), name).toBeLessThan(1e-9)
      expect(plantHigh.value.distanceTo(high.clone().multiplyScalar(kept)), name).toBeLessThan(1e-9)
      lightPlants(1)
      expect(plantLow.value.toArray()).toEqual(low.toArray())
      expect(plantHigh.value.toArray()).toEqual(high.toArray())
    }
  }
})

test('sky and ground light the shaded bark of the forest and the jungle and of nothing else', () => {
  const foliage = new Foliage('summer')
  for (const id of landscapeIds) {
    foliage.grade(leafageOf(landscapeProfiles[id]))
    for (const material of [foliage.treeMaterial, foliage.dustMaterial]) {
      const { fragmentShader } = compiled(material)
      const lit = fragmentShader.indexOf('outgoingLight += max(reflectedLight.indirectDiffuse *')
      expect(lit > 0).toBe(id === 'forest' || id === 'jungle')
      if (lit < 0) continue
      const line = fragmentShader.slice(lit, fragmentShader.indexOf('\n', lit))
      expect(line).toContain('- reflectedLight.directDiffuse, vec3(0.0))')
      expect(line).toContain('(1.0 - max(foliageLeaf, foliageTurned)) * barkRidge')
      expect(line).not.toContain('texture')
      expect(lit).toBeGreaterThan(
        fragmentShader.indexOf('outgoingLight = mix(outgoingLight, foliageDirect'),
      )
    }
  }
  foliage.dispose()
  const lift = (albedo: number) => {
    const ridge = albedo / barkLight.ridge
    return (barkLight.gain * ridge) / (1 + ridge ** 4)
  }
  expect(lift(0.06)).toBeGreaterThan(1.5)
  expect(lift(0.06)).toBeGreaterThan(lift(0.03) * 1.5)
  expect(lift(0.25)).toBeLessThan(0.3)
})
