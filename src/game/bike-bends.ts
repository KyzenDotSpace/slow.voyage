import * as THREE from 'three'
import { type BendName, bendNames } from './damage'

export const bendLook = {
  mirror: { inner: 0.55, below: 0.14, along: 0.16, droop: 1.05, sweep: 0.7 },
  lever: { reach: 0.13, height: 0.09, along: 0.2, droop: 0.42, sweep: 0.5, band: 0.1, rise: 0.6 },
} as const

interface Bent {
  mesh: THREE.Mesh
  indices: number[]
  rest: number[]
  normals: number[]
  toGroup: THREE.Matrix4
  fromGroup: THREE.Matrix4
}

export interface BendRegion {
  name: BendName
  pivot: THREE.Vector3
  side: number
  droop: number
  sweep: number
  parts: Bent[]
}

interface Point {
  mesh: THREE.Mesh
  index: number
  at: THREE.Vector3
  material: string
}

function materialName(mesh: THREE.Mesh) {
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
  return material?.name ?? ''
}

function gather(body: THREE.Object3D, group: THREE.Object3D) {
  group.updateWorldMatrix(true, true)
  const inverse = group.matrixWorld.clone().invert()
  const points: Point[] = []
  const frames = new Map<THREE.Mesh, THREE.Matrix4>()
  body.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const toGroup = inverse.clone().multiply(object.matrixWorld)
    frames.set(object, toGroup)
    const position = object.geometry.getAttribute('position')
    const material = materialName(object)
    for (let index = 0; index < position.count; index++)
      points.push({
        mesh: object,
        index,
        at: new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(toGroup),
        material,
      })
  })
  return { points, frames }
}

function region(
  name: BendName,
  side: number,
  pivot: THREE.Vector3,
  droop: number,
  sweep: number,
  chosen: Point[],
  frames: Map<THREE.Mesh, THREE.Matrix4>,
): BendRegion | null {
  if (!chosen.length) return null
  const byMesh = new Map<THREE.Mesh, Bent>()
  for (const point of chosen) {
    let bent = byMesh.get(point.mesh)
    if (!bent) {
      const toGroup = frames.get(point.mesh) ?? new THREE.Matrix4()
      bent = {
        mesh: point.mesh,
        indices: [],
        rest: [],
        normals: [],
        toGroup,
        fromGroup: toGroup.clone().invert(),
      }
      byMesh.set(point.mesh, bent)
    }
    const position = point.mesh.geometry.getAttribute('position')
    const normal = point.mesh.geometry.getAttribute('normal')
    bent.indices.push(point.index)
    bent.rest.push(
      position.getX(point.index),
      position.getY(point.index),
      position.getZ(point.index),
    )
    if (normal)
      bent.normals.push(
        normal.getX(point.index),
        normal.getY(point.index),
        normal.getZ(point.index),
      )
  }
  return { name, side, pivot, droop, sweep, parts: [...byMesh.values()] }
}

