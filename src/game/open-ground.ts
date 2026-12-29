import * as THREE from 'three'
import { peakSpanStep } from './far-peaks'
import { FarGround } from './far-tiles'
import { GeometryPool } from './geometry-pool'
import { GroundWriter, indexRoom, returnSheet, sheerLook } from './ground'
import { groundLayout } from './ground-grid'
import { type Landscape, landscapeProfiles } from './landscapes'
import { LodField, lodGuard } from './lod-field'
import { type GridLayout, nodeSize, type OpenNode, openLayout } from './open-grid'
import { StaticGroup } from './static-group'
import type { Steps } from './steps'
import { uploads } from './upload-desk'
import type { World } from './world'

const corridorEdges = [
  -groundLayout.reach,
  openLayout.overlap - groundLayout.reach,
  groundLayout.reach - openLayout.overlap,
  groundLayout.reach,
]

const neighbours = [
  [0, -1],
  [0, 1],
  [-1, 1],
  [1, -1],
] as const

export function normalSpan(landscape: Landscape, step: number) {
  return landscapeProfiles[landscape].sheer === undefined
    ? step / 2
    : Math.max(step / 2, Math.min(step * sheerLook.span, sheerLook.reach))
}

export function* openGeometry(
  world: World,
  node: OpenNode,
  base: THREE.Color,
  light: THREE.Color,
  batch: number,
  columnBatch = Number.POSITIVE_INFINITY,
): Steps<THREE.BufferGeometry> {
  const profile = landscapeProfiles[world.settings.landscape]
  const finer = node.level > 0 ? (profile.groundDetail ?? 1) : 1
  const cells = Math.round(openLayout.cells * finer)
  const size = nodeSize(node.level)
  const step = size / cells
  const left = node.column * size
  const near = node.row * size
  const line = cells + 1
  const vertices = line * line + line * 4
  const writer = new GroundWriter(world, base, light, near, vertices)
  const { landscape } = world.settings
  const spread = peakSpanStep(landscape, node.level, openLayout.levels, step)
  writer.span = Math.max(writer.span, normalSpan(landscape, spread))
  const offsets = new Float64Array(vertices)
  const crossed = new Uint8Array(line)
  const banks = new Float64Array(line * corridorEdges.length)
  const columns = Array.from({ length: line }, (_, i) => left + i * step)
  for (let row = 0; row <= cells; row++) {
    if (row && row % batch === 0) yield
    const s = near + row * step
    const road = world.road(s)
    if (left - road.x < groundLayout.reach && left + size - road.x > -groundLayout.reach) {
      crossed[row] = 1
      for (let edge = 0; edge < corridorEdges.length; edge++)
        banks[row * corridorEdges.length + edge] = world.height(
          road.x + (corridorEdges[edge] as number),
          s,
        )
    }
    yield* writer.rowSteps(s, road, columns, undefined, columnBatch)
    for (let column = 0; column <= cells; column++)
      offsets[row * line + column] = left + column * step - road.x
  }
  for (let pass = 0; pass < 2; pass++)
    for (let row = 0; row <= cells; row++) {
      if (!crossed[row]) continue
      if (row % (batch * 2) === 0) yield
      for (let column = 0; column <= cells; column++) {
        const index = row * line + column
        const inside = offsets[index] ?? 0
        if (Math.abs(inside) >= groundLayout.reach) continue
        for (let near = 0; near < neighbours.length; near++) {
          const otherRow = row + (neighbours[near]?.[0] ?? 0)
          const otherColumn = column + (neighbours[near]?.[1] ?? 0)
          if (otherRow < 0 || otherRow > cells || otherColumn < 0 || otherColumn > cells) continue
          const other = otherRow * line + otherColumn
          const outside = offsets[other] ?? 0
          const base = writer.heightAt(other)
          for (let at = 0; at < corridorEdges.length; at++) {
            const edge = corridorEdges[at] as number
            if ((outside - edge) * (inside - edge) >= 0 || Math.abs(outside) < Math.abs(edge))
              continue
            const share = (edge - outside) / (inside - outside)
            const here = banks[row * corridorEdges.length + at] ?? 0
            const there = banks[otherRow * corridorEdges.length + at] ?? 0
            const bank = crossed[otherRow] ? there + (here - there) * share : here
            writer.lower(index, base + (bank - base) / share)
          }
        }
      }
    }
  yield
  for (let edge = 0; edge < 4; edge++) {
    const from = edgeStart(edge, cells)
    const stride = edge < 2 ? 1 : line
    for (let along = 0; along <= cells; along++) {
      const index = from + along * stride
      offsets[writer.count] = offsets[index] ?? 0
      writer.skirt(index, openLayout.skirt)
    }
  }
  yield
  const geometry = writer.geometry(gridIndices(cells))
  geometry.setAttribute('corridorOffset', new THREE.BufferAttribute(new Float32Array(offsets), 1))
  return geometry
}

