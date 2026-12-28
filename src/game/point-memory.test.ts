import { describe, expect, test } from 'bun:test'
import { PointMemory } from './point-memory'
import { defaults, roadModes, World } from './world'

describe('road points are worked out once', () => {
  test('a point is remembered until the course changes', () => {
    const memory = new PointMemory(2)
    expect(memory.find(12.5, 'a')).toBe(-1)
    memory.numbers.set([3, 4], memory.claim(12.5))
    const known = memory.find(12.5, 'a')
    expect(memory.place(known)).toBe(12.5)
    expect([...memory.numbers.subarray(known, known + 2)]).toEqual([3, 4])
    expect(memory.find(12.5, 'b')).toBe(-1)
  })

  test('points that share a place never answer for each other', () => {
    const memory = new PointMemory(1)
    let kept = 0
    for (let round = 0; round < 2; round++)
      for (let index = 0; index < 60000; index++) {
        const s = Math.floor(index / 2) * 0.37
        const known = memory.find(s, 'a')
        if (known < 0) memory.numbers[memory.claim(s)] = s * 2
        else {
          kept++
          expect(memory.numbers[known]).toBe(s * 2)
        }
      }
    expect(kept).toBeGreaterThanOrEqual(60000)
  })

  test('a road that was asked before gives the same answers as a fresh one', () => {
    for (const roadMode of roadModes)
      for (const landscape of ['forest', 'alpine'] as const) {
        const settings = { ...defaults, landscape, roadMode, seed: 4417 }
        const used = new World(settings)
        for (let s = 0; s < 400; s += 0.7) used.height(9, s)
        for (let s = 0; s < 400; s += 7.7) {
          const fresh = new World(settings)
          expect(used.road(s)).toEqual(fresh.road(s))
          expect(used.lateral(s)).toEqual(fresh.lateral(s))
          expect(used.surface(3, s)).toEqual(fresh.surface(3, s))
          expect(used.height(40, s)).toBe(fresh.height(40, s))
        }
      }
  })

  test('changing the settings of a road changes its points', () => {
    const settings = { ...defaults, landscape: 'forest' as const, seed: 1 }
    const world = new World(settings)
    const before = world.road(500)
    world.settings = { ...settings, seed: 2 }
    expect(world.road(500)).toEqual(new World(world.settings).road(500))
    expect(world.road(500)).not.toEqual(before)
    world.settings = settings
    expect(world.road(500)).toEqual(before)
  })
})
