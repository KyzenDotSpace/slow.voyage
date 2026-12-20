import { expect, test } from 'bun:test'
import { frontierLayout } from './frontier'
import { groundLayout } from './ground-grid'
import { shadeShowing, stoneReach, stoneShowing } from './terrain'

const view = 150
const nearestAhead = (gap: number) => (gap - 1) * groundLayout.tileLength

test('roadside plants, stones and ground shade never leave a tile while the tile is kept behind the car', () => {
  for (const low of [false, true])
    for (let gap = 0; gap >= -frontierLayout.tilesBehind; gap--) {
      expect(stoneShowing(gap, low)).not.toBeNull()
      expect(shadeShowing(gap)).toBe(true)
    }
})

test('roadside plants, stones and ground shade arrive whole and only beyond the 150 m view of a pop', () => {
  for (const low of [false, true]) {
    let arrived: number | null = null
    for (let gap = stoneReach.ahead + 4; gap >= -frontierLayout.tilesBehind; gap--) {
      const showing = stoneShowing(gap, low) !== null
      if (showing && arrived === null) arrived = gap
      if (arrived !== null) expect(showing).toBe(true)
    }
    expect(nearestAhead(arrived ?? 0)).toBeGreaterThan(view)
  }
  let shadeArrival = 0
  for (let gap = 12; gap >= 0; gap--)
    if (shadeShowing(gap)) {
      shadeArrival = gap
      break
    }
  expect(nearestAhead(shadeArrival)).toBeGreaterThan(view)
})
