import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile, fillColor, sunDirection, sunElevation } from './atmosphere'
import { airChunk, airLook } from './cinema'
import { goldenAmount, goldenChunk, goldenLook } from './grade'
import { shadowSoftness } from './graphics'
import { backlightTurf, gradeTurf, turfUniforms } from './grass'
import { landscapeIds } from './landscapes'
import { lowSunGlow, stockTurf } from './leafage'
import { glareFacing, lensLook, sunOnScreen } from './lens'
import { skyChunk } from './sky'
import { deckChunk, deckLook } from './valley-deck'
import { defaults } from './world'

const sunset = (landscape: (typeof landscapeIds)[number]) =>
  atmosphereProfile({ ...defaults, landscape, daylight: 'sunset', weather: 'clear' })

test('the low sun is warm but not orange, over a sky that is warm at the horizon and blue overhead', () => {
  for (const landscape of landscapeIds) {
    const profile = sunset(landscape)
    const sun = new THREE.Color(profile.sun)
    const sky = new THREE.Color(profile.sky)
    expect(sun.r).toBeGreaterThan(sun.g)
    expect(sun.g).toBeGreaterThan(sun.b)
    expect(sun.g / sun.r).toBeGreaterThan(0.45)
    expect(sky.b).toBeGreaterThan(sky.r * 1.8)
    if (landscape === 'highlands') continue
    const horizon = new THREE.Color(profile.horizon)
    expect(horizon.r).toBeGreaterThan(horizon.b)
  }
})

test('shade at golden hour is lit blue by the sky, whatever the landscape', () => {
  const tone = new THREE.Color()
  for (const landscape of landscapeIds) {
    const profile = sunset(landscape)
    fillColor(tone, profile.skyFill)
    expect(tone.b).toBeGreaterThan(tone.r * 1.1)
    expect(profile.fill).toBeGreaterThan(0.6)
    expect(profile.sunlight * sunElevation(profile.sunHeight)).toBeLessThan(profile.fill * 1.6)
  }
})

test('shadows spread softer as the sun sinks and stay crisp from noon', () => {
  expect(shadowSoftness(sunElevation(110))).toBe(1)
  expect(shadowSoftness(sunElevation(24))).toBeGreaterThan(1.3)
  let last = 1
  for (let height = 110; height >= 10; height -= 5) {
    const soft = shadowSoftness(sunElevation(height))
    expect(soft).toBeGreaterThanOrEqual(last)
    last = soft
  }
})

test('sun glare is strongest when the camera looks straight at the sun and eases as it turns away', () => {
  expect(glareFacing(1)).toBe(1)
  expect(glareFacing(0)).toBe(lensLook.facing.edge)
  let last = 0
  for (let cosine = 0; cosine <= 1; cosine += 0.02) {
    expect(glareFacing(cosine)).toBeGreaterThanOrEqual(last)
    last = glareFacing(cosine)
  }
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100)
  camera.updateMatrixWorld()
  const ahead = sunOnScreen(new THREE.Vector3(), camera, new THREE.Vector3(0, 0, -1)).z
  const aside = sunOnScreen(
    new THREE.Vector3(),
    camera,
    new THREE.Vector3(0.6, 0, -0.8).normalize(),
  ).z
  expect(ahead).toBe(1)
  expect(aside).toBeGreaterThan(0)
  expect(aside).toBeLessThan(ahead)
})

test('leaves and grass glow with the sun behind them at golden hour and rest at noon', () => {
  const turf = turfUniforms()
  gradeTurf(turf, null)
  backlightTurf(turf, goldenAmount(sunElevation(110), 0, 1))
  expect(turf.turfLook.value.z).toBe(stockTurf.through)
  backlightTurf(turf, goldenAmount(sunElevation(24), 0, 1))
  expect(turf.turfLook.value.z).toBeCloseTo(stockTurf.through * (1 + lowSunGlow.turf), 3)
  backlightTurf(turf, 0)
  expect(turf.turfLook.value.z).toBe(stockTurf.through)
})

