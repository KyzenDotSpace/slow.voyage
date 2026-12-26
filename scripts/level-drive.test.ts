import { expect, test } from 'bun:test'
import { levelTrend } from './level-drive'

test('a number that climbs all along grows, one that swings or settles is level', () => {
  const climbing = Array.from({ length: 90 }, (_, at) => 200 + at * 3 + (at % 5) * 4)
  const swinging = Array.from({ length: 90 }, (_, at) => 200 + (at % 7) * 12)
  const settled = Array.from({ length: 90 }, (_, at) => (at < 10 ? 150 + at * 5 : 200))
  expect(levelTrend(climbing).grows).toBe(true)
  expect(levelTrend(swinging).grows).toBe(false)
  expect(levelTrend(settled).grows).toBe(false)
  expect(levelTrend(climbing)).toMatchObject({ least: 200, most: 483 })
})
