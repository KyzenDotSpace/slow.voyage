import { expect, test } from 'bun:test'
import sharp from 'sharp'

test('the rock maps are 1024 pixel lossy AVIF images within their download budget', async () => {
  for (const [name, budget] of [
    ['rock-albedo.avif', 60_000],
    ['rock-normal.avif', 130_000],
  ] as const) {
    const bytes = new Uint8Array(
      await Bun.file(new URL(`../assets/${name}`, import.meta.url)).arrayBuffer(),
    )
    const { format, compression, width, height } = await sharp(bytes).metadata()
    expect([format, compression]).toEqual(['heif', 'av1'])
    expect([width, height]).toEqual([1024, 1024])
    expect(bytes.length).toBeLessThan(budget)
  }
})
