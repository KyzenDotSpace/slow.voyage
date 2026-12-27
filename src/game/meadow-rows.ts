import * as THREE from 'three'
import { drawRank, rankObject } from './draw-order'
import { instances } from './instances'
import { boundSteps, type Steps } from './steps'
import { sendRanges, streamed } from './tree-pool'

export const meadowRows = {
  length: 30,
  near: 30,
  turn: 0.2,
  batch: 700,
  swaps: 500,
} as const

interface Row {
  mesh: THREE.InstancedMesh
  sown: Uint32Array
  from: number
  to: number
  ahead: boolean
  swapped: number
}

const seating = 65536
const look = new THREE.Vector3()
const tuft = new THREE.Matrix4()

function swap(values: THREE.TypedArray, size: number, a: number, b: number) {
  for (let part = 0; part < size; part++) {
    const held = values[a * size + part] as number
    values[a * size + part] = values[b * size + part] as number
    values[b * size + part] = held
  }
}

function sendWhole(attribute: THREE.BufferAttribute, count: number) {
  attribute.clearUpdateRanges()
  if (count) sendRanges(attribute, [[0, count]])
}

export class MeadowRows extends THREE.Group {
  rows: Row[] = []
  constructor(readonly end: number) {
    super()
    this.name = 'meadow'
  }
  dress(blade: THREE.BufferGeometry) {
    for (const { mesh } of this.rows) mesh.geometry = blade
  }
  reseat(seat: (tuft: THREE.Matrix4) => void) {
    for (const { mesh } of this.rows) {
      for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, tuft)
        seat(tuft)
        mesh.setMatrixAt(index, tuft)
      }
      sendWhole(mesh.instanceMatrix, mesh.count)
    }
  }
  thin(most: number) {
    for (const row of this.rows) {
      const { mesh, sown } = row
      while (row.swapped) this.reverse(row)
      const matrices = mesh.instanceMatrix.array
      const colors = mesh.instanceColor?.array
      let kept = 0
      for (let index = 0; index < mesh.count; index++) {
        if ((sown[index] as number) >= most) continue
        matrices.copyWithin(kept * 16, index * 16, index * 16 + 16)
        colors?.copyWithin(kept * 3, index * 3, index * 3 + 3)
        sown[kept++] = sown[index] as number
      }
      if (kept === mesh.count) continue
      row.swapped = 0
      mesh.count = kept
      mesh.visible = kept > 0
      sendWhole(mesh.instanceMatrix, kept)
      if (mesh.instanceColor) sendWhole(mesh.instanceColor, kept)
    }
  }
  arrange(eye: number, ahead: boolean, turning: boolean) {
    let turned = false
    for (const row of this.rows) {
      const gap = Math.max(row.from - eye, eye - row.to, 0)
      row.mesh.visible = gap < this.end && row.mesh.count > 0
      rankObject(row.mesh, gap < meadowRows.near ? drawRank.tufts : drawRank.blades)
      if (!turning || turned || !row.mesh.visible) continue
      if (row.ahead === ahead && !row.swapped) continue
      this.reverse(row)
      turned = true
    }
    return turned
  }
  private reverse(row: Row) {
    const { mesh, sown } = row
    const matrices = mesh.instanceMatrix.array
    const colors = mesh.instanceColor?.array
    const { count } = mesh
    const half = Math.floor(count / 2)
    const first = row.swapped
    const end = Math.min(half, first + meadowRows.swaps)
    for (let from = first; from < end; from++) {
      const to = count - 1 - from
      swap(matrices, 16, from, to)
      if (colors) swap(colors, 3, from, to)
      swap(sown, 1, from, to)
    }
    if (end > first) {
      const moved = [
        [first, end - first],
        [count - end, end - first],
      ] as const
      sendRanges(mesh.instanceMatrix, moved)
      if (mesh.instanceColor) sendRanges(mesh.instanceColor, moved)
    }
    row.swapped = end < half ? end : 0
    if (end === half) row.ahead = !row.ahead
  }
}

export function* meadowRowSteps(
  sown: THREE.InstancedMesh,
  start: number,
  length: number,
  end: number,
  sway: number,
): Steps<MeadowRows> {
  const meadow = new MeadowRows(end)
  const many = Math.round(length / meadowRows.length)
  const matrices = sown.instanceMatrix.array
  const colors = sown.instanceColor?.array
  const keys: number[][] = Array.from({ length: many }, () => [])
  for (let index = 0; index < sown.count; index++) {
    if (index && index % (meadowRows.batch * 2) === 0) yield
    const along = -(matrices[index * 16 + 14] as number)
    const row = Math.min(many - 1, Math.max(0, Math.floor(along / meadowRows.length)))
    keys[row]?.push(Math.round((along + 1) * 256) * seating + index)
  }
  for (const [at, held] of keys.entries()) {
    if (!held.length) continue
    yield
    const order = Float64Array.from(held).sort()
    yield
    const mesh = instances(sown.geometry, sown.material as THREE.Material, order.length)
    const placed = new Uint32Array(order.length)
    const tints = new Float32Array(order.length * 3)
    mesh.instanceColor = streamed(new THREE.InstancedBufferAttribute(tints, 3))
    streamed(mesh.instanceMatrix)
    for (let index = 0; index < order.length; index++) {
      if (index && index % meadowRows.batch === 0) yield
      const from = (order[index] as number) % seating
      placed[index] = from
      for (let part = 0; part < 16; part++)
        mesh.instanceMatrix.array[index * 16 + part] = matrices[from * 16 + part] as number
      for (let part = 0; part < 3; part++)
        tints[index * 3 + part] = (colors?.[from * 3 + part] as number) ?? 1
    }
    yield
    yield* boundSteps(mesh)
    if (mesh.boundingSphere) mesh.boundingSphere.radius += sway
    mesh.name = 'meadow-row'
    mesh.receiveShadow = sown.receiveShadow
    rankObject(mesh, drawRank.blades)
    meadow.add(mesh)
    const from = start + at * meadowRows.length
    meadow.rows.push({
      mesh,
      sown: placed,
      from,
      to: from + meadowRows.length,
      ahead: true,
      swapped: 0,
    })
  }
  return meadow
}

export class MeadowOrder {
  private ahead = true
  arrange(meadows: Iterable<unknown>, camera: THREE.Camera) {
    const { z } = look.set(0, 0, -1).applyQuaternion(camera.quaternion)
    if (this.ahead ? z > meadowRows.turn : z < -meadowRows.turn) this.ahead = !this.ahead
    const eye = -camera.position.z
    let turning = true
    for (const meadow of meadows)
      if (meadow instanceof MeadowRows && meadow.arrange(eye, this.ahead, turning)) turning = false
  }
}
