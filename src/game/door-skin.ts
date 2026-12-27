import * as THREE from 'three'
import type { Triangle } from './loose-parts'

const along = new THREE.Vector3()
const up = new THREE.Vector3()

export function onDoorSkin({ a, b, c }: Triangle, side: number, mirror: THREE.Box3) {
  const edge = side > 0 ? mirror.min.x : -mirror.max.x
  const beside = Math.max(a.x * side, b.x * side, c.x * side) < edge
  const below = Math.max(a.y, b.y, c.y) < mirror.min.y
  if (!beside && !below) return false
  const facing = along.subVectors(b, a).cross(up.subVectors(c, a))
  const size = facing.length()
  return (beside && facing.x * side > size * 0.5) || (below && facing.y > size * 0.85)
}
