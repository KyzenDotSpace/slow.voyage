import { expect, test } from 'bun:test'
import { warmthPace } from './mirror-warmup'
import { paced } from './paced'

function* count(to: number, tick: () => void) {
  for (let at = 0; at < to; at++) {
    tick()
    yield
  }
  return to
}

test('paced work gives the frame back after every slice and ends with the same result', async () => {
  let now = 0
  let rests = 0
  const longest: number[] = []
  let began = 0
  const pacing = {
    now: () => now,
    idle: async () => {
      longest.push(now - began)
      rests++
      began = now
    },
  }
  const value = await paced(
    count(30, () => {
      now++
    }),
    pacing,
  )
  expect(value).toBe(30)
  expect(rests).toBe(Math.ceil(31 / warmthPace.slice))
  expect(Math.max(...longest)).toBe(warmthPace.slice)
})
