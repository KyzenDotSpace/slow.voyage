import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { farPeaks, peakLooks, peakShape, peakSpanStep } from './far-peaks'
import { type Spot, shaded, standInPage } from './far-probe'
import { farSplit } from './far-shader'
import { type Landscape, landscapeProfiles } from './landscapes'
import { openLayout } from './open-grid'
import { openGeometry } from './open-ground'
import { originLayout } from './origin'
import { finished } from './steps'
import { defaults, random, World } from './world'

const peaked: Landscape[] = ['alpine', 'fjord', 'highlands', 'canyon', 'desert']

beforeAll(standInPage)

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const furthest = (from: number[], to: number[]) =>
  Math.max(...from.map((part, at) => Math.abs(part - (to[at] ?? 0))))

function scattered(count: number, spot: Spot) {
  const rng = random(77)
  return Array.from({ length: count }, () =>
    shaded({
      ...spot,
      x: (rng() - 0.5) * 3000,
      z: -rng() * 6000,
      facing: rng() * Math.PI * 2,
      height: spot.height ?? 200 + rng() * 300,
    }),
  )
}

test('the five mountain landscapes shape their far peaks and the others have none', () => {
  expect(Object.keys(peakLooks).sort()).toEqual([...peaked].sort())
  for (const landscape of peaked)
    for (const angle of [35, 60]) {
      expect(shaded({ landscape, reach: farPeaks.to, angle }).share).toBe(1)
      expect(shaded({ landscape, reach: 460, angle }).share).toBeCloseTo(0.5, 2)
      expect(shaded({ landscape, reach: farSplit.at, angle }).share).toBe(0)
    }
})

test('a far pixel never reads more textures than the ground shader it replaces', () => {
  for (const landscape of peaked)
    for (const reach of [320, 460, 640, 900, 1500, 2400]) {
      const before: number[] = []
      const after: number[] = []
      for (const angle of [8, 20, 32, 44, 56, 70])
        for (const facing of [0.1, 0.785, 1.4]) {
          before.push(shaded({ shader: 'near', landscape, reach, angle, facing }).reads)
          after.push(shaded({ landscape, reach, angle, facing }).reads)
        }
      expect(mean(after)).toBeLessThanOrEqual(mean(before) + 0.5)
      if (reach >= farPeaks.to) expect(mean(after)).toBeLessThan(mean(before) * 0.7)
    }
})

test('snow lies on gentle high ground, leaves steep faces and stays off the valley', () => {
  const line = landscapeProfiles.alpine.snowLine ?? 0
  const lying = (angle: number, height: number) =>
    mean(scattered(60, { angle, height }).map((spot) => spot.snow))
  expect(lying(22, line + 220)).toBeGreaterThan(0.8)
  expect(lying(62, line + 220)).toBeLessThan(0.3)
  expect(lying(22, line - 100)).toBeLessThan(0.02)
  const mixed = scattered(120, { angle: 47, height: line + 220 }).map((spot) => spot.snow)
  expect(mixed.filter((snow) => snow > 0.7).length).toBeGreaterThan(10)
  expect(mixed.filter((snow) => snow < 0.3).length).toBeGreaterThan(10)
  for (const spot of scattered(20, { landscape: 'canyon', angle: 20, height: 400 }))
    expect(spot.snow).toBe(0)
})

test('gullies run down the slope: the light turns across the face far more than along it', () => {
  const spacing = originLayout.step / farPeaks.cells[1]
  const facing = 0.9
  const down = [Math.cos(facing), Math.sin(facing)] as const
  const side = [-down[1], down[0]] as const
  const across: number[] = []
  const along: number[] = []
  const rng = random(5)
  for (let index = 0; index < 60; index++) {
    const x = (rng() - 0.5) * 2000
    const z = -rng() * 4000
    const at = (way: readonly [number, number]) => {
      const { turned } = shaded({
        landscape: 'highlands',
        angle: 40,
        facing,
        x: x + (way[0] * spacing) / 3,
        z: z + (way[1] * spacing) / 3,
      })
      return (turned[0] ?? 0) * side[0] + (turned[2] ?? 0) * side[1]
    }
    const here = at([0, 0])
    across.push(Math.abs(at(side) - here))
    along.push(Math.abs(at(down) - here))
  }
  expect(mean(across)).toBeGreaterThan(mean(along) * 1.25)
})

test('the same rock keeps its look when the world origin moves with the car', () => {
  const rng = random(9)
  for (let index = 0; index < 40; index++) {
    const spot = {
      x: (rng() - 0.5) * 2000,
      z: -rng() * 900,
      angle: 25 + rng() * 45,
      facing: rng() * 6,
    }
    const here = shaded(spot)
    const moved = shaded({ ...spot, z: spot.z + originLayout.step * 3, steps: 3 })
    expect(furthest(here.turned, moved.turned)).toBeLessThan(0.01)
    expect(furthest(here.colour, moved.colour)).toBeLessThan(0.01)
  }
})

