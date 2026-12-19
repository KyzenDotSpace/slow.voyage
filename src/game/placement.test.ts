import { expect, test } from 'bun:test'
import { boulderLayout, farFloraSites, floraSites } from './boulders'
import { crossingLook, endPost, weathered } from './crossing-build'
import { crossingAt, crossingClearing, crossingLayout } from './crossings'
import { landscapeProfiles } from './landscapes'
import { roadCoordinates } from './road'
import { creepLook } from './road-surface'
import { roadsidePlanting } from './roadside-planting'
import { creepSpot } from './terrain'
import { dryLand, onDryLand, scatteredPlants } from './woodland'
import { defaults, random, shoreHeight, World } from './world'

const fjord = new World({ ...defaults, landscape: 'fjord' })

test('roadside trees and shrubs keep their whole footprint on dry land above the shore', () => {
  let plants = 0
  for (let id = 0; id < 40; id++)
    for (const plant of roadsidePlanting(fjord, id, random(id * 977 + 3), false).plants) {
      plants++
      expect(onDryLand(fjord, plant.x, plant.s, plant.width / 2)).toBe(true)
    }
  expect(plants).toBeGreaterThan(200)
  const { shrubs } = scatteredPlants(fjord, fjord.road(1100).x - 200, 0, 400, 3000)
  expect(shrubs.length).toBeGreaterThan(50)
  for (const shrub of shrubs) expect(onDryLand(fjord, shrub.x, shrub.s, shrub.width / 2)).toBe(true)
  expect(shoreHeight + dryLand.margin).toBeGreaterThan(1)
})

test('flowering shrubs and ferns from the scene keep their spread out of the water too', () => {
  const kinds = landscapeProfiles.fjord.kinds
  let plants = 0
  for (let tile = 0; tile < 40; tile++) {
    const near = floraSites(fjord, tile * 100, 100, tile)
    const far = farFloraSites(fjord, fjord.road(tile * 100).x - 200, tile * 100, 400, 100, 1)
    for (const plant of [...near, ...far]) {
      const spec = kinds[plant.kind]
      if (!spec || spec.rock) continue
      plants++
      expect(onDryLand(fjord, plant.x, plant.s, plant.size * boulderLayout.plantReach)).toBe(true)
    }
  }
  expect(plants).toBeGreaterThan(300)
})

test('nothing grows on the approach embankments of a bridge, nor on the banks beside one over water', () => {
  let checked = 0
  for (let s = 0; s < 40000 && checked < 3; s += 40) {
    const site = crossingAt(fjord, s, 0)
    if (site?.kind !== 'bridge') continue
    s = site.end + 40
    checked++
    for (const along of [site.start - 20, site.end + 20, (site.start + site.end) / 2]) {
      const road = fjord.road(along)
      for (const side of [-1, 1])
        expect(crossingClearing(fjord, road.x + side * 8, along)).toBe(true)
    }
    if (site.water)
      for (const side of [-1, 1]) {
        const middle = (site.start + site.end) / 2
        expect(crossingClearing(fjord, fjord.road(middle).x + side * 45, middle)).toBe(true)
      }
    expect(crossingLayout.clearing.ends).toBeGreaterThanOrEqual(20)
  }
  expect(checked).toBeGreaterThan(0)
})

test('grass creeping onto the shoulder stays outside the road edge on curves', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const { halfWidth } = world.roadway
  const rng = random(13)
  let curved = 0
  for (let along = 13400; along < 13700; along += 0.5) {
    if (Math.abs(world.road(along).yaw) > 0.3) curved++
    for (const side of [-1, 1]) {
      const spot = creepSpot(world, along, side, rng())
      expect(Math.abs(roadCoordinates(world, spot.x, spot.s).distance)).toBeGreaterThan(
        halfWidth - creepLook.tuftInset - 0.02,
      )
    }
  }
  expect(curved).toBeGreaterThan(0)
})

test('bridge end posts are weathered below a pale coping instead of one flat bright block', () => {
  const post = weathered(crossingLook.concrete, endPost.weather)
  post.forEach((tone, index) => {
    expect(tone).toBeLessThan((crossingLook.concrete[index] ?? 0) - 0.1)
    expect(tone).toBeLessThan(crossingLook.coping[index] ?? 0)
  })
  expect(endPost.cap).toBeGreaterThan(0.1)
})
