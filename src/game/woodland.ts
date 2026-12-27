import { acrossSpan, alongSpan, latticeValue, smoothStep } from './field'
import { keptClear } from './garages'
import { landscapeProfiles } from './landscapes'
import { reachOf } from './reach'
import { bushReach, clearOfRoad, crownReach } from './road-clearance'
import { shrubFormAt, shrubForms } from './shrub-forms'
import { finished, type Steps, sift } from './steps'
import { clamp, Draws, type Landscape, SurfaceSample, shoreHeight, type World } from './world'

export const coniferBuild = { slim: 0.6, spread: 0.2 }

export const woodlandLattice = { cell: 8, jitter: 7.35 } as const

export const sheerReach = 4

export function besideSheer(world: World, x: number, s: number, height = world.height(x, s)) {
  const degrees = landscapeProfiles[world.settings.landscape].sheer
  if (degrees === undefined) return false
  const rise = Math.tan((degrees * Math.PI) / 180) * sheerReach
  return (
    Math.abs(world.height(x + sheerReach, s) - height) > rise ||
    Math.abs(world.height(x - sheerReach, s) - height) > rise ||
    Math.abs(world.height(x, s + sheerReach) - height) > rise ||
    Math.abs(world.height(x, s - sheerReach) - height) > rise
  )
}

export interface WoodlandTree {
  variant: 0 | 1 | 4 | 5
  x: number
  s: number
  ground: number
  height: number
  width: number
  yaw: number
  shade: number
  slopeX: number
  slopeS: number
  root?: number
}

export const dryLand = { margin: 0.3, probes: 8, drop: 1.5 } as const

export function onDryLand(world: World, x: number, s: number, radius: number) {
  const lowest = shoreHeight + dryLand.margin
  const centre = world.height(x, s)
  if (centre < lowest) return false
  if (centre >= lowest + radius * dryLand.drop) return true
  for (let probe = 0; probe < dryLand.probes; probe++) {
    const angle = (probe / dryLand.probes) * Math.PI * 2
    if (world.height(x + Math.cos(angle) * radius, s + Math.sin(angle) * radius) < lowest)
      return false
  }
  return true
}

export const woodlandSlices = { cells: 48, hedge: 24, scatter: 12, under: 48, checked: 24 }

function dryBushes<T extends { x: number; s: number; width: number; length?: number }>(
  world: World,
  plants: T[],
) {
  return sift(
    plants,
    (plant) =>
      clearOfRoad(world, plant.x, plant.s, bushReach(plant)) &&
      onDryLand(world, plant.x, plant.s, plant.width / 2),
    woodlandSlices.checked,
  )
}

function openCrowns(world: World, trees: WoodlandTree[]) {
  return sift(
    trees,
    (tree) => clearOfRoad(world, tree.x, tree.s, crownReach(tree.width, tree.height)),
    woodlandSlices.checked,
  )
}

const planted = new SurfaceSample()

export function roadsidePlantHeight(world: World, x: number, s: number) {
  const surface = world.surface(x, s, undefined, planted)
  return surface.height >= 0.5 && reachOf(surface.slopeX, surface.slopeS) <= 0.65
    ? surface.height
    : null
}

function noise(x: number, s: number, scale: number, seed: number) {
  const u = x / acrossSpan(scale)
  const v = s / alongSpan(scale)
  const strip = Math.floor(u)
  const cell = Math.floor(v)
  const tx = smoothStep(u - strip)
  const ts = smoothStep(v - cell)
  const near = latticeValue(strip, cell, seed) * (1 - tx) + latticeValue(strip + 1, cell, seed) * tx
  const far =
    latticeValue(strip, cell + 1, seed) * (1 - tx) + latticeValue(strip + 1, cell + 1, seed) * tx
  return near * (1 - ts) + far * ts
}

export function woodlandDensity(x: number, s: number, seed: number) {
  return noise(x, s, 210, seed + 5489) * 0.72 + noise(x, s, 70, seed + 9137) * 0.28
}

export const stockCrowns = [0.8, 1] as const
export const standUnder = { height: [2.5, 5] } as const
export const underLayout = {
  height: [1.1, 2.6],
  spread: [1, 1.5],
  reach: [0.2, 0.55],
} as const

