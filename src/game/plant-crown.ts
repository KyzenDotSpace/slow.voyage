import * as THREE from 'three'
import type { RoadsideKind } from './scenes/scene'

export function roundCrown(
  geometry: THREE.BufferGeometry,
  { heart, own }: Pick<NonNullable<RoadsideKind['crown']>, 'heart' | 'own'>,
) {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  geometry.computeBoundingBox()
  const box = geometry.boundingBox as THREE.Box3
  const middle = box.getCenter(new THREE.Vector3())
  middle.y = THREE.MathUtils.lerp(box.min.y, box.max.y, heart)
  const outward = new THREE.Vector3()
  const leaf = new THREE.Vector3()
  for (let vertex = 0; vertex < position.count; vertex++) {
    outward.fromBufferAttribute(position, vertex).sub(middle)
    if (outward.lengthSq() < 1e-8) outward.set(0, 1, 0)
    outward.normalize()
    leaf.fromBufferAttribute(normal, vertex)
    if (leaf.dot(outward) < 0) leaf.negate()
    outward.addScaledVector(leaf, own).normalize()
    normal.setXYZ(vertex, outward.x, outward.y, outward.z)
  }
  normal.needsUpdate = true
}
