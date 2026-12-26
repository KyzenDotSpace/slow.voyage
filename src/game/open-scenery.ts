import * as THREE from 'three'
import {
  type Boulder,
  type Boulders,
  boulderMaterial,
  farFloraSteps,
  plantSolids,
} from './boulders'
import { CanopyIndex, canopyShade, contactPool } from './canopy'
import { type Trunk, trunkRadius } from './collision'
import { crossingClearing } from './crossings'
import { drawRank, rankObject } from './draw-order'
import {
  type FarShadows,
  farShadowLook,
  houseSteps,
  packCasters,
  plantCasters,
  spacedSteps,
} from './far-shadows'
import { farmClearing } from './farmsteads'
import {
  atlasShift,
  evergreenRelief,
  type Foliage,
  followSlope,
  plantPose,
  rootDepth,
  rootLayout,
  rootLevel,
  sownTint,
  woodFill,
} from './foliage'
import { instances } from './instances'
import { landscapeProfiles, leafSeason } from './landscapes'
import { crowdSteps, leafageOf, unevenSteps } from './leafage'
import { fadeObject, releaseFade } from './lod-fade'
import { LodField } from './lod-field'
import { type GridLayout, nodeDistance, nodeSize, type OpenNode } from './open-grid'
import {
  boatSteps,
  housesIn,
  readyVillages,
  shoreMaterial,
  shoreSolids,
  shoreSteps,
  villageClearing,
} from './shores'
import { leavesOnly } from './shrub-stems'
import { StaticGroup } from './static-group'
import { boundSteps, finished, type Steps, sift } from './steps'
import { gridSteps, type PlantCells, placeOf, type TreePool } from './tree-pool'
import { trunkSpan } from './trunk-index'
import { uploads } from './upload-desk'
import { readyWaterfalls, waterfallClearing, waterfallsNear } from './waterfalls'
import {
  hedgerowSteps,
  type OpenShrub,
  scatterSteps,
  understorySteps,
  type WoodlandTree,
  woodlandTreeSteps,
} from './woodland'
import { type Settings, SurfaceSample, type World } from './world'

export const sceneryLayout = {
  leaf: 256,
  levels: 3,
  detail: 0.8,
  reach: 1500,
  thinning: 3,
  band: 32,
  bucket: 16,
  crowns: { show: 150, hide: 190, passed: 0.5 },
} as const

export const scenerySlices = { cleared: 12, rooted: 6, placed: 80, stood: 60, solid: 40 }

type Standing = readonly { x: number; s: number; width: number }[]

export function standingTrees(trees: Standing) {
  return finished(standingSteps(trees))
}

export function* standingSteps(trees: Standing): Steps<Float32Array> {
  const stands = new Float32Array(trees.length)
  const cell = 16
  const cells = new Map<number, number[]>()
  const key = (column: number, row: number) => column * 65536 + row
  for (const [index, tree] of trees.entries()) {
    const at = key(Math.floor(tree.x / cell), Math.floor(tree.s / cell))
    const bucket = cells.get(at)
    if (bucket) bucket.push(index)
    else cells.set(at, [index])
  }
  for (const [index, tree] of trees.entries()) {
    if (index % scenerySlices.stood === 0) yield
    const column = Math.floor(tree.x / cell)
    const row = Math.floor(tree.s / cell)
    for (let x = column - 1; x <= column + 1 && !stands[index]; x++)
      for (let s = row - 1; s <= row + 1 && !stands[index]; s++)
        for (const other of cells.get(key(x, s)) ?? []) {
          const near = trees[other]
          if (other === index || !near) continue
          const reach = (tree.width + near.width) * 0.5 * woodFill.neighbour
          if ((near.x - tree.x) ** 2 + (near.s - tree.s) ** 2 < reach * reach) {
            stands[index] = 1
            break
          }
        }
  }
  return stands
}

export function crownReach(node: OpenNode, s: number, light: boolean) {
  const passed = (node.row + 1) * nodeSize(node.level, sceneryLayout.leaf) <= s
  return light && passed ? sceneryLayout.crowns.passed : 1
}

export const lightSceneryLayout: GridLayout = { ...sceneryLayout, reach: 600 }

export const easySceneryLayout: GridLayout = { ...sceneryLayout, reach: 900 }

interface Grove {
  node: OpenNode
  group: THREE.Group
  cards: THREE.InstancedMesh | null
  brush: THREE.InstancedMesh | null
  crowns: THREE.Group | null
  trunks: Trunk[]
  pools: number[]
  canopy: CanopyIndex | null
  buckets: Map<number, Trunk[]> | null
  far: Boulder[]
  casters: Float64Array
  floraCasters: Float64Array | null
  shore: THREE.Mesh | null
  amount: number
  crowned: boolean
  crownShare: number
}

