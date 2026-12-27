import { expect, test } from 'bun:test'
import { knownMisses } from './solid-misses'
import { sampleLandscape, tally } from './solid-trials'

for (const landscape of ['alpine', 'fjord', 'highlands'] as const)
  test(`every solid thing of ${landscape} stops a car and a motorcycle`, async () => {
    const { runs, blocked, misses } = await sampleLandscape(landscape)
    expect(runs - blocked).toBeGreaterThan(100)
    expect(tally(misses)).toEqual(knownMisses[landscape])
  })
