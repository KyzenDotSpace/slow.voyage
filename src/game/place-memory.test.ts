import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { groundGeometry } from './ground'
import { landscapeIds } from './landscapes'
import { openLayout, openSurface } from './open-grid'
import { PlaceMemory } from './place-memory'
import { defaults, World } from './world'

test('a place is remembered until the course changes and never answers for another', () => {
  const memory = new PlaceMemory()
  expect(memory.find(1.5, 2.5, 'a')).toBeNaN()
  memory.keep(1.5, 2.5, 7)
  expect(memory.find(1.5, 2.5, 'a')).toBe(7)
  expect(memory.find(2.5, 1.5, 'a')).toBeNaN()
  expect(memory.find(1.5, 2.5, 'b')).toBeNaN()
  for (let i = 0; i < 200000; i++) memory.keep(i * 0.25, i * 0.5, i)
  let kept = 0
  for (let i = 0; i < 200000; i++) {
    const known = memory.find(i * 0.25, i * 0.5, 'b')
    if (Number.isNaN(known)) continue
    kept++
    expect(known).toBe(i)
  }
  expect(kept).toBeGreaterThan(0)
})

test('remembered heights match fresh ones, from rows, corners and single points', () => {
  const step = openLayout.leaf / openLayout.cells
  for (const landscape of landscapeIds) {
    const settings = { ...defaults, landscape }
    const remembered = new World(settings)
    const fresh = new World(settings)
    const look = Reflect.get(fresh, 'ground') as (x: number, s: number, padded: boolean) => number
    for (let s = 0; s < 3000; s += 37.5) {
      const road = remembered.road(s)
      const row = remembered.heightRow(s, road)
      for (let x = road.x - 300; x <= road.x + 300; x += 12.5) row(x)
      for (let x = road.x - 300; x <= road.x + 300; x += 12.5) {
        expect(remembered.height(x, s)).toBe(look.call(fresh, x, s, true))
        expect(row(x)).toBe(look.call(fresh, x, s, true))
      }
      for (let x = road.x - 200; x <= road.x + 200; x += step * 0.7) {
        const one = openSurface(remembered, x, s)
        const two = openSurface({ height: (a, b) => look.call(fresh, a, b, true) }, x, s)
        expect(one).toEqual(two)
      }
    }
  }
})

test('asking for the same place again does not work the ground out again', () => {
  const world = new World({ ...defaults, landscape: 'fjord' })
  const ground = Reflect.get(world, 'ground') as (...rest: unknown[]) => number
  let worked = 0
  Reflect.set(world, 'ground', (...rest: unknown[]) => {
    worked++
    return ground.apply(world, rest)
  })
  for (let x = -100; x < 100; x += 5) world.height(x, 40)
  const first = worked
  for (let x = -100; x < 100; x += 5) world.height(x, 40)
  expect(worked - first).toBeLessThan(first / 100)
  world.settings = { ...world.settings, seed: world.settings.seed + 1 }
  world.height(0, 40)
  expect(worked).toBeGreaterThan(first)
})

test('heights asked for while a garage is being placed are not kept', () => {
  const settings = { ...defaults, landscape: 'highlands' as const, seed: 99 }
  const world = new World(settings)
  const fresh = new World(settings)
  const look = Reflect.get(fresh, 'ground') as (x: number, s: number, padded: boolean) => number
  const row = world.heightRow.bind(world)
  let asked = 0
  let wrong = 0
  world.heightRow = ((s: number, center?: never) => {
    const inner = center === undefined ? row(s) : row(s, center)
    return (x: number) => {
      const value = inner(x)
      asked++
      if (value !== look.call(fresh, x, s, true)) wrong++
      return value
    }
  }) as typeof world.heightRow
  groundGeometry(world, -1200, new THREE.Color('#5a6b3a'), new THREE.Color('#8a9b5a')).dispose()
  expect(asked).toBeGreaterThan(40000)
  expect(wrong).toBe(0)
})
