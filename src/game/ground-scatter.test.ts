import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { groundGeometry } from './ground'
import { groundLayout } from './ground-grid'
import { GroundSampler } from './ground-sample'
import {
  GroundScatter,
  type ScatterGround,
  type ScatterRing,
  scatterCells,
  scatterHash,
  scatterLayout,
  scatterPiece,
  scatterShapes,
} from './ground-scatter'
import { type Landscape, landscapeIds, landscapeProfiles } from './landscapes'
import { originLayout } from './origin'
import { roadCoordinates, roadways } from './road'
import type { ScatterPalette, Scene } from './scenes/scene'
import { defaults, World } from './world'

const straight = {
  roadway: roadways.normal,
  road: () => ({ x: 0, y: 2, dx: 0, dy: 0, yaw: 0, bank: 0 }),
}
const meadow: ScatterGround = {
  sampler: () => ({ sample: () => 2 }),
  shade: () => 1,
  kept: () => false,
}
const paletteOf = (landscape: Landscape) => (landscapeProfiles[landscape] as Scene).scatter
const scattered = landscapeIds.filter((landscape) => paletteOf(landscape))

function laid(landscape: Landscape, world = straight, ground = meadow) {
  const scatter = new GroundScatter(world, ground)
  scatter.use(paletteOf(landscape))
  return scatter as GroundScatter & { near: ScatterRing; far: ScatterRing }
}

function cellsOf(ring: ScatterRing) {
  const { array } = ring.buffer
  const { z } = ring.mesh.parent?.position ?? { z: 0 }
  return Array.from({ length: ring.cells }, (_, slot) => {
    const [x = 0, height = 0, depth = 0, cover = 0, slopeX = 0, slopeZ = 0, distance = 0, sin = 0] =
      array.subarray(slot * 8, slot * 8 + 8)
    return { x, height, s: -z - depth, cover, slopeX, slopeZ, distance, sin }
  })
}

const named = (ring: ScatterRing) =>
  cellsOf(ring)
    .map((cell) => `${cell.x}/${cell.s}`)
    .sort()

test('a piece is always the same for its cell and number, and the same after an origin step', () => {
  expect(scatterHash(12, -7, 3)).toEqual(scatterHash(12, -7, 3))
  expect(scatterHash(12, -7, 3)).toEqual(scatterHash(12, originLayout.step * 9 - 7, 3))
  const seen = new Set<string>()
  const sums = [0, 0, 0, 0, 0, 0]
  let count = 0
  for (let column = -20; column < 20; column++)
    for (let row = -20; row < 20; row++)
      for (let index = 0; index < scatterLayout.near; index++) {
        const bits = scatterHash(column, row, index)
        for (const [at, value] of bits.entries()) {
          expect(value >= 0 && value < 1).toBe(true)
          sums[at] = (sums[at] ?? 0) + value
        }
        seen.add(bits.join())
        count++
      }
  expect(seen.size).toBe(count)
  for (const sum of sums) expect(sum / count).toBeCloseTo(0.5, 1)
  expect(scatterHash(0, 0, 0)).toEqual(scatterHash(1024, -1024, 0))
})

test('the piece hash keeps the values the shader works out with unsigned numbers', () => {
  const wrap = (value: bigint) => value & 0xffffffffn
  for (const [column, row, index] of [
    [0, 0, 0],
    [1023, 512, 15],
    [-3, 77, 4],
  ] as const) {
    let v = [column & 1023, row & 1023, index].map((value) =>
      wrap(BigInt(value) * 1664525n + 1013904223n),
    ) as [bigint, bigint, bigint]
    const mix = () => {
      v[0] = wrap(v[0] + v[1] * v[2])
      v[1] = wrap(v[1] + v[2] * v[0])
      v[2] = wrap(v[2] + v[0] * v[1])
    }
    mix()
    v = v.map((value) => value ^ (value >> 16n)) as typeof v
    mix()
    expect(scatterHash(column, row, index)).toEqual(
      v.flatMap((value) => [Number(value & 65535n) / 65536, Number(value >> 16n) / 65536]) as never,
    )
  }
})

test.each(scattered)('%s lays no piece on a straight road or within its margin', (landscape) => {
  const palette = paletteOf(landscape) as ScatterPalette
  const scatter = laid(landscape)
  scatter.update(0.4, 300.2, true)
  const shape = scatterShapes()
  const reach = [shape.position, shape.scatterTwig, shape.scatterCone].map((form) => {
    let most = 0
    for (let index = 0; index < 8; index++)
      most = Math.max(most, Math.hypot(form.getX(index), form.getZ(index) * 1.25))
    return most
  })
  for (const most of reach) expect(most).toBeLessThanOrEqual(scatterLayout.spread)
  let kept = 0
  let dropped = 0
  for (const ring of [scatter.near, scatter.far])
    for (const cell of cellsOf(ring))
      for (let index = 0; index < ring.pieces; index++) {
        const piece = scatterPiece(
          palette,
          straight.roadway.halfWidth,
          Math.floor(cell.x),
          Math.floor(cell.s),
          index,
          cell,
        )
        if (!piece.size) {
          dropped++
          continue
        }
        kept++
        expect(Math.abs(piece.x) - piece.size * scatterLayout.spread).toBeGreaterThanOrEqual(
          straight.roadway.halfWidth + scatterLayout.clear - 1e-6,
        )
        expect(piece.size).toBeLessThanOrEqual(0.2)
        expect(piece.size).toBeGreaterThan(0.02)
      }
  expect(dropped).toBeGreaterThan(200)
  expect(kept).toBeGreaterThan(5000)
  scatter.dispose()
})

