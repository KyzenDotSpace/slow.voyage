import { afterEach, expect, jest, test } from 'bun:test'
import { latePart, latePause } from './late-part'

afterEach(() => {
  jest.useRealTimers()
})

const settle = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

test('a part is fetched once, however often it is asked for', async () => {
  let fetched = 0
  const part = latePart(async () => ++fetched)
  expect(await Promise.all([part(), part()])).toEqual([1, 1])
  expect(await part()).toBe(1)
})

test('a part the network drops is asked for again until it arrives', async () => {
  jest.useFakeTimers()
  let asked = 0
  let got = ''
  const part = latePart(async () => {
    if (++asked < 3) throw new Error('dropped')
    return 'here'
  })
  void part().then((value) => {
    got = value
  })
  await settle()
  expect(asked).toBe(1)
  jest.advanceTimersByTime(latePause.first)
  await settle()
  expect(asked).toBe(2)
  jest.advanceTimersByTime(latePause.first)
  await settle()
  expect(asked).toBe(2)
  jest.advanceTimersByTime(latePause.first)
  await settle()
  expect(got).toBe('here')
})