export function bendRegions(body: THREE.Object3D, group: THREE.Object3D) {
  const { points, frames } = gather(body, group)
  const regions: BendRegion[] = []
  if (!points.length) return regions
  const top = points.reduce((most, point) => Math.max(most, point.at.y), 0)
  const { mirror, lever } = bendLook
  for (const side of [-1, 1]) {
    const flank = side > 0 ? 'Right' : 'Left'
    const glass = points.filter((point) => point.material === 'mirror' && point.at.x * side > 0.1)
    const taken = new Set<Point>()
    if (glass.length) {
      const head = glass
        .reduce((sum, point) => sum.add(point.at), new THREE.Vector3())
        .divideScalar(glass.length)
      const low = glass.reduce((least, point) => Math.min(least, point.at.y), head.y)
      const inner = Math.abs(head.x) * mirror.inner
      const chosen = points.filter(
        (point) =>
          point.at.x * side >= inner &&
          point.at.y >= low - mirror.below &&
          Math.abs(point.at.z - head.z) <= mirror.along,
      )
      for (const point of chosen) taken.add(point)
      const base = chosen.reduce((least, point) => Math.min(least, point.at.y), low)
      const made = region(
        `mirror${flank}`,
        side,
        new THREE.Vector3(side * inner, base, head.z),
        mirror.droop,
        mirror.sweep,
        chosen,
        frames,
      )
      if (made) regions.push(made)
    }
    const grips = points.filter(
      (point) =>
        point.material === 'rubber' &&
        point.at.x * side > 0.1 &&
        point.at.y >= top * lever.rise &&
        point.at.z < 0,
    )
    if (!grips.length) continue
    const outer = grips.reduce((most, point) => Math.max(most, point.at.x * side), 0)
    const ends = grips.filter((point) => point.at.x * side >= outer - lever.band)
    const grip = ends
      .reduce((sum, point) => sum.add(point.at), new THREE.Vector3())
      .divideScalar(ends.length)
    const reach = Math.abs(grip.x) - lever.reach
    const chosen = points.filter(
      (point) =>
        !taken.has(point) &&
        point.at.x * side >= reach &&
        Math.abs(point.at.y - grip.y) <= lever.height &&
        Math.abs(point.at.z - grip.z) <= lever.along,
    )
    const made = region(
      `lever${flank}`,
      side,
      new THREE.Vector3(side * reach, grip.y, grip.z),
      lever.droop,
      lever.sweep,
      chosen,
      frames,
    )
    if (made) regions.push(made)
  }
  return regions
}

const turn = new THREE.Matrix4()
const twist = new THREE.Matrix4()
const shift = new THREE.Matrix4()
const back = new THREE.Matrix4()
const whole = new THREE.Matrix4()
const normalTurn = new THREE.Matrix3()
const point = new THREE.Vector3()

export function bendMatrix(region: BendRegion, amount: number, target = new THREE.Matrix4()) {
  turn.makeRotationY(-region.side * region.sweep * amount)
  twist.makeRotationZ(-region.side * region.droop * amount)
  shift.makeTranslation(region.pivot.x, region.pivot.y, region.pivot.z)
  back.makeTranslation(-region.pivot.x, -region.pivot.y, -region.pivot.z)
  return target.copy(shift).multiply(turn).multiply(twist).multiply(back)
}

export class BikeBends {
  regions: BendRegion[] = []
  private body: THREE.Object3D | null = null
  private shown: Record<BendName, number> = {
    mirrorLeft: 0,
    mirrorRight: 0,
    leverLeft: 0,
    leverRight: 0,
  }

  attach(body: THREE.Object3D | null, group: THREE.Object3D) {
    this.restore()
    this.body = body
    this.regions = body ? bendRegions(body, group) : []
    for (const name of bendNames) this.shown[name] = 0
  }

  get attached() {
    return this.body
  }

  apply(bends: Record<BendName, number>) {
    for (const region of this.regions) {
      const amount = bends[region.name]
      if (amount === this.shown[region.name]) continue
      this.shown[region.name] = amount
      this.write(region, amount)
    }
  }

  restore() {
    for (const region of this.regions) {
      if (this.shown[region.name] !== 0) this.write(region, 0)
      this.shown[region.name] = 0
    }
  }

  private write(region: BendRegion, amount: number) {
    bendMatrix(region, amount, whole)
    for (const part of region.parts) {
      const local = part.fromGroup.clone().multiply(whole).multiply(part.toGroup)
      normalTurn.getNormalMatrix(local)
      const position = part.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
      const normal = part.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined
      for (let index = 0; index < part.indices.length; index++) {
        const vertex = part.indices[index] ?? 0
        point
          .set(
            part.rest[index * 3] ?? 0,
            part.rest[index * 3 + 1] ?? 0,
            part.rest[index * 3 + 2] ?? 0,
          )
          .applyMatrix4(local)
        position.setXYZ(vertex, point.x, point.y, point.z)
        if (normal && part.normals.length) {
          point
            .set(
              part.normals[index * 3] ?? 0,
              part.normals[index * 3 + 1] ?? 0,
              part.normals[index * 3 + 2] ?? 0,
            )
            .applyMatrix3(normalTurn)
            .normalize()
          normal.setXYZ(vertex, point.x, point.y, point.z)
        }
      }
      position.needsUpdate = true
      if (normal) normal.needsUpdate = true
      part.mesh.geometry.computeBoundingSphere()
    }
  }
}
