import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { lightBalance } from './atmosphere'
import { crossingAt } from './crossings'
import {
  type CutColumn,
  closedRows,
  cutAt,
  cutColumn,
  cutFaceSteps,
  cutFaces,
  cutFoot,
  cutGround,
  cutLands,
  cutLayout,
  cutRows,
  cutShade,
  cutShadeLine,
  cutShadeSteps,
  cutSolids,
  cutSurface,
  stoneOnly,
  tonesFor,
} from './cut-face'
import { growthOf } from './cut-growth'
import { cutLook } from './cut-look'
import { guardRailMaterial, guardRailSteps, guardRails, railLook } from './guard-rail'
import { kerbSteps, kerbs } from './kerbs'
import type { Landscape } from './landscapes'
import { roadCoordinates, roadLayout, roadPoint } from './road'
import { chevronSpots } from './roadside'
import { eachSpot } from './solid-drawn'
import { finished } from './steps'
import { waterfallsNear } from './waterfalls'
import { defaults, World } from './world'

const tile = 120
const seeded = (landscape: Landscape, more = {}) =>
  new World({ ...defaults, landscape, seed: 42, ...more })

function columns(world: World, side: number, from: number, to: number) {
  const list: CutColumn[] = []
  for (let index = from; index < to; index++) {
    const column = cutColumn(world, index, side)
    if (column) list.push(column)
  }
  return list
}

function placedCorners(parts: THREE.BufferGeometry[], start: number) {
  return parts.flatMap((part) => {
    const position = part.getAttribute('position')
    return Array.from({ length: position.count }, (_, index) => [
      position.getX(index),
      position.getY(index),
      start - position.getZ(index),
    ])
  })
}

test('every landscape has cut faces beside its road and turning rocks off removes them', () => {
  for (const landscape of cutLands) {
    const world = seeded(landscape)
    let faces = 0
    for (let start = 3000; start < 7200; start += tile) faces += cutFaces(world, start, tile).length
    expect(faces).toBeGreaterThan(2)
    const bare = seeded(landscape, { rocks: false })
    expect(cutFaces(bare, 5160, tile)).toHaveLength(0)
    expect(cutSolids(bare, 5160, tile)).toHaveLength(0)
  }
})

test('a full face stands in front of the ground it covers and stays off the carriageway', () => {
  for (const landscape of cutLands) {
    const world = seeded(landscape)
    const tones = tonesFor(world)
    let seen = 0
    for (const side of [-1, 1])
      for (const column of columns(world, side, 4000, 9600)) {
        const rows = cutRows(world, column, side, tones)
        const foot = rows[0]
        const back = rows.at(-1)
        if (!foot || !back) throw new Error('A face has no rows')
        expect(foot.y).toBeLessThan(cutGround(column, foot.away) - cutLayout.bury + 1e-6)
        expect(back.y).toBeLessThan(cutGround(column, back.away))
        for (const row of rows) expect(row.away).toBeGreaterThanOrEqual(cutLayout.front - 1e-9)
        if (column.presence < 1) continue
        seen++
        for (const row of rows.slice(1, -1))
          expect(row.y).toBeGreaterThan(cutGround(column, row.away) - 0.12)
      }
    expect(seen).toBeGreaterThan(20)
  }
})

test('neighbouring tiles meet on the same corners', () => {
  let shared = 0
  for (const landscape of ['alpine', 'jungle', 'forest'] as const) {
    const world = seeded(landscape)
    const tones = tonesFor(world)
    const edge = world.roadway.halfWidth + roadLayout.verge
    for (let border = 3600; border < 6000; border += tile) {
      const falls = waterfallsNear(world, border)
      const middle = border / cutLayout.column
      for (const side of [-1, 1]) {
        const [before, seam, after] = [-1, 0, 1].map((step) =>
          cutColumn(world, middle + step, side, falls),
        )
        if (!before || !seam || !after) continue
        const sheets = [border - tile, border].map((start) =>
          placedCorners(cutFaces(world, start, tile), start),
        )
        for (const row of cutRows(world, seam, side, tones)) {
          const point = roadPoint(world.road(seam.s), seam.s, side * (edge + row.away))
          for (const sheet of sheets) {
            const gap = Math.min(
              ...sheet.map(([x = 0, y = 0, s = 0]) =>
                Math.hypot(x - point.x, y - seam.level - row.y, s - point.s),
              ),
            )
            expect(gap).toBeLessThan(0.002)
            shared++
          }
        }
      }
    }
  }
  expect(shared).toBeGreaterThan(400)
})

