import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import * as THREE from 'three'
import { kindScale, surfaceKind } from './traffic-look'

export const farBodies = { slip: 0.06, least: 12, facing: 0.02, kind: 1 } as const

const whole: ReadonlySet<number> = new Set([surfaceKind.glass, surfaceKind.head, surfaceKind.tail])

const kindAt = (surface: THREE.BufferAttribute, vertex: number) =>
  (surface.array[vertex * 4 + 1] as number) / kindScale

function traits(geometry: THREE.BufferGeometry) {
  const normal = geometry.getAttribute('normal')
  const surface = geometry.getAttribute('_surface') as THREE.BufferAttribute
  const values = new Float32Array(normal.count * 5)
  for (let vertex = 0; vertex < normal.count; vertex++)
    values.set(
      [
        normal.getX(vertex),
        normal.getY(vertex),
        normal.getZ(vertex),
        kindAt(surface, vertex),
        surface.getX(vertex),
      ],
      vertex * 5,
    )
  return values
}

export const farBodiesReady = () => MeshoptSimplifier.ready

export async function farBody(geometry: THREE.BufferGeometry) {
  await farBodiesReady()
  return leanBody(geometry)
}

export function leanBody(geometry: THREE.BufferGeometry) {
  const { slip, least, facing, kind } = farBodies
  const surface = geometry.getAttribute('_surface') as THREE.BufferAttribute
  const held = Uint8Array.from({ length: surface.count }, (_, vertex) =>
    whole.has(kindAt(surface, vertex)) ? 1 : 0,
  )
  const [index] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(geometry.getIndex()?.array ?? []),
    geometry.getAttribute('position').array as Float32Array,
    3,
    traits(geometry),
    5,
    [facing, facing, facing, kind, kind],
    held,
    least * 3,
    slip,
    ['ErrorAbsolute', 'Permissive'],
  )
  const [places, count] = MeshoptSimplifier.compactMesh(index)
  const lean = new THREE.BufferGeometry()
  for (const [name, source] of Object.entries(geometry.attributes)) {
    const { array, itemSize, normalized } = source as THREE.BufferAttribute
    const values = array instanceof Uint8Array ? Uint8Array : Float32Array
    const kept = new values(count * itemSize)
    for (const [vertex, place] of places.entries())
      if (place < count)
        kept.set(array.subarray(vertex * itemSize, (vertex + 1) * itemSize), place * itemSize)
    lean.setAttribute(name, new THREE.BufferAttribute(kept, itemSize, normalized))
  }
  lean.setIndex(new THREE.BufferAttribute(index, 1))
  return lean
}
