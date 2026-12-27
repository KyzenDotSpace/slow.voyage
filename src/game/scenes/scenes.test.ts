import { afterEach, expect, test } from 'bun:test'
import { aired, atmosphereProfile, phaseAir } from '../atmosphere'
import { boulderLayout, planBoulders, planFarFlora, planPlants } from '../boulders'
import { species } from '../creatures'
import { landmarkFootprints } from '../landmarks'
import { fieldTone, groundTones, landscapeIds, landscapeProfiles, seasonLook } from '../landscapes'
import { roadCoordinates, roadways } from '../road'
import { snowLies } from '../snow'
import { defaults, random, shoreHeight, World } from '../world'
import { type FloraGroup, type Scene, treeSlots } from './scene'

const colour = /^#[0-9a-f]{6}$/
const desert: Scene = landscapeProfiles.desert
const hooks = ['landform', 'air', 'seasons', 'trees'] as const
const stock = { ...desert, kinds: { ...desert.kinds }, flora: [...desert.flora] }
const seasons = ['summer', 'autumn', 'winter'] as const

function bare() {
  for (const key of hooks) delete desert[key]
}

afterEach(() => {
  bare()
  Object.assign(desert, stock, { kinds: { ...stock.kinds }, flora: [...stock.flora] })
})

test('the registry keeps the order that seeds landmarks, herds, garages and waterfalls', () => {
  expect(landscapeIds).toEqual([
    'highlands',
    'alpine',
    'desert',
    'forest',
    'canyon',
    'fjord',
    'jungle',
  ])
})

test.each(landscapeIds)('%s is a complete definition', (landscape) => {
  const scene: Scene = landscapeProfiles[landscape]
  expect(scene.title.length).toBeGreaterThan(3)
  expect(scene.subtitle.length).toBeGreaterThan(3)
  expect(scene.swatch).toStartWith('linear-gradient(')
  expect(scene.dust).toMatch(colour)
  expect(scene.grime).toMatch(colour)
  expect(scene.mud).toMatch(colour)
  expect(scene.road).toHaveLength(3)
  expect(scene.grass).toBeGreaterThan(0)
  expect(scene.herds.species.length).toBeGreaterThan(0)
  for (const animal of scene.herds.species) expect(species).toContain(animal)
  expect(scene.landmarks.length).toBeGreaterThan(0)
  for (const landmark of scene.landmarks) expect(landmarkFootprints[landmark]).toBeGreaterThan(0)
  expect(['temperate', 'hot', 'lush']).toContain(scene.sound.climate)
  expect(Object.keys(scene.kinds).length).toBeGreaterThanOrEqual(4)
  for (const kind of Object.values(scene.kinds)) {
    expect(kind.url.length).toBeGreaterThan(0)
    expect(kind.size[0]).toBeGreaterThan(0)
    expect(kind.size[1]).toBeGreaterThanOrEqual(kind.size[0])
    expect(kind.solid).toBeGreaterThanOrEqual(0)
    expect(kind.solid).toBeLessThan(1)
  }
  for (const tones of [
    scene.ground,
    ...Object.values(scene.seasons ?? {}).map((look) => look?.ground),
  ])
    for (const tone of Object.values(tones ?? {})) expect(tone).toMatch(colour)
  const slots: readonly string[] = treeSlots
  for (const slot of Object.keys(scene.trees ?? {})) expect(slots).toContain(slot)
})

test.each(landscapeIds)('%s names only roadside kinds it defines', (landscape) => {
  const scene: Scene = landscapeProfiles[landscape]
  expect(scene.rocks.count).toBeGreaterThan(0)
  for (const name of [scene.rocks.large, ...scene.rocks.small]) {
    expect(scene.kinds[name]?.rock).toBe(true)
    expect(scene.kinds[name]?.solid).toBeGreaterThan(0)
    expect(scene.kinds[name]?.rise).toBeGreaterThan(0)
  }
  expect(scene.flora.length).toBeGreaterThan(0)
  for (const group of scene.flora) {
    expect(group.count).toBeGreaterThan(0)
    expect(group.kinds.length).toBeGreaterThan(0)
    for (const name of group.kinds) expect(scene.kinds[name]).toBeDefined()
    for (const name of group.kinds)
      for (const look of Object.values(scene.kinds[name]?.looks ?? {}))
        expect(scene.kinds[look]).toBeDefined()
    const [nearest, farthest] = group.band ?? [
      boulderLayout.plantNearest,
      boulderLayout.plantFarthest,
    ]
    expect(nearest).toBeGreaterThan(roadways.narrow.halfWidth)
    expect(farthest).toBeGreaterThan(nearest)
  }
})

