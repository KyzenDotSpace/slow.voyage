import { readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { MeshoptEncoder } from 'meshoptimizer'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { landscapeIds, landscapeProfiles } from '../../../src/game/landscapes'
import type { RoadsideKind } from '../../../src/game/scenes/scene'

export const rockFacets = {
  planes: 6,
  depth: [0.6, 0.8],
  cap: [0.84, 0.94],
  tilt: 0.35,
  crease: 50,
  dent: 0.12,
  passes: 12,
  rest: 0.01,
  filling: 0.88,
} as const

export function corners(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const box = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute)
  const grain = box.getSize(new THREE.Vector3()).length() / 1e5 || 1
  const known = new Map<string, number>()
  return Uint32Array.from({ length: position.count }, (_, vertex) => {
    const key = [position.getX(vertex), position.getY(vertex), position.getZ(vertex)]
      .map((value) => Math.round(value / grain))
      .join()
    const corner = known.get(key) ?? known.size
    known.set(key, corner)
    return corner
  })
}

function facesOf(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const count = (geometry.index?.count ?? position.count) / 3
  const at = (corner: number) =>
    new THREE.Vector3().fromBufferAttribute(position, geometry.index?.getX(corner) ?? corner)
  return Array.from({ length: count }, (_, face) => {
    const a = at(face * 3)
    const area = at(face * 3 + 1)
      .sub(a)
      .cross(at(face * 3 + 2).sub(a))
    return { area, normal: area.clone().normalize() }
  })
}

export function pieces(geometry: THREE.BufferGeometry, corner: Uint32Array) {
  const piece = Uint32Array.from(corner, (_, at) => at)
  const root = (at: number): number => {
    let top = at
    while (piece[top] !== top) top = piece[top] as number
    piece[at] = top
    return top
  }
  const count = (geometry.index?.count ?? corner.length) / 3
  const cornerAt = (at: number) => corner[geometry.index?.getX(at) ?? at] as number
  for (let face = 0; face < count; face++)
    for (const side of [1, 2]) piece[root(cornerAt(face * 3 + side))] = root(cornerAt(face * 3))
  return Array.from({ length: count }, (_, face) => root(cornerAt(face * 3)))
}

function turnedOut(geometry: THREE.BufferGeometry, corner: Uint32Array) {
  const { index } = geometry
  if (!index) return
  const position = geometry.getAttribute('position')
  const { normals } = turned(geometry, corner)
  const whole = pieces(geometry, corner)
  const highest = new Map<number, number>()
  for (let at = 0; at < index.count; at++) {
    const piece = whole[Math.floor(at / 3)] as number
    const top = highest.get(piece)
    if (top === undefined || position.getY(index.getX(at)) > position.getY(top))
      highest.set(piece, index.getX(at))
  }
  for (const [face, piece] of whole.entries()) {
    const top = corner[highest.get(piece) as number] as number
    if ((normals[top] as THREE.Vector3).y >= 0) continue
    const second = index.getX(face * 3 + 1)
    index.setX(face * 3 + 1, index.getX(face * 3 + 2)).setX(face * 3 + 2, second)
  }
}

export function turned(geometry: THREE.BufferGeometry, corner: Uint32Array) {
  const normals: THREE.Vector3[] = []
  const folded = new Set<number>()
  const faces = facesOf(geometry).map(({ area }, face) => ({
    area,
    points: [0, 1, 2].map(
      (side) => corner[geometry.index?.getX(face * 3 + side) ?? face * 3 + side] as number,
    ),
  }))
  for (const { area, points } of faces)
    for (const point of points) normals[point] = (normals[point] ?? new THREE.Vector3()).add(area)
  const around = new THREE.Vector3()
  for (const { area, points } of faces) {
    around.set(0, 0, 0)
    for (const point of points) around.add(normals[point] as THREE.Vector3)
    if (area.dot(around) <= 0) for (const point of points) folded.add(point)
  }
  return { normals, folded }
}

