import { expect, test } from 'bun:test'
import { firstApart } from './drive-paths'

const changed = (path: readonly number[], at: number, value: number) =>
  path.map((held, index) => (index === at ? value : held))

test('a path is the same only when every number is the same', () => {
  const path = [0, 0, 1, 0.5, 0, 0, 2, 0.5, 0, 0, 3, 0.5]
  expect(firstApart(path, [...path])).toBe(-1)
  expect(firstApart(path, changed(path, 6, 2 + 1e-15 * 4))).toBe(1)
  expect(firstApart(path, changed(path, 11, 0.6))).toBe(2)
})

test('a path that ends early is not the same', () => {
  expect(firstApart([0, 0, 1, 0.5], [])).toBe(0)
  expect(firstApart([0, 0, 1, 0.5], [0, 0, 1, 0.5, 0, 0, 2, 0.5])).toBe(1)
})
