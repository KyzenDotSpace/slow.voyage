import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { plantGrade, plantLook, shadePlant } from './boulders'
import { evergreenRelief, evergreenTile, plantTint, sownTint } from './foliage'
import { gradeTurf, turfUniforms } from './grass'
import { landscapeIds, landscapeProfiles, seasonLook } from './landscapes'
import {
  crowding,
  leafageLook,
  leafageOf,
  plantCast,
  seasonTone,
  stockDust,
  stockLeaves,
  stockTurf,
  unevenly,
} from './leafage'
import { standingTrees } from './open-scenery'
import type { Leafage, Scene, Tone } from './scenes/scene'

const wooded = ['forest', 'jungle'] as const
const open = ['alpine', 'highlands', 'fjord', 'desert', 'canyon'] as const

const level = (color: readonly number[]) =>
  0.3 * (color[0] ?? 0) + 0.59 * (color[1] ?? 0) + 0.11 * (color[2] ?? 0)

const saturation = (color: readonly number[]) => 1 - Math.min(...color) / Math.max(...color)

function graded(color: Tone, leaves: Pick<Leafage, 'tone' | 'keep' | 'flatten'>, tint = [1, 1, 1]) {
  const lit = color.map((value, index) => value * (tint[index] ?? 1))
  const gain = (level(lit) / 0.085 + 0.02) ** -leaves.flatten
  const flat = lit.map((value) => value * gain)
  const grey = level(flat)
  return flat.map(
    (value, index) => (grey + (value - grey) * leaves.keep) * (leaves.tone[index] ?? 1),
  )
}

function leafageIn(id: (typeof open)[number]) {
  const leafage = leafageOf(landscapeProfiles[id])
  if (!leafage) throw new Error(`${id} has no vegetation look`)
  return leafage
}

function meadow(count: number, spread: number) {
  return Array.from({ length: count }, (_, index) => ({
    x: ((index * 0.61803) % 1) * spread,
    s: ((index * 0.41421) % 1) * spread,
    width: 5 + ((index * 0.317) % 1) * 4,
    height: 8 + ((index * 0.731) % 1) * 6,
  }))
}

test('the forest and the jungle keep exactly the leaf, dust, grass and plant look they had', () => {
  expect(stockLeaves).toEqual({
    tone: [1.25, 1.2, 1.3],
    turned: [0.92, 1, 1.7],
    keep: 0.88,
    flatten: 0.22,
    under: 0.62,
    through: 0.8,
  })
  expect(stockDust).toEqual({ tone: [0.56, 0.58, 0.45], cover: 0.68 })
  expect(stockTurf).toEqual({
    tone: [1.08, 1.08, 1.08],
    keep: 0.82,
    worn: 0.07,
    sparse: 0.24,
    through: 0.3,
  })
  const { keep, cast, through, root, crown, level: lit } = plantLook
  expect([keep, cast, through, root, crown, lit]).toEqual([0.72, 0.14, 0.3, 0.45, 0.55, 0.8])
  for (const id of wooded) {
    const scene: Scene = landscapeProfiles[id]
    expect(leafageOf(scene)).toBeNull()
    for (const kind of Object.values(scene.kinds)) expect(kind.grade).toBeUndefined()
  }
  const { forest, jungle } = landscapeProfiles
  expect(forest.foliage).toBeNull()
  expect(forest.boles).toBe(0.45)
  expect(forest.trees?.broadleaf?.turn).toEqual([-1, -0.5])
  expect(forest.trees?.spreading?.turn).toEqual([-1, -0.4])
  expect(forest.trees?.slender?.turn).toEqual([-1, -0.7])
  expect(forest.trees?.leafyBush?.turn).toEqual([-0.6, 0.3])
  expect(forest.ground).toEqual({ base: '#4b4a2e', light: '#61793a' })
  expect(jungle.foliage).toBe('#c9eeb0')
  expect(jungle.trees).toBeUndefined()
  expect(jungle.ground).toEqual({ base: '#4c7a33', light: '#7aa646' })
})

test('a tree in the forest or the jungle takes the same tint as before, however crowded it stands', () => {
  for (const id of wooded) {
    const relief = evergreenRelief(landscapeProfiles[id].foliage)
    for (const variant of [0, 1, 2, 3, evergreenTile, 5])
      for (let step = 0; step < 20; step++) {
        const plant = { variant, x: step * 17.3 - 80, s: step * 41.9 }
        const before = plantTint(new THREE.Color(), 0.95, plant.x, plant.s)
        if (variant === evergreenTile) before.multiply(relief)
        const now = sownTint(new THREE.Color(), plant, 0.95, 1, null, relief, 'summer')
        expect(now.toArray()).toEqual(before.toArray())
      }
  }
})

