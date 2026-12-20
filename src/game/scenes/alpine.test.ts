import { afterEach, expect, test } from 'bun:test'
import { boulderLayout, planFlora, planPlants } from '../boulders'
import { roadCoordinates } from '../road'
import { defaults, random, type Season, World } from '../world'
import { alpine } from './alpine'
import type { Scene } from './scene'

const scene: Scene = alpine
const landform = scene.landform

afterEach(() => {
  if (landform) scene.landform = landform
})

function planted(season: Season, tiles = 100) {
  const world = new World({ ...defaults, landscape: 'alpine', season })
  const list = []
  for (let tile = 0; tile < tiles; tile++) list.push(...planFlora(world, tile * 120, 120, tile))
  return { world, list }
}

test('the massif leaves the road corridor alone and lifts the far country into snow peaks', () => {
  const shaped = new World({ ...defaults, landscape: 'alpine', seed: 99 })
  const spots: [number, number][] = []
  for (let s = 200; s < 12000; s += 130)
    for (const across of [-1400, -900, -500, -250, -100, -40, -8, 0, 12, 60, 105, 300, 700, 1200])
      spots.push([shaped.road(s).x + across, s])
  const after = spots.map(([x, s]) => shaped.height(x, s))
  delete scene.landform
  const plain = new World({ ...defaults, landscape: 'alpine', seed: 99 })
  let raised = 0
  let summit = 0
  let plainSummit = 0
  for (const [index, [x, s]] of spots.entries()) {
    const before = plain.height(x, s)
    const height = after[index] ?? Number.NaN
    expect(height).toBeGreaterThanOrEqual(before - 1e-9)
    if (Math.abs(roadCoordinates(plain, x, s).distance) < 105) expect(height).toBe(before)
    else if (height > before + 60) raised++
    summit = Math.max(summit, height)
    plainSummit = Math.max(plainSummit, before)
  }
  expect(raised).toBeGreaterThan(40)
  expect(summit).toBeGreaterThan(plainSummit + 80)
  expect(summit).toBeGreaterThan((scene.snowLine ?? 0) + 200)
})

test('nothing solid stands within seven metres of the centre line and low kinds state their rise', () => {
  for (const group of scene.flora) {
    const nearest = group.band?.[0] ?? boulderLayout.plantNearest
    for (const name of group.kinds) {
      const kind = scene.kinds[name]
      if (!kind?.solid) continue
      expect(nearest - kind.size[1] * kind.solid).toBeGreaterThanOrEqual(7)
    }
  }
  for (const kind of Object.values(scene.kinds)) if (kind.rock) expect(kind.rise).toBeGreaterThan(0)
})

test('the meadow flowers in summer, fades in autumn and lies under snow in winter', () => {
  const kinds = (season: Season) => new Set(planted(season).list.map((plant) => plant.kind))
  const summer = kinds('summer')
  const autumn = kinds('autumn')
  const winter = kinds('winter')
  for (const name of ['meadowGold', 'meadowViolet', 'sprigGold', 'sprigViolet', 'alpenroseBloom'])
    expect(summer).toContain(name)
  for (const name of ['barn', 'chalet', 'church', 'arve']) expect(summer).toContain(name)
  for (const season of [summer, autumn, winter]) expect(season).toContain('alpenroseGreen')
  expect(summer).toContain('smallBush')
  expect(winter).not.toContain('smallBush')
  expect(autumn).toContain('meadowViolet')
  expect(autumn).not.toContain('meadowGold')
  expect(autumn).not.toContain('alpenroseBloom')
  for (const name of ['barn', 'chalet', 'arve', 'crag']) expect(winter).toContain(name)
  for (const name of ['meadowGold', 'meadowViolet', 'sprigGold', 'sprigViolet', 'alpenroseBloom'])
    expect(winter).not.toContain(name)
})

test('farms, chalets and churches stand in the same places in every season', () => {
  const sites = (season: Season) =>
    planted(season)
      .list.filter((plant) => ['barn', 'chalet', 'church'].includes(plant.kind))
      .map((plant) => `${plant.kind} ${plant.x.toFixed(2)} ${plant.s.toFixed(2)}`)
  const summer = sites('summer')
  expect(summer.some((site) => site.startsWith('church'))).toBe(true)
  expect(sites('autumn')).toEqual(summer)
  expect(sites('winter')).toEqual(summer)
})