export function cardShare(crownShare: number) {
  if (crownShare === 0) return 1
  if (crownShare === 1) return 0
  return crownShare - 1
}

const noCasters = new Float64Array(0)

const beneath = new SurfaceSample()

export function rooted(
  world: World,
  plant: {
    x: number
    s: number
    ground: number
    width: number
    slopeX?: number
    slopeS?: number
  },
) {
  const { x, s, ground, width, slopeX = 0, slopeS = 0 } = plant
  const slope = Math.hypot(slopeX, slopeS)
  const level = (across: number, along: number) =>
    world.surface(across, along, undefined, beneath).height
  if (Math.abs(x - world.lateral(s).x) > rootLayout.corridor) {
    const lowest = ground - rootDepth(width, slope)
    const foot = width * rootLayout.foot
    if (foot < rootLayout.broad || slope < rootLayout.steep) return lowest
    const across = (-slopeX * foot) / slope
    const along = (-slopeS * foot) / slope
    return Math.min(
      lowest,
      level(x + across, s + along),
      level(x + along, s - across),
      level(x - along, s + across),
    )
  }
  return rootLevel(level, x, s, width, ground, slope)
}

const variants = [0, 1, 4, 5] as const

function bucketKey(column: number, row: number) {
  return column * 2 ** 24 + row
}

export class OpenScenery {
  group = new StaticGroup()
  field: LodField<Grove>
  private undressed = new Set<Grove>()
  private crownFrame = Number.NaN
  roadside: () => Iterable<Float64Array> = () => []

  constructor(
    private world: World,
    private foliage: Foliage,
    private shade: { material: THREE.Material; disc: THREE.BufferGeometry } | null,
    public quality: Settings['quality'],
    layout: GridLayout = sceneryLayout,
    private flora: Boulders | null = null,
    private shadows: FarShadows | null = null,
    private trees: TreePool | null = null,
  ) {
    this.field = new LodField<Grove>(
      layout,
      (node) => this.plant(node),
      (grove, amount) => {
        grove.amount = amount
        fadeObject(grove.group, amount)
      },
      (grove) => {
        releaseFade(grove.group)
        this.undressed.delete(grove)
        this.group.remove(grove.group)
        grove.cards?.geometry.dispose()
        grove.brush?.geometry.dispose()
        grove.shore?.geometry.dispose()
        grove.group.traverse((child) => {
          if (child instanceof THREE.InstancedMesh) child.dispose()
        })
      },
    )
  }

  private *plant(node: OpenNode): Steps<Grove> {
    const grove = yield* this.grow(node)
    this.group.add(grove.group)
    uploads.deliver(grove.group)
    return grove
  }

