import { expect, test } from 'bun:test'
import sharp from 'sharp'
import { firstSceneFiles } from '../src/game/first-scene'
import { landscapeIds } from '../src/game/landscapes'
import { firstCopy, hasFirstCopy } from './light-textures'

const mean = async (bytes: Uint8Array) => {
  const { data, info } = await sharp(bytes)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const sums = [0, 0, 0, 0]
  for (let at = 0; at < data.length; at += 4) {
    const cover = (data[at + 3] ?? 0) / 255
    for (let part = 0; part < 3; part++)
      sums[part] = (sums[part] ?? 0) + (data[at + part] ?? 0) * cover
    sums[3] = (sums[3] ?? 0) + cover
  }
  const [red = 0, green = 0, blue = 0, cover = 1] = sums
  return {
    width: info.width,
    tone: [red / cover, green / cover, blue / cover, (cover / (data.length / 4)) * 255],
  }
}

test('the first pictures of a landscape are half as wide, keep their tone and weigh a quarter', async () => {
  const urls = firstSceneFiles(landscapeIds[0] ?? 'alpine', 'summer')
    .filter((file) => file.light && hasFirstCopy(file.url))
    .map((file) => file.url)
  let [full, first] = [0, 0]
  for (const url of urls) {
    const source = new Uint8Array(await Bun.file(url).arrayBuffer())
    const small = new Uint8Array(await firstCopy(source))
    full += source.length
    first += small.length
    const [before, after] = [await mean(source), await mean(small)]
    expect(after.width).toBe(before.width / 2)
    for (const [part, tone] of before.tone.entries())
      expect(Math.abs(tone - (after.tone[part] ?? 0))).toBeLessThan(2)
  }
  expect(first).toBeLessThan(full * 0.3)
}, 60000)