test('grass goes back to the shared look when a landscape has none of its own', () => {
  const turf = turfUniforms()
  const fresh = turf.turfLook.value.clone()
  const tone = turf.turfTone.value.clone()
  gradeTurf(turf, leafageIn('alpine'))
  expect(turf.turfLook.value.equals(fresh)).toBe(false)
  gradeTurf(turf, null)
  expect(turf.turfLook.value.equals(fresh)).toBe(true)
  expect(turf.turfTone.value.equals(tone)).toBe(true)
})

test('every open landscape has a vegetation look of its own', () => {
  for (const id of landscapeIds)
    expect(leafageOf(landscapeProfiles[id]) !== null).toBe(
      !(wooded as readonly string[]).includes(id),
    )
})

test('open country leaves are olive to grey green instead of lime', () => {
  const lime: Tone = [0.07, 0.109, 0.018]
  const stock = graded(lime, stockLeaves)
  expect(saturation(stock)).toBeGreaterThan(0.72)
  for (const id of open) {
    const leafage = leafageIn(id)
    const leaf = graded(lime, leafage)
    expect(saturation(leaf)).toBeLessThan(0.68)
    expect(saturation(leaf)).toBeGreaterThan(0.35)
    expect((leaf[0] ?? 0) / (leaf[1] ?? 1)).toBeGreaterThan(0.68)
    expect((leaf[0] ?? 0) / (leaf[1] ?? 1)).toBeLessThan(0.95)
    expect(level(leaf)).toBeLessThan(level(stock) * 1.05)
    expect(leafage.through).toBeLessThan(stockLeaves.through * 0.65)
    expect(leafage.under).toBeLessThan(stockLeaves.under)
  }
})

test('conifers stand clearly darker and cooler than the leaf trees around them', () => {
  for (const id of open) {
    const leafage = leafageIn(id)
    const needles = graded([0.038, 0.086, 0.024], leafage).map(
      (value, index) => value * (leafage.evergreen[index] ?? 1),
    )
    const leaves = graded([0.07, 0.109, 0.018], leafage)
    expect(level(needles)).toBeLessThan(level(leaves) * 0.72)
    expect((needles[2] ?? 0) / (needles[1] ?? 1)).toBeGreaterThan(
      (leaves[2] ?? 0) / (leaves[1] ?? 1),
    )
    const snowy = seasonTone(leafage.evergreen, 'winter')
    for (const [index, value] of snowy.entries()) {
      expect(value).toBeGreaterThanOrEqual(leafage.evergreen[index] ?? 0)
      expect(value).toBeLessThanOrEqual(1)
    }
    expect(seasonTone(leafage.evergreen, 'summer')).toBe(leafage.evergreen)
  }
})

test('open country plants range from yellow olive to blue grey, most of them near the middle', () => {
  const casts = Array.from({ length: 4000 }, (_, index) => plantCast(index * 3.71, index * 9.13))
  expect(Math.max(...casts)).toBeGreaterThan(0.95)
  expect(Math.min(...casts)).toBeLessThan(-0.95)
  expect(casts.filter((cast) => Math.abs(cast) < 0.15).length / casts.length).toBeGreaterThan(0.45)
  const relief = new THREE.Color(1, 1, 1)
  const ratios = casts.slice(0, 400).map((_, index) => {
    const plant = { variant: 2, x: index * 3.71, s: index * 9.13 }
    const color = new THREE.Color()
    sownTint(color, plant, 1, 0, leafageIn('alpine'), relief, 'summer')
    expect(Math.min(...color.toArray())).toBeGreaterThan(0.2)
    return color.r / color.b
  })
  expect(Math.max(...ratios) / Math.min(...ratios)).toBeGreaterThan(2)
})

test('trees that stand together are darker than a tree on its own', () => {
  const relief = new THREE.Color(1, 1, 1)
  const plant = { variant: 0, x: 40, s: 90 }
  for (const id of open) {
    const alone = sownTint(new THREE.Color(), plant, 1, 0, leafageIn(id), relief, 'summer')
    const packed = sownTint(new THREE.Color(), plant, 1, 1, leafageIn(id), relief, 'summer')
    expect(packed.g).toBeLessThan(alone.g * 0.85)
    expect(packed.g).toBeGreaterThan(alone.g * 0.65)
    expect(packed.r / packed.g).toBeCloseTo(alone.r / alone.g, 9)
  }
})

