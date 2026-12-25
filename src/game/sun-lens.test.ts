import { expect, test } from 'bun:test'
import { atmosphereProfile, sunDirection } from './atmosphere'
import { cinemaLook } from './cinema'
import { goldenAmount, goldenChunk, goldenLook } from './grade'
import { lensChunk, lensLook } from './lens'
import { drySheen } from './road-surface'
import { expose, shutterLook, shutterUniforms, smearGain, speedSmear } from './shutter'
import { waterGlitter } from './water'

const kmh = (value: number) => value / 3.6

test('speed smear is off when parked, below town speeds and whenever the shutter is shut', () => {
  expect(speedSmear(0, 0.6)).toBe(0)
  expect(speedSmear(kmh(50), 0.6)).toBe(0)
  expect(speedSmear(kmh(300), 0)).toBe(0)
  expect(speedSmear(-kmh(300), 0)).toBe(0)
})

test('speed smear grows steadily with speed and is full on a fast run, forwards or backwards', () => {
  let last = 0
  for (let value = 0; value <= 320; value += 10) {
    const amount = speedSmear(kmh(value), 0.5)
    expect(amount).toBeGreaterThanOrEqual(last)
    expect(amount).toBeLessThanOrEqual(1)
    last = amount
  }
  expect(speedSmear(kmh(230), 0.5)).toBe(1)
  expect(speedSmear(-kmh(230), 0.5)).toBe(1)
  expect(speedSmear(kmh(140), 0.5)).toBeGreaterThan(0.3)
  expect(speedSmear(kmh(140), 0.5)).toBeLessThan(0.8)
})

test('at speed the middle of the picture stays sharp while its edges streak further', () => {
  expect(smearGain(0, 0)).toBe(1)
  expect(smearGain(1, 0)).toBe(1)
  expect(smearGain(0, 1)).toBeCloseTo(shutterLook.centre, 6)
  expect(smearGain(1, 1)).toBeCloseTo(1 + shutterLook.boost, 6)
  expect(smearGain(0, 1)).toBeLessThan(0.5)
  for (let rim = 0; rim < 1; rim += 0.1)
    expect(smearGain(rim + 0.1, 1)).toBeGreaterThan(smearGain(rim, 1))
  expect(cinemaLook.rushReach * smearGain(1, 1)).toBeLessThanOrEqual(0.1)
})

test('both pipelines read the speed smear from a uniform and weight it by distance from the centre', () => {
  expect(shutterUniforms).toContain('uniform float rushEdge;')
  for (const source of [
    expose('source', 'sight', 'depthValue'),
    expose('inputBuffer', 'uv', 'depth'),
  ]) {
    expect(source).toContain('rushEdge')
    expect(source).toContain('vec2(aspect, 1.0)')
    expect(source).toContain('rushReach * max(gain, 1.0)')
  }
})

test('the golden grade is full at sunset and dawn, faint at dusk and off at noon, at night and under cloud', () => {
  const at = (daylight: 'dawn' | 'day' | 'sunset' | 'dusk' | 'night', weather = 'clear') => {
    const profile = atmosphereProfile({
      daylight,
      weather: weather as 'clear',
      season: 'summer',
    })
    return goldenAmount(sunDirection(profile.sunHeight).y, profile.veil, 1 - profile.dim)
  }
  expect(at('sunset')).toBeCloseTo(1, 3)
  expect(at('dawn')).toBeGreaterThan(0.8)
  expect(at('dusk')).toBeGreaterThan(0)
  expect(at('dusk')).toBeLessThan(0.5)
  expect(at('day')).toBe(0)
  expect(at('night')).toBe(0)
  expect(at('sunset', 'rain')).toBe(0)
  expect(at('sunset', 'overcast')).toBeLessThan(0.15)
})

test('the golden grade warms highlights, cools shadows and slightly calms colour', () => {
  expect(goldenLook.warm[0]).toBeGreaterThan(0)
  expect(goldenLook.warm[2]).toBeLessThan(0)
  expect(goldenLook.cool[2]).toBeGreaterThan(0)
  expect(goldenLook.cool[0]).toBeLessThan(0)
  expect(goldenLook.calm).toBeGreaterThan(0)
  expect(goldenLook.calm).toBeLessThan(0.15)
  expect(goldenChunk).toContain('vec3 goldenTone(vec3 shown, float golden)')
  expect(goldenChunk).toContain('if (golden <= 0.0) return shown;')
})

test('sun glare blooms wide and soft around the sun and only while the sun itself is seen', () => {
  const { core, coreReach, haze, hazeReach, veil, veilReach, warmth } = lensLook.glare
  expect(coreReach).toBeLessThan(hazeReach)
  expect(hazeReach).toBeLessThan(veilReach)
  expect(core).toBeGreaterThan(haze)
  expect(haze).toBeGreaterThan(veil)
  expect(veil).toBeGreaterThan(0)
  expect(warmth[0]).toBeGreaterThanOrEqual(warmth[1])
  expect(warmth[1]).toBeGreaterThan(warmth[2])
  expect(lensChunk).toContain('vec3 sunGlare(vec2 uv)')
  expect(lensChunk).toContain('sunGlare(uv) * glareColor) * shown;')
  expect(lensLook.glare.chroma).toBeGreaterThan(0)
  expect(lensLook.glare.chroma).toBeLessThan(1)
  expect(lensChunk.indexOf('if (shown <= 0.0) return vec3(0.0);')).toBeLessThan(
    lensChunk.indexOf('sunGlare(uv) * glareColor'),
  )
})

test('sea glitter sparkles up close and widens into a softer path in the distance', () => {
  expect(waterGlitter.slope).toBeGreaterThan(1)
  expect(waterGlitter.broad).toBeLessThan(waterGlitter.sharp)
  expect(waterGlitter.far[0]).toBeLessThan(waterGlitter.far[1])
  expect(waterGlitter.pathPower).toBeLessThan(waterGlitter.broad)
})

test('dry asphalt shines toward a low sun and keeps less of that sheen when wet', () => {
  expect(drySheen.gain).toBeGreaterThan(0)
  expect(drySheen.gain).toBeLessThan(0.5)
  expect(drySheen.power).toBeGreaterThan(4)
  expect(drySheen.wetKeep).toBeGreaterThan(0)
  expect(drySheen.wetKeep).toBeLessThan(1)
})
