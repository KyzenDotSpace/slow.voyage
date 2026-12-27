import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { desertFar, desertGround, dryTinted } from './desert-surface'
import { peakLooks } from './far-peaks'
import { farFragment } from './far-shader'
import { compiled, programsFor, spotsOf } from './ground-probe'
import { landscapeIds } from './landscapes'
import { defaults, type Season } from './world'

beforeAll(() => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

const seasons: Season[] = ['summer', 'autumn', 'winter']
const own = /dune[A-Z]|desert[A-Z]/

test('the text of every other landscape stays letter for letter the same', () => {
  for (const landscape of landscapeIds)
    for (const software of [false, true]) {
      const settings = { ...defaults, landscape }
      const { shader } = compiled(settings, software)
      const { shader: shared } = compiled(settings, software, undefined, false, true)
      const same = shader.fragmentShader === shared.fragmentShader
      expect([landscape, same]).toEqual([landscape, landscape !== 'desert'])
      expect(shader.vertexShader === shared.vertexShader || landscape === 'desert').toBe(true)
      expect(own.test(shader.fragmentShader)).toBe(landscape === 'desert')
    }
})

test('only the far ground of the desert is dressed', () => {
  for (const landscape of landscapeIds) {
    const look = peakLooks[landscape]
    if (!look) continue
    const text = farFragment(THREE.ShaderLib.standard.fragmentShader, {
      look,
      snowy: false,
      wooded: false,
      sheer: 2,
      crags: false,
      sanded: landscape === 'desert',
      patched: true,
      mountains: true,
    })
    expect([landscape, own.test(text)]).toEqual([landscape, landscape === 'desert'])
  }
})

test('a pixel of the desert reads no more textures than the shared ground does', () => {
  const shared = programsFor('desert')
  const dressed = programsFor('desert', false, true)
  for (const season of seasons)
    for (const name of ['meadow', 'verge', 'cut', 'rock', 'cliff'] as const) {
      const settings = { ...defaults, landscape: 'desert' as const, season }
      let [before, after] = [0, 0]
      for (const reach of [10, 22, 45, 70, 140, 230, 400])
        for (const own of [false, true])
          for (const spot of spotsOf(settings, name, 8, [reach], {}, own))
            if (own) after += dressed.near.quad(spot.own).total
            else before += shared.near.quad(spot.own).total
      expect([name, after <= before]).toEqual([name, true])
    }
})

test('the open desert floor carries no green, only sand, stone and pale crust', () => {
  const lean = (dressed: boolean) => {
    const { near } = programsFor('desert', false, dressed)
    const settings = { ...defaults, landscape: 'desert' as const }
    return spotsOf(settings, 'meadow', 60, [20, 60, 120, 200], {}, dressed).map((spot) => {
      const [red = 0, green = 0] = near.quad(spot.own).values.diffuseColor as number[]
      return green / red
    })
  }
  const [shared, dressed] = [lean(false), lean(true)]
  expect(Math.max(...shared)).toBeGreaterThan(1)
  expect(Math.max(...dressed)).toBeLessThan(1)
})

test('green tints become dry ones and every other colour stays', () => {
  expect(dryTinted('vec3(0.84, 0.9, 0.8)')).not.toBe('vec3(0.84, 0.9, 0.8)')
  expect(dryTinted('vec3(0.8700, 0.9300, 0.9000)')).not.toBe('vec3(0.8700, 0.9300, 0.9000)')
  expect(dryTinted('vec3(0.231, 0.147, 0.084)')).toBe('vec3(0.231, 0.147, 0.084)')
})

test('the desert refuses a ground text it does not fit', () => {
  expect(() => desertGround({ fragmentShader: 'void main() {}' })).toThrow('The desert has no')
  expect(() => desertFar('void main() {}')).toThrow('The desert has no')
})