function edgeStart(edge: number, cells: number) {
  if (edge === 1) return cells * (cells + 1)
  return edge === 3 ? cells : 0
}

const grids = new Map<number, Uint16Array | Uint32Array>()

const shared = new Map<number, THREE.BufferAttribute>()

export function shareGrid(geometry: THREE.BufferGeometry) {
  const { index } = geometry
  if (!index) return
  const known = shared.get(index.count)
  if (!known) shared.set(index.count, index)
  geometry.setIndex(known ?? index)
  geometry.addEventListener('dispose', leaveGrid)
}

function leaveGrid({ target }: { target: THREE.BufferGeometry }) {
  target.removeEventListener('dispose', leaveGrid)
  target.setIndex(null)
}

function gridIndices(cells: number) {
  const known = grids.get(cells)
  if (known) return known
  const line = cells + 1
  const vertices = line * line + line * 4
  const indices = indexRoom(vertices, cells * cells * 6 + cells * 24)
  let filled = 0
  for (let row = 0; row < cells; row++)
    for (let column = 0; column < cells; column++) {
      const n = row * line + column
      for (const corner of [n, n + 1, n + line, n + 1, n + line + 1, n + line])
        indices[filled++] = corner
    }
  for (let edge = 0; edge < 4; edge++) {
    const from = edgeStart(edge, cells)
    const stride = edge < 2 ? 1 : line
    const first = line * line + edge * line
    const turned = edge === 0 || edge === 3
    for (let along = 0; along < cells; along++) {
      const a = from + along * stride
      const b = a + stride
      const c = first + along
      const d = c + 1
      for (const corner of turned ? [a, c, b, b, c, d] : [a, b, c, b, d, c])
        indices[filled++] = corner
    }
  }
  grids.set(cells, indices)
  return indices
}

export class OpenGround {
  group = new StaticGroup()
  pool = new GeometryPool()
  field: LodField<THREE.Mesh>
  far: FarGround

  constructor(
    world: World,
    material: THREE.Material,
    colors: () => { base: THREE.Color; light: THREE.Color },
    batch: number,
    layout: GridLayout = openLayout,
    columnBatch = Number.POSITIVE_INFINITY,
    scouted: (node: OpenNode) => THREE.BufferGeometry | null = () => null,
  ) {
    const group = this.group
    const pool = this.pool
    const far = new FarGround(world, material, group)
    this.far = far
    this.field = new LodField<THREE.Mesh>(
      layout,
      function* (node) {
        const { base, light } = colors()
        let fresh = scouted(node)
        if (!fresh) {
          fresh = yield* openGeometry(world, node, base, light, batch, columnBatch)
          yield
        }
        shareGrid(fresh)
        const geometry = pool.take(fresh)
        if (geometry !== fresh) returnSheet(fresh)
        const mesh = new THREE.Mesh(geometry, material)
        mesh.position.z = -node.row * nodeSize(node.level)
        mesh.receiveShadow = true
        group.add(mesh)
        uploads.deliver(mesh)
        return far.keep(mesh, node)
      },
      (mesh, amount) => far.fade(mesh, amount),
      (mesh) => {
        far.drop(mesh)
        group.remove(mesh)
        pool.give(mesh.geometry)
      },
    )
    this.field.guard = lodGuard.reach
  }
}
