import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { scatteredFog } from './atmosphere'
import {
  edgeSkirt,
  farFog,
  farMurk,
  farRange,
  farRelief,
  farReliefBump,
  farThin,
  farVeil,
  groundGeometry,
  groundRows,
  sheerLook,
  sheerSlope,
  snowHaze,
  snowHold,
} from './ground'
import { groundLayout, groundOffsets } from './ground-grid'
import { GroundSampler } from './ground-sample'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { openLayout } from './open-grid'
import { openGeometry } from './open-ground'
import { roadLayout, roadLevel, roadPoint, roadways } from './road'
import { defaults, fordDepth, fordShelf, World } from './world'

const shoreBand = fordDepth + fordShelf + 2.5

const grass = new THREE.Color('#819e48')
const light = new THREE.Color('#b2c76b')

for (const landscape of ['highlands', 'alpine', 'desert'] as const) {
  test(`${landscape} ground mesh follows the driving surface with unit normals`, () => {
    const world = new World({ ...defaults, landscape })
    const ground = groundGeometry(world, 360, grass, light).translate(0, 0, -360)
    const position = ground.getAttribute('position')
    const normal = ground.getAttribute('normal')
    for (let index = 0; index < position.count; index++) {
      const x = position.getX(index)
      const s = -position.getZ(index)
      expect(position.getY(index)).toBeCloseTo(world.height(x, s), 3)
      expect(Math.hypot(normal.getX(index), normal.getY(index), normal.getZ(index))).toBeCloseTo(
        1,
        6,
      )
      if (Math.abs(x - world.road(s).x) > 4.6) {
        const surface = world.surface(x, s)
        expect(position.getY(index)).toBeCloseTo(surface.height, 3)
        const slopeX = (world.height(x + 0.2, s) - world.height(x - 0.2, s)) / 0.4
        const slopeS = (world.height(x, s + 0.2) - world.height(x, s - 0.2)) / 0.4
        const length = Math.hypot(slopeX, 1, slopeS)
        expect(normal.getX(index)).toBeCloseTo(-slopeX / length, 4)
        expect(normal.getZ(index)).toBeCloseTo(slopeS / length, 4)
      }
    }
    expect(ground.index?.count).toBeGreaterThan(5000)
    ground.dispose()
  })

  test.each([12, 96])(
    `${landscape} adjacent ground tiles share boundary data with %i rows`,
    (rows) => {
      const world = new World({ ...defaults, landscape })
      const a = groundGeometry(world, 360, grass, light).translate(0, 0, -360)
      const b = groundGeometry(world, 480, grass, light, rows).translate(0, 0, -480)
      const positions = a.getAttribute('position')
      let columns = 0
      while (columns < positions.count && positions.getZ(columns) === -360) columns++
      for (const name of [
        'position',
        'normal',
        'color',
        'uv',
        'roadDistance',
        'groveCover',
        'bankHeight',
      ]) {
        const end = a.getAttribute(name)
        const start = b.getAttribute(name)
        for (let column = 0; column < columns; column++)
          for (let component = 0; component < end.itemSize; component++) {
            const before = end.getComponent(positions.count - columns + column, component)
            const after = start.getComponent(column, component)
            if (name === 'uv' && component === 1) {
              expect(Math.abs(after - before - Math.round(after - before))).toBeLessThan(1e-5)
              expect(Math.abs(after)).toBeLessThan(20)
            } else expect(before).toBe(after)
          }
      }
      a.dispose()
      b.dispose()
    },
  )

  test(`${landscape} carries the road cross slope across the shoulder before the terrain bank`, () => {
    const world = new World({ ...defaults, landscape })
    for (const s of [-1200, 180, 450, 12000, 1000000]) {
      const road = world.road(s)
      for (const offset of [-1, 0, 1]) {
        const across = offset * (world.roadway.halfWidth + roadLayout.verge)
        const point = roadPoint(road, s, across)
        expect(world.height(point.x, point.s)).toBeCloseTo(
          roadLevel(road, across, world.roadway) - roadLayout.surfaceRecess,
          6,
        )
      }
    }
  })
}

test('an uphill highlands bank has a distinct cut face above a level verge', () => {
  const world = new World({ ...defaults })
  const s = 450
  const road = world.road(s)
  let peak = { slope: 0, offset: 0 }
  for (let offset = 5.4; offset < 18.5; offset += 0.1) {
    const slope = world.surface(road.x + offset, s).slopeX
    if (slope > peak.slope) peak = { slope, offset }
  }
  expect(peak.slope).toBeGreaterThan(0.65)
  expect(peak.offset).toBeGreaterThan(7)
  expect(peak.offset).toBeLessThan(14)
  expect(world.height(road.x + 24, s) - road.y).toBeGreaterThan(5)
})

