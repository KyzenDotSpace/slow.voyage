import { expect, test } from 'bun:test'
import { offenders, sentIn, summarise, uploadLimit } from './upload-log'
import { type UploadCount, uploadCounts } from './upload-log-page'

const frame = (changes: Partial<Record<UploadCount, number>>) =>
  ({
    ...Object.fromEntries(uploadCounts.map((name) => [name, 0])),
    ...changes,
  }) as Record<UploadCount, number>

test('only bytes that reach the card count as sent', () => {
  expect(
    sentIn(
      frame({
        bufferData: 1,
        bufferSubData: 20,
        texImage2D: 300,
        texSubImage2D: 4000,
        reserved: 9e6,
      }),
    ),
  ).toBe(4321)
})

test('a drive is summed up from the frame it is asked from', () => {
  const frames = [
    frame({ bufferData: 9e6, programs: 3 }),
    frame({ bufferSubData: uploadLimit, draws: 4 }),
    frame({ bufferSubData: uploadLimit + 1, draws: 5, texturesMade: 1 }),
  ]
  const times = [50, 3, 1]
  expect(summarise({ frames, times }, 1)).toMatchObject({
    largest: uploadLimit + 1,
    largestAt: 2,
    over: 1,
    total: uploadLimit * 2 + 1,
    draws: 9,
    programs: 0,
    textures: 1,
  })
  expect(summarise({ frames, times }).largestAt).toBe(0)
  expect(summarise({ frames, times }).median).toBe(3)
})

test('large uploads are grouped by owner, the worst first', () => {
  const large = [
    { frame: 0, kind: 'bufferData', bytes: 900, size: '', owner: 'early' },
    { frame: 5, kind: 'bufferData', bytes: 10, size: '', owner: 'often' },
    { frame: 6, kind: 'bufferData', bytes: 20, size: '', owner: 'often' },
    { frame: 6, kind: 'bufferSubData', bytes: 25, size: '', owner: 'once' },
  ]
  expect(offenders(large, 1)).toEqual([
    { owner: 'bufferSubData once', count: 1, total: 25, worst: 25 },
    { owner: 'bufferData often', count: 2, total: 30, worst: 20 },
  ])
})
