import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { boulderLayout, planBoulders, planFlora, planPlants } from '../boulders'
import { crossingAt } from '../crossings'
import { landscapeProfiles } from '../landscapes'
import { roadCoordinates } from '../road'
import { defaults, random, type Season, World } from '../world'
import {
  canyon,
  canyonLand,
  canyonMonuments,
  canyonRoadLevel,
  ledge,
  rimCountry,
  stepped,
} from './canyon'

interface Glb {
  nodes: { name?: string; translation?: number[]; scale?: number[]; mesh?: number }[]
  meshes: {
    extras?: { uncut?: number[] }
    primitives: { attributes: { POSITION: number }; indices: number }[]
  }[]
  accessors: {
    min?: number[]
    max?: number[]
    count: number
    normalized?: boolean
    componentType: number
  }[]
}

const folder = resolve(import.meta.dir, '../../assets/scenes/canyon')

async function measure(file: string, part?: string) {
  const bytes = await Bun.file(`${folder}/${file}.glb`).arrayBuffer()
  const length = new DataView(bytes).getUint32(12, true)
  const json: Glb = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, length)))
  const low = [Infinity, Infinity, Infinity]
  const high = [-Infinity, -Infinity, -Infinity]
  let triangles = 0
  for (const node of json.nodes) {
    const mesh = node.mesh === undefined ? undefined : json.meshes[node.mesh]
    if (!mesh || (part && node.name !== part)) continue
    const uncut = mesh.extras?.uncut
    for (const primitive of mesh.primitives) {
      const accessor = json.accessors[primitive.attributes.POSITION]
      triangles += (json.accessors[primitive.indices]?.count ?? 0) / 3
      if (!accessor?.min || !accessor.max) continue
      const unit = accessor.normalized ? (accessor.componentType === 5122 ? 32767 : 127) : 1
      for (let axis = 0; axis < 3; axis++) {
        const ends = uncut
          ? [uncut[axis] ?? 0, uncut[axis + 3] ?? 0]
          : [accessor.min[axis] ?? 0, accessor.max[axis] ?? 0].map(
              (value) =>
                (value / unit) * (node.scale?.[axis] ?? 1) + (node.translation?.[axis] ?? 0),
            )
        low[axis] = Math.min(low[axis] ?? 0, ...ends)
        high[axis] = Math.max(high[axis] ?? 0, ...ends)
      }
    }
  }
  const span = Math.max((high[0] ?? 0) - (low[0] ?? 0), (high[2] ?? 0) - (low[2] ?? 0))
  return { triangles, tall: ((high[1] ?? 0) - (low[1] ?? 0)) / span }
}

const files: Record<string, readonly [file: string, part?: string]> = {
  block: ['sandstone-block'],
  slabstone: ['sandstone-slab'],
  sage: ['brush', 'sage'],
  scrub: ['brush', 'blackbrush'],
  rabbitbrush: ['rabbitbrush', 'rabbitbrush_green'],
  rabbitbrushBloom: ['rabbitbrush', 'rabbitbrush_bloom'],
  yucca: ['yucca', 'yucca_bloom'],
  yuccaDry: ['yucca', 'yucca_dry'],
  pricklypear: ['pricklypear'],
  hoodoo: ['hoodoo'],
  arch: ['arch'],
  hogan: ['hogan'],
}

test('every canyon kind is a lean model whose stated rise is what the model measures', async () => {
  expect(Object.keys(canyon.kinds).sort()).toEqual(Object.keys(files).sort())
  expect(
    Object.entries(canyon.kinds)
      .filter(([, kind]) => kind.rock)
      .map(([name]) => name)
      .sort(),
  ).toEqual(['arch', 'block', 'hoodoo', 'slabstone'])
  for (const [name, [file, part]] of Object.entries(files)) {
    const kind = canyon.kinds[name]
    if (!kind) throw new Error(`${name} is not a canyon kind`)
    const model = await measure(file, part)
    expect(model.triangles).toBeGreaterThan(20)
    expect(model.triangles).toBeLessThanOrEqual(800)
    if (kind.rock) expect(kind.rise).toBeCloseTo(model.tall - boulderLayout.sink, 1)
    else if (kind.rise !== undefined) expect(kind.rise).toBeCloseTo(model.tall, 1)
    else if (kind.solid > 0) expect(model.tall).toBeGreaterThan(0.9)
  }
})

test('nothing solid is planted within seven metres of the road in any season or road width', () => {
  for (const roadWidth of ['narrow', 'normal', 'wide'] as const)
    for (const season of ['summer', 'autumn', 'winter'] as const) {
      const world = new World({ ...defaults, landscape: 'canyon', season, roadWidth })
      let planted = 0
      for (let tile = 0; tile < 80; tile++) {
        for (const rock of planBoulders(world, tile * 120, 120, random(tile * 613 + 5))) {
          const offset = Math.abs(roadCoordinates(world, rock.x, rock.s).distance)
          expect(offset - rock.radius).toBeGreaterThan(world.roadway.halfWidth + 1)
          if (roadWidth === 'wide') expect(offset).toBeGreaterThan(7)
        }
        for (const plant of planFlora(world, tile * 120, 120, tile)) {
          planted++
          const offset = Math.abs(roadCoordinates(world, plant.x, plant.s).distance)
          expect(offset).toBeGreaterThan(world.roadway.halfWidth + 1)
          if (roadWidth === 'wide') expect(offset).toBeGreaterThan(7)
          if (plant.radius > 0) expect(offset - plant.radius).toBeGreaterThan(7)
        }
      }
      expect(planted).toBeGreaterThan(80 * 20)
    }
})

