import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { type Boulder, Boulders, type StoneSeat, stoneSeat } from './boulders'
import type { FenceSpan, Trunk } from './collision'
import { trunkRadius } from './collision'
import { cragSteps } from './crag'
import { cragTones } from './crag-surface'
import { crossingParts } from './crossing-build'
import { crossingsIn } from './crossings'
import { cutFaces, stoneOnly } from './cut-face'
import { farmGeometry, farmsteadsBetween, machineGeometry } from './farmsteads'
import { ClutterKit, roadsideClutter } from './fences'
import { buildGarage, garageMaterials } from './garage-building'
import { garagesNear } from './garages'
import { groundLayout } from './ground-grid'
import { sowSteps } from './grove-sowing'
import { guardRails } from './guard-rail'
import { kerbs } from './kerbs'
import { landmarkGeometry, landmarksBetween } from './landmarks'
import { type Landscape, landscapeProfiles } from './landscapes'
import type { OpenNode } from './open-grid'
import { nodeSize } from './open-grid'
import { palmDepth } from './palms'
import { parkedCars, parkedSolids, parkedTrailers } from './parked'
import { roadCoordinates } from './road'
import { signBoards } from './road-signs'
import { chevrons } from './roadside'
import { fernKind, isShrub, roadsidePlanting } from './roadside-planting'
import type { RoadsideKind } from './scenes/scene'
import { boatsIn, housesIn, shoreGeometry } from './shores'
import { StaticGroup } from './static-group'
import { finished, type Steps } from './steps'
import { Terrain, terrainColors } from './terrain'
import { Traffic } from './traffic'
import { readModel } from './traffic-trials'
import { poleGeometries, utilityPoles } from './utility'
import { waterfallClearing, waterfallsNear } from './waterfalls'
import { random, type World } from './world'

export const drawnLayout = {
  corridor: 30,
  margin: 6,
  far: 110,
  landmark: 260,
  pitch: 0.18,
  cell: 0.14,
  low: 0.4,
  high: 1.25,
  shown: [0.04, 3],
  chunk: 9,
  stem: 0.62,
} as const

export interface DrawnThing {
  kind: string
  x: number
  s: number
  away: number
  solid: number[]
  shown: number[]
  tall: number
}

export interface DrawnTile {
  id: number
  things: DrawnThing[]
  soft: Map<string, number>
  trunks: Trunk[]
  fences: FenceSpan[]
}

interface Model {
  rock: boolean
  parts: readonly { geometry: THREE.BufferGeometry; material: THREE.Material }[]
}

interface Internals {
  files: Map<string, Promise<THREE.Object3D>>
  models: Map<RoadsideKind, Model | null>
  kinds: Record<string, RoadsideKind>
  loaded: boolean
  load(kind: RoadsideKind): Promise<void>
  placed(boulder: Boulder, model: Model, seat: StoneSeat, anchor: number): THREE.Matrix4
}

const scenes = new Map<string, Promise<THREE.Object3D>>()

async function readScene(url: string) {
  await MeshoptDecoder.ready
  const bytes = readFileSync(url)
  const { scene } = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
  scene.updateMatrixWorld(true)
  return scene as THREE.Object3D
}

function sceneOf(url: string) {
  const known = scenes.get(url) ?? readScene(url)
  scenes.set(url, known)
  return known
}

interface Grove {
  trunks: Trunk[]
  far: Boulder[]
  trees: { x: number; s: number; width: number }[]
}

type Visit = (x: number, y: number, z: number) => void

export function eachSpot(
  geometry: THREE.BufferGeometry,
  matrix: THREE.Matrix4 | null,
  pitch: number,
  visit: Visit,
) {
  const position = geometry.getAttribute('position')
  if (!position) return
  const { index } = geometry
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const
  const count = index?.count ?? position.count
  for (let at = 0; at + 2 < count; at += 3) {
    for (const [corner, point] of corners.entries()) {
      point.fromBufferAttribute(position, index ? index.getX(at + corner) : at + corner)
      if (matrix) point.applyMatrix4(matrix)
    }
    const [a, b, c] = corners
    const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
    const steps = Math.min(400, Math.max(1, Math.ceil(longest / pitch)))
    for (let row = 0; row <= steps; row++)
      for (let column = 0; column <= steps - row; column++) {
        const u = row / steps
        const v = column / steps
        const w = 1 - u - v
        visit(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v)
      }
  }
}