function frontsOf(world: World, start: number, side: number) {
  const { low, high } = cutLayout.solid
  const edge = world.roadway.halfWidth + roadLayout.verge
  const cell = 0.25
  const drawn = new Map<number, number>()
  for (const face of cutFaces(world, start, tile))
    eachSpot(stoneOnly(face), null, 0.1, (x, y, z) => {
      const { s, distance } = roadCoordinates(world, x, start - z)
      if (Math.sign(distance) !== side) return
      const spot = roadPoint(world.road(s), s, side * (edge + 1))
      const over = y - world.height(spot.x, spot.s)
      if (over < low || over > high) return
      const key = Math.round(s / cell)
      drawn.set(key, Math.min(drawn.get(key) ?? 99, Math.abs(distance) - edge))
    })
  const solids = cutSolids(world, start, tile).flatMap(({ x, s: along, radius }) => {
    const { s, distance } = roadCoordinates(world, x, along)
    return Math.sign(distance) === side ? [{ s, away: Math.abs(distance) - edge, radius }] : []
  })
  return [...drawn].map(([key, front]) => {
    const s = key * cell
    let sunk = 99
    let ahead = 99
    for (const { s: along, away, radius } of solids) {
      sunk = Math.min(sunk, Math.max(0, Math.hypot(along - s, away - front) - radius))
      if (Math.abs(along - s) < radius)
        ahead = Math.min(ahead, away - Math.sqrt(radius ** 2 - (along - s) ** 2))
    }
    return { s, sunk, early: Math.max(0, front - ahead) }
  })
}

test.each([...cutLands])('the rock of %s is solid where it is drawn', (landscape) => {
  const world = seeded(landscape)
  const sunk: number[] = []
  const early: number[] = []
  for (let start = 1200; start < 6000 && sunk.length < 400; start += tile)
    for (const side of [-1, 1])
      for (const front of frontsOf(world, start, side)) {
        if (front.s < start + 2 || front.s > start + tile - 2) continue
        sunk.push(front.sunk)
        early.push(front.early)
      }
  const most = (gaps: number[], share: number) =>
    gaps.sort((a, b) => a - b)[Math.floor(gaps.length * share)] ?? 99
  expect(sunk.length).toBeGreaterThan(200)
  expect(most(sunk, 0.95)).toBeLessThan(0.15)
  expect(most(sunk, 0.99)).toBeLessThan(0.5)
  expect(most(early, 0.96)).toBeLessThan(0.35)
})

test('faces keep clear of crossings and of chevron boards', () => {
  for (const landscape of ['alpine', 'fjord', 'forest'] as const) {
    const world = seeded(landscape)
    for (const side of [-1, 1])
      for (const column of columns(world, side, 0, 8000))
        expect(crossingAt(world, column.s, cutLayout.crossing)).toBeNull()
    for (const spot of chevronSpots(world, 0, 6000)) {
      if (spot.railed) continue
      const foot = cutFoot(world, spot.s, spot.side)
      const { distance } = roadCoordinates(world, spot.x, spot.s)
      const edge = world.roadway.halfWidth + roadLayout.verge
      if (foot !== null) expect(edge + foot).toBeGreaterThan(Math.abs(distance) + 0.29)
    }
  }
})

