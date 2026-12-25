import { expect, test } from 'bun:test'
import * as THREE from 'three'
import {
  type Boulder,
  Boulders,
  boulderLayout,
  farFloraSites,
  floraSites,
  floraSteps,
  planBoulders,
  planFarFlora,
  planFlora,
  planPlants,
  plantLook,
  plantSolids,
  seasonKinds,
  shadePlant,
  stoneSeat,
  thicketLayout,
} from './boulders'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { roadCoordinates } from './road'
import type { RoadsideKind } from './scenes/scene'
import { woodlandCoverage } from './woodland'
import { defaults, random, shoreHeight, World } from './world'

test('boulders are scattered beside the road, never on it or in water, the same way every time', () => {
  for (const landscape of landscapeIds) {
    const world = new World({ ...defaults, landscape })
    let placed = 0
    for (let tile = 0; tile < 30; tile++) {
      const list = planBoulders(world, tile * 120, 120, random(tile * 613 + 5))
      const again = planBoulders(world, tile * 120, 120, random(tile * 613 + 5))
      expect(again).toEqual(list)
      expect(list.length).toBeLessThanOrEqual(landscapeProfiles[landscape].rocks.count * 3)
      for (const boulder of list) {
        placed++
        const offset = Math.abs(roadCoordinates(world, boulder.x, boulder.s).distance)
        expect(offset).toBeGreaterThan(boulderLayout.nearest - 1.5)
        expect(world.height(boulder.x, boulder.s)).toBeGreaterThanOrEqual(shoreHeight + 0.3)
        expect(boulder.radius).toBeGreaterThan(0.15)
        expect(boulder.radius).toBeLessThan(1.6)
      }
    }
    expect(placed).toBeGreaterThan(landscapeProfiles[landscape].rocks.count * 10)
  }
})

test('each landscape plants only its own plants, beside the road and out of the water', () => {
  for (const landscape of landscapeIds) {
    const world = new World({ ...defaults, landscape })
    const group = landscapeProfiles[landscape].flora[0]
    let planted = 0
    for (let tile = 0; tile < 30; tile++) {
      const list = planPlants(world, tile * 120, 120, random(tile * 389 + 11))
      expect(list.length).toBeLessThanOrEqual(group?.count ?? 0)
      for (const plant of list) {
        planted++
        expect(group?.kinds).toContain(plant.kind)
        expect(Math.abs(roadCoordinates(world, plant.x, plant.s).distance)).toBeGreaterThan(
          boulderLayout.plantNearest - 1.5,
        )
        expect(world.height(plant.x, plant.s)).toBeGreaterThanOrEqual(shoreHeight + 0.3)
        expect(plant.radius).toBeLessThan(0.7)
      }
    }
    expect(planted).toBeGreaterThan((group?.count ?? 0) * 10)
  }
})

test('shrubs, bushes and leafy plants can be driven through and every landscape has its own', () => {
  const soft = ['shrub', 'wideShrub', 'bush', 'smallBush', 'scrub', 'calathea']
  const added = new Map<string, RoadsideKind>()
  for (const landscape of landscapeIds)
    for (const name of soft) {
      const kind: RoadsideKind | undefined = landscapeProfiles[landscape].kinds[name]
      if (kind) added.set(name, kind)
    }
  expect(added.size).toBe(6)
  for (const plant of added.values()) {
    expect(plant.rock ?? false).toBe(false)
    expect(plant.solid).toBe(0)
    expect(plant.size[1]).toBeLessThanOrEqual(3)
  }
  const planted = (landscape: (typeof landscapeIds)[number]) =>
    landscapeProfiles[landscape].flora[0]?.kinds ?? []
  for (const landscape of landscapeIds) {
    const kinds: Record<string, RoadsideKind> = landscapeProfiles[landscape].kinds
    expect(new Set(planted(landscape)).size).toBeGreaterThanOrEqual(3)
    expect(planted(landscape).some((kind) => soft.includes(kind))).toBe(true)
    for (const kind of planted(landscape)) expect(kinds[kind]).toBeDefined()
  }
  expect(planted('desert')).toContain('scrub')
  expect(planted('jungle')).toContain('pachira')
  expect(landscapeProfiles.jungle.kinds.pachira?.solid).toBeGreaterThan(0)
  expect(planted('forest')).not.toContain('scrub')
})

