import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { planBoulders, planFarFlora, planFlora, stoneSeat } from './boulders'
import {
  type CutColumn,
  cutAt,
  cutFaces,
  cutGround,
  cutLands,
  cutPlantSteps,
  cutSurface,
} from './cut-face'
import { bankAt, growthOf, growths, strandsOf, wildClear } from './cut-growth'
import { cutLook, cutSurfaceShader } from './cut-look'
import { planCuttings } from './cuttings'
import { type Landscape, landscapeIds, landscapeProfiles } from './landscapes'
import { roadCoordinates, roadLayout } from './road'
import { vergeRubble } from './scrub'
import { finished } from './steps'
import { screeApron } from './talus'
import { defaults, World } from './world'

const tile = 120
const wild = ['forest', 'jungle'] as const
const seeded = (landscape: Landscape, more = {}) =>
  new World({ ...defaults, landscape, seed: 42, ...more })

function* faces(world: World, from = 1600, to = 11000) {
  for (const side of [-1, 1])
    for (let index = from; index < to; index++) {
      const cut = cutAt(world, index, side)
      if (cut) yield { ...cut, side }
    }
}

const slant = (rows: readonly { away: number; y: number }[], at: number) =>
  Math.hypot(
    (rows[at]?.y ?? 0) - (rows[at - 1]?.y ?? 0),
    (rows[at]?.away ?? 0) - (rows[at - 1]?.away ?? 0),
  )

test('only the forest and the jungle are overgrown', () => {
  expect(Object.keys(growths).sort()).toEqual([...wild])
  for (const landscape of cutLands) {
    const world = seeded(landscape)
    const codes = new Set<boolean>()
    for (const { rows } of faces(world, 4000, 6000))
      for (const row of rows) codes.add(row.surface > cutLook.wild.from)
    expect([...codes]).toEqual([growthOf(world) !== undefined])
  }
})

test('about a third of the forest face is earth bank and the rest is rock', () => {
  const world = seeded('forest')
  const growth = growthOf(world)
  if (!growth) throw new Error('The forest has no growth')
  let columns = 0
  let banks = 0
  for (const { column, side } of faces(world, 1600, 16000)) {
    columns++
    if (bankAt(growth, column.s, side, world.shapeSeed) > 0.5) banks++
  }
  expect(columns).toBeGreaterThan(4000)
  expect(banks / columns).toBeGreaterThan(0.26)
  expect(banks / columns).toBeLessThan(0.4)
})

test('green covers more than half of the jungle face and a good part of the forest face', () => {
  for (const [landscape, least, most] of [
    ['forest', 0.4, 0.7],
    ['jungle', 0.6, 0.85],
  ] as const) {
    let area = 0
    let green = 0
    for (const { rows } of faces(seeded(landscape)))
      for (let row = 1; row < rows.length - 4; row++) {
        const size = slant(rows, row)
        area += size
        if ((rows[row]?.tone[2] ?? 0) > 0.5) green += size
      }
    expect(green / area).toBeGreaterThan(least)
    expect(green / area).toBeLessThan(most)
  }
})

test('forest rock bulges by very different amounts and has no square steps', () => {
  const world = seeded('forest')
  const growth = growthOf(world)
  if (!growth) throw new Error('The forest has no growth')
  const stands: number[] = []
  let flat = 0
  let steps = 0
  let before: { column: CutColumn; rows: readonly { away: number; y: number }[] } | null = null
  for (const { column, rows, side } of faces(world)) {
    if (column.presence === 1 && bankAt(growth, column.s, side, world.shapeSeed) < 0.05)
      for (let row = 1; row < growth.body; row++) {
        const away = rows[row]?.away ?? 0
        const y = rows[row]?.y ?? 0
        stands.push(y - cutGround(column, away))
        if (before?.column.index !== column.index - 1) continue
        steps++
        if (y + column.level === (before.rows[row]?.y ?? 0) + before.column.level) flat++
      }
    before = { column, rows }
  }
  stands.sort((a, b) => a - b)
  const at = (share: number) => stands[Math.floor(stands.length * share)] ?? 0
  expect(stands.length).toBeGreaterThan(5000)
  expect(at(0.9) - at(0.1)).toBeGreaterThan(0.6)
  expect(flat / steps).toBeLessThan(0.01)
})

test('a grown face keeps clear of the ground behind it', () => {
  for (const landscape of wild)
    for (const { column, rows } of faces(seeded(landscape))) {
      if (column.presence < 1) continue
      for (const row of rows.slice(1, -5)) {
        if (row.away <= 1.2 + 1e-9) continue
        expect(cutGround(column, row.away + wildClear * 0.9)).toBeLessThan(row.y + 0.25)
      }
    }
})

test('grown faces have outward normals that carry their surface', () => {
  for (const landscape of wild) {
    const world = seeded(landscape)
    const { code } = growthOf(world) as { code: number }
    const normal = new THREE.Vector3()
    const kinds = new Set<number>()
    for (let start = 4800; start < 6000; start += tile)
      for (const part of cutFaces(world, start, tile)) {
        const attribute = part.getAttribute('normal')
        for (let index = 0; index < attribute.count; index++) {
          normal.fromBufferAttribute(attribute, index)
          expect(normal.y).toBeGreaterThan(0)
          const kind = normal.length() - code
          expect(kind).toBeGreaterThan(cutSurface.rock - 0.01)
          expect(kind).toBeLessThan(cutSurface.blade + 0.01)
          kinds.add(Math.round(kind))
        }
      }
    for (const kind of [cutSurface.earth, cutSurface.turf, cutSurface.blade])
      expect(kinds.has(kind)).toBe(true)
  }
})

