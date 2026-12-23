import * as THREE from 'three'
import { GeometryPool } from './geometry-pool'
import { GroundWriter, sheerLook } from './ground'
import { groundLayout } from './ground-grid'
import { type Landscape, landscapeProfiles } from './landscapes'
import { fadeObject, releaseFade } from './lod-fade'
import { LodField, lodGuard } from './lod-field'
import { type GridLayout, nodeSize, type OpenNode, openLayout } from './open-grid'
import { StaticGroup } from './static-group'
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
): Generator<undefined, THREE.BufferGeometry, undefined> {
  const profile = landscapeProfiles[world.settings.landscape]
  const finer = node.level > 0 ? (profile.groundDetail ?? 1) : 1
  const cells = Math.round(openLayout.cells * finer)
  const size = nodeSize(node.level)
  const step = size / cells
  const left = node.column * size
  const near = node.row * size
  const writer = new GroundWriter(world, base, light, near)
  writer.span = Math.max(writer.span, normalSpan(world.settings.landscape, step))
  const offsets: number[] = []
  const indices: number[] = []
  const banks: (number[] | null)[] = []
  const line = cells + 1
  const columns = Array.from({ length: line }, (_, i) => left + i * step)
  for (let row = 0; row <= cells; row++) {
    if (row && row % batch === 0) yield
    const s = near + row * step
    const road = world.road(s)
    const crossing =
      left - road.x < groundLayout.reach && left + size - road.x > -groundLayout.reach
    banks.push(crossing ? corridorEdges.map((edge) => world.height(road.x + edge, s)) : null)
    writer.row(s, road, columns)
    for (let column = 0; column <= cells; column++) {
      const x = left + column * step
      offsets.push(x - road.x)
      if (row < cells && column < cells) {
        const n = row * line + column
        indices.push(n, n + 1, n + line, n + 1, n + line + 1, n + line)
      }
    }
  }
  for (let pass = 0; pass < 2; pass++)
    for (let row = 0; row <= cells; row++) {
      if (!banks[row]) continue
      for (let column = 0; column <= cells; column++) {
        const index = row * line + column
        const inside = offsets[index] ?? 0
        if (Math.abs(inside) >= groundLayout.reach) continue
        for (const [rowStep, columnStep] of neighbours) {
          const otherRow = row + rowStep
          const otherColumn = column + columnStep
          if (otherRow < 0 || otherRow > cells || otherColumn < 0 || otherColumn > cells) continue
          const other = otherRow * line + otherColumn
          const outside = offsets[other] ?? 0
          const base = writer.heightAt(other)
          for (const [edgeIndex, edge] of corridorEdges.entries()) {
            if ((outside - edge) * (inside - edge) >= 0 || Math.abs(outside) < Math.abs(edge))
              continue
            const share = (edge - outside) / (inside - outside)
            const bank = Math.min(
              banks[row]?.[edgeIndex] ?? Number.POSITIVE_INFINITY,
              banks[otherRow]?.[edgeIndex] ?? Number.POSITIVE_INFINITY,
            )
            writer.lower(index, base + (bank - base) / share)
          }
        }
      }
    }
  const drop = openLayout.skirt
  const edge = (index: (step: number) => number) => {
    const first = writer.count
    for (let along = 0; along <= cells; along++) {
      writer.skirt(index(along), drop)
      offsets.push(offsets[index(along)] ?? 0)
    }
    for (let along = 0; along < cells; along++) {
      const a = index(along)
      const b = index(along + 1)
      const c = first + along
      const d = first + along + 1
      indices.push(a, b, c, b, d, c, a, c, b, b, c, d)
    }
  }
  edge((along) => along)
  edge((along) => cells * line + along)
  edge((along) => along * line)
  edge((along) => along * line + cells)
  const geometry = writer.geometry(indices)
  geometry.setAttribute('corridorOffset', new THREE.Float32BufferAttribute(offsets, 1))
  return geometry
}

export class OpenGround {
  group = new StaticGroup()
  pool = new GeometryPool()
  field: LodField<THREE.Mesh>

  constructor(
    world: World,
    material: THREE.Material,
    colors: () => { base: THREE.Color; light: THREE.Color },
    batch: number,
    layout: GridLayout = openLayout,
  ) {
    const group = this.group
    const pool = this.pool
    this.field = new LodField<THREE.Mesh>(
      layout,
      function* (node) {
        const { base, light } = colors()
        const mesh = new THREE.Mesh(
          pool.take(yield* openGeometry(world, node, base, light, batch)),
          material,
        )
        mesh.position.z = -node.row * nodeSize(node.level)
        mesh.receiveShadow = true
        group.add(mesh)
        return mesh
      },
      (mesh, amount) => fadeObject(mesh, amount),
      (mesh) => {
        releaseFade(mesh)
        group.remove(mesh)
        pool.give(mesh.geometry)
      },
    )
    this.field.guard = lodGuard.reach
  }
}