test('leafy shrubs and bushes are left out in winter while other plants stay', () => {
  for (const landscape of ['highlands', 'forest', 'fjord'] as const) {
    const summer = new World({ ...defaults, landscape })
    const winter = new World({ ...defaults, landscape, season: 'winter' })
    const kinds: Record<string, RoadsideKind> = landscapeProfiles[landscape].kinds
    let leafy = 0
    let kept = 0
    for (let tile = 0; tile < 40; tile++) {
      for (const plant of planPlants(summer, tile * 120, 120, random(tile * 389 + 11)))
        if (kinds[plant.kind]?.leafy) leafy++
      for (const plant of planPlants(winter, tile * 120, 120, random(tile * 389 + 11))) {
        expect(kinds[plant.kind]?.leafy ?? false).toBe(false)
        kept++
      }
    }
    expect(leafy).toBeGreaterThan(10)
    expect(kept).toBeGreaterThan(10)
  }
})

test('most plants stand close to the road edge where they can be seen', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  let near = 0
  let total = 0
  for (let tile = 0; tile < 60; tile++)
    for (const plant of planPlants(world, tile * 120, 120, random(tile * 389 + 11))) {
      total++
      if (Math.abs(roadCoordinates(world, plant.x, plant.s).distance) < 16 + world.roadway.widening)
        near++
    }
  expect(total).toBeGreaterThan(300)
  expect(near / total).toBeGreaterThan(0.6)
})

test('plants are toned below their painted brightness and darken toward the ground', () => {
  expect(plantLook.level).toBeLessThan(1)
  expect(plantLook.keep).toBeLessThan(1)
  expect(plantLook.root).toBeLessThan(0.7)
  expect(plantLook.crown).toBeGreaterThan(0.2)
  expect(plantLook.cast).toBeGreaterThan(0.05)
  expect(plantLook.cast).toBeLessThan(0.3)
})

test('turning roadside rocks off leaves no rock to draw or hit while plants and stumps stay', () => {
  expect(defaults.rocks).toBe(true)
  for (const landscape of landscapeIds) {
    const stony = new World({ ...defaults, landscape })
    const cleared = new World({ ...defaults, landscape, rocks: false })
    const { kinds, rocks: scattered } = landscapeProfiles[landscape]
    const sturdy = Object.keys(kinds).find((name) => !kinds[name]?.rock) ?? ''
    const rocky = {
      kinds: [scattered.small[0], sturdy, scattered.large, scattered.small[1]],
      count: 8,
    }
    let standing = 0
    let rocks = 0
    for (let tile = 0; tile < 30; tile++) {
      rocks += planBoulders(stony, tile * 120, 120, random(tile * 613 + 5)).length
      expect(planBoulders(cleared, tile * 120, 120, random(tile * 613 + 5))).toEqual([])
      const kept = planFlora(cleared, tile * 120, 120, tile)
      expect(kept).toEqual(
        planFlora(stony, tile * 120, 120, tile).filter((plant) => !kinds[plant.kind]?.rock),
      )
      const mixed = planPlants(cleared, tile * 120, 120, random(tile), rocky)
      for (const plant of mixed) expect(plant.kind).toBe(sturdy)
      standing += mixed.length
      for (const plant of planPlants(stony, tile * 120, 120, random(tile), rocky))
        if (kinds[plant.kind]?.rock) rocks++
    }
    expect(rocks).toBeGreaterThan(60)
    expect(standing).toBeGreaterThan(30)
  }
})

