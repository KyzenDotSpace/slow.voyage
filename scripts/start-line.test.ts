import { expect, test } from 'bun:test'
import { busyWithin, chainDepth, middle } from './start-line'
import { realClock } from './start-line-page'

test('the middle run is reported, not the average', () => {
  expect(middle([9, 1, 4])).toBe(4)
  expect(middle([])).toBe(0)
})

test('files asked for together are one step and files that wait are a chain', () => {
  const page = { start: 0, end: 50 }
  expect(chainDepth([page])).toBe(1)
  expect(chainDepth([page, { start: 60, end: 90 }, { start: 60, end: 200 }])).toBe(2)
  expect(chainDepth([{ start: 90, end: 95 }, page, { start: 60, end: 90 }])).toBe(3)
})

test('overlapping spells are counted once and cut at the edges', () => {
  const spells = [
    { name: 'a', start: 0, end: 10 },
    { name: 'b', start: 5, end: 20 },
    { name: 'c', start: 95, end: 120 },
  ]
  expect(busyWithin(spells, 2, 100)).toBe(23)
})

test('the stand-in for the graphics driver leaves the real clock in place', () => {
  const source = realClock('performance.now = () => 0')
  expect(source.indexOf('performance.now = () => 0')).toBeGreaterThan(source.indexOf('kept.push'))
  expect(source.indexOf('delete owner[name]')).toBeGreaterThan(
    source.indexOf('performance.now = () => 0'),
  )
})