class Cloud {
  solid: number[] = []
  shown: number[] = []
  tall = 0
  private known = new Set<string>()
  constructor(
    private world: World,
    private base: number | null = null,
  ) {}
  add(x: number, y: number, s: number) {
    const { cell, low, high, shown } = drawnLayout
    const key = `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(s / cell)}`
    if (this.known.has(key)) return
    this.known.add(key)
    const over = y - this.world.surface(x, s, y).height
    this.tall = Math.max(this.tall, this.base === null ? over : y - this.base)
    if (over >= shown[0] && over <= shown[1]) this.shown.push(x, s, y)
    if (over >= low && over <= high) this.solid.push(x, s, y)
  }
  geometry(
    geometry: THREE.BufferGeometry | null | undefined,
    anchor: number,
    matrix: THREE.Matrix4 | null = null,
  ) {
    if (geometry)
      eachSpot(geometry, matrix, drawnLayout.pitch, (x, y, z) => this.add(x, y, anchor - z))
  }
}

function middle(points: readonly number[]) {
  let x = 0
  let s = 0
  for (let at = 0; at < points.length; at += 3) {
    x += points[at] as number
    s += points[at + 1] as number
  }
  const count = points.length / 3 || 1
  return { x: x / count, s: s / count }
}

function barkOf(palm: THREE.BufferGeometry) {
  const bark = new THREE.BufferGeometry()
  const { array } = palm.getAttribute('position')
  const count: number = palm.userData.trunk
  return bark.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(array.slice(0, count * 3), 3),
  )
}

export class DrawnWorld {
  private terrain: Terrain
  private stones: Internals
  private stems: THREE.BufferGeometry[]
  private traffic: Traffic
  private groves = new Map<string, Grove>()
  private materials = garageMaterials()
  constructor(readonly world: World) {
    this.terrain = new Terrain(new THREE.Scene(), world, 'high', false)
    if (this.terrain.boulders) this.terrain.boulders.failed = false
    this.stones = new Boulders(
      world.settings.landscape,
      world.settings.season,
    ) as unknown as Internals
    this.stems = this.terrain.palms.map(barkOf)
    this.traffic = new Traffic(world)
  }

  get landscape(): Landscape {
    return this.world.settings.landscape
  }

  async load() {
    const page = globalThis as { document?: unknown }
    const { document: held } = page
    page.document = { createElement: () => ({ getContext: () => null }) }
    try {
      return await this.read()
    } finally {
      page.document = held
    }
  }

  private async read() {
    const { kinds } = landscapeProfiles[this.landscape]
    for (const kind of Object.values(kinds)) {
      this.stones.files.set(kind.url, sceneOf(kind.url))
      await this.stones.load(kind)
    }
    this.stones.kinds = kinds
    this.stones.loaded = true
    await this.traffic.load(readModel)
    return this
  }

  dispose() {
    this.terrain.dispose()
    this.traffic.dispose()
  }

  private grove(column: number, row: number) {
    const key = `${column}/${row}`
    let grove = this.groves.get(key)
    if (!grove) {
      const { field } = this.terrain.scenery as unknown as {
        field: { make: (node: OpenNode) => Steps<Pick<Grove, 'trunks' | 'far'>> }
      }
      const node = { level: 0, column, row }
      const { trunks, far } = finished(field.make(node))
      grove = { trunks, far, trees: finished(sowSteps(this.world, node, false)).trees }
      this.groves.set(key, grove)
    }
    return grove
  }