  private *grow(node: OpenNode): Steps<Grove> {
    const size = nodeSize(node.level, sceneryLayout.leaf)
    const left = node.column * size
    const near = node.row * size
    const settings = this.world.settings
    const profile = landscapeProfiles[settings.landscape]
    const thin = sceneryLayout.thinning ** node.level * (this.quality === 'low' ? 3 : 1)
    yield* readyWaterfalls(this.world, near + size / 2, size)
    const falls = waterfallsNear(this.world, near + size / 2, size)
    const clear = (x: number, s: number) =>
      !waterfallClearing(falls, x, s) &&
      !farmClearing(this.world, x, s) &&
      !villageClearing(this.world, x, s) &&
      !crossingClearing(this.world, x, s)
    const grove: Grove = {
      node,
      group: new THREE.Group(),
      cards: null,
      brush: null,
      crowns: null,
      trunks: [],
      pools: [],
      canopy: null,
      buckets: null,
      far: [],
      casters: noCasters,
      floraCasters: null,
      shore: null,
      amount: 0,
      crowned: false,
      crownShare: 0,
    }
    grove.group.position.z = -near
    yield* readyVillages(this.world, left, near, size)
    const close = node.level === 0
    const bands = Math.max(1, Math.round(size / sceneryLayout.band))
    const trees: WoodlandTree[] = []
    const shrubs: OpenShrub[] = []
    const open = (plant: { x: number; s: number }) => clear(plant.x, plant.s)
    const settle = function* <T extends { x: number; s: number }>(into: T[], plants: T[]) {
      yield
      for (const plant of yield* sift(plants, open, scenerySlices.cleared)) into.push(plant)
    }
    const world = this.world
    const root = function* (plants: WoodlandTree[]) {
      const first = trees.length
      yield* settle(trees, plants)
      if (!close) return
      for (let index = first; index < trees.length; index++) {
        if ((index - first) % scenerySlices.rooted === 0) yield
        const tree = trees[index] as WoodlandTree
        tree.root = rooted(world, tree)
      }
    }
    const length = size / bands
    for (let band = 0; band < bands; band++) {
      const from = near + (band * size) / bands
      yield* root(yield* woodlandTreeSteps(this.world, left, from, size, length, thin))
      yield
      const scattered = yield* scatterSteps(this.world, left, from, size, length, thin)
      yield* root(scattered.trees)
      yield* settle(shrubs, scattered.shrubs)
      yield
      const hedges = yield* hedgerowSteps(this.world, left, from, size, length, thin)
      yield* root(hedges.trees)
      yield* settle(shrubs, hedges.shrubs)
      if (thin === 1 || (this.quality !== 'low' && node.level === 1))
        yield* settle(shrubs, yield* understorySteps(this.world, left, from, size, length, thin))
      yield
    }
    grove.group.visible = false
    if (this.flora) {
      grove.far = yield* sift(
        yield* farFloraSteps(this.world, left, near, size, size, node.level),
        open,
        scenerySlices.cleared,
      )
      if (grove.far.length) this.undressed.add(grove)
      if (close)
        for (const plant of grove.far)
          if (plant.radius > 0)
            for (const solid of plantSolids(this.world.settings.landscape, plant))
              grove.trunks.push({
                ...solid,
                rise: plant.rise,
                top: (plant.ground ?? 0) + plant.rise,
                material: boulderMaterial(this.world.settings.landscape, plant.kind),
              })
    }
    yield
    const houses = housesIn(this.world, left, near, size, size)
    yield
    const boats = yield* boatSteps(this.world, left, near, size, size)
    const built = yield* shoreSteps(houses, boats, near)
    if (built) {
      grove.shore = new THREE.Mesh(built, shoreMaterial())
      grove.shore.castShadow = close
      grove.shore.receiveShadow = true
      grove.group.add(grove.shore)
    }
    if (close) grove.trunks.push(...shoreSolids(houses, boats))
    if (this.shadows && node.level < farShadowLook.levels) {
      const housed = yield* houseSteps(houses, (x, s) => this.world.surface(x, s))
      yield
      const spaced = yield* spacedSteps(trees)
      yield
      grove.casters = packCasters([...housed, ...spaced])
      yield
      if (grove.far.length) grove.floraCasters = packCasters(plantCasters(grove.far))
      yield
    }
    const cardGeometry = this.foliage.distantTreeGeometries[0]
    const pose = new THREE.Object3D()
    const color = new THREE.Color()
    const relief = evergreenRelief(profile.foliage)
    const leafage = leafageOf(profile)
    const season = leafSeason(settings)
    const tint = (
      tree: { variant: number; shade: number; x: number; s: number },
      crowd: ArrayLike<number> | null,
      index: number,
    ) => sownTint(color, tree, tree.shade, crowd?.[index] ?? 0, leafage, relief, season)
    const place = (tree: {
      x: number
      s: number
      ground: number
      yaw: number
      width: number
      height: number
      slopeX?: number
      slopeS?: number
      root?: number
    }) => {
      tree.root ??=
        tree.ground - rootDepth(tree.width, Math.hypot(tree.slopeX ?? 0, tree.slopeS ?? 0))
      pose.position.set(tree.x, tree.root, near - tree.s)
      return plantPose(pose, tree.x, tree.s, tree.yaw, tree.width, tree.height)
    }
    const placeShrub = (shrub: OpenShrub) => {
      const matrix = place({ ...shrub, root: shrub.ground - rootLayout.recess })
      if (shrub.length) {
        pose.scale.x *= shrub.length / shrub.width
        pose.updateMatrix()
      }
      return followSlope(matrix, shrub.slopeX, shrub.slopeS)
    }
    const shrubGeometry =
      leafSeason(settings) === 'winter'
        ? this.foliage.winterShrubGeometries[0]
        : this.foliage.treeGeometries[2]
    if (shrubs.length && shrubGeometry) {
      const crowd = leafage ? yield* crowdSteps(shrubs) : null
      if (crowd) yield* unevenSteps(shrubs, crowd)
      const brush = instances(shrubGeometry, this.foliage.treeMaterial, shrubs.length)
      const shifts = new Float32Array(shrubs.length * 2)
      const [shiftX = 0, shiftY = 0] = atlasShift(3)
      const [baseX = 0, baseY = 0] = atlasShift(2)
      for (const [index, shrub] of shrubs.entries()) {
        if (index % scenerySlices.placed === 0) yield
        brush.setMatrixAt(index, placeShrub(shrub))
        brush.setColorAt(index, tint(shrub, crowd, index))
        if (shrub.variant === 3) shifts.set([shiftX - baseX, shiftY - baseY], index * 2)
      }
      brush.geometry = shrubGeometry.clone()
      if (!close) leavesOnly(brush.geometry)
      brush.geometry.setAttribute('atlasShift', new THREE.InstancedBufferAttribute(shifts, 2))
      yield
      yield* boundSteps(brush)
      grove.brush = brush
      grove.group.add(brush)
    }
    if (!trees.length || !cardGeometry) return grove
    const cards = instances(cardGeometry, this.foliage.treeMaterial, trees.length)
    const shifts = new Float32Array(trees.length * 2)
    const crowd = leafage ? yield* crowdSteps(trees) : null
    const stands = crowd ? crowd.map(Math.ceil) : yield* standingSteps(trees)
    if (crowd) yield* unevenSteps(trees, crowd)
    const casts = new Float32Array(trees.length * 3)
    for (const [index, tree] of trees.entries()) {
      if (index % scenerySlices.placed === 0) yield
      cards.setMatrixAt(index, place(tree))
      cards.setColorAt(index, tint(tree, crowd, index))
      color.toArray(casts, index * 3)
      shifts.set(atlasShift(tree.variant), index * 2)
    }
    cards.geometry = cardGeometry.clone()
    cards.geometry.setAttribute('atlasShift', new THREE.InstancedBufferAttribute(shifts, 2))
    cards.geometry.setAttribute('standWood', new THREE.InstancedBufferAttribute(stands, 1))
    yield
    yield* boundSteps(cards)
    rankObject(cards, drawRank.distant)
    grove.cards = cards
    grove.group.add(cards)
    yield
    if (this.shade && node.level < 2 && (close || this.quality !== 'low')) {
      const spots = [
        ...trees.map((tree) => ({ plant: tree, reach: tree.width * canopyShade.spread })),
        ...(close ? shrubs : []).map((shrub) => ({
          plant: shrub,
          reach: shrub.width * contactPool.open,
        })),
      ]
      const pools = instances(this.shade.disc, this.shade.material, spots.length)
      pools.renderOrder = 1
      const pool = new THREE.Matrix4()
      for (const [index, { plant, reach }] of spots.entries()) {
        if (index && index % (scenerySlices.placed * 2) === 0) yield
        pool.makeScale(reach, 1, reach)
        pool.elements[1] = plant.slopeX * reach
        pool.elements[9] = -plant.slopeS * reach
        pool.setPosition(plant.x, plant.ground + canopyShade.lift, near - plant.s)
        pools.setMatrixAt(index, pool)
      }
      yield
      yield* boundSteps(pools)
      grove.group.add(pools)
      yield
    }
    if (!close) return grove
    const crowns = new THREE.Group()
    crowns.visible = false
    for (const variant of variants) {
      const forest = trees.flatMap((tree, index) => (tree.variant === variant ? [index] : []))
      const geometry = this.foliage.treeGeometries[variant]
      if (!forest.length || !geometry) continue
      const mesh = instances(geometry, this.foliage.treeMaterial, forest.length)
      for (const [index, at] of forest.entries()) {
        if (index % scenerySlices.placed === 0) yield
        const tree = trees[at]
        if (!tree) continue
        mesh.setMatrixAt(index, place(tree))
        mesh.setColorAt(index, color.fromArray(casts, at * 3))
      }
      mesh.castShadow = true
      mesh.customDepthMaterial = this.foliage.shadowMaterial
      yield
      yield* boundSteps(mesh)
      crowns.add(mesh)
    }
    grove.group.add(crowns)
    const cells: PlantCells[] = []
    if (this.trees)
      for (const mesh of crowns.children as THREE.InstancedMesh[]) {
        yield
        cells.push(yield* gridSteps(mesh, placeOf(mesh, true), scenerySlices.placed))
      }
    yield
    for (const tree of trees) {
      grove.trunks.push({
        x: tree.x,
        s: tree.s,
        radius: trunkRadius(tree.width),
        top: (tree.root ?? tree.ground) + tree.height,
        material: 'tree',
      })
      grove.pools.push(tree.x, tree.s, tree.width)
    }
    yield
    grove.crowns = crowns
    for (const [index, held] of cells.entries())
      this.trees?.adoptCrown(crowns.children[index] as THREE.InstancedMesh, held)
    return grove
  }

