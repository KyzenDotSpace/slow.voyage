import { expect, test } from 'bun:test'
import { shaftLook, shaftPhase, shaftScatter } from './shafts'

test('sun shafts glow brightest looking toward the sun and stay faint looking away', () => {
  const toward = shaftPhase(1)
  const across = shaftPhase(0)
  const away = shaftPhase(-1)
  expect(toward).toBeGreaterThan(across * 2.5)
  expect(toward).toBeLessThanOrEqual(shaftLook.peak)
  expect(across).toBeGreaterThan(away)
  expect(away).toBeGreaterThan(0)
})

test('only the sunlit stretch of a ray scatters light, so shadowed gaps read as dark bands', () => {
  const open = shaftScatter(0.8, shaftLook.reach)
  const half = shaftScatter(0.8, shaftLook.reach / 2)
  const shaded = shaftScatter(0.8, 0)
  expect(shaded).toBe(0)
  expect(half).toBeGreaterThan(0)
  expect(open).toBeGreaterThan(half)
  expect(open).toBeLessThan(shaftPhase(0.8))
})

test('the air in front of the car stays clear, so shafts never veil the whole frame', () => {
  expect(shaftScatter(1, 15)).toBeLessThan(shaftPhase(1) * 0.06)
  expect(shaftScatter(1, shaftLook.reach)).toBeLessThan(shaftPhase(1) * 0.4)
  expect(shaftScatter(1, shaftLook.reach)).toBeGreaterThan(shaftScatter(1, shaftLook.reach / 3) * 2)
})
