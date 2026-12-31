import { expect, test } from 'bun:test'
import {
  lighter,
  lightScaleFor,
  meteredLink,
  slowLink,
  wantsLight,
  whenUnmetered,
} from './slow-link'

const on = (connection: object) => ({ connection }) as unknown as Navigator

test('a slow link is Save-Data or a 2g or 3g connection', () => {
  expect(slowLink(on({ saveData: true, effectiveType: '4g' }))).toBe(true)
  expect(slowLink(on({ effectiveType: '3g' }))).toBe(true)
  expect(slowLink(on({ effectiveType: '2g' }))).toBe(true)
  expect(slowLink(on({ effectiveType: 'slow-2g' }))).toBe(true)
  expect(slowLink(on({ effectiveType: '4g', saveData: false }))).toBe(false)
  expect(slowLink({})).toBe(false)
})

test('light textures go to slow links and devices that start on low, everyone else keeps full', () => {
  expect(wantsLight('low', {})).toBe(true)
  expect(wantsLight('ultra', on({ effectiveType: '3g' }))).toBe(true)
  expect(wantsLight('high', on({ effectiveType: '4g' }))).toBe(false)
  expect(wantsLight('ultra', {})).toBe(false)
})

test('without a light choice every texture keeps its full url', () => {
  expect(lighter('/assets/asphalt-albedo-abc.webp')).toBe('/assets/asphalt-albedo-abc.webp')
})

test('a metered link is a slow link or a cellular one', () => {
  expect(meteredLink(on({ type: 'cellular', effectiveType: '4g' }))).toBe(true)
  expect(meteredLink(on({ saveData: true }))).toBe(true)
  expect(meteredLink(on({ type: 'wifi', effectiveType: '4g' }))).toBe(false)
  expect(meteredLink({})).toBe(false)
})

test('waiting for an unmetered link fires once when the connection changes to one', () => {
  const listeners = new Set<() => void>()
  const connection = {
    type: 'cellular',
    effectiveType: '4g',
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }
  let fired = 0
  whenUnmetered(() => fired++, on(connection))
  for (const listener of [...listeners]) listener()
  expect(fired).toBe(0)
  connection.type = 'wifi'
  for (const listener of [...listeners]) listener()
  for (const listener of [...listeners]) listener()
  expect(fired).toBe(1)
  expect(listeners.size).toBe(0)
  const stop = whenUnmetered(() => fired++, on({ ...connection, type: 'cellular' }))
  stop()
  expect(listeners.size).toBe(0)
  expect(whenUnmetered(() => fired++, {})).toBeInstanceOf(Function)
})

test('a road picture has the same light size by its source and its built name', () => {
  expect(lightScaleFor('src/assets/asphalt-albedo.avif')).toBe(0.5)
  expect(lightScaleFor('/assets/asphalt-albedo-first-abc.avif')).toBe(0.5)
  expect(lightScaleFor('/assets/rock-albedo-abc.avif')).toBe(0.25)
})
