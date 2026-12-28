import { expect, test } from 'bun:test'
import { type HeapNode, kindOf, makersOf, wholeOf } from './drive-garbage'

const node = (name: string, line: number, selfSize: number, children: HeapNode[] = []) => ({
  callFrame: { functionName: name, url: 'game.js', lineNumber: line, columnNumber: 0 },
  selfSize,
  children,
})

const placeOf = (_url: string, line: number) => ({
  module: line < 100 ? 'src/game/life.ts' : 'lib/three/three.js',
  line,
})

const tree = node('frame', 1, 10, [
  node('sort', 120, 40, [node('nearFirst', 2, 30)]),
  node('nearFirst', 2, 5, [node('nearFirst', 2, 7)]),
])

test('every maker is listed once with all it made, the largest first', () => {
  expect(makersOf(tree, placeOf).map(({ name, bytes }) => [name, bytes])).toEqual([
    ['nearFirst', 42],
    ['sort', 40],
    ['frame', 10],
  ])
})

test('a function that calls itself is counted once with what it called', () => {
  expect(wholeOf(tree, placeOf)).toEqual([
    ['frame  src/game/life.ts:1', 92],
    ['sort  lib/three/three.js:120', 70],
    ['nearFirst  src/game/life.ts:2', 42],
  ])
})

test('makers belong to the game, a library or neither', () => {
  expect(['src/game/life.ts', 'lib/three/three.js', 'script'].map(kindOf)).toEqual([
    'own',
    'library',
    'script',
  ])
})
