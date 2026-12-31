import { expect, test } from 'bun:test'
import {
  clockWords,
  cupTable,
  cupWinners,
  leaderOf,
  leftWords,
  ranked,
  shownRows,
  timeLeft,
} from './race'

const car = (
  seat: number,
  ahead: number,
  time: number | null = null,
  out: number | null = null,
) => ({
  seat,
  ahead,
  time,
  out,
})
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

test('whoever is out stands below those still driving, the last one out first', () => {
  expect(order([car(1, 0, null, 1), car(2, -50), car(3, -900, null, 2)])).toEqual([2, 3, 1])
})

test('a knockout counts 30 s again and again, the farthest drive 3 minutes once', () => {
  expect(timeLeft({ goal: 'knockout', round: 30 }, 0)).toBe(30)
  expect(timeLeft({ goal: 'knockout', round: 30 }, 41)).toBe(19)
  expect(timeLeft({ goal: 'knockout', round: 20 }, 41)).toBe(19)
  expect(timeLeft({ goal: 'farthest', round: 30 }, 41)).toBe(139)
  expect(timeLeft({ goal: 'farthest', round: 30 }, 200)).toBe(0)
  expect(timeLeft({ goal: 'knockout', round: 30 }, -1)).toBeNull()
  expect(timeLeft({ goal: 5, round: 30 }, 41)).toBeNull()
  expect(leftWords(138.2)).toBe('2:19')
})

const runner = (seat: number, place: number | null, cup: number) => ({
  seat,
  name: `${seat}`,
  twin: 0,
  s: 0,
  time: 60,
  out: null,
  place,
  points: 0,
  cup,
})
const listed = (races: 1 | 3, runners: ReturnType<typeof runner>[]) =>
  cupTable({ races, runners }).map(({ seat, place, cup }) => [seat, place, cup])

test('the table of a cup goes by points, also when the winner of the race is not the leader', () => {
  expect(listed(3, [runner(2, 1, 14), runner(3, 2, 10), runner(1, 3, 20)])).toEqual([
    [1, 1, 20],
    [2, 2, 14],
    [3, 3, 10],
  ])
})

test('equal points share the place, the better one of the last race stands first', () => {
  expect(listed(3, [runner(3, 1, 16), runner(1, 2, 16), runner(2, 3, 14)])).toEqual([
    [3, 1, 16],
    [1, 1, 16],
    [2, 3, 14],
  ])
})

test('a single race keeps its own order and places', () => {
  expect(listed(1, [runner(2, 1, 10), runner(1, 2, 6), runner(3, null, 0)])).toEqual([
    [2, 1, 10],
    [1, 2, 6],
    [3, null, 0],
  ])
})

test('a cup has its winners only after its last race', () => {
  const race = {
    phase: 'done',
    goal: 2,
    races: 3,
    car: null,
    round: 30,
    front: 0,
    start: 0,
  } as const
  const runners = [runner(1, 1, 16), runner(2, 2, 22), runner(3, 3, 22)]
  expect(cupWinners({ ...race, race: 2, runners })).toEqual([])
  expect(cupWinners({ ...race, race: 3, runners }).map(({ seat }) => seat)).toEqual([2, 3])
})