export const standLayout = {
  edge: 0.085,
  rag: { scale: 26, depth: 0.14 },
  clearing: { scale: 46, from: 0.6, to: 0.72, depth: 0.9 },
  clump: { scale: 15, floor: 0.5, gain: 1.35 },
  thicket: { from: 1, share: 0.75, under: 0.62 },
  age: { scale: 58, young: 0.62, old: 1.14 },
  emergent: { share: 0.06, lift: 1.32 },
  young: 0.72,
  gather: 1.3,
  lowUnder: 1 / 3,
  margin: { cell: 6, from: 0.1, to: 0.6, share: 0.5 },
} as const

export function standEdge(x: number, s: number, seed: number) {
  return noise(x, s, standLayout.rag.scale, seed + 6053) * standLayout.rag.depth
}

export function woodlandCoverage(
  x: number,
  s: number,
  seed: number,
  landscape: Landscape,
  cleared = false,
) {
  const woodland = landscapeProfiles[landscape].woodland
  if (!woodland) return 0
  const { edge } = standLayout
  const reach = woodlandDensity(x, s, seed) - woodland.threshold + standEdge(x, s, seed)
  const coverage = smoothStep(clamp((reach + edge) / (edge * 2), 0, 1))
  return cleared ? coverage * standClearing(x, s, seed) : coverage
}

export function standClearing(x: number, s: number, seed: number) {
  const { scale, from, to, depth } = standLayout.clearing
  const open = (noise(x, s, scale, seed + 2741) + 1) / 2
  return 1 - depth * smoothStep(clamp((open - from) / (to - from), 0, 1))
}

export function standClump(x: number, s: number, seed: number) {
  const { scale, floor, gain } = standLayout.clump
  return floor + ((noise(x, s, scale, seed + 8209) + 1) / 2) * gain
}

export function gathered(clump: number, gather: number | undefined) {
  if (gather === undefined) return clump
  return standLayout.gather + (clump - standLayout.gather) * gather
}

export function standAge(x: number, s: number, seed: number) {
  const { scale, young, old } = standLayout.age
  return young + ((noise(x, s, scale, seed + 1913) + 1) / 2) * (old - young)
}

export function woodlandTrees(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  thin = 1,
) {
  return finished(woodlandTreeSteps(world, left, near, width, length, thin))
}

