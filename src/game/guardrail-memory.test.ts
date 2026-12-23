import { expect, test } from 'bun:test'
import { landscapeIds } from './landscapes'
import { guardrailAt, roadLayout } from './road'
import { defaults, World } from './world'

test('a guardrail answer is worked out once and always matches a fresh look', () => {
  for (const landscape of landscapeIds) {
    const remembered = new World({ ...defaults, landscape })
    const fresh = new World({ ...defaults, landscape })
    const look = Reflect.get(fresh, 'railAt') as (s: number, side: number) => boolean
    const span = roadLayout.railSegmentLength
    let railed = 0
    for (let s = 0; s < 4000; s += 7)
      for (const side of [-1, 1]) {
        const answer = guardrailAt(remembered, s, side)
        expect(answer).toBe(look.call(fresh, (Math.floor(s / span) + 0.5) * span, side))
        if (answer) railed++
      }
    expect(railed).toBeGreaterThan(0)
  }
})

test('asking again does not sample the ground, and a new course is looked at afresh', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  const sample = world.height.bind(world)
  let samples = 0
  world.height = (x: number, s: number) => {
    samples++
    return sample(x, s)
  }
  for (let s = 0; s < 2000; s += 2) world.guardrail(s, 1)
  const first = samples
  for (let s = 0; s < 2000; s += 2) world.guardrail(s, 1)
  expect(first).toBeGreaterThan(0)
  expect(samples - first).toBeLessThan(first * 0.05)
  const again = samples
  world.settings = { ...world.settings, seed: world.settings.seed + 1 }
  for (let s = 0; s < 2000; s += 2) world.guardrail(s, 1)
  expect(samples - again).toBeGreaterThan(first / 2)
})
