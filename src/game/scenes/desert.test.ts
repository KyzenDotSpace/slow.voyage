import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { boulderLayout, planBoulders, planFlora, planPlants } from '../boulders'
import { groundTones, landscapeProfiles, seasonLook } from '../landscapes'
import { roadCoordinates } from '../road'
import { defaults, random, type Season, shoreHeight, World } from '../world'
import { desert, duneSea, dunes, inselbergs, pan, wash } from './desert'
import { treeSlots } from './scene'

const seasons: Season[] = ['summer', 'autumn', 'winter']
const seeds = [42, 7, 90210]
const wheelRadius = 0.31

function model(url: string) {
  const data = readFileSync(url.split('?')[0] ?? url)
  const length = data.readUInt32LE(12)
  const document = JSON.parse(data.subarray(20, 20 + length).toString('utf8'))
  const low = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]
  const high = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]
  let triangles = 0
  let parts = 0
  const visit = (index: number, scale: number[], shift: number[]) => {
    const node = document.nodes[index]
    const own: number[] = node.scale ?? [1, 1, 1]
    const move: number[] = node.translation ?? [0, 0, 0]
    const grown = scale.map((value, axis) => value * (own[axis] ?? 1))
    const moved = shift.map((value, axis) => value + (scale[axis] ?? 1) * (move[axis] ?? 0))
    const mesh = node.mesh === undefined ? null : document.meshes[node.mesh]
    const uncut: number[] | undefined = mesh?.extras?.uncut
    for (const primitive of mesh?.primitives ?? []) {
      const accessor = document.accessors[primitive.attributes.POSITION]
      triangles += document.accessors[primitive.indices].count / 3
      parts++
      for (let axis = 0; axis < 3; axis++)
        for (const bound of [accessor.min[axis], accessor.max[axis]].map(
          (edge, end) => uncut?.[axis + end * 3] ?? edge * (grown[axis] ?? 1) + (moved[axis] ?? 0),
        )) {
          low[axis] = Math.min(low[axis] ?? bound, bound)
          high[axis] = Math.max(high[axis] ?? bound, bound)
        }
    }
    for (const child of node.children ?? []) visit(child, grown, moved)
  }
  for (const root of document.scenes[document.scene ?? 0].nodes) visit(root, [1, 1, 1], [0, 0, 0])
  const span = Math.max((high[0] ?? 0) - (low[0] ?? 0), (high[2] ?? 0) - (low[2] ?? 0))
  return { triangles, parts, tall: ((high[1] ?? 0) - (low[1] ?? 0)) / span }
}

function country(seed: number, visit: (world: World, x: number, s: number, away: number) => void) {
  const world = new World({ ...defaults, landscape: 'desert', seed })
  for (let s = 0; s < 9000; s += 45) {
    const centre = world.road(s).x
    for (let across = -1400; across <= 1400; across += 35) visit(world, centre + across, s, across)
  }
}

test('the Namib holds no standing water, only dry pans', () => {
  for (const seed of seeds) {
    let lowest = Number.POSITIVE_INFINITY
    country(seed, (world, x, s) => {
      lowest = Math.min(lowest, world.height(x, s))
    })
    expect(lowest).toBeGreaterThan(shoreHeight + 1)
  }
  expect(pan.floor).toBeGreaterThan(0)
  const landform = desert.landform
  if (!landform) throw new Error('The desert has a landform')
  expect(landform(-60, 0, 0, 12, 42)).toBeGreaterThanOrEqual(-pan.floor)
  expect(landform(-60, 0, 0, 12, 42)).toBeLessThan(-pan.floor + 0.1)
  expect(landform(14, 0, 0, 12, 42)).toBeCloseTo(14, 2)
})

test('the country beside the road stays as gentle as the plain was', () => {
  const landform = desert.landform
  if (!landform) throw new Error('The desert has a landform')
  for (const seed of seeds)
    for (let s = 0; s < 6000; s += 130)
      for (const away of [-wash.clear, -20, -8, 0, 8, 20, wash.clear])
        for (const relief of [0, 3, 11, 26])
          expect(landform(relief, away * 7 + s, s, away, seed)).toBeCloseTo(relief, 1)
})

test('dune seas rise beyond the verge with long sandy faces a car can climb', () => {
  let inside = 0
  let tall = 0
  let steep = 0
  for (const seed of seeds)
    country(seed, (world, x, s, away) => {
      if (Math.abs(away) < dunes.clear + dunes.rise || duneSea(x, s, world.shapeSeed) < 0.95) return
      inside++
      if (world.height(x, s) - world.road(s).y > dunes.height * 0.35) tall++
      const grade = Math.hypot(
        (world.height(x + 3, s) - world.height(x - 3, s)) / 6,
        (world.height(x, s + 3) - world.height(x, s - 3)) / 6,
      )
      if (grade > 0.55) steep++
    })
  expect(inside).toBeGreaterThan(2000)
  expect(tall / inside).toBeGreaterThan(0.25)
  expect(steep / inside).toBeLessThan(0.08)
})

