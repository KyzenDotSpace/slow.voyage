import { expect, test } from 'bun:test'
import { boulderLayout } from './boulders'
import { canyonTalus, canyonTalusSteps } from './canyon-talus'
import { neutralInput } from './controls'
import { planCuttings } from './cuttings'
import { landscapeProfiles } from './landscapes'
import { CarPhysics } from './physics'
import { roadCoordinates } from './road'
import { finished } from './steps'
import { defaults, random, World } from './world'

class Meadow extends World {
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: false, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail() {
    return false
  }
}

const canyon = (settings: Partial<typeof defaults> = {}) =>
  new World({ ...defaults, landscape: 'canyon', seed: 42, ...settings })
const fallen = (world: World, from = 0, to = 150) =>
  Array.from({ length: to - from }, (_, tile) =>
    finished(canyonTalusSteps(world, (from + tile) * 120, 120)),
  )

test('fallen blocks lie in heaps at the foot of the canyon walls and not on the open plain', () => {
  const world = canyon()
  const tiles = fallen(world)
  expect(tiles.flat().length).toBeGreaterThan(1200)
  expect(tiles.filter((tile) => tile.length === 0).length).toBeGreaterThan(20)
  let rising = 0
  for (const stone of tiles.flat()) {
    const place = roadCoordinates(world, stone.x, stone.s)
    const side = Math.sign(place.distance)
    const away = world.height(stone.x + side * 25, stone.s)
    if (away > world.height(stone.x, stone.s) + 3) rising++
  }
  expect(rising / tiles.flat().length).toBeGreaterThan(0.8)
})

test('no fallen block hangs on a steep face', () => {
  const world = canyon()
  const { beyond, steepest } = canyonTalus
  for (const stone of fallen(world, 0, 60).flat()) {
    const road = world.road(stone.s)
    const rise =
      world.height(stone.x + Math.cos(road.yaw) * beyond, stone.s) - world.height(stone.x, stone.s)
    expect(Math.abs(rise) / beyond).toBeLessThan(steepest + 0.35)
  }
})

test.each(['narrow', 'normal', 'wide'] as const)(
  'every fallen block is solid, stands above the ground and leaves a %s road open',
  (roadWidth) => {
    const world = canyon({ roadWidth })
    const { kinds } = landscapeProfiles.canyon
    for (const stone of fallen(world).flat()) {
      const kind = kinds[stone.kind]
      expect(kind?.rock).toBe(true)
      expect(stone.radius).toBeCloseTo(stone.size * (kind?.solid ?? 0), 8)
      expect(stone.radius).toBeGreaterThan(0.1)
      expect(stone.rise).toBeCloseTo(stone.size * (kind?.rise ?? 0), 8)
      expect(stone.rise).toBeGreaterThan(0.05)
      const reach = Math.abs(roadCoordinates(world, stone.x, stone.s).distance)
      expect(reach - stone.radius).toBeGreaterThan(world.roadway.halfWidth + 3)
    }
  },
)

test('the heaps come with the canyon cuttings only, stay put and go away with the rocks', () => {
  const world = canyon()
  const stones = fallen(world, 60, 70).flat()
  expect(stones.length).toBeGreaterThan(0)
  expect(fallen(canyon(), 60, 70).flat()).toEqual(stones)
  const cut = Array.from({ length: 10 }, (_, tile) =>
    planCuttings(world, (60 + tile) * 120, 120, random(5)),
  ).flat()
  for (const stone of stones) expect(cut).toContainEqual(stone)
  expect(fallen(canyon({ rocks: false }), 60, 70).flat()).toEqual([])
  const size = Math.max(...stones.map((stone) => stone.size))
  expect(size).toBeLessThanOrEqual(canyonTalus.size[1])
  expect(boulderLayout.sink).toBeGreaterThan(0)
})

test('a car driven at a fallen block taller than its bumper is stopped by it', () => {
  const tall = fallen(canyon(), 0, 70)
    .flat()
    .filter((stone) => stone.rise > 0.8)
  expect(tall.length).toBeGreaterThan(20)
  for (const stone of tall.slice(0, 40)) {
    const drive = (stones: boolean) => {
      const settings = { ...defaults, landscape: 'canyon' as const }
      const car = new CarPhysics(new Meadow(settings))
      const block = { x: 0, s: 14, radius: stone.radius, rise: stone.rise, top: stone.rise }
      car.trunks = () => (stones ? [{ ...block, material: 'rock' as const }] : [])
      car.reset(0, 0)
      car.x = 0
      car.speed = 12
      for (let index = 0; index < 240; index++) car.update(1 / 120, neutralInput, settings)
      return car
    }
    const open = drive(false)
    const met = drive(true)
    expect(open.hits).toBe(0)
    expect(met.hits).toBeGreaterThan(0)
    expect(Math.abs(met.speed)).toBeLessThan(open.speed * 0.5)
  }
})
