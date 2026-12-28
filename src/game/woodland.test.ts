import { expect, test } from 'bun:test'
import { smoothStep } from './field'
import { landscapeProfiles } from './landscapes'
import { roadsidePlanting } from './roadside-planting'
import {
  besideSheer,
  coniferBuild,
  gathered,
  hedgeLayout,
  hedgerowPlants,
  hedgeShare,
  hedgeTurn,
  openScatter,
  roadsidePlantHeight,
  scatteredPlants,
  sheerReach,
  standAge,
  standClearing,
  standEdge,
  standLayout,
  stockCrowns,
  woodlandCoverage,
  woodlandDensity,
  woodlandTrees,
  woodlandUnderstory,
} from './woodland'
import { clamp, defaults, random, World } from './world'

test.each([
  ['highlands', 450],
  ['alpine', 80],
] as const)('%s roadside shrubs avoid the exposed cut and return above it', (landscape, s) => {
  const world = new World({ ...defaults, landscape })
  const road = world.road(s)
  expect(roadsidePlantHeight(world, road.x + 10, s)).toBe(null)
  expect(roadsidePlantHeight(world, road.x + 24, s)).toBe(world.surface(road.x + 24, s).height)
})

function section(world: World, tile: number, thin = 1) {
  return woodlandTrees(world, world.road(tile * 120 + 60).x - 640, tile * 120, 1280, 120, thin)
}

test('woodland is deterministic and preserves tree positions across seasons', () => {
  const world = new World({ ...defaults })
  const summer = section(world, 3)
  expect(summer.length).toBeGreaterThan(0)
  expect(section(world, 3)).toEqual(summer)
  world.settings.season = 'winter'
  expect(section(world, 3)).toEqual(summer)
  world.settings.seed = 73
  expect(section(world, 3)).not.toEqual(summer)
})

test('low detail retains a stable subset of the same woodland', () => {
  for (const tile of [-5, 3, 7]) {
    const world = new World({ ...defaults })
    const high = section(world, tile)
    const low = section(world, tile, 3)
    const positions = new Map(high.map((tree) => [`${tree.x}:${tree.s}`, tree]))
    expect(low.length).toBeLessThan(high.length)
    for (const tree of low) expect(positions.get(`${tree.x}:${tree.s}`)).toEqual(tree)
  }
})

test('grove density is continuous across section and noise-cell boundaries', () => {
  for (const s of [-210, -120, 0, 70, 120, 210])
    for (const x of [-210, -70, 0, 70, 210]) {
      const before = woodlandDensity(x - 0.0001, s - 0.0001, 42)
      const after = woodlandDensity(x + 0.0001, s + 0.0001, 42)
      expect(Math.abs(after - before)).toBeLessThan(0.00001)
    }
  const values = Array.from({ length: 100 }, (_, i) => woodlandDensity(i * 25, i * 31, 42))
  expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.8)
})

test('shared grove coverage stays bounded and leaves deserts clear', () => {
  for (let i = -50; i <= 50; i++) {
    const x = i * 37
    const s = i * 29
    const highland = woodlandCoverage(x, s, 42, 'highlands')
    const alpine = woodlandCoverage(x, s, 42, 'alpine')
    expect(highland).toBeGreaterThanOrEqual(0)
    expect(alpine).toBeLessThanOrEqual(1)
    expect(alpine).toBeGreaterThanOrEqual(highland)
    expect(woodlandCoverage(x, s, 42, 'desert')).toBe(0)
  }
})

test('tree placement leaves the corridor open and rejects water and steep faces', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  for (const tile of [-2, 0, 3])
    for (const tree of section(world, tile)) {
      const surface = world.surface(tree.x, tree.s)
      expect(Math.abs(tree.x - world.road(tree.s).x) - tree.width / 2).toBeGreaterThan(45)
      expect(surface.height).toBeGreaterThanOrEqual(0.7)
      expect(Math.hypot(surface.slopeX, surface.slopeS)).toBeLessThanOrEqual(1.1)
      expect(tree.s).toBeGreaterThan(tile * 120)
      expect(tree.s).toBeLessThan((tile + 1) * 120)
    }
  world.height = () => -1
  expect(section(world, 0)).toEqual([])
})

