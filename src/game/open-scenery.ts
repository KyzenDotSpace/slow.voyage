import * as THREE from 'three'
import { type Boulder, type Boulders, boulderMaterial, planFarFlora, plantSolids } from './boulders'
import { CanopyIndex, canopyShade } from './canopy'
import { type Trunk, trunkRadius } from './collision'
import { crossingClearing } from './crossings'
import {
  type FarShadows,
  farShadowLook,
  houseCasters,
  packCasters,
  plantCasters,
  spacedCasters,
} from './far-shadows'
import { farmClearing } from './farmsteads'
import { atlasShift, evergreenRelief, type Foliage, plantPose, sownTint, woodFill } from './foliage'
import { instances } from './instances'
import { landscapeProfiles, leafSeason } from './landscapes'
import { crowding, leafageOf, unevenly } from './leafage'
import { fadeObject, releaseFade } from './lod-fade'
import { LodField } from './lod-field'
import { type GridLayout, nodeDistance, nodeSize, type OpenNode } from './open-grid'
import {
  boatsIn,
  housesIn,
  shoreGeometry,
  shoreMaterial,
  shoreSolids,
  villageClearing,
} from './shores'
import { StaticGroup } from './static-group'
import { waterfallClearing, waterfallsNear } from './waterfalls'
import {
  hedgerowPlants,
  type OpenShrub,
  scatteredPlants,
  woodlandTrees,
  woodlandUnderstory,
} from './woodland'
import type { Settings, World } from './world'

export const sceneryLayout = {
  leaf: 256,
  levels: 3,
  detail: 0.8,
  reach: 1500,
  thinning: 3,
  rootRecess: 0.1,
  band: 32,
  bucket: 16,
  crowns: { show: 150, hide: 190, passed: 0.5 },
} as const