test('roadside planting stays in place when the season changes and only soft plants come and go', () => {
  const seasons = ['summer', 'autumn', 'winter'] as const
  const spot = (plant: Boulder) => `${plant.x} ${plant.s} ${plant.yaw} ${plant.size}`
  for (const landscape of landscapeIds) {
    const worlds = seasons.map((season) => new World({ ...defaults, landscape, season }))
    const [summer] = worlds
    if (!summer) throw new Error('A summer world')
    const { flora, kinds } = landscapeProfiles[landscape]
    for (const kind of Object.values(kinds)) if (kind.leafy) expect(kind.solid).toBe(0)
    for (const group of flora)
      if (group.seasons) for (const name of group.kinds) expect(kinds[name]?.solid).toBe(0)
    const owners = new Map<string, number>()
    let planted = 0
    for (let tile = 0; tile < 16; tile++) {
      const near = floraSites(summer, tile * 120, 120, tile)
      const far = farFloraSites(summer, -768, tile * 256, 1536, 256, 0)
      const sites = new Set([...near, ...far].map(spot))
      for (const world of worlds) {
        expect(floraSites(world, tile * 120, 120, tile)).toEqual(near)
        expect(farFloraSites(world, -768, tile * 256, 1536, 256, 0)).toEqual(far)
        for (const plant of [
          ...planFlora(world, tile * 120, 120, tile),
          ...planFarFlora(world, -768, tile * 256, 1536, 256, 0),
        ]) {
          expect(sites).toContain(spot(plant))
          const at = `${plant.x} ${plant.s}`
          owners.set(at, (owners.get(at) ?? 0) + 1)
          planted++
        }
      }
    }
    expect(planted).toBeGreaterThan(100)
    expect([...owners.values()].filter((count) => count > 1).length).toBeGreaterThan(30)
  }
})

test('a forest floor fills with ferns and deadwood under the trees and stays bare in the open', () => {
  const world = new World({ ...defaults, landscape: 'forest', seed: 42 })
  const group = landscapeProfiles.forest.flora.find((entry) => entry.woodland !== undefined)
  expect(group).toBeDefined()
  if (!group?.woodland) return
  let under = 0
  for (let tile = 0; tile < 40; tile++)
    for (const plant of planPlants(world, tile * 120, 120, random(tile * 389 + 11), group)) {
      under++
      expect(woodlandCoverage(plant.x, plant.s, 42, 'forest')).toBeGreaterThanOrEqual(
        group.woodland,
      )
      const away = Math.abs(roadCoordinates(world, plant.x, plant.s).distance)
      expect(away).toBeGreaterThan((group.band?.[0] ?? 0) - 1)
    }
  expect(under / 40).toBeGreaterThan(300)
  const sparse = new World({ ...defaults, landscape: 'forest', seed: 42, quality: 'low' })
  let thinned = 0
  for (let tile = 0; tile < 40; tile++)
    thinned += planPlants(sparse, tile * 120, 120, random(tile * 389 + 11), group).length
  expect(thinned).toBeLessThan(under * boulderLayout.lowUnderstorey * 1.2)
  expect(thinned).toBeGreaterThan(under * boulderLayout.lowUnderstorey * 0.8)
})

test('each season downloads every roadside model it can place and skips the snow or summer ones it cannot', () => {
  for (const landscape of landscapeIds)
    for (const season of ['summer', 'autumn', 'winter'] as const) {
      const scene = landscapeProfiles[landscape]
      const fetched = new Set(seasonKinds(scene.kinds, season))
      const named = [
        ...scene.flora
          .filter((group) => !group.seasons || group.seasons.includes(season))
          .flatMap((group) => group.kinds),
        scene.rocks.large,
        ...scene.rocks.small,
        ...(scene.cutting ?? []),
      ]
      for (const name of named) {
        const spec = scene.kinds[scene.kinds[name]?.looks?.[season] ?? name]
        if (!spec || (season === 'winter' && spec.leafy)) continue
        expect(fetched.has(spec)).toBe(true)
      }
    }
  const highlands = landscapeProfiles.highlands.kinds
  const files = (season: 'summer' | 'winter') =>
    seasonKinds(highlands, season).map((kind) => kind.url.split('/').pop())
  expect(files('summer')).not.toContain(highlands.snowyHag?.url.split('/').pop())
  expect(files('winter')).toContain(highlands.snowyHag?.url.split('/').pop())
})

