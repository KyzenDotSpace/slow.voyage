import * as THREE from 'three'
import { shadowLayer } from './shadow-layer'
import { leavesOnly } from './shrub-stems'

export const treePooling = {
  cell: 30,
  viewLayer: 5,
  mirrorLayer: 6,
  least: 64,
  reach: 2048,
  ranges: 32,
  near: 8,
  waiting: 128,
  far: 300,
  hold: 1.07,
  lens: 1 / Math.tan(Math.PI / 6),
} as const

export type PoolPass = 'view' | 'far' | 'mirror' | 'shade'

const passes: readonly PoolPass[] = ['view', 'far', 'mirror', 'shade']

export interface FarPlant {
  geometry: THREE.BufferGeometry
  tile?: readonly [number, number]
  low?: boolean
}

export const passLayer: Record<PoolPass, number> = {
  view: treePooling.viewLayer,
  far: treePooling.viewLayer,
  mirror: treePooling.mirrorLayer,
  shade: shadowLayer,
}

interface Cell {
  id: number
  source: Source
  key: string
  box: THREE.Box3
  members: number[]
  revision: number
  far: boolean
}

interface Source {
  mesh: THREE.InstancedMesh
  far: FarPlant | null
  key: string
  farKey: string
  count: number
  matrices: number
  colors: number
  place: THREE.Vector3
  cells: Cell[]
}

interface Held {
  cell: Cell
  slots: number[]
  revision: number
  round: number
}

interface Pool {
  mesh: THREE.InstancedMesh
  shift: THREE.InstancedBufferAttribute
  tile: THREE.InstancedBufferAttribute | null
  sign: number
  round: number
  owners: (Held | null)[]
  seats: number[]
  held: Map<Cell, Held>
  free: number[]
  dirty: number[]
}

interface Kind {
  source: THREE.InstancedMesh
  geometry: THREE.BufferGeometry
  pools: Partial<Record<PoolPass, Pool>>
  picks: Record<PoolPass, Picks>
}

class Picks {
  cells: Cell[] = []
  count = 0

  push(cell: Cell) {
    this.cells[this.count++] = cell
  }

  trim() {
    if (this.cells.length > this.count) this.cells.length = this.count
  }
}

const sphere = new THREE.Sphere()
const instance = new THREE.Matrix4()
const corner = new THREE.Vector3()
const ahead = new THREE.Vector3()
const root = new THREE.Vector3()

function keyOf(mesh: THREE.InstancedMesh) {
  const material = mesh.material as THREE.Material
  return `${mesh.geometry.id}/${material.id}/${mesh.customDepthMaterial?.id ?? -1}`
}

export function placeOf(mesh: THREE.InstancedMesh, into = new THREE.Vector3()) {
  const group = mesh.parent
  mesh.updateMatrix()
  into.setFromMatrixPosition(mesh.matrix)
  if (group) into.add(group.position)
  return into
}

function gridOf(mesh: THREE.InstancedMesh, place: THREE.Vector3) {
  const geometry = mesh.geometry
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  const shape = geometry.boundingSphere as THREE.Sphere
  const cells = new Map<string, { box: THREE.Box3; members: number[] }>()
  for (let index = 0; index < mesh.count; index++) {
    mesh.getMatrixAt(index, instance)
    sphere.copy(shape).applyMatrix4(instance)
    sphere.center.add(place)
    const key = `${Math.floor(sphere.center.x / treePooling.cell)}/${Math.floor(sphere.center.z / treePooling.cell)}`
    let cell = cells.get(key)
    if (!cell) {
      cell = { box: new THREE.Box3(), members: [] }
      cells.set(key, cell)
    }
    cell.members.push(index)
    cell.box.expandByPoint(corner.copy(sphere.center).subScalar(sphere.radius))
    cell.box.expandByPoint(corner.copy(sphere.center).addScalar(sphere.radius))
  }
  return cells
}

