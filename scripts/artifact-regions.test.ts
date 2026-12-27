import { expect, test } from 'bun:test'
import {
  changedRegions,
  crawlingRegions,
  nearness,
  stillAhead,
  strayPixels,
} from './artifact-regions'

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

test('a thin line that breaks up between pixels is listed as crawling and a soft edge is not', () => {
  const width = 64
  const height = 32
  const still = new Uint8Array(width * height * 3).fill(120)
  const half = still.slice()
  const paint = (image: Uint8Array, x: number, y: number, value: number) =>
    image.fill(value, (y * width + x) * 3, (y * width + x) * 3 + 3)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const level = Math.min(255, x * 4)
      paint(still, x, y, level)
      paint(half, x, y, level + 2)
    }
  expect(crawlingRegions(still, half, width, height)).toEqual([])
  for (let x = 8; x < 40; x++) for (const y of [9, 12, 14]) paint(half, x, y, 255)
  const [found] = crawlingRegions(still, half, width, height)
  expect(found).toMatchObject({ left: 8, top: 8, width: 32, height: 8 })
})

test('a region is as far away as its nearer quarter, so a sky behind it does not count', () => {
  const metres = Array.from({ length: 16 }, (_, index) => (index % 4 < 2 ? 40 : 9000))
  const region = { left: 0, top: 0, width: 4, height: 4, pixels: 16, strength: 1 }
  expect(nearness(metres, region, 4)).toBe(40)
  expect(nearness(metres, { ...region, left: 2, width: 2 }, 4)).toBe(9000)
})

test('what the moving camera has already passed is left out of the comparison', () => {
  const look = (value: number, metres: number[], passed: number) => ({
    image: new Uint8Array(metres.length * 3).fill(value),
    metres: Uint16Array.from(metres),
    passed,
  })
  const seen = stillAhead(look(90, [20, 20, 400, 400], 0), look(200, [20, 900, 30, 400], 43))
  expect([...seen].filter((_, index) => index % 3 === 0)).toEqual([90, 90, 90, 200])
})

test('a pixel that is negative, not a number or far too bright is a stray, at its place from the top', () => {
  const halves = new Uint16Array(8 * 4 * 4).fill(0x3c00)
  expect(strayPixels(halves, 8)).toEqual([])
  halves[(1 * 8 + 2) * 4] = 0xc000
  halves[(2 * 8 + 5) * 4 + 1] = 0x7e00
  halves[(3 * 8 + 7) * 4 + 2] = 0x77ff
  halves[(0 * 8 + 1) * 4] = 0x8400
  expect(strayPixels(halves, 8).map(({ left, top }) => [left, top])).toEqual([
    [2, 2],
    [5, 1],
    [7, 0],
  ])
})