test('plants on the faces are soft kinds of the landscape, off the road and seated on the face', () => {
  for (const landscape of wild) {
    const world = seeded(landscape)
    const { kinds } = landscapeProfiles[landscape]
    let plants = 0
    for (let start = 4800; start < 7200; start += tile)
      for (const plant of finished(cutPlantSteps(world, start, tile))) {
        plants++
        const spec = (kinds as Record<string, { solid: number; rock?: boolean }>)[plant.kind]
        expect(spec?.solid).toBe(0)
        expect(spec?.rock).toBeUndefined()
        expect(plant.radius).toBe(0)
        const { distance } = roadCoordinates(world, plant.x, plant.s)
        expect(Math.abs(distance)).toBeGreaterThan(world.roadway.halfWidth + roadLayout.verge + 1)
        const seat = stoneSeat(plant, landscape, () => Number.NaN)
        expect(seat.ground).toBe(plant.ground as number)
        expect(seat.ground).toBeGreaterThan(world.height(plant.x, plant.s) - 0.6)
        expect(Math.sign(seat.slope?.x ?? 0)).toBe(Math.sign(distance))
      }
    expect(plants).toBeGreaterThan(300)
    expect(plants).toBeLessThan(20 * 2 * tile * 2)
  }
})

test('snow and the rocks setting clear the plants and other landscapes get none', () => {
  const count = (world: World) => {
    let plants = 0
    for (let start = 4800; start < 6000; start += tile)
      plants += finished(cutPlantSteps(world, start, tile)).length
    return plants
  }
  expect(count(seeded('forest', { season: 'winter' }))).toBe(0)
  expect(count(seeded('jungle', { rocks: false }))).toBe(0)
  expect(count(seeded('alpine'))).toBe(0)
  const world = seeded('jungle')
  const grown = finished(cutPlantSteps(world, 5880, tile))
  expect(grown.length).toBeGreaterThan(10)
  expect(planCuttings(world, 5880, tile, () => 0.5).slice(-grown.length)).toEqual(grown)
})

test('one branch of the shared shader draws growth and rain darkens the bare ground', () => {
  const { surface } = cutSurfaceShader
  expect(surface).toContain(`railSurface > ${cutLook.wild.from.toFixed(3)}`)
  expect(surface).toContain('else if (cutStone)')
  expect(surface).toContain(`${cutLook.wild.soaked.toFixed(3)} * rockWet`)
  expect(surface).not.toContain('#if')
  expect(surface).toContain('normal *= faceDirection')
  expect(cutLook.wild.from).toBeGreaterThan(cutSurface.blade)
  expect(growths.forest?.code ?? 0).toBeGreaterThan(cutLook.wild.from)
  expect((growths.forest?.code ?? 0) + cutSurface.blade).toBeLessThan(cutLook.wild.lush)
  expect((growths.jungle?.code ?? 0) + cutSurface.rock).toBeGreaterThan(cutLook.wild.lush)
})

test('no lone blade or leaf stands on the open face of the forest or the jungle', () => {
  const brown = ({ tone }: { tone: readonly number[] }) => (tone[0] ?? 0) > (tone[1] ?? 0)
  for (const landscape of wild) {
    const world = seeded(landscape)
    const growth = growthOf(world)
    if (!growth) throw new Error(`${landscape} has no growth`)
    let blades = 0
    for (const { column, rows, side } of faces(world, 1600, 4000))
      for (const strand of strandsOf(world, growth, column, rows, side)) {
        if (brown(strand)) continue
        blades++
        expect(strand.y).toBeGreaterThan((rows.at(-2)?.y ?? 0) - 0.05)
      }
    expect(blades).toBeGreaterThan(500)
  }
})

test('no other stone or plant of a tile brings its own seat', () => {
  for (const landscape of landscapeIds) {
    const world = seeded(landscape)
    const { rubble = 0, scree = 0 } = landscapeProfiles[landscape].roadside
    for (let id = 40; id < 46; id++) {
      const start = id * tile
      const grown = finished(cutPlantSteps(world, start, tile)).length
      const cuttings = planCuttings(world, start, tile, () => 0.5)
      const others = [
        ...planBoulders(world, start, tile, () => 0.5),
        ...vergeRubble(world, start, tile, rubble),
        ...screeApron(world, start, tile, scree),
        ...cuttings.slice(0, cuttings.length - grown),
        ...planFlora(world, start, tile, id),
      ]
      for (const other of others) expect(other.ground).toBeUndefined()
    }
  }
})

test('a far copy keeps the ground, slope and ring it carries', () => {
  let carried = 0
  for (const landscape of landscapeIds) {
    const world = seeded(landscape)
    const left = Math.floor(world.road(4096).x / 256) * 256
    const copies = planFarFlora(world, left, 4096, 512, 512, 0)
    carried += copies.length
    for (const copy of copies) {
      const { ground, slopeX: x, slopeS: s, ring } = copy
      const seat = stoneSeat(copy, landscape, () => Number.NaN)
      const kinds: Record<string, { rock?: boolean }> = landscapeProfiles[landscape].kinds
      expect(seat.ground).toBe(ground as number)
      expect(seat.slope).toEqual(kinds[copy.kind]?.rock ? null : { x: x as number, s: s as number })
      expect(seat.ring?.levels.every(Number.isFinite)).toBe(true)
      if (ring) expect(seat.ring).toBe(ring)
    }
  }
  expect(carried).toBeGreaterThan(20)
})