test('the roadside changes with the season and with the country along the road', () => {
  const seen = (season: Season, from: number, to: number) => {
    const world = new World({ ...defaults, landscape: 'canyon', season })
    const kinds = new Map<string, number>()
    for (let tile = from; tile < to; tile++)
      for (const plant of planFlora(world, tile * 120, 120, tile))
        kinds.set(plant.kind, (kinds.get(plant.kind) ?? 0) + 1)
    return kinds
  }
  const summer = seen('summer', 0, 100)
  const autumn = seen('autumn', 0, 100)
  const winter = seen('winter', 0, 100)
  expect(summer.get('rabbitbrush')).toBeGreaterThan(50)
  expect(summer.has('rabbitbrushBloom')).toBe(false)
  expect(autumn.get('rabbitbrushBloom')).toBe(summer.get('rabbitbrush') ?? 0)
  expect(autumn.has('rabbitbrush')).toBe(false)
  expect(winter.get('rabbitbrush')).toBe(summer.get('rabbitbrush') ?? 0)
  expect(summer.get('yucca')).toBeGreaterThan(20)
  expect(autumn.get('yuccaDry')).toBe(summer.get('yucca') ?? 0)
  expect(winter.get('yuccaDry')).toBe(summer.get('yucca') ?? 0)
  expect(winter.has('yucca')).toBe(false)
  for (const kinds of [summer, autumn, winter]) {
    expect(kinds.get('sage')).toBeGreaterThan(400)
    expect(kinds.get('hoodoo')).toBeGreaterThan(3)
    expect(kinds.get('arch')).toBeGreaterThan(0)
    expect(kinds.get('arch')).toBeLessThan(25)
    expect(kinds.get('hogan')).toBeGreaterThan(0)
    expect(kinds.get('hogan')).toBeLessThan(20)
  }
  const mixes = Array.from({ length: 10 }, (_, index) => {
    const kinds = seen('summer', index * 10, index * 10 + 10)
    return Math.round(((kinds.get('sage') ?? 0) / (kinds.get('scrub') ?? 1)) * 4)
  })
  expect(new Set(mixes).size).toBeGreaterThan(3)
})

test('risers climb a talus slope, then a cliff broken by a ledge, between level treads', () => {
  expect(stepped(60, 30, 0.2, 1)).toBeCloseTo(60, 9)
  expect(stepped(71, 30, 0.2, 1)).toBeCloseTo(60, 9)
  expect(stepped(79, 30, 0.2, 1)).toBeCloseTo(90, 9)
  expect(ledge(0)).toBe(0)
  expect(ledge(1)).toBeCloseTo(1, 9)
  const grade = (at: number) => (ledge(at + 0.01) - ledge(at)) / 0.01
  expect(grade(0.3)).toBeLessThan(1)
  expect(grade(0.6)).toBeGreaterThan(grade(0.3) * 2)
  expect(grade(0.7)).toBeLessThan(grade(0.6) / 2)
  expect(grade(0.7)).toBeGreaterThan(grade(0.3))
  expect(grade(0.78)).toBeGreaterThan(grade(0.7) * 1.3)
  expect(stepped(-19, 30, 0.2, 1)).toBeCloseTo(-30, 9)
  expect(stepped(71, 30, 0.2, 0)).toBe(71)
  for (let value = -90; value < 90; value += 0.25)
    expect(stepped(value + 0.25, 30, 0.2, 0.86)).toBeGreaterThanOrEqual(
      stepped(value, 30, 0.2, 0.86),
    )
})

test('the land is the same wherever and whenever it is asked for', () => {
  const spots: [number, number, number, number][] = []
  for (let index = 0; index < 400; index++)
    spots.push([
      Math.sin(index * 12.9) * 70,
      Math.sin(index * 7.7) * 1400,
      index * 173.3,
      Math.sin(index * 3.1) * 1300,
    ])
  const first = spots.map(([relief, x, s, distance]) => canyonLand(relief, x, s, distance, 42))
  const again = spots
    .slice()
    .reverse()
    .map(([relief, x, s, distance]) => canyonLand(relief, x, s, distance, 42))
    .reverse()
  expect(again).toEqual(first)
  expect(
    spots.map(([relief, x, s, distance]) => canyonLand(relief, x, s, distance, 43)),
  ).not.toEqual(first)
})

