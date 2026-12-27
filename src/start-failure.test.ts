import { expect, test } from 'bun:test'
import sharp from 'sharp'
import { avifPatience, avifPixel, explainFailure, readsAvif, startWords } from './start-failure'

const picture = (decode: () => Promise<void>) => ({ src: '', decode })

test('a failed start keeps its usual words while the browser can run the game', async () => {
  for (const usual of [startWords.road, startWords.graphics])
    expect(await explainFailure(usual, true, async () => true)).toBe(usual)
})

test('a browser that cannot read the pictures is told to update, never to reload', async () => {
  for (const usual of [startWords.road, startWords.graphics])
    expect(await explainFailure(usual, true, async () => false)).toBe(startWords.old)
  expect(startWords.old).toBe('This browser is too old for the game. Update it and come back.')
})

test('a browser without WebGL 2 is told to update without a look at pictures', async () => {
  let looked = 0
  const reads = async () => {
    looked++
    return true
  }
  expect(await explainFailure(startWords.graphics, false, reads)).toBe(startWords.old)
  expect(looked).toBe(0)
})

test('the picture check decodes one AVIF pixel once', async () => {
  let decoded = 0
  const read = picture(async () => {
    decoded++
  })
  expect(await readsAvif(read)).toBe(true)
  expect(read.src).toBe(avifPixel)
  expect(decoded).toBe(1)
  const [kind, data = ''] = avifPixel.split(',')
  expect(kind).toBe('data:image/avif;base64')
  const { width, height, format } = await sharp(Buffer.from(data, 'base64')).metadata()
  expect({ width, height, format }).toEqual({ width: 1, height: 1, format: 'heif' })
})

test('a refused picture and a browser that cannot decode on request both count as unreadable', async () => {
  expect(await readsAvif(picture(() => Promise.reject(new Error('EncodingError'))))).toBe(false)
  expect(await readsAvif({ src: '' } as HTMLImageElement)).toBe(false)
})

test('a decode that never answers does not hold the message and does not blame the browser', async () => {
  expect(avifPatience).toBeLessThanOrEqual(1000)
  expect(
    await readsAvif(
      picture(() => new Promise(() => {})),
      5,
    ),
  ).toBe(true)
})
