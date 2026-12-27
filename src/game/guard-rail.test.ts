import { expect, test } from 'bun:test'
import * as THREE from 'three'
import {
  guardRailMaterial,
  guardRailSteps,
  guardRails,
  railHash,
  railLook,
  railProfile,
  railRoom,
  railWear,
} from './guard-rail'
import { guardrailAt, roadCoordinates, roadLayout, roadLevel } from './road'
import { finished } from './steps'
import { defaults, World } from './world'

test('the rail is a W beam with two crests facing the road and a recessed valley', () => {
  for (let index = 1; index < railProfile.length; index++)
    expect(railProfile[index]?.[0]).toBeGreaterThan(railProfile[index - 1]?.[0] ?? 0)
  const crests = railProfile.filter(([, offset]) => offset === 0)
  expect(crests).toHaveLength(2)
  const [lower, upper] = crests
  if (!lower || !upper) throw new Error('Rail crests are missing')
  const valley = railProfile.filter(([height]) => height > lower[0] && height < upper[0])
  expect(Math.max(...valley.map(([, offset]) => offset))).toBeGreaterThan(0.05)
  expect(railProfile[0]?.[1]).toBeGreaterThan(0.05)
  expect(railProfile.at(-1)?.[1]).toBeGreaterThan(0.05)
  expect((railProfile.at(-1)?.[0] ?? 0) - (railProfile[0]?.[0] ?? 0)).toBeCloseTo(0.35, 1)
})

test('rails are built only along guarded stretches, shaded in their recesses and stood on posts', () => {
  const world = new World({ ...defaults, landscape: 'alpine', seed: 3 })
  let guarded = 0
  let built = 0
  for (let start = 0; start < 6000; start += 120) {
    let segments = 0
    for (const side of [-1, 1])
      for (let s = start; s < start + 120; s += roadLayout.railSegmentLength)
        if (guardrailAt(world, s, side)) segments++
    const parts = guardRails(world, start, 120)
    guarded += segments
    built += parts.length
    if (!segments) expect(parts).toHaveLength(0)
    else expect(parts.length).toBeGreaterThanOrEqual(segments * 2)
    for (const part of parts) {
      const position = part.getAttribute('position')
      const color = part.getAttribute('color')
      expect(color.count).toBe(position.count)
      expect(part.getAttribute('normal').count).toBe(position.count)
      expect(part.getAttribute('uv')).toBeUndefined()
      let darkest = 1
      let brightest = 0
      for (let index = 0; index < color.count; index++) {
        darkest = Math.min(darkest, color.getX(index))
        brightest = Math.max(brightest, color.getX(index))
        expect(Number.isFinite(position.getX(index) + position.getY(index))).toBe(true)
      }
      expect(darkest).toBeGreaterThanOrEqual(1 - railLook.recessShade - 1e-6)
      expect(brightest).toBeLessThanOrEqual(1)
      part.dispose()
    }
  }
  expect(guarded).toBeGreaterThan(20)
  expect(built).toBeGreaterThanOrEqual(guarded * 2)
})

test('the rail material is weathered galvanised steel that mirrors its surroundings', () => {
  const material = guardRailMaterial({ value: null })
  expect(material.metalness).toBeGreaterThan(0.7)
  expect(material.roughness).toBeGreaterThan(0.3)
  expect(material.roughness).toBeLessThan(0.65)
  expect(material.vertexColors).toBe(true)
  expect(railLook.reflection).toBeGreaterThan(0.5)
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  for (const part of ['float railSpangle', 'float railGrime', 'float railRust'])
    expect(shader.fragmentShader).toContain(part)
  expect(shader.fragmentShader).toContain('metalnessFactor *= (1.0 - railGrime')
  expect(shader.vertexShader).toContain('railPosition = (modelMatrix * vec4(position, 1.0)).xyz;')
  expect(material.customProgramCacheKey()).toBe('galvanised-rail-spangle-grime')
  material.dispose()
})