test.each(landscapeIds)('%s plans rocks and plants by the names of its own kinds', (landscape) => {
  const world = new World({ ...defaults, landscape })
  const scene: Scene = landscapeProfiles[landscape]
  const seen = new Set<string>()
  for (let tile = 0; tile < 40; tile++) {
    for (const rock of planBoulders(world, tile * 120, 120, random(tile * 613 + 5))) {
      seen.add(rock.kind)
      expect(scene.kinds[rock.kind]?.rock).toBe(true)
      expect(rock.radius).toBeCloseTo(rock.size * (scene.kinds[rock.kind]?.solid ?? 0), 9)
      expect(rock.rise).toBeCloseTo(rock.size * (scene.kinds[rock.kind]?.rise ?? Number.NaN), 9)
    }
    for (const plant of planPlants(world, tile * 120, 120, random(tile * 389 + 11))) {
      seen.add(plant.kind)
      const kind = scene.kinds[plant.kind]
      expect(kind).toBeDefined()
      expect(plant.size).toBeGreaterThanOrEqual(kind?.size[0] ?? 0)
      expect(plant.size).toBeLessThanOrEqual(kind?.size[1] ?? 0)
      expect(plant.rise).toBeCloseTo(plant.size * (kind?.rise ?? 0), 9)
    }
  }
  for (const name of [scene.rocks.large, ...scene.rocks.small]) expect(seen).toContain(name)
  for (const name of scene.flora[0]?.kinds ?? []) expect(seen).toContain(name)
})

test('a landscape can add a kind under its own name without touching the others', () => {
  desert.kinds.marker = { url: 'marker.glb', size: [2, 3], solid: 0.2, rise: 0.8 }
  const group: FloraGroup = { kinds: ['marker'], count: 4 }
  const world = new World({ ...defaults, landscape: 'desert' })
  const planted = planPlants(world, 0, 120, random(7), group)
  expect(planted.length).toBeGreaterThan(0)
  for (const plant of planted) {
    expect(plant.kind).toBe('marker')
    expect(plant.radius).toBeCloseTo(plant.size * 0.2, 9)
    expect(plant.rise).toBeCloseTo(plant.size * 0.8, 9)
  }
  expect(landscapeProfiles.canyon.kinds.marker).toBeUndefined()
  expect(planPlants(world, 0, 120, random(7), { kinds: ['missing'], count: 4 })).toEqual([])
})

test('a kind can take another kind’s look for a season in the same place', () => {
  desert.kinds.marker = { url: 'marker.glb', size: [2, 3], solid: 0.2, looks: { winter: 'snowy' } }
  desert.kinds.snowy = { url: 'snowy.glb', size: [1, 1], solid: 0.1, rise: 0.5 }
  const group: FloraGroup = { kinds: ['marker'], count: 6 }
  const summer = planPlants(
    new World({ ...defaults, landscape: 'desert' }),
    0,
    120,
    random(7),
    group,
  )
  const winter = planPlants(
    new World({ ...defaults, landscape: 'desert', season: 'winter' }),
    0,
    120,
    random(7),
    group,
  )
  expect(summer.length).toBeGreaterThan(0)
  expect(winter.length).toBe(summer.length)
  for (const [index, plant] of winter.entries()) {
    const was = summer[index]
    expect(plant.kind).toBe('snowy')
    expect(was?.kind).toBe('marker')
    expect([plant.x, plant.s, plant.yaw, plant.size]).toEqual([
      was?.x ?? 0,
      was?.s ?? 0,
      was?.yaw ?? 0,
      was?.size ?? 0,
    ])
    expect(plant.radius).toBeCloseTo(plant.size * 0.1, 9)
    expect(plant.rise).toBeCloseTo(plant.size * 0.5, 9)
  }
})

