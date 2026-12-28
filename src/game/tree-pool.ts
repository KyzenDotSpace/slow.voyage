import * as THREE from 'three'
import { BufferSwap } from './buffer-swap'
import { type CrownCores, coredBands } from './crown-core'
import { drawRank } from './draw-order'
import { cellKey } from './open-grid'
import { crownRun, ShadowCover, ShadowReach, shadowLayer } from './shadow-layer'
import { leavesOnly } from './shrub-stems'
import { finished, type Steps } from './steps'
import { uploads } from './upload-desk'

export const treePooling = {
  cell: 30,
  shadeCell: 15,
  viewLayer: 5,
  mirrorLayer: 6,
  least: 64,
  reach: 2048,
  notice: 500,
  lay: 1024,
  ranges: 32,
  near: 8,
  waiting: 128,
  far: 300,
  hold: 1.07,
  lens: 1 / Math.tan(Math.PI / 6),
} as const

export const viewBands = {
  names: ['beside', 'near', 'view', 'wood'],
  reach: [8, 30, 60],
  hold: 4,
  step: 4,
  sorted: 3,
  grain: 1,
  batch: 512,
  middle: 2048,
} as const

export type ViewBand = (typeof viewBands.names)[number]

export type PoolPass = 'view' | 'far' | 'mirror' | 'shade'

type Shelf = PoolPass | ViewBand

const seenShelves: readonly Shelf[] = [...viewBands.names, 'far', 'mirror']
const shelves: readonly Shelf[] = [...seenShelves, 'shade']

const shelfRank = {
  beside: drawRank.beside,
  near: drawRank.near,
  view: drawRank.plants,
  wood: drawRank.wood,
  far: drawRank.distant,
  mirror: drawRank.plants,
  shade: drawRank.plants,
} as const

export function passRank(pass: Shelf, bush: boolean): number {
  const rank = shelfRank[pass]
  if (pass === 'mirror' || pass === 'shade') return rank
  return bush === (pass === 'far') ? rank + 5 : rank
}

export interface FarPlant {
  geometry: THREE.BufferGeometry
  tile?: readonly [number, number]
  low?: boolean
  from?: number | undefined
}

export const passLayer: Record<Shelf, number> = {
  beside: treePooling.viewLayer,
  near: treePooling.viewLayer,
  view: treePooling.viewLayer,
  wood: treePooling.viewLayer,
  far: treePooling.viewLayer,
  mirror: treePooling.mirrorLayer,
  shade: shadowLayer,
}

interface Cell {
  id: number
  source: Source
  key: number
  box: THREE.Box3
  members: number[]
  revision: number
  far: boolean
  band: number
}

interface Source {
  mesh: THREE.InstancedMesh
  crown: boolean
  fading: boolean
  far: FarPlant | null
  key: string
  farKey: string
  count: number
  matrices: number
  colors: number
  place: THREE.Vector3
  cells: Cell[]
  material: THREE.Material
  kind: Kind | null
  thin: Kind | null
  shade: { cells: Cell[]; box: THREE.Box3; matrices: number; count: number; on: boolean }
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
  thin: boolean
  sign: number
  round: number
  owners: (Held | null)[]
  seats: number[]
  held: Map<Cell, Held>
  free: number[]
  dirty: number[]
  waiting: boolean
  next: THREE.Vector3 | null
  key: number
  laid: number
  ahead: Record<'matrices' | 'shift', BufferSwap<THREE.InstancedBufferAttribute>>
}

