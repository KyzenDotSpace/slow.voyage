import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile, fogBank, nightFog } from './atmosphere'
import { landscapeIds } from './landscapes'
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
  expect(storm.sunlight).toBeLessThan(rain.sunlight)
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
