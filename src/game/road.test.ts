import { expect, test } from 'bun:test'
import { CarPhysics } from './physics'
import {
  guardrailAt,
  profileColumns,
  roadCoordinates,
  roadLayout,
  roadLevel,
  roadPoint,
  roadProfile,
} from './road'
import { roadStrip } from './road-mesh'
import { defaults, roadModes, World } from './world'

test('barrier occupancy is constant across each rendered section, including negative distances', () => {
  const world = {
    guardrail: (s: number, side: number) => side > 0 && ((s > 20 && s < 23) || (s > -3 && s < -2)),
  }
  for (const s of [20, 20.001, 22.5, 24.999, -4.999, -0.001]) {
    expect(guardrailAt(world, s, 1)).toBe(true)
    expect(guardrailAt(world, s, -1)).toBe(false)
  }
  for (const s of [19.999, 25, -5.001, 0]) expect(guardrailAt(world, s, 1)).toBe(false)
})

test('road-normal positions round trip through bends, grades and distant coordinates', () => {
  for (const landscape of ['highlands', 'alpine', 'desert'] as const) {
    const world = new World({ ...defaults, landscape })
    for (const s of [-1200, 0, 180, 450, 16280, 1000000]) {
      const road = world.road(s)
      const edge = world.roadway.halfWidth
      for (const distance of [-edge - 1, -edge, -edge + 0.01, 0, edge - 0.01, edge, edge + 1]) {
        const point = roadPoint(road, s, distance)
        const frame = roadCoordinates(world, point.x, point.s)
        expect(frame.s).toBeCloseTo(s, 5)
        expect(frame.distance).toBeCloseTo(distance, 6)
        const surface = world.surface(point.x, point.s)
        if (Math.abs(distance) < edge) {
          expect(surface.onRoad).toBe(true)
          expect(surface.height).toBeCloseTo(roadLevel(road, distance, world.roadway), 6)
        }
        if (Math.abs(distance) > edge) expect(surface.onRoad).toBe(false)
      }
    }
  }
})

test('pavement keeps its chosen width along the road normal and clears the terrain', () => {
  for (const landscape of ['highlands', 'alpine', 'desert'] as const) {
    const world = new World({ ...defaults, landscape })
    for (const start of [-1200, 0, 360, 16200]) {
      const { halfWidth } = world.roadway
      const mesh = roadStrip(world, start, start, 120, -halfWidth, halfWidth)
      const position = mesh.getAttribute('position')
      const columns = profileColumns.length + 2
      for (let index = 0; index < position.count; index += columns) {
        const last = index + columns - 1
        const x = position.getX(last) - position.getX(index)
        const s = -position.getZ(last) + position.getZ(index)
        const along = start + (index / columns) * roadLayout.rowSpacing
        const road = world.road(along)
        expect(Math.abs(Math.hypot(x, s) - halfWidth * 2)).toBeLessThan(0.003)
        expect(Math.abs(x * road.dx + s)).toBeLessThan(0.003)
        expect(position.getY(index + (columns - 1) / 2)).toBeCloseTo(road.y, 4)
        for (let edge = index; edge <= last; edge++) {
          expect(Math.abs(position.getZ(edge))).toBeLessThan(125)
          const ground = world.height(position.getX(edge), start - position.getZ(edge))
          expect(position.getY(edge) - ground).toBeCloseTo(roadLayout.surfaceRecess, 3)
        }
      }
      const indices = mesh.index
      if (!indices) throw new Error('Pavement triangles missing')
      for (let triangle = 0; triangle < indices.count; triangle += 3) {
        const vertices = [
          indices.getX(triangle),
          indices.getX(triangle + 1),
          indices.getX(triangle + 2),
        ]
        const x = vertices.reduce((sum, index) => sum + position.getX(index), 0) / 3
        const s = start - vertices.reduce((sum, index) => sum + position.getZ(index), 0) / 3
        const y = vertices.reduce((sum, index) => sum + position.getY(index), 0) / 3
        expect(world.surface(x, s).onRoad).toBe(true)
        expect(Math.abs(world.surface(x, s).height - y)).toBeLessThan(0.005)
        expect(y - world.height(x, s)).toBeGreaterThan(0.012)
      }
      mesh.dispose()
    }
  }
})

test('the pavement is crowned on straights and banked into bends', () => {
  const straight = new World({ ...defaults, roadMode: 'straight' })
  const { halfWidth } = straight.roadway
  for (const s of [0, 900, 16200]) {
    const road = straight.road(s)
    expect(road.bank).toBe(0)
    const middle = straight.surface(road.x, s).height
    for (const side of [-1, 1]) {
      const edge = roadPoint(road, s, side * (halfWidth - 0.01))
      const fall = (middle - straight.surface(edge.x, edge.s).height) / halfWidth
      const crowned = roadProfile.crown * (1 - roadProfile.crest / halfWidth)
      expect(fall).toBeGreaterThan(crowned * 0.97)
      expect(fall).toBeLessThan(crowned * 1.1)
    }
  }
  const world = new World({ ...defaults })
  let sharpest = 0
  let steepest = 0
  let previous = world.road(0).bank
  for (let s = 0; s < 6000; s += 1) {
    const { bank } = world.road(s)
    if (Math.abs(bank) > Math.abs(world.road(sharpest).bank)) sharpest = s
    steepest = Math.max(steepest, Math.abs(bank - previous))
    previous = bank
  }
  expect(steepest).toBeLessThan(0.004)
  const road = world.road(sharpest)
  expect(Math.abs(road.bank)).toBeGreaterThan(0.045)
  expect(Math.abs(road.bank)).toBeLessThanOrEqual(roadProfile.superelevation)
  const turn = Math.sign(world.road(sharpest + 10).dx - world.road(sharpest - 10).dx)
  expect(Math.sign(road.bank)).toBe(turn)
  const inside = roadPoint(road, sharpest, turn * (halfWidth - 0.01))
  const outside = roadPoint(road, sharpest, -turn * (halfWidth - 0.01))
  const lean =
    (world.surface(outside.x, outside.s).height - world.surface(inside.x, inside.s).height) /
    (2 * halfWidth)
  expect(lean).toBeGreaterThan(Math.abs(road.bank) * 0.9)
  const physics = new CarPhysics(world)
  physics.reset(sharpest)
  const wheels = physics.suspension.wheels
  const inner = wheels.filter((wheel) => Math.sign(wheel.localX) === turn)
  const outer = wheels.filter((wheel) => Math.sign(wheel.localX) === -turn)
  const mean = (list: typeof wheels) =>
    list.reduce((sum, wheel) => sum + wheel.ground, 0) / list.length
  expect(mean(outer) - mean(inner)).toBeGreaterThan(0.05)
})

test('the nearest road point is found from the bends alone and lands exactly where the full road search does', () => {
  for (const roadMode of roadModes) {
    const world = new World({ ...defaults, landscape: 'alpine', roadMode, seed: 42 })
    const fullOnly = { road: (s: number) => world.road(s) }
    for (let index = 0; index < 400; index++) {
      const s = index * 47.3
      const x = world.road(s).x + ((index % 9) - 4) * 9
      const quick = roadCoordinates(world, x, s)
      const full = roadCoordinates(fullOnly, x, s)
      expect(quick.s).toBe(full.s)
      expect(quick.distance).toBe(full.distance)
      expect(quick.road).toEqual(full.road)
    }
  }
})