test('deserts and exposed alpine peaks do not acquire dense woodland', () => {
  expect(section(new World({ ...defaults, landscape: 'desert' }), 0)).toEqual([])
  const alpine = new World({ ...defaults, landscape: 'alpine' })
  alpine.height = () => 230
  expect(section(alpine, 0)).toEqual([])
})

test('adjacent and distant terrain sections retain bounded distinct tree sets', () => {
  const world = new World({ ...defaults })
  const seen = new Set<string>()
  for (const tile of [-2, -1, 0, 1, 2, 8333]) {
    const trees = section(world, tile)
    expect(trees.length).toBeLessThanOrEqual(2500)
    for (const tree of trees) {
      const key = `${tree.x}:${tree.s}`
      expect(seen.has(key)).toBe(false)
      expect(Number.isFinite(tree.x + tree.s + tree.height + tree.width)).toBe(true)
      seen.add(key)
    }
  }
})

test('firs stand at the proportions of the photographed tree instead of a squeezed cone', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  let firs = 0
  for (const tile of [2, 3, 5, 8]) {
    for (const tree of section(world, tile)) {
      if (tree.variant !== 4) continue
      firs++
      const build = tree.width / tree.height
      expect(build).toBeGreaterThanOrEqual(coniferBuild.slim)
      expect(build).toBeLessThanOrEqual(coniferBuild.slim + coniferBuild.spread)
    }
  }
  expect(firs).toBeGreaterThan(20)
  expect(coniferBuild.slim).toBeGreaterThan(0.55)
})

test('open country between the groves carries scattered trees and shrubs away from the road', () => {
  const world = new World({ ...defaults, landscape: 'canyon' })
  const spread = scatteredPlants(world, -2048, 4096, 4096, 1024)
  expect(scatteredPlants(world, -2048, 4096, 4096, 1024)).toEqual(spread)
  expect(spread.trees.length).toBeGreaterThan(20)
  expect(spread.shrubs.length).toBeGreaterThan(spread.trees.length)
  for (const plant of [...spread.trees, ...spread.shrubs]) {
    expect(plant.x).toBeGreaterThanOrEqual(-2048)
    expect(plant.x).toBeLessThan(2048)
    expect(Math.abs(plant.x - world.road(plant.s).x)).toBeGreaterThanOrEqual(openScatter.clear)
    expect(woodlandCoverage(plant.x, plant.s, 42, 'canyon')).toBeLessThanOrEqual(openScatter.grove)
    const surface = world.surface(plant.x, plant.s)
    expect(plant.ground).toBeCloseTo(surface.height, 9)
    expect(surface.height).toBeGreaterThanOrEqual(0.7)
  }
  const whole = scatteredPlants(world, -1024, 4096, 1024, 512)
  const halves = [-1024, -512].map((left) => scatteredPlants(world, left, 4096, 512, 512))
  const spot = (plant: { x: number; s: number }) => `${plant.x}:${plant.s}`
  for (const kind of ['trees', 'shrubs'] as const) {
    const joined = halves.flatMap((half) => half[kind].map(spot))
    expect(new Set(joined).size).toBe(joined.length)
    expect(joined.sort()).toEqual(whole[kind].map(spot).sort())
  }
  const beside = scatteredPlants(world, world.road(600).x - 30, 480, 60, 240)
  expect(beside.trees.length + beside.shrubs.length).toBeLessThan(6)
})

