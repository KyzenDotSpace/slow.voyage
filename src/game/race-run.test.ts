import { expect, test } from 'bun:test'
import { bodyFootprint } from './car-bodies'
import { crossingsIn } from './crossings'
import { landscapeIds } from './landscapes'
import { countAt, gridFront, gridLayout, gridSlot, LineWatch } from './race-run'
import { roadPoint } from './road'
import { defaults, World } from './world'

const world = new World({ ...defaults, seed: 918 })
const nose = bodyFootprint(defaults).front

test('eight cars stand on the grid in two lanes, rows apart, off tunnels and bridges', () => {
  for (const landscape of ['forest', 'alpine'] as const) {
    const land = new World({ ...defaults, landscape, seed: 918 })
    const front = gridFront(land, 1000)
    expect(crossingsIn(land, front - gridLayout.behind, gridLayout.behind)).toEqual([])
    const slots = Array.from({ length: 8 }, (_, index) => gridSlot(land, front, index, 9, nose))
    for (const [index, slot] of slots.entries()) {
      expect(slot.s + nose).toBeLessThanOrEqual(front)
      expect(Math.abs(slot.offset) + 0.9).toBeLessThan(land.roadway.halfWidth)
      for (const other of slots.slice(index + 1))
        expect(Math.abs(other.s - slot.s) >= 9 || Math.abs(other.offset - slot.offset) > 2.5).toBe(
          true,
        )
    }
  }
})

test('ten buses fit on the grid, all of it off tunnels and bridges, in every landscape', () => {
  const bus = bodyFootprint({ ...defaults, vehicle: 'bus' })
  for (const landscape of landscapeIds)
    for (const seed of [3, 41, 918]) {
      const land = new World({ ...defaults, landscape, seed })
      for (const from of [0, 1700, 5200, 9100]) {
        const front = gridFront(land, from)
        const slots = Array.from({ length: 10 }, (_, index) =>
          gridSlot(land, front, index, gridLayout.longRow, bus.front),
        )
        const tail = Math.min(...slots.map(({ s }) => s)) - bus.rear
        expect(tail).toBeGreaterThanOrEqual(front - gridLayout.behind)
        expect(tail).toBeGreaterThanOrEqual(0)
        expect(crossingsIn(land, tail, front - tail)).toEqual([])
        for (const slot of slots) expect(slot.s + bus.front).toBeLessThanOrEqual(front)
      }
    }
}, 60000)

test('the time at the line is the moment between two steps, however long a picture takes', () => {
  const line = 1500
  const speed = 50
  const timed = (picture: number) => {
    const watch = new LineWatch(world, line)
    const step = 1 / 120
    let sim = 0
    let clock = 0
    let s = line - 20 - nose
    for (;;) {
      clock += picture
      while (sim + step <= clock + 1e-9) {
        s += speed * step
        sim += step
        const road = world.road(s)
        const { x, s: along } = roadPoint(road, s, 0)
        watch.step({ x, s: along, yaw: road.yaw }, nose, step)
      }
      const passed = watch.passed(clock, clock - sim)
      if (passed !== null) return passed
    }
  }
  const times = [1 / 144, 1 / 60, 1 / 25, 0.11].map(timed)
  expect(Math.max(...times) - Math.min(...times)).toBeLessThan(0.0005)
  expect(times[0]).toBeCloseTo(20 / speed, 1)
})

test('a page that comes back behind the line is timed at once and one far away never', () => {
  const at = (s: number) => {
    const watch = new LineWatch(world, 1500)
    const road = world.road(s)
    watch.step({ x: road.x, s, yaw: road.yaw }, nose, 1 / 120)
    return watch.passed(10, 0)
  }
  expect(at(1520)).toBe(10)
  expect(at(1000)).toBeNull()
})

test('the count is 3, 2, 1, Go and then gone', () => {
  expect([3.4, 3, 2.2, 1.5, 0.01, 0, -0.9, -1.1].map(countAt)).toEqual([
    null,
    3,
    3,
    2,
    1,
    0,
    0,
    null,
  ])
})