export function* woodlandTreeSteps(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  thin = 1,
): Steps<WoodlandTree[]> {
  let tried = 0
  const trees: WoodlandTree[] = []
  const draws = new Draws()
  const found = new SurfaceSample()
  const profile = landscapeProfiles[world.settings.landscape]
  const woodland = profile.woodland
  if (!woodland) return trees
  const seed = world.settings.seed
  const crowns = woodland.crowns ?? stockCrowns
  const { cell, jitter } = woodlandLattice
  const lastRow = Math.ceil((near + length) / cell)
  const lastColumn = Math.ceil((left + width) / cell)
  for (let row = Math.floor(near / cell); row < lastRow; row++) {
    for (let column = Math.floor(left / cell); column < lastColumn; column++) {
      if (thin > 1 && (latticeValue(column, row, seed + 7717) + 1) * thin >= 2) continue
      if (++tried % woodlandSlices.cells === 0) yield
      draws.restart(Math.imul(row, 94537) ^ Math.imul(column, 62969) ^ seed)
      const x = (column + 0.5) * cell + (draws.next() - 0.5) * jitter
      const s = (row + 0.5) * cell + (draws.next() - 0.5) * jitter
      if (Math.abs(x - world.lateral(s).x) < woodland.start) continue
      const coverage = woodlandCoverage(x, s, seed, world.settings.landscape)
      const clump = gathered(standClump(x, s, seed), woodland.gather)
      const stand = coverage * standClearing(x, s, seed)
      if (draws.next() > stand * Math.min(1, clump)) continue
      const surface = world.surface(x, s, undefined, found)
      if (surface.height < 0.7 || reachOf(surface.slopeX, surface.slopeS) > 1.1) continue
      if (besideSheer(world, x, s, surface.height)) continue
      if (
        profile.treeLine !== null &&
        draws.next() > clamp((profile.treeLine - surface.height) / 60, 0, 1)
      )
        continue
      const evergreen = clamp(woodland.evergreen + noise(x, s, 74, seed + 317) * 0.24, 0, 1)
      const exposure =
        profile.treeLine === null ? 1 : clamp((profile.treeLine - surface.height) / 80, 0.62, 1)
      const age = standAge(x, s, seed)
      const stature = profile.roadside.stature ?? 1
      const grown = (lift: number) => (4.1 + draws.next() ** 0.82 * 9.8) * exposure * lift * stature
      const plant = (
        at: { x: number; s: number },
        ground: { height: number; slopeX: number; slopeS: number },
        grown: number,
        choice: number,
        lift = 1,
      ) => {
        const variant =
          choice < evergreen ? 4 : choice < evergreen + 0.15 ? 5 : draws.next() < 0.5 ? 0 : 1
        const height = woodland.emergent !== undefined && variant !== 4 ? grown : grown * lift
        const width =
          height *
          (variant === 4
            ? coniferBuild.slim + draws.next() * coniferBuild.spread
            : variant === 5
              ? 0.42 + draws.next() * 0.13
              : crowns[0] + draws.next() * (crowns[1] - crowns[0]))
        trees.push({
          variant,
          x: at.x,
          s: at.s,
          ground: ground.height,
          height,
          width,
          yaw: draws.next() * Math.PI,
          shade: 0.82 + draws.next() * 0.28,
          slopeX: ground.slopeX,
          slopeS: ground.slopeS,
        })
      }
      const emergent =
        draws.next() < (woodland.emergent ?? standLayout.emergent.share)
          ? standLayout.emergent.lift
          : 1
      const young = woodland.young && draws.next() < woodland.young ? standLayout.young : 1
      plant(
        { x, s },
        surface,
        grown((0.62 + coverage * 0.45) * age * young),
        draws.next(),
        emergent,
      )
      const { thicket } = standLayout
      if (
        coverage < 0.85 ||
        clump < thicket.from ||
        draws.next() > (clump - thicket.from) * thicket.share
      )
        continue
      const turn = draws.next() * Math.PI * 2
      const reach = cell * (0.32 + draws.next() * 0.12)
      const beside = { x: x + Math.cos(turn) * reach, s: s + Math.sin(turn) * reach }
      if (beside.s < near || beside.s >= near + length) continue
      if (beside.x < left || beside.x >= left + width) continue
      if (Math.abs(beside.x - world.lateral(beside.s).x) < woodland.start) continue
      const under = world.surface(beside.x, beside.s, undefined, found)
      if (under.height < 0.7 || reachOf(under.slopeX, under.slopeS) > 1.1) continue
      if (besideSheer(world, beside.x, beside.s, under.height)) continue
      plant(beside, under, grown(thicket.under * age), draws.next())
    }
  }
  return yield* openCrowns(world, trees)
}

export function woodlandUnderstory(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  thin = 1,
) {
  return finished(understorySteps(world, left, near, width, length, thin))
}