export function depthOf(box: THREE.Box3, eye: THREE.Vector3, forward: THREE.Vector3) {
  const { min, max } = box
  return (
    (forward.x > 0 ? min.x - eye.x : max.x - eye.x) * forward.x +
    (forward.y > 0 ? min.y - eye.y : max.y - eye.y) * forward.y +
    (forward.z > 0 ? min.z - eye.z : max.z - eye.z) * forward.z
  )
}

export function spans(slots: number[], most: number, near = 0) {
  slots.sort((a, b) => a - b)
  const runs: [number, number][] = []
  for (const slot of slots) {
    const last = runs[runs.length - 1]
    if (last && slot <= last[0] + last[1] + near) last[1] = Math.max(last[1], slot - last[0] + 1)
    else runs.push([slot, 1])
  }
  if (runs.length <= most) return runs
  const gap = (index: number) => {
    const before = runs[index - 1] as [number, number]
    return (runs[index] as [number, number])[0] - before[0] - before[1]
  }
  const kept = new Set(
    Array.from({ length: runs.length - 1 }, (_, index) => index + 1)
      .sort((a, b) => gap(b) - gap(a))
      .slice(0, most - 1),
  )
  const out: [number, number][] = []
  for (const [index, run] of runs.entries()) {
    const last = out[out.length - 1]
    if (!last || kept.has(index)) out.push(run)
    else last[1] = run[0] + run[1] - last[0]
  }
  return out
}

export function streamed(attribute: THREE.InstancedBufferAttribute) {
  attribute.setUsage(THREE.DynamicDrawUsage)
  return attribute.onUpload(() => attribute.clearUpdateRanges())
}

export function sendRanges(
  attribute: THREE.BufferAttribute,
  ranges: readonly (readonly [number, number])[],
) {
  const size = attribute.itemSize
  for (const [start, count] of ranges) attribute.addUpdateRange(start * size, count * size)
  const waiting = attribute.updateRanges
  if (waiting.length > treePooling.waiting) {
    let from = Number.POSITIVE_INFINITY
    let to = 0
    for (const { start, count } of waiting) {
      from = Math.min(from, start)
      to = Math.max(to, start + count)
    }
    attribute.clearUpdateRanges()
    attribute.addUpdateRange(from, to - from)
  }
  attribute.needsUpdate = true
}

function mix(sign: number, value: number) {
  return Math.imul(sign ^ value, 16777619)
}