  private *shownCasters() {
    yield* this.roadside()
    for (const { item } of this.field.visible()) {
      if (item.casters.length) yield item.casters
      if (item.floraCasters?.length && !this.undressed.has(item)) yield item.floraCasters
    }
  }

  update(
    x: number,
    s: number,
    floor = Number.NEGATIVE_INFINITY,
    ahead: { x: number; s: number; reach: number } | null = null,
  ) {
    this.field.update(x, s, floor, ahead)
    if (this.undressed.size && this.flora?.loaded) {
      for (const grove of this.undressed)
        for (const mesh of this.flora.stand(grove.far, -grove.group.position.z)) {
          grove.group.add(mesh)
          uploads.deliver(mesh)
        }
      this.undressed.clear()
      this.group.refresh()
    }
    this.shadows?.show(this.shownCasters())
    const now = this.field.clock()
    const elapsed = Number.isFinite(this.crownFrame) ? Math.max(0, now - this.crownFrame) : 0
    this.crownFrame = now
    const step = this.field.fade > 0 ? elapsed / this.field.fade : 1
    const { show, hide } = sceneryLayout.crowns
    for (const { item } of this.field.visible(0)) {
      if (!item.crowns || !item.cards) continue
      const distance = nodeDistance(item.node, x, s, sceneryLayout.leaf)
      const reach = crownReach(item.node, s, this.quality === 'low')
      if (distance < show * reach) item.crowned = true
      else if (distance > hide * reach) item.crowned = false
      const target = item.crowned ? 1 : 0
      if (item.amount !== 1) {
        item.crownShare = target
        item.crowns.visible = item.crowned
        item.cards.visible = !item.crowned
        continue
      }
      if (item.crownShare === target) continue
      item.crownShare =
        target > item.crownShare
          ? Math.min(1, item.crownShare + step)
          : Math.max(0, item.crownShare - step)
      fadeObject(item.crowns, item.crownShare)
      fadeObject(item.cards, cardShare(item.crownShare))
    }
  }

