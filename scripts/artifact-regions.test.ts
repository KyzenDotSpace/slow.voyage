import { expect, test } from 'bun:test'
import { changedRegions } from './artifact-regions'

const width = 96
const height = 64
const plain = () => new Uint8Array(width * height * 3).fill(100)

function block(left: number, top: number, wide: number, high: number, value: number) {
  const picture = plain()
  for (let y = top; y < top + high; y++)
    for (let x = left; x < left + wide; x++)
      picture.fill(value, (y * width + x) * 3, (y * width + x) * 3 + 3)
  return picture
}

test('the same picture twice has no changed regions', () => {
  expect(changedRegions(plain(), plain(), width, height)).toEqual([])
})

test('an object that appears is reported once, where it stands', () => {
  const regions = changedRegions(plain(), block(16, 24, 24, 16, 200), width, height)
  expect(regions).toEqual([
    { left: 16, top: 24, width: 24, height: 16, pixels: 384, strength: 100 },
  ])
})

test('a faint change, a lone cell and scattered pixels are not reported', () => {
  expect(changedRegions(plain(), block(16, 24, 24, 16, 120), width, height)).toEqual([])
  expect(changedRegions(plain(), block(16, 24, 8, 8, 200), width, height)).toEqual([])
  const specks = plain()
  for (let at = 0; at < width * height; at += 7) specks.fill(220, at * 3, at * 3 + 3)
  expect(changedRegions(plain(), specks, width, height)).toEqual([])
})

test('two separate changes are two regions, the larger first', () => {
  const after = block(0, 0, 16, 16, 200)
  after.set(block(48, 32, 32, 16, 200).subarray(32 * width * 3), 32 * width * 3)
  const regions = changedRegions(plain(), after, width, height)
  expect(regions.map(({ left, top }) => [left, top])).toEqual([
    [48, 32],
    [0, 0],
  ])
})