test('foliage cards turn their normals toward the sky so leaves seen from behind stay lit', () => {
  const material = new THREE.MeshStandardMaterial()
  shadePlant(material, 0, 1)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const begin = shader.fragmentShader.indexOf('#include <normal_fragment_begin>')
  const gate = shader.fragmentShader.indexOf('#ifdef USE_ALPHATEST', begin)
  const mirror = shader.fragmentShader.indexOf(
    'normal -= 2.0 * min(dot(normal, plantSky), 0.0) * plantSky;',
  )
  const lean = shader.fragmentShader.indexOf(
    `normal = normalize(normal + plantSky * ${plantLook.skyward.toFixed(2)});`,
  )
  const maps = shader.fragmentShader.indexOf('#include <normal_fragment_maps>')
  expect(begin).toBeGreaterThan(0)
  expect(gate).toBeGreaterThan(begin)
  expect(mirror).toBeGreaterThan(gate)
  expect(lean).toBeGreaterThan(mirror)
  expect(maps).toBeGreaterThan(lean)
  expect(plantLook.skyward).toBeGreaterThan(0)
  expect(plantLook.skyward).toBeLessThan(1)
})

test('the forest floor grows thicker in light gaps and thinner in deep shade', () => {
  const world = new World({ ...defaults, landscape: 'forest', seed: 42 })
  const group = landscapeProfiles.forest.flora.find((entry) => entry.light !== undefined)
  expect(group).toBeDefined()
  if (!group?.woodland) return
  const openness = (x: number, s: number) => 1 - woodlandCoverage(x, s, 42, 'forest', true)
  let planted = 0
  let plantedOpen = 0
  for (let tile = 0; tile < 40; tile++)
    for (const plant of planPlants(world, tile * 120, 120, random(tile * 389 + 11), group)) {
      planted++
      plantedOpen += openness(plant.x, plant.s)
    }
  const rng = random(907)
  let sampled = 0
  let sampledOpen = 0
  for (let tile = 0; tile < 40; tile++)
    for (let index = 0; index < 400; index++) {
      const s = tile * 120 + rng() * 120
      const side = rng() < 0.5 ? -1 : 1
      const [near = 0, far = 0] = group.band ?? []
      const x = world.road(s).x + side * (near + rng() * (far - near))
      if (woodlandCoverage(x, s, 42, 'forest') < group.woodland) continue
      sampled++
      sampledOpen += openness(x, s)
    }
  expect(planted).toBeGreaterThan(0)
  expect(plantedOpen / planted).toBeGreaterThan((sampledOpen / sampled) * 1.05)
})

