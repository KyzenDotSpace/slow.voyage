import * as THREE from 'three'
import { type Corner, corners, type PartName, partLayout } from './damage'
import { onDoorSkin } from './door-skin'

export const looseLook = {
  depth: 0.7,
  hinge: 0.2,
  rise: 0.1,
  splay: 0.18,
  peel: 0.22,
  graze: 0.012,
  mirrorInboard: 0.35,
  mirrorRoom: { inner: 0.05, outer: 0.07, below: 0.1, above: 0.07, ahead: 0.2, behind: 0.06 },
  lampReach: 0.32,
  lampInboard: 0.18,
  shard: 0.3,
  cap: 0.36,
  thinnest: 0.03,
} as const

export interface BodyShape {
  front: number
  rear: number
  halfWidth: number
  headTop: number
  tailTop: number
  floor: number
}

export function bumperSag(
  bumpers: Readonly<Record<Corner, number>>,
  shape: BodyShape,
  x: number,
  y: number,
  z: number,
  out: THREE.Vector3,
) {
  const s = -z
  for (const corner of corners) {
    const hang = bumpers[corner]
    if (hang <= 0) continue
    const front = corner.startsWith('front')
    const side = corner.endsWith('Right') ? 1 : -1
    const end = front ? shape.front : shape.rear
    const along = (front ? s : -s) - (end - looseLook.depth)
    if (along <= 0) continue
    const hinge = shape.halfWidth * looseLook.hinge
    const reach = (x * side - hinge) / Math.max(0.1, shape.halfWidth - hinge)
    if (reach <= 0) continue
    const top = front ? shape.headTop : shape.tailTop
    const low = 1 - THREE.MathUtils.smoothstep(y, top - looseLook.rise, top + 0.02)
    if (low <= 0) continue
    const weight =
      Math.min(1, reach) ** 1.6 *
      THREE.MathUtils.smoothstep(Math.min(1, along / looseLook.depth), 0, 1) *
      low
    const drop =
      Math.min(1, hang / partLayout.bumperTouch) * (shape.floor + looseLook.graze) * weight
    out.y -= drop
    out.x += side * drop * looseLook.splay
    out.z -= (front ? 1 : -1) * drop * looseLook.peel
  }
  return out
}

interface Bucket {
  material: THREE.Material
  position: number[]
  normal: number[]
  extra: Map<string, { size: number; values: number[] }>
}

interface Cut {
  mesh: THREE.Mesh
  index: THREE.BufferAttribute | null
  geometry: THREE.BufferGeometry | null
}

export interface LoosePiece {
  object: THREE.Group
  size: THREE.Vector3
  place: THREE.Vector3
  turn: THREE.Quaternion
  geometries: THREE.BufferGeometry[]
}

export interface Triangle {
  centre: THREE.Vector3
  a: THREE.Vector3
  b: THREE.Vector3
  c: THREE.Vector3
  material: THREE.Material
}

const carried = ['uv', 'color', 'surface'] as const

export type Region = (triangle: Triangle) => boolean

const a = new THREE.Vector3()
const b = new THREE.Vector3()
const c = new THREE.Vector3()
const centre = new THREE.Vector3()
const normal = new THREE.Vector3()

export class LooseParts {
  private cuts: Cut[] = []

  get cut() {
    return this.cuts.length > 0
  }

