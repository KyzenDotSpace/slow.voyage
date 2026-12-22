import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile, fogBank, nightFog } from './atmosphere'
import { dropLight } from './grime'
import { landscapeIds } from './landscapes'
import { Precipitation, rainBeam } from './precipitation'
import { ScenicSky, skyChunk, skyUniforms } from './sky'
import { defaults, type Settings } from './world'

const weathers = ['clear', 'overcast', 'rain', 'storm', 'fog'] as const

function profile(patch: Partial<Settings>) {
  return atmosphereProfile({ ...defaults, ...patch })
}

function brightness(hex: string) {
  const color = new THREE.Color(hex)
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b
}

test('thick cloud and fog hide the sun and moon, clear skies do not', () => {
  for (const daylight of ['day', 'dusk', 'night'] as const) {
    expect(profile({ daylight, weather: 'clear' }).veil).toBe(0)
    for (const weather of ['rain', 'storm', 'fog'] as const)
      expect(profile({ daylight, weather }).veil).toBe(1)
    expect(profile({ daylight, weather: 'overcast' }).veil).toBeGreaterThanOrEqual(0.9)
  }
  for (const daylight of ['day', 'dusk', 'night'] as const)
    for (const weather of ['rain', 'storm', 'fog'] as const)
      expect(profile({ daylight, weather }).sunlight).toBe(0)
  expect(profile({ weather: 'overcast' }).sunlight).toBeLessThan(
    profile({ weather: 'clear' }).sunlight * 0.1,
  )
  expect(skyChunk).toContain('disc *= 1.0 - skyVeil')
  expect(skyChunk).toContain('shown * (1.0 - skyVeil)')
})

test('the sky passes the veil on and thick fog shrouds the whole dome', () => {
  const sky = new ScenicSky()
  sky.setAppearance(profile({ weather: 'rain' }))
  expect(skyUniforms.skyVeil.value).toBe(1)
  expect(skyUniforms.skyShroud.value).toBe(0)
  sky.setAppearance(profile({ weather: 'fog', daylight: 'night' }))
  expect(skyUniforms.skyShroud.value).toBe(1)
  sky.setAppearance(profile({ weather: 'clear' }))
  expect(skyUniforms.skyVeil.value).toBe(0)
  expect(skyUniforms.skyShroud.value).toBe(0)
})

test('a rainy or stormy day keeps a daytime sky well above night', () => {
  const clear = brightness(profile({ weather: 'clear' }).horizon)
  const night = brightness(profile({ weather: 'clear', daylight: 'night' }).horizon)
  for (const weather of weathers) {
    const shown = brightness(profile({ weather }).horizon)
    expect(shown).toBeGreaterThan(clear * 0.2)
    expect(shown).toBeGreaterThan(night * 4)
  }
  const rain = profile({ weather: 'rain' })
  const storm = profile({ weather: 'storm' })
  expect(brightness(storm.horizon)).toBeLessThan(brightness(rain.horizon))
  expect(storm.fill).toBeLessThan(rain.fill)
  expect(rain.exposure).toBe(profile({ weather: 'clear' }).exposure)
})

test('night fog glows a dim grey instead of vanishing into the dark', () => {
  const fog = profile({ weather: 'fog', daylight: 'night' })
  const clear = profile({ weather: 'clear', daylight: 'night' })
  expect(atmosphereProfile({ daylight: 'night', weather: 'fog', season: 'summer' }).horizon).toBe(
    nightFog,
  )
  expect(brightness(fog.horizon)).toBeGreaterThan(brightness(clear.horizon))
  const grey = new THREE.Color(nightFog)
  expect(Math.abs(grey.b - grey.r)).toBeLessThan(0.03)
})

test('fog weather stays a fog bank even in landscapes with crystal clear air', () => {
  for (const landscape of landscapeIds)
    for (const daylight of ['day', 'dusk', 'night'] as const) {
      const fog = profile({ landscape, daylight, weather: 'fog' })
      expect(fog.fog).toBeGreaterThanOrEqual(fogBank)
      expect(fog.shroud).toBe(1)
      expect(profile({ landscape, daylight, weather: 'rain' }).shroud).toBe(0)
    }
})

test('fog cuts sight to a couple of hundred metres but leaves the near road readable', () => {
  const left = (density: number, metres: number) => Math.exp(-((density * metres) ** 2))
  expect(left(fogBank, 40)).toBeGreaterThan(0.85)
  expect(left(fogBank, 100)).toBeGreaterThan(0.3)
  expect(left(fogBank, 100)).toBeLessThan(0.7)
  for (const landscape of landscapeIds)
    expect(left(profile({ landscape, daylight: 'day', weather: 'fog' }).fog, 250)).toBeLessThan(
      0.05,
    )
})

test('rain and snow catch the headlamps where they cross the beam', () => {
  const scene = new THREE.Scene()
  const weather = new Precipitation(scene, true)
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: THREE.ShaderLib.basic.vertexShader,
    fragmentShader: THREE.ShaderLib.basic.fragmentShader,
  }
  weather.rain.material.onBeforeCompile(shader as never, null as never)
  expect(shader.vertexShader).toContain('rainLit = rainBeamAt(rainCentre)')
  expect(shader.fragmentShader).toContain('rainLit')
  expect(shader.uniforms.rainLampLevel).toBe(weather.lampLevel)
  weather.light(new THREE.Vector3(0, 0.7, 0), new THREE.Vector3(0, 0, -3), 1)
  expect(weather.lampAim.value.length()).toBeCloseTo(1, 6)
  expect(weather.lampLevel.value).toBe(1)
  expect(rainBeam.inner).toBeGreaterThan(rainBeam.outer)
  weather.dispose()
})

test('windscreen drops stay clear glass at night instead of dark blots', () => {
  expect(dropLight.night).toBeLessThan(0.25)
  expect(dropLight.full).toBeGreaterThan(1)
})
