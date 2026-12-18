import { expect, test } from 'bun:test'
import { landscapeIds } from './landscapes'
import { placeAt, placeStretch, regionName } from './places'

test('a journey keeps one region name for its seed and landscape', () => {
  for (const landscape of landscapeIds) {
    const start = placeAt(42, landscape, 0)
    expect(start.region).toBe(regionName(42, landscape))
    expect(placeAt(42, landscape, placeStretch * 7.5).region).toBe(start.region)
    expect(start.region).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  }
})

test('place names change every stretch and never repeat back to back', () => {
  for (const landscape of landscapeIds) {
    let previous = ''
    for (let stretch = 0; stretch < 400; stretch++) {
      const { name } = placeAt(7, landscape, stretch * placeStretch + 10)
      expect(name).not.toBe(previous)
      expect(name.length).toBeGreaterThan(3)
      previous = name
    }
  }
})

test('the distance ahead counts down to the next place', () => {
  expect(placeAt(1, 'forest', 0).ahead).toBe(placeStretch)
  expect(placeAt(1, 'forest', 1000).ahead).toBe(placeStretch - 1000)
  expect(placeAt(1, 'forest', placeStretch + 200).ahead).toBe(placeStretch - 200)
  expect(placeAt(1, 'forest', -50).ahead).toBe(placeStretch)
})

test('the same seed always names the same places', () => {
  expect(placeAt(9, 'fjord', 12000)).toEqual(placeAt(9, 'fjord', 12000))
  const names = new Set(Array.from({ length: 12 }, (_, seed) => placeAt(seed, 'alpine', 0).region))
  expect(names.size).toBeGreaterThan(4)
})
