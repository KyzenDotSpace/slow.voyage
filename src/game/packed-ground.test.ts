import { expect, test } from 'bun:test'
import sharp from 'sharp'
import { groundSettle } from './ground'
import { packedLook, packedRead, smooth } from './packed-ground'

const picture = new URL('../assets/ground-detail.avif', import.meta.url).pathname

test('the picture carries leaves, grass and stones with the means the ground settles to', async () => {
  const { channels } = await sharp(picture).stats()
  expect(channels).toHaveLength(3)
  for (const [part, mean] of packedLook.mean.entries()) {
    const channel = channels[part]
    expect((channel?.mean ?? 0) / 255).toBeCloseTo(mean, 1)
    expect(Math.abs((channel?.mean ?? 0) / 255 - mean)).toBeLessThan(0.015)
    expect((channel?.stdev ?? 0) / 255).toBeGreaterThan(0.08)
  }
  expect(packedLook.mean[1]).toBe(groundSettle.detailMean)
})

test('the picture closes on itself on every side', async () => {
  const { data, info } = await sharp(picture).raw().toBuffer({ resolveWithObject: true })
  const { width, height, channels } = info
  const at = (x: number, y: number, part: number) => data[(y * width + x) * channels + part] ?? 0
  for (let part = 0; part < 3; part++) {
    let [across, down, side, end] = [0, 0, 0, 0]
    for (let along = 0; along < width; along++) {
      const [left, top] = [
        at(0, along, part) - at(width - 1, along, part),
        at(along, 0, part) - at(along, height - 1, part),
      ]
      across += left / width
      down += top / width
      side += Math.abs(left) / width
      end += Math.abs(top) / width
    }
    expect(Math.max(Math.abs(across), Math.abs(down))).toBeLessThan(5)
    expect(Math.max(side, end)).toBeLessThan(24)
  }
})

test('the packed reads refuse a ground text they do not fit', () => {
  expect(() => packedRead('void main() {}')).toThrow('The packed ground has no')
  expect(smooth('void main() {}')).toBe('void main() {}')
})
