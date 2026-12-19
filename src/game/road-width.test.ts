import { describe, expect, test } from 'bun:test'
import { planBoulders, planPlants } from './boulders'
import { footprints, outline, railFaces, railObstacles } from './collision'
import { exitLane } from './garage-route'
import { garageClearing, garageFrame, garageLayout, garagePoint, garagesNear } from './garages'
import { groundOffsets } from './ground-grid'
import { guardRails } from './guard-rail'
import { placeMember, planSlot } from './life'
import { CarPhysics } from './physics'
import {
  guardrailAt,
  type RoadWidth,
  roadCoordinates,
  roadLayout,
  roadLevel,
  roadPoint,
  roadWidths,
  roadways,
} from './road'
import { levelBed, roadConditionAt, roadConditionLayout } from './road-condition'
import { delineators } from './roadside'
import { decodeSettings } from './settings'
import { encodeSpot } from './share'
import { garageInReach } from './workshop'
import { defaults, random, World } from './world'

const worldOf = (roadWidth: RoadWidth, landscape = defaults.landscape) =>
  new World({ ...defaults, landscape, roadWidth })

describe('road width', () => {
  test('narrow is the old lane, normal is the roomier default and wide is a highway', () => {
    expect(defaults.roadWidth).toBe('normal')
    expect(roadways.narrow.halfWidth).toBe(3)
    expect(roadways.normal.halfWidth).toBe(4)
    expect(roadways.wide.halfWidth).toBe(5.5)
    for (const width of roadWidths) {
      const roadway = roadways[width]
      expect(decodeSettings({ roadWidth: width }).roadWidth).toBe(width)
      expect(worldOf(width).roadway).toBe(roadway)
      expect(roadway.railOffset).toBeCloseTo(roadway.halfWidth + roadLayout.railGap, 9)
      expect(roadway.widening).toBeCloseTo(roadway.halfWidth - roadways.narrow.halfWidth, 9)
      expect(roadway.lane).toBeLessThan(roadway.halfWidth - roadway.edgeInset)
    }
    expect(decodeSettings({ roadWidth: 'motorway' }).roadWidth).toBe('normal')
    expect(decodeSettings({}).roadWidth).toBe('normal')
  })

  test('a link to a spot names the road, not how wide a driver likes it', () => {
    const spot = { landscape: 'fjord' as const, seed: 7, distance: 4200 }
    expect(encodeSpot(spot)).toBe('#fjord-7@4.2')
    for (const width of roadWidths) {
      const world = worldOf(width, 'fjord')
      const narrow = worldOf('narrow', 'fjord')
      for (const s of [0, 4200, 90000]) expect(world.road(s)).toEqual(narrow.road(s))
    }
  })

  test('the bus and the supercar sit in a normal lane with room to spare on both sides', () => {
    const spare = (width: RoadWidth, halfWidth: number) => {
      const { lane, halfWidth: edge, edgeInset } = roadways[width]
      const line = edge - edgeInset - roadLayout.edgeWidth / 2
      return Math.min(lane - halfWidth - roadLayout.centerWidth / 2, line - lane - halfWidth)
    }
    for (const vehicle of ['bus', 'supercar'] as const) {
      const body = footprints[vehicle].halfWidth
      expect(spare('narrow', body)).toBeLessThan(0.4)
      expect(spare('normal', body)).toBeGreaterThan(0.6)
      expect(spare('wide', body)).toBeGreaterThan(0.6)
      expect(spare('normal', body)).toBeGreaterThan(spare('narrow', body) + 0.45)
    }
  })

  test.each(roadWidths)('the %s pavement, verge and terrain all start where it ends', (width) => {
    for (const landscape of ['highlands', 'alpine', 'desert'] as const) {
      const world = worldOf(width, landscape)
      const { halfWidth } = world.roadway
      const offsets = groundOffsets(world.roadway)
      for (const edge of [halfWidth, halfWidth + roadLayout.verge]) {
        expect(offsets).toContain(edge)
        expect(offsets).toContain(-edge)
      }
      for (const s of [-1200, 180, 450, 5000, 16280]) {
        const road = world.road(s)
        for (const side of [-1, 1]) {
          const inside = roadPoint(road, s, side * (halfWidth - 0.05))
          const outside = roadPoint(road, s, side * (halfWidth + 0.05))
          const verge = roadPoint(road, s, side * (halfWidth + roadLayout.verge))
          expect(world.surface(inside.x, inside.s).onRoad).toBe(true)
          expect(world.surface(outside.x, outside.s).onRoad).toBe(false)
          expect(world.height(verge.x, verge.s)).toBeCloseTo(
            roadLevel(road, side * (halfWidth + roadLayout.verge), world.roadway) -
              roadLayout.surfaceRecess,
            6,
          )
          expect(world.sandy(20, side * (halfWidth + roadLayout.shoulder - 0.01))).toBe(false)
        }
      }
    }
  })

  test.each(roadWidths)(
    '%s rails, their collision faces and marker posts follow the edge',
    (width) => {
      const world = worldOf(width, 'alpine')
      const { railOffset, halfWidth } = world.roadway
      const faces = railFaces(world.roadway)
      expect(faces.inner).toBeGreaterThan(halfWidth)
      expect(faces.inner).toBeLessThan(railOffset)
      expect(faces.outer).toBeGreaterThan(railOffset)
      let beams = 0
      let posts = 0
      for (let start = 0; start < 3600; start += 120) {
        for (const part of guardRails(world, start, 120)) {
          const position = part.getAttribute('position')
          for (let index = 0; index < position.count; index++) {
            const frame = roadCoordinates(world, position.getX(index), start - position.getZ(index))
            expect(Math.abs(frame.distance)).toBeGreaterThan(railOffset - 0.01)
            expect(Math.abs(frame.distance)).toBeLessThan(railOffset + 0.45)
          }
          beams++
          part.dispose()
        }
        const stakes = delineators(world, start, 120)
        for (const spot of stakes.spots) {
          expect(Math.abs(roadCoordinates(world, spot.x, spot.s).distance)).toBeGreaterThan(
            railOffset + 0.3,
          )
          posts++
        }
        for (const part of [...stakes.posts, ...stakes.reflectors]) part.dispose()
      }
      expect(beams).toBeGreaterThan(20)
      expect(posts).toBeGreaterThan(10)
      let railed = 0
      for (let s = 0; s < 3600 && !railed; s += roadLayout.railSegmentLength)
        for (const side of [-1, 1]) if (guardrailAt(world, s, side)) railed = side * (s + 2.5)
      const side = Math.sign(railed)
      const s = Math.abs(railed)
      const body = footprints.touring
      const road = world.road(s)
      const clear = roadPoint(road, s, side * (faces.inner - body.halfWidth - 0.2))
      const touching = roadPoint(road, s, side * (faces.inner - body.halfWidth + 0.2))
      expect(railObstacles(world, { ...clear, yaw: road.yaw }, body)).toEqual([])
      expect(railObstacles(world, { ...touching, yaw: road.yaw }, body).length).toBe(1)
    },
  )

  test.each(roadWidths)('%s garages stand back from the kerb and leave the road alone', (width) => {
    for (const landscape of ['highlands', 'desert', 'jungle'] as const) {
      const world = worldOf(width, landscape)
      const { halfWidth, widening } = world.roadway
      const garages = garagesNear(world, 9000, 9000)
      expect(garages.length).toBeGreaterThanOrEqual(2)
      for (const garage of garages) {
        const frame = garageFrame(world, garage)
        const origin = roadCoordinates(world, frame.x, frame.s)
        expect(origin.distance * garage.side).toBeCloseTo(widening, 5)
        expect(origin.s).toBeCloseTo(garage.s, 5)
        const door = garagePoint(frame, garageLayout.bay.u, garageLayout.front)
        expect(Math.abs(roadCoordinates(world, door.x, door.s).distance) - halfWidth).toBeCloseTo(
          garageLayout.front - roadways.narrow.halfWidth,
          1,
        )
        const yard = garagePoint(frame, 0, 8)
        expect(garageClearing(world, yard.x, yard.s)).toBe(true)
        for (let along = -40; along <= 40; along += 8) {
          const road = world.road(garage.s + along)
          for (const offset of [-1, -0.5, 0, 0.5, 1]) {
            const across = offset * (halfWidth + roadLayout.verge)
            const point = roadPoint(road, garage.s + along, across)
            expect(world.height(point.x, point.s)).toBeCloseTo(
              roadLevel(road, across, world.roadway) - roadLayout.surfaceRecess,
              6,
            )
            if (Math.abs(offset) < 1) expect(garageClearing(world, point.x, point.s)).toBe(false)
          }
        }
        const road = world.road(garage.s)
        for (const lane of [-1, 1]) {
          const spot = roadPoint(road, garage.s, lane * world.roadway.lane)
          expect(garageInReach(world, spot.x, spot.s, 0)?.id).toBe(garage.id)
        }
        const beyond = roadPoint(road, garage.s, -garage.side * (halfWidth + 3))
        expect(garageInReach(world, beyond.x, beyond.s, 0)).toBeNull()
        for (const direction of [1, -1] as const) {
          const leaving = exitLane(garage.side, direction, world.roadway) + widening
          expect(leaving).toBeCloseTo(garage.side * direction * world.roadway.lane, 9)
        }
      }
    }
  })

  test.each(roadWidths)('%s keeps walkers, herds, rocks and plants off the pavement', (width) => {
    for (const landscape of ['highlands', 'forest'] as const) {
      const world = worldOf(width, landscape)
      const { halfWidth, railOffset } = world.roadway
      let walkers = 0
      for (let slot = 0; slot < 260; slot++) {
        const plan = planSlot(world, slot, 'lively')
        if (!plan) continue
        for (const member of plan.members)
          for (const time of [0, 31, 96.5]) {
            const far = { x: world.road(0).x + 900, s: -900 }
            const spot = placeMember(world, plan, member, time, far)
            const offset = Math.abs(roadCoordinates(world, spot.x, spot.s).distance)
            expect(offset).toBeGreaterThan(plan.walkers ? railOffset + 0.5 : halfWidth + 0.9)
            if (plan.walkers) walkers++
          }
      }
      expect(walkers).toBeGreaterThan(10)
      for (let tile = 0; tile < 20; tile++) {
        for (const rock of planBoulders(world, tile * 120, 120, random(tile * 613 + 5)))
          expect(Math.abs(roadCoordinates(world, rock.x, rock.s).distance)).toBeGreaterThan(
            railOffset + rock.radius,
          )
        for (const plant of planPlants(world, tile * 120, 120, random(tile * 389 + 11)))
          expect(Math.abs(roadCoordinates(world, plant.x, plant.s).distance)).toBeGreaterThan(
            railOffset,
          )
      }
    }
  })

  test.each(roadWidths)('%s wear gathers in the wheel tracks and never stretches', (width) => {
    const roadway = roadways[width]
    const cell = (roadway.halfWidth * 2) / roadConditionLayout.columns
    expect(cell).toBeLessThan(0.25)
    let weight = 0
    let reach = 0
    let widest = 0
    for (let s = 0; s < roadConditionLayout.span; s += 0.4) {
      let run = 0
      for (let distance = -roadway.halfWidth; distance <= roadway.halfWidth; distance += 0.1) {
        const damage = roadConditionAt(levelBed(defaults.seed, roadway), s, distance).damage
        run = damage > 0.6 ? run + 0.1 : 0
        widest = Math.max(widest, run)
        if (damage < 0.6) continue
        weight += damage
        reach += damage * Math.abs(distance)
      }
    }
    expect(weight).toBeGreaterThan(50)
    expect(Math.abs(reach / weight - (roadway.lane - 0.12))).toBeLessThan(0.3)
    expect(widest).toBeLessThan(2.2)
  })

  test.each(roadWidths)(
    'autodrive holds the %s road for a minute and never touches a rail',
    (width) => {
      for (const landscape of ['highlands', 'alpine', 'canyon'] as const) {
        const settings = { ...defaults, landscape, roadWidth: width }
        const world = new World(settings)
        const car = new CarPhysics(world)
        car.reset(900)
        const body = footprints[settings.vehicle]
        let widest = 0
        for (let step = 0; step < 60 * 120; step++) {
          car.update(1 / 120, car.autoInput(26), settings)
          for (const point of outline(body)) {
            const x = car.x + point.localX * Math.cos(car.yaw) - point.localS * Math.sin(car.yaw)
            const s = car.s + point.localX * Math.sin(car.yaw) + point.localS * Math.cos(car.yaw)
            widest = Math.max(widest, Math.abs(roadCoordinates(world, x, s).distance))
          }
          if (step > 240) expect(car.offroad).toBe(false)
        }
        expect(car.s).toBeGreaterThan(900 + 60 * 15)
        expect(widest).toBeLessThan(world.roadway.halfWidth - world.roadway.edgeInset)
        expect(car.hits).toBe(0)
      }
    },
    120000,
  )
})