test('pieces keep off the asphalt on the bends of a real road', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  const palette = paletteOf('alpine') as ScatterPalette
  const { halfWidth } = world.roadway
  for (let s = 0; s < 3000; s += 1) {
    const road = world.road(s)
    for (const side of [-1, 1]) {
      const column = Math.floor(road.x + side * halfWidth)
      const at = roadCoordinates(world, column + 0.5, s + 0.5)
      const cell = { distance: at.distance, sin: Math.sin(at.road.yaw), cover: 1 }
      for (let index = 0; index < palette.near; index++) {
        const piece = scatterPiece(palette, halfWidth, column, s, index, cell)
        if (!piece.size) continue
        const { distance } = roadCoordinates(world, piece.x, piece.s)
        expect(Math.abs(distance)).toBeGreaterThan(halfWidth + 0.1)
      }
    }
  }
})

test.each(scattered)('%s draws as many pieces a cell as its palette asks for', (landscape) => {
  const palette = paletteOf(landscape) as ScatterPalette
  const scatter = laid(landscape)
  expect(scatter.group.children).toHaveLength(2)
  expect(scatter.near.pieces).toBe(palette.near)
  expect(scatter.far.pieces).toBe(palette.far)
  expect(palette.near).toBeLessThanOrEqual(scatterLayout.near)
  expect(palette.far).toBeLessThanOrEqual(scatterLayout.far)
  expect(palette.pieces.length).toBeLessThanOrEqual(scatterLayout.kinds)
  const share = palette.pieces.map(() => 0)
  let total = 0
  for (let column = 20; column < 80; column++)
    for (let row = 0; row < 60; row++)
      for (let index = 0; index < palette.near; index++) {
        const cell = { distance: column, sin: 0, cover: 1 }
        const piece = scatterPiece(palette, 4, column, row, index, cell)
        share[piece.kind] = (share[piece.kind] ?? 0) + 1
        total++
      }
  const asked = palette.pieces.reduce((sum, piece) => sum + piece.share, 0)
  for (const [kind, piece] of palette.pieces.entries())
    expect((share[kind] ?? 0) / total).toBeCloseTo(piece.share / asked, 1)
  for (const { mesh } of [scatter.near, scatter.far]) {
    expect(mesh.castShadow).toBe(false)
    expect(mesh.receiveShadow).toBe(true)
    expect(mesh.material).toBe(scatter.near.mesh.material)
  }
  scatter.dispose()
})

test('cones lie only under a crown', () => {
  const palette = paletteOf('alpine') as ScatterPalette
  const cones = (cover: number) => {
    let count = 0
    for (let row = 0; row < 200; row++)
      for (let index = 0; index < palette.near; index++) {
        const piece = scatterPiece(palette, 4, 30, row, index, { distance: 30, sin: 0, cover })
        if (piece.size && palette.pieces[piece.kind]?.shape === 'cone') count++
      }
    return count
  }
  expect(cones(0)).toBe(0)
  expect(cones(0.34)).toBeGreaterThan(500)
})

test('moving one metre samples and writes only the new row of cells', () => {
  const scatter = laid('desert')
  scatter.update(0.5, 100.5, true)
  const all = scatterCells.near + scatterCells.far
  expect(scatter.sampled).toBe(all)
  scatter.update(0.9, 100.9, true)
  expect(scatter.sampled).toBe(all)
  const before = new Set([...named(scatter.near), ...named(scatter.far)])
  const wrote = { near: scatter.near.written, far: scatter.far.written }
  scatter.update(0.9, 101.1, true)
  const after = new Set([...named(scatter.near), ...named(scatter.far)])
  const entered = [...after].filter((name) => !before.has(name))
  expect(after.size).toBe(all)
  expect(scatter.sampled - all).toBe(entered.length)
  expect(entered.length).toBeLessThanOrEqual(scatterLayout.reach * 2 + 1)
  expect(entered.length).toBeGreaterThan(scatterLayout.reach)
  const nearRow = scatter.near.written - wrote.near
  expect(nearRow).toBeLessThanOrEqual(scatterLayout.dense * 2 + 1)
  expect(scatter.far.written - wrote.far).toBe(entered.length + nearRow)
  scatter.dispose()
})

