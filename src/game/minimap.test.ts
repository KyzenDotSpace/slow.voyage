import { expect, test } from 'bun:test'
import {
  contourTone,
  type MapPose,
  Minimap,
  mapInk,
  mapOffset,
  mapReach,
  minimapLayout,
  rasterAim,
  rasterRows,
  roadGuide,
  terrainTone,
  wallLine,
} from './minimap'
import { mapCorner, surveyMap } from './minimap-survey'
import { roadPoint } from './road'
import { defaults, shoreHeight, World } from './world'

test('map offsets place points ahead of and beside the vehicle in its own frame', () => {
  const world = new World({ ...defaults })
  for (const s of [0, 840, 5200]) {
    const road = world.road(s)
    const pose = { x: road.x, s, yaw: road.yaw }
    const ahead = mapOffset(pose, road.x - Math.sin(road.yaw) * 50, s + Math.cos(road.yaw) * 50)
    expect(ahead.forward).toBeCloseTo(50, 6)
    expect(ahead.right).toBeCloseTo(0, 6)
    const beside = roadPoint(road, s, 30)
    const offset = mapOffset(pose, beside.x, beside.s)
    expect(offset.right).toBeCloseTo(30, 6)
    expect(offset.forward).toBeCloseTo(0, 6)
  }
})

test('the road guide reports the distance and bearing back to the pavement', () => {
  const world = new World({ ...defaults })
  for (const s of [120, 3300, 9100]) {
    const road = world.road(s)
    for (const side of [-1, 1]) {
      const point = roadPoint(road, s, side * 140)
      const guide = roadGuide(world, { x: point.x, s: point.s, yaw: road.yaw })
      expect(Math.abs(guide.distance - 140)).toBeLessThan(1)
      expect(Math.abs(guide.s - s)).toBeLessThan(5)
      expect(Math.abs(guide.angle + (side * Math.PI) / 2)).toBeLessThan(0.05)
    }
    expect(roadGuide(world, { x: road.x, s, yaw: road.yaw }).distance).toBeCloseTo(0, 6)
  }
})

test('map tones separate water, woodland, desert and alpine snow', () => {
  const summer = { ...defaults }
  const water = terrainTone(summer, 0, 0, 0)
  const meadow = terrainTone(summer, 20, 0, 0)
  const wood = terrainTone(summer, 20, 0, 1)
  expect(water[2]).toBeGreaterThan(water[0])
  expect(meadow[1]).toBeGreaterThan(meadow[2])
  expect(wood[1]).toBeLessThan(meadow[1])
  const snow = terrainTone({ ...defaults, landscape: 'alpine' }, 300, 0, 0)
  expect(Math.min(...snow)).toBeGreaterThan(230)
  const sand = terrainTone({ ...defaults, landscape: 'desert' }, 20, 0, 1)
  expect(sand[0]).toBeGreaterThan(sand[2])
})

test('the closure is drawn behind the car at its true distance and scale', () => {
  const zoom = minimapLayout.radius / minimapLayout.range
  const pose = { x: 0, s: 1000, yaw: 0.4 }
  expect(wallLine(pose, 750, zoom)).toBeCloseTo(250 * zoom, 9)
  expect(wallLine(pose, 1000, zoom)).toBe(0)
  expect(wallLine(pose, Number.NEGATIVE_INFINITY, zoom)).toBe(Number.POSITIVE_INFINITY)
})

test('the map shows the next few hundred metres, mostly ahead of the car', () => {
  expect(mapReach.ahead).toBeGreaterThan(350)
  expect(mapReach.ahead).toBeLessThan(600)
  expect(mapReach.ahead).toBeGreaterThan(mapReach.behind * 2)
})

test('the terrain under the map stays sharp at that zoom and covers it between refreshes', () => {
  const { cells, cell, refresh, radius, range } = minimapLayout
  const pixelsPerCell = (cell * radius) / range
  expect(pixelsPerCell).toBeLessThan(3)
  const centre = range * minimapLayout.carDrop
  expect(refresh * Math.SQRT2 + centre + range).toBeLessThan((cells * cell) / 2)
})

