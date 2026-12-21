import { expect, test } from 'bun:test'
import { fenceStretch } from './fences'
import { landscapeProfiles } from './landscapes'
import { roadCoordinates } from './road'
import { roadSigns } from './road-signs'
import { dryScrub, rubbleLayout, scrubLayout, vergeRubble } from './scrub'
import { thicketKeepouts } from './thicket'
import { defaults, World } from './world'

const dry = ['desert', 'canyon'] as const

function sweep(world: World, length: number) {
  const roadside = landscapeProfiles[world.settings.landscape].roadside
  const shrubs = []
  const stones = []
  for (let s = 0; s < length; s += 120) {
    shrubs.push(...dryScrub(world, s, 120, roadside.scrub ?? 0))
    stones.push(...vergeRubble(world, s, 120, roadside.rubble ?? 0))
  }
  return { shrubs, stones }
}

const worlds = Object.fromEntries(
  dry.map((landscape) => [landscape, new World({ ...defaults, landscape })]),
) as Record<(typeof dry)[number], World>
const swept = Object.fromEntries(
  dry.map((landscape) => [landscape, sweep(worlds[landscape], 3000)]),
) as Record<(typeof dry)[number], ReturnType<typeof sweep>>

test('dry verges grow scrub in patches with bare ground between', () => {
  for (const landscape of dry) {
    const { shrubs } = swept[landscape]
    expect(shrubs.length / 3).toBeGreaterThan(300)
    for (const side of [-1, 1]) {
      const filled = new Set<number>()
      for (const shrub of shrubs) {
        const { distance } = roadCoordinates(worlds[landscape], shrub.x, shrub.s)
        if (Math.sign(distance) === side) filled.add(Math.floor(shrub.s / 30))
      }
      const share = filled.size / 100
      expect(share).toBeGreaterThan(0.35)
      expect(share).toBeLessThan(0.97)
    }
  }
})

test('dry scrub stays low and spreads wider than it stands', () => {
  for (const landscape of dry) {
    const heights = swept[landscape].shrubs.map((shrub) => shrub.height).sort((a, b) => a - b)
    expect(heights[Math.floor(heights.length * 0.5)]).toBeLessThan(1)
    expect(heights[heights.length - 1]).toBeLessThanOrEqual(2.01)
    for (const shrub of swept[landscape].shrubs) {
      expect(shrub.width).toBeGreaterThanOrEqual(shrub.height * 1.29)
      expect(shrub.cover).toBe(false)
    }
  }
})

test('scrub and rubble keep off the road, fences, signs and poles', () => {
  for (const landscape of dry) {
    const world = worlds[landscape]
    const { halfWidth } = world.roadway
    const keepouts = thicketKeepouts(world, 0, 3000)
    const boards = roadSigns(world, 0, 3000)
    const { shrubs, stones } = swept[landscape]
    for (const shrub of shrubs) {
      const { distance, s } = roadCoordinates(world, shrub.x, shrub.s)
      expect(Math.abs(distance)).toBeGreaterThanOrEqual(halfWidth + scrubLayout.front - 0.05)
      const stretch = fenceStretch(world, s, Math.sign(distance))
      if (stretch) {
        const line = stretch.offset + world.roadway.widening
        expect(Math.abs(Math.abs(distance) - line)).toBeGreaterThan(shrub.width / 2)
      }
      for (const keepout of keepouts)
        expect(Math.hypot(shrub.x - keepout.x, shrub.s - keepout.s)).toBeGreaterThan(
          shrub.width / 2 + keepout.radius,
        )
    }
    for (const stone of stones) {
      const { distance } = roadCoordinates(world, stone.x, stone.s)
      expect(Math.abs(distance)).toBeGreaterThanOrEqual(halfWidth + rubbleLayout.front - 0.05)
      expect(world.surface(stone.x, stone.s).onRoad).toBe(false)
      for (const board of boards)
        expect(Math.hypot(stone.x - board.x, stone.s - board.s)).toBeGreaterThan(0.4)
    }
  }
})

test('shoulder rubble is small loose stone from the landscape that the car can hit', () => {
  for (const landscape of dry) {
    const { stones } = swept[landscape]
    expect(stones.length / 3).toBeGreaterThan(100)
    const kinds = new Set(landscapeProfiles[landscape].rocks.small)
    for (const stone of stones) {
      expect(kinds.has(stone.kind)).toBe(true)
      expect(stone.size).toBeGreaterThanOrEqual(rubbleLayout.size[0])
      expect(stone.size).toBeLessThanOrEqual(rubbleLayout.size[1])
      expect(stone.radius).toBeGreaterThan(0)
      expect(stone.rise).toBeGreaterThan(0)
      const { distance } = roadCoordinates(worlds[landscape], stone.x, stone.s)
      expect(Math.abs(distance)).toBeLessThan(worlds[landscape].roadway.halfWidth + 6)
    }
  }
})

test('dry verges do not depend on how the road is tiled', () => {
  const world = worlds.desert
  const roadside = landscapeProfiles.desert.roadside
  const key = (item: { x: number; s: number }) => `${item.x.toFixed(3)}/${item.s.toFixed(3)}`
  const whole = dryScrub(world, 0, 600, roadside.scrub ?? 0)
    .map(key)
    .sort()
  const tiled: string[] = []
  for (let s = 0; s < 600; s += 120)
    tiled.push(...dryScrub(world, s, 120, roadside.scrub ?? 0).map(key))
  expect(tiled.sort()).toEqual(whole)
  const rocks = vergeRubble(world, 0, 600, roadside.rubble ?? 0)
    .map(key)
    .sort()
  const pieces: string[] = []
  for (let s = 0; s < 600; s += 120)
    pieces.push(...vergeRubble(world, s, 120, roadside.rubble ?? 0).map(key))
  expect(pieces.sort()).toEqual(rocks)
})

test('green landscapes keep their own verges', () => {
  for (const landscape of ['forest', 'jungle', 'fjord', 'alpine', 'highlands'] as const) {
    const world = new World({ ...defaults, landscape })
    const roadside = landscapeProfiles[landscape].roadside
    expect(roadside.scrub ?? 0).toBe(0)
    expect(roadside.rubble ?? 0).toBe(0)
    expect(dryScrub(world, 0, 600, roadside.scrub ?? 0)).toHaveLength(0)
  }
})