test('a fallen log blocks the car along its whole length, while standing plants keep one solid', () => {
  const world = new World({ ...defaults, landscape: 'forest', seed: 42 })
  const logs = Array.from({ length: 40 }, (_, tile) =>
    planFlora(world, tile * 120, 120, tile).filter((plant) => plant.kind === 'nurseLog'),
  ).flat()
  expect(logs.length).toBeGreaterThan(10)
  for (const log of logs) {
    const solids = plantSolids('forest', log)
    expect(solids.length).toBeGreaterThan(1)
    for (const end of [-1, 1]) {
      const tip = {
        x: log.x + Math.cos(log.yaw) * end * log.size * 0.48,
        s: log.s + Math.sin(log.yaw) * end * log.size * 0.48,
      }
      expect(
        solids.some((solid) => Math.hypot(solid.x - tip.x, solid.s - tip.s) < solid.radius),
      ).toBe(true)
    }
    for (const [index, solid] of solids.entries()) {
      const next = solids[index + 1]
      if (next)
        expect(Math.hypot(next.x - solid.x, next.s - solid.s)).toBeLessThan(solid.radius * 1.5)
    }
    const away = Math.min(
      ...solids.map(
        (solid) => Math.abs(roadCoordinates(world, solid.x, solid.s).distance) - solid.radius,
      ),
    )
    expect(away).toBeGreaterThan(world.roadway.halfWidth + 1)
  }
  const stump = planFlora(world, 0, 1200, 3).find((plant) => plant.kind === 'stump')
  if (stump)
    expect(plantSolids('forest', stump)).toEqual([{ x: stump.x, s: stump.s, radius: stump.radius }])
})

test('a section is planted a few plants at a time, so no picture waits for all of them', () => {
  for (const landscape of landscapeIds) {
    const world = new World({ ...defaults, landscape, seed: 4417 })
    let asked = 0
    const surface = world.surface.bind(world)
    world.surface = (x, s) => {
      asked++
      return surface(x, s)
    }
    for (const tile of [3, 40, 101]) {
      const steps = floraSteps(world, tile * 120, 120, tile)
      let most = 0
      let pauses = 0
      let step = steps.next()
      for (; !step.done; step = steps.next()) {
        most = Math.max(most, asked)
        asked = 0
        pauses++
      }
      asked = 0
      expect(step.value).toEqual(planFlora(world, tile * 120, 120, tile))
      expect(pauses).toBeGreaterThanOrEqual(landscapeProfiles[landscape].flora.length)
      expect(most).toBeLessThanOrEqual(boulderLayout.batch * thicketLayout.most)
      asked = 0
    }
  }
})

test('plants lean with the ground under them and stones sit level on it', () => {
  const ground = (x: number, s: number) => 5 + x * 0.2 - s * 0.1
  const kinds = Object.entries(landscapeProfiles.forest.kinds)
  const at = { x: 10, s: 20, yaw: 0, size: 1, radius: 0, rise: 0 }
  const plant = kinds.find(([, kind]) => !kind.rock)?.[0] ?? ''
  const stone = kinds.find(([, kind]) => kind.rock)?.[0] ?? ''
  const seat = stoneSeat({ ...at, kind: plant }, 'forest', ground)
  expect(seat.ground).toBeCloseTo(5, 9)
  expect(seat.slope?.x).toBeCloseTo(0.2, 9)
  expect(seat.slope?.s).toBeCloseTo(-0.1, 9)
  expect(stoneSeat({ ...at, kind: stone }, 'forest', ground)).toMatchObject({
    ground: seat.ground,
    slope: null,
  })
})

test('leaves of roadside plants get soft edges with the trees and rocks keep hard ones', () => {
  const stones = new Boulders('fjord', 'summer')
  const leaf = new THREE.MeshStandardMaterial({ alphaTest: 0.5 })
  const stem = new THREE.MeshStandardMaterial()
  const rock = new THREE.MeshStandardMaterial({ alphaTest: 0.5 })
  const models = Reflect.get(stones, 'models') as Map<object, object>
  models.set({}, { rock: false, parts: [{ material: leaf }, { material: stem }] })
  models.set({}, { rock: true, parts: [{ material: rock }] })
  const { version } = leaf
  stones.coverEdges(true)
  stones.coverEdges(true)
  expect([leaf, stem, rock].map((material) => material.alphaToCoverage)).toEqual([
    true,
    false,
    false,
  ])
  expect(leaf.version).toBe(version + 1)
  stones.coverEdges(false)
  expect(leaf.alphaToCoverage).toBe(false)
})