test('dark inselbergs stand over the plain, far enough from the road to leave it open', () => {
  let peaks = 0
  let near = 0
  for (const seed of seeds)
    country(seed, (world, x, s, away) => {
      const lift = world.height(x, s) - world.road(s).y
      if (Math.abs(away) > 500 && lift > 110) peaks++
      if (Math.abs(away) < inselbergs.clear - 30 && lift > 45) near++
    })
  expect(peaks).toBeGreaterThan(30)
  expect(near).toBe(0)
})

test('the reshaped ground has no creases', () => {
  for (const seed of [...seeds, 5, 1234]) {
    const world = new World({ ...defaults, landscape: 'desert', seed })
    for (let index = 0; index < 12000; index++) {
      const s = (index * 104729) % 12000
      const across = ((index * 7919) % 2800) - 1400
      if (Math.abs(across) < wash.clear) continue
      const x = world.road(s).x + across
      const here = world.height(x, s)
      const inside = (here - world.height(x - 0.05, s)) / 0.05
      const beyond = (world.height(x + 0.05, s) - here) / 0.05
      const before = (here - world.height(x, s - 0.05)) / 0.05
      const after = (world.height(x, s + 0.05) - here) / 0.05
      expect(Math.abs(inside - beyond)).toBeLessThan(0.02)
      expect(Math.abs(before - after)).toBeLessThan(0.02)
    }
  }
})

test('every season has its own ground and field and none of them is snow', () => {
  const bases = new Set<string>()
  const straws = new Set<string>()
  for (const season of seasons) {
    const look = seasonLook({ landscape: 'desert', season })
    const ground = groundTones({ landscape: 'desert', season })
    if (!look?.field || !ground) throw new Error(`${season} has no palette`)
    bases.add(ground.light)
    straws.add(look.field.dry)
    for (const tone of [ground.base, look.field.soil]) {
      const red = Number.parseInt(tone.slice(1, 3), 16)
      const blue = Number.parseInt(tone.slice(5, 7), 16)
      expect(red).toBeGreaterThan(blue * 1.5)
    }
    const rock = Number.parseInt(look.field.rock.slice(1, 3), 16)
    expect(rock).toBeLessThan(120)
  }
  expect(bases.size).toBe(3)
  expect(straws.size).toBe(3)
  expect(desert.snowLine).toBeNull()
})

test('the trees and shrubs are the desert’s own pictures, with a dry season dress', () => {
  const slots: readonly string[] = treeSlots
  const pictures = Object.entries(desert.trees ?? {})
  expect(pictures.map(([slot]) => slot).sort()).toEqual([
    'broadleaf',
    'bush',
    'leafyBush',
    'spreading',
  ])
  for (const [slot, picture] of pictures) {
    expect(slots).toContain(slot)
    for (const url of [picture.leafed, picture.bare]) {
      if (!url) throw new Error(`${slot} has no dry season picture`)
      const data = readFileSync(url)
      expect(data.subarray(8, 12).toString()).toBe('WEBP')
      expect(data.subarray(12, 16).toString()).toBe('VP8X')
      expect(data.readUIntLE(24, 3) + 1).toBe(768)
      expect(data.readUIntLE(27, 3) + 1).toBe(768)
    }
    expect(picture.bare).not.toBe(picture.leafed)
  }
})

test('every roadside model is lean, drawn in one piece and honest about what a car can cross', () => {
  for (const [name, kind] of Object.entries(desert.kinds)) {
    if (name === 'quiver') continue
    const shape = model(kind.url)
    expect(shape.parts).toBe(1)
    expect(shape.triangles).toBeLessThanOrEqual(kind.rock ? 1000 : 1100)
    const stands = shape.tall - (kind.rock ? boulderLayout.sink : 0)
    if (kind.rise !== undefined) expect(kind.rise).toBeCloseTo(stands, 1)
    else if (kind.solid > 0) expect(stands * kind.size[0]).toBeGreaterThan(wheelRadius * 1.6 * 4)
    else expect(kind.solid).toBe(0)
  }
  const crossed = Object.entries(desert.kinds)
    .filter(([, kind]) => kind.rise !== undefined && kind.size[0] * kind.rise < wheelRadius * 1.6)
    .map(([name]) => name)
  expect(crossed).toContain('flagstone')
  expect(crossed).toContain('cobble')
  expect(crossed).not.toContain('kopje')
})

