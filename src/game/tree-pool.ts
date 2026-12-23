import * as THREE from 'three'
import { shadowLayer } from './shadow-layer'

export const treePooling = {
  cell: 30,
  viewLayer: 5,
  mirrorLayer: 6,
  least: 64,
  reach: 2048,
  ranges: 16,
} as const

export type PoolPass = 'view' | 'mirror' | 'shade'

const passes: readonly PoolPass[] = ['view', 'mirror', 'shade']

export const passLayer: Record<PoolPass, number> = {
  view: treePooling.viewLayer,
  mirror: treePooling.mirrorLayer,
  shade: shadowLayer,
}

interface Cell {
  box: THREE.Box3
  members: number[]
  order: number
}

interface Source {
  mesh: THREE.InstancedMesh
  id: number
  key: string
  stamp: string
  revision: number
  place: THREE.Vector3
  cells: Cell[]
}

interface Pool {
  mesh: THREE.InstancedMesh
  shift: THREE.InstancedBufferAttribute
  sign: number
  owners: string[]
  held: Map<string, number[]>
  dirty: number[]
}

interface Kind {
  source: THREE.InstancedMesh
  pools: Partial<Record<PoolPass, Pool>>
  picks: Record<PoolPass, [Source, Cell][]>
}

const sphere = new THREE.Sphere()
const instance = new THREE.Matrix4()
const corner = new THREE.Vector3()

function stampOf(mesh: THREE.InstancedMesh) {
  return `${mesh.count}/${mesh.instanceMatrix.version}/${mesh.instanceColor?.version ?? -1}`
}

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

export function cellsOf(mesh: THREE.InstancedMesh, place: THREE.Vector3) {
  const geometry = mesh.geometry
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  const shape = geometry.boundingSphere as THREE.Sphere
  const cells = new Map<string, Cell>()
  for (let index = 0; index < mesh.count; index++) {
    mesh.getMatrixAt(index, instance)
    sphere.copy(shape).applyMatrix4(instance)
    sphere.center.add(place)
    const key = `${Math.floor(sphere.center.x / treePooling.cell)}/${Math.floor(sphere.center.z / treePooling.cell)}`
    let cell = cells.get(key)
    if (!cell) {
      cell = { box: new THREE.Box3(), members: [], order: cells.size }
      cells.set(key, cell)
    }
    cell.members.push(index)
    cell.box.expandByPoint(corner.copy(sphere.center).subScalar(sphere.radius))
    cell.box.expandByPoint(corner.copy(sphere.center).addScalar(sphere.radius))
  }
  return [...cells.values()]
}

function cellKey(source: Source, cell: Cell) {
  return `${source.id}/${source.revision}/${cell.order}`
}

