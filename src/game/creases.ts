import * as THREE from 'three'

export const creases = {
  bent: 0.4,
  joined: 0.5,
  flat: 0.97,
  round: [0.75, 0.93],
  turn: 0.9,
  same: 2e-3,
} as const

type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute
type Values = THREE.TypedArray

interface Reading {
  values: Values
  stride: number
  start: number
}

interface Found {
  wrong: number[]
  marks: Uint8Array
}

const wrongMark = 1
const roundMark = 2
const flatMark = 4
const [least, most] = creases.round

function reading(source: Attribute): Reading {
  if (source instanceof THREE.InterleavedBufferAttribute)
    return { values: source.data.array, stride: source.data.stride, start: source.offset }
  return { values: source.array, stride: source.itemSize, start: 0 }
}

function search(corners: Values, position: Reading, normal: Reading, count: number): Found {
  const wrong: number[] = []
  const marks = new Uint8Array(count)
  const points = position.values
  const { stride, start } = position
  const facing = normal.values
  const step = normal.stride
  const from = normal.start
  const total = corners.length
  for (let at = 0; at < total; at += 3) {
    const a = start + (corners[at] as number) * stride
    const b = start + (corners[at + 1] as number) * stride
    const c = start + (corners[at + 2] as number) * stride
    const ax = points[a] as number
    const ay = points[a + 1] as number
    const az = points[a + 2] as number
    const bx = (points[b] as number) - ax
    const by = (points[b + 1] as number) - ay
    const bz = (points[b + 2] as number) - az
    const cx = (points[c] as number) - ax
    const cy = (points[c + 1] as number) - ay
    const cz = (points[c + 2] as number) - az
    const x = by * cz - bz * cy
    const y = bz * cx - bx * cz
    const z = bx * cy - by * cx
    const size = x * x + y * y + z * z
    if (size === 0) continue
    for (let turn = 0; turn < 3; turn++) {
      const vertex = corners[at + turn] as number
      const own = from + vertex * step
      const nx = facing[own] as number
      const ny = facing[own + 1] as number
      const nz = facing[own + 2] as number
      const share =
        (nx * x + ny * y + nz * z) / Math.sqrt(size * (nx * nx + ny * ny + nz * nz) || 1)
      if (share >= creases.flat) marks[vertex] = (marks[vertex] as number) | flatMark
      else if (share < creases.bent) {
        marks[vertex] = (marks[vertex] as number) | wrongMark
        wrong.push(at + turn)
      } else if (share >= least && share <= most)
        marks[vertex] = (marks[vertex] as number) | roundMark
    }
  }
  return { wrong, marks }
}

function spotsOf(position: Reading, marks: Uint8Array) {
  const { values, stride, start } = position
  const keys =
    values instanceof Float32Array
      ? new Int32Array(values.buffer, values.byteOffset, values.length)
      : values
  const count = marks.length
  const room = 2 ** Math.ceil(Math.log2(4 + count * 2))
  const slots = new Int32Array(room)
  const spots = new Int32Array(count)
  const seen = new Uint8Array(count + 1)
  for (let vertex = 0; vertex < count; vertex++) {
    const at = start + vertex * stride
    const x = keys[at] as number
    const y = keys[at + 1] as number
    const z = keys[at + 2] as number
    let slot = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)
    slot = (slot ^ (slot >>> 15)) & (room - 1)
    let first = slots[slot] as number
    while (first > 0) {
      const other = start + (first - 1) * stride
      if (keys[other] === x && keys[other + 1] === y && keys[other + 2] === z) break
      slot = (slot + 1) & (room - 1)
      first = slots[slot] as number
    }
    if (first === 0) {
      first = vertex + 1
      slots[slot] = first
    }
    spots[vertex] = first
    const mark = marks[vertex] as number
    seen[first] = (seen[first] as number) | (mark === flatMark ? flatMark : mark & ~flatMark)
  }
  return { spots, seen }
}

function gather(corners: Values, spots: Int32Array, seen: Uint8Array) {
  const both = roundMark | flatMark
  const around = new Map<number, number[]>()
  for (let at = 0; at < corners.length; at++) {
    const spot = spots[corners[at] as number] as number
    const mark = seen[spot] as number
    if ((mark & wrongMark) === 0 && (mark & both) !== both) continue
    const list = around.get(spot)
    if (list) list.push(at)
    else around.set(spot, [at])
  }
  return around
}