test('rising banks beside the road carry shrubs, stone pines and boulders', () => {
  const world = new World({ ...defaults, landscape: 'alpine', season: 'summer' })
  const bank = scene.flora.find((group) => group.climb !== undefined)
  expect(bank).toBeDefined()
  let banks = 0
  let dressed = 0
  for (let tile = 10; tile < 70; tile++) {
    const list = planFlora(world, tile * 120, 120, tile)
    for (let s = tile * 120; s < tile * 120 + 120; s += 10)
      for (const side of [-1, 1]) {
        const road = world.road(s)
        const reach = world.roadway.halfWidth + 12
        const x = road.x + side * reach * Math.cos(road.yaw)
        const surface = world.surface(x, s)
        if (Math.hypot(surface.slopeX, surface.slopeS) < (bank?.climb ?? 0) * 1.5) continue
        banks++
        if (
          list.some(
            (plant) =>
              Math.abs(plant.s - s) < 6 &&
              Math.abs(roadCoordinates(world, plant.x, plant.s).distance) < 34 &&
              Math.sign(roadCoordinates(world, plant.x, plant.s).distance) === side &&
              plant.size >= 1.3,
          )
        )
          dressed++
      }
  }
  expect(banks).toBeGreaterThan(50)
  expect(dressed / banks).toBeGreaterThan(0.6)
})

test('bank flora keeps stone pines above the tree line and every bank rock collides', () => {
  for (const group of scene.flora.filter((entry) => entry.climb !== undefined)) {
    if (group.kinds.includes('arve')) expect(group.altitude?.[0]).toBeGreaterThanOrEqual(110)
    expect(group.slope).toBeLessThanOrEqual(0.75)
    for (const name of group.kinds) {
      const kind = scene.kinds[name]
      if (kind?.rock) expect(kind.solid).toBeGreaterThan(0)
    }
  }
})

test('bank shrubs grow in clumps with the odd single plant instead of an even scatter', () => {
  const world = new World({ ...defaults, landscape: 'alpine', season: 'summer' })
  const group = scene.flora.find((entry) => entry.clumped && !entry.altitude)
  expect(group).toBeDefined()
  if (!group) return
  let clumped = 0
  let single = 0
  let total = 0
  for (let tile = 0; tile < 60; tile++) {
    const list = planPlants(world, tile * 120, 120, random(tile * 53 + 1), group)
    for (const plant of list) {
      const near = list.filter(
        (other) => other !== plant && Math.hypot(other.x - plant.x, other.s - plant.s) < 3.5,
      ).length
      total++
      if (near >= 1) clumped++
      if (near === 0) single++
    }
  }
  expect(total).toBeGreaterThan(500)
  expect(clumped / total).toBeGreaterThan(0.75)
  expect(single / total).toBeGreaterThan(0.02)
})

test('bank shrubs and stone pines keep off level ground', () => {
  const world = new World({ ...defaults, landscape: 'alpine', season: 'summer' })
  for (const group of scene.flora.filter((entry) => entry.climb !== undefined))
    for (let tile = 0; tile < 40; tile++)
      for (const plant of planPlants(world, tile * 120, 120, random(tile * 31 + 7), group)) {
        const surface = world.surface(plant.x, plant.s)
        expect(Math.hypot(surface.slopeX, surface.slopeS)).toBeGreaterThanOrEqual(group.climb ?? 0)
      }
})

test('meadow flowers keep to gentle ground so no patch hangs over a slope', () => {
  const { world, list } = planted('summer')
  for (const plant of list)
    if (/^(meadow|sprig)/.test(plant.kind)) {
      const surface = world.surface(plant.x, plant.s)
      expect(Math.hypot(surface.slopeX, surface.slopeS) * plant.size).toBeLessThanOrEqual(0.6)
    }
})

test('the meadow mix changes with altitude and buildings keep to gentle low ground', () => {
  const { world, list } = planted('summer', 200)
  const heights = (name: string) =>
    list.filter((plant) => plant.kind === name).map((plant) => world.surface(plant.x, plant.s))
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  const gold = mean(heights('meadowGold').map((surface) => surface.height))
  const violet = mean(heights('meadowViolet').map((surface) => surface.height))
  expect(violet).toBeGreaterThan(gold + 4)
  for (const surface of heights('arve')) expect(surface.height).toBeGreaterThanOrEqual(110)
  for (const name of ['barn', 'chalet', 'church']) {
    const sites = heights(name)
    expect(sites.length).toBeGreaterThan(6)
    for (const surface of sites) {
      expect(Math.hypot(surface.slopeX, surface.slopeS)).toBeLessThanOrEqual(0.12)
      expect(surface.height).toBeLessThanOrEqual(150)
    }
  }
})

test('spruce stays green all year and larch drops its needles for winter', () => {
  expect(scene.trees?.conifer?.leafed).toBeDefined()
  expect(scene.trees?.conifer?.bare).toBeUndefined()
  expect(scene.trees?.slender?.bare).toBeDefined()
})
