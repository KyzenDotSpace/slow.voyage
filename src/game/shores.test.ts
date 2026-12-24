import { expect, test } from 'bun:test'
import { type Landscape, landscapeIds } from './landscapes'
import { roadCoordinates } from './road'
import {
  boatsIn,
  houseSolidity,
  housesIn,
  shoreGeometry,
  shoreLayout,
  shoreSolids,
  type Village,
  villageClearing,
  villagesIn,
} from './shores'
import { defaults, shoreHeight, World } from './world'

const lakeside = ['fjord', 'alpine', 'highlands', 'forest'] as const

function along(world: World, length: number) {
  const villages: Village[] = []
  for (let s = 0; s < length; s += 400) {
    const x = world.road(s + 200).x
    villages.push(...villagesIn(world, x - 1500, s, 3000, 400))
  }
  return villages
}

const worlds = Object.fromEntries(
  lakeside.map((landscape) => [landscape, new World({ ...defaults, landscape })]),
) as Record<(typeof lakeside)[number], World>

const found = Object.fromEntries(
  lakeside.map((landscape) => [landscape, along(worlds[landscape], 12000)]),
) as Record<(typeof lakeside)[number], Village[]>

test('lakeside landscapes gather villages on the far shores', () => {
  for (const landscape of lakeside) {
    expect(found[landscape].length).toBeGreaterThanOrEqual(5)
    const houses = found[landscape].reduce((sum, village) => sum + village.houses.length, 0)
    expect(houses / found[landscape].length).toBeGreaterThan(6)
  }
})

test('dry and enclosed landscapes have no shore villages or boats', () => {
  for (const landscape of landscapeIds.filter(
    (id) => !(lakeside as readonly Landscape[]).includes(id),
  )) {
    const world = new World({ ...defaults, landscape })
    expect(along(world, 4000)).toHaveLength(0)
    expect(boatsIn(world, -2000, 0, 4000, 4000)).toHaveLength(0)
  }
})

test('villages stand on dry land across the water from the road', () => {
  for (const landscape of lakeside) {
    const world = worlds[landscape]
    for (const village of found[landscape]) {
      const { distance, road, s } = roadCoordinates(world, village.x, village.s)
      expect(Math.abs(distance)).toBeGreaterThanOrEqual(shoreLayout.near)
      let wet = false
      for (let step = 1; step < 40 && !wet; step++)
        wet =
          world.natural(
            road.x + ((village.x - road.x) * step) / 40,
            s + ((village.s - s) * step) / 40,
          ) <= shoreLayout.waterline
      expect(wet).toBe(true)
      for (const house of village.houses) {
        expect(world.natural(house.x, house.s)).toBeGreaterThan(shoreHeight)
        expect(house.footing).toBeLessThanOrEqual(world.natural(house.x, house.s))
        expect(house.base - house.footing).toBeLessThanOrEqual(shoreLayout.terrace + 0.1)
        expect(villageClearing(world, house.x, house.s)).toBe(true)
      }
    }
  }
})

test('houses never overlap and keep to one level of the shore', () => {
  for (const landscape of lakeside)
    for (const village of found[landscape]) {
      const bases = village.houses.map((house) => house.base)
      expect(Math.max(...bases) - Math.min(...bases)).toBeLessThanOrEqual(shoreLayout.rise * 2 + 1)
      for (const [index, house] of village.houses.entries())
        for (const other of village.houses.slice(index + 1))
          expect(Math.hypot(house.x - other.x, house.s - other.s)).toBeGreaterThan(
            (Math.max(house.width, house.depth) + Math.max(other.width, other.depth)) / 2,
          )
      expect(village.houses.filter((house) => house.tower).length).toBeLessThanOrEqual(1)
    }
})

test('boats float on open water away from the road', () => {
  for (const landscape of lakeside) {
    const world = worlds[landscape]
    let count = 0
    for (let s = 0; s < 8000; s += 500) {
      const x = world.road(s).x
      for (const boat of boatsIn(world, x - 1500, s, 3000, 500)) {
        count++
        expect(world.natural(boat.x, boat.s)).toBeLessThanOrEqual(shoreLayout.waterline)
        expect(Math.abs(roadCoordinates(world, boat.x, boat.s).distance)).toBeGreaterThan(
          shoreLayout.boatNear * 0.9,
        )
      }
    }
    expect(count).toBeGreaterThan(5)
  }
})