test('distant open country keeps a stable share of the same lone trees and no shrubs', () => {
  const world = new World({ ...defaults, landscape: 'canyon' })
  const near = scatteredPlants(world, -4096, 8192, 2048, 2048)
  const far = scatteredPlants(world, -4096, 8192, 2048, 2048, 3)
  const known = new Map(near.trees.map((tree) => [`${tree.x}:${tree.s}`, tree]))
  expect(far.shrubs).toEqual([])
  expect(far.trees.length).toBeGreaterThan(near.trees.length * 0.2)
  expect(far.trees.length).toBeLessThan(near.trees.length * 0.5)
  for (const tree of far.trees) expect(known.get(`${tree.x}:${tree.s}`)).toEqual(tree)
  const desert = new World({ ...defaults, landscape: 'desert' })
  const { roadside } = landscapeProfiles.desert
  const sparse = scatteredPlants(desert, 0, 0, 2048, 2048)
  landscapeProfiles.desert.roadside = { ...roadside, trees: roadside.trees * 4 }
  const dense = scatteredPlants(desert, 0, 0, 2048, 2048)
  landscapeProfiles.desert.roadside = roadside
  expect(sparse.trees.length).toBeLessThan(dense.trees.length * 0.4)
})

test('every tree carries the slope of the ground it stands on for its pool of shade', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  const trees = [3, 9, 14].flatMap((tile) => section(world, tile))
  expect(trees.length).toBeGreaterThan(20)
  for (const tree of trees) {
    const surface = world.surface(tree.x, tree.s)
    expect(tree.slopeX).toBe(surface.slopeX)
    expect(tree.slopeS).toBe(surface.slopeS)
    expect(Math.hypot(tree.slopeX, tree.slopeS)).toBeLessThanOrEqual(1.1)
  }
  const { trees: lone } = scatteredPlants(world, world.road(900).x - 640, 0, 1280, 1800)
  for (const tree of lone) expect(Number.isFinite(tree.slopeX + tree.slopeS)).toBe(true)
})

test('woodland keeps off sheer faces only where a landscape asks for it', () => {
  const fjord = new World({ ...defaults, landscape: 'fjord' })
  const limit = Math.tan(((landscapeProfiles.fjord.sheer ?? 90) * Math.PI) / 180)
  let trees = 0
  for (let tile = 0; tile < 40; tile++)
    for (const tree of woodlandTrees(
      fjord,
      fjord.road(tile * 120 + 60).x - 640,
      tile * 120,
      1280,
      120,
      1,
    )) {
      trees++
      const height = fjord.surface(tree.x, tree.s).height
      for (const [dx, ds] of [
        [sheerReach, 0],
        [-sheerReach, 0],
        [0, sheerReach],
        [0, -sheerReach],
      ] as const)
        expect(Math.abs(fjord.height(tree.x + dx, tree.s + ds) - height)).toBeLessThanOrEqual(
          limit * sheerReach,
        )
    }
  expect(trees).toBeGreaterThan(100)
  for (const landscape of ['alpine', 'jungle', 'canyon'] as const) {
    expect(landscapeProfiles[landscape].sheer).toBeUndefined()
    const world = new World({ ...defaults, landscape })
    expect(besideSheer(world, world.road(400).x + 200, 400)).toBe(false)
  }
})

function nodes(world: World, rows = 4) {
  const cells = []
  for (let row = 0; row < rows; row++)
    for (let column = -2; column < 2; column++)
      cells.push({ left: world.road(row * 256 + 128).x + column * 256, near: row * 256 })
  return cells
}

test('hedgerows run in straight field lines and only where a landscape keeps fields', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const turn = hedgeTurn(world.settings.seed)
  const shrubs = nodes(world).flatMap(
    ({ left, near }) => hedgerowPlants(world, left, near, 256, 256).shrubs,
  )
  expect(shrubs.length).toBeGreaterThan(100)
  const lanes = [
    [-Math.sin(turn), Math.cos(turn)],
    [Math.cos(turn), Math.sin(turn)],
  ] as const
  const lined = shrubs.filter((shrub) =>
    shrubs.some((other) => {
      const dx = other.x - shrub.x
      const ds = other.s - shrub.s
      const reach = Math.hypot(dx, ds)
      if (reach < 2 || reach > 14) return false
      return lanes.some(([x, s]) => Math.abs(dx * s - ds * x) < 2.6)
    }),
  ).length
  expect(lined / shrubs.length).toBeGreaterThan(0.85)
  const desert = new World({ ...defaults, landscape: 'desert' })
  expect(hedgerowPlants(desert, -128, 0, 256, 256)).toEqual({ trees: [], shrubs: [] })
  expect(hedgeShare.desert).toBe(0)
})