test('bright skies and paint roll off to a warm white instead of clipping orange', () => {
  const [red, green, blue] = goldenLook.rollTint
  expect(red).toBeGreaterThan(green)
  expect(green).toBeGreaterThan(blue)
  expect(blue).toBeGreaterThan(0.85)
  expect(goldenLook.roll[0]).toBeGreaterThan(goldenLook.low[1])
  expect(goldenChunk).toContain('smoothstep(')
  expect(goldenChunk).toContain('roll)')
})

test('sky and haze cool away from a low sun in both the sky and the air', () => {
  expect(airLook.antisolar).toBeGreaterThan(0)
  expect(airLook.antisolar).toBeLessThanOrEqual(1)
  expect(airChunk).toContain('mix(hazeColor, skyTop, cool)')
  expect(skyChunk).toContain('away')
})

test('far ridges stand darker than the bright sky around a low sun, and near haze is left alone', () => {
  const { shade, near, far } = airLook.sunward
  expect(shade).toBeGreaterThan(0.3)
  expect(shade).toBeLessThan(1)
  expect(near).toBeGreaterThanOrEqual(300)
  expect(far).toBeGreaterThan(near)
  expect(airChunk).toContain('behind *= 1.0 - sunward * sunward * airLow()')
})

test('dawn and sunset share a warm sun, a blue sky and open shade', () => {
  for (const daylight of ['dawn', 'sunset'] as const)
    for (const landscape of landscapeIds) {
      const profile = atmosphereProfile({ ...defaults, landscape, daylight, weather: 'clear' })
      const sun = new THREE.Color(profile.sun)
      const sky = new THREE.Color(profile.sky)
      expect(sun.b / sun.r).toBeGreaterThan(0.15)
      expect(sun.b / sun.r).toBeLessThan(0.5)
      expect(sky.b).toBeGreaterThan(sky.r * 1.8)
      expect(sky.g).toBeGreaterThan(sky.r * 1.2)
      expect(profile.fill).toBeGreaterThan(0.7)
    }
})

test('noon, dusk and covered skies keep their own exposure and shade', () => {
  const lit = (daylight: 'dawn' | 'day' | 'sunset' | 'dusk', weather: 'clear' | 'rain') =>
    atmosphereProfile({ ...defaults, landscape: 'jungle', daylight, weather })
  expect(lit('sunset', 'rain').exposure).toBe(1.08)
  expect(lit('dawn', 'rain').exposure).toBe(1.05)
  expect(lit('sunset', 'clear').exposure).toBeGreaterThan(lit('sunset', 'rain').exposure)
  expect([lit('day', 'clear').golden, lit('dusk', 'clear').golden]).toEqual([0, 0])
  expect([lit('dawn', 'clear').golden, lit('sunset', 'clear').golden]).toEqual([1, 1])
  const dusk = new THREE.Color(lit('dusk', 'clear').skyFill)
  const sunset = new THREE.Color(lit('sunset', 'clear').skyFill)
  expect(sunset.b / sunset.r).toBeGreaterThan(dusk.b / dusk.r)
})

test('valley mist keeps warm crests and blue folds at golden hour, and its own look at dusk and noon', () => {
  const height = (daylight: 'dawn' | 'day' | 'sunset' | 'dusk') =>
    sunDirection(
      atmosphereProfile({ ...defaults, landscape: 'alpine', daylight, weather: 'clear' }).sunHeight,
    ).y
  const { rise, fold, crest, blue } = deckLook.golden
  for (const daylight of ['dawn', 'sunset'] as const) {
    expect(height(daylight)).toBeGreaterThan(rise[1])
    expect(height(daylight)).toBeLessThan(rise[2])
  }
  expect(height('dusk')).toBeLessThan(rise[0])
  expect(height('day')).toBeGreaterThan(rise[3])
  expect(fold).toBeLessThan(crest * 0.7)
  expect(crest).toBeLessThan(0.8)
  expect(blue).toBeGreaterThan(0)
  expect(deckChunk).toContain('return mix(glow, folded, golden);')
  expect(deckChunk).not.toContain('#define')
})