test('villages and boats are the same however the ground is tiled', () => {
  const world = worlds.fjord
  const key = (village: Village) => `${village.x.toFixed(2)}/${village.s.toFixed(2)}`
  const whole = villagesIn(world, -2000, 0, 4000, 6000).map(key).sort()
  const pieces: string[] = []
  for (let near = 0; near < 6000; near += 256)
    for (let left = -2000; left < 2000; left += 512)
      pieces.push(
        ...villagesIn(
          world,
          left,
          near,
          Math.min(512, 2000 - left),
          Math.min(256, 6000 - near),
        ).map(key),
      )
  expect(pieces.sort()).toEqual(whole)
  const boats = boatsIn(world, -2000, 0, 4000, 3000).length
  let split = 0
  for (let near = 0; near < 3000; near += 500)
    split += boatsIn(world, -2000, near, 4000, 500).length
  expect(split).toBe(boats)
  const houses = whole.length && housesIn(world, -2000, 0, 4000, 6000).length
  let tiled = 0
  for (let near = 0; near < 6000; near += 256)
    for (let left = -2000; left < 2000; left += 256)
      tiled += housesIn(world, left, near, 256, Math.min(256, 6000 - near)).length
  expect(tiled).toBe(houses)
})

test('every house and boat is solid to the car', () => {
  for (const village of found.alpine.slice(0, 4)) {
    const solids = shoreSolids(village.houses, village.boats)
    for (const house of village.houses) {
      const covering = solids.filter(
        (solid) =>
          solid.material === 'masonry' &&
          solid.radius > houseSolidity.wall &&
          Math.hypot(solid.x - house.x, solid.s - house.s) < Math.max(house.width, house.depth) / 2,
      )
      expect(covering.length).toBeGreaterThanOrEqual(3)
      for (const solid of covering) {
        expect(solid.radius).toBeGreaterThanOrEqual(Math.min(house.width, house.depth) / 2)
        expect(solid.top).toBeGreaterThan(house.base + 4)
      }
    }
    for (const boat of village.boats)
      expect(
        solids.some(
          (solid) => solid.material === 'metal' && solid.x === boat.x && solid.s === boat.s,
        ),
      ).toBe(true)
  }
})

test('a house and its plinth are solid right out to every wall and corner', () => {
  for (const landscape of lakeside)
    for (const village of found[landscape].slice(0, 3)) {
      const solids = shoreSolids(village.houses, []).filter((solid) => solid.material === 'masonry')
      for (const house of village.houses) {
        const wx = Math.cos(house.yaw)
        const ws = Math.sin(house.yaw)
        const halfWidth = (house.width * houseSolidity.plinth) / 2
        const halfDepth = (house.depth * houseSolidity.plinth) / 2
        const outline: [number, number][] = []
        for (let t = 0; t <= 1; t += 0.05) {
          outline.push([-halfWidth + t * halfWidth * 2, -halfDepth])
          outline.push([-halfWidth + t * halfWidth * 2, halfDepth])
          outline.push([-halfWidth, -halfDepth + t * halfDepth * 2])
          outline.push([halfWidth, -halfDepth + t * halfDepth * 2])
        }
        for (const [u, v] of outline) {
          const x = house.x + wx * u + ws * v
          const s = house.s + ws * u - wx * v
          const inside = solids.some(
            (solid) => Math.hypot(solid.x - x, solid.s - s) < solid.radius - 0.05,
          )
          expect(inside).toBe(true)
        }
      }
    }
})

test('shore geometry builds one coloured mesh for a stretch', () => {
  const villages = found.fjord.slice(0, 3)
  const boats = villages.flatMap((village) => village.boats)
  const geometry = shoreGeometry(
    villages.flatMap((village) => village.houses),
    boats,
    0,
  )
  expect(geometry).not.toBeNull()
  expect(geometry?.getAttribute('color')).toBeDefined()
  expect(geometry?.getAttribute('position').count).toBeLessThan(
    villages.reduce((sum, village) => sum + village.houses.length, 0) * 200 + boats.length * 200,
  )
  expect(shoreGeometry([], [], 0)).toBeNull()
})

test('villages climb the steeper shores on stone terraces and fjords carry more of them', () => {
  const terraced = lakeside.flatMap((landscape) =>
    found[landscape].flatMap((village) =>
      village.houses.filter((house) => house.base - house.footing > 1),
    ),
  )
  expect(terraced.length).toBeGreaterThan(10)
  expect(found.fjord.length).toBeGreaterThanOrEqual(12)
})