test('steel, stone, earth and turf are told apart by the length of their normals', () => {
  const world = seeded('jungle')
  const code = growthOf(world)?.code ?? 0
  const kinds = new Set<number>()
  for (let start = 4800; start < 7200; start += tile) {
    for (const part of guardRails(world, start, tile)) {
      const normal = part.getAttribute('normal')
      for (let index = 0; index < normal.count; index++) {
        const length = Math.hypot(normal.getX(index), normal.getY(index), normal.getZ(index))
        expect(length).toBeGreaterThan(0.99)
        expect(length).toBeLessThan(1.4)
      }
    }
    for (const part of cutFaces(world, start, tile)) {
      const normal = part.getAttribute('normal')
      for (let index = 0; index < normal.count; index++) {
        const length = Math.hypot(normal.getX(index), normal.getY(index), normal.getZ(index))
        expect(length).toBeGreaterThan(cutSurface.drilled - 0.01)
        kinds.add(Math.round(length) - code)
      }
    }
  }
  for (const kind of [cutSurface.rock, cutSurface.earth, cutSurface.turf, cutSurface.blade])
    expect(kinds.has(kind)).toBe(true)
})

test('faces share the batch and the shader of the rails', () => {
  const world = seeded('alpine')
  let mixed = 0
  for (let start = 2040; start < 3600; start += tile) {
    const parts = finished(guardRailSteps(world, start, tile))
    const steel = guardRails(world, start, tile).length
    if (!steel || parts.length === steel) continue
    const merged = mergeGeometries(parts)
    expect(merged).not.toBeNull()
    expect(Object.keys(merged.attributes).sort()).toEqual(['color', 'normal', 'position'])
    mixed++
  }
  expect(mixed).toBeGreaterThan(0)
  const material = guardRailMaterial({ value: null })
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  expect(material.customProgramCacheKey()).toBe('galvanised-rail-spangle-grime')
  expect(material.defines).toEqual({ STANDARD: '' })
  expect(shader.vertexShader).toContain('railSurface = length(normal);')
  expect(shader.fragmentShader).toContain('if (cutStone)')
  expect(cutLook.settle.to - cutLook.settle.from).toBeGreaterThan(50)
  material.dispose()
})

test('no stretch of face repeats along the road and the faces stay cheap', () => {
  for (const landscape of cutLands) {
    const world = seeded(landscape)
    const tones = tonesFor(world)
    const seen = new Set<string>()
    let stretches = 0
    let most = 0
    for (let start = 3000; start < 7200; start += tile) {
      let triangles = 0
      for (const part of cutFaces(world, start, tile)) triangles += (part.index?.count ?? 0) / 3
      most = Math.max(most, triangles)
      const list = columns(world, 1, start / 0.75, start / 0.75 + 12)
      if (list.length < 12) continue
      stretches++
      const level = list[0]?.base ?? 0
      seen.add(
        list
          .map((column) =>
            cutRows(world, column, 1, tones)
              .slice(2, 6)
              .map((row) => (row.away - level).toFixed(1))
              .join(','),
          )
          .join(';'),
      )
    }
    expect(seen.size).toBe(stretches)
    expect(most).toBeLessThan(18000)
  }
})

test('rock takes the same share of the sky as the ground beside it', () => {
  const material = guardRailMaterial({ value: null })
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  expect(cutLook.sky * railLook.reflection).toBeCloseTo(lightBalance.environment, 6)
  const maps = shader.fragmentShader.indexOf('#include <lights_fragment_maps>')
  const share = shader.fragmentShader.indexOf(`iblIrradiance *= ${cutLook.sky.toFixed(3)}`)
  expect(share).toBeGreaterThan(maps)
  expect(share).toBeLessThan(shader.fragmentShader.indexOf('#include <lights_fragment_end>'))
})

test('kerb stones and face solids come out of the same step in order', () => {
  const world = seeded('fjord')
  for (let start = 4800; start < 5400; start += tile) {
    const both = finished(kerbSteps(world, start, tile))
    const edging = kerbs(world, start, tile)
    const shade = finished(cutShadeSteps(world, start, tile))
    expect(both.stones.length).toBe(edging.stones.length + shade.length)
    expect(both.solids).toEqual([...edging.solids, ...cutSolids(world, start, tile)])
  }
})