test('sheets overlap at every post, dents bend away from the road and posts go into the ground', () => {
  const world = new World({ ...defaults, landscape: 'alpine', seed: 3 })
  const { railOffset } = world.roadway
  const span = roadLayout.railSegmentLength
  let sheets = 0
  let dents = 0
  let posts = 0
  for (let start = 0; start < 6000; start += 120)
    for (const part of guardRails(world, start, 120)) {
      const position = part.getAttribute('position')
      const places = Array.from({ length: position.count }, (_, index) => ({
        ...roadCoordinates(world, position.getX(index), start - position.getZ(index)),
        y: position.getY(index),
      }))
      const along = places.map(({ s }) => s)
      const reach = Math.max(...along) - Math.min(...along)
      const crest = railProfile.findIndex(([, offset]) => offset === 0)
      const wide = position.count / railProfile.length
      if (Number.isInteger(wide) && wide >= 2 && reach > span - 0.5) {
        sheets++
        expect(reach).toBeGreaterThan(span + railWear.lap.reach)
        const row = places.slice(crest * wide, (crest + 1) * wide)
        const deepest = Math.max(...row.map(({ distance }) => Math.abs(distance) - railOffset))
        expect(deepest).toBeLessThan(railWear.dent.deep[1] + 0.005)
        if (deepest > railWear.dent.deep[0] * 0.4) dents++
      }
      if (position.count !== 24 || reach > 0.2) continue
      posts++
      const low = places.reduce((lowest, place) => (place.y < lowest.y ? place : lowest))
      expect(low.y).toBeLessThan(
        roadLevel(low.road, low.distance, world.roadway) - railWear.sunk + 0.02,
      )
    }
  expect(sheets).toBeGreaterThan(20)
  expect(posts).toBeGreaterThan(sheets)
  expect(dents).toBeGreaterThan(0)
  expect(dents).toBeLessThan(sheets * 0.4)
})

test('sheets differ in tone and never follow a short pattern', () => {
  const tones = Array.from({ length: 200 }, (_, index) => railHash(index * 5, 1, 1))
  for (let period = 1; period < 40; period++) {
    let same = 0
    for (let index = period; index < tones.length; index++)
      if (Math.abs((tones[index] ?? 0) - (tones[index - period] ?? 0)) < 0.05) same++
    expect(same / (tones.length - period)).toBeLessThan(0.25)
  }
})

test('the turned down end of a rail always reaches into the ground', () => {
  const world = new World({ ...defaults, landscape: 'highlands', seed: 42 })
  let ends = 0
  for (let start = 0; start < 6000; start += 120)
    for (const part of guardRails(world, start, 120)) {
      const position = part.getAttribute('position')
      if (position.count !== railProfile.length * 2) continue
      const sides = [0, 1].map((column) => {
        const x = position.getX(column)
        const s = start - position.getZ(column)
        return { s, over: position.getY(column) - world.height(x, s) }
      })
      if (Math.abs((sides[0]?.s ?? 0) - (sides[1]?.s ?? 0)) > 4) continue
      ends++
      expect(Math.min(...sides.map(({ over }) => over))).toBeLessThan(0)
    }
  expect(ends).toBeGreaterThan(10)
})

test('every tile fills the same least room so the shared rail batch is not split', () => {
  const world = new World({ ...defaults, landscape: 'canyon', seed: 42 })
  let built = 0
  let padded = 0
  for (let start = 0; start < 2400; start += 120) {
    const parts = finished(guardRailSteps(world, start, 120))
    if (!parts.length) continue
    built++
    const total = (read: (part: THREE.BufferGeometry) => number) =>
      parts.reduce((sum, part) => sum + read(part), 0)
    expect(total((part) => part.getAttribute('position').count)).toBeGreaterThanOrEqual(
      railRoom.vertices,
    )
    expect(total((part) => part.index?.count ?? 0)).toBeGreaterThanOrEqual(railRoom.indices)
    const last = parts.at(-1)
    if (new Set(last?.index?.array).size !== 1) continue
    padded++
    expect(Object.keys(last?.attributes ?? {}).sort()).toEqual(
      Object.keys(parts[0]?.attributes ?? {}).sort(),
    )
  }
  expect(built).toBeGreaterThan(5)
  expect(padded).toBeGreaterThan(0)
})
