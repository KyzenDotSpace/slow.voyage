import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { farMaterial } from './far-probe'
import { farFragment, farSplit } from './far-shader'
import { groundSettle } from './ground'
import { groundBlocks } from './ground-blocks'
import { compiled, dressedLands, programsFor, spotsOf } from './ground-probe'
import { landscapeIds } from './landscapes'
import { moorLook } from './moor'
import { moorFar, moorGround } from './moor-surface'
import { chooseBlocks } from './shader-choice'
import { defaults } from './world'

beforeAll(() => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

const seasons = ['summer', 'autumn', 'winter'] as const
const own = /\bmoor[A-Z]/

test('the ground text of every other landscape stays letter for letter the shared one', () => {
  for (const landscape of landscapeIds)
    for (const season of seasons)
      for (const software of [false, true]) {
        const settings = { ...defaults, landscape, season }
        const { shader } = compiled(settings, software)
        const { shader: shared, material } = compiled(settings, software, undefined, true)
        chooseBlocks(shared, groundBlocks(landscape, software, season))
        const moor = landscape === 'highlands' && season !== 'winter'
        const place = [landscape, season]
        if (landscape === 'highlands' || !dressedLands.includes(landscape))
          expect([...place, shader.fragmentShader === shared.fragmentShader]).toEqual([
            ...place,
            !moor,
          ])
        expect([...place, own.test(shader.fragmentShader)]).toEqual([...place, moor])
        expect(own.test(material.customProgramCacheKey())).toBe(false)
        expect(own.test(shader.vertexShader)).toBe(false)
      }
})

test('only the far ground of the bare highlands wears the moor', () => {
  for (const landscape of landscapeIds)
    for (const season of seasons) {
      const made = farMaterial({ ...defaults, landscape, season })
      if (!made) continue
      const text = farFragment(THREE.ShaderLib.standard.fragmentShader, made.traits)
      const place = [landscape, season]
      expect([...place, own.test(text)]).toEqual([
        ...place,
        landscape === 'highlands' && season !== 'winter',
      ])
    }
})

test('summer and autumn moor share a program and winter keeps its own', () => {
  const [summer, autumn, winter] = seasons.map((season) => compiled({ ...defaults, season }))
  expect(summer?.shader.fragmentShader).toBe(autumn?.shader.fragmentShader)
  expect(summer?.material.customProgramCacheKey()).toBe(autumn?.material.customProgramCacheKey())
  expect(summer?.material.customProgramCacheKey()).not.toBe(
    winter?.material.customProgramCacheKey(),
  )
})

test('no pixel of the moor reads more textures than the shared ground does', () => {
  const shared = programsFor('highlands', false, 'summer', true)
  const dressed = programsFor('highlands')
  for (const season of ['summer', 'autumn'] as const)
    for (const name of ['meadow', 'verge', 'cut', 'rock', 'cliff', 'grove'] as const) {
      const settings = { ...defaults, season }
      for (const reach of [10, 22, 45, 70, 140, 230, 400]) {
        const reads = [false, true].map((own) =>
          spotsOf(settings, name, 6, [reach], {}, !own).reduce(
            (sum, spot) => sum + (own ? dressed : shared).near.quad(spot.own).total,
            0,
          ),
        )
        const [before = 0, after = 0] = reads
        expect([name, reach, after <= before]).toEqual([name, reach, true])
      }
    }
})

test('the moor weighs at most three percent more sums than the shared ground', () => {
  const shared = programsFor('highlands', false, 'summer', true)
  const dressed = programsFor('highlands')
  for (const name of ['meadow', 'verge', 'cut', 'rock', 'cliff', 'shore', 'grove'] as const)
    for (const reach of [10, 45, 140, 400]) {
      const [before = 0, after = 0] = [false, true].map((own) =>
        spotsOf(defaults, name, 12, [reach], {}, !own).reduce(
          (sum, spot) => sum + (own ? dressed : shared).near.quad(spot.own).weight,
          0,
        ),
      )
      expect(before).toBeGreaterThan(12000)
      expect([name, reach, after <= before * 1.03]).toEqual([name, reach, true])
    }
})

test('green on a steep face comes in with the steepness instead of starting at a hard edge', () => {
  const { main } = programsFor('highlands')
  const shared = programsFor('highlands', false, 'summer', true).main
  const growth = /, sheerGreen( \* smoothstep\(0\.0, [\d.]+, sheerFace\) \* smoothstep\(.*\))?\);/
  expect(growth.exec(shared)?.[1]).toBeUndefined()
  expect(growth.exec(main)?.[1]).toBeDefined()
})

test('tussocks fade out before the far grain ends', () => {
  const { main } = programsFor('highlands')
  const read = main
    .split('\n')
    .find((line) => line.includes('moorRag = 0.6129 + (fieldDetailKept('))
  expect(read).toContain(' - 0.6129) * fieldFar * ')
  expect(main).toContain(
    'float fieldFar = smoothstep(30.0, 90.0, fieldReach) * (1.0 - smoothstep(260.0, 520.0, fieldReach));',
  )
})

test('the means the moor falls back to are the means of the ground', () => {
  expect(moorLook.mean).toBe(groundSettle.detailMean)
  expect(moorLook.grain).toBe(farSplit.grain)
})

test('the moor refuses a ground text it does not fit', () => {
  expect(() => moorGround({ fragmentShader: 'void main() {}' })).toThrow('The moor has no')
  expect(() => moorFar('void main() {}')).toThrow('The moor has no')
})