function widened(geometry: THREE.BufferGeometry, from: readonly number[]) {
  const woven = new Map<THREE.InterleavedBuffer, THREE.InterleavedBuffer>()
  const stretch = (values: Values, stride: number, count: number) => {
    const wide = new (values.constructor as new (length: number) => Values)(
      (count + from.length) * stride,
    )
    wide.set(values)
    for (const [extra, vertex] of from.entries())
      wide.copyWithin((count + extra) * stride, vertex * stride, (vertex + 1) * stride)
    return wide
  }
  for (const [name, source] of Object.entries(geometry.attributes)) {
    const { count, itemSize, normalized } = source
    if (source instanceof THREE.InterleavedBufferAttribute) {
      const { data, offset } = source
      const wide =
        woven.get(data) ??
        new THREE.InterleavedBuffer(stretch(data.array, data.stride, count), data.stride)
      woven.set(data, wide)
      geometry.setAttribute(
        name,
        new THREE.InterleavedBufferAttribute(wide, itemSize, offset, normalized),
      )
    } else
      geometry.setAttribute(
        name,
        new THREE.BufferAttribute(stretch(source.array, itemSize, count), itemSize, normalized),
      )
  }
}

const facing = new THREE.Vector3()
const second = new THREE.Vector3()
const third = new THREE.Vector3()

export function mendCreases(geometry: THREE.BufferGeometry) {
  const index = geometry.getIndex()
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  if (!index || !normal || Object.keys(geometry.morphAttributes).length > 0) return 0
  const corners = index.array
  const place = reading(position)
  const { wrong, marks } = search(corners, place, reading(normal), position.count)
  const { spots, seen } = spotsOf(place, marks)
  const around = gather(corners, spots, seen)
  if (around.size === 0) return 0

  const slopeOf = (at: number) => {
    const face = at - (at % 3)
    const a = corners[face] as number
    const b = corners[face + 1] as number
    const c = corners[face + 2] as number
    const [x, y, z] = [position.getX(a), position.getY(a), position.getZ(a)]
    second.set(position.getX(b) - x, position.getY(b) - y, position.getZ(b) - z)
    third.set(position.getX(c) - x, position.getY(c) - y, position.getZ(c) - z)
    return new THREE.Vector3().crossVectors(second, third)
  }
  const facingAt = (vertex: number) => facing.fromBufferAttribute(normal, vertex).normalize()
  const from: number[] = []
  const fresh: THREE.Vector3[] = []
  const copies = new Map<number, number[]>()
  const turned: [corner: number, copy: number][] = []
  const turnCorner = (at: number, to: THREE.Vector3) => {
    const vertex = corners[at] as number
    const made = copies.get(vertex) ?? []
    copies.set(vertex, made)
    let copy = made.find((copy) => (fresh[copy]?.distanceTo(to) ?? 1) < creases.same)
    if (copy === undefined) {
      copy = from.length
      made.push(copy)
      from.push(vertex)
      fresh.push(to.clone())
    }
    turned.push([at, copy])
  }

  const sum = new THREE.Vector3()
  const bent = new Set(wrong)
  for (const [spot, list] of around) {
    const slopes = list.map(slopeOf)
    const units = slopes.map((slope) => slope.clone().normalize())
    const mark = seen[spot] as number
    for (const [slot, at] of list.entries()) {
      const unit = units[slot] as THREE.Vector3
      const vertex = corners[at] as number
      if (bent.has(at)) {
        sum.set(0, 0, 0)
        for (const [beside, slope] of slopes.entries())
          if ((units[beside] as THREE.Vector3).dot(unit) > creases.joined) sum.add(slope)
        turnCorner(at, sum.normalize())
        continue
      }
      if (marks[vertex] !== flatMark || !(mark & roundMark) || unit.lengthSq() === 0) continue
      const smooth = list.find((other, beside) => {
        const slope = units[beside] as THREE.Vector3
        if (!((marks[corners[other] as number] as number) & roundMark)) return false
        const near = facingAt(corners[other] as number)
        const own = near.dot(slope)
        const share = near.dot(unit)
        return (
          own >= least &&
          own <= most &&
          share >= least &&
          share <= most &&
          slope.dot(unit) <= creases.turn
        )
      })
      if (smooth !== undefined) turnCorner(at, facingAt(corners[smooth] as number))
    }
  }
  if (from.length === 0) return 0

  const first = position.count
  widened(geometry, from)
  const normals = geometry.getAttribute('normal')
  for (const [copy, { x, y, z }] of fresh.entries()) normals.setXYZ(first + copy, x, y, z)
  const wide = first + from.length > 65535 ? new Uint32Array(corners) : new Uint16Array(corners)
  for (const [at, copy] of turned) wide[at] = first + copy
  geometry.setIndex(new THREE.BufferAttribute(wide, 1))
  return from.length
}
