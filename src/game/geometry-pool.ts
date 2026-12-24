import type * as THREE from 'three'

export const geometryPool = { kept: 24 }

function shapeOf(geometry: THREE.BufferGeometry) {
  const parts = Object.entries(geometry.attributes)
    .map(
      ([name, attribute]) =>
        `${name}:${attribute.itemSize}:${attribute.array.constructor.name}:${attribute.array.length}`,
    )
    .sort()
  const index = geometry.index
  parts.push(index ? `index:${index.array.constructor.name}:${index.array.length}` : 'unindexed')
  return parts.join('|')
}

function refill(target: THREE.BufferAttribute, source: THREE.BufferAttribute) {
  if (target.array === source.array) return
  target.array.set(source.array)
  target.needsUpdate = true
}

export class GeometryPool {
  private free = new Map<string, THREE.BufferGeometry[]>()

  take(fresh: THREE.BufferGeometry) {
    const kept = this.free.get(shapeOf(fresh))?.pop()
    if (!kept) return fresh
    for (const [name, attribute] of Object.entries(fresh.attributes))
      refill(kept.getAttribute(name) as THREE.BufferAttribute, attribute as THREE.BufferAttribute)
    if (fresh.index && kept.index) refill(kept.index, fresh.index)
    kept.boundingBox = null
    kept.boundingSphere = null
    return kept
  }

  give(geometry: THREE.BufferGeometry) {
    const shape = shapeOf(geometry)
    const list = this.free.get(shape) ?? []
    if (list.length >= geometryPool.kept) {
      geometry.dispose()
      return
    }
    list.push(geometry)
    this.free.set(shape, list)
  }

  get size() {
    let total = 0
    for (const list of this.free.values()) total += list.length
    return total
  }

  clear() {
    for (const list of this.free.values()) for (const geometry of list) geometry.dispose()
    this.free.clear()
  }
}
