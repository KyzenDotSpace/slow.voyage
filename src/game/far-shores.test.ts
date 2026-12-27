import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { tickingClock } from './clock-fixture'
import { FarShadows } from './far-shadows'
import { FarShores, farCells, farShoreLayout, nearCovers } from './far-shores'
import type { LoosePlaces } from './loose-places'
import type { OpenNode } from './open-grid'
import { shoreLayout } from './shores'
import { uploads } from './upload-desk'
import { defaults, World } from './world'

const leaf = 256
const tick = 0.1

const bytesOf = (values: THREE.TypedArray, end: number) =>
  Buffer.from(values.buffer, values.byteOffset, end * 4)

function settle(far: FarShores, x: number, s: number, shown: OpenNode[]) {
  for (let frame = 0; frame < 2000; frame++) {
    far.update(x, s, shown, leaf)
    if (uploads.active) uploads.flush(uploads.pace)
    if (far.settled) break
  }
  far.update(x, s, shown, leaf)
}

function houses(far: FarShores) {
  let mesh: THREE.Mesh | null = null
  far.group.traverse((child) => {
    if (child instanceof THREE.Mesh) mesh = child
  })
  return mesh as THREE.Mesh | null
}

test('the far shore window reaches across the water ahead and a little behind', () => {
  const cells = farCells(0, 5000)
  const rows = cells.map(([, row]) => row)
  const columns = cells.map(([column]) => column)
  expect(Math.min(...rows) * shoreLayout.cell).toBeLessThanOrEqual(5000 - farShoreLayout.behind)
  expect((Math.max(...rows) + 1) * shoreLayout.cell).toBeGreaterThanOrEqual(
    5000 + farShoreLayout.reach,
  )
  expect(Math.min(...columns) * shoreLayout.cell).toBeLessThanOrEqual(-farShoreLayout.reach)
})

test('a house is left to the near scenery only where a shown near tile holds it', () => {
  const nodes: OpenNode[] = [{ level: 1, column: 2, row: 3 }]
  expect(nearCovers(nodes, leaf, 2 * 512 + 10, 3 * 512 + 10)).toBe(true)
  expect(nearCovers(nodes, leaf, 2 * 512 - 10, 3 * 512 + 10)).toBe(false)
  expect(nearCovers([], leaf, 0, 0)).toBe(false)
})

test('far lake shores carry villages past the scenery reach in one mesh, and none where near tiles show them', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  const far = new FarShores(world, tickingClock(tick))
  const s = 3000
  const x = world.road(s).x
  settle(far, x, s, [])
  const all = houses(far)
  expect(all).not.toBeNull()
  const count = (all as THREE.Mesh).geometry.getAttribute('position').count
  expect(count).toBeGreaterThan(0)
  const { geometry } = all as THREE.Mesh
  const measured = geometry.clone()
  measured.boundingSphere = null
  measured.computeBoundingSphere()
  expect(geometry.boundingSphere).toEqual(measured.boundingSphere)
  const everything: OpenNode[] = []
  for (let column = -20; column <= 20; column++)
    for (let row = -5; row <= 20; row++) everything.push({ level: 2, column, row })
  settle(far, x, s, everything)
  expect(houses(far)).toBeNull()
  far.dispose()
})

test('a rebuilt far shore keeps every house that stays in its place and writes only what changed', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  const far = new FarShores(world, tickingClock(tick))
  const s = 3000
  const x = world.road(s).x
  settle(far, x, s, [])
  const { geometry } = houses(far) as THREE.Mesh
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  const all = geometry.drawRange.count
  const before = position.array.slice(0, all * 3)
  const middle = [...before.slice(Math.floor(all / 2) * 3, Math.floor(all / 2) * 3 + 3)]
  const covered: OpenNode = {
    level: 0,
    column: Math.floor((middle[0] as number) / leaf),
    row: Math.floor(-(middle[2] as number) / leaf),
  }
  for (const attribute of Object.values(geometry.attributes))
    (attribute as THREE.BufferAttribute).clearUpdateRanges()
  settle(far, x, s, [covered])
  expect((houses(far) as THREE.Mesh).geometry).toBe(geometry)
  const sent = position.updateRanges.reduce((sum, { count }) => sum + count, 0)
  expect(sent).toBeGreaterThan(0)
  expect(sent).toBeLessThan(all * 3)
  const changed = new Set<number>()
  for (const { start, count } of position.updateRanges)
    for (let at = start; at < start + count; at++) changed.add(at)
  for (let at = 0; at < before.length; at++)
    if (!changed.has(at)) expect(position.array[at]).toBe(before[at] as number)
  settle(far, x, s, [])
  expect(geometry.drawRange.count).toBe(all)
  expect(position.array.slice(0, all * 3)).toEqual(before)
  far.dispose()
})

test('far shores never change in the frame in which far shadows change', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  const far = new FarShores(world, tickingClock(tick))
  const shadows = new FarShadows(new THREE.PlaneGeometry())
  const x = world.road(3000).x
  uploads.clear()
  uploads.watch({ bufferData: () => {}, bufferSubData: () => {} } as never)
  try {
    shadows.mesh.visible = true
    for (let frame = 0; frame < 2000; frame++) {
      shadows.show([new Float64Array(7)])
      far.update(x, 3000, [], leaf)
      expect(houses(far)).toBeNull()
      uploads.flush(uploads.pace)
      if (Reflect.get(far, 'rebuild')) break
    }
    expect(Reflect.get(far, 'rebuild')).not.toBeNull()
    settle(far, x, 3000, [])
    expect(houses(far)).not.toBeNull()
  } finally {
    uploads.clear()
    far.dispose()
    shadows.dispose()
  }
})