export function* understorySteps(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  thin = 1,
): Steps<OpenShrub[]> {
  let tried = 0
  const shrubs: OpenShrub[] = []
  const draws = new Draws()
  const found = new SurfaceSample()
  const profile = landscapeProfiles[world.settings.landscape]
  const woodland = profile.woodland
  if (!woodland) return shrubs
  const { seed, landscape, quality } = world.settings
  const under = (woodland.under ?? 0) * (quality === 'low' ? standLayout.lowUnder : 1)
  const { cell, from, to, share } = standLayout.margin
  const lastRow = Math.ceil((near + length) / cell)
  const lastColumn = Math.ceil((left + width) / cell)
  for (let row = Math.floor(near / cell); row < lastRow; row++) {
    for (let column = Math.floor(left / cell); column < lastColumn; column++) {
      if (++tried % woodlandSlices.under === 0) yield
      draws.restart(Math.imul(row, 40503) ^ Math.imul(column, 92821) ^ (seed + 5167))
      const x = (column + 0.5) * cell + (draws.next() - 0.5) * cell * 0.9
      const s = (row + 0.5) * cell + (draws.next() - 0.5) * cell * 0.9
      if (x < left || x >= left + width || s < near || s >= near + length) continue
      const coverage = woodlandCoverage(x, s, seed, landscape) * standClearing(x, s, seed)
      const inside = coverage > to
      if (coverage < from || (inside && !under) || (thin > 1 && !under)) continue
      if (thin > 1 && (latticeValue(column, row, seed + 3907) + 1) * thin >= 2) continue
      const margin = inside ? 0 : Math.sin(((coverage - from) / (to - from)) * Math.PI)
      if (draws.next() > (inside ? under : margin * share)) continue
      const away = Math.abs(x - world.lateral(s).x)
      if (away < woodland.start - 8) continue
      if (inside && woodland.underFade) {
        const [from, to] = woodland.underFade
        if (draws.next() < clamp((away - from) / (to - from), 0, 1)) continue
      }
      const surface = world.surface(x, s, undefined, found)
      if (surface.height < 0.7 || reachOf(surface.slopeX, surface.slopeS) > 0.9) continue
      if (
        profile.treeLine !== null &&
        draws.next() > clamp((profile.treeLine - surface.height) / 60, 0, 1)
      )
        continue
      if (besideSheer(world, x, s, surface.height) || keptClear(world, x, s)) continue
      const form = inside ? shrubFormAt(x, s) : shrubForms[0]
      const height =
        (inside
          ? standUnder.height[0] + draws.next() * (standUnder.height[1] - standUnder.height[0])
          : 1.3 + draws.next() * 2.6) * form.tall
      shrubs.push({
        variant: draws.next() < 0.5 ? 2 : 3,
        x,
        s,
        ground: surface.height,
        slopeX: surface.slopeX,
        slopeS: surface.slopeS,
        height,
        width:
          height *
          (inside
            ? form.spread[0] + draws.next() * (form.spread[1] - form.spread[0])
            : 0.9 + draws.next() * 0.45),
        yaw: draws.next() * Math.PI,
        shade: (0.8 + draws.next() * 0.26) * form.shade,
      })
    }
  }
  return yield* dryBushes(world, shrubs)
}

export const hedgeShare: Record<Landscape, number> = {
  highlands: 0.55,
  alpine: 0.22,
  desert: 0,
  forest: 0.32,
  canyon: 0,
  fjord: 0.35,
  jungle: 0,
}

export const hedgeLayout = {
  field: [132, 96],
  wobble: 4,
  step: 1.8,
  overlap: [1.9, 2.7],
  thick: [1.5, 2.4],
  tall: [1.7, 3.3],
  gap: { scale: 22, from: 0.74 },
  tree: { every: 55, share: 0.8, reach: 0.7 },
  farthest: 3,
  clear: 15,
  grove: 0.3,
  slope: 0.65,
} as const

export function hedgeTurn(seed: number) {
  return latticeValue(3, 7, seed + 4409) * 0.45
}

export function hedgerowPlants(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  thin = 1,
) {
  return finished(hedgerowSteps(world, left, near, width, length, thin))
}

