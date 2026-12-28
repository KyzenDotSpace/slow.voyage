import * as THREE from 'three'
import { drawRank, rankObject } from './draw-order'
import { fadeAmount } from './lod-fade'
import { leavesOnly } from './shrub-stems'
import { finished } from './steps'
import {
  gridSteps,
  placeOf,
  sendRanges,
  spans,
  streamed,
  type TreePool,
  treePooling,
} from './tree-pool'
import { uploads } from './upload-desk'

export const mirrorTreeLook = {
  texels: 1,
  least: 64,
  spare: 1.25,
  ranges: 24,
  near: 6,
  reach: 2048,
  gridded: 1500,
  idle: 600,
} as const

interface Cell {
  box: THREE.Box3
  members: readonly number[]
  girth: number
  stand: Stand
}

interface Stand {
  mesh: THREE.InstancedMesh
  kind: Kind
  extras: THREE.BufferAttribute[]
  place: THREE.Vector3
  box: THREE.Box3
  girth: number
  cells: Cell[]
  matrices: THREE.InstancedBufferAttribute
  version: number
  colors: number
  count: number
}

interface Seat {
  cell: Cell
  round: number
}

interface Extra {
  name: string
  size: number
}

interface Plot {
  mesh: THREE.InstancedMesh
  shift: THREE.InstancedBufferAttribute
  extras: THREE.InstancedBufferAttribute[]
  round: number
  seats: Map<Cell, Seat>
  owners: Seat[]
  dirty: number[]
}

interface Kind {
  key: string
  shape: THREE.BufferGeometry
  material: THREE.Material
  receiveShadow: boolean
  tinted: boolean
  extras: Extra[]
  round: number
  plots: (Plot | null)[]
  picks: Cell[]
  count: number
}

const instance = new THREE.Matrix4()
const slots = 12

export function widestIn(mesh: THREE.InstancedMesh, members: readonly number[]) {
  const { geometry } = mesh
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  const radius = geometry.boundingSphere?.radius ?? 0
  let widest = 0
  for (const index of members) {
    mesh.getMatrixAt(index, instance)
    widest = Math.max(widest, instance.getMaxScaleOnAxis())
  }
  return widest * radius * 2
}

export function texelsOf(girth: number, away: number, size: number) {
  return away <= 0 ? Number.POSITIVE_INFINITY : (girth * size) / (2 * away)
}

function shownIn(object: THREE.Object3D) {
  for (let at: THREE.Object3D | null = object; at; at = at.parent) if (!at.visible) return false
  return true
}

function current({ mesh, matrices, version, colors, count }: Stand) {
  return (
    mesh.instanceMatrix === matrices &&
    matrices.version === version &&
    mesh.count === count &&
    (mesh.instanceColor?.version ?? -1) === colors
  )
}

function columnOf(count: number, size: number) {
  const column = streamed(new THREE.InstancedBufferAttribute(new Float32Array(count * size), size))
  if (count) uploads.reserve(column)
  return column
}

function extrasOf(geometry: THREE.BufferGeometry) {
  return Object.entries(geometry.attributes).flatMap(([name, attribute]): Extra[] =>
    attribute instanceof THREE.InstancedBufferAttribute && name !== 'treeShift'
      ? [{ name, size: attribute.itemSize }]
      : [],
  )
}

function shareShape(geometry: THREE.BufferGeometry, shape: THREE.BufferGeometry) {
  geometry.setIndex(shape.index)
  for (const [name, attribute] of Object.entries(shape.attributes))
    if (!(attribute instanceof THREE.InstancedBufferAttribute))
      geometry.setAttribute(name, attribute)
  geometry.boundingSphere = shape.boundingSphere
  geometry.drawRange = { ...shape.drawRange }
  return leavesOnly(geometry, shape)
}

function release({ shape }: Kind, { mesh }: Plot) {
  const { geometry } = mesh
  mesh.removeFromParent()
  mesh.dispose()
  geometry.setIndex(null)
  for (const name of Object.keys(shape.attributes)) geometry.deleteAttribute(name)
  geometry.dispose()
}