test('hedgerows thin out with distance and stay off the road', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const cells = nodes(world)
  const near = cells.map(({ left, near }) => hedgerowPlants(world, left, near, 256, 256))
  const far = cells.map(({ left, near }) => hedgerowPlants(world, left, near, 256, 256, 3))
  expect(far.flatMap((plants) => plants.shrubs).length).toBeLessThan(
    near.flatMap((plants) => plants.shrubs).length / 2,
  )
  expect(
    cells.flatMap(({ left, near }) => hedgerowPlants(world, left, near, 256, 256, 9).shrubs),
  ).toEqual([])
  expect(far.flatMap((plants) => plants.trees).length).toBeLessThan(
    near.flatMap((plants) => plants.trees).length,
  )
  for (const plants of near)
    for (const plant of [...plants.trees, ...plants.shrubs]) {
      const road = world.road(plant.s)
      expect(Math.abs(plant.x - road.x)).toBeGreaterThan(hedgeLayout.clear - 4)
    }
  expect(cells.map(({ left, near }) => hedgerowPlants(world, left, near, 256, 256))).toEqual(near)
})

test('stands vary in age and leave clearings inside the woods', () => {
  const seed = defaults.seed
  const ages = new Set<number>()
  let cleared = 0
  for (let index = 0; index < 4000; index++) {
    const x = (index % 80) * 23
    const s = Math.floor(index / 80) * 31
    ages.add(Math.round(standAge(x, s, seed) * 100))
    if (standClearing(x, s, seed) < 0.5) cleared++
  }
  expect(ages.size).toBeGreaterThan(20)
  expect(Math.min(...ages) / 100).toBeGreaterThanOrEqual(standLayout.age.young - 0.01)
  expect(Math.max(...ages) / 100).toBeLessThanOrEqual(standLayout.age.old + 0.01)
  expect(cleared).toBeGreaterThan(0)
  expect(cleared).toBeLessThan(4000 * 0.3)
})

test('understory shrubs gather along stand margins in wooded landscapes', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  const cells = nodes(world)
  const shrubs = cells.flatMap(({ left, near }) => woodlandUnderstory(world, left, near, 256, 256))
  expect(shrubs.length).toBeGreaterThan(20)
  for (const shrub of shrubs) {
    expect(shrub.ground).toBe(world.surface(shrub.x, shrub.s).height)
    expect(besideSheer(world, shrub.x, shrub.s)).toBe(false)
  }
  expect(
    cells.flatMap(({ left, near }) => woodlandUnderstory(world, left, near, 256, 256)),
  ).toEqual(shrubs)
})

test('hedgerows grow as continuous walls with only occasional gaps and standard trees', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const plants = nodes(world).map(({ left, near }) => hedgerowPlants(world, left, near, 256, 256))
  const shrubs = plants.flatMap((plant) => plant.shrubs)
  const trees = plants.flatMap((plant) => plant.trees)
  expect(trees.length).toBeLessThan(shrubs.length / 12)
  let joined = 0
  for (const shrub of shrubs) {
    const reach = shrub.length ?? 0
    expect(reach).toBeGreaterThan(hedgeLayout.step * 1.8)
    expect(reach).toBeGreaterThan(shrub.width)
    expect(shrub.height).toBeGreaterThanOrEqual(hedgeLayout.tall[0])
    expect(shrub.height).toBeLessThanOrEqual(hedgeLayout.tall[1])
    const touching = shrubs.some(
      (other) => other !== shrub && Math.hypot(other.x - shrub.x, other.s - shrub.s) < reach * 0.6,
    )
    if (touching) joined++
  }
  expect(joined / shrubs.length).toBeGreaterThan(0.9)
  expect(new Set(shrubs.map((shrub) => shrub.height.toFixed(7))).size).toBeGreaterThan(
    shrubs.length * 0.8,
  )
})

