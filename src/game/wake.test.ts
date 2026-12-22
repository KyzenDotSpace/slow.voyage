import { expect, test } from 'bun:test'
import { wakeDensity, wakeLayout, wakeStrength } from './wake'

test('spray rises only on a wet road and builds with speed', () => {
  expect(wakeStrength(30, 0, true, 0, true)).toBe(0)
  expect(wakeStrength(30, 1, false, 0, true)).toBe(0)
  expect(wakeStrength(wakeLayout.startSpeed - 1, 1, true, 1, true)).toBe(0)
  const slow = wakeStrength(12, 1, true, 0, true)
  const fast = wakeStrength(28, 1, true, 0, true)
  expect(slow).toBeGreaterThan(0)
  expect(fast).toBeGreaterThan(slow)
  expect(wakeStrength(-28, 1, true, 0, true)).toBeCloseTo(fast, 6)
})

test('a puddle throws more spray, never more than full strength', () => {
  const film = wakeStrength(25, 1, true, 0, true)
  const pool = wakeStrength(25, 1, true, 1, true)
  expect(pool).toBeGreaterThan(film)
  expect(wakeStrength(80, 1, true, 1, true)).toBeLessThanOrEqual(1)
})

test('a damp road with no rain falling gives only a faint mist, standing water still throws spray', () => {
  const raining = wakeStrength(28, 1, true, 0, true)
  const damp = wakeStrength(28, 1, true, 0, false)
  expect(damp).toBeGreaterThan(0)
  expect(damp).toBeLessThan(raining * 0.2)
  expect(wakeStrength(28, 1, true, 1, false)).toBeGreaterThan(raining * 0.6)
})

test('spray thickens up to twice as dense above motorway pace', () => {
  expect(wakeDensity(0)).toBe(1)
  expect(wakeDensity(wakeLayout.denseSpeed[0])).toBe(1)
  expect(wakeDensity(30)).toBeGreaterThan(1.3)
  expect(wakeDensity(-60)).toBe(2)
})

test('road spray stays a thin low mist behind each tyre, translucent over the wet road', () => {
  expect(wakeLayout.width[1]).toBeLessThan(1.2)
  expect(wakeLayout.height[1]).toBeLessThan(0.7)
  expect(wakeLayout.opacity).toBeLessThan(0.2)
  expect(wakeLayout.stacked).toBeLessThan(1)
  expect(Math.max(...wakeLayout.tone)).toBeLessThan(0.7)
  expect(wakeLayout.glowDensity).toBeGreaterThan(0.3)
})