export function* hedgerowSteps(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  thin = 1,
): Steps<{ trees: WoodlandTree[]; shrubs: OpenShrub[] }> {
  let tried = 0
  const trees: WoodlandTree[] = []
  const draws = new Draws()
  const slotDraws = new Draws()
  const found = new SurfaceSample()
  const shrubs: OpenShrub[] = []
  const { landscape, seed } = world.settings
  const share = hedgeShare[landscape]
  if (!share) return { trees, shrubs }
  const profile = landscapeProfiles[landscape]
  const turn = hedgeTurn(seed)
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  const corners = [
    [left, near],
    [left + width, near],
    [left, near + length],
    [left + width, near + length],
  ] as const
  const { step, wobble, gap, clear, grove, tree: standard } = hedgeLayout
  for (const axis of [0, 1] as const) {
    const spacing = hedgeLayout.field[axis]
    const run = hedgeLayout.field[1 - axis] ?? spacing
    const lineYaw = axis ? turn : turn + Math.PI / 2
    const across = corners.map(([x, s]) => (axis ? -x * sin + s * cos : x * cos + s * sin))
    const along = corners.map(([x, s]) => (axis ? x * cos + s * sin : -x * sin + s * cos))
    const firstLine = Math.floor((Math.min(...across) - wobble * 2 - spacing * 0.2) / spacing)
    const lastLine = Math.ceil((Math.max(...across) + wobble * 2 + spacing * 0.2) / spacing)
    const firstStep = Math.floor(Math.min(...along) / step)
    const lastStep = Math.ceil(Math.max(...along) / step)
    for (let line = firstLine; line <= lastLine; line++) {
      const base = (line + latticeValue(line, axis, seed + 7307) * 0.2) * spacing
      const lineSeed = Math.imul(line, 69061) ^ Math.imul(axis + 1, 9241) ^ seed
      for (let index = firstStep; index <= lastStep; index++) {
        if (++tried % woodlandSlices.hedge === 0) yield
        draws.restart(lineSeed ^ Math.imul(index, 30757))
        const v = (index + (draws.next() - 0.5) * 0.3) * step
        const segment = Math.floor(v / run)
        if ((latticeValue(line, segment * 2 + axis, seed + 1201) + 1) / 2 >= share) continue
        if ((noise(v, line * 53 + axis * 7, gap.scale, seed + 6151) + 1) / 2 > gap.from) continue
        const slot = Math.floor(v / standard.every)
        slotDraws.restart(lineSeed ^ Math.imul(slot, 48271) ^ 2753)
        const slotAt =
          (slot + (1 - standard.reach) / 2 + slotDraws.next() * standard.reach) * standard.every
        const tree = Math.abs(v - slotAt) < step / 2 && slotDraws.next() < standard.share
        if (!tree && (thin > hedgeLayout.farthest || ((index % thin) + thin) % thin !== 0)) continue
        if (tree && thin > 1 && (latticeValue(line * 2 + axis, slot, seed + 3359) + 1) * thin >= 2)
          continue
        const u =
          base + noise(v, line * 37, 40, seed + axis * 131) * wobble + (draws.next() - 0.5) * 0.5
        const x = axis ? v * cos - u * sin : u * cos - v * sin
        const s = axis ? v * sin + u * cos : u * sin + v * cos
        if (x < left || x >= left + width || s < near || s >= near + length) continue
        if (Math.abs(x - world.lateral(s).x) < clear + world.roadway.widening) continue
        if (woodlandCoverage(x, s, seed, landscape) > grove) continue
        const surface = world.surface(x, s, undefined, found)
        if (surface.height < 0.7 || reachOf(surface.slopeX, surface.slopeS) > hedgeLayout.slope)
          continue
        if (besideSheer(world, x, s, surface.height)) continue
        if (
          profile.treeLine !== null &&
          draws.next() > clamp((profile.treeLine - surface.height) / 60, 0, 1)
        )
          continue
        if (keptClear(world, x, s)) continue
        const shade = 0.84 + draws.next() * 0.26
        if (!tree) {
          const swell = (noise(v, line * 19 + axis, 9, seed + 2203) + 1) / 2
          const [low, high] = hedgeLayout.tall
          const [thinnest, thickest] = hedgeLayout.thick
          const [least, most] = hedgeLayout.overlap
          shrubs.push({
            variant: noise(v, line * 11 + axis, 16, seed + 8807) > 0 ? 3 : 2,
            x,
            s,
            ground: surface.height,
            slopeX: surface.slopeX,
            slopeS: surface.slopeS,
            height: low + (high - low) * (swell * 0.72 + draws.next() * 0.28),
            width: thinnest + (thickest - thinnest) * (swell * 0.55 + draws.next() * 0.45),
            length: step * thin * (least + draws.next() * (most - least)),
            yaw: lineYaw + (draws.next() - 0.5) * 0.24 + (draws.next() < 0.5 ? Math.PI : 0),
            shade: 0.9 + swell * 0.12 + draws.next() * 0.06,
          })
          continue
        }
        const variant = draws.next() < 0.12 ? 5 : draws.next() < 0.5 ? 0 : 1
        const height = (variant === 5 ? 7 : 5.5) + draws.next() * 5
        trees.push({
          variant,
          x,
          s,
          ground: surface.height,
          height,
          width: height * (variant === 5 ? 0.42 + draws.next() * 0.13 : 0.85 + draws.next() * 0.25),
          yaw: draws.next() * Math.PI * 2,
          shade,
          slopeX: surface.slopeX,
          slopeS: surface.slopeS,
        })
      }
    }
  }
  return {
    trees: yield* openCrowns(world, trees),
    shrubs: yield* dryBushes(world, shrubs),
  }
}

