import * as THREE from 'three'
import { LoosePlaces } from './loose-places'
import type { OpenNode } from './open-grid'
import { nodeSize } from './open-grid'
import type { Placing } from './shadow-places'
import {
  type House,
  houseParts,
  shoreLayout,
  shoreMaterial,
  type Village,
  villageSteps,
} from './shores'
import type { Steps } from './steps'
import { type Load, uploads } from './upload-desk'
import type { World } from './world'

export const farShoreLayout = {
  reach: 4000,
  behind: 1200,
  moved: 300,
  budget: 1.5,
  checked: 200,
  room: 32768,
  measured: 12000,
  batch: 2048,
  slack: 8192,
} as const

const shoreValues = ['position', 'normal', 'color'] as const

interface Cached {
  house: House
  position: Float32Array
  normal: Float32Array
  color: Float32Array
}

export function nearCovers(nodes: readonly OpenNode[], leaf: number, x: number, s: number) {
  for (const node of nodes) {
    const size = nodeSize(node.level, leaf)
    const left = node.column * size
    const near = node.row * size
    if (x >= left && x < left + size && s >= near && s < near + size) return true
  }
  return false
}

export function farCells(x: number, s: number) {
  const { cell } = shoreLayout
  const { reach, behind } = farShoreLayout
  const cells: [number, number][] = []
  for (
    let column = Math.floor((x - reach) / cell);
    column <= Math.floor((x + reach) / cell);
    column++
  )
    for (let row = Math.floor((s - behind) / cell); row <= Math.floor((s + reach) / cell); row++)
      cells.push([column, row])
  return cells
}

function widen(
  { min, max }: THREE.Box3,
  positions: ArrayLike<number>,
  axis: 'x' | 'y' | 'z',
  from: number,
  to: number,
) {
  let least = min[axis]
  let most = max[axis]
  for (let at = from; at < to; at += 3) {
    const value = positions[at] as number
    if (value < least) least = value
    if (value > most) most = value
  }
  min[axis] = least
  max[axis] = most
}

function farthest(
  { x, y, z }: THREE.Vector3,
  positions: ArrayLike<number>,
  from: number,
  to: number,
) {
  let reach = 0
  for (let at = from; at < to; at += 3) {
    const across = x - (positions[at] as number)
    const up = y - (positions[at + 1] as number)
    const along = z - (positions[at + 2] as number)
    const apart = across * across + up * up + along * along
    if (apart > reach) reach = apart
  }
  return reach
}

function* boundedSteps(entries: readonly Cached[]): Steps<THREE.Sphere> {
  const box = new THREE.Box3()
  let measured = 0
  for (const { position } of entries) {
    if (measured > farShoreLayout.measured * 3) {
      measured = 0
      yield
    }
    measured += position.length
    widen(box, position, 'x', 0, position.length)
    widen(box, position, 'y', 1, position.length)
    widen(box, position, 'z', 2, position.length)
  }
  const center = new THREE.Vector3().addVectors(box.min, box.max).multiplyScalar(0.5)
  let reach = 0
  measured = 0
  yield
  for (const { position } of entries) {
    if (measured > farShoreLayout.measured * 3) {
      measured = 0
      yield
    }
    measured += position.length
    reach = Math.max(reach, farthest(center, position, 0, position.length))
  }
  return new THREE.Sphere(center, Math.sqrt(reach))
}

function flattened(house: House, anchor: number): Cached {
  const parts = houseParts(house, anchor)
  const count = parts.reduce((sum, part) => sum + part.getAttribute('position').count, 0)
  const position = new Float32Array(count * 3)
  const normal = new Float32Array(count * 3)
  const color = new Float32Array(count * 3)
  let offset = 0
  for (const part of parts) {
    const size = part.getAttribute('position').count * 3
    position.set(part.getAttribute('position').array as Float32Array, offset)
    normal.set(part.getAttribute('normal').array as Float32Array, offset)
    color.set(part.getAttribute('color').array as Float32Array, offset)
    offset += size
    part.dispose()
  }
  return { house, position, normal, color }
}

function attributesOf(geometry: THREE.BufferGeometry) {
  return shoreValues.map((name) => geometry.getAttribute(name) as THREE.BufferAttribute)
}

const verticesOf = (entry: Cached) => entry.position.length / 3

function* batches(entries: readonly Cached[]) {
  const past = new Set<Cached>()
  let count = 0
  for (const entry of entries) {
    past.add(entry)
    count += verticesOf(entry)
    if (count < farShoreLayout.batch) continue
    yield past
    count = 0
  }
  if (count) yield past
}

