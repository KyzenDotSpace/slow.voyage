import { expect, test } from 'bun:test'
import { atmosphereProfile, phaseAir, sunElevation } from './atmosphere'
import { dayToe } from './cinema'
import { dayLook } from './grade'
import { landscapeIds, landscapeProfiles } from './landscapes'

const at = (landscape: (typeof landscapeIds)[number]) =>
  atmosphereProfile({ landscape, daylight: 'day', weather: 'clear', season: 'summer' })

const stops = ({ sunlight, sunHeight, fill }: ReturnType<typeof at>) =>
  Math.log2((sunlight * sunElevation(sunHeight) + fill * 0.6) / (fill * 0.6))

test('open shade at noon lies about three stops under the sun', () => {
  for (const landscape of landscapeIds.filter((id) => id !== 'forest')) {
    expect(stops(at(landscape))).toBeGreaterThan(2.4)
    expect(stops(at(landscape))).toBeLessThan(landscape === 'fjord' ? 3.3 : 3)
  }
})

test('evening and covered shade keep their depth', () => {
  expect(dayToe({ day: 1, veil: 0, noon: 0 })).toBeCloseTo(0.189, 6)
  expect(dayToe({ day: 1, veil: 1, noon: 0 })).toBeCloseTo(0.336, 6)
  expect(dayToe({ day: 1, veil: 0, noon: 1 })).toBeCloseTo(dayLook.toe.noon, 6)
})

test('the softer noon shade of fjord and highlands leaves evening and night alone', () => {
  for (const landscape of ['fjord', 'highlands'] as const) {
    const air = landscapeProfiles[landscape].air
    expect(phaseAir(air, 'day')?.clearShade).toBeLessThan(1)
    for (const phase of ['dawn', 'sunset', 'dusk', 'night'] as const)
      expect(phaseAir(air, phase)?.clearShade).toBe(1)
  }
})