test('nothing solid stands within seven metres of the centre line', () => {
  for (const group of desert.flora) {
    const nearest = group.band?.[0] ?? boulderLayout.plantNearest
    if (nearest >= 7) continue
    for (const name of group.kinds) expect(desert.kinds[name]?.solid).toBe(0)
  }
  for (const season of seasons) {
    const world = new World({ ...defaults, landscape: 'desert', season })
    for (let tile = 0; tile < 60; tile++)
      for (const plant of planFlora(world, tile * 120, 120, tile)) {
        if (!plant.radius) continue
        const offset = Math.abs(roadCoordinates(world, plant.x, plant.s).distance)
        expect(offset - plant.radius).toBeGreaterThan(6.4)
      }
  }
})

test('the planting changes along the road, with slope and height, and with the season', () => {
  const summer = new World({ ...defaults, landscape: 'desert' })
  const winter = new World({ ...defaults, landscape: 'desert', season: 'winter' })
  const mixes = new Set<string>()
  const seen = new Map<string, number>()
  let forests = 0
  for (let tile = 0; tile < 120; tile++) {
    const planted = planFlora(summer, tile * 120, 120, tile)
    const counts = new Map<string, number>()
    for (const plant of planted) {
      counts.set(plant.kind, (counts.get(plant.kind) ?? 0) + 1)
      seen.set(plant.kind, (seen.get(plant.kind) ?? 0) + 1)
      if (plant.kind === 'kopje')
        expect(summer.height(plant.x, plant.s)).toBeGreaterThan(summer.road(plant.s).y)
    }
    if ((counts.get('kokerboom') ?? 0) >= 4) forests++
    mixes.add(
      [...counts]
        .map(([kind, count]) => `${kind}${count}`)
        .sort()
        .join(' '),
    )
    for (const plant of planFlora(winter, tile * 120, 120, tile))
      expect(plant.kind).not.toBe('devilthorn')
  }
  expect(mixes.size).toBeGreaterThan(100)
  for (const name of Object.keys(desert.kinds))
    if (name !== 'cobble' && name !== 'flagstone') expect(seen.get(name) ?? 0).toBeGreaterThan(0)
  expect(forests).toBeGreaterThan(8)
  expect(forests).toBeLessThan(80)
  expect(seen.get('devilthorn') ?? 0).toBeGreaterThan(600)
})

test('a stretch of roadside stays inside the triangle and instance budget', () => {
  const shapes = new Map(
    Object.entries(desert.kinds).map(([name, kind]) => [name, model(kind.url)] as const),
  )
  const world = new World({ ...defaults, landscape: 'desert' })
  let triangles = 0
  let instances = 0
  const tiles = 80
  for (let tile = 0; tile < tiles; tile++)
    for (const item of [
      ...planFlora(world, tile * 120, 120, tile),
      ...planBoulders(world, tile * 120, 120, random(tile * 613 + 5)),
    ]) {
      const shape = shapes.get(item.kind)
      if (!shape) throw new Error(`${item.kind} has no model`)
      triangles += shape.triangles
      instances += shape.parts
    }
  expect(triangles / tiles).toBeLessThan(32000)
  expect(instances / tiles).toBeLessThan(150)
})

test('white clay pans with dead camelthorns lie only on the low flat floor', () => {
  let pans = 0
  for (const seed of seeds) {
    const world = new World({ ...defaults, landscape: 'desert', seed })
    for (let tile = 0; tile < 100; tile++)
      for (const plant of planFlora(world, tile * 120, 120, tile)) {
        if (plant.kind !== 'deadvlei') continue
        pans++
        const surface = world.surface(plant.x, plant.s)
        expect(surface.height).toBeLessThanOrEqual(pan.ceiling)
        expect(Math.hypot(surface.slopeX, surface.slopeS)).toBeLessThanOrEqual(0.02)
      }
  }
  expect(pans).toBeGreaterThan(30)
})

test('desert grass and brush grow in clumps with bare sand between', () => {
  const world = new World({ ...defaults, landscape: 'desert', season: 'summer' })
  const groups = desert.flora.filter((group) => group.kinds.includes('tussock'))
  expect(groups.length).toBe(2)
  for (const group of groups) {
    expect(group.clumped).toBe(true)
    let clumped = 0
    let total = 0
    for (let tile = 0; tile < 60; tile++) {
      const list = planPlants(world, tile * 120, 120, random(tile * 41 + 3), group)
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
    expect(total).toBeGreaterThan(group.count * 20)
    expect(clumped / total).toBeGreaterThan(0.7)
  }
  expect(landscapeProfiles.desert.tuftPatches).toBeGreaterThan(0)
  const green = desert.flora.find(
    (group) => group.kinds.includes('hoodia') && group.band?.[0] === 5 && group.clumped,
  )
  if (!green) throw new Error('the verge keeps a sparse group of green scrub and succulents')
  let plants = 0
  for (let tile = 0; tile < 60; tile++)
    plants += planPlants(world, tile * 120, 120, random(tile * 17 + 5), green).length
  const spacing = (60 * 120) / plants
  expect(spacing).toBeGreaterThan(12)
  expect(spacing).toBeLessThan(30)
})