function sameShown(shown: readonly OpenNode[], last: readonly OpenNode[]) {
  if (shown.length !== last.length) return false
  for (let at = 0; at < shown.length; at++) {
    const a = shown[at] as OpenNode
    const b = last[at] as OpenNode
    if (a !== b && (a.level !== b.level || a.column !== b.column || a.row !== b.row)) return false
  }
  return true
}

export class FarShores {
  group = new THREE.Group()
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material> | null = null
  private places = new LoosePlaces<Cached>()
  private room: number = farShoreLayout.room
  private villages = new Map<string, Village | null>()
  private houses = new Map<string, Cached[]>()
  private queue: [number, number][] = []
  private centre: { x: number; s: number } | null = null
  private lastShown: readonly OpenNode[] = []
  private dirty = false
  private rebuild: Steps<void> | null = null
  private opening: { mesh: THREE.Mesh<THREE.BufferGeometry>; load: Load } | null = null
  private search: Steps<Village | null> | null = null

  constructor(
    private world: World,
    private now = () => performance.now(),
  ) {
    this.group.userData.label = 'far-shores'
  }

  get settled() {
    return this.queue.length === 0 && !this.rebuild && !this.dirty
  }

  update(x: number, s: number, shown: readonly OpenNode[], leaf: number) {
    const centre = this.centre
    if (!centre || Math.hypot(x - centre.x, s - centre.s) > farShoreLayout.moved) {
      this.centre = { x, s }
      this.search = null
      this.forget(x, s)
      this.queue = farCells(x, s).filter(([column, row]) => !this.villages.has(`${column}/${row}`))
      this.dirty = true
    }
    if (!sameShown(shown, this.lastShown)) {
      this.lastShown = [...shown]
      this.dirty = true
    }
    const deadline = this.now() + farShoreLayout.budget
    while (this.queue.length) {
      const [column, row] = this.queue.at(-1) as [number, number]
      this.search ??= villageSteps(this.world, column, row)
      const step = this.search.next()
      if (step.done) {
        this.villages.set(`${column}/${row}`, step.value)
        this.search = null
        this.queue.pop()
      }
      if (this.now() >= deadline) return
    }
    if (this.dirty && !this.rebuild) this.rebuild = this.rebuildSteps([...shown], leaf)
    if (this.opening?.load.pieces.length) return
    while (this.rebuild && !uploads.crowded && !this.opening?.load.pieces.length) {
      if (this.rebuild.next().done) this.rebuild = null
      if (this.now() >= deadline) return
    }
  }

  private forget(x: number, s: number) {
    const { reach } = farShoreLayout
    const { cell } = shoreLayout
    const near = (at: number, middle: number) =>
      (at + 2) * cell >= middle - reach && (at - 1) * cell <= middle + reach
    for (const key of this.villages.keys()) {
      const [column = 0, row = 0] = key.split('/').map(Number)
      if (near(column, x) && near(row, s)) continue
      this.villages.delete(key)
      this.houses.delete(key)
    }
  }

  private *rebuildSteps(shown: readonly OpenNode[], leaf: number): Steps<void> {
    this.dirty = false
    const centre = this.centre
    if (!centre) return
    const chosen: Cached[] = []
    let checked = 0
    for (const [key, village] of this.villages) {
      if (!village) continue
      if (
        Math.hypot(village.x - centre.x, village.s - centre.s) >
        farShoreLayout.reach + village.radius
      )
        continue
      let cached = this.houses.get(key)
      if (!cached) {
        cached = []
        for (const house of village.houses) {
          yield
          cached.push(flattened(house, 0))
        }
        if (this.villages.has(key)) this.houses.set(key, cached)
      }
      for (const entry of cached) {
        if (++checked % farShoreLayout.checked === 0) yield
        if (!nearCovers(shown, leaf, entry.house.x, entry.house.s)) chosen.push(entry)
      }
    }
    if (!chosen.length) return this.hide()
    yield
    const sphere = yield* boundedSteps(chosen)
    yield
    yield* this.showSteps(chosen, sphere)
  }

