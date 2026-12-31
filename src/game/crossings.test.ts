import { beforeAll, describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { footprints, railObstacles, type Trunk, underBridgeObstacles, wingPosts } from './collision'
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

  test('below a bridge the valley floor carries a car, and the deck never lifts it', () => {
    for (const landscape of ['alpine', 'forest', 'canyon'] as const) {
      const { world, site } = first(landscape, 'bridge')
      const { road, point, height } = at(world, site.s, 0)
      const floor = world.footing(point.x, point.s, height)
      expect(floor.onRoad).toBe(false)
      expect(Math.abs(floor.height - height)).toBeLessThan(0.5)
      for (const y of [road.y + 2, road.y, road.y - 1.6])
        expect(world.footing(point.x, point.s, y)).toEqual(world.surface(point.x, point.s, y))
      expect(world.surface(point.x, point.s, height).onRoad).toBe(true)
      const settings = { ...defaults, landscape }
      const car = new CarPhysics(world)
      car.trunks = () => []
      car.reset(site.s)
      car.y = floor.height + 1.8
      car.roll = 2.2
      let highest = 0
      for (let step = 0; step < 240; step++) {
        car.update(1 / 120, neutralInput, settings)
        highest = Math.max(highest, car.y - floor.height)
      }
      expect(highest).toBeLessThan(2.2)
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

  test('a car on a hill as high as the wall over a tunnel does not drive across the wall', () => {
    const settings = { ...defaults, landscape: 'jungle' as const, seed: 1, traffic: 'off' as const }
    const world = new World(settings)
    const face = sitesIn(world, 60000).find((site) => site.kind === 'tunnel')?.start ?? 0
    const road = world.road(face)
    const car = new CarPhysics(world)
    car.reset(face)
    car.x = road.x - Math.sin(road.yaw) * 12
    car.s = face + Math.cos(road.yaw) * 12
    car.y = world.height(car.x, car.s)
    car.yaw = road.yaw + Math.PI
    car.speed = 20
    car.suspension.reset(car)
    expect(car.y - road.y).toBeGreaterThan(crossingLayout.tunnel.portal - 0.5)
    for (let step = 0; step < 240; step++) car.update(1 / 60, neutralInput, settings)
    expect(car.y - road.y).toBeGreaterThan(crossingLayout.tunnel.crown)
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

  test('the ground beside a tunnel mouth has no upright step that the wall does not hide', () => {
    let mouths = 0
    for (const landscape of ['alpine', 'fjord', 'forest', 'jungle', 'canyon'] as const)
      for (const seed of [42, 226, 7, 2]) {
        const world = new World({ ...defaults, landscape, seed })
        for (const site of sitesIn(world, 32000).filter(({ kind }) => kind === 'tunnel')) {
          const reach = crossingWall(world, site).offset + crossingLayout.tunnel.wing
          for (const face of [site.start, site.end]) {
            mouths++
            const road = world.road(face)
            const height = (distance: number, along: number) =>
              world.height(
                road.x + Math.cos(road.yaw) * distance - Math.sin(road.yaw) * along,
                face + Math.sin(road.yaw) * distance + Math.cos(road.yaw) * along,
              )
            for (let distance = reach; distance <= 60; distance += 1)
              for (const side of [-1, 1])
                for (const along of [-20, -3, 0, 3, 20]) {
                  const step =
                    height(side * distance, along + 0.05) - height(side * distance, along - 0.05)
                  expect(Math.abs(step)).toBeLessThan(0.6)
                }
          }
        }
      }
    expect(mouths).toBeGreaterThan(60)
  })

  test.each(roadWidths)(
    'the wall over a tunnel mouth stands in the hill, with no gap behind it, on a %s road',
    (roadWidth) => {
      for (const landscape of ['alpine', 'canyon', 'fjord', 'jungle', 'forest'] as const) {
        const world = new World({ ...defaults, landscape, roadWidth })
        const site = sitesIn(world, 60000).find(({ kind }) => kind === 'tunnel')
        if (!site) throw new Error(`no tunnel in ${landscape}`)
        const { tileLength } = groundLayout
        const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
        const reach = crossingWall(world, site).offset + crossingLayout.tunnel.wing
        for (const [face, inward] of [
          [site.start, 1],
          [site.end, -1],
        ] as const) {
          const first = Math.floor((face - 6) / tileLength) * tileLength
          const drawn = new THREE.Group()
          for (const tile of new Set([first, Math.floor((face + 6) / tileLength) * tileLength])) {
            const ground = groundGeometry(world, tile, new THREE.Color(), new THREE.Color())
            const { body } = crossingParts(world, site, tile, tileLength)
            for (const part of [ground, body]) {
              if (!part) continue
              const mesh = new THREE.Mesh(part, material)
              mesh.position.z = first - tile
              drawn.add(mesh)
            }
          }
          drawn.updateMatrixWorld(true)
          const road = world.road(face)
          const top = (distance: number, along: number) => {
            const x = road.x + Math.cos(road.yaw) * distance - Math.sin(road.yaw) * along
            const s = face + Math.sin(road.yaw) * distance + Math.cos(road.yaw) * along
            const from = new THREE.Vector3(x, road.y + 80, first - s)
            const ray = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0))
            return ray.intersectObject(drawn)[0]?.point.y ?? Number.NEGATIVE_INFINITY
          }
          for (let distance = 0.4 - reach; distance < reach; distance += 1.3) {
            const hill = top(distance, inward * 3)
            for (let along = 0; along < 3; along += 0.35)
              expect(top(distance, inward * along)).toBeGreaterThan(hill - 1)
          }
        }
      }
    },
  )

  test('the solid front of the wall over a tunnel has no dents a corner could sink into', () => {
    const { post, spacing } = crossingLayout.tunnel
    expect(post - Math.sqrt(post ** 2 - (spacing / 2) ** 2)).toBeLessThan(0.06)
    const { world, site } = first('canyon', 'tunnel')
    for (const outward of [-1, 1] as const) {
      const face = outward < 0 ? site.start : site.end
      const { yaw, x } = world.road(face)
      const across = wingPosts(world, site, outward)
        .map((spot) => Math.cos(yaw) * (spot.x - x) + Math.sin(yaw) * (spot.s - face))
        .sort((a, b) => a - b)
      for (const [index, here] of across.entries()) {
        const next = across[index + 1]
        if (next === undefined || here * next < 0) continue
        expect(next - here).toBeLessThan(spacing + 1e-6)
      }
    }
  })

  test('from inside a tunnel no part of the wall over its mouth stands out into the road', () => {
    const { post, rows } = crossingLayout.tunnel
    const { world, site } = first('canyon', 'tunnel')
    const { offset } = crossingWall(world, site)
    for (const outward of [-1, 1] as const) {
      const face = outward < 0 ? site.start : site.end
      const { yaw, x } = world.road(face)
      const inner = wingPosts(world, site, outward).filter((spot) => {
        const along = Math.cos(yaw) * (spot.s - face) - Math.sin(yaw) * (spot.x - x)
        return along * outward < 0
      })
      expect(inner.length).toBeGreaterThan(rows.length)
      for (const spot of inner) {
        const across = Math.cos(yaw) * (spot.x - x) + Math.sin(yaw) * (spot.s - face)
        expect(Math.abs(across) - post).toBeGreaterThan(offset + 0.05)
      }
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

  test.each([-3, 0, 3])('the wall above an opening stops a car from the hill at %s m', (aside) => {
    const { world, site } = first('canyon', 'tunnel')
    for (const [face, outward] of [
      [site.start, -1],
      [site.end, 1],
    ] as const) {
      const car = new CarPhysics(world)
      const from = face - outward * 6
      const { road, point, height } = at(world, from, aside)
      car.reset(from, aside)
      car.x = point.x
      car.s = point.s
      car.y = height
      car.yaw = road.yaw + (outward < 0 ? Math.PI : 0)
      car.speed = 5
      for (let i = 0; i < 180; i++) car.update(1 / 60, neutralInput, world.settings)
      expect(car.hits).toBeGreaterThan(0)
      expect((roadCoordinates(world, car.x, car.s).s - face) * outward).toBeLessThan(0)
      expect(car.y - world.road(face).y).toBeGreaterThan(5)
    }
  })

  test.each([-9, -7, 7, 9])(
    'the wall beside an opening stops a car from the hill at %s m, loaded scenery or not',
    (aside) => {
      const { world, site } = first('canyon', 'tunnel')
      for (const [face, outward] of [
        [site.start, -1],
        [site.end, 1],
      ] as const) {
        const from = face - outward * 6
        const { road, point, height } = at(world, from, aside)
        const tile = Math.floor(face / 120) * 120
        const solids = [tile - 120, tile, tile + 120].flatMap((start) =>
          crossingSolids(world, site, start, 120),
        )
        expect(solids.length).toBeGreaterThan(0)
        const roll = (loaded: Trunk[]) => {
          const car = new CarPhysics(world)
          car.trunks = () => loaded
          car.reset(from, aside)
          car.x = point.x
          car.s = point.s
          car.y = height
          car.yaw = road.yaw + (outward < 0 ? Math.PI : 0)
          car.speed = 5
          car.suspension.reset(car)
          for (let i = 0; i < 360; i++) car.update(1 / 120, neutralInput, world.settings)
          return car
        }
        const car = roll([])
        expect(car.hits).toBeGreaterThan(0)
        expect((roadCoordinates(world, car.x, car.s).s - face) * outward).toBeLessThan(0)
        expect(world.height(car.x, car.s) - car.y).toBeLessThan(0.1)
        const loaded = roll(solids)
        expect([loaded.x, loaded.y, loaded.s, loaded.speed]).toEqual([
          car.x,
          car.y,
          car.s,
          car.speed,
        ])
      }
    },
  )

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
        for (const y of [Number.NEGATIVE_INFINITY, road.y - 0.6, road.y, road.y + 20])
          expect(world.footing(point.x, point.s, y).onRoad).toBe(true)
        const below = world.footing(point.x, point.s, road.y - 4)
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
          Object.assign(car, start, { y: world.footing(start.x, start.s, road.y - 6).height })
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

test('nothing under the edge of a bridge stops a car, and the edge itself does', () => {
  let tried = 0
  for (const landscape of landscapeIds.filter((id) => id !== 'desert'))
    for (const seed of [1, 7]) {
      const world = new World({ ...defaults, landscape, seed })
      for (const site of sitesIn(world, 60000).filter(({ kind }) => kind === 'bridge')) {
        const { railOffset } = world.roadway
        for (let s = site.start + 4; s < site.end - 4; s += 4)
          for (const side of [-1, 1])
            for (const turn of [0, Math.PI / 2]) {
              const { road, point } = at(world, s, side * (railOffset - 0.4))
              const pose = { x: point.x, s: point.s, yaw: road.yaw + turn }
              const low = road.y - crossingLayout.bridge.deck[site.style]
              const edge = (y: number) =>
                railObstacles(world, { ...pose, y }, footprints.touring).length
              expect(edge(low - 1.8)).toBe(0)
              expect(edge(low - 0.5)).toBeGreaterThan(0)
              expect(edge(road.y)).toBeGreaterThan(0)
              tried++
            }
      }
    }
  expect(tried).toBeGreaterThan(1000)
})

test('a car in the gorge drives out from under the bridge without a touch', () => {
  let tried = 0
  for (const landscape of ['forest', 'canyon', 'highlands'] as const)
    for (const seed of [1, 7]) {
      const settings = { ...defaults, landscape, seed }
      const world = new World(settings)
      for (const site of sitesIn(world, 60000).filter(({ kind }) => kind === 'bridge')) {
        const piers = bridgePiers(world, site).map((pier) => pier.s)
        const stops = [site.start, ...piers, site.end]
        const middles = piers.slice(1).map((s, index) => (s + (stops[index + 1] ?? s)) / 2)
        for (const s of middles)
          for (const side of [-1, 1]) {
            const { road, point, height } = at(world, s, 0)
            if (height > road.y - 8) continue
            const car = new CarPhysics(world)
            car.trunks = () => [{ ...point, radius: 4, top: road.y + 1.5, material: 'car' }]
            car.reset(s)
            Object.assign(car, { ...point, y: height, yaw: road.yaw - (side * Math.PI) / 2 })
            car.suspension.reset(car)
            car.speed = 12
            for (let time = 0; time < 1; time += 1 / 120)
              car.update(1 / 120, neutralInput, settings)
            expect(car.hits).toBe(0)
            const across = roadCoordinates(world, car.x, car.s).distance
            expect(across * side).toBeGreaterThan(world.roadway.railOffset)
            tried++
          }
      }
    }
  expect(tried).toBeGreaterThan(10)
})