function settled(geometry: THREE.BufferGeometry, corner: Uint32Array) {
  const position = geometry.getAttribute('position')
  const index = Array.from(
    geometry.index?.array ?? Array.from({ length: position.count }, (_, vertex) => vertex),
  )
  const points: THREE.Vector3[] = []
  const beside: Set<number>[] = []
  for (const [vertex, at] of corner.entries())
    points[at] ??= new THREE.Vector3().fromBufferAttribute(position, vertex)
  for (let at = 0; at < index.length; at++) {
    const one = corner[index[at] as number] as number
    const two = corner[index[at - (at % 3) + ((at + 1) % 3)] as number] as number
    beside[one] = (beside[one] ?? new Set()).add(two)
    beside[two] = (beside[two] ?? new Set()).add(one)
  }
  const middle = new THREE.Vector3()
  for (let pass = 0; pass < rockFacets.passes; pass++) {
    const { normals, folded } = turned(geometry, corner)
    let still = folded.size === 0
    for (const [at, point] of points.entries()) {
      const around = [...(beside[at] ?? [])].map((other) => points[other] as THREE.Vector3)
      const normal = (normals[at] as THREE.Vector3).normalize()
      middle.set(0, 0, 0)
      let reach = 0
      for (const other of around) {
        middle.addScaledVector(other, 1 / around.length)
        reach += other.distanceTo(point) / around.length
      }
      if (folded.has(at)) {
        point.copy(middle)
        continue
      }
      const deep = middle.sub(point).dot(normal) - reach * rockFacets.dent
      if (deep <= 0) continue
      point.addScaledVector(normal, deep)
      still &&= deep < reach * rockFacets.rest
    }
    for (const [vertex, at] of corner.entries()) {
      const { x, y, z } = points[at] as THREE.Vector3
      position.setXYZ(vertex, x, y, z)
    }
    if (still) return
  }
}

function smoothed(geometry: THREE.BufferGeometry, crease: number, corner: Uint32Array) {
  const position = geometry.getAttribute('position')
  const index = Array.from(
    geometry.index?.array ?? Array.from({ length: position.count }, (_, vertex) => vertex),
  )
  const least = Math.cos(THREE.MathUtils.degToRad(crease))
  const faces = facesOf(geometry)
  const group = Int32Array.from(index, (_, at) => at)
  const leader = (at: number): number => {
    let top = at
    while (group[top] !== top) top = group[top] as number
    group[at] = top
    return top
  }
  const edges = new Map<string, number[]>()
  for (let at = 0; at < index.length; at++) {
    const next = at - (at % 3) + ((at + 1) % 3)
    const ends = [at, next].sort(
      (one, two) =>
        (corner[index[one] as number] as number) - (corner[index[two] as number] as number),
    ) as [number, number]
    const key = ends.map((end) => corner[index[end] as number]).join()
    const face = faces[Math.floor(at / 3)]
    for (const other of edges.get(key) ?? []) {
      const [first, second] = [Math.floor(other / 3), other]
      const mate = faces[first]
      if (!face || !mate || face.normal.dot(mate.normal) < least) continue
      const flipped = second - (second % 3) + ((second + 1) % 3)
      const pair =
        corner[index[second] as number] === corner[index[ends[0]] as number]
          ? [second, flipped]
          : [flipped, second]
      for (const side of [0, 1] as const) group[leader(pair[side] as number)] = leader(ends[side])
    }
    edges.set(key, [...(edges.get(key) ?? []), at])
  }
  const sums = new Map<number, THREE.Vector3>()
  for (let at = 0; at < index.length; at++) {
    const top = leader(at)
    const sum = sums.get(top) ?? new THREE.Vector3()
    sums.set(top, sum.add((faces[Math.floor(at / 3)] as (typeof faces)[number]).area))
  }
  for (const sum of sums.values()) sum.normalize()
  const kept = new Map<string, number>()
  const from: number[] = []
  const normals: number[] = []
  const next = index.map((vertex, at) => {
    const top = leader(at)
    const key = `${vertex}/${top}`
    const slot = kept.get(key) ?? from.length
    if (slot === from.length) {
      kept.set(key, slot)
      from.push(vertex)
      normals.push(...(sums.get(top) as THREE.Vector3).toArray())
    }
    return slot
  })
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    if (name === 'normal') continue
    const { itemSize } = attribute
    const values = new Float32Array(from.length * itemSize)
    for (const [slot, vertex] of from.entries())
      for (let part = 0; part < itemSize; part++)
        values[slot * itemSize + part] = attribute.getComponent(vertex, part)
    geometry.setAttribute(name, new THREE.BufferAttribute(values, itemSize))
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3))
  geometry.setIndex(next)
}

