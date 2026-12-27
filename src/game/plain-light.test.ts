import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { plainLight, plainScatter, plainSky, plainSwaps, plainUnused } from './plain-light'
import { resolved } from './shader-weight'

test('ground and road work out the scatter and the highlight of a plain surface once', () => {
  const physical = THREE.ShaderChunk.lights_physical_pars_fragment
  for (const [from] of plainSwaps) expect(physical.split(from).length, from).toBe(2)
  const plain = plainScatter(physical)
  expect(plain).not.toContain('computeMultiscattering( material.dfg')
  expect(plain.split('plainScattering( material );').length).toBe(2)
  const direct = plain.slice(
    plain.indexOf('void RE_Direct_Physical('),
    plain.indexOf('void RE_IndirectDiffuse_Physical('),
  )
  expect(direct).not.toContain('BRDF_GGX( directLight.direction, geometryViewDir')
  expect(direct.split('float dotVH').length).toBe(2)
  expect(direct.split('vec3 halfDir').length).toBe(2)
  expect(plainScatter(plain)).toBe(plain)
})

test('a fully rough surface shares its sky reading and nothing else changes for other materials', () => {
  const physical = THREE.ShaderChunk.lights_physical_pars_fragment
  const maps = THREE.ShaderChunk.lights_fragment_maps
  expect(plainSky(maps)).toContain('material.roughness < 1.0 ? getIBLRadiance(')
  const lit = plainLight(THREE.ShaderLib.standard.fragmentShader)
  expect(lit).toContain('const float metalnessFactor = 0.0;')
  expect(lit).toContain('#include <plain_physical_pars>')
  expect(lit).toContain('#include <plain_light_maps>')
  expect(THREE.ShaderChunk).toHaveProperty('plain_physical_pars', plainScatter(physical))
  expect(THREE.ShaderChunk.lights_physical_pars_fragment).toBe(physical)
  expect(THREE.ShaderChunk.lights_fragment_maps).toBe(maps)
})

test('functions that a plain surface never calls are left out whole', () => {
  const physical = THREE.ShaderChunk.lights_physical_pars_fragment
  const text = resolved(plainScatter(physical), { STANDARD: '' })
  expect(text.split('{').length).toBe(text.split('}').length)
  for (const name of plainUnused) {
    expect(physical).toMatch(new RegExp(`^(?:float|vec[23]) ${name}\\(`, 'm'))
    expect(text).not.toMatch(new RegExp(`\\b${name}\\b`))
  }
  for (const kept of ['V_GGX_SmithCorrelated', 'D_GGX', 'plainScattering'])
    expect(text).toContain(`${kept}(`)
})
