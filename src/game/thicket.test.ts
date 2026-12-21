import { expect, test } from 'bun:test'
import { fenceStretch } from './fences'
import { landscapeProfiles } from './landscapes'
import { roadCoordinates } from './road'
import { roadSigns } from './road-signs'
import { thicketKeepouts, thicketLayout, vergeThicket } from './thicket'
import { woodlandUnderstory } from './woodland'
import { defaults, World } from './world'

const forest = new World({ ...defaults, landscape: 'forest' })
const coverage = landscapeProfiles.forest.roadside.thicket ?? 0
const span = vergeThicket(forest, 0, 2400, coverage)

test('the forest verge grows in clumps of mixed shrubs over low cover, with gaps that show the trunks', () => {
  expect(coverage).toBeGreaterThan(0.25)
  expect(coverage).toBeLessThan(0.5)
  const shrubs = span.filter((plant) => !plant.cover)
  const mats = span.filter((plant) => plant.cover)
  expect(shrubs.length).toBeGreaterThan(800)
  expect(mats.length).toBeGreaterThan(1000)
  const heights = shrubs.map((plant) => plant.height).sort((a, b) => a - b)
  expect(heights[Math.floor(heights.length * 0.1)]).toBeLessThan(1.1)
  expect(heights[Math.floor(heights.length * 0.9)]).toBeGreaterThan(2.2)
  for (const mat of mats) expect(mat.height).toBeLessThan(0.8)
  for (const side of [-1, 1]) {
    const bins = new Set<number>()
    for (const plant of shrubs) {
      const { distance } = roadCoordinates(forest, plant.x, plant.s)
      if (Math.sign(distance) === side) bins.add(Math.floor(plant.s / thicketLayout.cell))
    }
    const share = bins.size / (2400 / thicketLayout.cell)
    expect(share).toBeGreaterThan(0.15)
    expect(share).toBeLessThan(0.5)
  }
})

test('the thicket thins with distance from the road and keeps off the verge', () => {
  const { halfWidth } = forest.roadway
  let near = 0
  let far = 0
  for (const plant of span) {
    const reach = Math.abs(roadCoordinates(forest, plant.x, plant.s).distance)
    const edge = reach - plant.width / 2
    expect(edge).toBeGreaterThan(halfWidth + thicketLayout.cover - 0.3)
    if (!plant.cover) {
      expect(edge).toBeGreaterThan(halfWidth + 0.9)
      if (reach < halfWidth + 6) near++
      else if (reach > halfWidth + 8) far++
    }
    expect(plant.ground).toBe(forest.surface(plant.x, plant.s).height)
  }
  expect(near).toBeGreaterThan(far * 1.5)
})

test('no shrub stands on a fence line or hides a fence, sign, chevron, pole or parked car', () => {
  for (const landscape of ['forest', 'jungle', 'fjord', 'highlands'] as const) {
    const world = new World({ ...defaults, landscape })
    const plants = vergeThicket(world, 0, 3000, landscapeProfiles[landscape].roadside.thicket ?? 0)
    const keepouts = thicketKeepouts(world, -20, 3020)
    expect(keepouts.length).toBeGreaterThan(20)
    let fenced = 0
    for (const plant of plants) {
      const { distance, s: along } = roadCoordinates(world, plant.x, plant.s)
      for (const keepout of keepouts) {
        expect(Math.hypot(plant.x - keepout.x, plant.s - keepout.s)).toBeGreaterThan(
          plant.width / 2 + keepout.radius,
        )
        if (
          keepout.sight &&
          plant.height > thicketLayout.below &&
          Math.abs(along - keepout.sight.s) < thicketLayout.sightline
        )
          expect(Math.abs(distance) - plant.width / 2).toBeGreaterThanOrEqual(
            keepout.sight.distance,
          )
      }
      const side = Math.sign(distance)
      const stretch = fenceStretch(world, along, side)
      if (!stretch) continue
      fenced++
      const line = stretch.offset + world.roadway.widening + Math.sin(along * 0.013 + side) * 0.35
      expect(Math.abs(Math.abs(distance) - line)).toBeGreaterThan(plant.width / 2 + 0.4)
      if (Math.abs(distance) < line)
        expect(plant.height).toBeLessThanOrEqual(thicketLayout.underFence)
    }
    if (landscape !== 'jungle') expect(fenced).toBeGreaterThan(10)
  }
})

test('curve warning signs keep a clear post and sightline through the thicket', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  const boards = roadSigns(world, 0, 6000)
  expect(boards.length).toBeGreaterThan(3)
  const plants = vergeThicket(world, 0, 6000, coverage)
  for (const board of boards) {
    const sight = Math.abs(roadCoordinates(world, board.x, board.s).distance)
    const along = roadCoordinates(world, board.x, board.s).s
    for (const plant of plants) {
      expect(Math.hypot(plant.x - board.x, plant.s - board.s)).toBeGreaterThan(plant.width / 2)
      const place = roadCoordinates(world, plant.x, plant.s)
      if (plant.height > thicketLayout.below && Math.abs(place.s - along) < thicketLayout.sightline)
        expect(Math.abs(place.distance) - plant.width / 2).toBeGreaterThan(sight)
    }
  }
})

test('the thicket is the same however the road is cut into tiles', () => {
  const tiled = [...Array(5).keys()].flatMap((index) =>
    vergeThicket(forest, 1200 + index * 120, 120, coverage),
  )
  const whole = vergeThicket(forest, 1200, 600, coverage)
  const key = (plant: { x: number; s: number }) => `${plant.x.toFixed(4)}:${plant.s.toFixed(4)}`
  expect(new Set(tiled.map(key))).toEqual(new Set(whole.map(key)))
  expect(vergeThicket(forest, 1200, 600, coverage)).toEqual(whole)
})

test('a landscape without a thicket grows none', () => {
  const canyon = new World({ ...defaults, landscape: 'canyon' })
  expect(vergeThicket(canyon, 0, 1200, landscapeProfiles.canyon.roadside.thicket ?? 0)).toEqual([])
})

test('verge and understory shrubs mix low spreading mats, domes and upright clumps', () => {
  const understory = [0, 1, 2, 3, 4].flatMap((tile) =>
    woodlandUnderstory(forest, forest.road(tile * 256 + 128).x - 128, tile * 256, 256, 256),
  )
  for (const plants of [span.filter((plant) => !plant.cover), understory]) {
    const shape = plants.map((plant) => plant.width / plant.height)
    const share = (test: (ratio: number) => boolean) => shape.filter(test).length / shape.length
    expect(plants.length).toBeGreaterThan(100)
    expect(share((ratio) => ratio >= 2)).toBeGreaterThan(0.2)
    expect(share((ratio) => ratio <= 0.8)).toBeGreaterThan(0.12)
    expect(share((ratio) => ratio > 1 && ratio < 1.55)).toBeGreaterThan(0.25)
  }
})
