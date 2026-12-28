import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile } from './atmosphere'
import { fjordWater } from './fjord-water'
import { landscapeIds } from './landscapes'
import { resolved, shaderWeight } from './shader-weight'
import { seaText, Water } from './water'
import { defaults } from './world'

test('only the fjord has a sea text of its own, on the open water and on the shore sheet', () => {
  const water = new Water(new THREE.Scene())
  const shared = water.mesh.material.fragmentShader
  for (const landscape of [...landscapeIds, ...[...landscapeIds].reverse()]) {
    const before = water.mesh.material.fragmentShader
    const versions = [water.mesh.material.version, water.film.material.version]
    water.setAppearance(
      { landscape, season: 'summer' },
      atmosphereProfile({ ...defaults, landscape }),
    )
    const text = water.mesh.material.fragmentShader
    expect(water.film.material.fragmentShader).toBe(text)
    expect(text).toBe(seaText(landscape))
    expect([landscape, text === shared]).toEqual([landscape, landscape !== 'fjord'])
    const step = text === before ? 0 : 1
    expect([water.mesh.material.version, water.film.material.version]).toEqual(
      versions.map((version) => version + step),
    )
  }
  water.dispose()
})

test('the sea of the fjord costs at most three percent more sums and no more reads', () => {
  const [shared, own] = [seaText('alpine'), seaText('fjord')].map((text) =>
    shaderWeight(resolved(text, {})),
  )
  if (!shared || !own) throw new Error('No weight')
  if (process.env.SHOW) console.log(shared, own)
  expect(shared.sums).toBeGreaterThan(200)
  expect(own.sums).toBeLessThanOrEqual(shared.sums * 1.03)
  expect(own.reads).toBeLessThanOrEqual(shared.reads)
  expect(own.samplers).toBeLessThanOrEqual(shared.samplers)
})

test('the fjord refuses a sea text it does not fit', () => {
  expect(() => fjordWater('void main() {}')).toThrow('The fjord sea has no single place')
})
