import { expect, test } from 'bun:test'
import { cuttingRise } from './cuttings'
import { landscapeProfiles } from './landscapes'
import { roadCoordinates, roadLayout, roadPoint } from './road'
import { screeApron, talusLayout } from './talus'
import { thicketKeepouts } from './thicket'
import { defaults, World } from './world'

const rocky = ['alpine', 'highlands', 'fjord'] as const

function sweep(world: World, from: number, length: number) {
  const coverage = landscapeProfiles[world.settings.landscape].roadside.scree ?? 0
  const stones = []
  for (let s = from; s < from + length; s += 120)
    stones.push(...screeApron(world, s, 120, coverage))
  return stones
}

const worlds = Object.fromEntries(
  rocky.map((landscape) => [landscape, new World({ ...defaults, landscape })]),
) as Record<(typeof rocky)[number], World>

test('scree gathers at the foot of rock faces in the rocky landscapes', () => {
  for (const landscape of rocky) {
    const stones = sweep(worlds[landscape], 0, 12000)
    expect(stones.length).toBeGreaterThan(100)
  }
  expect(sweep(worlds.alpine, 0, 6000).length / 6).toBeGreaterThan(150)
})

test('scree lies only beside cuttings and steep uphill banks, just off the road', () => {
  for (const landscape of rocky) {
    const world = worlds[landscape]
    const lane = world.roadway.halfWidth + roadLayout.verge
    for (const stone of sweep(world, 0, 4000)) {
      const { s, distance } = roadCoordinates(world, stone.x, stone.s)
      const side = Math.sign(distance)
      expect(Math.abs(distance)).toBeGreaterThanOrEqual(lane - talusLayout.inside - 0.6)
      expect(Math.abs(distance)).toBeLessThanOrEqual(
        lane + talusLayout.outside + stone.size * 0.4 + 0.6,
      )
      expect(world.surface(stone.x, stone.s).onRoad).toBe(false)
      const banked = [-talusLayout.cell, 0, talusLayout.cell].some((shift) => {
        const along = s + shift
        if (cuttingRise(world, along, side) > 0) return true
        const road = world.road(along)
        const up = roadPoint(road, along, side * (lane + talusLayout.bank.at))
        return world.height(up.x, up.s) - road.y > talusLayout.bank.rise * 0.8
      })
      expect(banked).toBe(true)
    }
  }
})

test('scree stones are the face rock, mostly small with the odd fallen boulder', () => {
  const world = worlds.alpine
  const kinds = new Set(landscapeProfiles.alpine.cutting ?? [])
  const stones = sweep(world, 0, 6000)
  const big = stones.filter((stone) => stone.size >= talusLayout.boulderSize[0])
  expect(big.length).toBeGreaterThan(0)
  expect(big.length / stones.length).toBeLessThan(0.25)
  const lane = world.roadway.halfWidth + roadLayout.verge
  for (const stone of big)
    expect(Math.abs(roadCoordinates(world, stone.x, stone.s).distance)).toBeGreaterThan(lane)
  for (const stone of stones) {
    expect(kinds.has(stone.kind)).toBe(true)
    expect(stone.radius).toBeGreaterThan(0)
    expect(stone.rise).toBeGreaterThan(0)
  }
})

test('scree keeps clear of delineators, signs and poles', () => {
  for (const landscape of rocky) {
    const world = worlds[landscape]
    const keepouts = thicketKeepouts(world, 0, 4000)
    for (const stone of sweep(world, 0, 4000))
      for (const keepout of keepouts)
        expect(Math.hypot(stone.x - keepout.x, stone.s - keepout.s)).toBeGreaterThan(
          stone.size / 2 + keepout.radius,
        )
  }
})

test('scree does not depend on how the road is tiled', () => {
  const world = worlds.alpine
  const coverage = landscapeProfiles.alpine.roadside.scree ?? 0
  const key = (stone: { x: number; s: number }) => `${stone.x.toFixed(3)}/${stone.s.toFixed(3)}`
  const whole = screeApron(world, 3000, 600, coverage).map(key).sort()
  const tiled: string[] = []
  for (let s = 3000; s < 3600; s += 120) tiled.push(...screeApron(world, s, 120, coverage).map(key))
  expect(tiled.sort()).toEqual(whole)
})

test('landscapes without scree stay bare', () => {
  for (const landscape of ['forest', 'jungle', 'desert', 'canyon'] as const) {
    const world = new World({ ...defaults, landscape })
    expect(landscapeProfiles[landscape].roadside.scree ?? 0).toBe(0)
    expect(screeApron(world, 0, 1200, 0)).toHaveLength(0)
  }
})
