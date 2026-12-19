import { expect, test } from 'bun:test'
import { allArrived, expectArrival } from './arrivals'

test('waiting for arrivals covers loads that start while earlier ones finish', async () => {
  const order: string[] = []
  let later: Promise<void> | null = null
  expectArrival(
    new Promise<void>((resolve) => setTimeout(resolve, 5)).then(() => {
      order.push('car')
      later = expectArrival(
        new Promise<void>((resolve) => setTimeout(resolve, 5)).then(() => {
          order.push('lens')
        }),
      )
    }),
  )
  await allArrived()
  expect(later).not.toBeNull()
  expect(order).toEqual(['car', 'lens'])
})

test('a failed load still lets the start screen open', async () => {
  expectArrival(Promise.reject(new Error('offline'))).catch(() => {})
  await allArrived()
  expect(true).toBe(true)
})
