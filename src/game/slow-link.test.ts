import { expect, test } from 'bun:test'
import { lighter, slowLink, wantsLight } from './slow-link'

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