test('forest trees by the road stand as tall as a real spruce stand', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  const heights = Array.from({ length: 8 }, (_, tile) => section(world, tile))
    .flat()
    .filter((tree) => Math.abs(tree.x - world.road(tree.s).x) < 60)
    .map((tree) => tree.height)
    .sort((a, b) => a - b)
  expect(heights.length).toBeGreaterThan(100)
  expect(heights[Math.floor(heights.length / 2)]).toBeGreaterThan(15)
  expect(heights[Math.floor(heights.length * 0.9)]).toBeLessThan(40)
})

test('only a landscape that gathers its stands sharpens the clumps, thinning more than it thickens', () => {
  expect(gathered(0.7, undefined)).toBe(0.7)
  expect(gathered(1.6, undefined)).toBe(1.6)
  const gather = landscapeProfiles.fjord.woodland?.gather ?? 1
  expect(gathered(0.9, gather)).toBeLessThan(0.9)
  expect(gathered(1.8, gather)).toBeGreaterThan(1.8)
  expect(gathered(standLayout.gather, gather)).toBeCloseTo(standLayout.gather, 6)
  expect(standLayout.gather).toBeGreaterThan(1)
})

test('fjord and forest stands fill under the canopy, the low tier taking a third', () => {
  const count = (landscape: 'fjord' | 'forest', quality: 'high' | 'low') => {
    const world = new World({ ...defaults, landscape, season: 'summer', quality })
    let trees = 0
    let under = 0
    for (let tile = 0; tile < 30; tile++) {
      const left = world.road(tile * 120 + 60).x - 640
      trees += woodlandTrees(world, left, tile * 120, 1280, 120).length
      under += woodlandUnderstory(world, left, tile * 120, 1280, 120).length
    }
    return { trees, under }
  }
  const high = count('fjord', 'high')
  const low = count('fjord', 'low')
  expect(high.under).toBeGreaterThan(high.trees * 0.4)
  expect(low.trees).toBe(high.trees)
  expect(low.under).toBeLessThan(high.under * 0.55)
  const forest = count('forest', 'high')
  const sparseForest = count('forest', 'low')
  expect(forest.under).toBeGreaterThan(0)
  expect(sparseForest.trees).toBe(forest.trees)
  expect(sparseForest.under).toBeLessThan(forest.under * 0.7)
})

test('fjord broadleaf crowns spread wider and narrower than the stock range, other landscapes keep it', () => {
  const widths = (landscape: 'fjord' | 'forest') => {
    const world = new World({ ...defaults, landscape, season: 'summer' })
    const shares: number[] = []
    for (let tile = 0; tile < 30; tile++)
      for (const tree of section(world, tile))
        if (tree.variant < 2) shares.push(tree.width / tree.height)
    return [Math.min(...shares), Math.max(...shares)]
  }
  const [fjordLeast, fjordMost] = widths('fjord')
  expect(fjordLeast).toBeLessThan(stockCrowns[0] - 0.1)
  expect(fjordMost).toBeGreaterThan(stockCrowns[1] + 0.1)
  const [forestLeast, forestMost] = widths('forest')
  expect(forestLeast).toBeGreaterThanOrEqual(stockCrowns[0] - 1e-9)
  expect(forestMost).toBeLessThanOrEqual(stockCrowns[1] + 1e-9)
})

test('fjord roadside trees carry low shrubs at their feet, and forest planting is unchanged by it', () => {
  const planted = (landscape: 'fjord' | 'forest', low: boolean) => {
    const world = new World({ ...defaults, landscape, season: 'summer' })
    let feet = 0
    let trees = 0
    for (let id = 0; id < 40; id++) {
      const { plants } = roadsidePlanting(world, id, random(id * 967 + 11), low)
      const standing = plants.filter((plant) => plant.variant < 2 || plant.variant >= 4)
      trees += standing.length
      for (const plant of plants)
        if (
          (plant.variant === 2 || plant.variant === 3) &&
          plant.height < 2.7 &&
          standing.some((tree) => Math.hypot(tree.x - plant.x, tree.s - plant.s) < tree.width * 0.6)
        )
          feet++
    }
    return { feet, trees }
  }
  const fjord = planted('fjord', false)
  expect(fjord.feet).toBeGreaterThan(fjord.trees)
  expect(planted('fjord', true).feet).toBeLessThan(fjord.feet)
})

