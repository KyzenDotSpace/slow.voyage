import { expect, test } from 'bun:test'
import { wakeDensity, wakeLayout, wakeStrength } from './wake'

test('spray rises only on a wet road and builds with speed', () => {
  expect(wakeStrength(30, 0, true, 0)).toBe(0)
  expect(wakeStrength(30, 1, false, 0)).toBe(0)
  expect(wakeStrength(wakeLayout.startSpeed - 1, 1, true, 1)).toBe(0)
  const slow = wakeStrength(12, 1, true, 0)
  const fast = wakeStrength(28, 1, true, 0)
  expect(slow).toBeGreaterThan(0)
  expect(fast).toBeGreaterThan(slow)
  expect(wakeStrength(-28, 1, true, 0)).toBeCloseTo(fast, 6)
})

test('a puddle throws more spray, never more than full strength', () => {
  const film = wakeStrength(25, 1, true, 0)
  const pool = wakeStrength(25, 1, true, 1)
  expect(pool).toBeGreaterThan(film)
  expect(wakeStrength(80, 1, true, 1)).toBeLessThanOrEqual(1)
})

test('spray thickens up to twice as dense above motorway pace', () => {
  expect(wakeDensity(0)).toBe(1)
  expect(wakeDensity(wakeLayout.denseSpeed[0])).toBe(1)
  expect(wakeDensity(30)).toBeGreaterThan(1.3)
  expect(wakeDensity(-60)).toBe(2)
})