test.each(['highlands', 'alpine', 'desert'] as const)(
  '%s ground within camera orbit range stays within ten centimeters of the driving surface',
  (landscape) => {
    let maximumError = 0
    for (const seed of [42, 43, 99]) {
      const world = new World({ ...defaults, landscape, seed })
      for (const start of [-1200, -120, 0, 360, 480, 1200]) {
        const ground = groundGeometry(world, start, grass, light).translate(0, 0, -start)
        const positions = ground.getAttribute('position')
        const indices = ground.index
        if (!indices) throw new Error('Ground triangles missing')
        for (let triangle = 0; triangle < indices.count; triangle += 3) {
          const a = indices.getX(triangle),
            b = indices.getX(triangle + 1),
            c = indices.getX(triangle + 2)
          for (const weights of [
            [1 / 3, 1 / 3, 1 / 3],
            [0.5, 0.5, 0],
            [0, 0.5, 0.5],
            [0.5, 0, 0.5],
          ] as const) {
            const x =
              positions.getX(a) * weights[0] +
              positions.getX(b) * weights[1] +
              positions.getX(c) * weights[2]
            const s = -(
              positions.getZ(a) * weights[0] +
              positions.getZ(b) * weights[1] +
              positions.getZ(c) * weights[2]
            )
            if (Math.abs(x - world.road(s).x) > 90) continue
            const height =
              positions.getY(a) * weights[0] +
              positions.getY(b) * weights[1] +
              positions.getY(c) * weights[2]
            const field = world.height(x, s)
            if (field < shoreBand) continue
            maximumError = Math.max(maximumError, Math.abs(height - field))
          }
        }
        ground.dispose()
      }
    }
    expect(maximumError).toBeLessThan(0.1)
  },
)

for (const landscape of ['highlands', 'alpine', 'desert'] as const) {
  test.each([12, 96])(
    `${landscape} corridor mesh stays within two meters of the height field with %i rows`,
    (rows) => {
      let maximumError = 0
      for (const seed of [42, 43, 99]) {
        const world = new World({ ...defaults, landscape, seed })
        for (const start of [-1200, -120, 360, 1200]) {
          const geometry = groundGeometry(world, start, grass, light, rows).translate(0, 0, -start)
          const ground = new GroundSampler(geometry, start, rows)
          for (const fraction of [0.07, 0.31, 0.67, 0.93]) {
            const s = start + fraction * 120
            for (let distance = -25; distance <= 25; distance += 2.5) {
              const x = world.road(s).x + distance
              const field = world.height(x, s)
              if (field < shoreBand) continue
              maximumError = Math.max(maximumError, Math.abs(ground.sample(x, s) - field))
            }
          }
          geometry.dispose()
        }
      }
      expect(maximumError).toBeLessThan(2)
    },
  )
}

test('ground streamed in row batches pauses between batches and matches the whole-tile mesh', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  const whole = groundGeometry(world, 720, grass, light)
  const steps = groundRows(world, 720, grass, light, groundLayout.fullRows, 8)
  let pauses = 0
  let step = steps.next()
  while (!step.done) {
    pauses++
    step = steps.next()
  }
  const finishing = 1
  expect(pauses).toBe(Math.floor(groundLayout.fullRows / 8) + finishing)
  const streamed = step.value
  expect(Array.from(streamed.getIndex()?.array ?? [])).toEqual(
    Array.from(whole.getIndex()?.array ?? []),
  )
  for (const name of Object.keys(whole.attributes))
    expect(Array.from(streamed.getAttribute(name).array)).toEqual(
      Array.from(whole.getAttribute(name).array),
    )
})

test('ground columns stay fine enough to drive across open country', () => {
  const limits = [
    { reach: 98, spacing: 2 },
    { reach: 410, spacing: 8 },
    { reach: 1500, spacing: 32 },
  ]
  for (const roadway of Object.values(roadways)) {
    const offsets = groundOffsets(roadway)
    expect(Math.max(...offsets)).toBe(groundLayout.reach)
    expect(offsets).toContain(roadway.halfWidth)
    for (let index = 1; index < offsets.length; index++) {
      const inner = Math.abs(offsets[index - 1] ?? 0)
      const outer = Math.abs(offsets[index] ?? 0)
      const far = Math.max(inner, outer)
      if (Math.min(inner, outer) < 24) continue
      const limit = limits.find((entry) => far <= entry.reach)?.spacing ?? 32
      expect(Math.abs(outer - inner)).toBeLessThanOrEqual(limit + 1e-9)
    }
  }
})

