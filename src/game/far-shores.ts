import * as THREE from 'three'
import type { OpenNode } from './open-grid'
import { nodeSize } from './open-grid'
import {
  type House,
  houseParts,
  shoreLayout,
  shoreMaterial,
  type Village,
  villageAt,
} from './shores'
import type { World } from './world'

export const farShoreLayout = {
  reach: 4000,
  behind: 1200,
  moved: 300,
  budget: 1.5,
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

  constructor(private world: World) {
    this.group.userData.label = 'far-shores'
  }

  get settled() {
    return this.queue.length === 0
  }

  update(x: number, s: number, shown: readonly OpenNode[], leaf: number) {
    const centre = this.centre
    if (!centre || Math.hypot(x - centre.x, s - centre.s) > farShoreLayout.moved) {
      this.centre = { x, s }
      this.queue = farCells(x, s).filter(([column, row]) => !this.villages.has(`${column}/${row}`))
      this.dirty = true
    }
    if (!sameShown(shown, this.lastShown)) {
      this.lastShown = [...shown]
      this.dirty = true
    }
    const deadline = performance.now() + farShoreLayout.budget
    while (this.queue.length && performance.now() < deadline) {
      const [column, row] = this.queue.pop() as [number, number]
      this.villages.set(`${column}/${row}`, villageAt(this.world, column, row))
    }
    if (this.dirty && !this.queue.length) this.rebuild(shown, leaf)
  }

  private rebuild(shown: readonly OpenNode[], leaf: number) {
    this.dirty = false
    const centre = this.centre
    if (!centre) return
    const chosen: Cached[] = []
    for (const [key, village] of this.villages) {
      if (!village) continue
      if (
        Math.hypot(village.x - centre.x, village.s - centre.s) >
        farShoreLayout.reach + village.radius
      )
        continue
      let cached = this.houses.get(key)
      if (!cached) {
        cached = village.houses.map((house) => flattened(house, 0))
        this.houses.set(key, cached)
      }
      for (const entry of cached)
        if (!nearCovers(shown, leaf, entry.house.x, entry.house.s)) chosen.push(entry)
    }
    this.drop()
    if (!chosen.length) return
    const count = chosen.reduce((sum, entry) => sum + entry.position.length, 0)
    const position = new Float32Array(count)
    const normal = new Float32Array(count)
    const color = new Float32Array(count)
    let offset = 0
    for (const entry of chosen) {
      position.set(entry.position, offset)
      normal.set(entry.normal, offset)
      color.set(entry.color, offset)
      offset += entry.position.length
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3))
    geometry.computeBoundingSphere()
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
