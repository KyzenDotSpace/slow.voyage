import { beforeAll, describe, expect, test } from 'bun:test'
import { crossingSolids } from './crossing-build'
import { type Crossing, crossingAt, crossingLayout, crossingOn, crossingWall } from './crossings'
import { landscapeIds } from './landscapes'
import { CarPhysics } from './physics'
import { roadCoordinates, roadPoint } from './road'
import { clearRoad, drive, loadModels, prepare, report } from './traffic-trials'
import { defaults, type Landscape, World } from './world'

beforeAll(loadModels)

function sitesIn(world: World, length: number) {
  const sites: Crossing[] = []
  for (let stretch = 0; stretch * crossingLayout.stretch < length; stretch++) {
    const site = crossingOn(world, stretch)
    if (site) sites.push(site)
  }
  return sites
}

function first(landscape: Landscape, kind: Crossing['kind']) {
  const world = new World({ ...defaults, landscape })
  const site = sitesIn(world, 60000).find((candidate) => candidate.kind === kind)
  if (!site) throw new Error(`no ${kind} in ${landscape}`)
  return { world, site }
}

function at(world: World, s: number, distance: number) {
  const road = world.road(s)
  const point = roadPoint(road, s, distance)
  return { road, point, height: world.height(point.x, point.s) }
}

describe('crossings', () => {
  test('sites are rare, start past the first stretch and skip the flat desert', () => {
    for (const landscape of landscapeIds) {
      const world = new World({ ...defaults, landscape })
      const sites = sitesIn(world, 20000)
      expect(sites.length).toBeLessThanOrEqual(4)
      for (const site of sites) {
        expect(site.start).toBeGreaterThan(crossingLayout.stretch)
        expect(site.end - site.start).toBeLessThan(160)
      }
      if (landscape === 'desert') expect(sitesIn(world, 60000)).toHaveLength(0)
    }
    expect(sitesIn(new World({ ...defaults, landscape: 'alpine' }), 60000).length).toBeGreaterThan(
      3,
    )
  })

  test('terrain only changes inside a site', () => {
    const { world, site } = first('alpine', 'tunnel')
    const plain = new World({ ...defaults, landscape: 'alpine' })
    for (const s of [site.start - 400, site.end + 400, site.start - 120, site.end + 120])
      for (const distance of [-60, -12, 0, 12, 60]) {
        const { point } = at(world, s, distance)
        expect(crossingAt(world, point.s)).toBeNull()
        expect(world.height(point.x, point.s)).toBe(plain.height(point.x, point.s))
      }
  })

  test('a tunnel bores through a rock spur well above its vault, with the road open to the portals', () => {
    for (const landscape of ['alpine', 'canyon', 'fjord'] as const) {
      const { world, site } = first(landscape, 'tunnel')
      for (let s = site.start + 2; s < site.end - 2; s += 5)
        for (const distance of [-4, 0, 4]) {
          const { road, height } = at(world, s, distance)
          expect(height - road.y).toBeGreaterThan(crossingLayout.tunnel.crown + 1.5)
        }
      for (const s of [site.start - 3, site.end + 3]) {
        const { road, height } = at(world, s, 0)
        expect(height).toBeLessThanOrEqual(road.y)
      }
      const middle = at(world, site.s, crossingWall(world, site).offset - 0.3)
      const floor = world.surface(middle.point.x, middle.point.s)
      expect(Math.abs(floor.height - middle.road.y)).toBeLessThan(0.3)
    }
  })

  test('a bridge spans a gorge or river well below its deck, and the deck carries the car to the parapet', () => {
    for (const landscape of ['fjord', 'highlands', 'canyon'] as const) {
      const { world, site } = first(landscape, 'bridge')
      const { road, height } = at(world, site.s, 0)
      expect(road.y - height).toBeGreaterThan(6)
      if (site.water) expect(height).toBeLessThan(0.01)
      const edge = at(world, site.s, world.roadway.railOffset - 0.2)
      const deck = world.surface(edge.point.x, edge.point.s)
      expect(deck.onRoad).toBe(true)
      expect(Math.abs(deck.height - edge.road.y)).toBeLessThan(0.3)
      expect(world.guardrail(site.s, 1)).toBe(false)
    }
  })

  test('tunnel walls and parapets are solid barriers', () => {
    for (const kind of ['tunnel', 'bridge'] as const) {
      const { world, site } = first(kind === 'tunnel' ? 'alpine' : 'highlands', kind)
      const car = new CarPhysics(world)
      const s = site.s
      car.reset(s, car.lane)
      const road = world.road(s)
      const wall = crossingWall(world, site)
      car.x = road.x + Math.cos(road.yaw) * (wall.offset - 1.2)
      car.yaw = road.yaw - 0.5
      car.speed = 22
      car.suspension.reset(car)
      const push = {
        throttle: 0.6,
        boost: false,
        brake: 0,
        steer: 0,
        steeringSource: null,
        handbrake: false,
        regenBrake: 0,
      }
      let hit = false
      for (let i = 0; i < 120 && !hit; i++) {
        car.update(1 / 60, push, world.settings)
        hit = car.hits > 0
      }
      expect(hit).toBe(true)
      expect(car.hitMaterial).toBe(wall.material)
      const after = roadCoordinates(world, car.x, car.s)
      expect(Math.abs(after.distance)).toBeLessThan(wall.offset + 0.2)
    }
  })

  test('portals are solid either side of the opening', () => {
    const { world, site } = first('alpine', 'tunnel')
    const start = Math.floor(site.start / 120) * 120
    const solids = [start - 120, start, start + 120].flatMap((tile) =>
      crossingSolids(world, site, tile, 120),
    )
    const wall = crossingWall(world, site).offset
    for (const side of [-1, 1]) {
      const beside = solids.filter((solid) => {
        const frame = roadCoordinates(world, solid.x, solid.s)
        return frame.distance * side > wall && Math.abs(frame.s - site.start) < 2
      })
      expect(beside.length).toBeGreaterThan(6)
      expect(beside.every((solid) => solid.material === 'masonry')).toBe(true)
    }
  })

  test.each([
    ['alpine', 'tunnel'],
    ['fjord', 'bridge'],
    ['highlands', 'bridge'],
  ] as const)('autodrive runs cleanly through the %s %s', async (landscape, kind) => {
    const { site } = first(landscape, kind)
    const run = await prepare(
      { landscape, seed: defaults.seed },
      { start: site.start - 160, speed: 18, quiet: true, scenery: true },
    )
    clearRoad(run)
    const log = drive(run, 45)
    const outcome = report(run, log)
    expect(run.car.s).toBeGreaterThan(site.end + 60)
    expect(outcome.hits).toBe(0)
    expect(outcome.contacts).toBe(0)
    expect(outcome.offRoad).toBe(0)
    expect(outcome.rescues).toBe(0)
  })
})