test('only a landscape that asks for sheer rock turns its steepest faces to bare rock', () => {
  expect(sheerSlope()).toBeGreaterThan(1.12)
  const fjord = sheerSlope(landscapeProfiles.fjord.sheer)
  expect(fjord).toBeGreaterThan(0.6)
  expect(fjord).toBeLessThan(0.9)
  expect(sheerSlope(60)).toBeCloseTo(1, 6)
  const highlands = sheerSlope(landscapeProfiles.highlands.sheer)
  expect(highlands).toBeGreaterThan(fjord)
  expect(highlands).toBeLessThan(1)
  for (const landscape of landscapeIds)
    if (landscape !== 'fjord' && landscape !== 'highlands')
      expect(landscapeProfiles[landscape].sheer).toBeUndefined()
})

test('sheer rock keeps gentle ledges and the lip of a cliff clear of rock, near and far', () => {
  const fjord = sheerSlope(landscapeProfiles.fjord.sheer)
  const gentle = 0.12
  expect(fjord - sheerLook.soft - sheerLook.rag / 2).toBeGreaterThan(gentle)
  expect(fjord - sheerLook.farDrop - sheerLook.soft).toBeGreaterThan(gentle)
  expect(sheerLook.snowFrom).toBeLessThan(sheerLook.snowFull)
})

test('distant cliffs trade fine stripes for broad gullies and tone', () => {
  expect(sheerLook.fineNear).toBeLessThan(sheerLook.fineFar)
  expect(sheerLook.fineFar).toBeLessThanOrEqual(600)
  const [across, down] = sheerLook.channel
  expect(1 / across).toBeGreaterThanOrEqual(60)
  expect(across / down).toBeGreaterThanOrEqual(4)
  expect(sheerLook.broad).toBeLessThan(sheerLook.middle)
  expect(sheerLook.middle).toBeLessThan(0.035)
  expect(sheerLook.tone).toBeLessThanOrEqual(0.7)
})

test('the corridor ground hangs a skirt from both outer edges that faces the road', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const rows = groundLayout.fullRows
  const ground = groundGeometry(world, 360, grass, light, rows)
  const skirt = edgeSkirt(ground, rows)
  const top = ground.getAttribute('position')
  const hang = skirt.getAttribute('position')
  const columns = top.count / (rows + 1)
  expect(hang.count).toBe((rows + 1) * 4)
  for (const [side, column] of [0, columns - 1].entries())
    for (let row = 0; row <= rows; row++) {
      const edge = row * columns + column
      const upper = (side * (rows + 1) + row) * 2
      expect(hang.getX(upper)).toBe(top.getX(edge))
      expect(hang.getY(upper)).toBe(top.getY(edge))
      expect(hang.getZ(upper + 1)).toBe(top.getZ(edge))
      expect(hang.getY(upper + 1)).toBeCloseTo(top.getY(edge) - openLayout.skirt, 3)
    }
  const index = skirt.getIndex()
  if (!index) throw new Error('skirt has no index')
  const face = (first: number) => {
    const [a, b, c] = [0, 1, 2].map((corner) =>
      new THREE.Vector3().fromBufferAttribute(hang, index.getX(first + corner)),
    ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
    return new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a))
  }
  for (let triangle = 0; triangle < index.count; triangle += 12) {
    expect(face(triangle).x).toBeGreaterThan(0)
    expect(face(triangle + 3).x).toBeGreaterThan(0)
    expect(face(triangle + 6).x).toBeLessThan(0)
    expect(face(triangle + 9).x).toBeLessThan(0)
  }
})

test('loose debris rests on the drawn tarmac, not the recessed ground under it', () => {
  const world = new World(defaults)
  const s = 900
  const road = world.road(s)
  const across = Math.cos(road.yaw)
  const along = Math.sin(road.yaw)
  const lane = { x: road.x + across * 1.5, s: s + along * 1.5 }
  expect(world.restingHeight(lane.x, lane.s) - world.height(lane.x, lane.s)).toBeCloseTo(
    roadLayout.surfaceRecess,
    6,
  )
  const field = {
    x: road.x + across * (world.roadway.halfWidth + 9),
    s: s + along * (world.roadway.halfWidth + 9),
  }
  expect(world.restingHeight(field.x, field.s)).toBe(world.height(field.x, field.s))
})

