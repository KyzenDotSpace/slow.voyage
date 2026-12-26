import * as THREE from 'three'
import type { OpenNode } from './open-grid'
import { nodeSize } from './open-grid'
import {
  type House,
  houseParts,
  shoreLayout,
  shoreMaterial,
  type Village,
  villageSteps,
} from './shores'
import type { Steps } from './steps'
import type { World } from './world'

export const farShoreLayout = {
  reach: 4000,
  behind: 1200,
  moved: 300,
  budget: 1.5,
  checked: 200,
  copied: 60000,
  measured: 12000,
} as const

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

function* boundedSteps(geometry: THREE.BufferGeometry): Steps<void> {
  const { array } = geometry.getAttribute('position')
  const box = new THREE.Box3()
  const slice = farShoreLayout.measured * 3
  for (let from = 0; from < array.length; from += slice) {
    const to = Math.min(array.length, from + slice)
    widen(box, array, 'x', from, to)
    widen(box, array, 'y', from + 1, to)
    widen(box, array, 'z', from + 2, to)
    yield
  }
  const center = new THREE.Vector3().addVectors(box.min, box.max).multiplyScalar(0.5)
  let reach = 0
  for (let from = 0; from < array.length; from += slice) {
    if (from) yield
    reach = Math.max(reach, farthest(center, array, from, Math.min(array.length, from + slice)))
  }
  geometry.boundingSphere = new THREE.Sphere(center, Math.sqrt(reach))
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
  private mesh: THREE.Mesh | null = null
  private villages = new Map<string, Village | null>()
  private houses = new Map<string, Cached[]>()
  private queue: [number, number][] = []
  private centre: { x: number; s: number } | null = null
  private lastShown: readonly OpenNode[] = []
  private dirty = false
  private rebuild: Steps<void> | null = null
  private search: Steps<Village | null> | null = null

  constructor(private world: World) {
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
      this.queue = farCells(x, s).filter(([column, row]) => !this.villages.has(`${column}/${row}`))
      this.dirty = true
    }
    if (!sameShown(shown, this.lastShown)) {
      this.lastShown = [...shown]
      this.dirty = true
    }
    const deadline = performance.now() + farShoreLayout.budget
    while (this.queue.length) {
      const [column, row] = this.queue.at(-1) as [number, number]
      this.search ??= villageSteps(this.world, column, row)
      const step = this.search.next()
      if (step.done) {
        this.villages.set(`${column}/${row}`, step.value)
        this.search = null
        this.queue.pop()
      }
      if (performance.now() >= deadline) return
    }
    if (this.dirty && !this.rebuild) this.rebuild = this.rebuildSteps([...shown], leaf)
    while (this.rebuild) {
      if (this.rebuild.next().done) this.rebuild = null
      if (performance.now() >= deadline) return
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
        this.houses.set(key, cached)
      }
      for (const entry of cached) {
        if (++checked % farShoreLayout.checked === 0) yield
        if (!nearCovers(shown, leaf, entry.house.x, entry.house.s)) chosen.push(entry)
      }
    }
    if (!chosen.length) return this.drop()
    yield
    const count = chosen.reduce((sum, entry) => sum + entry.position.length, 0)
    const position = new Float32Array(count)
    yield
    const normal = new Float32Array(count)
    yield
    const color = new Float32Array(count)
    yield
    let offset = 0
    let copied = 0
    for (const entry of chosen) {
      if (copied > farShoreLayout.copied) {
        copied = 0
        yield
      }
      copied += entry.position.length
      position.set(entry.position, offset)
      normal.set(entry.normal, offset)
      color.set(entry.color, offset)
      offset += entry.position.length
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
    yield* boundedSteps(geometry)
    this.drop()
    this.mesh = new THREE.Mesh(geometry, shoreMaterial())
    this.mesh.castShadow = false
    this.mesh.receiveShadow = false
    this.mesh.userData.label = 'far-shore-houses'
    this.group.add(this.mesh)
  }

  private drop() {
    if (!this.mesh) return
    this.group.remove(this.mesh)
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