test('nothing pops as the car closes in five metres at a time', () => {
  for (const landscape of peaked)
    for (const angle of [25, 45, 65]) {
      let last = shaded({ landscape, angle, reach: 1400 })
      let lastPlain = shaded({ shader: 'empty', landscape, angle, reach: 1400 })
      for (let reach = 1395; reach > 260; reach -= 5) {
        const next = shaded({ landscape, angle, reach })
        const plain = shaded({ shader: 'empty', landscape, angle, reach })
        const before = furthest(lastPlain.colour, plain.colour)
        expect(furthest(last.colour, next.colour)).toBeLessThan(before + 0.018)
        last = next
        lastPlain = plain
      }
    }
})

test('the two outermost ground levels agree on every normal they share, so no dark seam shows in the snow', () => {
  const tone = new THREE.Color()
  const top = openLayout.levels - 1
  const world = new World({ ...defaults, landscape: 'alpine' })
  const build = (level: number, column: number, row: number) =>
    finished(openGeometry(world, { level, column, row }, tone, tone, Number.POSITIVE_INFINITY))
  const coarse = build(top, 1, 1).getAttribute('normal')
  const fine = build(top - 1, 2, 2).getAttribute('normal')
  const line = openLayout.cells + 1
  let compared = 0
  for (let row = 0; row <= openLayout.cells / 2; row++)
    for (let column = 0; column <= openLayout.cells / 2; column++) {
      const far = row * line + column
      const near = row * 2 * line + column * 2
      for (let part = 0; part < 3; part++)
        expect(fine.array[near * 3 + part]).toBeCloseTo(coarse.array[far * 3 + part] ?? 0, 5)
      compared++
    }
  expect(compared).toBe(289)
  for (const landscape of ['forest', 'jungle'] as const)
    expect(peakSpanStep(landscape, top, openLayout.levels, 32)).toBe(32)
  for (let level = 0; level < top; level++)
    expect(peakSpanStep('alpine', level, openLayout.levels, 8)).toBe(8)
})

test('canyon walls show beds: tone changes with height more than along a bed', () => {
  const up: number[] = []
  const level: number[] = []
  const rng = random(12)
  for (let index = 0; index < 80; index++) {
    const spot = {
      landscape: 'canyon' as const,
      angle: 68,
      facing: 0,
      x: (rng() - 0.5) * 2000,
      z: -rng() * 4000,
      height: 120 + rng() * 120,
    }
    const here = shaded(spot).colour
    up.push(furthest(here, shaded({ ...spot, height: spot.height + 9 }).colour))
    level.push(furthest(here, shaded({ ...spot, z: spot.z + 9 }).colour))
  }
  expect(mean(up)).toBeGreaterThan(mean(level) * 1.2)
})

test('a finished far pixel stays inside its texture budget', () => {
  for (const landscape of peaked)
    for (const reach of [farPeaks.to, 900, 1500, 2400]) {
      const reads: number[] = []
      for (const angle of [8, 20, 32, 44, 56, 70])
        for (const facing of [0.1, 0.785, 1.4])
          reads.push(shaded({ landscape, reach, angle, facing }).reads)
      expect(mean(reads)).toBeLessThanOrEqual(17.5)
      expect(Math.max(...reads)).toBeLessThanOrEqual(22)
    }
})

test('snow on steep faces lies in lines along the beds, not in round patches', () => {
  const line = landscapeProfiles.fjord.snowLine ?? 0
  const up: number[] = []
  const level: number[] = []
  const rng = random(31)
  for (let index = 0; index < 220; index++) {
    const spot = {
      landscape: 'fjord' as const,
      angle: 60,
      facing: 0,
      x: (rng() - 0.5) * 2000,
      z: -rng() * 4000,
      height: line + 180 + rng() * 120,
    }
    const here = shaded(spot).snow
    const rise = 4
    const run = rise / Math.tan(Math.PI / 3)
    up.push(Math.abs(here - shaded({ ...spot, height: spot.height + rise, x: spot.x - run }).snow))
    level.push(Math.abs(here - shaded({ ...spot, z: spot.z + rise }).snow))
  }
  expect(mean(up)).toBeGreaterThan(mean(level) * 1.1)
})

test('steep snow has hard and soft edges and fine dust as well as full cover', () => {
  const line = landscapeProfiles.alpine.snowLine ?? 0
  const snow = scattered(500, { angle: 52, height: line + 260 }).map((spot) => spot.snow)
  const share = (from: number, to: number) =>
    snow.filter((value) => value > from && value <= to).length / snow.length
  expect(share(0.95, 1)).toBeGreaterThan(0.05)
  expect(share(-1, 0.02)).toBeGreaterThan(0.1)
  expect(share(0.02, 0.35)).toBeGreaterThan(0.1)
  expect(share(0.35, 0.95)).toBeGreaterThan(0.03)
})

