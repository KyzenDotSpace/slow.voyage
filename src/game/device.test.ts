import { expect, test } from 'bun:test'
import { canvasRatio, limitedHardware } from './device'

test('memory and CPU limits each select the lighter profile, even if the other hint is missing', () => {
  expect(limitedHardware({ deviceMemory: 2, hardwareConcurrency: 12 })).toBe(true)
  expect(limitedHardware({ hardwareConcurrency: 4 })).toBe(true)
  expect(limitedHardware({ deviceMemory: 4 })).toBe(true)
  expect(limitedHardware({ deviceMemory: 8, hardwareConcurrency: 8 })).toBe(false)
  expect(limitedHardware({})).toBe(false)
  expect(limitedHardware({ deviceMemory: 0, hardwareConcurrency: 0 })).toBe(false)
})

test('resize respects both the pixel budget and hardware limit without stretching either axis', () => {
  for (const [width, height] of [
    [3840, 2160],
    [2160, 3840],
    [1920, 1080],
    [12000, 200],
  ] as const) {
    const ratio = canvasRatio(3, width, height, true, 2048)
    expect(Math.floor(width * ratio) * Math.floor(height * ratio)).toBeLessThanOrEqual(960 * 600)
    expect(Math.max(width, height) * ratio).toBeLessThanOrEqual(2048)
  }
  expect(canvasRatio(1, 390, 844, true, 4096)).toBe(1)
  expect(canvasRatio(0.375, 1280, 720, true, 4096)).toBe(0.375)
  expect(canvasRatio(2, 1920, 1080, false, 8192)).toBe(2)
  expect(canvasRatio(1, 0, 0, true, 4096)).toBe(1)
})