test('a long drive changes far shores in small parts, and a house that stays is always there once', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  const far = new FarShores(world, tickingClock(tick))
  uploads.clear()
  uploads.watch({ bufferData: () => {}, bufferSubData: () => {} } as never)
  const drawn = () => {
    const mesh = houses(far)
    const found = new Set<object>()
    if (!mesh) return found
    const { array } = mesh.geometry.getAttribute('position')
    const { count } = mesh.geometry.drawRange
    let rows = 0
    const places = Reflect.get(far, 'places') as LoosePlaces<{
      house: object
      position: Float32Array
    }>
    for (const [entry, place] of places.each()) {
      expect(place.start + place.count).toBeLessThanOrEqual(count)
      expect(array[place.start * 3]).toBe(entry.position[0] as number)
      expect(array[(place.start + place.count) * 3 - 1]).toBe(entry.position.at(-1) as number)
      found.add(entry.house)
      rows += place.count
    }
    let filled = 0
    for (let at = 0; at < count; at++)
      if (array[at * 3] || array[at * 3 + 1] || array[at * 3 + 2]) filled++
    expect(filled).toBe(rows)
    return found
  }
  const card = new Map<object, Float32Array>()
  const send = (attribute: THREE.BufferAttribute) => {
    const { array } = attribute
    const copy = card.get(attribute) ?? new Float32Array(array.length).fill(Number.NaN)
    card.set(attribute, copy)
    let bytes = 0
    for (const { start, count } of attribute.updateRanges) {
      copy.set(array.subarray(start, start + count), start)
      bytes += count * 4
    }
    attribute.clearUpdateRanges()
    return bytes
  }
  let most = 0
  let total = 0
  let before = new Set<object>()
  let between: Set<object>[] = []
  let changes = 0
  for (let s = 33000; s < 38600; s += 2) {
    const { x } = world.road(s)
    const column = Math.round(x / 1024) * 2
    const row = Math.floor(s / 512)
    const shown: OpenNode[] = []
    for (let across = -2; across <= 2; across++)
      for (let along = -1; along <= 3; along++)
        shown.push({ level: 1, column: column + across, row: row + along })
    far.update(x, s, shown, leaf)
    uploads.flush(uploads.pace)
    let bytes = 0
    for (const attribute of Object.values(uploads.courier.geometry.attributes))
      bytes += send(attribute as THREE.BufferAttribute)
    const mesh = houses(far)
    if (mesh)
      for (const attribute of Object.values(mesh.geometry.attributes)) {
        bytes += send(attribute as THREE.BufferAttribute)
        if (s % 40) continue
        const end = mesh.geometry.drawRange.count * 3
        const { array } = attribute as THREE.BufferAttribute
        expect(
          Buffer.compare(bytesOf(card.get(attribute) as Float32Array, end), bytesOf(array, end)),
        ).toBe(0)
      }
    if (s > 33400) most = Math.max(most, bytes)
    total += bytes
    const { opening, dirty } = far as unknown as { opening: object | null; dirty: boolean }
    if (!far.settled && !opening && !dirty) between.push(drawn())
    if (!far.settled || !between.length) continue
    const now = drawn()
    for (const seen of between) {
      for (const house of before) if (now.has(house)) expect(seen.has(house)).toBe(true)
      for (const house of seen) expect(before.has(house) || now.has(house)).toBe(true)
    }
    changes++
    before = now
    between = []
  }
  expect(changes).toBeGreaterThan(10)
  expect(total).toBeGreaterThan(2_000_000)
  expect(most).toBeLessThan(410_000)
  uploads.clear()
  far.dispose()
})

test('every triangle of the far shores belongs to one house or to none, all along a drive', () => {
  const world = new World({ ...defaults, landscape: 'fjord', weather: 'rain' })
  const far = new FarShores(world)
  let seen = 0
  let emptied = 0
  const torn: string[] = []
  for (const s of [60, 300, 800, 1400, 2000, 2600, 3200, 3800, 4400, 5000, 5600, 6200, 6800]) {
    const { x } = world.road(s)
    const near: OpenNode[] = []
    for (let column = -3; column <= 3; column++)
      for (let row = -1; row <= 4; row++)
        near.push({
          level: 0,
          column: Math.floor(x / leaf) + column,
          row: Math.floor(s / leaf) + row,
        })
    settle(far, x, s, near)
    const mesh = houses(far)
    if (!mesh) continue
    const { geometry } = mesh
    expect(geometry.index).toBeNull()
    expect(geometry.drawRange.count % 3).toBe(0)
    const normals = geometry.getAttribute('normal') as THREE.BufferAttribute
    const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const
    for (let at = 0; at < geometry.drawRange.count; at += 3) {
      corners.forEach((corner, index) => {
        corner.fromBufferAttribute(normals, at + index)
      })
      const bare = corners.filter((corner) => corner.lengthSq() < 0.5).length
      if (bare === 3) emptied++
      else seen++
      const [a, b, c] = corners
      const opposed = Math.min(a.dot(b), b.dot(c), c.dot(a)) < -0.01
      if (bare === 1 || bare === 2 || (!bare && opposed)) torn.push(`${s} m, corner ${at}`)
    }
  }
  expect(seen).toBeGreaterThan(1000)
  expect(emptied).toBeGreaterThan(0)
  expect(torn.slice(0, 5)).toEqual([])
  far.dispose()
})
