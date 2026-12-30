import { expect, test } from 'bun:test'
import { clockWords, leaderOf, ranked, shownRows } from './race'

const car = (seat: number, ahead: number, time: number | null = null) => ({ seat, ahead, time })
const order = (cars: ReturnType<typeof car>[], before: number[] = []) =>
  ranked(cars, before).map(({ seat }) => seat)

test('drivers are listed by their way along the road, those at the finish by their time', () => {
  expect(order([car(1, 0), car(2, 40), car(3, -300)])).toEqual([2, 1, 3])
  expect(order([car(1, 0), car(2, 900, 61.2), car(3, 950, 60.9)])).toEqual([3, 2, 1])
})

test('two cars side by side do not swap places until one is clearly ahead', () => {
  expect(order([car(1, 0), car(2, 1.5)], [1, 2])).toEqual([1, 2])
  expect(order([car(1, 0), car(2, 2.5)], [1, 2])).toEqual([2, 1])
  expect(order([car(1, 0), car(2, 1.5), car(3, 3)], [1, 2, 3])).toEqual([3, 1, 2])
})

test('the list shows four rows at most, always the leader and me', () => {
  for (let count = 2; count <= 8; count++)
    for (let mine = 0; mine < count; mine++) {
      const rows = shownRows(count, mine)
      expect(rows).toHaveLength(Math.min(count, 4))
      expect(rows[0]).toBe(0)
      expect(rows).toContain(mine)
      expect(rows).toEqual([...new Set(rows)].sort((one, other) => one - other))
      expect(rows.at(-1)).toBeLessThan(count)
    }
  expect(shownRows(8, 5)).toEqual([0, 4, 5, 6])
  expect(shownRows(8, 7)).toEqual([0, 5, 6, 7])
})

test('the crown goes to the most points, then the most wins, and to nobody on a tie', () => {
  expect(leaderOf([])).toBeNull()
  expect(leaderOf([{ seat: 1, points: 0, wins: 0 }])).toBeNull()
  expect(
    leaderOf([
      { seat: 1, points: 16, wins: 1 },
      { seat: 2, points: 16, wins: 2 },
    ]),
  ).toBe(2)
  expect(
    leaderOf([
      { seat: 1, points: 10, wins: 1 },
      { seat: 2, points: 10, wins: 1 },
    ]),
  ).toBeNull()
})

test('times are written to the hundredth', () => {
  expect(clockWords(61.234)).toBe('1:01.23')
  expect(clockWords(59.999)).toBe('1:00.00')
})
