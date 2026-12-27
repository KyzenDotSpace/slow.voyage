import { expect, test } from 'bun:test'
import { gather, longSteps, placeSteps } from './long-steps'

const round = (...spent: number[]) => ({
  names: ['call build', 'steps#1 > steps#2'],
  log: {
    names: Uint32Array.from(spent, (_, index) => index % 2),
    spent: Uint32Array.from(spent, (value) => value * 1000),
    frames: Uint32Array.from(spent, (_, index) => index),
  },
})

test('one slow round does not make a step an offender', () => {
  const table = longSteps(
    [round(1, 2, 1, 2), round(9, 2, 1, 2), round(1, 3, 1, 8)] as never,
    'fjord',
    1.5,
  )
  expect(table).toEqual([
    {
      name: 'steps#1 > steps#2',
      drive: 'fjord',
      count: 2,
      middle: 2,
      typical: 2,
      worst: 2,
      over: 2,
      at: [1, 3],
    },
    {
      name: 'call build',
      drive: 'fjord',
      count: 2,
      middle: 1,
      typical: 0,
      worst: 1,
      over: 0,
      at: [],
    },
  ])
  expect(() => longSteps([round(1, 2), round(1, 2, 3)] as never, 'fjord', 1.5)).toThrow()
})

test('the drives of one step are gathered, the worst first', () => {
  const step = { name: 'a', count: 3, middle: 1, over: 1, at: [] }
  const [found] = gather(
    [
      { ...step, drive: 'alpine', typical: 2, worst: 2 },
      { ...step, drive: 'jungle', typical: 3, worst: 4 },
      { ...step, drive: 'desert', typical: 0, worst: 1, over: 0 },
    ],
    () => 'somewhere',
    2,
  )
  expect(found).toEqual({
    name: 'a',
    typical: 2.5,
    worst: 4,
    over: 2,
    count: 9,
    share: 2 / 9,
    drives: ['jungle', 'alpine'],
    place: 'somewhere',
  })
  const rare = { ...step, name: 'b', count: 90, typical: 9, worst: 9, over: 2, drive: 'fjord' }
  const often = { ...step, drive: 'jungle', typical: 3, worst: 4, over: 2 }
  const names = (order?: 'share' | 'typical') =>
    gather([rare, often], () => '', 2, order).map(({ name }) => name)
  expect(names()).toEqual(['a', 'b'])
  expect(names('typical')).toEqual(['b', 'a'])
  expect(gather([{ ...step, drive: 'alpine', typical: 2, worst: 2 }], () => '')).toEqual([])
})

test('steps are found by file and line', () => {
  const place = placeSteps([
    {
      path: 'a.ts',
      text: 'export class Pool {\n  fill(count: number) {\n  }\n}\nfunction* rows() {\n  yield\n  yield\n}',
    },
  ])
  expect(place('rows#2 > rows#1')).toBe('a.ts:7')
  expect(place('start > rows#1')).toBe('before a.ts:6')
  expect(place('call pools.fill', { 'pools.fill': 'Pool.fill' })).toBe('a.ts:2')
})