export class MirrorTrees {
  group = new THREE.Group()
  private stands = new WeakMap<THREE.InstancedMesh, Stand>()
  private shapes = new WeakMap<object, number>()
  private shapeCount = 0
  private kinds = new Map<string, Kind>()
  private frustum = new THREE.Frustum()
  private seen = new THREE.Matrix4()
  private eye = new THREE.Vector3()
  private root = new THREE.Vector3()
  private listed: Stand[] = []
  private left = 0
  private round = 0

  constructor(
    private trees: TreePool,
    private loose: (visit: (mesh: THREE.Object3D | null) => void) => void,
  ) {
    this.group.name = 'mirror-trees'
    this.group.visible = false
    this.group.matrixAutoUpdate = false
    trees.reflects = false
    trees.parent.add(this.group)
  }

  gather(hidden: THREE.Object3D[]) {
    this.left = mirrorTreeLook.gridded
    this.round++
    this.listed.length = 0
    this.trees.eachStanding(this.adopt)
    for (const stand of this.listed) if (stand.mesh.layers.mask) hidden.push(stand.mesh)
    const pooled = this.listed.length
    this.loose(this.collect)
    for (let index = pooled; index < this.listed.length; index++)
      hidden.push((this.listed[index] as Stand).mesh)
    for (const kind of this.kinds.values())
      if (this.round - kind.round > mirrorTreeLook.idle) this.drop(kind)
    return hidden
  }

  private list(stand: Stand) {
    if (this.kinds.get(stand.kind.key) !== stand.kind)
      stand.kind = this.kindOf(stand.mesh, stand.kind.extras)
    stand.kind.round = this.round
    this.listed.push(stand)
  }

  private drop(kind: Kind) {
    for (const plot of kind.plots) if (plot) release(kind, plot)
    this.kinds.delete(kind.key)
  }

  private adopt = (
    mesh: THREE.InstancedMesh,
    place: THREE.Vector3,
    cells: readonly { box: THREE.Box3; members: readonly number[] }[],
  ) => {
    this.list(this.known(mesh, place, cells))
  }

  private collect = (mesh: THREE.Object3D | null) => {
    if (!(mesh instanceof THREE.InstancedMesh) || !mesh.count) return
    if (fadeAmount(mesh.material) !== undefined || !shownIn(mesh)) return
    const held = this.stands.get(mesh)
    const stand = held && current(held) ? held : this.survey(mesh)
    if (stand) this.list(stand)
  }

  private known(
    mesh: THREE.InstancedMesh,
    place: THREE.Vector3,
    cells: readonly { box: THREE.Box3; members: readonly number[] }[],
  ) {
    const held = this.stands.get(mesh)
    if (held && current(held) && held.place.equals(place)) return held
    const extras = extrasOf(mesh.geometry)
    const stand: Stand = {
      mesh,
      kind: this.kindOf(mesh, extras),
      extras: extras.map(({ name }) => mesh.geometry.getAttribute(name) as THREE.BufferAttribute),
      place: place.clone(),
      box: new THREE.Box3(),
      girth: 0,
      cells: [],
      matrices: mesh.instanceMatrix,
      version: mesh.instanceMatrix.version,
      colors: mesh.instanceColor?.version ?? -1,
      count: mesh.count,
    }
    for (const { box, members } of cells) {
      const girth = widestIn(mesh, members)
      stand.cells.push({ box, members, girth, stand })
      stand.box.union(box)
      stand.girth = Math.max(stand.girth, girth)
    }
    this.stands.set(mesh, stand)
    return stand
  }

  private survey(mesh: THREE.InstancedMesh) {
    if (this.left <= 0) return null
    this.left -= mesh.count
    const place = placeOf(mesh, true)
    const cells = finished(gridSteps(mesh, place, Number.POSITIVE_INFINITY))
    return this.known(mesh, place, [...cells.values()])
  }

  private kindOf(mesh: THREE.InstancedMesh, extras: Extra[]) {
    const { geometry, receiveShadow } = mesh
    let id = this.shapes.get(geometry.userData)
    if (id === undefined) {
      id = this.shapeCount++
      this.shapes.set(geometry.userData, id)
    }
    const material = mesh.material as THREE.Material
    const tinted = mesh.instanceColor !== null
    const key = `${id}/${material.id}/${receiveShadow}/${tinted}/${extras.map(({ name }) => name).join()}`
    let kind = this.kinds.get(key)
    if (!kind) {
      kind = {
        key,
        shape: shareShape(new THREE.BufferGeometry(), geometry),
        material,
        receiveShadow,
        tinted,
        extras,
        round: this.round,
        plots: Array(slots).fill(null),
        picks: [],
        count: 0,
      }
      this.kinds.set(key, kind)
    }
    return kind
  }