test('a flora group keeps to its band, slope, altitude and seasons', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  const group: FloraGroup = {
    kinds: ['stump'],
    count: 12,
    band: [14, 30],
    bias: 1,
    slope: 0.25,
    altitude: [60, 140],
    seasons: ['summer', 'autumn'],
  }
  let planted = 0
  for (let tile = 0; tile < 60; tile++)
    for (const plant of planPlants(world, tile * 120, 120, random(tile * 389 + 11), group)) {
      planted++
      const surface = world.surface(plant.x, plant.s)
      const offset = Math.abs(roadCoordinates(world, plant.x, plant.s).distance)
      expect(offset).toBeGreaterThan(12 + world.roadway.widening)
      expect(offset).toBeLessThan(31 + world.roadway.widening)
      expect(Math.hypot(surface.slopeX, surface.slopeS)).toBeLessThanOrEqual(0.25)
      expect(surface.height).toBeGreaterThanOrEqual(60)
      expect(surface.height).toBeLessThanOrEqual(140)
    }
  expect(planted).toBeGreaterThan(40)
  const winter = new World({ ...defaults, landscape: 'alpine', season: 'winter' })
  expect(planPlants(winter, 0, 120, random(11), group)).toEqual([])
})

test('no landscape scatters model plants beyond the road tiles unless a group asks for it', () => {
  for (const landscape of landscapeIds) {
    const scene: Scene = landscapeProfiles[landscape]
    const asked = new Set(scene.flora.flatMap((group) => (group.far ? group.kinds : [])))
    const world = new World({ ...defaults, landscape })
    const far = planFarFlora(world, -512, 0, 1024, 1024, 0)
    if (!asked.size) expect(far).toEqual([])
    for (const plant of far) expect(asked).toContain(plant.kind)
  }
})

test('far flora stands beyond its roadside band, the same every time and thinner with distance', () => {
  bare()
  desert.flora = [
    { kinds: ['quiver', 'scrub'], count: 7, slope: 0.4, far: { share: 0.5, levels: 2 } },
  ]
  const world = new World({ ...defaults, landscape: 'desert' })
  const near = planFarFlora(world, -512, 0, 1024, 1024, 0)
  expect(planFarFlora(world, -512, 0, 1024, 1024, 0)).toEqual(near)
  expect(near.length).toBeGreaterThan(150)
  for (const plant of near) {
    expect(Math.abs(plant.x - world.road(plant.s).x)).toBeGreaterThanOrEqual(
      boulderLayout.plantFarthest + world.roadway.widening,
    )
    expect(plant.ground).toBeGreaterThanOrEqual(shoreHeight + 0.3)
    expect(desert.kinds[plant.kind]).toBeDefined()
    const surface = world.surface(plant.x, plant.s)
    expect(Math.hypot(surface.slopeX, surface.slopeS)).toBeLessThanOrEqual(0.4)
  }
  const middle = planFarFlora(world, -512, 0, 1024, 1024, 1)
  expect(middle.length).toBeGreaterThan(20)
  expect(middle.length).toBeLessThan(near.length * 0.6)
  const planted = near.map(({ ring, ...plant }) => plant)
  for (const plant of middle) expect(planted).toContainEqual(plant)
  expect(near.some((plant) => plant.ring)).toBe(true)
  expect(middle.every((plant) => !plant.ring)).toBe(true)
  expect(planFarFlora(world, -512, 0, 1024, 1024, 2)).toEqual([])
  const halves = [
    ...planFarFlora(world, -512, 0, 512, 1024, 0),
    ...planFarFlora(world, 0, 0, 512, 1024, 0),
  ]
  expect(halves.length).toBe(near.length)
})

test('a landform reshapes the country and leaves the road and its verge alone', () => {
  bare()
  const plain = new World({ ...defaults, landscape: 'desert' })
  const before: number[] = []
  const spots: [number, number][] = []
  for (let s = 200; s < 4000; s += 170)
    for (const across of [-400, -120, -30, -8, 0, 5, 26, 90, 350]) {
      spots.push([plain.road(s).x + across, s])
      before.push(plain.height(plain.road(s).x + across, s))
    }
  desert.landform = (relief, x, s, distance) =>
    relief + (Math.abs(distance) > 150 && Math.sin(x / 90) * Math.cos(s / 140) > 0.15 ? 45 : 0)
  const shaped = new World({ ...defaults, landscape: 'desert' })
  let raised = 0
  for (const [index, [x, s]] of spots.entries()) {
    const height = shaped.height(x, s)
    expect(shaped.height(x, s)).toBe(height)
    const offset = Math.abs(roadCoordinates(shaped, x, s).distance)
    if (offset < 100) expect(height).toBe(before[index] ?? Number.NaN)
    else if (height > (before[index] ?? 0) + 20) raised++
  }
  expect(raised).toBeGreaterThan(5)
  for (let s = 0; s < 4000; s += 50) expect(shaped.road(s)).toEqual(plain.road(s))
})