export function spans(slots: number[], most: number) {
  if (!slots.length) return []
  slots.sort((a, b) => a - b)
  const out: [number, number][] = []
  for (const slot of slots) {
    const last = out[out.length - 1]
    if (last && slot <= last[0] + last[1]) last[1] = Math.max(last[1], slot - last[0] + 1)
    else out.push([slot, 1])
  }
  if (out.length <= most) return out
  const first = out[0] as [number, number]
  const end = out[out.length - 1] as [number, number]
  return [[first[0], end[0] + end[1] - first[0]] as [number, number]]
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
  private sun = new THREE.Frustum()
  private seen = new THREE.Matrix4()
  constructor(public parent: THREE.Object3D) {
    this.group.name = 'tree-pool'
    this.group.matrixAutoUpdate = false
    parent.add(this.group)
  }
  adopt(mesh: THREE.InstancedMesh) {
    if (this.sources.has(mesh)) return
    mesh.layers.disableAll()
    const source: Source = {
      mesh,
      id: this.next++,
      key: keyOf(mesh),
      stamp: '',
      revision: 0,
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
  update(camera: THREE.Camera, light: THREE.DirectionalLight) {
    this.parent.updateWorldMatrix(true, false)
    camera.updateMatrixWorld()
    this.seen
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(this.parent.matrixWorld)
    this.eye.setFromProjectionMatrix(this.seen, camera.coordinateSystem)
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
    for (const kind of this.kinds.values()) for (const pass of passes) kind.picks[pass].length = 0
    for (const source of this.sources.values()) {
      if (!this.live(source)) continue
      const stamp = stampOf(source.mesh)
      if (stamp !== source.stamp) {
        placeOf(source.mesh, source.place)
        source.cells = cellsOf(source.mesh, source.place)
        source.stamp = stamp
        source.revision++
      }
      const kind = this.kindOf(source)
      for (const cell of source.cells) {
        kind.picks.mirror.push([source, cell])
        if (this.eye.intersectsBox(cell.box)) kind.picks.view.push([source, cell])
        if (shading && source.mesh.castShadow && this.sun.intersectsBox(cell.box))
          kind.picks.shade.push([source, cell])
      }
    }
    for (const kind of this.kinds.values())
      for (const pass of passes) this.fill(kind, pass, kind.picks[pass])
  }
  private kindOf(source: Source) {
    let kind = this.kinds.get(source.key)
    if (!kind) {
      kind = { source: source.mesh, pools: {}, picks: { view: [], mirror: [], shade: [] } }
      this.kinds.set(source.key, kind)
    }
    return kind
  }
  private fill(kind: Kind, pass: PoolPass, picks: [Source, Cell][]) {
    let sign = mix(2166136261, picks.length)
    let total = 0
    for (const [source, cell] of picks) {
      sign = mix(mix(mix(sign, source.id), source.revision), cell.order)
      total += cell.members.length
    }
    let pool = kind.pools[pass]
    if (!pool) {
      if (!total) return
      pool = this.open(kind.source, pass, total)
      kind.pools[pass] = pool
    }
    if (pool.sign === sign) return
    pool.sign = sign
    if (total > pool.shift.count) this.grow(pool, pass, total)
    const first = picks[0]?.[0].place
    if (first && (!pool.held.size || pool.mesh.position.distanceTo(first) > treePooling.reach))
      this.restart(pool, first)
    const wanted = new Map<string, [Source, Cell]>()
    for (const pick of picks) wanted.set(cellKey(pick[0], pick[1]), pick)
    for (const [key, slots] of pool.held) if (!wanted.has(key)) this.vacate(pool, key, slots)
    for (const [key, pick] of wanted) if (!pool.held.has(key)) this.place(pool, key, pick)
    pool.mesh.count = pool.owners.length
    this.send(pool)
  }
  private restart(pool: Pool, anchor: THREE.Vector3) {
    pool.mesh.position.copy(anchor)
    pool.mesh.updateMatrix()
    pool.mesh.updateMatrixWorld()
    pool.held.clear()
    pool.owners.length = 0
  }
  private vacate(pool: Pool, key: string, slots: number[]) {
    slots.sort((a, b) => b - a)
    for (const slot of slots) {
      const last = pool.owners.length - 1
      if (slot !== last) {
        this.move(pool, last, slot)
        const owner = pool.owners[last] as string
        const list = pool.held.get(owner) as number[]
        list[list.indexOf(last)] = slot
        pool.owners[slot] = owner
        pool.dirty.push(slot)
      }
      pool.owners.pop()
    }
    pool.held.delete(key)
  }
  private move(pool: Pool, from: number, to: number) {
    const matrices = pool.mesh.instanceMatrix.array as Float32Array
    matrices.copyWithin(to * 16, from * 16, from * 16 + 16)
    const shifts = pool.shift.array as Float32Array
    shifts.copyWithin(to * 2, from * 2, from * 2 + 2)
    const colors = pool.mesh.instanceColor?.array as Float32Array | undefined
    colors?.copyWithin(to * 3, from * 3, from * 3 + 3)
  }
  private place(pool: Pool, key: string, [source, cell]: [Source, Cell]) {
    const anchor = pool.mesh.position
    const matrices = pool.mesh.instanceMatrix.array as Float32Array
    const colors = pool.mesh.instanceColor?.array as Float32Array | undefined
    const shifts = pool.shift.array as Float32Array
    const from = source.mesh.instanceMatrix.array as Float32Array
    const tint = source.mesh.instanceColor?.array as Float32Array | undefined
    const dx = source.place.x - anchor.x
    const dy = source.place.y - anchor.y
    const dz = source.place.z - anchor.z
    const slots: number[] = []
    for (const index of cell.members) {
      const at = pool.owners.length
      const read = index * 16
      const write = at * 16
      for (let k = 0; k < 16; k++) matrices[write + k] = from[read + k] as number
      matrices[write + 12] = (matrices[write + 12] as number) + dx
      matrices[write + 13] = (matrices[write + 13] as number) + dy
      matrices[write + 14] = (matrices[write + 14] as number) + dz
      shifts[at * 2] = -dx
      shifts[at * 2 + 1] = -dz
      if (colors)
        for (let k = 0; k < 3; k++) colors[at * 3 + k] = tint ? (tint[index * 3 + k] as number) : 1
      pool.owners.push(key)
      slots.push(at)
      pool.dirty.push(at)
    }
    pool.held.set(key, slots)
  }
  private send(pool: Pool) {
    const ranges = spans(pool.dirty, treePooling.ranges)
    pool.dirty.length = 0
    if (!ranges.length) return
    for (const [attribute, size] of [
      [pool.mesh.instanceMatrix, 16],
      [pool.shift, 2],
      [pool.mesh.instanceColor, 3],
    ] as const) {
      if (!attribute) continue
      for (const [start, count] of ranges) attribute.addUpdateRange(start * size, count * size)
      attribute.needsUpdate = true
    }
  }
  private open(source: THREE.InstancedMesh, pass: PoolPass, total: number): Pool {
    const geometry = new THREE.BufferGeometry()
    geometry.setIndex(source.geometry.index)
    for (const [name, attribute] of Object.entries(source.geometry.attributes))
      geometry.setAttribute(name, attribute)
    geometry.boundingSphere = source.geometry.boundingSphere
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
      sign: 0,
      owners: [],
      held: new Map(),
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
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    if (pass !== 'shade') {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
    }
    pool.shift = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2)
    pool.shift.setUsage(THREE.DynamicDrawUsage)
    mesh.geometry.setAttribute('treeShift', pool.shift)
    pool.sign = 0
    pool.held.clear()
    pool.owners.length = 0
    pool.dirty.length = 0
  }
  clear() {
    for (const kind of this.kinds.values())
      for (const pass of passes) {
        const pool = kind.pools[pass]
        if (!pool) continue
        pool.mesh.count = 0
        pool.sign = 0
        pool.held.clear()
        pool.owners.length = 0
        pool.dirty.length = 0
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
