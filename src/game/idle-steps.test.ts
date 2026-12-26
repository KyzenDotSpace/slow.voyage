import { expect, test } from 'bun:test'
import { idleSteps } from './idle-steps'
import { warmthPace } from './mirror-warmup'

function paced(cost: number) {
  let time = 0
  let rests = 0
  const spells: number[] = []
  let began = 0
  return {
    spells,
    rests: () => rests,
    pacing: {
      idle: async () => {
        if (rests++) spells.push(time - began)
        began = time
      },
      now: () => time,
    },
    *steps(count: number) {
      for (let step = 0; step < count; step++) {
        time += cost
        yield
      }
    },
  }
}

test('work spread over idle time rests between short spells and finishes', async () => {
  const run = paced(0.5)
  expect(await idleSteps(run.steps(40), () => true, run.pacing)).toBe(true)
  expect(run.rests()).toBeGreaterThan(8)
  expect(Math.max(...run.spells)).toBeLessThanOrEqual(warmthPace.slice / 2 + 0.5)
})

test('work spread over idle time stops when the drive is gone', async () => {
  const run = paced(1)
  let left = 3
  expect(await idleSteps(run.steps(100), () => left-- > 0, run.pacing)).toBe(false)
  expect(run.rests()).toBe(4)
})
