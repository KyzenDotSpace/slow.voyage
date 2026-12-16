import { expect, test } from 'bun:test'

async function webp(name: string) {
  const bytes = new Uint8Array(
    await Bun.file(new URL(`../assets/${name}`, import.meta.url)).arrayBuffer(),
  )
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  const frame = 26
  return {
    bytes,
    container: `${text(0, 4)}/${text(8, 12)}`,
    chunk: text(12, 16),
    width: ((bytes[frame] ?? 0) | ((bytes[frame + 1] ?? 0) << 8)) & 0x3fff,
    height: ((bytes[frame + 2] ?? 0) | ((bytes[frame + 3] ?? 0) << 8)) & 0x3fff,
  }
}

test('the rock maps are 1024 pixel lossy WebP images within their download budget', async () => {
  for (const [name, budget] of [
    ['rock-albedo.webp', 140_000],
    ['rock-normal.webp', 360_000],
  ] as const) {
    const image = await webp(name)
    expect(image.container).toBe('RIFF/WEBP')
    expect(image.chunk).toBe('VP8 ')
    expect([image.width, image.height]).toEqual([1024, 1024])
    expect(image.bytes.length).toBeLessThan(budget)
  }
})