export function standingTrees(trees: readonly { x: number; s: number; width: number }[]) {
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
  buckets: Map<string, Trunk[]> | null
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

const variants = [0, 1, 4, 5] as const

export class OpenScenery {
  group = new StaticGroup()
  field: LodField<Grove>
  private undressed = new Set<Grove>()
  private crownFrame = Number.NaN

  constructor(
    private world: World,
    private foliage: Foliage,
    private shade: { material: THREE.Material; disc: THREE.BufferGeometry } | null,
    public quality: Settings['quality'],
    layout: GridLayout = sceneryLayout,
    private flora: Boulders | null = null,
    private shadows: FarShadows | null = null,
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

  private *plant(node: OpenNode): Generator<undefined, Grove, undefined> {
    const grove = yield* this.grow(node)
    this.group.add(grove.group)
    return grove
  }

  private *grow(node: OpenNode): Generator<undefined, Grove, undefined> {
    const size = nodeSize(node.level, sceneryLayout.leaf)
    const left = node.column * size
    const near = node.row * size
    const settings = this.world.settings
    const profile = landscapeProfiles[settings.landscape]
    const thin = sceneryLayout.thinning ** node.level * (this.quality === 'low' ? 3 : 1)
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
    const close = node.level === 0
    const bands = Math.max(1, Math.round(size / sceneryLayout.band))
    const trees: ReturnType<typeof woodlandTrees> = []
    const shrubs: OpenShrub[] = []
    for (let band = 0; band < bands; band++) {
      for (const tree of woodlandTrees(
        this.world,
        left,
        near + (band * size) / bands,
        size,
        size / bands,
        thin,
      ))
        if (clear(tree.x, tree.s)) trees.push(tree)
      yield
      const scattered = scatteredPlants(
        this.world,
        left,
        near + (band * size) / bands,
        size,
        size / bands,
        thin,
      )
      for (const tree of scattered.trees) if (clear(tree.x, tree.s)) trees.push(tree)
      for (const shrub of scattered.shrubs) if (clear(shrub.x, shrub.s)) shrubs.push(shrub)
      yield
      const hedges = hedgerowPlants(
        this.world,
        left,
        near + (band * size) / bands,
        size,
        size / bands,
        thin,
      )
      for (const tree of hedges.trees) if (clear(tree.x, tree.s)) trees.push(tree)
      for (const shrub of hedges.shrubs) if (clear(shrub.x, shrub.s)) shrubs.push(shrub)
      if (thin === 1 || (this.quality !== 'low' && node.level === 1))
        for (const shrub of woodlandUnderstory(
          this.world,
          left,
          near + (band * size) / bands,
          size,
          size / bands,
          thin,
        ))
          if (clear(shrub.x, shrub.s)) shrubs.push(shrub)
      yield
    }
    grove.group.visible = false
    if (this.flora) {
      grove.far = planFarFlora(this.world, left, near, size, size, node.level).filter((plant) =>
        clear(plant.x, plant.s),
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
    const boats = boatsIn(this.world, left, near, size, size)
    const built = shoreGeometry(houses, boats, near)
    if (built) {
      grove.shore = new THREE.Mesh(built, shoreMaterial())
      grove.shore.castShadow = close
      grove.shore.receiveShadow = true
      grove.group.add(grove.shore)
    }
    if (close) grove.trunks.push(...shoreSolids(houses, boats))
    if (this.shadows && node.level < farShadowLook.levels) {
      grove.casters = packCasters([
        ...houseCasters(houses, (x, s) => this.world.surface(x, s)),
        ...spacedCasters(trees),
      ])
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
    }) => {
      pose.position.set(tree.x, tree.ground - sceneryLayout.rootRecess, near - tree.s)
      return plantPose(pose, tree.x, tree.s, tree.yaw, tree.width, tree.height)
    }
    const placeShrub = (shrub: OpenShrub) => {
      const matrix = place(shrub)
      if (!shrub.length) return matrix
      pose.scale.x *= shrub.length / shrub.width
      pose.updateMatrix()
      return pose.matrix
    }
    const shrubGeometry =
      leafSeason(settings) === 'winter'
        ? this.foliage.winterShrubGeometries[0]
        : this.foliage.treeGeometries[2]
    if (shrubs.length && shrubGeometry) {
      const crowd = leafage ? crowding(shrubs) : null
      if (crowd) unevenly(shrubs, crowd)
      const brush = instances(shrubGeometry, this.foliage.treeMaterial, shrubs.length)
      const shifts = new Float32Array(shrubs.length * 2)
      const [shiftX = 0, shiftY = 0] = atlasShift(3)
      const [baseX = 0, baseY = 0] = atlasShift(2)
      for (const [index, shrub] of shrubs.entries()) {
        brush.setMatrixAt(index, placeShrub(shrub))
        brush.setColorAt(index, tint(shrub, crowd, index))
        if (shrub.variant === 3) shifts.set([shiftX - baseX, shiftY - baseY], index * 2)
      }
      brush.geometry = shrubGeometry.clone()
      brush.geometry.setAttribute('atlasShift', new THREE.InstancedBufferAttribute(shifts, 2))
      brush.computeBoundingSphere()
      grove.brush = brush
      grove.group.add(brush)
    }
    if (!trees.length || !cardGeometry) return grove
    const cards = instances(cardGeometry, this.foliage.treeMaterial, trees.length)
    const shifts = new Float32Array(trees.length * 2)
    const crowd = leafage ? crowding(trees) : null
    const stands = crowd ? crowd.map(Math.ceil) : standingTrees(trees)
    if (crowd) unevenly(trees, crowd)
    const casts = new Float32Array(trees.length * 3)
    for (const [index, tree] of trees.entries()) {
      cards.setMatrixAt(index, place(tree))
      cards.setColorAt(index, tint(tree, crowd, index))
      color.toArray(casts, index * 3)
      shifts.set(atlasShift(tree.variant), index * 2)
    }
    cards.geometry = cardGeometry.clone()
    cards.geometry.setAttribute('atlasShift', new THREE.InstancedBufferAttribute(shifts, 2))
    cards.geometry.setAttribute('standWood', new THREE.InstancedBufferAttribute(stands, 1))
    cards.computeBoundingSphere()
    grove.cards = cards
    grove.group.add(cards)
    yield
    if (this.shade && node.level < 2 && (close || this.quality !== 'low')) {
      const pools = instances(this.shade.disc, this.shade.material, trees.length)
      pools.renderOrder = 1
      const pool = new THREE.Matrix4()
      for (const [index, tree] of trees.entries()) {
        const reach = tree.width * canopyShade.spread
        pool.makeScale(reach, 1, reach)
        pool.elements[1] = tree.slopeX * reach
        pool.elements[9] = -tree.slopeS * reach
        pool.setPosition(tree.x, tree.ground + canopyShade.lift, near - tree.s)
        pools.setMatrixAt(index, pool)
      }
      pools.computeBoundingSphere()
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
        const tree = trees[at]
        if (!tree) continue
        mesh.setMatrixAt(index, place(tree))
        mesh.setColorAt(index, color.fromArray(casts, at * 3))
      }
      mesh.castShadow = true
      mesh.customDepthMaterial = this.foliage.shadowMaterial
      mesh.computeBoundingSphere()
      crowns.add(mesh)
    }
    for (const tree of trees) {
      grove.trunks.push({
        x: tree.x,
        s: tree.s,
        radius: trunkRadius(tree.width),
        top: tree.ground - sceneryLayout.rootRecess + tree.height,
        material: 'tree',
      })
      grove.pools.push(tree.x, tree.s, tree.width)
    }
    yield
    grove.crowns = crowns
    grove.group.add(crowns)
    return grove
  }

  private *shownCasters() {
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
        for (const mesh of this.flora.stand(grove.far, -grove.group.position.z))
          grove.group.add(mesh)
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

  *trunksNear(x: number, s: number, reach = 12) {
    const cell = sceneryLayout.bucket
    for (
      let column = Math.floor((x - reach) / cell);
      column <= Math.floor((x + reach) / cell);
      column++
    )
      for (let row = Math.floor((s - reach) / cell); row <= Math.floor((s + reach) / cell); row++) {
        const grove = this.field.at((column + 0.5) * cell, (row + 0.5) * cell)
        if (!grove) continue
        if (!grove.buckets) {
          grove.buckets = new Map()
          for (const trunk of grove.trunks) {
            const key = `${Math.floor(trunk.x / cell)}/${Math.floor(trunk.s / cell)}`
            const bucket = grove.buckets.get(key)
            if (bucket) bucket.push(trunk)
            else grove.buckets.set(key, [trunk])
          }
        }
        yield* grove.buckets.get(`${column}/${row}`) ?? []
      }
  }

  shadeAt(x: number, s: number) {
    const grove = this.field.at(x, s)
    if (!grove) return 0
    grove.canopy ??= new CanopyIndex(grove.pools)
    return grove.canopy.cover(x, s)
  }
}