test('fjord and forest stands mix emergent and young trees so crown heights vary within a stand', () => {
  const spread = (landscape: 'fjord' | 'forest') => {
    const world = new World({ ...defaults, landscape, season: 'summer' })
    const heights: number[] = []
    for (let tile = 0; tile < 30; tile++)
      for (const tree of section(world, tile)) heights.push(tree.height)
    heights.sort((a, b) => a - b)
    const at = (share: number) => heights[Math.floor(heights.length * share)] ?? 0
    return at(0.9) / at(0.1)
  }
  expect(landscapeProfiles.fjord.woodland?.young).toBeGreaterThan(0)
  expect(landscapeProfiles.forest.woodland?.young).toBeGreaterThan(0)
  expect(spread('fjord')).toBeGreaterThan(2.6)
  expect(spread('forest')).toBeGreaterThan(2)
})

test('fjord lifts only its spruce above the canopy, so broadleaf crowns never stand on bare stems', () => {
  const world = new World({ ...defaults, landscape: 'fjord', season: 'summer' })
  const tallest = { broad: 0, spruce: 0 }
  for (let tile = 0; tile < 30; tile++)
    for (const tree of section(world, tile)) {
      if (tree.variant === 4) tallest.spruce = Math.max(tallest.spruce, tree.height)
      if (tree.variant < 2) tallest.broad = Math.max(tallest.broad, tree.height)
    }
  expect(tallest.spruce).toBeGreaterThan(tallest.broad * 1.15)
})

test('forest understory under the canopy fades out with distance instead of stopping at a line', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  const [from, to] = landscapeProfiles.forest.woodland?.underFade ?? [0, 0]
  expect(to).toBeGreaterThan(from)
  const bands = [
    [12, from],
    [from, (from + to) / 2],
    [(from + to) / 2, to],
    [to + 10, to + 70],
  ] as const
  const counts = bands.map(() => 0)
  for (let s = 0; s < 6000; s += 120) {
    const x = world.road(s + 60).x
    for (const shrub of woodlandUnderstory(world, x - 150, s, 300, 120)) {
      const away = Math.abs(shrub.x - world.road(shrub.s).x)
      bands.forEach(([near, far], index) => {
        if (away >= near && away < far) counts[index] = (counts[index] ?? 0) + 1 / (far - near)
      })
    }
  }
  const [close = 0, early = 0, late = 0, beyond = 0] = counts
  expect(early).toBeLessThan(close)
  expect(early).toBeGreaterThan(close * 0.5)
  expect(late).toBeLessThan(early * 0.7)
  expect(late).toBeGreaterThan(beyond)
  expect(beyond).toBeLessThan(close * 0.15)
})

test('the ragged edge of a wood is only left out where it cannot matter', () => {
  const { edge, rag, settled } = standLayout
  expect(settled).toBeGreaterThan(edge + rag.depth)
  const seed = defaults.seed
  const threshold = landscapeProfiles.forest.woodland?.threshold ?? 0
  let left = 0
  for (let index = 0; index < 40000; index++) {
    const x = (index % 200) * 9.7 - 970
    const s = Math.floor(index / 200) * 11.3
    const reach = woodlandDensity(x, s, seed) - threshold
    const ragged = reach + standEdge(x, s, seed)
    if (Math.abs(reach) > settled) left++
    expect(woodlandCoverage(x, s, seed, 'forest')).toBe(
      smoothStep(clamp((ragged + edge) / (edge * 2), 0, 1)),
    )
  }
  expect(left).toBeGreaterThan(10000)
})