test('at 600 km/h the map is drawn ahead of the car before it gets there', () => {
  const previousDocument = Reflect.get(globalThis, 'document')
  Reflect.set(globalThis, 'document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  })
  try {
    for (const fps of [60, 20, 10, 5]) {
      const world = new World({ ...defaults, roadMode: 'straight' })
      const map = new Minimap(world)
      const step = 600 / 3.6 / fps
      const span = minimapLayout.cells * minimapLayout.cell
      let shortest = Number.POSITIVE_INFINITY
      for (let frame = 0; frame < 500; frame++) {
        const s = frame * step
        const pose = { x: world.road(s).x, s, yaw: 0 }
        Reflect.apply(Reflect.get(map, 'advanceRaster'), map, [pose])
        const raster = Reflect.get(map, 'raster') as { s: number } | null
        if (raster) shortest = Math.min(shortest, raster.s + span - (s + mapReach.ahead))
      }
      expect(shortest).toBeGreaterThan(0)
    }
  } finally {
    if (previousDocument) Reflect.set(globalThis, 'document', previousDocument)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})

test('the map redraws more rows a frame the more ground the car covers in one', () => {
  const { cells, refresh, rowsPerStep, paintCost } = minimapLayout
  expect(rasterRows(0)).toBe(rowsPerStep)
  expect(rasterRows(80 / 3.6 / 60)).toBe(rowsPerStep)
  for (const [kmh, fps] of [
    [600, 60],
    [600, 10],
    [650, 5],
  ] as const) {
    const moved = kmh / 3.6 / fps
    expect(((cells * (1 + paintCost)) / rasterRows(moved)) * moved).toBeLessThanOrEqual(
      refresh / 2 + moved,
    )
  }
})

test('the map inks water teal, outlines its shore and draws contour lines on the land', () => {
  const land: [number, number, number] = [120, 140, 90]
  const deep = shoreHeight - 5
  expect(contourTone(land, deep, deep, [deep, deep])).toEqual(mapInk.water)
  expect(contourTone(land, deep, deep, [shoreHeight + 1, deep])).toEqual(mapInk.shore)
  const step = mapInk.contour.step
  const flat = contourTone(land, step * 3.5, step * 3.5, [step * 3.5, step * 3.5])
  const line = contourTone(land, step * 3.5, step * 3.5, [step * 4.2, step * 3.5])
  expect(line[0]).toBeGreaterThan(flat[0])
  expect(flat[1]).toBeLessThan(land[1])
})

test('while driving, no frame samples and paints more of the map than its share', () => {
  const previousDocument = Reflect.get(globalThis, 'document')
  Reflect.set(globalThis, 'document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  })
  try {
    const { cells, paintCost } = minimapLayout
    const world = new World({ ...defaults, roadMode: 'straight' })
    const map = new Minimap(world)
    const sampled = world.height.bind(world)
    let samples = 0
    world.height = (x: number, s: number) => {
      samples++
      return sampled(x, s)
    }
    const painting = Reflect.get(map, 'paintRow') as (row: number, mean: number) => void
    let painted = 0
    Reflect.set(map, 'paintRow', (row: number, mean: number) => {
      painted++
      painting.call(map, row, mean)
    })
    const advance = Reflect.get(map, 'advanceRaster') as (pose: MapPose) => void
    const step = 120 / 3.6 / 60
    let rasters = 0
    let last: unknown = null
    for (let frame = 0; frame < 1200; frame++) {
      const s = frame * step
      samples = painted = 0
      advance.call(map, { x: world.road(s).x, s, yaw: 0 })
      const raster = Reflect.get(map, 'raster')
      if (frame === 0) continue
      if (raster !== last) {
        rasters++
        expect(painted).toBe(0)
      }
      last = raster
      expect(samples / cells + painted * paintCost).toBeLessThanOrEqual(rasterRows(step) + 1)
    }
    expect(rasters).toBeGreaterThan(1)
  } finally {
    if (previousDocument) Reflect.set(globalThis, 'document', previousDocument)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})

test('the map is drawn again only once something on it would move by half a pixel or change', () => {
  const world = new World({ ...defaults, roadMode: 'straight' })
  const map = new Minimap(world)
  const changed = (pose: MapPose) =>
    (Reflect.get(map, 'changed') as (pose: MapPose) => boolean).call(map, pose)
  const metre = minimapLayout.range / minimapLayout.radius
  expect(changed({ x: 0, s: 0, yaw: 0 })).toBe(true)
  Reflect.set(map, 'drawn', { x: 0, s: 0, yaw: 0, dim: 1, wall: map.wall, found: 0, raster: null })
  expect(changed({ x: 0, s: 0.3 * metre, yaw: 0 })).toBe(false)
  expect(changed({ x: 0, s: 0.6 * metre, yaw: 0 })).toBe(true)
  expect(changed({ x: 0, s: 0, yaw: 0.6 / minimapLayout.radius })).toBe(true)
  map.dim = 0.9
  expect(changed({ x: 0, s: 0, yaw: 0 })).toBe(true)
  map.dim = 1
  map.found.add(7)
  expect(changed({ x: 0, s: 0, yaw: 0 })).toBe(true)
})

test('a map surveyed beforehand is the map the first frame would have made, and only near its place', () => {
  const previousDocument = Reflect.get(globalThis, 'document')
  Reflect.set(globalThis, 'document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  })
  try {
    const settings = { ...defaults, seed: 918 }
    const pose = { x: new World(settings).road(900).x, s: 900, yaw: 0.2 }
    const survey = structuredClone(surveyMap(new World(settings), mapCorner(rasterAim(pose, null))))
    const first = (at: MapPose, helped: boolean) => {
      const world = new World(settings)
      const map = new Minimap(world)
      const sampled = world.height.bind(world)
      let samples = 0
      world.height = (x: number, s: number) => {
        samples++
        return sampled(x, s)
      }
      if (helped) map.adopt(structuredClone(survey))
      Reflect.apply(Reflect.get(map, 'advanceRaster'), map, [at])
      const { x, s } = Reflect.get(map, 'raster') as { x: number; s: number }
      return { samples, x, s, pixels: Reflect.get(map, 'pixels') as Uint8ClampedArray }
    }
    const plain = first(pose, false)
    const helped = first(pose, true)
    expect(plain.samples).toBe(minimapLayout.cells ** 2)
    expect(helped).toEqual({ ...plain, samples: 0 })
    const far = { ...pose, s: pose.s + 400 }
    expect(first(far, true)).toEqual(first(far, false))
  } finally {
    if (previousDocument) Reflect.set(globalThis, 'document', previousDocument)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})

test('at 200 km/h a new map takes a few rows a frame and is ready long before its edge shows', () => {
  const previousDocument = Reflect.get(globalThis, 'document')
  Reflect.set(globalThis, 'document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  })
  try {
    const { cells, cell, range, carDrop } = minimapLayout
    const world = new World({ ...defaults, landscape: 'alpine' })
    const map = new Minimap(world)
    const sampled = world.height.bind(world)
    let samples = 0
    world.height = (x: number, s: number) => {
      samples++
      return sampled(x, s)
    }
    const advance = Reflect.get(map, 'advanceRaster') as (pose: MapPose) => void
    const step = 200 / 3.6 / 60
    let margin = Number.POSITIVE_INFINITY
    let most = 0
    let rasters = 0
    let last: unknown = null
    for (let frame = 0; frame < 1500; frame++) {
      const s = 400 + frame * step
      const road = world.road(s)
      const pose = { x: road.x, s, yaw: road.yaw }
      samples = 0
      advance.call(map, pose)
      if (frame) most = Math.max(most, samples)
      const raster = Reflect.get(map, 'raster') as { x: number; s: number }
      if (raster !== last) rasters++
      last = raster
      const x = pose.x - Math.sin(pose.yaw) * range * carDrop
      const along = s + Math.cos(pose.yaw) * range * carDrop
      const span = cells * cell
      margin = Math.min(
        margin,
        x - range - raster.x,
        raster.x + span - x - range,
        along - range - raster.s,
        raster.s + span - along - range,
      )
    }
    expect(rasters).toBeGreaterThan(5)
    expect(most).toBeLessThanOrEqual(3 * cells)
    expect(margin).toBeGreaterThan(100)
  } finally {
    if (previousDocument) Reflect.set(globalThis, 'document', previousDocument)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})