  async tile(id: number): Promise<DrawnTile> {
    const { world, terrain, landscape } = this
    const { corridor, margin } = drawnLayout
    const { seed } = world.settings
    const length = groundLayout.tileLength
    const start = id * length
    const end = start + length
    const group = new StaticGroup()
    if (terrain.boulders) terrain.boulders.failed = false
    finished(terrain.buildTile(id, groundLayout.fullRows, group))
    const trunks = [...(terrain.trunks.get(id) ?? [])]
    const fences = [...(terrain.fences.get(id) ?? [])]
    const things: DrawnThing[] = []
    const soft = new Map<string, number>()
    const awayFrom = (x: number, s: number) => Math.abs(roadCoordinates(world, x, s).distance)
    const keep = (kind: string, cloud: Cloud, split = false, reach: number = corridor + margin) => {
      if (!cloud.shown.length) return
      const cells = new Map<number, { solid: number[]; shown: number[] }>()
      const { chunk } = drawnLayout
      const cellOf = (x: number, s: number) =>
        split ? Math.floor(s / chunk) * 4096 + Math.floor(x / chunk) : 0
      for (const name of ['solid', 'shown'] as const)
        for (let at = 0; at < cloud[name].length; at += 3) {
          const x = cloud[name][at] as number
          const s = cloud[name][at + 1] as number
          const y = cloud[name][at + 2] as number
          const key = cellOf(x, s)
          const cell = cells.get(key) ?? { solid: [], shown: [] }
          cells.set(key, cell)
          cell[name].push(x, s, y)
        }
      for (const { solid, shown } of cells.values()) {
        const at = middle(solid.length ? solid : shown)
        const away = awayFrom(at.x, at.s)
        if (away <= reach) things.push({ kind, ...at, away, solid, shown, tall: cloud.tall })
      }
    }
    const cloud = () => new Cloud(world)
    const plain = (
      kind: string,
      geometry: THREE.BufferGeometry | null | undefined,
      split = false,
      reach: number = corridor + margin,
    ) => {
      const drawn = cloud()
      drawn.geometry(geometry, start)
      keep(kind, drawn, split, reach)
    }
    const { kinds } = landscapeProfiles[landscape]
    const ground = (x: number, s: number) => world.surface(x, s).height
    const stone = (boulder: Boulder, seat: StoneSeat) => {
      const spec = kinds[boulder.kind]
      const model = spec && this.stones.models.get(spec)
      if (!spec || !model || awayFrom(boulder.x, boulder.s) > corridor + margin + 4) return
      if (spec.solid === 0 && !(spec.rock && boulder.size > 0.6)) {
        soft.set(boulder.kind, (soft.get(boulder.kind) ?? 0) + 1)
        return
      }
      const drawn = new Cloud(world, ground(boulder.x, boulder.s))
      const wood = model.parts.filter((part) => part.material.alphaTest === 0)
      const matrix = this.stones.placed(boulder, model as never, seat, 0)
      for (const part of wood.length ? wood : model.parts) drawn.geometry(part.geometry, 0, matrix)
      keep(`${spec.rock ? 'rock' : 'plant'} ${boulder.kind}`, drawn)
    }
    const placed = group.userData.stones as
      | { list: Boulder[]; seats: Map<Boulder, StoneSeat> }
      | undefined
    for (const boulder of placed?.list ?? [])
      stone(boulder, placed?.seats.get(boulder) ?? stoneSeat(boulder, landscape, ground))
    const stem = (kind: string, tree: { x: number; s: number; width: number }) => {
      const drawn = cloud()
      const radius = trunkRadius(tree.width) * drawnLayout.stem
      const base = ground(tree.x, tree.s)
      for (let turn = 0; turn < 8; turn++)
        for (const over of [0.1, 0.5, 0.9])
          drawn.add(
            tree.x + Math.cos((turn * Math.PI) / 4) * radius,
            base + over,
            tree.s + Math.sin((turn * Math.PI) / 4) * radius,
          )
      keep(kind, drawn)
    }
    const planting = roadsidePlanting(world, id, random(Math.imul(id, 967) + seed * 137), false)
    for (const plant of planting.plants)
      if (isShrub(plant.variant)) soft.set('bush', (soft.get('bush') ?? 0) + 1)
      else stem('roadside tree', plant)
    const pose = new THREE.Object3D()
    for (const palm of planting.palms) {
      if (awayFrom(palm.x, palm.s) > corridor + margin) continue
      if (palm.kind === fernKind) {
        soft.set('fern', (soft.get('fern') ?? 0) + 1)
        continue
      }
      const surface = world.surface(palm.x, palm.s)
      const slope = Math.hypot(surface.slopeX, surface.slopeS)
      pose.position.set(palm.x, surface.height - palmDepth(palm.size, slope), -palm.s)
      pose.rotation.set(0, palm.yaw, 0)
      pose.scale.setScalar(palm.size)
      pose.updateMatrix()
      const drawn = cloud()
      drawn.geometry(this.stems[palm.kind], 0, pose.matrix)
      keep('palm', drawn)
    }
    const falls = waterfallsNear(world, start + length / 2)
    const spared = (x: number, s: number) => waterfallClearing(falls, x, s)
    for (const fall of falls)
      if (fall.s >= start && fall.s < end && !fall.cliff)
        plain(
          'waterfall rock',
          finished(
            cragSteps(world, fall, cragTones(world, fall, terrainColors(world.settings)), start),
          ),
          true,
        )
    for (const site of crossingsIn(world, start, length))
      plain(site.kind, crossingParts(world, site, start, length).body, true)
    for (const landmark of landmarksBetween(world, start, end))
      plain(
        `landmark ${landmark.kind}`,
        landmarkGeometry(landmark, start).body,
        false,
        drawnLayout.landmark,
      )
    for (const farm of farmsteadsBetween(world, start, end)) {
      const kit = new ClutterKit()
      farmGeometry(kit, farm, start)
      plain('farm', kit.geometry(), true, drawnLayout.far)
    }
    for (const trailer of parkedTrailers(world, start, end)) {
      const kit = new ClutterKit()
      machineGeometry(kit, trailer, start)
      plain('trailer', kit.geometry())
    }
    for (const garage of garagesNear(world, start + length / 2, length / 2)) {
      if (garage.s < start || garage.s >= end) continue
      const built = buildGarage(world, garage, this.materials)
      built.group.updateMatrixWorld(true)
      const drawn = cloud()
      built.group.traverse((part) => {
        if (part instanceof THREE.Mesh && !part.material.transparent)
          drawn.geometry(part.geometry, 0, part.matrixWorld)
      })
      keep('garage', drawn, true)
      trunks.push(...built.trunks)
    }
    for (const car of parkedCars(world, start, end)) {
      const shape = this.traffic.shapes[car.model]
      if (!shape) continue
      trunks.push(...parkedSolids(car, shape.halfWidth, shape.halfLength))
      const drawn = cloud()
      const { halfWidth, halfLength } = shape
      const box = new THREE.BoxGeometry(halfWidth * 1.9, 1, halfLength * 1.96)
      pose.position.set(car.x, car.y + 0.75, -car.s)
      pose.rotation.set(car.pitch, car.yaw, car.roll, 'YXZ')
      pose.scale.setScalar(1)
      pose.updateMatrix()
      drawn.geometry(box, 0, pose.matrix)
      keep(`parked car ${car.kind}`, drawn)
    }
    for (const pole of utilityPoles(world, start, length))
      plain('utility pole', poleGeometries([pole], start)[0])
    const bends = chevrons(world, start, length)
    for (const [index, post] of bends.posts.entries()) {
      const drawn = cloud()
      drawn.geometry(post, start)
      drawn.geometry(bends.panels[index], start)
      keep('chevron', drawn)
    }
    const boards = signBoards(world, start, length)
    const boarded = cloud()
    for (const part of [...boards.posts, ...boards.faces]) boarded.geometry(part, start)
    keep('road sign', boarded, true)
    const kerbing = cloud()
    for (const block of kerbs(world, start, length).stones) kerbing.geometry(block, start)
    keep('kerb', kerbing, true)
    const clutter = roadsideClutter(world, start, length, spared)
    const fenced = cloud()
    fenced.geometry(clutter.geometry, start)
    fenced.geometry(clutter.wires, start)
    keep('fence and field sign', fenced, true)
    const rails = cloud()
    for (const rail of guardRails(world, start, length)) rails.geometry(rail, start)
    keep('guard rail', rails, true)
    const rock = cloud()
    for (const face of cutFaces(world, start, length)) rock.geometry(stoneOnly(face), start)
    keep('cut rock', rock, true)
    const known = new Set<Trunk>()
    const size = nodeSize(0)
    const road = world.road(start + length / 2)
    let lowest = road.x
    let highest = road.x
    for (let s = start; s <= end; s += 10) {
      lowest = Math.min(lowest, world.road(s).x)
      highest = Math.max(highest, world.road(s).x)
    }
    const near = corridor + margin + 8
    for (
      let column = Math.floor((lowest - near) / size);
      column <= Math.floor((highest + near) / size);
      column++
    )
      for (let row = Math.floor(start / size); row <= Math.floor((end - 0.01) / size); row++) {
        const left = column * size
        const bottom = row * size
        const inside = (spot: { x: number; s: number }) =>
          spot.s >= start && spot.s < end && awayFrom(spot.x, spot.s) <= corridor + margin
        const grove = this.grove(column, row)
        for (const trunk of grove.trunks)
          if (trunk.s >= start && trunk.s < end) {
            known.add(trunk)
            trunks.push(trunk)
          }
        for (const tree of grove.trees) if (inside(tree)) stem('woodland tree', tree)
        for (const plant of grove.far)
          if (inside(plant)) stone(plant, stoneSeat(plant, landscape, ground))
        for (const boat of boatsIn(world, left, bottom, size, size)) {
          if (awayFrom(boat.x, boat.s) > corridor + 6) continue
          const drawn = cloud()
          drawn.geometry(shoreGeometry([], [boat], start), start)
          keep('boat', drawn)
        }
      }
    const wide = { left: lowest - drawnLayout.far, width: highest - lowest + drawnLayout.far * 2 }
    for (const house of housesIn(world, wide.left, start, wide.width, length)) {
      const drawn = cloud()
      drawn.geometry(shoreGeometry([house], [], start), start)
      keep('house', drawn, true, drawnLayout.far)
      const column = Math.floor(house.x / size)
      const row = Math.floor(house.s / size)
      for (const trunk of this.grove(column, row).trunks)
        if (!known.has(trunk)) {
          known.add(trunk)
          trunks.push(trunk)
        }
    }
    terrain.removeTile(id, group)
    return { id, things, soft, trunks, fences }
  }
}
