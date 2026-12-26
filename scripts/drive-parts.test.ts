import { expect, test } from 'bun:test'
import { middles, partCosts } from './drive-parts'

test('the middle of three rounds drops a pause that only one of them had', () => {
  expect(
    middles([
      [1, 9, 2],
      [1, 1, 5],
      [2, 1, 6],
    ]),
  ).toEqual([1, 1, 5])
})

test('a part is only called slow in every run when no run was quick', () => {
  const [cost] = partCosts([{ plan: [5, 1, 5] }, { plan: [5, 9, 1] }, { plan: [6, 1, 5] }])
  expect(cost?.over[1]).toBe(2)
  expect(cost?.every).toBe(1)
  expect(cost?.worst).toBe(5)
  expect(cost?.once).toBe(9)
  expect(cost?.frames).toEqual([0, 2])
})

test('a part missing from one round counts as nothing there', () => {
  const [cost] = partCosts([{ plan: [5, 5] }, {}, { plan: [6, 0] }])
  expect(cost?.over[1]).toBe(1)
  expect(cost?.every).toBe(0)
})