test('a long wandering drive leaves the same cells as arriving there at once', () => {
  const ground: ScatterGround = {
    sampler: () => ({ sample: (x, s) => 5 + x * 0.1 + s * 0.001 }),
    shade: (x) => (Math.floor(x) % 2 ? 0 : 0.2),
    kept: (x) => x > 30 && x < 33,
  }
  const driven = laid('desert', straight, ground)
  let x = 0
  let s = 900
  for (let step = 0; step < 900; step++) {
    x += Math.sin(step / 40) * 1.7
    s += Math.cos(step / 90) * 2.3 + 0.8
    driven.update(x, s, true)
  }
  const placed = laid('desert', straight, ground)
  placed.update(x, s, true)
  for (const ring of ['near', 'far'] as const) {
    expect(named(driven[ring])).toEqual(named(placed[ring]))
    for (const cell of cellsOf(driven[ring])) {
      expect(cell.height).toBeCloseTo(5 + cell.x * 0.1 + cell.s * 0.001, 3)
      expect(cell.cover === -1).toBe(cell.x > 30 && cell.x < 33)
    }
  }
  expect(Math.abs(driven.group.position.z)).toBeGreaterThan(0)
  driven.dispose()
  placed.dispose()
})

test('cells wait for ground that is not built yet', () => {
  let built = false
  const scatter = laid('desert', straight, {
    ...meadow,
    sampler: () => (built ? { sample: () => 2 } : null),
  })
  scatter.update(0, 50, true)
  expect(scatter.sampled).toBe(0)
  for (const cell of cellsOf(scatter.near)) expect(cell.cover).toBe(-1)
  built = true
  scatter.update(0, 50, true)
  expect(scatter.sampled).toBe(scatterCells.near + scatterCells.far)
  scatter.dispose()
})

test('forest and jungle create nothing, and leaving a scattered scene removes everything', () => {
  for (const landscape of ['forest', 'jungle'] as const) {
    const scatter = laid(landscape)
    scatter.update(0, 0, true)
    expect(scatter.group.children).toHaveLength(0)
    expect(scatter.near).toBeNull()
    expect(scatter.far).toBeNull()
    expect(scatter.material).toBeNull()
    expect(scatter.sampled).toBe(0)
  }
  const scatter = laid('canyon')
  scatter.use(paletteOf('forest'))
  expect(scatter.group.children).toHaveLength(0)
  scatter.dispose()
})

test('stones and cones have twelve faces, twigs have four, and every face looks outward', () => {
  const shape = scatterShapes()
  const corner = (form: THREE.BufferAttribute, at: number) =>
    new THREE.Vector3().fromBufferAttribute(form, shape.index.getX(at))
  for (const [form, faces] of [
    [shape.position, 12],
    [shape.scatterTwig, 4],
    [shape.scatterCone, 12],
  ] as const) {
    const middle = new THREE.Vector3()
    for (let index = 0; index < 8; index++)
      middle.add(new THREE.Vector3().fromBufferAttribute(form, index).divideScalar(8))
    let live = 0
    for (let at = 0; at < 36; at += 3) {
      const [a, b, c] = [corner(form, at), corner(form, at + 1), corner(form, at + 2)]
      const normal = b.clone().sub(a).cross(c.clone().sub(a))
      if (normal.length() < 1e-9) continue
      live++
      expect(normal.dot(a.clone().sub(middle))).toBeGreaterThan(0)
    }
    expect(live).toBe(faces)
  }
})

test('pieces rest on the rendered ground', () => {
  for (const landscape of scattered) {
    const world = new World({ ...defaults, landscape })
    const palette = paletteOf(landscape) as ScatterPalette
    const samplers = new Map<number, GroundSampler>()
    const sampler = (s: number) => {
      const start = Math.floor(s / groundLayout.tileLength) * groundLayout.tileLength
      let found = samplers.get(start)
      if (!found) {
        const tone = new THREE.Color()
        found = new GroundSampler(
          groundGeometry(world, start, tone, tone),
          start,
          groundLayout.fullRows,
        )
        samplers.set(start, found)
      }
      return found
    }
    const scatter = laid(landscape, world as never, { ...meadow, sampler })
    const gaps: number[] = []
    for (const s of [420, 910, 1530]) {
      scatter.update(world.road(s).x + 5, s, true)
      for (const cell of cellsOf(scatter.near)) {
        if (cell.cover < 0) continue
        const [column, row] = [Math.floor(cell.x), Math.floor(cell.s)]
        for (let index = 0; index < palette.near; index++) {
          const piece = scatterPiece(palette, world.roadway.halfWidth, column, row, index, cell)
          if (!piece.size) continue
          const height =
            cell.height + cell.slopeX * (piece.x - cell.x) - cell.slopeZ * (piece.s - cell.s)
          gaps.push(Math.abs(height - sampler(piece.s).sample(piece.x, piece.s)))
        }
      }
    }
    gaps.sort((a, b) => a - b)
    const at = (share: number) => gaps[Math.floor((gaps.length - 1) * share)] ?? 1
    expect(gaps.length).toBeGreaterThan(5000)
    expect(at(0.5)).toBeLessThan(0.005)
    expect(at(0.9)).toBeLessThan(0.015)
    expect(at(0.99)).toBeLessThan(0.04)
    scatter.dispose()
  }
})