export const openScatter = {
  cell: 32,
  jitter: 24,
  clear: 40,
  grove: 0.35,
  trees: 0.18,
  shrubs: 0.7,
} as const

export interface OpenShrub {
  variant: 2 | 3
  slopeX: number
  slopeS: number
  x: number
  s: number
  ground: number
  height: number
  width: number
  length?: number
  yaw: number
  shade: number
}

export function scatteredPlants(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  thin = 1,
) {
  return finished(scatterSteps(world, left, near, width, length, thin))
}

export function* scatterSteps(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  thin = 1,
): Steps<{ trees: WoodlandTree[]; shrubs: OpenShrub[] }> {
  let tried = 0
  const trees: WoodlandTree[] = []
  const draws = new Draws()
  const found = new SurfaceSample()
  const shrubs: OpenShrub[] = []
  const { landscape, seed } = world.settings
  const profile = landscapeProfiles[landscape]
  const { roadside } = profile
  const treeShare = Math.min(0.5, (roadside.trees / 28) * openScatter.trees)
  const shrubShare = Math.min(0.5, (roadside.shrubs / 180) * openScatter.shrubs)
  const { cell, jitter } = openScatter
  const lastRow = Math.ceil((near + length) / cell)
  const lastColumn = Math.ceil((left + width) / cell)
  for (let row = Math.floor(near / cell); row < lastRow; row++) {
    for (let column = Math.floor(left / cell); column < lastColumn; column++) {
      if (++tried % woodlandSlices.scatter === 0) yield
      draws.restart(Math.imul(row, 51787) ^ Math.imul(column, 77591) ^ (seed + 3301))
      const pick = draws.next()
      const tree = pick < treeShare
      if (!tree && (thin > 1 || pick >= treeShare + shrubShare)) continue
      if (tree && thin > 1 && (latticeValue(column, row, seed + 9941) + 1) * thin >= 2) continue
      const x = (column + 0.5) * cell + (draws.next() - 0.5) * jitter
      const s = (row + 0.5) * cell + (draws.next() - 0.5) * jitter
      if (Math.abs(x - world.lateral(s).x) < openScatter.clear) continue
      if (woodlandCoverage(x, s, seed, landscape) > openScatter.grove) continue
      const surface = world.surface(x, s, undefined, found)
      if (surface.height < 0.7 || reachOf(surface.slopeX, surface.slopeS) > 0.65) continue
      if (besideSheer(world, x, s, surface.height)) continue
      if (
        profile.treeLine !== null &&
        draws.next() > clamp((profile.treeLine - surface.height) / 60, 0, 1)
      )
        continue
      const yaw = draws.next() * Math.PI
      const shade = 0.88 + draws.next() * 0.24
      if (!tree) {
        const form = shrubFormAt(x, s)
        const height = (2 + draws.next() * 4) * form.tall
        shrubs.push({
          variant: draws.next() < 0.5 ? 2 : 3,
          x,
          s,
          ground: surface.height,
          slopeX: surface.slopeX,
          slopeS: surface.slopeS,
          height,
          width: height * (form.spread[0] + draws.next() * (form.spread[1] - form.spread[0])),
          yaw,
          shade: shade * form.shade,
        })
        continue
      }
      const choice = draws.next()
      const variant =
        choice < roadside.conifers
          ? 4
          : choice < roadside.conifers + roadside.narrow
            ? 5
            : draws.next() < 0.5
              ? 0
              : 1
      const height = variant >= 4 ? 6 + draws.next() * 6 : 5 + draws.next() * 4
      trees.push({
        variant,
        x,
        s,
        ground: surface.height,
        height,
        width:
          height *
          (variant === 4
            ? coniferBuild.slim + draws.next() * coniferBuild.spread
            : variant === 5
              ? 0.42 + draws.next() * 0.13
              : 0.9 + draws.next() * 0.2),
        yaw,
        shade,
        slopeX: surface.slopeX,
        slopeS: surface.slopeS,
      })
    }
  }
  return {
    trees: yield* openCrowns(world, trees),
    shrubs: yield* dryBushes(world, shrubs),
  }
}