export function fractured(geometry: THREE.BufferGeometry, seed: string, keep = 0) {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  if (!box) return geometry
  const centre = box.getCenter(new THREE.Vector3())
  const position = geometry.getAttribute('position')
  const corner = corners(position)
  turnedOut(geometry, corner)
  let state = 0
  for (const letter of seed) state = (Math.imul(state, 31) + letter.charCodeAt(0)) | 0
  const next = () => {
    state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0
    return ((state >>> 0) % 100000) / 100000
  }
  const planes: { normal: THREE.Vector3; depth: number }[] = []
  const point = new THREE.Vector3()
  for (let index = 0; index < rockFacets.planes; index++) {
    const turn = next() * Math.PI * 2
    const rise = index === 0 ? 0.9 + (next() * 2 - 1) * rockFacets.tilt : 0
    const normal = new THREE.Vector3(Math.cos(turn), rise, Math.sin(turn)).normalize()
    let reach = 0
    for (let vertex = 0; vertex < position.count; vertex++)
      reach = Math.max(reach, point.fromBufferAttribute(position, vertex).sub(centre).dot(normal))
    const [shallow, deep] = index === 0 ? rockFacets.cap : rockFacets.depth
    const solid = keep * Math.hypot(normal.x, normal.z)
    planes.push({ normal, depth: Math.max(solid, reach * (shallow + next() * (deep - shallow))) })
  }
  for (let vertex = 0; vertex < position.count; vertex++) {
    point.fromBufferAttribute(position, vertex).sub(centre)
    for (const plane of planes) {
      const over = point.dot(plane.normal) - plane.depth
      if (over <= 0) continue
      point.addScaledVector(plane.normal, -over)
    }
    position.setXYZ(vertex, point.x + centre.x, point.y + centre.y, point.z + centre.z)
  }
  settled(geometry, corner)
  smoothed(geometry, rockFacets.crease, corner)
  geometry.computeBoundingBox()
  return geometry
}

export function filling(uncut: THREE.BufferGeometry, cut: THREE.BufferGeometry, radius: number) {
  const centre = new THREE.Box3()
    .setFromBufferAttribute(uncut.getAttribute('position') as THREE.BufferAttribute)
    .getCenter(new THREE.Vector3())
  const way = new THREE.Vector3()
  const point = new THREE.Vector3()
  const reach = (geometry: THREE.BufferGeometry) => {
    const position = geometry.getAttribute('position')
    let most = 0
    for (let at = 0; at < position.count; at++)
      most = Math.max(most, point.fromBufferAttribute(position, at).sub(centre).dot(way))
    return most
  }
  let least = Number.POSITIVE_INFINITY
  for (let step = 0; step < 24; step++) {
    const bearing = (step / 24) * Math.PI * 2
    way.set(Math.cos(bearing), 0, Math.sin(bearing))
    least = Math.min(least, reach(cut) / Math.min(radius, reach(uncut)))
  }
  return least
}

export function rockKinds() {
  const kinds = new Map<string, RoadsideKind>()
  for (const landscape of landscapeIds)
    for (const kind of Object.values(landscapeProfiles[landscape].kinds) as RoadsideKind[])
      if (kind.rock) kinds.set(kind.url, kind)
  return kinds
}

function opened(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const length = view.getUint32(12, true)
  return {
    document: JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length))),
    body: bytes.subarray(28 + length),
  }
}

export async function rockShape(bytes: Uint8Array) {
  await MeshoptDecoder.ready
  const { scene } = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(Uint8Array.from(bytes).buffer, '')
  scene.updateMatrixWorld(true)
  const mesh = scene.getObjectsByProperty('type', 'Mesh')[0] as THREE.Mesh
  const geometry = mesh.geometry.clone()
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const { count, itemSize } = attribute
    const plain = Float32Array.from({ length: count * itemSize }, (_, at) =>
      attribute.getComponent(Math.floor(at / itemSize), at % itemSize),
    )
    geometry.setAttribute(name, new THREE.BufferAttribute(plain, itemSize))
  }
  geometry.applyMatrix4(mesh.matrixWorld)
  geometry.computeBoundingBox()
  return { geometry, place: mesh.matrixWorld, uncut: mesh.userData.uncut as number[] | undefined }
}

function padded(parts: Uint8Array[]) {
  const starts: number[] = []
  let size = 0
  for (const part of parts) {
    starts.push(size)
    size += Math.ceil(part.byteLength / 4) * 4
  }
  const whole = new Uint8Array(size)
  for (const [at, part] of parts.entries()) whole.set(part, starts[at])
  return { joined: whole, starts }
}