  aim(camera: THREE.PerspectiveCamera, size: number, introducing = false) {
    const face = Math.max(0, camera.parent?.children.indexOf(camera) ?? 0)
    const slot = (face * 2 + (camera.view?.enabled && camera.view.offsetY ? 1 : 0)) % slots
    const home = this.trees.parent.matrixWorld
    this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(home)
    this.frustum.setFromProjectionMatrix(this.seen, camera.coordinateSystem)
    this.eye.setFromMatrixPosition(camera.matrixWorld).sub(this.root.setFromMatrixPosition(home))
    for (const kind of this.kinds.values()) {
      kind.picks.length = 0
      kind.count = 0
    }
    for (const stand of this.listed) {
      const { kind, cells } = stand
      const [first] = cells
      if (introducing) {
        if (kind.count || !first) continue
        kind.picks.push(first)
        kind.count = first.members.length
        continue
      }
      if (!this.sees(stand, size)) continue
      for (const cell of cells) {
        if (cells.length > 1 && !this.sees(cell, size)) continue
        kind.picks.push(cell)
        kind.count += cell.members.length
      }
    }
    for (const kind of this.kinds.values())
      for (let index = 0; index < slots; index++) {
        const plot = kind.plots[index]
        if (index === slot) this.fill(kind, slot)
        else if (plot) plot.mesh.visible = false
      }
  }

  private sees({ box, girth }: { box: THREE.Box3; girth: number }, size: number) {
    if (!this.frustum.intersectsBox(box)) return false
    return texelsOf(girth, box.distanceToPoint(this.eye), size) >= mirrorTreeLook.texels
  }

  private fill(kind: Kind, slot: number) {
    const { picks, count } = kind
    let plot = kind.plots[slot]
    if (!plot) {
      if (!count) return
      plot = this.open(kind)
      kind.plots[slot] = plot
    }
    plot.mesh.visible = count > 0
    if (!count) {
      plot.seats.clear()
      plot.owners.length = 0
      return
    }
    if (count > plot.shift.count) this.grow(plot, kind.extras, count)
    const first = (picks[0] as Cell).stand.place
    if (!plot.owners.length || plot.mesh.position.distanceTo(first) > mirrorTreeLook.reach) {
      plot.seats.clear()
      plot.owners.length = 0
      plot.mesh.position.copy(first)
      plot.mesh.updateMatrix()
      plot.mesh.updateMatrixWorld(true)
    }
    this.settle(plot, picks, count)
  }

  private settle(plot: Plot, picks: readonly Cell[], count: number) {
    const { seats, owners, dirty } = plot
    const round = ++plot.round
    let fresh = 0
    for (const cell of picks) {
      const seat = seats.get(cell)
      if (seat) seat.round = round
      else fresh++
    }
    if (!fresh && owners.length === count) return
    let hole = 0
    const nextHole = () => {
      while (hole < owners.length && (owners[hole] as Seat).round === round) hole++
      return hole
    }
    if (fresh)
      for (const cell of picks) {
        if (seats.has(cell)) continue
        const seat = { cell, round }
        seats.set(cell, seat)
        for (const index of cell.members) {
          const slot = nextHole()
          owners[slot] = seat
          this.write(plot, slot, cell, index)
          dirty.push(slot)
        }
      }
    for (;;) {
      while (owners.length && (owners[owners.length - 1] as Seat).round !== round) owners.pop()
      const slot = nextHole()
      if (slot >= owners.length) break
      const last = owners.length - 1
      owners[slot] = owners[last] as Seat
      owners.length = last
      this.move(plot, last, slot)
      dirty.push(slot)
    }
    for (const [cell, seat] of seats) if (seat.round !== round) seats.delete(cell)
    plot.mesh.count = owners.length
    this.send(plot)
  }