export class TreePool {
  group = new THREE.Group()
  private sources = new Map<THREE.InstancedMesh, Source>()
  private kinds = new Map<string, Kind>()
  private next = 0
  private eye = new THREE.Frustum()
  private spot = new THREE.Vector3()
  private sun = new THREE.Frustum()
  private seen = new THREE.Matrix4()
  constructor(public parent: THREE.Object3D) {
    this.group.name = 'tree-pool'
    this.group.matrixAutoUpdate = false
    parent.add(this.group)
  }
  adopt(mesh: THREE.InstancedMesh, far: FarPlant | null = null) {
    if (this.sources.has(mesh)) return
    mesh.layers.disableAll()
    const source: Source = {
      mesh,
      far,
      key: keyOf(mesh),
      farKey: far ? `far/${far.geometry.id}/${(mesh.material as THREE.Material).id}` : '',
      count: -1,
      matrices: -1,
      colors: -1,
      place: new THREE.Vector3(),
      cells: [],
    }
    this.sources.set(mesh, source)
    mesh.addEventListener('dispose', () => this.sources.delete(mesh))
  }
  get adopted() {
    return this.sources.size
  }
  meshes(pass: PoolPass) {
    return [...this.kinds.values()].flatMap((kind) => {
      const pool = kind.pools[pass]
      return pool ? [pool.mesh] : []
    })
  }
  private live(source: Source) {
    const { mesh } = source
    const group = mesh.parent
    return Boolean(
      group && group.parent === this.parent && group.visible && mesh.visible && mesh.count,
    )
  }
  update(
    camera: THREE.Camera,
    light: THREE.DirectionalLight,
    fogged: number = Number.POSITIVE_INFINITY,
  ) {
    this.parent.updateWorldMatrix(true, false)
    camera.updateMatrixWorld()
    this.seen
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(this.parent.matrixWorld)
    this.eye.setFromProjectionMatrix(this.seen, camera.coordinateSystem)
    camera.getWorldDirection(ahead)
    this.spot
      .setFromMatrixPosition(camera.matrixWorld)
      .sub(root.setFromMatrixPosition(this.parent.matrixWorld))
    const lens = (camera.projectionMatrix.elements[5] as number) / treePooling.lens
    const near = treePooling.far * Math.max(1, lens)
    const shading = light.castShadow
    if (shading) {
      light.updateWorldMatrix(true, false)
      light.target.updateWorldMatrix(true, false)
      light.shadow.updateMatrices(light)
      const shadowCamera = light.shadow.camera
      this.seen
        .multiplyMatrices(shadowCamera.projectionMatrix, shadowCamera.matrixWorldInverse)
        .multiply(this.parent.matrixWorld)
      this.sun.setFromProjectionMatrix(this.seen, shadowCamera.coordinateSystem)
    }
    for (const kind of this.kinds.values()) for (const pass of passes) kind.picks[pass].count = 0
    for (const source of this.sources.values()) {
      if (!this.live(source)) continue
      this.survey(source)
      const kind = this.kindOf(source.key, source.mesh, source.mesh.geometry)
      const { far } = source
      const thin = far ? this.kindOf(source.farKey, source.mesh, far.geometry) : null
      for (const cell of source.cells) {
        kind.picks.mirror.push(cell)
        if (this.eye.intersectsBox(cell.box)) {
          const depth = far ? depthOf(cell.box, this.spot, ahead) : 0
          cell.far = depth > (cell.far ? near : near * treePooling.hold)
          if (!thin || !cell.far) kind.picks.view.push(cell)
          else if (!far?.low || depth < fogged) thin.picks.far.push(cell)
        }
        if (shading && source.mesh.castShadow && this.sun.intersectsBox(cell.box))
          kind.picks.shade.push(cell)
      }
    }
    for (const kind of this.kinds.values())
      for (const pass of passes) this.fill(kind, pass, kind.picks[pass])
  }
  private survey(source: Source) {
    const { mesh } = source
    const matrices = mesh.instanceMatrix.version
    const colors = mesh.instanceColor?.version ?? -1
    if (source.count === mesh.count && source.matrices === matrices && source.colors === colors)
      return
    source.count = mesh.count
    source.matrices = matrices
    source.colors = colors
    placeOf(mesh, source.place)
    const known = new Map(source.cells.map((cell) => [cell.key, cell]))
    source.cells = Array.from(gridOf(mesh, source.place), ([key, { box, members }]) => {
      const cell = known.get(key)
      if (!cell) return { id: this.next++, source, key, box, members, revision: 0, far: false }
      cell.box = box
      cell.members = members
      cell.revision++
      return cell
    })
  }
  private kindOf(key: string, source: THREE.InstancedMesh, geometry: THREE.BufferGeometry) {
    let kind = this.kinds.get(key)
    if (!kind) {
      kind = {
        source,
        geometry,
        pools: {},
        picks: { view: new Picks(), far: new Picks(), mirror: new Picks(), shade: new Picks() },
      }
      this.kinds.set(key, kind)
    }
    return kind
  }
  private fill(kind: Kind, pass: PoolPass, chosen: Picks) {
    chosen.trim()
    const picks = chosen.cells
    let sign = mix(2166136261, picks.length)
    let total = 0
    for (const cell of picks) {
      sign = mix(mix(sign, cell.id), cell.revision)
      total += cell.members.length
    }
    let pool = kind.pools[pass]
    if (!pool) {
      if (!total) return
      pool = this.open(kind, pass, total)
      kind.pools[pass] = pool
    }
    if (pool.sign === sign) return
    pool.sign = sign
    if (total > pool.shift.count) this.grow(pool, pass, total)
    const first = picks[0]?.source.place
    if (first && (!pool.held.size || pool.mesh.position.distanceTo(first) > treePooling.reach))
      this.restart(pool, first)
    this.vacate(pool, picks)
    for (const cell of picks) this.place(pool, cell)
    this.close(pool, total)
    pool.mesh.count = total
    this.send(pool)
  }
  private empty(pool: Pool) {
    pool.held.clear()
    pool.owners.length = 0
    pool.seats.length = 0
    pool.free.length = 0
    pool.dirty.length = 0
  }
  private restart(pool: Pool, anchor: THREE.Vector3) {
    pool.mesh.position.copy(anchor)
    pool.mesh.updateMatrix()
    pool.mesh.updateMatrixWorld()
    this.empty(pool)
  }
  private vacate(pool: Pool, picks: Cell[]) {
    const round = ++pool.round
    for (const cell of picks) {
      const held = pool.held.get(cell)
      if (held) held.round = round
    }
    for (const [cell, held] of pool.held) {
      const kept = held.round === round ? cell.members.length : 0
      while (held.slots.length > kept) {
        const slot = held.slots.pop() as number
        pool.owners[slot] = null
        pool.free.push(slot)
      }
      if (held.round !== round) pool.held.delete(cell)
    }
    pool.free.sort((a, b) => b - a)
  }
  private place(pool: Pool, cell: Cell) {
    let held = pool.held.get(cell)
    if (held?.revision === cell.revision) return
    if (!held) {
      held = { cell, slots: [], revision: cell.revision, round: pool.round }
      pool.held.set(cell, held)
    }
    held.revision = cell.revision
    const { mesh, place, far } = cell.source
    const [across, up] = far?.tile ?? [0, 0]
    const anchor = pool.mesh.position
    const matrices = pool.mesh.instanceMatrix.array
    const colors = pool.mesh.instanceColor?.array
    const shifts = pool.shift.array
    const tiles = pool.tile?.array
    const from = mesh.instanceMatrix.array
    const tint = mesh.instanceColor?.array
    const dx = place.x - anchor.x
    const dy = place.y - anchor.y
    const dz = place.z - anchor.z
    let changed = false
    const put = (into: THREE.TypedArray, at: number, value: number) => {
      const next = Math.fround(value)
      if (Object.is(into[at], next)) return
      into[at] = next
      changed = true
    }
    for (const [seat, index] of cell.members.entries()) {
      const known = held.slots[seat]
      const slot = known ?? pool.free.pop() ?? pool.owners.length
      changed = known === undefined
      pool.owners[slot] = held
      pool.seats[slot] = seat
      held.slots[seat] = slot
      const read = index * 16
      const write = slot * 16
      for (let k = 0; k < 12; k++) put(matrices, write + k, from[read + k] as number)
      put(matrices, write + 12, (from[read + 12] as number) + dx)
      put(matrices, write + 13, (from[read + 13] as number) + dy)
      put(matrices, write + 14, (from[read + 14] as number) + dz)
      put(matrices, write + 15, from[read + 15] as number)
      put(shifts, slot * 2, -dx)
      put(shifts, slot * 2 + 1, -dz)
      if (tiles) {
        put(tiles, slot * 2, across)
        put(tiles, slot * 2 + 1, up)
      }
      if (colors)
        for (let k = 0; k < 3; k++)
          put(colors, slot * 3 + k, tint ? (tint[index * 3 + k] as number) : 1)
      if (changed) pool.dirty.push(slot)
    }
  }
  private close(pool: Pool, total: number) {
    let last = pool.owners.length
    while (pool.free.length) {
      const hole = pool.free.pop() as number
      if (hole >= total) continue
      do last--
      while (!pool.owners[last])
      this.move(pool, last, hole)
    }
    pool.owners.length = total
    pool.seats.length = total
  }
  private move(pool: Pool, from: number, to: number) {
    pool.mesh.instanceMatrix.array.copyWithin(to * 16, from * 16, from * 16 + 16)
    pool.shift.array.copyWithin(to * 2, from * 2, from * 2 + 2)
    pool.tile?.array.copyWithin(to * 2, from * 2, from * 2 + 2)
    pool.mesh.instanceColor?.array.copyWithin(to * 3, from * 3, from * 3 + 3)
    const owner = pool.owners[from] as Held
    const seat = pool.seats[from] as number
    owner.slots[seat] = to
    pool.owners[to] = owner
    pool.seats[to] = seat
    pool.owners[from] = null
    pool.dirty.push(to)
  }
  private send(pool: Pool) {
    const ranges = spans(
      pool.dirty.filter((slot) => slot < pool.owners.length),
      treePooling.ranges,
      treePooling.near,
    )
    pool.dirty.length = 0
    if (!ranges.length) return
    sendRanges(pool.mesh.instanceMatrix, ranges)
    sendRanges(pool.shift, ranges)
    if (pool.tile) sendRanges(pool.tile, ranges)
    if (pool.mesh.instanceColor) sendRanges(pool.mesh.instanceColor, ranges)
  }
  private open({ source, geometry: shape }: Kind, pass: PoolPass, total: number): Pool {
    const geometry = new THREE.BufferGeometry()
    geometry.setIndex(shape.index)
    for (const [name, attribute] of Object.entries(shape.attributes))
      geometry.setAttribute(name, attribute)
    geometry.boundingSphere = shape.boundingSphere
    geometry.drawRange = shape.drawRange
    if (pass === 'mirror' || pass === 'shade') {
      geometry.drawRange = { ...shape.drawRange }
      leavesOnly(geometry, shape)
    }
    const mesh = new THREE.InstancedMesh(geometry, source.material, 0)
    mesh.name = `tree-pool-${pass}`
    mesh.frustumCulled = false
    mesh.layers.set(passLayer[pass])
    mesh.castShadow = pass === 'shade'
    mesh.receiveShadow = pass !== 'shade' && source.receiveShadow
    if (pass === 'shade') mesh.customDepthMaterial = source.customDepthMaterial
    mesh.renderOrder = source.renderOrder
    mesh.matrixAutoUpdate = false
    const pool: Pool = {
      mesh,
      shift: new THREE.InstancedBufferAttribute(new Float32Array(0), 2),
      tile: null,
      sign: 0,
      round: 0,
      owners: [],
      seats: [],
      held: new Map(),
      free: [],
      dirty: [],
    }
    this.grow(pool, pass, total)
    this.group.add(mesh)
    return pool
  }
  private grow(pool: Pool, pass: PoolPass, total: number) {
    const capacity = Math.max(treePooling.least, 2 ** Math.ceil(Math.log2(total)))
    const { mesh } = pool
    if (pool.shift.count) mesh.dispose()
    mesh.instanceMatrix = streamed(
      new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16),
    )
    if (pass !== 'shade')
      mesh.instanceColor = streamed(
        new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3),
      )
    pool.shift = streamed(new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2))
    mesh.geometry.setAttribute('treeShift', pool.shift)
    if (pass === 'far') {
      pool.tile = streamed(new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2))
      mesh.geometry.setAttribute('atlasShift', pool.tile)
    }
    pool.sign = 0
    this.empty(pool)
  }
  clear() {
    for (const kind of this.kinds.values())
      for (const pass of passes) {
        const pool = kind.pools[pass]
        if (!pool) continue
        pool.mesh.count = 0
        pool.sign = 0
        this.empty(pool)
      }
  }
  dispose() {
    for (const kind of this.kinds.values())
      for (const pool of Object.values(kind.pools)) {
        pool.mesh.dispose()
        this.group.remove(pool.mesh)
      }
    this.kinds.clear()
    this.sources.clear()
    this.parent.remove(this.group)
  }
}
