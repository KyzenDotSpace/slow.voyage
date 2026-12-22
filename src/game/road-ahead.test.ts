import { expect, test } from 'bun:test'
import { roadPoint } from './road'
import { roadAhead, roadAheadLayout, roadGuide, roadOffset } from './road-ahead'
import { defaults, World } from './world'

test('offsets read right and forward from the car', () => {
  const world = new World({ ...defaults })
  for (const s of [120, 3300, 9100]) {
    const road = world.road(s)
    const pose = { x: road.x, s, yaw: road.yaw }
    const ahead = roadOffset(pose, road.x - Math.sin(road.yaw) * 50, s + Math.cos(road.yaw) * 50)
    expect(ahead.forward).toBeCloseTo(50, 6)
    expect(ahead.right).toBeCloseTo(0, 6)
    const beside = roadPoint(road, s, 30)
    const offset = roadOffset(pose, beside.x, beside.s)
    expect(offset.right).toBeCloseTo(30, 6)
    expect(offset.forward).toBeCloseTo(0, 6)
  }
})

test('the road guide reports the distance and bearing back to the pavement', () => {
  const world = new World({ ...defaults })
  for (const s of [120, 3300, 9100]) {
    const road = world.road(s)
    for (const side of [-1, 1]) {
      const point = roadPoint(road, s, side * 140)
      const guide = roadGuide(world, { x: point.x, s: point.s, yaw: road.yaw })
      expect(Math.abs(guide.distance - 140)).toBeLessThan(1)
      expect(Math.abs(guide.s - s)).toBeLessThan(5)
      expect(Math.abs(guide.angle + (side * Math.PI) / 2)).toBeLessThan(0.05)
    }
  }
})

test('the road ahead bends the way the road does, driven in either direction', () => {
  const world = new World({ ...defaults })
  let bends = 0
  for (let s = 400; s < 12000; s += 400) {
    const { yaw } = world.road(s)
    let drift = 0
    for (let away = 0; away < 200; away += 5) drift -= Math.sin(world.road(s + away).yaw - yaw) * 5
    const out = roadAhead(world, s, yaw)
    expect(out.length).toBe(roadAheadLayout.reach / roadAheadLayout.step + 1)
    expect(out[1]?.forward).toBeGreaterThan(20)
    expect(roadAhead(world, s, yaw + Math.PI)[1]?.forward).toBeGreaterThan(20)
    if (Math.abs(drift) < 15) continue
    bends++
    expect(Math.sign(out[8]?.right ?? 0)).toBe(Math.sign(drift))
  }
  expect(bends).toBeGreaterThan(3)
})