  private write(plot: Plot, slot: number, { stand }: Cell, index: number) {
    const { mesh, shift, extras } = plot
    const anchor = mesh.position
    const { place } = stand
    const into = mesh.instanceMatrix.array
    const from = stand.mesh.instanceMatrix.array
    const to = slot * 16
    const at = index * 16
    for (let k = 0; k < 16; k++) into[to + k] = from[at + k] as number
    const dx = place.x - anchor.x
    const dz = place.z - anchor.z
    into[to + 12] = (from[at + 12] as number) + dx
    into[to + 13] = (from[at + 13] as number) + place.y - anchor.y
    into[to + 14] = (from[at + 14] as number) + dz
    shift.array[slot * 2] = -dx
    shift.array[slot * 2 + 1] = -dz
    const colors = mesh.instanceColor?.array
    const tint = stand.mesh.instanceColor?.array
    if (colors && tint)
      for (let k = 0; k < 3; k++) colors[slot * 3 + k] = tint[index * 3 + k] as number
    for (let extra = 0; extra < extras.length; extra++) {
      const { array, itemSize } = extras[extra] as THREE.InstancedBufferAttribute
      const read = (stand.extras[extra] as THREE.BufferAttribute).array
      for (let k = 0; k < itemSize; k++)
        array[slot * itemSize + k] = read[index * itemSize + k] as number
    }
  }

  private columns({ mesh, shift, extras }: Plot) {
    const columns: THREE.InstancedBufferAttribute[] = [mesh.instanceMatrix, shift, ...extras]
    if (mesh.instanceColor) columns.push(mesh.instanceColor)
    return columns
  }

  private move(plot: Plot, from: number, to: number) {
    for (const { array, itemSize } of this.columns(plot))
      array.copyWithin(to * itemSize, from * itemSize, (from + 1) * itemSize)
  }

  private send(plot: Plot) {
    const { ranges, near } = mirrorTreeLook
    const { dirty, owners } = plot
    const rows = spans(
      dirty.filter((slot) => slot < owners.length),
      ranges,
      near,
    )
    dirty.length = 0
    if (!rows.length) return
    const sent = rows.reduce((sum, [, count]) => sum + count, 0)
    for (const attribute of this.columns(plot)) {
      sendRanges(attribute, rows)
      uploads.spend(sent * attribute.itemSize * attribute.array.BYTES_PER_ELEMENT)
    }
  }

  private open({ shape, material, receiveShadow, tinted, extras }: Kind): Plot {
    const mesh = new THREE.InstancedMesh(shareShape(new THREE.BufferGeometry(), shape), material, 0)
    mesh.name = 'mirror-trees'
    rankObject(mesh, drawRank.plants)
    mesh.frustumCulled = false
    mesh.receiveShadow = receiveShadow
    mesh.layers.set(treePooling.mirrorLayer)
    mesh.matrixAutoUpdate = false
    if (tinted) mesh.instanceColor = columnOf(0, 3)
    const plot: Plot = {
      mesh,
      shift: columnOf(0, 2),
      extras: extras.map(({ size }) => columnOf(0, size)),
      round: 0,
      seats: new Map(),
      owners: [],
      dirty: [],
    }
    this.group.add(mesh)
    return plot
  }

  private grow(plot: Plot, extras: readonly Extra[], count: number) {
    const { least, spare } = mirrorTreeLook
    const room = 2 ** Math.ceil(Math.log2(Math.max(least, count * spare)))
    const { mesh } = plot
    if (plot.shift.count) mesh.dispose()
    mesh.instanceMatrix = columnOf(room, 16)
    if (mesh.instanceColor) mesh.instanceColor = columnOf(room, 3)
    plot.shift = columnOf(room, 2)
    plot.extras = extras.map(({ size }) => columnOf(room, size))
    mesh.geometry.setAttribute('treeShift', plot.shift)
    for (const [index, { name }] of extras.entries())
      mesh.geometry.setAttribute(name, plot.extras[index] as THREE.InstancedBufferAttribute)
    plot.seats.clear()
    plot.owners.length = 0
  }

  dispose() {
    this.trees.reflects = true
    for (const kind of this.kinds.values()) this.drop(kind)
    this.listed.length = 0
    this.group.removeFromParent()
  }
}