test('fine snow calms down with distance', () => {
  const line = landscapeProfiles.alpine.snowLine ?? 0
  const flicker = (reach: number) => {
    const rng = random(8)
    return mean(
      Array.from({ length: 240 }, () => {
        const spot = {
          angle: 55,
          reach,
          facing: rng() * 6,
          x: (rng() - 0.5) * 2000,
          z: -rng() * 4000,
          height: line + 240,
        }
        return Math.abs(shaded(spot).snow - shaded({ ...spot, x: spot.x + 1.5 }).snow)
      }),
    )
  }
  expect(flicker(4000)).toBeLessThan(flicker(700) * 0.7)
})

test('a canyon wall stays rock up to its corner, so no pale teeth stand along the terrace', () => {
  const tone = (spot: Spot) => mean(shaded({ landscape: 'canyon', facing: 0.3, ...spot }).colour)
  const gaps = { corner: [] as number[], open: [] as number[] }
  const rng = random(3)
  for (let index = 0; index < 60; index++) {
    const place = { x: (rng() - 0.5) * 2000, z: -rng() * 4000, height: 120 + rng() * 120 }
    const wall = tone({ ...place, angle: 70 })
    gaps.corner.push(Math.abs(tone({ ...place, angle: 20, plane: 70 }) - wall))
    gaps.open.push(Math.abs(tone({ ...place, angle: 20 }) - wall))
  }
  expect(mean(gaps.corner)).toBeLessThan(mean(gaps.open) * 0.6)
})

const desertBeds = (facing: number) => {
  const tones: number[] = []
  for (let height = 120; height < 260; height += 5)
    tones.push(mean(shaded({ landscape: 'desert', angle: 55, facing, height }).colour))
  tones.sort((left, right) => left - right)
  return mean(tones.slice(-7)) / mean(tones.slice(0, 7))
}

test('desert beds stay readable on the side turned away from the sky light', () => {
  const [east, , south] = farPeaks.sky.toward
  expect(desertBeds(Math.atan2(-south, -east))).toBeGreaterThan(6)
})

test('desert beds stay readable on the side that faces the sky light', () => {
  const [east, , south] = farPeaks.sky.toward
  expect(desertBeds(Math.atan2(south, east))).toBeGreaterThan(9)
})

const cliff = (up: number, along: number, spot: Spot, angle = 65) => ({
  ...spot,
  landscape: 'alpine' as const,
  angle,
  facing: 0,
  reach: 420,
  x: (spot.x ?? 0) - up / Math.tan((angle * Math.PI) / 180),
  z: (spot.z ?? 0) + along,
  height: (spot.height ?? 0) + up,
})

function cliffs(count: number) {
  const rng = random(17)
  return Array.from({ length: count }, () => ({
    z: -rng() * 4000,
    x: (rng() - 0.5) * 2000,
    height: 80 + rng() * 260,
  }))
}

test('a rock wall breaks in short hard edges and keeps plane faces between them', () => {
  const turns = cliffs(300).map((spot) =>
    furthest(shaded(cliff(0, 0, spot)).turned, shaded(cliff(0, 1, spot)).turned),
  )
  expect(turns.filter((turn) => turn > 0.2).length / turns.length).toBeGreaterThan(0.2)
  expect(turns.filter((turn) => turn < 0.05).length / turns.length).toBeGreaterThan(0.1)
})

test('no rib hangs from top to bottom: a wall faces another way one ledge higher', () => {
  const pairs = cliffs(300).map(
    (spot) =>
      [
        shaded(cliff(0, 0, spot)).turned[2] ?? 0,
        shaded(cliff(60, 0, spot)).turned[2] ?? 0,
      ] as const,
  )
  const low = mean(pairs.map(([here]) => here))
  const high = mean(pairs.map(([, above]) => above))
  const spread = (values: number[]) => Math.sqrt(mean(values.map((value) => value * value)))
  const shared =
    mean(pairs.map(([here, above]) => (here - low) * (above - high))) /
    (spread(pairs.map(([here]) => here - low)) * spread(pairs.map(([, above]) => above - high)))
  expect(shared).toBeLessThan(0.17)
})

test('broken rock does not swim as the car closes in on many walls', () => {
  const most: number[] = []
  for (const spot of cliffs(48)) {
    let last = shaded({ ...cliff(0, 0, spot), reach: 1300 }).colour
    let worst = 0
    for (let reach = 1290; reach > 280; reach -= 10) {
      const next = shaded({ ...cliff(0, 0, spot), reach }).colour
      worst = Math.max(worst, furthest(last, next))
      last = next
    }
    most.push(worst)
  }
  expect(mean(most)).toBeLessThan(0.008)
  expect(Math.max(...most)).toBeLessThan(0.04)
})

test('only steep mountain rock is broken: canyon and desert keep their beds', () => {
  const text = (landscape: Landscape) => {
    const look = peakLooks[landscape]
    if (!look) throw new Error(`No peaks in ${landscape}`)
    return peakShape({ look, snowy: false, wooded: false })
  }
  for (const landscape of ['alpine', 'fjord', 'highlands'] as const)
    expect(text(landscape)).toContain('peakBlock(')
  for (const landscape of ['canyon', 'desert'] as const)
    expect(text(landscape)).not.toMatch(/peakBlock|peakFacet|peakCliff/)
})
