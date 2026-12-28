import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export type Steps<Result> = Generator<undefined, Result, undefined>

export const sliceSize = {
  checked: 8,
  spheres: 800,
  parts: 48,
  indices: 6000,
  values: 30000,
  corners: 6000,
} as const

export function remember<Key, Value>(
  memory: Map<Key, Value>,
  key: Key,
  value: Value,
  most: number,
) {
  if (!memory.has(key)) while (memory.size >= most) memory.delete(memory.keys().next().value as Key)
  memory.set(key, value)
  return value
}

export function finished<Result>(steps: Steps<Result>) {
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

export function* sift<T>(
  list: readonly T[],
  keep: (item: T) => boolean,
  batch: number = sliceSize.checked,
): Steps<T[]> {
  const kept: T[] = []
  for (let index = 0; index < list.length; index++) {
    if (index && index % batch === 0) yield
    const item = list[index] as T
    if (keep(item)) kept.push(item)
  }
  return kept
}

const placed = new THREE.Matrix4()
const reached = new THREE.Sphere()
const around = new THREE.Box3()

export function* boundSteps(mesh: THREE.InstancedMesh): Steps<void> {
  const { geometry } = mesh
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  const shape = geometry.boundingSphere as THREE.Sphere
  const bound = new THREE.Sphere().makeEmpty()
  const box = new THREE.Box3()
  for (let index = 0; index < mesh.count; index++) {
    if (index && index % sliceSize.spheres === 0) yield
    mesh.getMatrixAt(index, placed)
    bound.union(reached.copy(shape).applyMatrix4(placed))
    box.union(reached.getBoundingBox(around))
  }
  mesh.boundingSphere = bound
  mesh.boundingBox = box
}

function alike(first: THREE.BufferGeometry, other: THREE.BufferGeometry) {
  const names = Object.keys(first.attributes)
  if (!first.index !== !other.index || Object.keys(other.attributes).length !== names.length)
    return false
  if (Object.keys(other.morphAttributes).length) return false
  for (const name of names) {
    const a = first.attributes[name]
    const b = other.attributes[name]
    if (
      !(a instanceof THREE.BufferAttribute) ||
      !(b instanceof THREE.BufferAttribute) ||
      a.array.constructor !== b.array.constructor ||
      a.itemSize !== b.itemSize ||
      a.normalized !== b.normalized ||
      a.gpuType !== b.gpuType
    )
      return false
  }
  return true
}

type Values = Float32Array
type Room = new (length: number) => Values

export function* mergeSteps(
  parts: readonly THREE.BufferGeometry[],
): Steps<THREE.BufferGeometry | null> {
  const [first] = parts
  if (!first) return null
  let vertices = 0
  let corners = 0
  for (let index = 0; index < parts.length; index++) {
    if (index && index % sliceSize.parts === 0) yield
    const part = parts[index] as THREE.BufferGeometry
    if (!alike(first, part)) return mergeGeometries([...parts])
    vertices += part.getAttribute('position').count
    corners += part.index?.count ?? 0
  }
  const merged = new THREE.BufferGeometry()
  if (first.index) {
    const wide = new Uint32Array(corners)
    let at = 0
    let offset = 0
    let highest = 0
    for (const part of parts) {
      const source = part.index as THREE.BufferAttribute
      const { array } = source
      for (let corner = 0; corner < source.count; corner++) {
        if (at && at % sliceSize.indices === 0) yield
        const value = (array[corner] as number) + offset
        if (value > highest) highest = value
        wide[at++] = value
      }
      offset += part.getAttribute('position').count
    }
    merged.setIndex(new THREE.BufferAttribute(highest >= 65535 ? wide : new Uint16Array(wide), 1))
  }
  for (const [name, attribute] of Object.entries(first.attributes)) {
    yield
    const { itemSize, normalized, array, gpuType } = attribute as THREE.BufferAttribute
    const values = new (array.constructor as Room)(vertices * itemSize)
    let at = 0
    let copied = 0
    for (let index = 0; index < parts.length; index++) {
      const source = (parts[index] as THREE.BufferGeometry).attributes[
        name
      ] as THREE.BufferAttribute
      if (copied > sliceSize.values || (index && index % sliceSize.parts === 0)) {
        copied = 0
        yield
      }
      values.set(source.array as Values, at)
      at += source.count * itemSize
      copied += source.count * itemSize
    }
    const joined = new THREE.BufferAttribute(values, itemSize, normalized)
    joined.gpuType = gpuType
    merged.setAttribute(name, joined)
  }
  return merged
}

function* unitSteps(normals: Float32Array): Steps<void> {
  for (let at = 0; at < normals.length; at += 3) {
    if (at && at % (sliceSize.corners * 3) === 0) yield
    const x = normals[at] as number
    const y = normals[at + 1] as number
    const z = normals[at + 2] as number
    const share = 1 / (Math.sqrt(x * x + y * y + z * z) || 1)
    normals[at] = x * share
    normals[at + 1] = y * share
    normals[at + 2] = z * share
  }
}

export function* normalSteps(geometry: THREE.BufferGeometry): Steps<void> {
  const { index } = geometry
  const position = geometry.getAttribute('position')
  if (
    geometry.getAttribute('normal') ||
    !(position instanceof THREE.BufferAttribute) ||
    position.itemSize !== 3 ||
    position.normalized
  ) {
    geometry.computeVertexNormals()
    return
  }
  const spots = position.array
  const corners = index?.array
  const count = index?.count ?? position.count
  const normals = new Float32Array(position.count * 3)
  for (let at = 0; at < count; at += 3) {
    if (at && at % sliceSize.corners === 0) yield
    const a = (corners ? (corners[at] as number) : at) * 3
    const b = (corners ? (corners[at + 1] as number) : at + 1) * 3
    const c = (corners ? (corners[at + 2] as number) : at + 2) * 3
    const bx = spots[b] as number
    const by = spots[b + 1] as number
    const bz = spots[b + 2] as number
    const ex = (spots[c] as number) - bx
    const ey = (spots[c + 1] as number) - by
    const ez = (spots[c + 2] as number) - bz
    const fx = (spots[a] as number) - bx
    const fy = (spots[a + 1] as number) - by
    const fz = (spots[a + 2] as number) - bz
    const x = ey * fz - ez * fy
    const y = ez * fx - ex * fz
    const z = ex * fy - ey * fx
    const ax = (normals[a] as number) + x
    const ay = (normals[a + 1] as number) + y
    const az = (normals[a + 2] as number) + z
    const mx = (normals[b] as number) + x
    const my = (normals[b + 1] as number) + y
    const mz = (normals[b + 2] as number) + z
    const nx = (normals[c] as number) + x
    const ny = (normals[c + 1] as number) + y
    const nz = (normals[c + 2] as number) + z
    normals[a] = ax
    normals[a + 1] = ay
    normals[a + 2] = az
    normals[b] = mx
    normals[b + 1] = my
    normals[b + 2] = mz
    normals[c] = nx
    normals[c + 1] = ny
    normals[c + 2] = nz
  }
  yield
  yield* unitSteps(normals)
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
}
