import { expect, test } from 'bun:test'
import { collectionsIn, countOver, nameSteps, quietSteps, withoutCollections } from './stream-steps'

test('every pause is named after the builder it sits in', () => {
  const source = [
    'function* rows(world) {',
    '  for (const row of world) if (row) yield;',
    '  yield;',
    '}',
    'class Field {',
    '  *grow(node) {',
    '    yield;',
    '    const kept = yield* rows(node);',
    '  }',
    '}',
  ].join('\n')
  expect(nameSteps(source).match(/"@[^"]+"/g)).toEqual(['"@rows#1"', '"@rows#2"', '"@grow#1"'])
  expect(nameSteps(source)).toContain('yield* rows(node);')
})

test('the quickest round of each step is kept', () => {
  const round = (spent: number[], names = ['a', 'b']) => ({
    names,
    log: { names: [0, 1, 0], spent, frames: [0, 0, 0] },
  })
  const table = quietSteps([round([5000, 900, 300]), round([1500, 2500, 400])])
  expect(table).toEqual([
    { name: 'a', count: 2, total: 1.8, worst: 1.5, over: [1, 0, 0, 0] },
    { name: 'b', count: 1, total: 0.9, worst: 0.9, over: [0, 0, 0, 0] },
  ])
  expect(() => quietSteps([round([1, 1, 1]), round([1, 1, 1], ['a', 'c'])])).toThrow()
})

test('frames over a limit are counted', () => {
  expect(countOver([10, 16.7, 16.8, 51], 16.7)).toBe(2)
})

test('a collection of memory is taken off the innermost step it fell into', () => {
  const event = (name: string, ph: string, at: number, dur?: number, tid = 7) => ({
    name,
    ph,
    ts: 1000 + at,
    tid,
    ...(dur === undefined ? {} : { dur }),
  })
  const collections = collectionsIn([
    event('MinorGC', 'X', 9000, 3000),
    event('MajorGC', 'E', 26000),
    event('MajorGC', 'B', 21000),
    event('MinorGC', 'X', 9000, 3000, 8),
    event('drive', 'I', 0),
  ])
  expect(collections).toEqual([
    { began: 9, spent: 3 },
    { began: 21, spent: 5 },
  ])
  const noticed = [
    { index: 0, began: 8, whole: 10 },
    { index: 1, began: 8.5, whole: 4 },
    { index: 2, began: 20, whole: 7 },
  ]
  expect(withoutCollections([6000, 4000, 7000, 900], noticed, collections)).toEqual([
    6000, 1000, 2000, 900,
  ])
  expect(collectionsIn([event('MinorGC', 'X', 9000, 3000)])).toEqual([])
})