interface Kind {
  source: THREE.InstancedMesh
  material: THREE.Material
  geometry: THREE.BufferGeometry
  thin: boolean
  pools: Partial<Record<Shelf, Pool>>
  picks: Record<Shelf, Picks>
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
const away = new THREE.Vector3()
const bounds = new THREE.Box3()
const seating = 65536
const lifted = {
  keys: new Float64Array(0),
  matrices: new Float32Array(0),
  shifts: new Float32Array(0),
  colors: new Float32Array(0),
  tiles: new Float32Array(0),
  owners: [] as (Held | null)[],
  seats: [] as number[],
}

const laid = new Float32Array(16)

function settle(into: THREE.TypedArray, slot: number, size: number) {
  const at = slot * size
  let changed = false
  for (let k = 0; k < size; k++) {
    if (Object.is(into[at + k], laid[k])) continue
    into[at + k] = laid[k] as number
    changed = true
  }
  return changed
}

function makeRoom(count: number) {
  if (lifted.keys.length >= count) return
  const size = 2 ** Math.ceil(Math.log2(count))
  lifted.keys = new Float64Array(size)
  lifted.matrices = new Float32Array(size * 16)
  lifted.shifts = new Float32Array(size * 2)
  lifted.colors = new Float32Array(size * 3)
  lifted.tiles = new Float32Array(size * 2)
}

function keyOf(mesh: THREE.InstancedMesh) {
  const material = mesh.material as THREE.Material
  return `${mesh.geometry.id}/${material.id}/${mesh.customDepthMaterial?.id ?? -1}`
}

export function placeOf(
  mesh: THREE.InstancedMesh,
  nested = false,
  into: THREE.Vector3 = new THREE.Vector3(),
) {
  mesh.updateMatrix()
  into.setFromMatrixPosition(mesh.matrix)
  let group = mesh.parent
  if (group && !nested) return into.add(group.position)
  while (group && !(group instanceof THREE.Scene)) {
    into.add(group.position)
    group = group.parent
  }
  return into
}

export type PlantCells = Map<number, { box: THREE.Box3; members: number[] }>

export interface ReadCells {
  cells: PlantCells
  shades: PlantCells
}

function crownLayers(mesh: THREE.InstancedMesh, whole: boolean) {
  mesh.layers.set(treePooling.mirrorLayer)
  if (whole) mesh.layers.enable(0)
}

function gridOf(mesh: THREE.InstancedMesh, place: THREE.Vector3) {
  return finished(gridSteps(mesh, place, Number.POSITIVE_INFINITY))
}

export function* gridSteps(
  mesh: THREE.InstancedMesh,
  place: THREE.Vector3,
  batch: number,
): Steps<PlantCells> {
  const geometry = mesh.geometry
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  const shape = geometry.boundingSphere as THREE.Sphere
  const cells: PlantCells = new Map()
  for (let index = 0; index < mesh.count; index++) {
    if (index && index % batch === 0) yield
    mesh.getMatrixAt(index, instance)
    sphere.copy(shape).applyMatrix4(instance)
    sphere.center.add(place)
    const key = cellKey(
      Math.floor(sphere.center.x / treePooling.cell),
      Math.floor(sphere.center.z / treePooling.cell),
    )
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

export function* shadeSteps(
  mesh: THREE.InstancedMesh,
  place: THREE.Vector3,
  batch: number,
): Steps<PlantCells> {
  const { geometry } = mesh
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const shape = geometry.boundingBox as THREE.Box3
  const cells: PlantCells = new Map()
  for (let index = 0; index < mesh.count; index++) {
    if (index && index % batch === 0) yield
    mesh.getMatrixAt(index, instance)
    const x = (instance.elements[12] as number) + place.x
    const z = (instance.elements[14] as number) + place.z
    const key = cellKey(
      Math.floor(x / treePooling.shadeCell),
      Math.floor(z / treePooling.shadeCell),
    )
    let cell = cells.get(key)
    if (!cell) {
      cell = { box: new THREE.Box3(), members: [] }
      cells.set(key, cell)
    }
    cell.members.push(index)
    cell.box.union(bounds.copy(shape).applyMatrix4(instance).translate(place))
  }
  return cells
}

export function* readSteps(mesh: THREE.InstancedMesh, batch: number): Steps<ReadCells> {
  const place = placeOf(mesh)
  const cells = yield* gridSteps(mesh, place, batch)
  yield
  return { cells, shades: yield* shadeSteps(mesh, place, batch) }
}

export function depthOf(box: THREE.Box3, eye: THREE.Vector3, forward: THREE.Vector3) {
  const { min, max } = box
  return (
    (forward.x > 0 ? min.x - eye.x : max.x - eye.x) * forward.x +
    (forward.y > 0 ? min.y - eye.y : max.y - eye.y) * forward.y +
    (forward.z > 0 ? min.z - eye.z : max.z - eye.z) * forward.z
  )
}

export function reachOf(box: THREE.Box3, eye: THREE.Vector3) {
  return Math.hypot(
    Math.max(box.min.x - eye.x, 0, eye.x - box.max.x),
    Math.max(box.min.z - eye.z, 0, eye.z - box.max.z),
  )
}

export function bandOf(reach: number, held: number) {
  const { reach: limits, hold } = viewBands
  let band = 0
  while (band < limits.length && reach >= (limits[band] as number) + (band < held ? 0 : hold))
    band++
  return band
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
  reflects = true
  private sources = new Map<THREE.InstancedMesh, Source>()
  private kinds = new Map<string, Kind>()
  private next = 0
  private moved = false
  private laying = 0
  private eye = new THREE.Frustum()
  private spot = new THREE.Vector3()
  private sun = new THREE.Frustum()
  private reach = new ShadowReach()
  private middle = new THREE.Vector3()
  private shadeStale = true
  private cover = new ShadowCover()
  private seen = new THREE.Matrix4()
  private banded = new THREE.Vector3(Number.NaN, 0, 0)
  private queue: Pool[] = []
  private cores: CrownCores | null = null
  constructor(public parent: THREE.Object3D) {
    this.group.name = 'tree-pool'
    this.group.matrixAutoUpdate = false
    this.group.add(this.cover.mesh)
    parent.add(this.group)
  }
  fillCores(cores: CrownCores) {
    this.cores = cores
    this.group.add(cores.group)
  }
  coverEdges() {
    this.cores?.refresh()
  }
  adopt(mesh: THREE.InstancedMesh, far: FarPlant | null = null, read: ReadCells | null = null) {
    if (this.sources.has(mesh)) return
    mesh.layers.disableAll()
    const source = this.enter(mesh, far, false)
    if (read) this.know(source, read)
  }
  adoptCrown(mesh: THREE.InstancedMesh, cells: PlantCells, shades: PlantCells) {
    if (this.sources.has(mesh)) return
    const source = this.enter(mesh, null, true)
    mesh.castShadow = false
    crownLayers(mesh, false)
    this.know(source, { cells, shades })
  }
  private know(source: Source, { cells, shades }: ReadCells) {
    const { mesh } = source
    source.count = source.shade.count = mesh.count
    source.matrices = source.shade.matrices = mesh.instanceMatrix.version
    source.colors = mesh.instanceColor?.version ?? -1
    placeOf(mesh, source.crown, source.place)
    source.cells = this.cellsOf(source, source.cells, cells)
    this.keepShades(source, shades)
  }
  private enter(mesh: THREE.InstancedMesh, far: FarPlant | null, crown: boolean) {
    const step: FarPlant | null = far ?? mesh.geometry.userData.far ?? null
    const source: Source = {
      mesh,
      crown,
      fading: false,
      far: step,
      key: keyOf(mesh),
      farKey: step ? `far/${step.geometry.id}/${(mesh.material as THREE.Material).id}` : '',
      count: -1,
      matrices: -1,
      colors: -1,
      place: new THREE.Vector3(),
      cells: [],
      material: mesh.material as THREE.Material,
      kind: null,
      thin: null,
      shade: { cells: [], box: new THREE.Box3(), matrices: -1, count: -1, on: false },
    }
    this.sources.set(mesh, source)
    mesh.addEventListener('dispose', () => {
      this.sources.delete(mesh)
      this.shadeStale = true
    })
    return source
  }
  eachStanding(
    visit: (mesh: THREE.InstancedMesh, place: THREE.Vector3, cells: readonly Cell[]) => void,
  ) {
    for (const source of this.sources.values()) {
      const { mesh, material, crown } = source
      if (crown && mesh.material !== material) continue
      if (source.count === mesh.count && this.live(source)) visit(mesh, source.place, source.cells)
    }
  }
  get adopted() {
    return this.sources.size
  }
  meshes(pass: PoolPass) {
    const drawn: readonly Shelf[] = pass === 'view' ? viewBands.names : [pass]
    return drawn.flatMap((shelf) => this.shelf(shelf))
  }
  shelf(name: Shelf) {
    return [...this.kinds.values()].flatMap((kind) => {
      const pool = kind.pools[name]
      return pool ? [pool.mesh] : []
    })
  }
  private shown({ mesh }: Source) {
    if (!mesh.count) return false
    let at: THREE.Object3D | null = mesh
    while (at && at !== this.parent) {
      if (!at.visible) return false
      at = at.parent
    }
    return at !== null
  }
  private whole(source: Source) {
    const { mesh, material } = source
    const fading = mesh.material !== material
    if (fading !== source.fading) {
      source.fading = fading
      crownLayers(mesh, fading)
    }
    return !fading
  }
  private live(source: Source) {
    if (source.crown) return this.shown(source)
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
    this.moved = false
    this.laying = treePooling.lay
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
    const zoom = Math.max(1, lens)
    const distant = treePooling.far * zoom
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
      this.middle.setFromMatrixPosition(light.target.matrixWorld).sub(root)
      if (this.reach.follow(this.eye, this.sun, shadowCamera.getWorldDirection(away), this.middle))
        this.shadeStale = true
      this.cover.aim(this.eye, shadowCamera, root)
    }
    const sorting = !(
      Math.hypot(this.spot.x - this.banded.x, this.spot.z - this.banded.z) < viewBands.step
    )
    if (sorting) this.banded.copy(this.spot)
    for (const kind of this.kinds.values())
      for (const pass of seenShelves) kind.picks[pass].count = 0
    for (const source of this.sources.values()) {
      const live = this.live(source)
      this.watch(source, live && shading && (source.crown || source.mesh.castShadow))
      if (source.crown && !this.whole(source)) continue
      if (!live) continue
      this.survey(source)
      source.kind ??= this.kindOf(source.key, source, source.mesh.geometry)
      const { far } = source
      const near = (far?.from ?? treePooling.far) * zoom
      if (far) source.thin ??= this.kindOf(source.farKey, source, far.geometry, true)
      const { kind, thin } = source
      for (const cell of source.cells) {
        if (this.reflects && !source.crown) kind.picks.mirror.push(cell)
        if (sorting || cell.band < 0) cell.band = bandOf(reachOf(cell.box, this.spot), cell.band)
        if (this.eye.intersectsBox(cell.box)) {
          const depth = far ? depthOf(cell.box, this.spot, ahead) : 0
          cell.far = depth > (cell.far ? near : near * treePooling.hold)
          if (!thin || !cell.far) kind.picks[viewBands.names[cell.band] as ViewBand].push(cell)
          else if (far?.from && !far.low && depth < distant) thin.picks.wood.push(cell)
          else if (!far?.low || depth < Math.max(fogged, far.from ? distant : 0))
            thin.picks.far.push(cell)
        }
      }
    }
    for (const kind of this.kinds.values())
      for (const pass of seenShelves) this.fill(kind, pass, kind.picks[pass])
    if (this.shadeStale) this.shadeAll()
    if (sorting) this.enqueue()
    this.arrange()
    this.follow()
  }
  private follow() {
    const { cores } = this
    if (!cores) return
    cores.refresh()
    for (const kind of this.kinds.values())
      for (const name of coredBands) {
        const pool = kind.pools[name]
        if (pool) cores.follow(pool.mesh, name)
      }
  }
  private watch({ mesh, shade }: Source, on: boolean) {
    if (
      shade.on === on &&
      (!on || (shade.count === mesh.count && shade.matrices === mesh.instanceMatrix.version))
    )
      return
    shade.on = on
    this.shadeStale = true
  }
  private shadeAll() {
    this.shadeStale = false
    for (const kind of this.kinds.values()) kind.picks.shade.count = 0
    for (const source of this.sources.values()) if (source.shade.on) this.shade(source)
    for (const kind of this.kinds.values()) this.fill(kind, 'shade', kind.picks.shade)
  }
  private shade(source: Source) {
    const { mesh, shade } = source
    if (shade.count !== mesh.count || shade.matrices !== mesh.instanceMatrix.version)
      this.surveyShade(source)
    if (!this.reach.box(shade.box)) return
    source.kind ??= this.kindOf(source.key, source, mesh.geometry)
    const { picks } = source.kind
    for (const cell of shade.cells) if (this.reach.box(cell.box)) picks.shade.push(cell)
  }
  private surveyShade(source: Source) {
    const { mesh, shade, place } = source
    shade.count = mesh.count
    shade.matrices = mesh.instanceMatrix.version
    placeOf(mesh, source.crown, place)
    this.keepShades(source, finished(shadeSteps(mesh, place, Number.POSITIVE_INFINITY)))
  }
  private keepShades(source: Source, cells: PlantCells) {
    const { shade } = source
    shade.cells = this.cellsOf(source, shade.cells, cells)
    shade.box.makeEmpty()
    for (const { box } of shade.cells) shade.box.union(box)
  }
  private enqueue() {
    for (const [band, name] of viewBands.names.entries())
      for (const kind of this.kinds.values()) {
        if (band >= viewBands.sorted && !kind.thin) continue
        const pool = kind.pools[name]
        if (!pool || pool.waiting || pool.owners.length < 2) continue
        pool.waiting = true
        this.queue.push(pool)
      }
  }
  private arrange() {
    let left: number = viewBands.batch
    while (this.queue.length) {
      const pool = this.queue[0] as Pool
      const count = pool.owners.length
      if (count > left && left < viewBands.batch) return
      this.queue.shift()
      pool.waiting = false
      left -= count
      if (count > 1 && count <= (pool.thin ? viewBands.middle : viewBands.batch * 2))
        this.sortSeats(pool, count)
    }
  }
  private sortSeats(pool: Pool, count: number) {
    makeRoom(count)
    const { mesh, shift, owners, seats } = pool
    const matrices = mesh.instanceMatrix.array as Float32Array
    const shifts = shift.array as Float32Array
    const colors = mesh.instanceColor?.array as Float32Array
    const tiles = pool.tile?.array as Float32Array | undefined
    const x = this.spot.x - mesh.position.x
    const z = this.spot.z - mesh.position.z
    const keys = lifted.keys.subarray(0, count)
    let last = -1
    let sorted = true
    for (let slot = 0; slot < count; slot++) {
      const far = Math.hypot(
        (matrices[slot * 16 + 12] as number) - x,
        (matrices[slot * 16 + 14] as number) - z,
      )
      const key = Math.floor(far / viewBands.grain) * seating + slot
      if (key < last) sorted = false
      last = key
      keys[slot] = key
      lifted.owners[slot] = owners[slot] as Held
      lifted.seats[slot] = seats[slot] as number
    }
    if (!sorted) {
      keys.sort()
      lifted.matrices.set(matrices.subarray(0, count * 16))
      lifted.shifts.set(shifts.subarray(0, count * 2))
      lifted.colors.set(colors.subarray(0, count * 3))
      if (tiles) lifted.tiles.set(tiles.subarray(0, count * 2))
      for (let slot = 0; slot < count; slot++) {
        const from = (keys[slot] as number) % seating
        if (from === slot) continue
        for (let k = 0; k < 16; k++)
          matrices[slot * 16 + k] = lifted.matrices[from * 16 + k] as number
        for (let k = 0; k < 2; k++) shifts[slot * 2 + k] = lifted.shifts[from * 2 + k] as number
        for (let k = 0; k < 3; k++) colors[slot * 3 + k] = lifted.colors[from * 3 + k] as number
        if (tiles)
          for (let k = 0; k < 2; k++) tiles[slot * 2 + k] = lifted.tiles[from * 2 + k] as number
        const owner = lifted.owners[from] as Held
        const seat = lifted.seats[from] as number
        owner.slots[seat] = slot
        owners[slot] = owner
        seats[slot] = seat
        pool.dirty.push(slot)
      }
      this.send(pool)
    }
    lifted.owners.length = 0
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
    placeOf(mesh, source.crown, source.place)
    source.cells = this.cellsOf(source, source.cells, gridOf(mesh, source.place))
  }
  private cellsOf(source: Source, before: Cell[], cells: PlantCells) {
    const known = new Map(before.map((cell) => [cell.key, cell]))
    return Array.from(cells, ([key, { box, members }]): Cell => {
      const cell = known.get(key)
      if (!cell)
        return {
          id: this.next++,
          source,
          key,
          box,
          members,
          revision: 0,
          far: false,
          band: -1,
        }
      cell.box = box
      cell.members = members
      cell.revision++
      return cell
    })
  }
  private kindOf(
    key: string,
    { mesh, material }: Source,
    geometry: THREE.BufferGeometry,
    thin = false,
  ) {
    let kind = this.kinds.get(key)
    if (!kind) {
      kind = {
        source: mesh,
        material,
        geometry,
        thin,
        pools: {},
        picks: {
          beside: new Picks(),
          near: new Picks(),
          view: new Picks(),
          wood: new Picks(),
          far: new Picks(),
          mirror: new Picks(),
          shade: new Picks(),
        },
      }
      this.kinds.set(key, kind)
    }
    return kind
  }
  private fill(kind: Kind, pass: Shelf, chosen: Picks) {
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
    if (pool.next) this.laying -= this.layOn(pool, pool.next, this.laying)
    if (pool.sign === sign) return
    pool.sign = sign
    const grown = !pool.held.size || total > pool.shift.count
    if (total > pool.shift.count) this.grow(pool, pass, total)
    const first = picks[0]?.source.place
    if (first && this.strayed(pool, first))
      if (pool.held.size && pool.next && pool.next.distanceTo(first) <= treePooling.reach)
        this.rebase(pool, pool.next)
      else this.restart(pool, first)
    else if (first && pass === 'mirror' && !pool.next) this.foresee(pool, first, picks)
    this.vacate(pool, picks)
    for (const cell of picks) this.place(pool, cell)
    this.close(pool, total)
    pool.mesh.count = total
    this.send(pool)
    if (grown && pass === 'mirror') uploads.deliver(pool.mesh)
  }
  private foresee(pool: Pool, first: THREE.Vector3, picks: readonly Cell[]) {
    const { reach, notice } = treePooling
    const { position, instanceMatrix } = pool.mesh
    if (position.distanceTo(first) < reach - notice) return
    const cell = picks.find(({ source }) => position.distanceTo(source.place) > reach)
    if (!cell) return
    const { matrices, shift } = pool.ahead
    if (!matrices.begin(instanceMatrix, cell.id) || !shift.begin(pool.shift, cell.id)) return
    pool.key = cell.id
    pool.laid = 0
    pool.next = cell.source.place.clone()
  }
  private layOn(pool: Pool, next: THREE.Vector3, most: number) {
    const count = Math.max(0, Math.min(most, pool.owners.length - pool.laid))
    if (!count) return 0
    this.renew(pool, next, [[pool.laid, count]])
    pool.laid += count
    return count
  }
  private lie(
    pool: Pool,
    slot: number,
    anchor: THREE.Vector3,
    { matrices, shifts }: { matrices?: THREE.TypedArray; shifts?: THREE.TypedArray },
  ) {
    const held = pool.owners[slot]
    const index = held?.cell.members[pool.seats[slot] as number]
    if (!held || index === undefined) return
    const { mesh, place } = held.cell.source
    const dx = place.x - anchor.x
    const dy = place.y - anchor.y
    const dz = place.z - anchor.z
    if (matrices) {
      const from = mesh.instanceMatrix.array
      const read = index * 16
      const write = slot * 16
      for (let k = 0; k < 16; k++) matrices[write + k] = from[read + k] as number
      matrices[write + 12] = (from[read + 12] as number) + dx
      matrices[write + 13] = (from[read + 13] as number) + dy
      matrices[write + 14] = (from[read + 14] as number) + dz
    }
    if (shifts) {
      shifts[slot * 2] = -dx
      shifts[slot * 2 + 1] = -dz
    }
  }
  private rebase(pool: Pool, anchor: THREE.Vector3) {
    const { mesh, ahead, owners } = pool
    pool.next = null
    mesh.position.copy(anchor)
    mesh.updateMatrix()
    mesh.updateMatrixWorld()
    this.layOn(pool, anchor, owners.length)
    const matrices = ahead.matrices.take(mesh.instanceMatrix, pool.key)
    const shift = ahead.shift.take(pool.shift, pool.key)
    if (matrices && shift) {
      mesh.instanceMatrix = matrices
      pool.shift = shift
    } else
      for (let slot = 0; slot < owners.length; slot++) {
        this.lie(pool, slot, anchor, {
          matrices: mesh.instanceMatrix.array,
          shifts: pool.shift.array,
        })
        pool.dirty.push(slot)
      }
    mesh.geometry.setAttribute('treeShift', pool.shift)
  }
  private strayed(pool: Pool, anchor: THREE.Vector3) {
    if (!pool.held.size) return true
    const apart = pool.mesh.position.distanceTo(anchor)
    if (apart <= treePooling.reach) return false
    if (apart <= treePooling.reach * 2 && (this.moved || uploads.carrying)) return false
    this.moved = true
    return true
  }
  private empty(pool: Pool) {
    pool.next = null
    pool.ahead.matrices.drop()
    pool.ahead.shift.drop()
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
    pool.held.forEach((held, cell) => {
      const kept = held.round === round ? cell.members.length : 0
      while (held.slots.length > kept) {
        const slot = held.slots.pop() as number
        pool.owners[slot] = null
        pool.free.push(slot)
      }
      if (held.round !== round) pool.held.delete(cell)
    })
    if (pool.free.length > 1) pool.free.sort((a, b) => b - a)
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
    const { members } = cell
    for (let seat = 0; seat < members.length; seat++) {
      const index = members[seat] as number
      const known = held.slots[seat]
      const slot = known ?? pool.free.pop() ?? pool.owners.length
      let changed = known === undefined
      pool.owners[slot] = held
      pool.seats[slot] = seat
      held.slots[seat] = slot
      const read = index * 16
      for (let k = 0; k < 16; k++) laid[k] = from[read + k] as number
      laid[12] = (from[read + 12] as number) + dx
      laid[13] = (from[read + 13] as number) + dy
      laid[14] = (from[read + 14] as number) + dz
      changed = settle(matrices, slot, 16) || changed
      laid[0] = -dx
      laid[1] = -dz
      changed = settle(shifts, slot, 2) || changed
      if (tiles) {
        laid[0] = across
        laid[1] = up
        changed = settle(tiles, slot, 2) || changed
      }
      if (colors) {
        for (let k = 0; k < 3; k++) laid[k] = tint ? (tint[index * 3 + k] as number) : 1
        changed = settle(colors, slot, 3) || changed
      }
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
    if (pool.next) this.renew(pool, pool.next, ranges)
    sendRanges(pool.mesh.instanceMatrix, ranges)
    sendRanges(pool.shift, ranges)
    if (pool.tile) sendRanges(pool.tile, ranges)
    if (pool.mesh.instanceColor) sendRanges(pool.mesh.instanceColor, ranges)
  }
  private renew(pool: Pool, anchor: THREE.Vector3, ranges: readonly [number, number][]) {
    const lay = (into: 'matrices' | 'shifts') => (array: THREE.TypedArray) => {
      for (const [start, count] of ranges)
        for (let slot = start; slot < start + count; slot++)
          this.lie(pool, slot, anchor, { [into]: array })
    }
    pool.ahead.matrices.renew(ranges, lay('matrices'))
    pool.ahead.shift.renew(ranges, lay('shifts'))
  }
  private open(
    { source, material, geometry: shape, thin }: Kind,
    pass: Shelf,
    total: number,
  ): Pool {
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
    if (pass === 'shade') {
      const { start, count } = geometry.drawRange
      geometry.setDrawRange(start, Math.min(count, crownRun(shape) - start))
    }
    const mesh = new THREE.InstancedMesh(geometry, material, 0)
    mesh.name = `tree-pool-${pass}`
    mesh.userData.drawRank = passRank(pass, shape.userData.leaves !== undefined)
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
      thin,
      sign: 0,
      round: 0,
      owners: [],
      seats: [],
      held: new Map(),
      free: [],
      dirty: [],
      waiting: false,
      next: null,
      key: 0,
      laid: 0,
      ahead: { matrices: new BufferSwap(16), shift: new BufferSwap(2) },
    }
    this.grow(pool, pass, total)
    this.group.add(mesh)
    return pool
  }
  private grow(pool: Pool, pass: Shelf, total: number) {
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
    if (pool.thin) {
      pool.tile = streamed(new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2))
      mesh.geometry.setAttribute('atlasShift', pool.tile)
    }
    pool.sign = 0
    this.empty(pool)
  }
  clear() {
    this.shadeStale = true
    for (const kind of this.kinds.values())
      for (const pass of shelves) {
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
        for (const ahead of Object.values(pool.ahead)) ahead.drop()
        this.group.remove(pool.mesh)
      }
    this.kinds.clear()
    this.sources.clear()
    this.queue.length = 0
    this.cover.dispose()
    this.cores?.dispose()
    this.parent.remove(this.group)
  }
}
