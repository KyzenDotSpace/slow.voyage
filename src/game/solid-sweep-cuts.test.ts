import { expect, test } from 'bun:test'
import { cutLands } from './cut-face'
import { knownCutMisses } from './solid-misses'
import { cutSweep, sampleLandscape, tally } from './solid-trials'

for (const landscape of cutLands)
  test(`the rock beside the road in ${landscape} stops a car and a motorcycle where it is drawn`, async () => {
    const { runs, misses } = await sampleLandscape(landscape, cutSweep)
    expect(runs).toBeGreaterThan(10)
    expect(tally(misses)).toEqual(knownCutMisses[landscape] ?? {})
  })
