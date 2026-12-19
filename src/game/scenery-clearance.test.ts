import { describe, expect, test } from 'bun:test'
import { landscapeIds, landscapeProfiles, leafSeason } from './landscapes'
import { roadways } from './road'
import {
  clearOfRoad,
  crownReach,
  drivableEdge,
  roadClearance,
  roadGap,
  roadsideNearest,
} from './road-clearance'
import { roadIntrusions } from './scenery-footprints'
import { defaults, type Season, World } from './world'

const sweep = { seeds: 8, metres: 20000 } as const
const seasons: Season[] = ['summer', 'autumn', 'winter']

describe('nothing stands on the drivable road', () => {
  for (const landscape of landscapeIds)
    test(`${landscape}: no scenery footprint reaches the lanes or shoulder over ${sweep.seeds} seeds of ${sweep.metres / 1000} km on a wide road`, () => {
      const found: string[] = []
      for (let seed = 1; seed <= sweep.seeds; seed++) {
        const world = new World({ ...defaults, landscape, seed, roadWidth: 'wide' })
        for (const hit of roadIntrusions(world, 0, sweep.metres).slice(0, 3))
          found.push(
            `seed ${seed} ${hit.kind} at s ${hit.s.toFixed(0)} by ${(-hit.gap).toFixed(2)} m`,
          )
      }
      expect(found).toEqual([])
    })
})

describe('one clearance rule for every placer', () => {
  test('keeps a footprint clear of the real carriageway and shoulder by a margin', () => {
    for (const roadway of Object.values(roadways)) {
      expect(roadsideNearest(roadway, 1.5)).toBeCloseTo(
        roadway.halfWidth + 0.4 + roadClearance.margin + 1.5,
        6,
      )
      expect(drivableEdge(roadway)).toBeGreaterThan(roadway.halfWidth)
    }
  })

  test('measures across the road on a bend, not along the row', () => {
    const world = new World({ ...defaults, landscape: 'forest', seed: 3, roadWidth: 'wide' })
    let bend = 0
    for (let s = 0; s < 20000; s += 5)
      if (Math.abs(world.road(s).yaw) > Math.abs(world.road(bend).yaw)) bend = s
    const road = world.road(bend)
    expect(Math.abs(road.yaw)).toBeGreaterThan(0.3)
    const shrub = { reach: 3.6, row: 7 + world.roadway.widening + 0.1 }
    expect(shrub.row - shrub.reach - drivableEdge(world.roadway)).toBeGreaterThan(0)
    for (const side of [1, -1]) {
      expect(roadGap(world, road.x + side * shrub.row, bend, shrub.reach)).toBeLessThan(0)
      expect(clearOfRoad(world, road.x + side * shrub.row, bend, shrub.reach)).toBe(false)
    }
  })

  test('lets only a crown that starts above the headroom overhang the lanes', () => {
    expect(crownReach(6, 5)).toBe(3)
    expect(crownReach(8, 20)).toBeLessThan(1)
  })
})

describe('species stay in their biome', () => {
  test('palms grow only where the canopy is evergreen and tropical', () => {
    for (const landscape of landscapeIds)
      if (landscapeProfiles[landscape].palms > 0)
        expect(landscapeProfiles[landscape].evergreen).toBe(true)
  })

  test('a tropical canopy never turns autumn or bare, a temperate one follows the season', () => {
    for (const season of seasons) {
      expect(leafSeason({ landscape: 'jungle', season })).toBe('summer')
      expect(leafSeason({ landscape: 'forest', season })).toBe(season)
    }
  })
})