  private bucketsOf(grove: Grove) {
    if (grove.buckets) return grove.buckets
    const cell = sceneryLayout.bucket
    const buckets = new Map<number, Trunk[]>()
    for (const trunk of grove.trunks) {
      const key = bucketKey(Math.floor(trunk.x / cell), Math.floor(trunk.s / cell))
      const bucket = buckets.get(key)
      if (bucket) bucket.push(trunk)
      else buckets.set(key, [trunk])
    }
    grove.buckets = buckets
    return buckets
  }

  *trunksNear(x: number, s: number, reach = 12) {
    const cell = sceneryLayout.bucket
    for (
      let column = Math.floor((x - reach) / cell);
      column <= Math.floor((x + reach) / cell);
      column++
    )
      for (let row = Math.floor((s - reach) / cell); row <= Math.floor((s + reach) / cell); row++) {
        const grove = this.field.at((column + 0.5) * cell, (row + 0.5) * cell)
        if (grove) yield* this.bucketsOf(grove).get(bucketKey(column, row)) ?? []
      }
  }

  trunksAround(x: number, s: number, margin: number, out: Trunk[], reach = 12) {
    const { bucket: cell, leaf } = sceneryLayout
    const lastColumn = Math.floor((x + reach) / cell)
    const lastRow = Math.floor((s + reach) / cell)
    let grove: Grove | null = null
    let known = Number.NaN
    for (let column = Math.floor((x - reach) / cell); column <= lastColumn; column++)
      for (let row = Math.floor((s - reach) / cell); row <= lastRow; row++) {
        const tile = bucketKey(Math.floor((column * cell) / leaf), Math.floor((row * cell) / leaf))
        if (tile !== known) {
          known = tile
          grove = this.field.at((column + 0.5) * cell, (row + 0.5) * cell)
        }
        const bucket = grove && this.bucketsOf(grove).get(bucketKey(column, row))
        if (!bucket) continue
        for (const trunk of bucket) {
          const span = trunkSpan(trunk) + margin
          if (Math.abs(trunk.x - x) <= span && Math.abs(trunk.s - s) <= span) out.push(trunk)
        }
      }
  }

  shadeAt(x: number, s: number) {
    const grove = this.field.at(x, s)
    if (!grove) return 0
    grove.canopy ??= new CanopyIndex(grove.pools)
    return grove.canopy.cover(x, s)
  }
}