test('every landscape leaves the weather and daylight as they were until it sets its own air', () => {
  for (const landscape of landscapeIds) {
    const { air } = landscapeProfiles[landscape] as Scene
    for (const daylight of ['dawn', 'day', 'sunset', 'night'] as const)
      for (const weather of ['clear', 'rain', 'fog'] as const)
        expect(atmosphereProfile({ ...defaults, landscape, daylight, weather })).toEqual(
          aired(
            atmosphereProfile({ season: 'summer', daylight, weather }),
            phaseAir(air, daylight),
          ),
        )
  }
})

test('air thickens and tints the atmosphere on top of weather and daylight', () => {
  bare()
  const clear = atmosphereProfile({ ...defaults, landscape: 'desert' })
  expect(aired(clear, undefined)).toBe(clear)
  desert.air = { fog: 1.5, haze: '#ffe2b8', sun: '#ffe9cc', sunlight: 1.1, ambient: 0.9 }
  for (const weather of ['clear', 'fog'] as const) {
    const plain = atmosphereProfile({
      season: defaults.season,
      daylight: defaults.daylight,
      weather,
    })
    const dusty = atmosphereProfile({ ...defaults, landscape: 'desert', weather })
    expect(dusty.fog).toBeCloseTo(plain.fog * 1.5, 9)
    expect(dusty.sunlight).toBeCloseTo(plain.sunlight * 1.1, 9)
    expect(dusty.ambient).toBeCloseTo(plain.ambient * 0.9, 9)
    expect(dusty.fill).toBeCloseTo(plain.fill * 0.9, 9)
    expect(dusty.horizon).not.toBe(plain.horizon)
    expect(dusty.skyFill).not.toBe(plain.skyFill)
    expect(dusty.sky).toBe(plain.sky)
    expect(dusty.water).toBe(plain.water)
  }
  const cycling = atmosphereProfile({ ...defaults, landscape: 'desert', daylight: 'cycle' }, 300)
  const stock = atmosphereProfile({ season: 'summer', weather: 'clear', daylight: 'cycle' }, 300)
  expect(cycling.fog).toBeCloseTo(stock.fog * 1.5, 9)
})

test('a landscape without its own palette leaves the ground and field to the season', () => {
  for (const landscape of landscapeIds) {
    const scene: Scene = landscapeProfiles[landscape]
    for (const season of seasons) {
      const chosen = { landscape, season }
      const look = seasonLook(chosen)
      const snowed = snowLies({ ...defaults, ...chosen })
      const own = scene.seasons?.[season]
      expect(look).toBe(own?.snow && !snowed ? scene.seasons?.autumn : own)
      if (!look?.ground && (!scene.ground || (snowed && !scene.sand)))
        expect(groundTones(chosen)).toBeNull()
      if (!look?.field && !scene.field) expect(fieldTone(chosen, 'soil', '#7d6a4f')).toBe('#7d6a4f')
    }
  }
})

test('a season look replaces the ground and field palette for that season only', () => {
  bare()
  if (!desert.field) throw new Error('The desert has a field palette')
  const { gravel, rock } = desert.field
  expect(seasonLook({ landscape: 'desert', season: 'autumn' })).toBeUndefined()
  const summer = { landscape: 'desert', season: 'summer' } as const
  const autumn = { landscape: 'desert', season: 'autumn' } as const
  const winter = { landscape: 'desert', season: 'winter' } as const
  expect(groundTones(autumn)).toBe(desert.ground)
  expect(groundTones(winter)).toBe(desert.ground)
  expect(fieldTone(autumn, 'gravel', '#a9a99b', '#b4bab8')).toBe(gravel)
  expect(fieldTone(winter, 'gravel', '#a9a99b', '#b4bab8')).toBe('#b4bab8')
  expect(fieldTone(winter, 'rock', '#8c877a')).toBe(rock)
  const ground = { base: '#b08a55', light: '#d2b27a' }
  desert.seasons = {
    autumn: { ground },
    winter: { field: { ...desert.field, gravel: '#c0a070' } },
  }
  expect(seasonLook(autumn)?.ground).toBe(ground)
  expect(groundTones(autumn)).toBe(ground)
  expect(groundTones(summer)).toBe(desert.ground)
  expect(fieldTone(autumn, 'gravel', '#a9a99b', '#b4bab8')).toBe(gravel)
  expect(fieldTone(winter, 'gravel', '#a9a99b', '#b4bab8')).toBe('#c0a070')
  expect(seasonLook(summer)).toBeUndefined()
  expect(seasonLook({ landscape: 'canyon', season: 'autumn' })).toBe(
    landscapeProfiles.canyon.seasons?.autumn,
  )
})