test('a low hidden strip behind every face lets a cutting shade the road', () => {
  for (const landscape of cutLands) {
    const world = seeded(landscape)
    const edge = world.roadway.halfWidth + roadLayout.verge
    let shaded = 0
    for (let start = 3000; start < 7200; start += tile) {
      const strips = finished(cutShadeSteps(world, start, tile))
      const faces = cutFaces(world, start, tile)
      expect(strips.length).toBe(faces.length ? 2 : 0)
      const [strip] = strips
      if (!strip) continue
      expect(Object.keys(strip.attributes).sort()).toEqual(['color', 'normal', 'position'])
      expect((strip.index?.count ?? 0) / 3).toBeLessThanOrEqual(4 * 90 * 2)
      const position = strip.getAttribute('position')
      const index = strip.index as THREE.BufferAttribute
      const corner = (at: number) =>
        new THREE.Vector3().fromBufferAttribute(position, index.getX(at))
      for (let at = 0; at < index.count; at += 3) {
        const [a, b, c] = [corner(at), corner(at + 1), corner(at + 2)]
        const facing = b.sub(a).cross(c.sub(a))
        expect(facing.y).toBeGreaterThan(0)
      }
      for (let at = 2; at < position.count; at += 3) {
        const s = start - position.getZ(at)
        const { distance, s: along } = roadCoordinates(world, position.getX(at), s)
        const side = Math.sign(distance)
        const near = Math.round(along / cutLayout.column)
        const lips = Array.from({ length: 7 }, (_, step) =>
          cutAt(world, near + step - 3, side),
        ).flatMap((cut) => {
          const lip = cut?.rows.at(-2)
          return cut && lip ? [{ y: cut.column.level + lip.y, away: edge + lip.away }] : []
        })
        const own = lips.find((lip) => Math.abs(lip.y - cutShade.under - position.getY(at)) < 1e-3)
        if (!own) throw new Error('A strip stands without a face')
        expect(Math.abs(distance)).toBeGreaterThan(own.away)
        shaded++
      }
    }
    expect(shaded).toBeGreaterThan(10)
    expect(finished(cutShadeSteps(seeded(landscape, { rocks: false }), 5160, tile))).toEqual([])
  }
})

test('fine teeth on the hidden strip break up the shadow stairs without showing', () => {
  const { pitch, rise } = cutShade.tooth
  expect(rise).toBeLessThan(cutShade.under / 4)
  for (const landscape of cutLands) {
    const world = seeded(landscape)
    let teeth = 0
    for (let start = 3000; start < 7200; start += tile) {
      const [strip, comb] = finished(cutShadeSteps(world, start, tile))
      if (!strip || !comb) continue
      expect(((comb.index?.count ?? 0) + (strip.index?.count ?? 0)) / 3).toBeLessThan(1600)
      const position = comb.getAttribute('position')
      const index = comb.index as THREE.BufferAttribute
      for (let at = 0; at < index.count; at += 3) {
        const [a, b, c] = [0, 1, 2].map((corner) =>
          new THREE.Vector3().fromBufferAttribute(position, index.getX(at + corner)),
        ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
        const [peak, foot] = index.getX(at + 1) === index.getX(at) + 1 ? [b, c] : [c, b]
        expect(peak.y - (a.y + foot.y) / 2).toBeCloseTo(rise, 4)
        const wide = Math.hypot(foot.x - a.x, foot.z - a.z)
        expect(wide).toBeGreaterThan(pitch * 0.6)
        expect(wide).toBeLessThan(pitch * 1.5)
        expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0)
        teeth++
      }
    }
    expect(teeth).toBeGreaterThan(500)
  }
})

test('faces built side by side in slices equal faces built in one go', () => {
  for (const landscape of cutLands) {
    const arrays = (parts: THREE.BufferGeometry[]) =>
      parts.map((part) => [
        ...['position', 'normal', 'color'].map((name) => part.getAttribute(name).array),
        part.index?.array,
      ])
    const starts = [5160, 5280, 5400]
    const alone = starts.map((start) => arrays(cutFaces(seeded(landscape), start, tile)))
    const world = seeded(landscape)
    const builds = starts.map((start) => cutFaceSteps(world, start, tile))
    const done = new Map<number, THREE.BufferGeometry[]>()
    let slices = 0
    while (done.size < builds.length)
      for (const [at, build] of builds.entries()) {
        if (done.has(at)) continue
        const step = build.next()
        slices++
        if (step.done) done.set(at, step.value)
      }
    for (const at of starts.keys()) expect(arrays(done.get(at) ?? [])).toEqual(alone[at] ?? [])
    expect(slices).toBeGreaterThan(900)
  }
})

