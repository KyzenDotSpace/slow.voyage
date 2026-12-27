import { expect, test } from 'bun:test'
import { drawnEdge, foamLine, gapsBetween } from '../../scripts/shore-sweep'
import { groundLayout } from './ground-grid'
import { openSurface } from './open-grid'
import { facetLevel, facetShader, shoreLevel, shoreMap } from './shore-line'
import { ShoreDepth } from './water'
import { defaults, fordDepth, World } from './world'

const reach = 150

function furthest(landscape: 'fjord' | 'jungle' | 'alpine', from: number, to: number) {
  const world = new World({ ...defaults, landscape, seed: 42 })
  const edge = drawnEdge(world, from - 8, to + 8, reach + 8)
  const foam = foamLine(world, from - 8, to + 8, reach + 8)
  const counts = ([x, s]: readonly [number, number]) =>
    s >= from && s < to && Math.abs(x - world.road(s).x) <= reach
  return [gapsBetween(foam, edge, counts), gapsBetween(edge, foam, counts)] as const
}

test.each([
  ['fjord', 1200, 1500],
  ['fjord', 2400, 3000],
  ['jungle', 2400, 3000],
  ['jungle', 3300, 3700],
  ['alpine', 3200, 3500],
  ['alpine', 5500, 5700],
] as const)(
  'the foam line of the %s keeps within 25 cm of the drawn edge of the water from %d to %d m',
  (landscape, from, to) => {
    for (const gaps of furthest(landscape, from, to)) {
      expect(gaps.spots).toBeGreaterThan(100)
      expect(gaps.worst).toBeLessThan(0.25)
    }
  },
)

test('the shore map holds the open ground on the vertices it is drawn from', () => {
  const world = new World({ ...defaults, landscape: 'fjord', seed: 42 })
  const shore = new ShoreDepth(
    (x, s) => world.height(x, s),
    (s) => world.road(s).x,
  )
  shore.update(world.road(1270).x, 1270)
  let compared = 0
  for (let s = 1180.3; s < 1360; s += 3.7)
    for (let away = groundLayout.reach + 4; away < 140; away += 3.1)
      for (const side of [-1, 1]) {
        const x = world.road(s).x + side * away
        const { height } = openSurface(world, x, s)
        if (Math.abs(height) > 0.3) continue
        compared++
        expect(Math.abs(shore.waterlineAt(x, s) - height)).toBeLessThan(0.002)
      }
  expect(compared).toBeGreaterThan(100)
})

test('beside the road the level runs evenly through a bank that curves up from its shelf', () => {
  const bank = (away: number) => fordDepth + -fordDepth * Math.exp(away * 0.5)
  expect(shoreLevel(bank(0), 0)).toBeCloseTo(0, 9)
  const step = shoreLevel(bank(1), 0)
  for (const away of [-3, -1, 2, 3]) expect(shoreLevel(bank(away), 0)).toBeCloseTo(step * away, 9)
  expect(shoreLevel(fordDepth - 1, 0)).toBe(-shoreMap.level)
  expect(shoreLevel(0.4, groundLayout.reach)).toBe(0.4)
  expect(shoreLevel(0.4, Number.NaN)).toBe(0.4)
  expect(shoreLevel(90, 80)).toBe(shoreMap.level)
})

test('the waterline is read across the same diagonal the ground is split on', () => {
  const corners = new Map([
    ['0/0', 0.4],
    ['1/0', -0.1],
    ['0/1', -0.2],
    ['1/1', 2],
  ])
  const at = (u: number, v: number) =>
    facetLevel((column, row) => corners.get(`${column}/${row}`) ?? 0, u * 2, v * 2)
  expect(at(0.5, 0.5)).toBeCloseTo(-0.15, 9)
  expect(at(0.25, 0.25)).toBeCloseTo((0.4 - 0.15) / 2, 9)
  expect(at(0.75, 0.75)).toBeCloseTo((2 - 0.15) / 2, 9)
  expect(facetShader.match(/texture2D/g)?.length).toBe(2)
})
