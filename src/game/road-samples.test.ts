import { expect, test } from 'bun:test'
import { roadCurve, roadHills, roadWave } from './field'
import { roadCoordinates } from './road'
import { defaults, World } from './world'

test('a road wave alone matches the value of the full curve', () => {
  for (const length of [140, 450, 1200, 2600, 4000])
    for (let s = -3000; s < 3000; s += 37.3)
      expect(roadWave(s, length, 9)).toBe(roadCurve(s, length, 9).value)
})

test('reused waves give the same numbers as fresh ones', () => {
  const wave = { value: 0, derivative: 0 }
  for (let s = -2000; s < 2000; s += 11.7) {
    expect({ ...roadCurve(s, 450, 5, wave) }).toEqual(roadCurve(s, 450, 5))
    expect({ ...roadHills(s, 5, wave) }).toEqual(roadHills(s, 5))
  }
})

test('road samples do not depend on the order they are asked for', () => {
  const places = Array.from(
    { length: 400 },
    (_, index) => ((index * 7919) % 4000) - 1500 + index / 7,
  )
  const forward = new World({ ...defaults, landscape: 'alpine' })
  const backward = new World({ ...defaults, landscape: 'alpine' })
  const ahead = places.map((s) => ({ ...forward.road(s) }))
  const behind = [...places].reverse().map((s) => ({ ...backward.road(s) }))
  expect(behind.reverse()).toEqual(ahead)
  for (const s of places) expect({ ...forward.road(s) }).toEqual({ ...backward.road(s) })
})

test('the nearest road point keeps its own road sample after later lookups', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  const near = roadCoordinates(world, 4, 830)
  const kept = { ...near.road }
  const lateral = { ...world.lateral(1200) }
  roadCoordinates(world, -6, 1700)
  expect(near.road).toEqual(kept)
  expect(lateral).toEqual({ x: world.road(1200).x, dx: world.road(1200).dx })
})
