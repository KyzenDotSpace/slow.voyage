import { beforeAll, describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { footprints, underBridgeObstacles } from './collision'
import { neutralInput } from './controls'
import { crossingParts, crossingSolids } from './crossing-build'
import {
  bridgePiers,
  type Crossing,
  channelPoint,
  crossingAt,
  crossingLayout,
  crossingOn,
  crossingWall,
} from './crossings'
import { groundGeometry } from './ground'
import { groundLayout } from './ground-grid'
import { landscapeIds } from './landscapes'
import { CarPhysics } from './physics'
import { roadCoordinates, roadPoint, roadWidths } from './road'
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

  test.each(roadWidths)(
    'the rock cut stays clear of the portal opening on a %s road',
    (roadWidth) => {
      for (const landscape of ['alpine', 'canyon', 'fjord', 'jungle', 'forest'] as const) {
        const world = new World({ ...defaults, landscape, roadWidth })
        const site = sitesIn(world, 60000).find((candidate) => candidate.kind === 'tunnel')
        if (!site) throw new Error(`no tunnel in ${landscape}`)
        const wall = crossingWall(world, site).offset
        for (const [face, outward] of [
          [site.start, -1],
          [site.end, 1],
        ] as const)
          for (let out = 0.1; out <= 8; out += 0.4)
            for (const distance of [-wall, -wall + 0.5, wall - 0.5, wall]) {
              const { road, height } = at(world, face + outward * out, distance)
              expect(height - road.y).toBeLessThan(0.3)
            }
      }
    },
  )

  test.each(roadWidths)('no ground crosses the tunnel opening on a %s road', (roadWidth) => {
    for (const landscape of ['alpine', 'canyon', 'fjord', 'jungle', 'forest'] as const) {
      const world = new World({ ...defaults, landscape, roadWidth })
      const wall = world.roadway.halfWidth + crossingLayout.tunnel.wall
      for (const site of sitesIn(world, 60000).filter(({ kind }) => kind === 'tunnel'))
        for (const face of [site.start, site.end]) {
          const first = Math.floor((face - 8) / groundLayout.tileLength) * groundLayout.tileLength
          for (const tile of [first, first + groundLayout.tileLength]) {
            const ground = groundGeometry(world, tile, new THREE.Color(), new THREE.Color())
            const mesh = new THREE.Mesh(
              ground,
              new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
            )
            for (const distance of [-wall + 0.15, -wall / 2, 0, wall / 2, wall - 0.15])
              for (const rise of [0.7, 2, 3.4]) {
                const from = roadPoint(world.road(face - 8), face - 8, distance)
                const to = roadPoint(world.road(face + 8), face + 8, distance)
                const origin = new THREE.Vector3(from.x, from.y + rise, tile - from.s)
                const end = new THREE.Vector3(to.x, to.y + rise, tile - to.s)
                const reach = origin.distanceTo(end)
                const ray = new THREE.Raycaster(origin, end.sub(origin).normalize(), 0, reach)
                expect(ray.intersectObject(mesh)).toHaveLength(0)
              }
            ground.dispose()
          }
        }
    }
  })

  test.each(roadWidths)(
    'the lining and the portal never share a surface on a %s road',
    (roadWidth) => {
      const world = new World({ ...defaults, landscape: 'jungle', roadWidth })
      const site = sitesIn(world, 60000).find((candidate) => candidate.kind === 'tunnel')
      if (!site) throw new Error('no tunnel in jungle')
      const start = site.start - 20
      const { body } = crossingParts(world, site, start, site.end - site.start + 40)
      if (!body) throw new Error('no tunnel body')
      const mesh = new THREE.Mesh(body, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
      const { thickness } = crossingLayout.tunnel
      for (const [face, outward] of [
        [site.start, -1],
        [site.end, 1],
      ] as const)
        for (let out = -0.6; out < thickness - 0.15; out += 0.09)
          for (const rise of [0.6, 2, 3.2, 5])
            for (const side of [-1, 1]) {
              const s = face + outward * out
              const road = world.road(s)
              const ray = new THREE.Raycaster(
                new THREE.Vector3(road.x, road.y + rise, start - s),
                new THREE.Vector3(side * Math.cos(road.yaw), 0, -side * Math.sin(road.yaw)),
              )
              const [first, second] = ray.intersectObject(mesh)
              expect(first).toBeDefined()
              if (first && second) expect(second.distance - first.distance).toBeGreaterThan(0.025)
            }
    },
  )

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

  test('a river winds out from under the bridge and joins open water on both sides', () => {
    for (const landscape of ['fjord', 'highlands'] as const) {
      const world = new World({ ...defaults, landscape })
      const site = sitesIn(world, 60000).find((candidate) => candidate.water)
      if (!site) throw new Error(`no river in ${landscape}`)
      const [left, right] = site.outlets
      for (const [side, mouth] of [
        [-1, left],
        [1, right],
      ] as const) {
        const { reach, step } = crossingLayout.bridge.outlet
        expect(mouth).toBeLessThanOrEqual(reach + step)
        for (let away = 8; away <= mouth - step; away += 4) {
          const point = channelPoint(world, site, side * away)
          expect(world.height(point.x, point.s)).toBeLessThan(0.01)
        }
      }
    }
  })

  test('a dry gorge shallows into a wash and leaves the far ground untouched', () => {
    const { world, site } = first('canyon', 'bridge')
    expect(site.water).toBe(false)
    const road = world.road(site.s)
    const { wash, dry } = crossingLayout.bridge
    for (let along = site.start - 60; along <= site.end + 60; along += 6)
      for (const side of [-1, 1]) {
        const mid = roadPoint(road, along, side * 260)
        expect(world.wild(mid.x, mid.s) - world.height(mid.x, mid.s)).toBeLessThanOrEqual(
          wash + 0.01,
        )
        const far = roadPoint(road, along, side * (dry[0] + dry[1] + 10))
        expect(world.height(far.x, far.s)).toBeCloseTo(world.wild(far.x, far.s), 3)
      }
  })

  test('the ground beside a tunnel approach rises into the spur without a cliff', () => {
    for (const landscape of ['alpine', 'canyon', 'fjord'] as const) {
      const { world, site } = first(landscape, 'tunnel')
      for (const distance of [-180, -120, -60, 60, 120, 180])
        for (const from of [site.start - 140, site.end]) {
          let last = Number.NaN
          for (let s = from; s <= from + 140; s += 2) {
            const { height } = at(world, s, distance)
            if (Number.isFinite(last)) expect(Math.abs(height - last)).toBeLessThan(10)
            last = height
          }
        }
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

test('a low bridge with the sea on one side crosses a creek that runs out to it', () => {
  for (const [landscape, seed, stretch] of [
    ['fjord', 7, 1],
    ['fjord', 3, 7],
    ['highlands', 7, 21],
  ] as const) {
    const world = new World({ ...defaults, landscape, seed })
    const site = crossingOn(world, stretch)
    expect(site?.kind).toBe('bridge')
    expect(site?.water).toBe(true)
    if (!site) continue
    expect(site.outlets).toContain(crossingLayout.bridge.outlet.inlet)
    const sea = site.outlets[0] === crossingLayout.bridge.outlet.inlet ? 1 : -1
    for (let away = 0; away <= Math.max(...site.outlets); away += 8) {
      const point = channelPoint(world, site, sea * away)
      expect(world.height(point.x, point.s)).toBeLessThan(0)
    }
    expect(world.road(site.s).y - Math.max(0, at(world, site.s, 0).height)).toBeGreaterThan(8)
  }
})

test('a dry gorge never cuts down to the sea', () => {
  for (const [landscape, seed, stretch] of [
    ['forest', 133, 21],
    ['jungle', 341, 6],
  ] as const) {
    const world = new World({ ...defaults, landscape, seed })
    const site = crossingOn(world, stretch)
    expect(site?.kind).toBe('bridge')
    expect(site?.water).toBe(false)
    if (!site) continue
    let lowest = Number.POSITIVE_INFINITY
    for (let s = site.start; s <= site.end; s += 3)
      for (let distance = -30; distance <= 30; distance += 3)
        lowest = Math.min(lowest, at(world, s, distance).height)
    expect(lowest).toBeGreaterThan(crossingLayout.bridge.dryFloor - 0.2)
  }
})

test('a bridge deck carries whatever is on it and leaves the gorge below to those who are under it', () => {
  for (const landscape of landscapeIds.filter((id) => id !== 'desert')) {
    const { world, site } = first(landscape, 'bridge')
    for (let s = site.start + 1; s < site.end; s += 3)
      for (const distance of [-3, 0, 3]) {
        const { road, point } = at(world, s, distance)
        for (const y of [Number.NEGATIVE_INFINITY, road.y - 1.6, road.y, road.y + 20])
          expect(world.surface(point.x, point.s, y).onRoad).toBe(true)
        const below = world.surface(point.x, point.s, road.y - 3)
        expect(below.onRoad).toBe(false)
        expect(below.height).toBeLessThan(road.y + 0.3)
      }
  }
})

test('a vehicle under a bridge is never lifted onto the deck', () => {
  for (const vehicle of ['bus', 'supercar', 'pickup'] as const)
    for (const [roll, speed] of [
      [0, 24],
      [0, 8],
      [2.2, 24],
      [-2.2, 14],
    ] as const) {
      const settings = { ...defaults, landscape: 'canyon' as const, vehicle }
      const world = new World(settings)
      const site = sitesIn(world, 60000).find((candidate) => candidate.kind === 'bridge')
      if (!site) throw new Error('no bridge')
      const { road, point } = at(world, site.s, 9)
      const car = new CarPhysics(world)
      car.trunks = () => []
      car.reset(site.s)
      Object.assign(car, { x: point.x, s: point.s, y: road.y - 6 })
      Object.assign(car, { roll, yaw: road.yaw + 0.25, speed })
      let height = car.y
      let rise = 0
      for (let time = 0; time < 8; time += 1 / 120) {
        car.update(1 / 120, neutralInput, settings)
        rise = Math.max(rise, car.y - height)
        height = car.y
      }
      expect(rise).toBeLessThan(0.6)
    }
})

test('the piers of a bridge stop a car in the gorge and never one on the deck', () => {
  let tried = 0
  for (const landscape of ['forest', 'canyon'] as const)
    for (const seed of [1, 7]) {
      const settings = { ...defaults, landscape, seed }
      const world = new World(settings)
      const sites = sitesIn(world, 80000).filter((site) => site.kind === 'bridge' && !site.water)
      for (const site of sites.slice(0, 3))
        for (const pier of bridgePiers(world, site)) {
          const aside = site.style === 'stone' ? 0 : world.roadway.halfWidth - 1
          const { road, point } = at(world, pier.s, aside)
          const car = new CarPhysics(world)
          car.trunks = () => []
          car.reset(pier.s)
          expect(
            underBridgeObstacles(
              world,
              { x: car.x, s: car.s, yaw: car.yaw, y: car.y },
              footprints.touring,
            ),
          ).toEqual([])
          const start = {
            x: point.x + Math.cos(road.yaw) * 14,
            s: point.s + Math.sin(road.yaw) * 14,
          }
          Object.assign(car, start, { y: world.surface(start.x, start.s, road.y - 6).height })
          Object.assign(car, { yaw: road.yaw + Math.PI / 2 })
          car.suspension.reset(car)
          car.speed = 15
          let nearest = Number.POSITIVE_INFINITY
          for (let time = 0; time < 2; time += 1 / 120) {
            car.update(1 / 120, neutralInput, settings)
            nearest = Math.min(nearest, Math.hypot(car.x - point.x, car.s - point.s))
          }
          expect(car.hits).toBeGreaterThan(0)
          expect(nearest).toBeGreaterThan(2)
          tried++
        }
    }
  expect(tried).toBeGreaterThan(4)
})