export async function carved(bytes: Uint8Array, seed: string, solid: number) {
  const { geometry, place, uncut } = await rockShape(bytes)
  if (uncut) return bytes
  const box = geometry.boundingBox as THREE.Box3
  const size = box.getSize(new THREE.Vector3())
  const extent = [...box.min.toArray(), ...box.max.toArray()]
  const whole = geometry.clone()
  const radius = solid * Math.max(size.x, size.z)
  fractured(geometry, seed, radius)
  if (filling(whole, geometry, radius) < rockFacets.filling)
    throw new Error(`${seed} was cut inside its collision circle`)
  await MeshoptEncoder.ready
  geometry.applyMatrix4(place.clone().invert())
  const { document, body } = opened(bytes)
  const { attributes, indices } = document.meshes[0].primitives[0]
  const index = Uint32Array.from((geometry.index as THREE.BufferAttribute).array)
  const [order, count] = MeshoptEncoder.reorderMesh(index, true, false)
  const packed = (name: string, stride: number, make: (value: number) => number) => {
    const attribute = geometry.getAttribute(name)
    const values = new Uint16Array((count * stride) / 2)
    for (let vertex = 0; vertex < attribute.count; vertex++)
      for (let part = 0; part < attribute.itemSize; part++)
        values[((order[vertex] as number) * stride) / 2 + part] = make(
          attribute.getComponent(vertex, part),
        )
    return new Uint8Array(values.buffer)
  }
  const signed = (value: number) => Math.round(THREE.MathUtils.clamp(value, -1, 1) * 32767)
  const unsigned = (value: number) => Math.round(THREE.MathUtils.clamp(value, 0, 1) * 65535)
  const streams = new Map<number, { raw: Uint8Array; stride: number; mode: string }>()
  const put = (accessor: number, raw: Uint8Array, stride: number, mode: string) => {
    document.accessors[accessor].count = raw.byteLength / stride
    streams.set(document.accessors[accessor].bufferView, { raw, stride, mode })
  }
  put(indices, new Uint8Array(Uint16Array.from(index).buffer), 2, 'TRIANGLES')
  put(attributes.POSITION, packed('position', 8, signed), 8, 'ATTRIBUTES')
  put(attributes.NORMAL, packed('normal', 8, signed), 8, 'ATTRIBUTES')
  put(attributes.TEXCOORD_0, packed('uv', 4, unsigned), 4, 'ATTRIBUTES')
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox as THREE.Box3
  document.accessors[attributes.POSITION].min = min.toArray().map(signed)
  document.accessors[attributes.POSITION].max = max.toArray().map(signed)
  const parts: Uint8Array[] = []
  let fallback = 0
  for (const [at, view] of document.bufferViews.entries()) {
    const stream = streams.get(at)
    if (!stream) {
      parts.push(body.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength))
      continue
    }
    const { raw, stride, mode } = stream
    const encoded = MeshoptEncoder.encodeGltfBuffer(raw, raw.byteLength / stride, stride, mode)
    Object.assign(view, { byteOffset: fallback, byteLength: raw.byteLength })
    Object.assign(view.extensions.EXT_meshopt_compression, {
      byteLength: encoded.byteLength,
      count: raw.byteLength / stride,
    })
    fallback += Math.ceil(raw.byteLength / 4) * 4
    parts.push(encoded)
  }
  const { joined, starts } = padded(parts)
  for (const [at, view] of document.bufferViews.entries())
    (streams.has(at) ? view.extensions.EXT_meshopt_compression : view).byteOffset = starts[at]
  document.buffers[0].byteLength = joined.byteLength
  document.buffers[1].byteLength = fallback
  document.meshes[0].extras = { uncut: extent }
  const text = new TextEncoder().encode(JSON.stringify(document))
  const json = new Uint8Array(Math.ceil(text.byteLength / 4) * 4).fill(32)
  json.set(text)
  const file = new Uint8Array(28 + json.byteLength + joined.byteLength)
  const header = new DataView(file.buffer)
  const words = [0x46546c67, 2, file.byteLength, json.byteLength, 0x4e4f534a]
  for (const [at, word] of words.entries()) header.setUint32(at * 4, word, true)
  file.set(json, 20)
  header.setUint32(20 + json.byteLength, joined.byteLength, true)
  header.setUint32(24 + json.byteLength, 0x004e4942, true)
  file.set(joined, 28 + json.byteLength)
  return file
}

if (import.meta.main) {
  const names = new Set(process.argv.slice(2))
  for (const { url, solid } of rockKinds().values()) {
    const name = basename(url, '.glb')
    if (names.size && !names.has(name)) continue
    const bytes = await readFile(url)
    const file = await carved(bytes, name, solid)
    if (file !== bytes) await writeFile(url, file)
    console.log(name, bytes.byteLength, 'to', file.byteLength, 'bytes')
  }
}
