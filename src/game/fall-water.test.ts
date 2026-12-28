import { expect, test } from 'bun:test'
import { groundLayout } from './ground-grid'
import { sceneryLayout, sowSteps } from './grove-sowing'
import { isShrub, roadsidePlanting } from './roadside-planting'
import { finished } from './steps'
import {
  fallsBarPlants,
  inFallWater,
  stretchWaterfalls,
  type Waterfall,
  waterfallClearing,
  waterfallGeometry,
} from './waterfalls'
import { defaults, type Landscape, random, World } from './world'

const watered: Landscape[] = ['forest', 'jungle', 'fjord', 'alpine']

function course(landscape: Landscape, seed = defaults.seed) {
  const world = new World({ ...defaults, landscape, seed })
  return { world, falls: [...stretchWaterfalls(world, 0), ...stretchWaterfalls(world, 1)] }
}

test('no tree, bush or palm beside the road stands in the pool or the stream of a fall', () => {
  let planted = 0
  for (const landscape of watered) {
    const { world, falls } = course(landscape)
    const tiles = new Set(
      falls.flatMap(({ foot }) => {
        const tile = Math.floor(foot.s / groundLayout.tileLength)
        return tile > 0 ? [tile - 1, tile, tile + 1] : [tile]
      }),
    )
    for (const id of tiles) {
      const { palms, plants } = roadsidePlanting(world, id, random(id * 743 + 13), false)
      planted += palms.length + plants.length
      for (const { x, s } of palms) expect(inFallWater(falls, x, s)).toBe(false)
      for (const { x, s, width, variant } of plants)
        expect(inFallWater(falls, x, s, isShrub(variant) ? width / 2 : 0)).toBe(false)
    }
  }
  expect(planted).toBeGreaterThan(4000)
})

test('groves keep out of a stream that bends away from the ground cleared before its fall', () => {
  let bent = 0
  for (const landscape of watered)
    for (const seed of [42, 1234]) {
      const { world, falls } = course(landscape, seed)
      for (const fall of falls) {
        for (const { x, s } of fall.path) {
          if (!waterfallClearing(falls, x, s)) bent++
          expect(fallsBarPlants(falls, x, s)).toBe(true)
        }
        const leaf = sceneryLayout.leaf
        const node = {
          level: 0,
          column: Math.floor(fall.foot.x / leaf),
          row: Math.floor(fall.foot.s / leaf),
        }
        const { trees, shrubs } = finished(sowSteps(world, node, false))
        for (const { x, s } of [...trees, ...shrubs]) expect(inFallWater(falls, x, s)).toBe(false)
      }
    }
  expect(bent).toBeGreaterThan(0)
})

test('the water that keeps plants out is the water that is drawn', () => {
  const pooled = (fall: Waterfall, world: World) => {
    const geometry = waterfallGeometry(world, fall, 0)
    const position = geometry.getAttribute('position')
    const flow = geometry.getAttribute('fallFlow')
    const uv = geometry.getAttribute('uv')
    for (let index = 0; index < position.count; index++) {
      const kind = flow.getZ(index)
      const pool = kind > 1.5 && Math.hypot(uv.getX(index) - 0.5, uv.getY(index) - 0.5) < 0.4
      const stream = kind === 0 && uv.getX(index) <= 1
      if (!pool && !stream) continue
      const x = position.getX(index)
      const s = -position.getZ(index)
      if (stream && !fall.path.some((spot) => Math.hypot(spot.x - x, spot.s - s) < 4)) continue
      expect(inFallWater([fall], x, s, 0.2)).toBe(true)
    }
  }
  for (const landscape of watered) {
    const { world, falls } = course(landscape)
    for (const fall of falls.slice(0, 4)) pooled(fall, world)
  }
})