test('valley floors stay gentle beside the road and monuments keep their distance', () => {
  for (const seed of [42, 7, 90210]) {
    const world = new World({ ...defaults, landscape: 'canyon', seed })
    let valley = 0
    for (let s = 200; s < 40000; s += 60) {
      if (rimCountry(s, world.shapeSeed) > 0.02 || crossingAt(world, s, 120)) continue
      valley++
      const road = world.road(s)
      for (const side of [-1, 1])
        for (let across = 10; across <= 110; across += 10) {
          const here = world.height(road.x + side * across, s)
          const before = world.height(road.x + side * (across - 10), s)
          expect(Math.abs(here - before) / 10).toBeLessThan(0.65)
          expect(Math.abs(here - road.y)).toBeLessThan(26)
        }
    }
    expect(valley).toBeGreaterThan(40)
  }
})

test('mesas, buttes and spires rise from the valley with flat tops and sheer walls', () => {
  for (const seed of [42, 7, 90210]) {
    const world = new World({ ...defaults, landscape: 'canyon', seed })
    let tall = 0
    let sheer = 0
    let level = 0
    let floor = 0
    let samples = 0
    for (let s = 0; s < 24000; s += 16) {
      if (rimCountry(s, world.shapeSeed) > 0.05) continue
      const road = world.road(s)
      for (let across = -1400; across <= 1400; across += 16) {
        if (Math.abs(across) < 60) continue
        samples++
        const here = world.height(road.x + across, s) - road.y
        const beside = world.height(road.x + across + 4, s) - road.y
        const grade = Math.abs(beside - here) / 4
        if (here > 50) tall++
        if (grade > 1.5) sheer++
        if (here > 50 && grade < 0.05) level++
        if (Math.abs(here) < 22 && grade < 0.12) floor++
      }
    }
    expect(samples).toBeGreaterThan(8000)
    expect(tall / samples).toBeGreaterThan(0.03)
    expect(tall / samples).toBeLessThan(0.3)
    expect(level / tall).toBeGreaterThan(0.45)
    expect(sheer).toBeGreaterThan(samples * 0.004)
    expect(floor / samples).toBeGreaterThan(0.5)
  }
})

test('no two monuments share a shape and each kind fits inside its own cells', () => {
  for (const kind of Object.values(canyonMonuments)) {
    expect(kind.reach[1] * 1.32 + kind.skirt).toBeLessThanOrEqual(kind.cell / 2)
    expect(kind.reach[0] / kind.girth).toBeGreaterThanOrEqual(1)
    expect(kind.girth).toBeGreaterThanOrEqual(kind.wall * 2 + kind.ledge)
  }
  const world = new World({ ...defaults, landscape: 'canyon' })
  const profiles = new Set<string>()
  for (let s = 2400; s < 6400; s += 400) {
    const road = world.road(s)
    for (const side of [-1, 1]) {
      const profile: number[] = []
      for (let across = 300; across <= 1200; across += 50)
        profile.push(Math.round((world.height(road.x + side * across, s) - road.y) / 10))
      profiles.add(profile.join(','))
    }
  }
  expect(profiles.size).toBe(20)
})

test('each season has its own ground and keeps the red rock', () => {
  const tones = [canyon.ground, canyon.seasons?.autumn?.ground, canyon.seasons?.winter?.ground]
  expect(new Set(tones.map((tone) => tone?.base)).size).toBe(3)
  for (const season of ['autumn', 'winter'] as const) {
    const rock = canyon.seasons?.[season]?.field?.rock ?? ''
    const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(rock.slice(at, at + 2), 16))
    expect(red).toBeGreaterThan((green ?? 0) * 1.5)
    expect(green).toBeGreaterThan(blue ?? 0)
  }
})

test('the canyon draws its distant ground finer so its cliffs keep clean edges', () => {
  expect(canyon.groundDetail).toBe(2)
})

test('the canyon knows the height of its road, so its lakes meet a cliff at the waterline', () => {
  for (const seed of [1, 42, 977]) {
    const world = new World({ ...defaults, landscape: 'canyon', seed })
    for (let s = 0; s < 20000; s += 137)
      expect(canyonRoadLevel(s, world.shapeSeed)).toBeCloseTo(world.road(s).y, 6)
  }
})

test('desert brush grows in clumps along washes with gaps of bare ground between', () => {
  const world = new World({ ...defaults, landscape: 'canyon', season: 'summer' })
  const verge = landscapeProfiles.canyon.flora.find((group) => group.count === 40)
  expect(verge?.clumped).toBe(true)
  if (!verge) return
  let clumped = 0
  let total = 0
  for (let tile = 0; tile < 60; tile++) {
    const list = planPlants(world, tile * 120, 120, random(tile * 53 + 1), verge)
    for (const plant of list) {
      total++
      if (
        list.some(
          (other) => other !== plant && Math.hypot(other.x - plant.x, other.s - plant.s) < 3.5,
        )
      )
        clumped++
    }
  }
  expect(total).toBeGreaterThan(1200)
  expect(clumped / total).toBeGreaterThan(0.7)
  expect(landscapeProfiles.canyon.tuftPatches).toBeGreaterThan(0)
})
