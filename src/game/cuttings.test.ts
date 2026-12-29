import { expect, test } from 'bun:test'
import { canyonTalusSteps } from './canyon-talus'
import { cutFaces, cutLands } from './cut-face'
import { cuttingLayout, planCuttings } from './cuttings'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { roadCoordinates } from './road'
import { finished } from './steps'
import { looseTrail, stonesFor } from './terrain'
import { defaults, random, World } from './world'

test.each(landscapeIds)('%s builds its cuttings only from rocks it defines', (landscape) => {
  const scene = landscapeProfiles[landscape]
  for (const kind of scene.cutting ?? []) expect(scene.kinds[kind]?.rock).toBe(true)
})

function stretch(landscape: (typeof landscapeIds)[number], from: number, to: number) {
  const world = new World({ ...defaults, landscape })
  const rocks = []
  for (let start = from; start < to; start += 120)
    rocks.push(...planCuttings(world, start, 120, random(start)))
  return { world, rocks }
}

test('alpine road cuttings face the road with rock on the uphill side only', () => {
  const { world, rocks } = stretch('alpine', 0, 4800)
  expect(rocks.length).toBeGreaterThan(60)
  for (const rock of rocks) {
    const { distance, road } = roadCoordinates(world, rock.x, rock.s)
    expect(Math.abs(distance) - rock.radius).toBeGreaterThan(world.roadway.halfWidth + 0.6)
    expect(world.height(rock.x, rock.s)).toBeGreaterThan(road.y)
  }
})

test('canyon, desert and highlands have no rock face, and the highlands keep piled boulders', () => {
  const kept = landscapeIds.filter((landscape) => !cutLands.includes(landscape))
  expect(kept).toEqual(['highlands', 'desert', 'canyon'])
  for (const landscape of kept)
    for (let start = 0; start < 9600; start += 1200)
      expect(cutFaces(stretch(landscape, start, 0).world, start, 1200)).toEqual([])
  const { rocks } = stretch('highlands', 0, 9600)
  const { least, most } = cuttingLayout.pile
  expect(rocks.filter(({ size }) => size > least).length).toBeGreaterThan(20)
  expect(Math.max(...rocks.map(({ size }) => size))).toBeLessThan(most * 1.4)
  const canyon = stretch('canyon', 0, 9600)
  expect(canyon.rocks).toEqual(finished(canyonTalusSteps(canyon.world, 0, 9600)))
})

test('gaps in an alpine cutting are grown over with shrubs instead of left bare', () => {
  const { world, rocks } = stretch('alpine', 0, 9600)
  const scene = landscapeProfiles.alpine
  const cover = rocks.filter((rock) => !scene.kinds[rock.kind]?.rock)
  expect(cover.length).toBeGreaterThan(40)
  for (const plant of cover) {
    expect(scene.cover).toContain(plant.kind)
    const { distance, road } = roadCoordinates(world, plant.x, plant.s)
    expect(Math.abs(distance)).toBeGreaterThan(world.roadway.halfWidth + 2)
    expect(world.height(plant.x, plant.s)).toBeGreaterThan(road.y)
    const surface = world.surface(plant.x, plant.s)
    expect(Math.hypot(surface.slopeX, surface.slopeS)).toBeLessThanOrEqual(
      cuttingLayout.cover.steepest,
    )
  }
})

test.each(landscapeIds)(
  '%s covers cutting gaps only with kinds it defines and every cover rock collides',
  (landscape) => {
    const scene = landscapeProfiles[landscape]
    for (const name of scene.cover ?? []) {
      const kind = scene.kinds[name]
      expect(kind).toBeDefined()
      if (kind?.rock) expect(kind.solid).toBeGreaterThan(0)
    }
  },
)

test('cuttings stay put for a seed and leave the road open when rocks are switched off', () => {
  const first = stretch('highlands', 0, 2400).rocks
  expect(stretch('highlands', 0, 2400).rocks).toEqual(first)
  const world = new World({ ...defaults, landscape: 'highlands', rocks: false })
  expect(planCuttings(world, 0, 2400, random(3))).toEqual([])
})

test.each(['alpine', 'forest', 'jungle', 'highlands', 'fjord'] as const)(
  '%s cuts rock where its road climbs through hills',
  (landscape) => {
    expect(stretch(landscape, 0, 6000).rocks.length).toBeGreaterThan(100)
  },
)

test.each(['alpine', 'fjord'] as const)(
  '%s grows cover in its cutting gaps in summer and none under winter snow',
  (landscape) => {
    const scene = landscapeProfiles[landscape]
    const plants = (season: 'summer' | 'winter') => {
      const world = new World({ ...defaults, landscape, season })
      const list = []
      for (let start = 0; start < 24000; start += 120)
        list.push(...planCuttings(world, start, 120, random(start)))
      return list.filter((rock) => !scene.kinds[rock.kind]?.rock)
    }
    expect(plants('summer').length).toBeGreaterThan(20)
    expect(plants('winter')).toEqual([])
  },
)

test('a cutting foot gathers loose scree that the car hits, and its joints sprout plants', () => {
  const { world, rocks } = stretch('alpine', 0, 9600)
  const scene = landscapeProfiles.alpine
  const lane = world.roadway.halfWidth + 0.8 + cuttingLayout.setback
  const scree = rocks.filter(
    (rock) =>
      scene.rocks.small.includes(rock.kind) &&
      rock.size <= cuttingLayout.scree.size[1] &&
      Math.abs(roadCoordinates(world, rock.x, rock.s).distance) <
        lane + cuttingLayout.scree.reach + 0.5,
  )
  expect(scree.length).toBeGreaterThan(60)
  for (const stone of scree) {
    expect(stone.radius).toBeGreaterThan(0)
    expect(stone.rise).toBeGreaterThan(0)
  }
  const joints = rocks.filter(
    (rock) =>
      !scene.kinds[rock.kind]?.rock &&
      Math.abs(roadCoordinates(world, rock.x, rock.s).distance) <
        lane + cuttingLayout.near.at * cuttingLayout.joint.inset + 0.5,
  )
  expect(joints.length).toBeGreaterThan(10)
  const detail = rocks.filter((rock) => rock.detail)
  expect(detail.length).toBeGreaterThan(scree.length * 0.8)
  for (const rock of detail)
    expect(rock.size).toBeLessThanOrEqual(cuttingLayout.scree.size[1] + 0.5)
  for (const gap of [0, 1]) {
    expect(stonesFor(rocks, gap, false).loose).toHaveLength(detail.length)
    expect(stonesFor(rocks, gap, false).fixed).toHaveLength(rocks.length - detail.length)
  }
  for (const gap of [-1, -2, 2, 4]) {
    expect(stonesFor(rocks, gap, false).loose).toEqual([])
    expect(stonesFor(rocks, gap, false).fixed).toHaveLength(rocks.length - detail.length)
  }
  expect(stonesFor(rocks, 9, false).fixed).toEqual([])
})

test('loose stones beside the camera stay until the car is well into the next section', () => {
  const loose = { kind: 'x', x: 0, s: 0, yaw: 0, size: 1, radius: 0, rise: 0, detail: true }
  for (const into of [0, 8, looseTrail - 1])
    expect(stonesFor([loose], -1, false, into).loose).toEqual([loose])
  expect(stonesFor([loose], -1, false, looseTrail).loose).toEqual([])
  expect(stonesFor([loose], -2, false, 0).loose).toEqual([])
  expect(looseTrail).toBeGreaterThan(15)
})
