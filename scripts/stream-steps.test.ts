import { expect, test } from 'bun:test'
import { countOver, nameSteps, quietSteps } from './stream-steps'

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