  detach(
    frame: THREE.Object3D,
    meshes: readonly THREE.Mesh[],
    region: Region,
    owned: boolean,
  ): LoosePiece | null {
    frame.updateMatrixWorld(true)
    const inverse = frame.matrixWorld.clone().invert()
    const buckets = new Map<THREE.Material, Bucket>()
    for (const mesh of meshes) {
      const material = mesh.material
      if (Array.isArray(material)) continue
      const geometry = mesh.geometry as THREE.BufferGeometry
      const position = geometry.getAttribute('position')
      if (position?.itemSize !== 3) continue
      const normals = geometry.getAttribute('normal')
      const extras = carried.flatMap((name) => {
        const attribute = geometry.getAttribute(name)
        return attribute ? [{ name, attribute }] : []
      })
      const toCar = inverse.clone().multiply(mesh.matrixWorld)
      const turn = new THREE.Matrix3().getNormalMatrix(toCar)
      const index = geometry.getIndex()
      const count = index ? index.count : position.count
      const keep: number[] = []
      let taken = 0
      for (let at = 0; at + 2 < count; at += 3) {
        const i0 = index ? index.getX(at) : at
        const i1 = index ? index.getX(at + 1) : at + 1
        const i2 = index ? index.getX(at + 2) : at + 2
        a.fromBufferAttribute(position, i0).applyMatrix4(toCar)
        b.fromBufferAttribute(position, i1).applyMatrix4(toCar)
        c.fromBufferAttribute(position, i2).applyMatrix4(toCar)
        centre.copy(a).add(b).add(c).divideScalar(3)
        if (!region({ centre, a, b, c, material })) {
          keep.push(i0, i1, i2)
          continue
        }
        taken++
        let bucket = buckets.get(material)
        if (!bucket) {
          bucket = {
            material,
            position: [],
            normal: [],
            extra: new Map(
              extras.map(({ name, attribute }) => [name, { size: attribute.itemSize, values: [] }]),
            ),
          }
          buckets.set(material, bucket)
        }
        for (const [corner, vertex] of [
          [a, i0],
          [b, i1],
          [c, i2],
        ] as const) {
          bucket.position.push(corner.x, corner.y, corner.z)
          if (normals) {
            normal.fromBufferAttribute(normals, vertex).applyMatrix3(turn).normalize()
            bucket.normal.push(normal.x, normal.y, normal.z)
          }
          for (const { name, attribute } of extras) {
            const extra = bucket.extra.get(name)
            for (let part = 0; extra && part < extra.size; part++)
              extra.values.push(attribute.getComponent(vertex, part))
          }
        }
      }
      if (!taken) continue
      const cut: Cut = { mesh, index, geometry: null }
      if (owned) {
        cut.geometry = geometry
        mesh.geometry = geometry.clone()
      }
      const target = mesh.geometry as THREE.BufferGeometry
      target.setIndex(keep)
      if (!this.cuts.some((entry) => entry.mesh === mesh)) this.cuts.push(cut)
    }
    if (!buckets.size) return null
    const box = new THREE.Box3()
    for (const bucket of buckets.values())
      for (let at = 0; at < bucket.position.length; at += 3)
        box.expandByPoint(
          a.set(
            bucket.position[at] ?? 0,
            bucket.position[at + 1] ?? 0,
            bucket.position[at + 2] ?? 0,
          ),
        )
    const middle = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    size.set(
      Math.max(looseLook.thinnest, size.x),
      Math.max(looseLook.thinnest, size.y),
      Math.max(looseLook.thinnest, size.z),
    )
    const object = new THREE.Group()
    const geometries: THREE.BufferGeometry[] = []
    for (const bucket of buckets.values()) {
      const geometry = new THREE.BufferGeometry()
      const positions = new Float32Array(bucket.position)
      for (let at = 0; at < positions.length; at += 3) {
        positions[at] = (positions[at] ?? 0) - middle.x
        positions[at + 1] = (positions[at + 1] ?? 0) - middle.y
        positions[at + 2] = (positions[at + 2] ?? 0) - middle.z
      }
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      if (bucket.normal.length === bucket.position.length)
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.normal, 3))
      else geometry.computeVertexNormals()
      for (const [name, { size, values }] of bucket.extra)
        if (values.length * 3 === bucket.position.length * size)
          geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size))
      const mesh = new THREE.Mesh(geometry, bucket.material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      object.add(mesh)
      geometries.push(geometry)
    }
    const place = middle.clone().applyMatrix4(frame.matrixWorld)
    const turn = frame.getWorldQuaternion(new THREE.Quaternion())
    return { object, size, place, turn, geometries }
  }

  restore() {
    for (const cut of this.cuts) {
      if (cut.geometry) {
        ;(cut.mesh.geometry as THREE.BufferGeometry).dispose()
        cut.mesh.geometry = cut.geometry
      } else (cut.mesh.geometry as THREE.BufferGeometry).setIndex(cut.index)
    }
    this.cuts = []
  }

  forget() {
    this.cuts = []
  }
}

export function mirrorGlass(
  meshes: readonly THREE.Mesh[],
  frame: THREE.Object3D,
  side: number,
  halfWidth: number,
) {
  frame.updateMatrixWorld(true)
  const inverse = frame.matrixWorld.clone().invert()
  const glass = new THREE.Box3()
  const point = new THREE.Vector3()
  for (const mesh of meshes) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    if (!materials.some((material) => material.name === 'mirror')) continue
    const position = (mesh.geometry as THREE.BufferGeometry).getAttribute('position')
    if (!position) continue
    const toCar = inverse.clone().multiply(mesh.matrixWorld)
    for (let index = 0; index < position.count; index++) {
      point.fromBufferAttribute(position, index).applyMatrix4(toCar)
      if (point.x * side > halfWidth * looseLook.mirrorInboard) glass.expandByPoint(point)
    }
  }
  return glass.isEmpty() ? null : glass
}

export function mirrorRegion(
  meshes: readonly THREE.Mesh[],
  frame: THREE.Object3D,
  side: number,
  halfWidth: number,
): Region | null {
  const glass = mirrorGlass(meshes, frame, side, halfWidth)
  if (!glass) return null
  const room = looseLook.mirrorRoom
  const inner = (side > 0 ? glass.min.x : -glass.max.x) - room.inner
  const outer = (side > 0 ? glass.max.x : -glass.min.x) + room.outer
  const low = glass.min.y - room.below
  const high = glass.max.y + room.above
  const back = -glass.max.z - room.behind
  const ahead = -glass.min.z + room.ahead
  const inside = (vertex: THREE.Vector3) => {
    const across = vertex.x * side
    const s = -vertex.z
    return (
      across >= inner &&
      across <= outer &&
      vertex.y >= low &&
      vertex.y <= high &&
      s >= back &&
      s <= ahead
    )
  }
  return (triangle) =>
    !triangle.material.userData.glass &&
    inside(triangle.a) &&
    inside(triangle.b) &&
    inside(triangle.c) &&
    !onDoorSkin(triangle, side, glass) &&
    Math.max(
      triangle.a.distanceTo(triangle.b),
      triangle.b.distanceTo(triangle.c),
      triangle.c.distanceTo(triangle.a),
    ) < looseLook.shard
}

export function lampRegion(spot: THREE.Vector3, side: number): Region {
  return (triangle) =>
    triangle.centre.x * side > looseLook.lampInboard &&
    triangle.centre.distanceTo(spot) < looseLook.lampReach
}

export function capRegion(axle: THREE.Vector3, side: number, radius: number): Region {
  const reach = radius * looseLook.cap
  const near = (vertex: THREE.Vector3) =>
    Math.hypot(vertex.y - axle.y, vertex.z - axle.z) < reach * 1.15
  return (triangle) =>
    !/tyre|tire/i.test(triangle.material.name) &&
    (triangle.centre.x - axle.x) * side > 0.01 &&
    Math.hypot(triangle.centre.y - axle.y, triangle.centre.z - axle.z) < reach &&
    near(triangle.a) &&
    near(triangle.b) &&
    near(triangle.c)
}

export function partSide(part: PartName) {
  return part.endsWith('Right') ? 1 : -1
}
