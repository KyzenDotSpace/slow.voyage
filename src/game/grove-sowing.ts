import { crossingClearing } from './crossings'
import { farmClearing } from './farmsteads'
import { nodeSize, type OpenNode } from './open-grid'
import { rooted } from './rooting'
import { readyVillages, villageClearing } from './shores'
import { type Steps, sift } from './steps'
import { fallsBarPlants, readyWaterfalls, waterfallsNear } from './waterfalls'
import {
  hedgerowSteps,
  type OpenShrub,
  scatterSteps,
  understorySteps,
  type WoodlandTree,
  woodlandTreeSteps,
} from './woodland'
import type { World } from './world'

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

export interface SownGrove {
  trees: WoodlandTree[]
  shrubs: OpenShrub[]
}

export function* sowSteps(world: World, node: OpenNode, light: boolean): Steps<SownGrove> {
  const size = nodeSize(node.level, sceneryLayout.leaf)
  const left = node.column * size
  const near = node.row * size
  const thin = sceneryLayout.thinning ** node.level * (light ? 3 : 1)
  const wood = node.level ? thin : 1
  yield* readyWaterfalls(world, near + size / 2, size)
  const falls = waterfallsNear(world, near + size / 2, size)
  yield* readyVillages(world, left, near, size)
  const open = ({ x, s }: { x: number; s: number }) =>
    !fallsBarPlants(falls, x, s) &&
    !farmClearing(world, x, s) &&
    !villageClearing(world, x, s) &&
    !crossingClearing(world, x, s)
  const bands = Math.max(1, Math.round(size / sceneryLayout.band))
  const trees: WoodlandTree[] = []
  const shrubs: OpenShrub[] = []
  const settle = function* <T extends { x: number; s: number }>(into: T[], plants: T[]) {
    yield
    for (const plant of yield* sift(plants, open, scenerySlices.cleared)) into.push(plant)
  }
  const root = function* (plants: WoodlandTree[]) {
    const first = trees.length
    yield* settle(trees, plants)
    if (node.level) return
    for (let index = first; index < trees.length; index++) {
      if ((index - first) % scenerySlices.rooted === 0) yield
      const tree = trees[index] as WoodlandTree
      tree.root = rooted(world, tree)
    }
  }
  const length = size / bands
  for (let band = 0; band < bands; band++) {
    const from = near + (band * size) / bands
    yield* root(yield* woodlandTreeSteps(world, left, from, size, length, wood))
    yield
    const scattered = yield* scatterSteps(world, left, from, size, length, thin, wood)
    yield* root(scattered.trees)
    yield* settle(shrubs, scattered.shrubs)
    yield
    const hedges = yield* hedgerowSteps(world, left, from, size, length, thin, wood)
    yield* root(hedges.trees)
    yield* settle(shrubs, hedges.shrubs)
    if (thin === 1 || (!light && node.level === 1))
      yield* settle(shrubs, yield* understorySteps(world, left, from, size, length, thin))
    yield
  }
  return { trees, shrubs }
}