test('snow above the snow line settles on gentle ground and leaves steep faces as rock', () => {
  const world = new World({ ...defaults, landscape: 'fjord', season: 'summer' })
  const line = landscapeProfiles.fjord.snowLine ?? 0
  const grass = new THREE.Color('#556c3c')
  const snow = new THREE.Color('#dae0dc')
  let steep = 0
  let gentle = 0
  for (let column = -4; column < 4; column++)
    for (let row = 0; row < 4; row++) {
      const steps = openGeometry(
        world,
        { level: 3, column, row },
        grass,
        grass,
        Number.POSITIVE_INFINITY,
      )
      let ground = steps.next()
      while (!ground.done) ground = steps.next()
      const position = ground.value.getAttribute('position')
      const normal = ground.value.getAttribute('normal')
      const color = ground.value.getAttribute('color')
      for (let index = 0; index < position.count; index++) {
        if (position.getY(index) < line + 80) continue
        const away = Math.hypot(
          color.getX(index) - snow.r,
          color.getY(index) - snow.g,
          color.getZ(index) - snow.b,
        )
        if (normal.getY(index) < snowHold.steep[0]) {
          steep++
          expect(away).toBeGreaterThan(0.2)
        } else if (normal.getY(index) > snowHold.steep[1]) {
          gentle++
          expect(away).toBeLessThan(0.05)
        }
      }
    }
  expect(steep).toBeGreaterThan(100)
  expect(gentle).toBeGreaterThan(50)
})

test('distant steep faces gain gullies, ribs and couloir snow without touching the near ground', () => {
  expect(farRelief.from).toBeGreaterThanOrEqual(250)
  expect(farRelief.from).toBeLessThan(farRelief.to)
  expect(farRelief.steep[0]).toBeLessThan(farRelief.steep[1])
  expect(farRelief.stretch).toBeLessThan(farRelief.ledge)
  expect(farRelief.ledge).toBeLessThan(1)
  expect(farRelief.shade).toBeLessThan(0.6)
  expect(farRelief.couloir).toBeGreaterThan(0.5)
})

test('the low tier keeps distant gullies and snow as colour and skips their relief shading', () => {
  expect(farReliefBump('low')).toBe(0)
  expect(farReliefBump('high')).toBe(1)
})

test('fog swallows the far range: no layered thinning lets far peaks show through it', () => {
  expect(farVeil.fog).toBe(0)
  expect(farThin.fog).toBe(0)
})

test('far peaks under cloud keep lit and shaded faces and thin into layered haze, and clear light is left alone', () => {
  expect(farVeil.clear).toBe(0)
  for (const weather of ['overcast', 'rain', 'storm'] as const) expect(farVeil[weather]).toBe(1)
  const { least, most } = farRange.layer
  expect(least).toBeLessThan(most)
  expect(most).toBeLessThanOrEqual(1)
  expect(farRange.sky.closed).toBeLessThan(1)
  expect(farRange.sky.bright).toBeGreaterThan(1)
  expect(farRange.lean[0]).toBeLessThan(1)
  expect(farRange.lean[1]).toBeGreaterThan(1)
  expect(farRange.rib.tone).toBeLessThan(1)
  expect(farRange.rib.crest[0]).toBeGreaterThan(0.5)
  const stock = THREE.ShaderChunk.fog_fragment
  for (const chunk of [stock, scatteredFog(stock)]) {
    const layered = farFog(chunk)
    expect(layered).not.toBe(chunk)
    expect(layered).toContain('mix(1.0, farLayer * mix(1.0, farBase, fieldThin), farVeiled)')
    expect(layered).not.toContain(
      'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
    )
  }
})

test('steep far faces under cloud go dark and cool while gentle snow keeps its light', () => {
  const [red, green, blue] = farRange.steep.rock
  expect(Math.max(red, green, blue)).toBeLessThan(0.6)
  expect(blue).toBeGreaterThan(red)
  expect(farRange.steep.slope[1]).toBeLessThan(0.8)
  expect(farRange.sky.closed).toBeLessThan(farRange.sky.bright)
})

test('rain veils the far range further back than plain overcast while keeping the darker faces', () => {
  expect(farThin.rain).toBeLessThan(farThin.overcast)
  expect(farThin.storm).toBeLessThanOrEqual(farThin.rain)
  expect(farVeil.rain).toBe(farVeil.overcast)
  expect(farThin.clear).toBe(0)
})

test('snow on a peak deep in rain or fog fades with the rock instead of floating as pale patches, and clear, golden and overcast keep it', () => {
  for (const weather of ['clear', 'overcast'] as const) expect(farMurk[weather]).toBe(0)
  for (const weather of ['rain', 'storm', 'fog'] as const) expect(farMurk[weather]).toBe(1)
  expect(snowHaze.haze[0]).toBeLessThan(snowHaze.haze[1])
  expect(snowHaze.haze[1]).toBeLessThan(1)
  expect(snowHaze.white[0]).toBeLessThan(snowHaze.white[1])
  expect(snowHaze.tone).toBeLessThan(1)
  expect(snowHaze.below).toBeGreaterThan(0)
  expect(snowHaze.reach[0]).toBeGreaterThanOrEqual(farRange.from)
  expect(snowHaze.reach[1]).toBeGreaterThan(snowHaze.reach[0])
})
