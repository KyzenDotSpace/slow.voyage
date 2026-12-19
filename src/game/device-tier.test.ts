import { expect, test } from 'bun:test'
import {
  benchmarkCpu,
  type DeviceTraits,
  deviceCeiling,
  deviceKey,
  lowerRememberedTier,
  markQualityChosen,
  playerChoseQuality,
  recallTier,
  startingTier,
  strongDesktop,
  tierForScore,
  tierPlan,
  weakerTier,
} from './device-tier'

const desktop: DeviceTraits = {
  renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)',
  memory: 8,
  cores: 10,
  ratio: 2,
  pixels: 1512 * 982,
  mobile: false,
}

function memoryStore() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
}

test('a capable desktop may reach ultra', () => {
  expect(deviceCeiling(desktop)).toBe('ultra')
  expect(
    deviceCeiling({ ...desktop, renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)' }),
  ).toBe('ultra')
})

test('software renderers, weak graphics and tiny memory start on low', () => {
  expect(deviceCeiling({ ...desktop, renderer: 'ANGLE (Google, SwiftShader Device)' })).toBe('low')
  expect(deviceCeiling({ ...desktop, renderer: 'Mali-G52 MC2' })).toBe('low')
  expect(deviceCeiling({ ...desktop, renderer: 'Adreno (TM) 506' })).toBe('low')
  expect(
    deviceCeiling({ ...desktop, renderer: 'ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11)' }),
  ).toBe('low')
  expect(deviceCeiling({ ...desktop, memory: 2 })).toBe('low')
  expect(deviceCeiling({ ...desktop, cores: 2 })).toBe('low')
})

test('phones, four core machines and huge screens stop at high', () => {
  expect(deviceCeiling({ ...desktop, renderer: 'Apple GPU', mobile: true })).toBe('high')
  expect(deviceCeiling({ ...desktop, renderer: 'Adreno (TM) 740', mobile: true })).toBe('high')
  expect(deviceCeiling({ ...desktop, cores: 4 })).toBe('high')
  expect(deviceCeiling({ ...desktop, memory: 4 })).toBe('high')
  expect(
    deviceCeiling({
      ...desktop,
      renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)',
      pixels: 3840 * 2160,
    }),
  ).toBe('high')
})

test('the warm-up score decides within the device ceiling', () => {
  expect(tierForScore(15, 'ultra')).toBe('ultra')
  expect(tierForScore(6, 'ultra')).toBe('high')
  expect(tierForScore(2.2, 'ultra')).toBe('low')
  expect(tierForScore(15, 'high')).toBe('high')
  expect(tierForScore(15, 'low')).toBe('low')
  expect(tierForScore(6, 'ultra', true)).toBe('ultra')
  expect(tierForScore(2.2, 'ultra', true)).toBe('low')
  expect(strongDesktop(desktop)).toBe(true)
  expect(strongDesktop({ ...desktop, mobile: true })).toBe(false)
  expect(
    strongDesktop({ ...desktop, renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)' }),
  ).toBe(false)
  expect(weakerTier('ultra')).toBe('high')
  expect(weakerTier('low')).toBe('low')
})

test('the warm-up benchmark stays well under the loading budget', () => {
  let clock = 0
  const slowest = benchmarkCpu(() => {
    clock += 40
    return clock
  })
  expect(clock).toBeLessThanOrEqual(tierPlan.benchmarkCap + 200)
  expect(slowest).toBeGreaterThan(0)
  const began = performance.now()
  expect(benchmarkCpu()).toBeGreaterThan(0)
  expect(performance.now() - began).toBeLessThan(300)
})

test('a measured tier is remembered for the same device and measured again on another', () => {
  const store = memoryStore()
  let measured = 0
  const measure = () => {
    measured++
    return 1.4
  }
  expect(startingTier(store, desktop, measure)).toBe('low')
  expect(startingTier(store, desktop, measure)).toBe('low')
  expect(measured).toBe(1)
  const other = { ...desktop, renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Direct3D11)' }
  expect(startingTier(store, other, () => 15)).toBe('ultra')
  expect(recallTier(store, deviceKey(other))?.tier).toBe('ultra')
})

test('a drive that could not keep up starts the next visit lower', () => {
  const store = memoryStore()
  expect(startingTier(store, desktop, () => 15)).toBe('ultra')
  lowerRememberedTier(store, 'high', desktop)
  expect(startingTier(store, desktop, () => 15)).toBe('high')
})

test('a quality picked in Settings is remembered as the player choice', () => {
  const store = memoryStore()
  expect(playerChoseQuality(store)).toBe(false)
  markQualityChosen(store)
  expect(playerChoseQuality(store)).toBe(true)
  expect(playerChoseQuality(null)).toBe(false)
})