test('crowding marks the same trees as standing in a wood and grows with nearer neighbours', () => {
  const trees = meadow(300, 260)
  const crowd = crowding(trees)
  const stands = standingTrees(trees)
  expect([...crowd].map((value) => Math.ceil(value))).toEqual([...stands])
  expect(Math.max(...crowd)).toBeLessThanOrEqual(1)
  const pair = (apart: number) =>
    crowding([
      { x: 0, s: 0, width: 6 },
      { x: apart, s: 0, width: 6 },
    ])[0] ?? 0
  expect(pair(2)).toBeGreaterThan(pair(5))
  expect(pair(6 * leafageLook.reach + 0.1)).toBe(0)
})

test('plants only ever grow smaller than planned, so none reaches the road or another crown', () => {
  const planned = meadow(300, 900)
  const grown = planned.map((plant) => ({ ...plant }))
  unevenly(grown, new Float32Array(grown.length))
  const again = planned.map((plant) => ({ ...plant }))
  unevenly(again, new Float32Array(again.length))
  expect(again).toEqual(grown)
  const shares = grown.map((plant, index) => plant.height / (planned[index]?.height ?? 1))
  for (const [index, plant] of grown.entries()) {
    expect(plant.height).toBeLessThanOrEqual(planned[index]?.height ?? 0)
    expect(plant.width).toBeLessThanOrEqual(planned[index]?.width ?? 0)
  }
  expect(Math.max(...shares) - Math.min(...shares)).toBeGreaterThan(0.2)
  const packed = planned.map((plant) => ({ ...plant }))
  unevenly(packed, new Float32Array(packed.length).fill(1))
  for (const [index, plant] of packed.entries())
    expect(plant.height).toBeGreaterThanOrEqual(grown[index]?.height ?? 0)
})

test('a plant grade only changes uniforms, so every modelled plant shares one program', () => {
  const build = (grade?: Parameters<typeof plantGrade>[0]) => {
    const material = new THREE.MeshStandardMaterial()
    shadePlant(material, 0, 1, grade)
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
    return { shader, key: material.customProgramCacheKey() }
  }
  const plain = build()
  const own = build({ tone: [1.1, 0.9, 1], keep: 0.5, cast: 0.2, through: 0.1 })
  expect(own.key).toBe(plain.key)
  expect(own.shader.fragmentShader).toBe(plain.shader.fragmentShader)
  expect(own.shader.vertexShader).toBe(plain.shader.vertexShader)
  expect(own.shader.uniforms.plantKeep?.value).toBe(0.5)
  expect(plain.shader.uniforms.plantKeep?.value).toBe(plantLook.keep)
  const { plantLow, plantHigh } = plantGrade()
  expect(plantLow.value.toArray().map((value) => Number(value.toFixed(3)))).toEqual([
    0.86, 0.93, 0.902,
  ])
  expect(plantHigh.value.toArray().map((value) => Number(value.toFixed(3)))).toEqual([
    1.14, 1.056, 0.916,
  ])
})

test('summer grass in open country is calmer than the shared meadow with straw of its own, and snow keeps the shared look', () => {
  for (const id of open) {
    const { turf } = leafageIn(id)
    expect(turf.worn + turf.sparse).toBeGreaterThan(0.28)
    expect(turf.keep).toBeLessThan(stockTurf.keep)
    expect(turf.through).toBeLessThan(stockTurf.through)
    expect(turf.straw?.summer).toMatch(/^#[0-9a-f]{6}$/)
    expect(turf.straw?.autumn).toMatch(/^#[0-9a-f]{6}$/)
  }
  for (const id of ['alpine', 'highlands', 'fjord'] as const)
    expect(seasonLook({ landscape: id, season: 'winter' })?.snow).toBe(true)
  for (const id of ['canyon', 'desert'] as const)
    expect(seasonLook({ landscape: id, season: 'winter' })?.snow).toBeUndefined()
  expect(leafageIn('desert').turf.straw?.winter).toBeDefined()
})

test('turned leaves lose blue instead of going mauve', () => {
  const relief = evergreenRelief(null)
  for (const id of ['alpine', 'highlands', 'fjord'] as const)
    for (let index = 0; index < 200; index++) {
      const plant = { variant: index % 4, x: index * 1.7, s: index * 9.1 }
      const summer = sownTint(new THREE.Color(), plant, 1, 0, leafageIn(id), relief, 'summer')
      const autumn = sownTint(new THREE.Color(), plant, 1, 0, leafageIn(id), relief, 'autumn')
      expect(autumn.r).toBeCloseTo(summer.r, 9)
      expect(autumn.g).toBeCloseTo(summer.g, 9)
      expect(autumn.b).toBeLessThan(summer.b * 0.67)
    }
})
