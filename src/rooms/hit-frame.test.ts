import { expect, test } from 'bun:test'
import { type CarState, carFrameBytes, writeCarFrame } from './car-frame'
import { hitFrameBytes, joinFrames, readHitFrame, splitFrames, writeHitFrame } from './hit-frame'

const car = writeCarFrame({ time: 1, x: 2, s: 3 } as CarState)
const hits = [
  writeHitFrame(2, { x: 1, s: -2, spin: 0.5 }),
  writeHitFrame(3, { x: 0, s: 9, spin: 0 }),
]

test('a place and blows travel in one message and come apart again', () => {
  const parts = splitFrames(joinFrames(car, hits))
  expect(parts?.car).toEqual(car)
  expect(parts?.hits).toEqual(hits)
  expect(readHitFrame(parts?.hits[1]?.slice().buffer as ArrayBuffer)?.seat).toBe(3)
})

test('a place alone and a blow alone stay what they were', () => {
  expect(joinFrames(car, [])).toBe(car)
  expect(splitFrames(car)).toEqual({ car, hits: [] })
  expect(splitFrames(hits[0] as Uint8Array)).toEqual({ car: null, hits: [hits[0] as Uint8Array] })
})

test('a message of any other length is nothing', () => {
  for (const size of [0, 1, hitFrameBytes + 1, carFrameBytes - 1, carFrameBytes + 1])
    expect(splitFrames(new Uint8Array(size))).toBeNull()
})
