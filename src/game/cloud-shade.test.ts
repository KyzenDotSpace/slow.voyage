import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile } from './atmosphere'
import {
  cloudCover,
  cloudLayout,
  cloudShade,
  cloudShadeLevel,
  driftClouds,
  setCloudSky,
  shadeClouds,
} from './cloud-shade'
import { defaults } from './world'

test('cloud shadows only fall in clear daylight', () => {
  expect(cloudShadeLevel('clear', { night: 0, clouds: 0.5 })).toBeGreaterThan(0.4)
  expect(cloudShadeLevel('clear', { night: 1, clouds: 0.5 })).toBe(0)
  for (const weather of ['overcast', 'rain', 'storm', 'fog'] as const)
    expect(cloudShadeLevel(weather, { night: 0, clouds: 0.5 })).toBe(0)
})

test('more cloud in the sky lowers the cover threshold', () => {
  expect(cloudCover(1)).toBeLessThan(cloudCover(0))
  expect(cloudCover(0)).toBeLessThanOrEqual(1)
})

test('the sun dims under passing clouds in every lit material, once', () => {
  shadeClouds()
  shadeClouds()
  const chunk = THREE.ShaderChunk.lights_fragment_begin
  expect(chunk.split('cloudLight').length).toBe(2)
  expect(THREE.ShaderChunk.lights_pars_begin.split('float cloudLight').length).toBe(2)
  expect(THREE.ShaderLib.standard.uniforms.cloudShade).toBe(cloudShade)
  expect(THREE.ShaderLib.lambert.uniforms.cloudShade).toBe(cloudShade)
  const uniforms = THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms)
  expect(uniforms.cloudShade?.value).toBe(cloudShade.value)
})

test('clouds drift continuously and stay bounded', () => {
  driftClouds(10, 3)
  const early = Array.from(cloudShade.value.slice(2, 4))
  driftClouds(10.5, 3)
  const later = Array.from(cloudShade.value.slice(2, 4))
  expect((later[0] ?? 0) - (early[0] ?? 0)).toBeCloseTo(cloudLayout.wind[0] * 0.5, 3)
  driftClouds(1e7, 3)
  expect(cloudShade.value[2]).toBeLessThan((cloudLayout.cells[0] ?? 0) * cloudLayout.period)
})

test('the sky sets the strength from weather and time of day', () => {
  const day = atmosphereProfile({ ...defaults, daylight: 'day', weather: 'clear' })
  setCloudSky('clear', day)
  expect(cloudShade.value[0]).toBeGreaterThan(0)
  setCloudSky('overcast', atmosphereProfile({ ...defaults, daylight: 'day', weather: 'overcast' }))
  expect(cloudShade.value[0]).toBe(0)
  setCloudSky('clear', atmosphereProfile({ ...defaults, daylight: 'night', weather: 'clear' }))
  expect(cloudShade.value[0]).toBe(0)
})
