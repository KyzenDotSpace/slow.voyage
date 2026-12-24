import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import * as THREE from 'three'

export const lightModel = { share: 0.25, error: 0.05, metres: 0.1, least: 200 } as const

export const simplifierReady = MeshoptSimplifier.ready

export function lightened(geometry: THREE.BufferGeometry, size = 1) {
  const position = geometry.getAttribute('position')
  const index = geometry.index
  if (!index || index.count / 3 < lightModel.least) return geometry
  const [kept] = MeshoptSimplifier.simplify(
    Uint32Array.from(index.array),
    position.array as Float32Array,
    3,
    Math.floor((index.count / 3) * lightModel.share) * 3,
    Math.min(lightModel.error, lightModel.metres / size),
  )
  const light = new THREE.BufferGeometry()
  for (const [name, attribute] of Object.entries(geometry.attributes))
    light.setAttribute(name, attribute)
  light.setIndex(new THREE.BufferAttribute(kept, 1))
  return light
}
