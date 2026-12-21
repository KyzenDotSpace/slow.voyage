import { expect, test } from 'bun:test'
import {
  calmAt,
  calmLayout,
  calmStretch,
  findCalmStart,
  laneDrift,
  tightestBend,
} from './calm-start'
import { landscapeIds } from './landscapes'
import { defaults, World } from './world'

const seeds = Array.from({ length: 12 }, (_, index) => index * 977 + 13)

function rolls(start: number) {
  let state = start
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

test('a fresh visit starts where the road holds its lane for the stretch ahead', () => {
  for (const landscape of landscapeIds)
    for (const seed of seeds) {
      const settings = { ...defaults, landscape, seed }
      const start = findCalmStart(settings, rolls(seed))
      const world = new World({ ...settings, seed: start.seed })
      expect(calmAt(world, start.distance)).toBe(true)
      expect(laneDrift(world, start.distance)).toBeLessThanOrEqual(calmLayout.slack)
      expect(tightestBend(world, start.distance)).toBeGreaterThanOrEqual(calmLayout.radius)
      if (start.seed === seed)
        for (let s = 0; s < start.distance; s += calmLayout.step)
          expect(calmAt(world, s)).toBe(false)
    }
}, 60000)

test('a road that bends at once starts further on at its first straight', () => {
  const bending = seeds
    .map((seed) => ({ ...defaults, seed }))
    .find((settings) => {
      const world = new World(settings)
      return !calmAt(world, 0) && calmStretch(world) !== null
    })
  if (!bending) throw new Error('no sampled road bends at once and straightens later')
  const distance = calmStretch(new World(bending)) ?? 0
  expect(distance).toBeGreaterThan(0)
  expect(findCalmStart(bending)).toEqual({ seed: bending.seed, distance })
}, 60000)

test('a road with no straight in reach is swapped for another fresh road', () => {
  const stubborn = Array.from({ length: 400 }, (_, index) => ({
    ...defaults,
    landscape: landscapeIds[index % landscapeIds.length] ?? defaults.landscape,
    seed: index * 131 + 7,
  })).find((settings) => calmStretch(new World(settings)) === null)
  if (!stubborn) throw new Error('every sampled road had a straight in reach')
  const start = findCalmStart(stubborn, rolls(7))
  expect(start.seed).not.toBe(stubborn.seed)
  expect(calmAt(new World({ ...stubborn, seed: start.seed }), start.distance)).toBe(true)
}, 60000)

test('a straight road starts where it always did', () => {
  for (const seed of seeds.slice(0, 5))
    expect(findCalmStart({ ...defaults, roadMode: 'straight', seed })).toEqual({
      seed,
      distance: 0,
    })
})