test('the hidden strip never comes through the face or the slope in front of it', () => {
  for (const landscape of cutLands) {
    const world = seeded(landscape)
    let least = Number.POSITIVE_INFINITY
    let bare = Number.NEGATIVE_INFINITY
    for (const side of [-1, 1])
      for (let index = 1700; index < 9000; index++) {
        const cuts = [-1, 0, 1].map((step) => cutAt(world, index + step, side))
        const own = cuts[1]
        if (!own) continue
        const line = cutShadeLine(own, [cuts[0], cuts[2]]) ?? []
        for (const [at, [away, y]] of line.entries()) {
          const [further, higher] = line[at + 1] ?? [away, y]
          for (const share of [0, 0.25, 0.5, 0.75])
            bare = Math.max(
              bare,
              y + (higher - y) * share - cutGround(own.column, away + (further - away) * share),
            )
          for (const row of own.rows.slice(0, -1))
            if (row.y >= y && row.y <= higher && higher > y)
              least = Math.min(
                least,
                away + ((further - away) * (row.y - y)) / (higher - y) - row.away,
              )
        }
      }
    expect(least).toBeGreaterThan(cutShade.hidden - 1e-6)
    expect(least).toBeLessThan(1)
    expect(bare).toBeLessThan(0.15)
  }
})

test('a face that stops runs down into the ground instead of ending in the air', () => {
  for (const landscape of cutLands) {
    const world = seeded(landscape)
    const edge = world.roadway.halfWidth + roadLayout.verge
    let ends = 0
    for (let start = 3600; start < 12000 && ends < 6; start += tile) {
      const corners = placedCorners(cutFaces(world, start, tile), start)
      const first = start / cutLayout.column
      for (const side of [-1, 1])
        for (let index = first + 1; index < first + tile / cutLayout.column; index++) {
          const cut = cutAt(world, index, side)
          if (!cut) continue
          for (const end of [-1, 1]) {
            if (cutAt(world, index + end, side)) continue
            ends++
            const { s, level } = cut.column
            const road = world.road(s)
            for (const row of closedRows(world, cut, side, end)) {
              const point = roadPoint(road, s, side * (edge + row.away))
              const x = point.x - Math.sin(road.yaw) * row.along
              const on = point.s + Math.cos(road.yaw) * row.along
              expect(level + row.y).toBeLessThan(world.height(x, on) - 0.3)
              const gap = Math.min(
                ...corners.map(([cx = 0, cy = 0, cs = 0]) =>
                  Math.hypot(cx - x, cy - level - row.y, cs - on),
                ),
              )
              expect(gap).toBeLessThan(0.002)
            }
          }
        }
    }
    expect(ends).toBeGreaterThan(1)
  }
})

test('the approved faces are unchanged', () => {
  const approved = {
    alpine: [107734, 163372, 33638609.9, 448916.7, 61847.8],
    fjord: [22902, 22478, 3196828.5, 126919.9, 8206.7],
  } as const
  for (const [landscape, sums] of Object.entries(approved)) {
    const world = seeded(landscape as Landscape)
    const found = [0, 0, 0, 0, 0]
    const add = (at: number, value: number) => {
      found[at] = (found[at] ?? 0) + value
    }
    for (let start = 4800; start < 8400; start += tile)
      for (const part of cutFaces(world, start, tile)) {
        add(0, part.getAttribute('position').count)
        add(1, (part.index?.count ?? 0) / 3)
        for (const [at, name] of ['position', 'normal', 'color'].entries())
          for (const value of part.getAttribute(name).array) add(at + 2, Math.abs(value))
      }
    for (const [at, sum] of sums.entries())
      expect(Math.abs((found[at] ?? 0) - sum)).toBeLessThan(at < 2 ? 0.5 : 0.2)
  }
})