  private *showSteps(chosen: readonly Cached[], sphere: THREE.Sphere): Steps<void> {
    const count = chosen.reduce((sum, entry) => sum + verticesOf(entry), 0)
    const { mesh } = this
    if (!mesh || count > this.room) return yield* this.openSteps(chosen, sphere, count, true)
    if (!mesh.parent) return yield* this.openSteps(chosen, sphere, count)
    const { geometry } = mesh
    if (geometry.boundingSphere)
      geometry.boundingSphere = geometry.boundingSphere.clone().union(sphere)
    const wanted = new Set(chosen)
    const held = [...this.places.each()].map(([entry]) => entry)
    const shown = new Set(held)
    for (const left of batches(held.filter((entry) => !wanted.has(entry)))) {
      this.place(this.arranged(held.filter((entry) => wanted.has(entry) || !left.has(entry))))
      yield
    }
    for (const come of batches(chosen.filter((entry) => !shown.has(entry)))) {
      const placing = this.arranged(chosen.filter((entry) => shown.has(entry) || come.has(entry)))
      if (!placing) return yield* this.openSteps(chosen, sphere, count, true)
      this.place(placing)
      yield
    }
    for (let last = 1; last; yield) {
      const placing = this.places.tighten(farShoreLayout.slack)
      this.place(placing)
      last = placing.put.length
    }
    geometry.boundingSphere = sphere
  }

  private *openSteps(
    chosen: readonly Cached[],
    sphere: THREE.Sphere,
    count: number,
    anew = false,
  ): Steps<void> {
    const before = this.mesh
    const placing = anew ? null : this.arranged(chosen)
    let mesh = placing && before
    if (!mesh) {
      while (this.room < count) this.room *= 2
      this.places.clear()
      mesh = this.made(chosen[0] as Cached)
    }
    const { geometry } = mesh
    const rows = this.write(geometry, placing ?? (this.arranged(chosen) as Placing<Cached>))
    if (uploads.active) {
      const pieces = rows.flatMap(([start, count]) =>
        attributesOf(geometry).map((attribute) => ({
          attribute,
          from: start * 3,
          to: (start + count) * 3,
        })),
      )
      this.opening = { mesh, load: uploads.hold(pieces, mesh, true) }
      yield
      this.opening = null
    } else this.send(geometry, rows)
    geometry.setDrawRange(0, this.places.end)
    geometry.boundingSphere = sphere
    this.group.add(mesh)
    this.mesh = mesh
    if (!before || before === mesh) return
    this.group.remove(before)
    before.geometry.dispose()
  }

  private arranged(entries: readonly Cached[]) {
    return this.places.arrange(entries, verticesOf, this.room)
  }

  private place(placing: Placing<Cached> | null) {
    if (!placing) return
    const { geometry } = this.mesh as THREE.Mesh
    this.send(geometry, this.write(geometry, placing))
    geometry.setDrawRange(0, this.places.end)
  }

  private write(geometry: THREE.BufferGeometry, { put, empty }: Placing<Cached>) {
    for (const name of shoreValues) {
      const { array } = geometry.getAttribute(name)
      for (const { start, count } of empty) array.fill(0, start * 3, (start + count) * 3)
      for (const { tile, start } of put) array.set(tile[name], start * 3)
    }
    return [
      ...empty.map(({ start, count }) => [start, count] as const),
      ...put.map(({ tile, start }) => [start, verticesOf(tile)] as const),
    ]
  }

  private send(geometry: THREE.BufferGeometry, rows: readonly (readonly [number, number])[]) {
    for (const attribute of attributesOf(geometry)) {
      for (const [start, count] of rows) {
        attribute.addUpdateRange(start * 3, count * 3)
        uploads.spend(count * 12)
      }
      if (rows.length) attribute.needsUpdate = true
    }
  }

  private made(filler: Cached) {
    const geometry = new THREE.BufferGeometry()
    for (const name of shoreValues) {
      const values = new Float32Array(this.room * 3)
      values.set(filler[name].subarray(0, 3))
      for (let filled = 3; filled < values.length; filled *= 2) values.copyWithin(filled, 0, filled)
      const attribute = new THREE.BufferAttribute(values, 3)
      attribute.onUpload(() => attribute.clearUpdateRanges())
      attribute.setUsage(THREE.DynamicDrawUsage)
      uploads.reserve(attribute)
      geometry.setAttribute(name, attribute)
    }
    const mesh = new THREE.Mesh(geometry, shoreMaterial())
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.userData.label = 'far-shore-houses'
    return mesh
  }

  private hide() {
    if (this.mesh) this.group.remove(this.mesh)
  }

  private drop() {
    this.places.clear()
    if (this.opening) {
      const { mesh, load } = this.opening
      uploads.cancel(load)
      uploads.free(load.attributes)
      if (mesh !== this.mesh) mesh.geometry.dispose()
      this.opening = null
    }
    if (!this.mesh) return
    this.hide()
    this.mesh.geometry.dispose()
    this.mesh = null
  }

  clear() {
    this.drop()
    this.rebuild = null
    this.search = null
    this.villages.clear()
    this.houses.clear()
    this.queue = []
    this.centre = null
    this.lastShown = []
  }

  dispose() {
    this.clear()
    this.group.removeFromParent()
  }
}
